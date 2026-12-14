"""GitHub Actions checks for the three signed, locally built Oh My Paseo clients."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
import time

from release import ROOT, digest, require

REPO = "muyouluo/oh-my-paseo"
WEB = f"https://github.com/{REPO}/releases"
STAMP = ROOT / "packages/app/oh-my-paseo.json"
TAG = re.compile(r"oh-my-paseo-r([1-9][0-9]*)")
SHA = re.compile(r"[0-9a-f]{64}")


def revision(tag):
    match = TAG.fullmatch(tag)
    require(match, "Invalid Oh My Paseo release tag")
    return int(match.group(1))


def names(number):
    return [f"Oh-My-Paseo-r{number}-{part}" for part in
            ("windows-x64.zip", "android.apk", "web.zip", "setup.exe", "setup.exe.sig")] + ["SHA256SUMS"]


def run(*args):
    return subprocess.check_output(args, encoding="utf-8", cwd=ROOT).strip()


def api(path, *args):
    return json.loads(run("gh", "api", f"repos/{REPO}/{path}", *args))


def check_next(tag, releases):
    previous = [revision(r["tag_name"]) for r in releases
                if not r["draft"] and not r["prerelease"] and TAG.fullmatch(r["tag_name"])]
    require(previous and revision(tag) == max(previous) + 1, "Expected the next unpublished R number")


def check_source(tag, build):
    require(api(f"commits/refs/tags/{tag}")["sha"] == build, "Tag moved or wrong build")
    require(api("commits/heads/main")["sha"] == build, "main moved or wrong branch")


def snapshot(release, tag, checksum, *, draft):
    require(release["tag_name"] == tag and release["draft"] is draft and
            release["prerelease"] is False, "Unexpected release or publication state")
    assets = sorted(release["assets"], key=lambda a: a["name"])
    require([a["name"] for a in assets] == sorted(names(revision(tag))), "Unexpected asset list")
    fixed = []
    for asset in assets:
        name = asset["name"]
        require(asset["state"] == "uploaded" and asset["size"] > 0, f"Incomplete {name}")
        require(re.fullmatch(r"sha256:[a-f0-9]{64}", asset.get("digest") or ""), f"No digest for {name}")
        if name == "SHA256SUMS":
            require(asset["digest"] == "sha256:" + checksum, "Wrong checksum manifest")
        if not draft:
            require(asset["browser_download_url"] == f"{WEB}/download/{tag}/{name}", "Wrong update URL")
        fixed.append([asset[k] for k in ("name", "id", "size", "digest", "updated_at")])
    # Ignore changing counters and API presentation fields, bind notes, identity and every asset.
    data = [release["id"], tag, release["name"], release["body"], fixed]
    return hashlib.sha256(json.dumps(data).encode()).hexdigest()


def draft_for(tag, build):
    check_source(tag, build)
    pages = api("releases?per_page=100", "--paginate", "--slurp")
    releases = [r for page in pages for r in page]
    check_next(tag, releases)
    drafts = [r for r in releases if r["draft"] and r["tag_name"] == tag]
    require(len(drafts) == 1, "Expected exactly one matching GitHub draft")
    return drafts[0]


def verify_files(release, checksum, folder, *, draft):
    tag = release["tag_name"]
    if draft:
        patterns = [arg for name in names(revision(tag)) for arg in ("--pattern", name)]
        subprocess.run(["gh", "release", "download", tag, "--repo", REPO, "--dir", folder,
                        *patterns], check=True)
    else:
        for asset in release["assets"]:
            # No gh credentials on the public download path. Only URLs validated by snapshot().
            subprocess.run(["curl", "-q", "-fsSL", "--proto", "=https", "--proto-redir", "=https",
                            "--retry", "3", "--max-time", "240", "--output", folder / asset["name"],
                            asset["browser_download_url"]], check=True)
    for asset in release["assets"]:
        path = folder / asset["name"]
        require(path.stat().st_size == asset["size"] and "sha256:" + digest(path) == asset["digest"],
                f"GitHub digest mismatch for {path.name}")
    subprocess.run([sys.executable, ROOT / "scripts/oh-my-paseo/release.py", "verify",
                    "--folder", folder, "--tag", tag, "--sha256", checksum], check=True)


def anonymous_latest():
    raw = run("curl", "-q", "-sS", "--max-time", "15", "--retry", "1", "--write-out",
              "\n%{response_code}", f"https://api.github.com/repos/{REPO}/releases/latest")
    body, code = raw.rsplit("\n", 1)
    if code == "429" or (code == "403" and "rate limit" in body.lower()):
        print("::warning::Anonymous GitHub API rate-limited. Android update discovery unconfirmed.")
        return None
    require(code == "200", f"Anonymous update API returned {code}")
    return json.loads(body)


def verify_public(tag, checksum):
    # A published release can take a little time to reach GitHub's anonymous redirect cache.
    for attempt in range(9):
        latest = api("releases/latest")
        target = run("curl", "-q", "-fsSI", "--max-time", "15", "--retry", "2", "--output",
                     os.devnull, "--write-out", "%{redirect_url}", WEB + "/latest")
        public = anonymous_latest()
        if latest["tag_name"] == tag and target == f"{WEB}/tag/{tag}" and (
                public is None or public["id"] == latest["id"]):
            break
        if attempt == 8:
            raise ValueError("Latest release API and public update redirect do not match the tag")
        time.sleep(10)
    if not checksum:
        checksum = next(a["digest"] for a in latest["assets"] if a["name"] == "SHA256SUMS").removeprefix("sha256:")
    before = snapshot(latest, tag, checksum, draft=False)
    if public is not None:
        require(snapshot(public, tag, checksum, draft=False) == before, "Anonymous API metadata differs")
        print("Anonymous update API matches the latest release")
    with TemporaryDirectory() as folder:
        verify_files(latest, checksum, Path(folder), draft=False)
    require(before == snapshot(api("releases/latest"), tag, checksum, draft=False),
            "Published release changed during verification")
    print(f"{tag}: all six anonymous downloads and client update metadata passed")


def main_ci(build):
    runs = api(f"actions/workflows/ci.yml/runs?head_sha={build}&branch=main&per_page=50")
    checks = [r for r in runs["workflow_runs"] if r["event"] in ("push", "workflow_dispatch")]
    require(checks, "Missing CI on the main build commit")
    return checks[0]


def publish(tag, checksum, build, expected):
    require(main_ci(build)["conclusion"] == "success", "Wait for green CI on this main commit")
    release = draft_for(tag, build)
    require(snapshot(release, tag, checksum, draft=True) == expected, "Verified draft has changed")
    result = api(f"releases/{release['id']}", "--method", "PATCH", "-F", "draft=false",
                 "-F", "prerelease=false", "-f", "make_latest=true")
    require(result["id"] == release["id"] and result["tag_name"] == tag and not result["draft"],
            "Inspect GitHub release before retrying")
    print(result["html_url"])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("draft", "publish", "public"))
    mode = parser.parse_args().mode
    tag = os.environ.get("TAG") or api("releases/latest")["tag_name"]
    checksum = os.environ.get("CHECKSUM", "")
    require(json.loads(STAMP.read_bytes())["revision"] == revision(tag), "Tag does not match checkout")
    if mode == "public":
        verify_public(tag, checksum)
        return
    require(os.environ["GITHUB_REPOSITORY"] == REPO and os.environ["GITHUB_REF"] == "refs/heads/main"
            and os.environ["GITHUB_EVENT_NAME"] == "workflow_dispatch", "Manual main release only")
    require(SHA.fullmatch(checksum), "Expected a local SHA256SUMS digest")
    build = os.environ["GITHUB_SHA"]
    if mode == "publish":
        require(os.environ["PUBLISH"] == "true", "No explicit publication request")
        publish(tag, checksum, build, os.environ["VERIFIED"])
    else:
        release = draft_for(tag, build)
        expected = snapshot(release, tag, checksum, draft=True)
        with TemporaryDirectory() as folder:
            verify_files(release, checksum, Path(folder), draft=True)
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
            print(f"snapshot={expected}", file=output)


if __name__ == "__main__":
    main()
