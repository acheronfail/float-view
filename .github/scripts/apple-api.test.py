"""Exercise App Store Connect transport without network access or a team key."""
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import urllib.error

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backends/apple"))
import apple_api as api


class UploadAPITests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.package = Path(temp.name) / "Float View.ipa"
        self.package.write_bytes(b"abcdef")
        self.client = api.AppleAPI("TESTKEY123", "issuer", "unused")
        self.client.bearer = lambda: "fixture"
        self.record = {"version": "1.0.0", "buildNumber": "123"}
        self.part = {"method": "PUT", "url": "https://example.test/part?signature=sensitive",
                     "offset": 0, "length": 3, "requestHeaders": [{"name": "X-Test", "value": "one"}]}
        self.operations = [dict(self.part, offset=3), self.part]
        self.responses = [
            {"data": {"type": "buildUploads", "id": "upload"}},
            {"data": {"type": "buildUploadFiles", "id": "file", "attributes": {"uploadOperations": self.operations}}},
            None, None, {"data": {"type": "buildUploadFiles", "id": "file"}},
        ]

    def test_sign_and_verify_es256_token_without_disk_or_key_environment(self):
        key = subprocess.check_output(["node", "-e", """
            const {privateKey} = require('node:crypto').generateKeyPairSync('ec', {namedCurve: 'P-256'});
            process.stdout.write(privateKey.export({type:'pkcs8',format:'pem'}));
        """])
        env = {"ASC_API_KEY_ID": "TESTKEY123", "ASC_API_ISSUER_ID": "00000000-0000-4000-8000-000000000001",
               "ASC_API_PRIVATE_KEY_BASE64": base64.b64encode(key).decode()}
        with patch.dict(os.environ, env), api.credentials() as client:
            self.assertNotIn("ASC_API_PRIVATE_KEY_BASE64", os.environ)
            token = client.bearer()
            self.assertEqual(token, client.bearer())
            header, claims, sig = token.split(".")
            self.assertEqual(json.loads(base64.urlsafe_b64decode(header + "=="))["kid"], "TESTKEY123")
            payload = json.loads(base64.urlsafe_b64decode(claims + "=="))
            self.assertEqual(payload["iss"], env["ASC_API_ISSUER_ID"])
            self.assertEqual(payload["aud"], "appstoreconnect-v1")
            self.assertLessEqual(payload["exp"] - payload["iat"], 1200)
            subprocess.run(["node", "-e", """
                const {key,token} = JSON.parse(require('fs').readFileSync(0,'utf8'));
                const [header,claims,signature] = token.split('.');
                const ok = require('crypto').verify('sha256', Buffer.from(header+'.'+claims),
                    {key, dsaEncoding:'ieee-p1363'}, Buffer.from(signature, 'base64url'));
                process.exit(ok ? 0 : 1);
            """], input=json.dumps({"key":key.decode(), "token":token}), text=True, check=True)

    def test_delete_placement_expects_no_content(self):
        with patch.object(api.urllib.request, "build_opener") as opener:
            response = opener.return_value.open.return_value.__enter__.return_value
            response.status = 204
            self.client.request("DELETE", "/v1/appAssetLibraryPlacements/old")
            response.read.assert_not_called()
            self.assertEqual(opener.return_value.open.call_args.args[0].get_method(), "DELETE")

    def test_both_assets_use_correct_metadata_and_scoped_authorization(self):
        for platform, suffix in [("IOS", "ipa"), ("MAC_OS", "pkg")]:
            package = self.package.with_suffix("." + suffix)
            package.write_bytes(b"abcdef")
            receipt = {}
            with patch.object(api, "send", side_effect=self.responses) as send:
                self.client.upload(package, self.record, platform, "123456", receipt.update)
            calls = [call.args[0] for call in send.call_args_list]
            self.assertEqual([r.get_method() for r in calls], ["POST", "POST", "PUT", "PUT", "PATCH"])
            self.assertEqual([r.selector for r in [calls[0], calls[1], calls[4]]],
                             ["/v1/buildUploads", "/v1/buildUploadFiles", "/v1/buildUploadFiles/file"])
            build, file, finish = [json.loads(r.data)["data"] for r in [calls[0], calls[1], calls[4]]]
            self.assertEqual(build["attributes"], {"cfBundleShortVersionString": "1.0.0", "cfBundleVersion": "123",
                                                   "platform": platform})
            self.assertEqual(build["relationships"]["app"]["data"], {"type": "apps", "id": "123456"})
            self.assertEqual(file["attributes"], {"fileName": package.name, "fileSize": 6, "assetType": "ASSET",
                                                  "uti": "com.apple." + suffix})
            self.assertEqual(file["relationships"]["buildUpload"]["data"]["id"], "upload")
            self.assertEqual([r.data for r in calls[2:4]], [b"abc", b"def"])
            for request in calls:
                if request.get_method() == "PUT":
                    self.assertFalse(request.has_header("Authorization"))
                    self.assertEqual(request.get_header("X-test"), "one")
                else:
                    self.assertEqual(request.get_header("Authorization"), "Bearer fixture")
            self.assertEqual(finish["attributes"], {"uploaded": True, "sourceFileChecksums": {
                "file": {"algorithm": "MD5", "hash": hashlib.md5(b"abcdef", usedforsecurity=False).hexdigest()}}})
            self.assertEqual(receipt, {"buildUploadId": "upload", "buildUploadFileId": "file"})

    def test_reject_insecure_or_incomplete_operations_before_transfer(self):
        for change in [{"url": "http://example.test"}, {"offset": 1}, {"offset": 4}, {"length": -1},
                       {"method": "POST"}, {"length": 4}]:
            with patch.object(api, "send") as send, self.assertRaises(ValueError):
                api.upload_parts(self.package, [self.part, {**self.operations[0], **change}], 6)
            send.assert_not_called()

    def test_failed_part_or_commit_never_retries_and_preserves_both_ids(self):
        for index in [2, 3, 4]:
            responses = self.responses.copy()
            responses[index] = ValueError("uncertain")
            receipt = {}
            with patch.object(api, "send", side_effect=responses) as send, self.assertRaisesRegex(ValueError, "uncertain"):
                self.client.upload(self.package, self.record, "IOS", "123456", receipt.update)
            self.assertEqual(send.call_count, index + 1)
            self.assertEqual(receipt, {"buildUploadId": "upload", "buildUploadFileId": "file"})

    def test_http_errors_do_not_print_signed_url(self):
        error = urllib.error.HTTPError(self.part["url"], 403, "sensitive", {}, None)
        with patch.object(api.urllib.request, "build_opener") as opener:
            opener.return_value.open.side_effect = error
            with self.assertRaisesRegex(ValueError, "HTTP 403") as caught:
                api.upload_parts(self.package, self.operations, 6)
            self.assertNotIn("sensitive", str(caught.exception))
            self.assertIs(opener.call_args.args[0], api.NoRedirect)


if __name__ == "__main__":
    unittest.main()
