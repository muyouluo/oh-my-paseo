"""Prepare a local three-client release or verify the downloaded GitHub draft."""

import argparse
import hashlib
import json
import mmap
import os
from pathlib import Path
import re
import subprocess
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
# Public certificate fingerprint of the installed R9 Android app. No private key in CI.
CERTIFICATE = "04b961c6056ae89409d34d336d2205381e04847e4f70d5e182191c8f5b9380b5"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def zip_entries(members):
    # .NET Framework may write backslashes. Python normalizes these only on Windows.
    # Preserve ZipInfo for actual reads and reject collisions after normalization.
    entries = {}
    for member in members:
        name = member.orig_filename.replace("\\", "/")
        parts = name.removesuffix("/").split("/")
        require("\0" not in name and ":" not in name and
                all(part not in ("", ".", "..") for part in parts), f"Invalid ZIP path {name!r}")
        require(name not in entries, f"Duplicate ZIP entry {name!r}")
        entries[name] = member
    return entries


def verify_zip(path, stamp, windows):
    prefix = "win-unpacked/" if windows else ""
    renderer = prefix + "resources/app-dist/" if windows else ""
    with ZipFile(path) as archive:
        entries = zip_entries(archive.infolist())
        require(archive.testzip() is None, f"Corrupt ZIP {path.name}")
        manifests = [renderer + "oh-my-paseo.json"]
        if windows:
            manifests.append(prefix + "oh-my-paseo.json")
            if stamp["revision"] >= 11:
                public = ROOT / "scripts/oh-my-paseo/windows/update-key.json"
                bundled = archive.read(entries[prefix + "resources/update-key.json"])
                require(json.loads(bundled) == json.loads(public.read_bytes()),
                        "Bundled update public key differs from release key")
            if b"UseThisVersion.ps1" in archive.read(entries[prefix + "UseThisVersion.cmd"]):
                require(entries[prefix + "UseThisVersion.ps1"].file_size > 0, "Missing shortcut helper")
            for file in ("Preview.cmd", "UseThisVersion.cmd", "Oh My Paseo.exe", "resources/app.asar"):
                require(entries[prefix + file].file_size > 0, f"Missing or empty {file}")
        for file in manifests:
            require(json.loads(archive.read(entries[file])) == stamp, f"Mismatched build in {file}")
        require(b"<title>Oh My Paseo</title>" in archive.read(entries[renderer + "index.html"]),
                f"Wrong renderer in {path.name}")
        require(json.loads(archive.read(entries[renderer + "manifest.json"]))["name"] == stamp["product"],
                f"Wrong web manifest in {path.name}")


def output(*args):
    result = subprocess.run(args, capture_output=True, check=True, encoding="utf-8", errors="replace")
    return result.stdout


def verify_apk(path, revision, tools, java):
    aapt = tools / ("aapt2.exe" if os.name == "nt" else "aapt2")
    info = output(aapt, "dump", "badging", path)
    expected = f"package: name='io.github.muyouluo.ohmypaseo' versionCode='{1000000 + revision}'"
    require(info.startswith(expected), "Wrong Android application ID or versionCode")
    if revision >= 11:
        require("android.permission.REQUEST_INSTALL_PACKAGES" in info, "Missing Android installer permission")
    require("native-code: 'arm64-v8a' 'x86_64'" in info, "Unexpected Android ABIs")
    certificates = output(java, "-jar", tools / "lib/apksigner.jar", "verify", "--print-certs", path)
    signers = re.findall(r"^Signer #\d+ certificate SHA-256 digest: (\w+)", certificates, re.M)
    require(signers == [CERTIFICATE], "Android signing certificate changed")


def verify_setup(setup, archive, revision):
    # Match the exact embedded resource against the already validated portable app.
    with archive.open("rb") as stream, setup.open("rb") as exe, mmap.mmap(exe.fileno(), 0, access=mmap.ACCESS_READ) as data:
        offset = data.find(stream.read(4096))
        require(offset >= 0, "Windows ZIP missing from installer")
        stream.seek(0)
        while block := stream.read(1024 * 1024):
            require(data[offset:offset+len(block)] == block, "Windows setup and portable ZIP differ")
            offset += len(block)
    output("node", ROOT / "scripts/oh-my-paseo/windows/verify.mjs", setup, str(revision))


def validate_release(folder, stamp, tools, java):
    revision = stamp["revision"]
    prefix = f"Oh-My-Paseo-r{revision}-"
    files = [folder / (prefix + suffix) for suffix in ("windows-x64.zip", "android.apk", "web.zip")]
    if revision >= 11:
        files.extend(folder / (prefix + suffix) for suffix in ("setup.exe", "setup.exe.sig"))
    for file in files:
        require(file.is_file() and not file.is_symlink(), f"Missing asset {file.name}")
    verify_zip(files[0], stamp, True)
    verify_apk(files[1], revision, tools, java)
    verify_zip(files[2], stamp, False)
    if revision >= 11:
        verify_setup(files[3], files[0], revision)
    return "".join(f"{digest(file)}  {file.name}\n" for file in files).encode("ascii")


def begin_release(manifest, stamp, previous):
    """Reserve the next release once, even when the build needs several attempts."""
    require(previous is not None and 0 < previous < 2098999999, "Pass the last published R number with --previous")
    target = previous + 1
    require(stamp["revision"] in (previous, target), "Check the last published revision and the manifest")
    if stamp["revision"] != target:
        updated = {**stamp, "revision": target}
        content = "{ " + json.dumps(updated, ensure_ascii=False)[1:-1] + " }\n"
        manifest.write_bytes(content.encode("utf-8"))
    return target


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("mode", choices=("begin", "prepare", "verify"))
    args.add_argument("--previous", type=int, help="Last published R number, only for begin")
    args.add_argument("--folder", type=Path)
    args.add_argument("--tag")
    args.add_argument("--sha256", help="SHA-256 of the original SHA256SUMS file")
    args.add_argument("--sdk", type=Path)
    args.add_argument("--java", type=Path)
    opts = args.parse_args()
    manifest = ROOT / "packages/app/oh-my-paseo.json"
    stamp = json.loads(manifest.read_bytes())
    revision = stamp["revision"]
    require(stamp["product"] == "Oh My Paseo" and type(revision) is int and 0 < revision <= 2098999999,
            "Invalid revision manifest")
    if opts.mode == "begin":
        print("Release candidate R", begin_release(manifest, stamp, opts.previous), sep="")
        return
    tag = f"oh-my-paseo-r{revision}"
    if opts.mode == "verify":
        require(opts.tag == tag, "Tag does not match source revision")
        require(opts.sha256 and re.fullmatch("[0-9a-f]{64}", opts.sha256), "Expected SHA-256 required")
    base = Path(ROOT.anchor) / "Ubu26"
    sdk = opts.sdk or (base / "sdk" if (base / "sdk").exists()
                       else Path(os.environ["ANDROID_HOME"]))
    local_java = base / "jdk-21.0.13.1+2/bin/java.exe"
    java = opts.java or (local_java if local_java.is_file() else "java")
    default_dir = f"oh-my-paseo-candidate{revision}" if opts.mode == "prepare" else tag
    folder = opts.folder or ROOT / "artifacts" / default_dir
    sums = folder / "SHA256SUMS"
    expected = validate_release(folder, stamp, sdk / "build-tools/36.0.0", java)
    if opts.mode == "prepare":
        sums.write_bytes(expected)
    else:
        require(sums.read_bytes() == expected and digest(sums) == opts.sha256, "Checksum mismatch")
    print(tag)
    print(expected.decode("ascii"), end="")
    print("SHA256SUMS", digest(sums))


if __name__ == "__main__":
    main()
