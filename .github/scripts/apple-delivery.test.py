"""Verify Mac to Linux package handoff and independent recovery."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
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
            "RUNNER_TEMP": folder.name, "GITHUB_RUN_ID": "123", "GITHUB_RUN_ATTEMPT": "2",
            "GITHUB_REPOSITORY": "owner/repo", "FLOAT_VIEW_BUILD_NUMBER": "75",
        }, clear=True)
        env.start()
        self.addCleanup(env.stop)
        self.record = self.root / "export.json"
        self.record.write_text(json.dumps({"ci": {"buildAttempt": "1"}}))
        self.name = delivery.identity("ios", self.root)

    def test_require_exact_record_even_when_reused(self):
        with patch.object(delivery, "github") as github:
            delivery.download("ios", self.name, self.root)
            self.assertIn("123", github.call_args.args)
            self.assertIn(self.name, github.call_args.args)
            self.record.write_text(json.dumps({"ci": {"buildAttempt": "1"}, "ipaSHA256": "changed"}))
            with self.assertRaisesRegex(ValueError, "changed"):
                delivery.download("ios", self.name, self.root)
            for wrong in [self.name.replace("ios", "mac"), self.name.replace("-75-", "-99-"), self.name + "*"]:
                with self.assertRaisesRegex(ValueError, "Invalid"):
                    delivery.download("ios", wrong, self.root)
            self.assertEqual(github.call_count, 2)

    def test_retry_reuses_only_one_native_verified_prior_attempt(self):
        with patch.object(delivery, "github"), patch.object(delivery, "verify", return_value=self.name) as verify:
            self.assertEqual(delivery.retained("ios", self.root, [self.name]), self.name)
            verify.assert_called_once_with("ios", self.root)
            self.assertEqual(delivery.retained("mac", self.root, [self.name]), "")
            with self.assertRaisesRegex(ValueError, "Ambiguous"):
                delivery.retained("ios", self.root, [self.name, self.name])
            os.environ["GITHUB_RUN_ATTEMPT"] = "1"
            with self.assertRaisesRegex(ValueError, "prior"):
                delivery.retained("ios", self.root, [self.name])
            os.environ["GITHUB_RUN_ATTEMPT"] = "2"
            verify.side_effect = ValueError("invalid signature")
            with self.assertRaisesRegex(ValueError, "signature"):
                delivery.retained("ios", self.root, [self.name])

    def test_rerun_scopes_history_and_receipts_to_run_platform_and_build(self):
        previous = {"name": "mac-upload", "run_attempt": 1, "conclusion": "cancelled",
                    "runner_id": 0, "steps": 0}
        prefix = "mac-store-upload-receipt-75-attempt-"
        with patch.object(delivery, "github", side_effect=[prefix + "1\n", "", json.dumps(previous)]) as gh, \
             patch.object(delivery, "download"), patch.dict(os.environ, SIGNED_ARTIFACT="fixture"):
            delivery.main("download", "mac")
            self.assertIn(prefix + "*", gh.call_args_list[1].args)
            self.assertIn("repos/owner/repo/actions/runs/123/jobs?filter=all&per_page=100", gh.call_args.args)
            self.assertIn('select(.name == "mac-upload")', gh.call_args.args[-1])
        self.assertEqual(json.loads((self.root / "prior/jobs.json").read_text()), [previous])

    def test_workflow_shares_setup_and_keeps_delivery_isolated(self):
        workflow = (Path(__file__).resolve().parents[1] / "workflows/build-apps.yml").read_text()
        self.assertIn("queue: max", workflow)
        self.assertEqual(workflow.count("npm run build"), 1)
        self.assertEqual(workflow.count("- *restore-frontend"), 5)
        self.assertEqual(workflow.count("runs-on: xcode-27"), 2)
        self.assertNotIn("runs-on: macos", workflow)
        direct = workflow.split("\n  apple-direct:\n")[1].split("\n  apple-store:\n")[0]
        self.assertIn("if: needs.prepare.outputs.ios-enabled == 'true'\n        run: just ipa", direct)
        self.assertIn("if: needs.prepare.outputs.macos-enabled == 'true'\n        id: macos", direct)
        signing = workflow.split("\n  apple-store:\n")[1].split("\n  ios-upload:\n")[0]
        self.assertEqual(signing.count("brew install"), 1)
        self.assertEqual(signing.count("with-apple-signing-identity.sh"), 2)
        self.assertLess(signing.index("id: retain-ios"), signing.index("id: build-mac"))
        self.assertNotIn("continue-on-error", signing)
        self.assertNotIn("ASC_API_PRIVATE_KEY_BASE64", signing)
        for platform, other in [("ios", "mac"), ("mac", "apk")]:
            self.assertIn(f"steps.retain-{platform}.outcome == 'success'", signing)
            self.assertIn(f"!cancelled() && steps.shared.outcome == 'success' && env.BUILD_{platform.upper()}", signing)
            self.assertIn(f"apple-delivery.py verify {platform}", signing)
            job = workflow.split(f"\n  {platform}-upload:\n")[1].split(f"\n  {other}:\n")[0]
            self.assertIn("runs-on: ubuntu-24.04", job)
            self.assertIn("environment: apple-store-upload", job)
            self.assertIn("!cancelled()", job)
            self.assertIn("needs: [prepare, apple-store]", job)
            self.assertIn(f"needs.apple-store.outputs.{platform}-artifact != ''", job)
            self.assertIn(f"APP_ID_VARIABLE: ASC_{platform.upper()}_APP_ID", job)
            self.assertNotIn("P12", job)
        self.assertIn("steps: *apple-upload", workflow)
        self.assertIn("check) args+=(--check-only)", workflow)
        self.assertIn("vars.MACOS_STORE_UPLOAD_ENABLED == 'true'", workflow)
        self.assertEqual(workflow.count("secrets.ASC_API_PRIVATE_KEY_BASE64"), 1)


if __name__ == "__main__":
    unittest.main()
