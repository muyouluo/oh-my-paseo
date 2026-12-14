"""Manual release steps for the isolated Windows signing checkout. No action on import."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

from github_release import REPO, STAMP, api, check_source, draft_for, main_ci, names, revision, run, snapshot
from release import ROOT, digest, require

SCRIPTS = Path(__file__).resolve().parent


def execute(*args):
    # Build tools and Git hooks do not need a GitHub API token.
    env = dict(os.environ)
    if args[0] != "gh":
        for key in ("GH_TOKEN", "GITHUB_TOKEN"):
            env.pop(key, None)
    subprocess.run(args, check=True, cwd=ROOT, env=env)


def dispatch(tag, checksum, *, publish):
    payload = {"ref": "main", "return_run_details": True, "inputs": {
        "tag": tag, "checksum": checksum, "publish": str(publish).lower(),
    }}
    endpoint = f"repos/{REPO}/actions/workflows/oh-my-paseo-release.yml/dispatches"
    response = subprocess.check_output(["gh", "api", endpoint, "--method", "POST", "--input", "-"],
                                       input=json.dumps(payload), encoding="utf-8", cwd=ROOT)
    run_id = str(json.loads(response)["workflow_run_id"])
    print(f"https://github.com/{REPO}/actions/runs/{run_id}", flush=True)
    execute("gh", "run", "watch", run_id, "--repo", REPO, "--exit-status", "--interval", "10")


def promote(feed, tag, files):
    require(feed.name == "artifacts" and feed.is_dir(), "Supply an existing artifacts directory")
    require([p.name for p in files] == names(revision(tag)), "Unexpected update files")
    target = feed / tag
    require(not target.exists(), "An installed release must never be overwritten")
    with TemporaryDirectory(dir=feed, prefix="ready-") as directory:
        stage = Path(directory)
        for src in files:
            path = Path(shutil.copyfile(src, stage / src.name))
            require(digest(path) == digest(src), "Copy failed")
        stage.rename(target)
    print(f"Local update ready in {target}")


def candidate(number):
    return ROOT / "artifacts" / f"oh-my-paseo-candidate{number}"


def ensure_checkout():
    require(run("git", "branch", "--show-current") == "main", "Use the isolated main checkout")
    allowed = {f"https://github.com/{REPO}.git", f"git@github.com:{REPO}.git"}
    require(run("git", "remote", "get-url", "--push", "--all", "origin") in allowed,
            "Unexpected origin push destination")
    changed = run("git", "diff", "--name-only", "HEAD", "--", ".", ":(exclude)packages/app/oh-my-paseo.json")
    other = run("git", "ls-files", "--others", "--exclude-standard")
    require(not changed and not other, "Commit reviewed code before building in a clean release checkout")
    require(not run("git", "diff", "--cached", "--name-only"), "Unexpected staged changes")


def build(previous):
    ensure_checkout()
    base = run("git", "rev-parse", "HEAD")
    remote = api("git/ref/heads/main")["object"]["sha"]
    execute("git", "merge-base", "--is-ancestor", remote, base)
    committed = json.loads(run("git", "show", "HEAD:packages/app/oh-my-paseo.json"))
    require(committed["revision"] == previous, "Release manifest is not at the latest published R number")
    current = json.loads(STAMP.read_bytes())
    require(current == committed or current == {**committed, "revision": previous + 1},
            "Only a retry of the same candidate may change the release stamp")
    folder = candidate(previous + 1)
    receipt = folder / "build.json"
    receipt.unlink(missing_ok=True)
    execute(sys.executable, SCRIPTS / "release.py", "begin", "--previous", str(previous))
    with TemporaryDirectory(prefix="omp-build-") as home:
        for key in list(os.environ):
            if key.startswith("PASEO_") or key in ("ELECTRON_SKIP_BINARY_DOWNLOAD", "OH_MY_PASEO_PREVIEW"):
                del os.environ[key]
        os.environ.update(CI="1", LEFTHOOK="0", EXPO_NO_DOTENV="1", PASEO_HOME=home,
                          PASEO_ELECTRON_USER_DATA_DIR=str(Path(home) / "profile"))
        execute("npm.cmd", "ci", "--include=dev")
        execute("powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
                SCRIPTS / "build.ps1", "-Target", "All", "-Candidate")
    execute(sys.executable, SCRIPTS / "release.py", "prepare")
    ensure_checkout()
    receipt.write_text(json.dumps({"base": base, "checksum": digest(folder / "SHA256SUMS")}))
    print(f"Check all three clients in {folder} before drafting")


def draft(tag, receipt, files, notes):
    require(notes.is_file() and notes.read_text(encoding="utf-8-sig").strip(), "Missing release notes")
    require(run("git", "rev-parse", "HEAD") == receipt["base"], "Rebuild after changing source")
    require(not any(r["ref"] == f"refs/tags/{tag}" for r in api(f"git/matching-refs/tags/{tag}")),
            "Remote release tag already exists")
    require(not run("git", "tag", "--list", tag), "Local release tag already exists")
    execute("git", "commit", "--only", "-m", f"release: Oh My Paseo R{revision(tag)}", "--", STAMP)
    execute("git", "tag", "-a", tag, "-m", f"Oh My Paseo R{revision(tag)}")
    execute("git", "push", "--atomic", "origin", "HEAD:refs/heads/main", f"refs/tags/{tag}")
    check_source(tag, run("git", "rev-parse", "HEAD"))
    execute("gh", "release", "create", tag, "--repo", REPO, "--verify-tag", "--draft",
            "--title", f"Oh My Paseo R{revision(tag)}", "--notes-file", notes.resolve(), *files)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="mode", required=True)
    commands.add_parser("status")
    commands.add_parser("build")
    commands.add_parser("draft").add_argument("--notes", type=Path, required=True)
    commands.add_parser("check")
    commands.add_parser("publish").add_argument("--feed", type=Path)
    commands.add_parser("promote").add_argument("--feed", type=Path, required=True)
    args = parser.parse_args()
    latest = api("releases/latest")
    previous = revision(latest["tag_name"])
    if args.mode == "status":
        print(f"{REPO}: latest R{previous}, checkout R{json.loads(STAMP.read_bytes())['revision']}")
        return
    if args.mode == "build":
        build(previous)
        return
    ensure_checkout()
    number = json.loads(STAMP.read_bytes())["revision"]
    tag = f"oh-my-paseo-r{number}"
    folder = candidate(number)
    receipt = json.loads((folder / "build.json").read_bytes())
    checksum = receipt["checksum"]
    files = [folder / n for n in names(number)]
    execute(sys.executable, SCRIPTS / "release.py", "verify", "--folder", folder,
            "--tag", tag, "--sha256", checksum)
    if args.mode != "promote":
        require(number == previous + 1, "Only the next release may be drafted or published")
        if args.mode == "draft":
            draft(tag, receipt, files, args.notes)
        build_sha = run("git", "rev-parse", "HEAD")
        require(run("git", "rev-parse", "HEAD^") == receipt["base"], "Unexpected build parent")
        require(run("git", "diff", "--name-only", "HEAD^", "HEAD") == "packages/app/oh-my-paseo.json",
                "The release commit must only stamp the approved build")
        current = draft_for(tag, build_sha)
        fingerprint = snapshot(current, tag, checksum, draft=True)
        proof = folder / "verified.txt"
        if args.mode != "publish":
            dispatch(tag, checksum, publish=False)
            proof.write_text(fingerprint)
            return
        require(proof.read_text() == fingerprint, "Check the updated draft first")
        ci = main_ci(build_sha)
        if ci["conclusion"] is None:
            execute("gh", "run", "watch", str(ci["id"]), "--repo", REPO, "--exit-status", "--interval", "10")
        else:
            require(ci["conclusion"] == "success", "Resolve the CI failure before publishing")
        dispatch(tag, checksum, publish=True)
        latest = api("releases/latest")
    snapshot(latest, tag, checksum, draft=False)
    for asset in latest["assets"]:
        require("sha256:" + digest(folder / asset["name"]) == asset["digest"], "Public asset differs")
    if args.feed:
        promote(args.feed.resolve(), tag, files)


if __name__ == "__main__":
    main()
