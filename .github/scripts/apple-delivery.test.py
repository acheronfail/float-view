"""Exercise the shared runner without credentials, network access or Apple tools."""
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("delivery", Path(__file__).with_name("apple-delivery.py"))
delivery = importlib.util.module_from_spec(spec)
spec.loader.exec_module(delivery)


class DeliveryTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        env = patch.dict(os.environ, {
            "RUNNER_TEMP": folder.name, "GITHUB_RUN_ID": "123", "GITHUB_RUN_ATTEMPT": "1",
            "GITHUB_REPOSITORY": "owner/repo", "FLOAT_VIEW_BUILD_NUMBER": "75",
            "IOS_DELIVERY": "upload", "MAC_DELIVERY": "upload",
            "IOS_ARTIFACT": "ios-signed", "MAC_ARTIFACT": "mac-signed",
            "ASC_IOS_APP_ID": "101", "ASC_MAC_APP_ID": "202",
        }, clear=True)
        env.start()
        self.addCleanup(env.stop)

    def execute(self, operation):
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            return delivery.main(operation)

    def test_each_manual_check_downloads_only_its_own_artifact_and_never_uploads(self):
        for platform, other, app in [("ios", "mac", "101"), ("mac", "ios", "202")]:
            with patch.dict(os.environ, {platform.upper() + "_DELIVERY": "check",
                                         other.upper() + "_DELIVERY": "none"}):
                with patch.object(delivery, "github") as github:
                    self.assertEqual(self.execute(delivery.download), 0)
                    github.assert_called_once()
                    self.assertIn(platform + "-signed", github.call_args.args)
                with patch.object(delivery.subprocess, "run") as run:
                    self.assertEqual(self.execute(delivery.deliver), 0)
                    run.assert_called_once()
                    command = run.call_args.args[0]
                    self.assertIn(f"backends/apple/{platform}-upload.py", command)
                    self.assertIn("--check-only", command)
                    env = run.call_args.kwargs["env"]
                    self.assertEqual(env["ASC_APP_ID"], app)
                    self.assertNotIn("ASC_" + other.upper() + "_APP_ID", env)

    def test_download_failure_never_delivers_partial_files_or_blocks_peer(self):
        def github(*args):
            if "mac-signed" in args:
                raise ValueError("download failed")
        with patch.object(delivery, "github", side_effect=github):
            self.assertEqual(self.execute(delivery.download), 1)
        with patch.object(delivery.subprocess, "run") as run:
            self.assertEqual(self.execute(delivery.deliver), 1)
            run.assert_called_once()
            self.assertIn("backends/apple/ios-upload.py", run.call_args.args[0])

    def test_both_processes_finish_even_if_either_fails(self):
        with patch.object(delivery, "github"):
            self.assertEqual(self.execute(delivery.download), 0)
        for failed in ["101", "202", None]:
            barrier = threading.Barrier(2, timeout=5)
            completed = []

            def run(command, *, env, check):
                self.assertNotIn("--check-only", command)
                barrier.wait()
                if env["ASC_APP_ID"] == failed:
                    raise subprocess.CalledProcessError(1, command)
                completed.append(env["ASC_APP_ID"])

            with patch.object(delivery.subprocess, "run", side_effect=run):
                self.assertEqual(self.execute(delivery.deliver), int(failed is not None))
            self.assertEqual(set(completed), {"101", "202"} - {failed})

    def test_rerun_scopes_history_and_receipts_to_run_platform_and_build(self):
        os.environ.update(GITHUB_RUN_ATTEMPT="2", IOS_DELIVERY="none")
        previous = {"name": "apple-upload", "run_attempt": 1, "conclusion": "cancelled",
                    "runner_id": 0, "steps": 0}
        prefix = "mac-store-upload-receipt-75-attempt-"
        with patch.object(delivery, "github", side_effect=["", prefix + "1\n", "", json.dumps(previous)]) as gh:
            self.assertEqual(self.execute(delivery.download), 0)
            self.assertIn(prefix + "*", gh.call_args_list[2].args)
            self.assertIn("repos/owner/repo/actions/runs/123/jobs?filter=all&per_page=100", gh.call_args.args)
        self.assertEqual(json.loads((self.root / "mac-delivery/prior/jobs.json").read_text()), [previous])

    def test_workflow_shares_frontend_and_keeps_delivery_isolated(self):
        workflow = (Path(__file__).resolve().parents[1] / "workflows/build-apps.yml").read_text()
        self.assertIn("queue: max", workflow)
        self.assertEqual(workflow.count("npm run build"), 1)
        self.assertEqual(workflow.count("- *restore-frontend"), 4)
        direct = workflow.split("\n  apple-direct:\n")[1].split("\n  ios-store:\n")[0]
        self.assertIn("runs-on: xcode-27", direct)
        self.assertIn("if: needs.prepare.outputs.ios-enabled == 'true'\n        run: just ipa", direct)
        self.assertIn("if: needs.prepare.outputs.macos-enabled == 'true'\n        id: macos", direct)
        upload = workflow.split("\n  apple-upload:\n")[1].split("\n  apk:\n")[0]
        self.assertIn("environment: apple-store-upload", upload)
        self.assertIn("!cancelled()", upload)
        self.assertIn("needs: [prepare, ios-store, mac-store]", upload)
        self.assertNotIn("P12", upload)
        self.assertNotIn("ASC_API_PRIVATE_KEY_BASE64", workflow.replace(upload, ""))
        for platform in ["ios", "mac"]:
            self.assertIn(f"needs.{platform}-store.result == 'success'", upload)
            self.assertIn(f"name: {platform}-store-upload-receipt-", upload)


if __name__ == "__main__":
    unittest.main()
