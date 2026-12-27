"""Pin each native verification to one immutable Actions artifact and recover it on retry."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys

APPLE = Path(__file__).resolve().parents[2] / "backends/apple"
sys.path.insert(0, str(APPLE))
from apple_api import require


def github(*args):
    return subprocess.check_output(["gh", *args], text=True, timeout=120)


def prefix(platform):
    return f"FloatView-{platform}-store-{os.environ['FLOAT_VIEW_BUILD_NUMBER']}-attempt-"


def identity(platform, directory):
    path = directory / ("export.json" if platform == "ios" else "package.json")
    data = path.read_bytes()
    record = json.loads(data)
    attempt = record["ci"]["buildAttempt"]
    require(re.fullmatch(r"[1-9][0-9]*", attempt) and int(attempt) <= int(os.environ["GITHUB_RUN_ATTEMPT"]),
            "Invalid signing attempt")
    return prefix(platform) + attempt + "-" + hashlib.sha256(data).hexdigest()


def verify(platform, directory):
    # Runs only on the protected Mac. Recheck even retained artifacts before reuse.
    spec = importlib.util.spec_from_file_location("upload", APPLE / f"{platform}-upload.py")
    upload = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(upload)
    record, package = upload.candidate(directory)
    if platform == "ios":
        upload.verify_export(package, record)
    else:
        upload.verify_package(package, record)
    return identity(platform, directory)


def download(platform, name, directory):
    require(re.fullmatch(re.escape(prefix(platform)) + r"[1-9][0-9]*-[0-9a-f]{64}", name),
            "Invalid signing artifact name")
    github("run", "download", os.environ["GITHUB_RUN_ID"], "--repo", os.environ["GITHUB_REPOSITORY"],
           "--name", name, "--dir", str(directory))
    require(identity(platform, directory) == name, "Signing record changed since native verification")


def retained(platform, directory, names):
    matches = [name for name in names if name.startswith(prefix(platform))]
    if not matches:
        return ""
    require(len(matches) == 1, "Ambiguous prior signing artifacts")
    download(platform, matches[0], directory)
    require(int(matches[0][len(prefix(platform)):].split("-")[0]) < int(os.environ["GITHUB_RUN_ATTEMPT"]),
            "Expected a prior signing attempt")
    return verify(platform, directory)


def history(platform, directory, names, base):
    receipt = f"{platform}-store-upload-receipt-{os.environ['FLOAT_VIEW_BUILD_NUMBER']}-attempt-"
    if any(name.startswith(receipt) for name in names):
        github("run", "download", os.environ["GITHUB_RUN_ID"], "--repo", os.environ["GITHUB_REPOSITORY"],
               "--pattern", receipt + "*", "--dir", str(directory))
    jobs = github("api", "--paginate", base + "/jobs?filter=all&per_page=100", "--jq",
                  '.jobs[] | select(.name == "' + platform + '-upload")'
                  ' | {name,run_attempt,conclusion,runner_id,steps:(.steps | length)} | @json')
    (directory / "jobs.json").write_text(json.dumps([json.loads(line) for line in jobs.splitlines()]))


def main(operation, platform):
    require(platform in ("ios", "mac"), "Unexpected platform")
    root = Path(os.environ["RUNNER_TEMP"])
    base = f"repos/{os.environ['GITHUB_REPOSITORY']}/actions/runs/{os.environ['GITHUB_RUN_ID']}"
    retry = int(os.environ["GITHUB_RUN_ATTEMPT"]) > 1
    names = []
    if retry and operation != "verify":
        names = github("api", "--paginate", base + "/artifacts?per_page=100", "--jq",
                       ".artifacts[].name").splitlines()
    if operation == "download":
        download(platform, os.environ["SIGNED_ARTIFACT"], root / "package")
        prior = root / "prior"
        prior.mkdir()
        if retry:
            history(platform, prior, names, base)
        return

    if operation == "reuse":
        name = retained(platform, root / f"prior-{platform}", names)
    elif operation == "verify":
        directory = root / ("ios-store/export" if platform == "ios" else "mac-store")
        name = verify(platform, directory)
    else:
        raise ValueError("Invalid operation")
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        print("name=" + name, file=output)


if __name__ == "__main__":
    main(*sys.argv[1:])
