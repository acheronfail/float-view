#!/usr/bin/env python3
"""Protected App Store Connect upload; never invites testers or submits review."""
import argparse
import hashlib
import importlib.util
from itertools import islice
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time

from apple_api import credentials, require

sys.dont_write_bytecode = True
APP_ID = "fail.acheron.floatview"


def candidate(directory):
    record = json.loads((directory / "export.json").read_text())
    ci = record.get("ci", {})
    require(record.get("schema") == 1 and record.get("purpose") == "store"
            and record.get("configuration") == "Release" and record.get("dirty") is False
            and record.get("team") == os.environ.get("APPLE_TEAM_ID"),
            "Expected a clean verified Release store export")
    require(ci.get("commit") == record.get("commit") == os.environ.get("GITHUB_SHA")
            and ci.get("runId") == os.environ.get("GITHUB_RUN_ID")
            and ci.get("workflowPath") == ".github/workflows/build-apps.yml"
            and ci.get("buildJob") == "apple-store"
            and ci.get("appVersion") == record.get("version")
            and ci.get("buildNumber") == record.get("buildNumber") == os.environ.get("FLOAT_VIEW_BUILD_NUMBER")
            and ci.get("repository") == os.environ.get("GITHUB_REPOSITORY")
            and ((ci.get("channel") == "stable" and ci.get("tag") == "v" + record.get("version", ""))
                 or (ci.get("channel") == "candidate" and re.fullmatch(
                     "v" + re.escape(record.get("version", "")) + r"-rc\.[1-9]\d*", ci.get("tag", ""))))
            and os.environ.get("GITHUB_REF") == "refs/tags/" + ci.get("tag", ""),
            "Store export differs from the approved CI source/build/run")
    name = record.get("ipa", "")
    require(name == Path(name).name and name.endswith(".ipa"), "Invalid IPA filename")
    ipa = directory / name
    require(ipa.is_file() and not ipa.is_symlink()
            and hashlib.sha256(ipa.read_bytes()).hexdigest() == record.get("ipaSHA256"),
            "Store IPA changed since verification")
    return record, ipa


def verify_export(ipa, record):
    spec = importlib.util.spec_from_file_location("ios_store", Path(__file__).with_name("ios-store.py"))
    store = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(store)
    with tempfile.TemporaryDirectory(prefix="float-view-upload-check-") as directory:
        subprocess.run(["ditto", "-x", "-k", str(ipa), directory], check=True, timeout=60)
        apps = list((Path(directory) / "Payload").glob("*.app"))
        require(len(apps) == 1, "Expected exactly one exported app")
        store.verify_distribution(apps[0], record["version"], record["buildNumber"], record["team"])


def existing_build(api, app, record, *, platform="IOS"):
    response = api.get("/v1/builds", {"filter[app]": app, "filter[version]": record["buildNumber"],
                                   "filter[preReleaseVersion.platform]": platform,
                                   "include": "preReleaseVersion", "limit": "2"})
    values = response["data"]
    require(len(values) <= 1 and not response.get("links", {}).get("next"), "Ambiguous consumed build number")
    if not values:
        return None
    value = values[0]
    relation = value["relationships"]["preReleaseVersion"]["data"]["id"]
    versions = [v for v in response.get("included", [])
                if v.get("type") == "preReleaseVersions" and v.get("id") == relation]
    require(value["attributes"]["version"] == record["buildNumber"] and len(versions) == 1
            and versions[0]["attributes"]["version"] == record["version"]
            and versions[0]["attributes"]["platform"] == platform,
            "Apple build has a different marketing version/platform; use a fresh CI run")
    return {"id": value["id"], "processingState": value["attributes"]["processingState"]}


def write_receipt(path, receipt):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(receipt, indent=2) + "\n")
    temporary.replace(path)


def never_submitted(prior, upload_job, attempt, receipts):
    """Prove every earlier attempt stopped before transport for this platform."""
    if attempt == 1:
        return not receipts
    history = prior / "jobs.json"
    if not history.exists() or not 1 < attempt <= 100:
        return False
    jobs = json.loads(history.read_text())
    for old in receipts:
        if old.get("status") != "checked" or old.get("transportAccepted"):
            return False
    for number in range(1, attempt):
        previous = [j for j in jobs if j["run_attempt"] == number]
        uploads = [j for j in previous if j["name"] == upload_job]
        if len(uploads) != 1:
            return False
        job = uploads[0]
        if job["conclusion"] == "skipped":
            continue
        if job["conclusion"] == "cancelled" and job["runner_id"] == 0 and job["steps"] == 0:
            continue
        # The checked receipt is atomically replaced before calling the transport.
        if not any(old.get("attempt") == str(number) for old in receipts):
            return False
    return True


def transfer(api, record, ipa, output, prior, *, sleep=time.sleep, polls=20, check_only=False,
             bundle_id=APP_ID, platform="IOS", hash_field="ipaSHA256"):
    app = os.environ.get("ASC_APP_ID", "")
    require(re.fullmatch(r"[1-9][0-9]{0,19}", app), "Set ASC_APP_ID to the numeric app record ID")
    receipt = {"schema": 1, "appId": app, "bundleId": bundle_id, "commit": record["commit"],
               "version": record["version"], "buildNumber": record["buildNumber"],
               hash_field: record[hash_field], "runId": record["ci"]["runId"],
               "attempt": os.environ.get("GITHUB_RUN_ATTEMPT"), "status": "checked"}
    files = list(islice(prior.rglob("upload-receipt.json"), 101))
    require(len(files) <= 100, "Too many previous Apple receipts to establish submission history")
    previous = [json.loads(file.read_text()) for file in files]
    fields = ("appId", "commit", "version", "buildNumber", hash_field, "runId")
    matching = [old for old in previous if all(old.get(k) == receipt[k] for k in fields)]
    accepted = [old for old in matching if old.get("transportAccepted") is True]
    if not check_only:
        for old in accepted:
            if (old.get("status") == "processed" and old.get("bundleId") == bundle_id
                    and old.get("appleBuild", {}).get("processingState") == "VALID"):
                print(f"{platform} already processed for this run and binary. Skipping delivery.")
                return old

    response = api.get("/v1/apps/" + app)
    require(response["data"]["id"] == app and response["data"]["attributes"]["bundleId"] == bundle_id,
            "App Store Connect record does not match the approved bundle ID")
    output.mkdir(parents=True, exist_ok=True)
    path = output / "upload-receipt.json"
    write_receipt(path, receipt)
    existing = existing_build(api, app, record, platform=platform)
    if check_only:
        receipt.update(status="checkedOnly", appleBuild=existing)
        write_receipt(path, receipt)
        return receipt
    if existing:
        receipt.update(status="alreadyReceived", appleBuild=existing)
        write_receipt(path, receipt)
        require(accepted, "Number already consumed without a matching prior transport receipt; inspect Apple and use a fresh run")
        receipt["transportAccepted"] = True
    else:
        safe = len(matching) == len(previous) and never_submitted(
            prior, "ios-upload" if platform == "IOS" else "mac-upload", int(receipt["attempt"]), matching)
        require(safe, "An earlier attempt may have submitted this number. Inspect Apple before using a fresh run.")
        receipt["status"] = "uploadStarted"
        write_receipt(path, receipt)
        def save(**fields):
            receipt.update(fields)
            write_receipt(path, receipt)

        api.upload(ipa, record, platform, app, save)
        receipt.update(status="transportAccepted", transportAccepted=True)
        write_receipt(path, receipt)
    for _ in range(polls):
        state = existing or existing_build(api, app, record, platform=platform)
        if state:
            receipt["appleBuild"] = state
            write_receipt(path, receipt)
            require(state["processingState"] not in ["FAILED", "INVALID"],
                    "Apple rejected this consumed number; inspect processing findings and use a fresh CI run")
            if state["processingState"] == "VALID":
                receipt["status"] = "processed"
                write_receipt(path, receipt)
                return receipt
        existing = None
        sleep(30)
    raise ValueError("Apple processing is pending/uncertain; receipt retained. Query before retrying; never blindly reupload")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--prior-receipts", type=Path, required=True)
    parser.add_argument("--check-only", action="store_true", help="Verify auth/app/consumed number without uploading")
    args = parser.parse_args()
    try:
        require(os.environ.get("GITHUB_ACTIONS") == "true" and os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted"
                and os.environ.get("RUNNER_OS") == "Linux"
                and re.fullmatch(r"refs/tags/v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-rc\.[1-9]\d*)?", os.environ.get("GITHUB_REF", ""))
                and os.environ.get("GITHUB_EVENT_NAME") in ["push", "workflow_dispatch"],
                "Apple delivery requires an approved hosted stable release tag or numbered candidate; never master or nightly")
        require(args.check_only or os.environ.get("IOS_STORE_UPLOAD_READY") == "true", "Upload readiness is not enabled")
        record, ipa = candidate(args.export)
        with credentials() as api:
            transfer(api, record, ipa, args.output, args.prior_receipts, check_only=args.check_only)
        print("Read-only Apple app/build checks passed; no upload" if args.check_only else
              "Apple processed the recorded version/build; no testers invited or review submitted")
    except (ValueError, KeyError, OSError, subprocess.SubprocessError) as error:
        parser.exit(1, str(error) + "\n")


if __name__ == "__main__":
    main()
