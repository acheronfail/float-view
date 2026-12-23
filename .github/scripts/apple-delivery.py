"""Run independent Apple deliveries on one host. Only the download phase has GitHub access."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import subprocess
import sys


def github(*args):
    return subprocess.check_output(["gh", *args], text=True, timeout=120)


def download(platform, root):
    run = os.environ["GITHUB_RUN_ID"]
    repo = os.environ["GITHUB_REPOSITORY"]
    artifact = os.environ[platform.upper() + "_ARTIFACT"]
    if not artifact:
        raise ValueError("Missing signing job artifact name")
    root.mkdir()
    command = ["run", "download", run, "--repo", repo]
    github(*command, "--name", artifact, "--dir", str(root / "package"))
    prior = root / "prior"
    prior.mkdir()
    if int(os.environ["GITHUB_RUN_ATTEMPT"]) > 1:
        base = f"repos/{repo}/actions/runs/{run}"
        prefix = f"{platform}-store-upload-receipt-{os.environ['FLOAT_VIEW_BUILD_NUMBER']}-attempt-"
        names = github("api", "--paginate", base + "/artifacts?per_page=100", "--jq", ".artifacts[].name")
        if any(name.startswith(prefix) for name in names.splitlines()):
            github(*command, "--pattern", prefix + "*", "--dir", str(prior))
        # Missing receipts alone cannot distinguish a lost runner from a lost upload response.
        jobs = github("api", "--paginate", base + "/jobs?filter=all&per_page=100", "--jq",
                      '.jobs[] | select(.name == "apple-upload" or .name == "' + platform + '-store")'
                      ' | {name,run_attempt,conclusion,runner_id,steps:(.steps | length)} | @json')
        (prior / "jobs.json").write_text(json.dumps([json.loads(line) for line in jobs.splitlines()]))
    (root / "ready").touch()


def deliver(platform, root):
    if not (root / "ready").is_file():
        raise ValueError("Package or retry evidence download failed")
    env = dict(os.environ)
    env["ASC_APP_ID"] = env["ASC_" + platform.upper() + "_APP_ID"]
    del env["ASC_IOS_APP_ID"], env["ASC_MAC_APP_ID"]
    command = [sys.executable, "-B", f"backends/apple/{platform}-upload.py", root / "package",
               root.parent / f"{platform}-upload-receipt", "--prior-receipts", root / "prior"]
    if env[platform.upper() + "_DELIVERY"] == "check":
        command.append("--check-only")
    subprocess.run(command, env=env, check=True)


def main(operation):
    actions = {p: os.environ[p.upper() + "_DELIVERY"] for p in ("ios", "mac")}
    selected = [p for p, action in actions.items() if action != "none"]
    if not selected or any(actions[p] not in ("check", "upload") for p in selected):
        raise ValueError("Invalid Apple delivery selection")
    failed = False
    with ThreadPoolExecutor(max_workers=2) as pool:
        temp = Path(os.environ["RUNNER_TEMP"])
        tasks = {p: pool.submit(operation, p, temp / f"{p}-delivery") for p in selected}
        for platform, task in tasks.items():
            try:
                task.result()
                print(f"{platform} {operation.__name__} succeeded")
            except (OSError, ValueError, subprocess.SubprocessError) as error:
                print(f"::error::{platform} {operation.__name__} failed: {error}", file=sys.stderr)
                failed = True
    return int(failed)


if __name__ == "__main__":
    sys.exit(main({"download": download, "deliver": deliver}[sys.argv[1]]))
