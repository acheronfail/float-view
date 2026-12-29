"""App Store Connect uploads. No Apple tools or external Python packages."""
import base64
import contextlib
import hashlib
import json
import os
import re
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request


def require(condition, message):
    if not condition:
        raise ValueError(message)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        return None


def send(request, expected, *, stage):
    # Never print signed URLs, JWTs, request headers or the raw Apple response.
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=120) as response:
            require(response.status in expected, f"Unexpected HTTP status during {stage}")
            if request.get_method() == "PUT" or response.status == 204:
                return
            data = response.read(1_048_577)
            require(len(data) <= 1_048_576, "Apple API response exceeded bounds")
            return json.loads(data)
    except urllib.error.HTTPError as error:
        raise ValueError(f"HTTP {error.code} during {stage}. Check Apple and receipts before retrying.") from None
    except (OSError, UnicodeError, json.JSONDecodeError):
        raise ValueError(f"Uncertain response during {stage}. Inspect Apple before retrying.") from None


def upload_parts(path, operations, size):
    require(isinstance(operations, list) and 1 <= len(operations) <= 1024, "Invalid Apple upload operations")
    parts = sorted(operations, key=lambda part: part["offset"])
    offset = 0
    for part in parts:
        length = part["length"]
        url = urllib.parse.urlsplit(part["url"])
        require(part["method"] == "PUT" and url.scheme == "https" and url.hostname
                and not url.username and not url.password and not url.fragment and url.port in (None, 443),
                "Expected a signed HTTPS PUT")
        require(type(part["offset"]) is int and part["offset"] == offset
                and type(length) is int and 0 < length <= 256 * 1024 * 1024, "Invalid Apple upload range")
        offset += length
    require(offset == size, "Apple upload ranges do not cover the entire package")

    # Apple's file checksum is for transport. SHA-256 binds the package to the signing job.
    checksum = hashlib.md5(usedforsecurity=False)
    with path.open("rb") as stream:
        for part in parts:
            data = stream.read(part["length"])
            require(len(data) == part["length"], "Package changed during upload")
            checksum.update(data)
            headers = {h["name"]: h["value"] for h in part.get("requestHeaders", [])}
            request = urllib.request.Request(part["url"], data=data, headers=headers, method="PUT")
            if not request.has_header("Content-type"):
                request.add_header("Content-Type", "application/octet-stream")
            send(request, (200, 201, 204), stage="Apple file transfer")
    return checksum.hexdigest()


class AppleAPI:
    def __init__(self, key, issuer, private_key):
        self.key, self.issuer, self.private_key = key, issuer, private_key
        self.token = None
        self.expiry = 0

    def bearer(self):
        now = int(time.time())
        if self.expiry < now + 60:
            # Node's native signer returns JOSE's fixed-width ES256 format.
            # Pass the PKCS8 key on stdin only, never on disk or the command line.
            result = subprocess.run(["node", "-e", """
                const { sign } = require('node:crypto');
                const { key, header, claims } = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
                const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
                const body = encode(header) + '.' + encode(claims);
                const signature = sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' });
                process.stdout.write(body + '.' + signature.toString('base64url'));
            """], input=json.dumps({
                "key": self.private_key, "header": {"alg": "ES256", "kid": self.key, "typ": "JWT"},
                "claims": {"iss": self.issuer, "iat": now, "exp": now + 900, "aud": "appstoreconnect-v1"},
            }), text=True, capture_output=True, timeout=15)
            require(result.returncode == 0 and len(result.stdout.split(".")) == 3, "Apple token signing failed")
            self.token, self.expiry = result.stdout, now + 900
        return self.token

    def request(self, method, path, body=None):
        url = "https://api.appstoreconnect.apple.com" + path
        headers = {"Authorization": "Bearer " + self.bearer()}
        data = None
        if body is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps({"data": body}).encode()
        request = urllib.request.Request(url, data=data, headers=headers, method=method)
        expected = {"POST": 201, "DELETE": 204}.get(method, 200)
        return send(request, (expected,), stage=f"Apple {method} {path.split('?')[0]}")

    def get(self, path, query=None):
        require(re.fullmatch(r"/v1/(?:apps/[0-9]+|builds)", path), "Unexpected API endpoint")
        if query:
            path += "?" + urllib.parse.urlencode(query)
        return self.request("GET", path)

    def upload(self, package, record, platform, app, save):
        size = package.stat().st_size
        require(0 < size <= 2**31, "Missing or oversized Apple package")
        build = self.request("POST", "/v1/buildUploads", {
            "type": "buildUploads",
            "attributes": {"cfBundleVersion": record["buildNumber"],
                           "cfBundleShortVersionString": record["version"], "platform": platform},
            "relationships": {"app": {"data": {"type": "apps", "id": app}}},
        })["data"]
        require(build["type"] == "buildUploads" and build["id"], "Missing Apple upload ID")
        save(buildUploadId=build["id"])
        file = self.request("POST", "/v1/buildUploadFiles", {
            "type": "buildUploadFiles",
            "attributes": {"fileName": package.name, "fileSize": size, "assetType": "ASSET",
                           "uti": {"IOS": "com.apple.ipa", "MAC_OS": "com.apple.pkg"}[platform]},
            "relationships": {"buildUpload": {"data": {"type": "buildUploads", "id": build["id"]}}},
        })["data"]
        require(file["type"] == "buildUploadFiles" and file["id"], "Missing Apple upload file ID")
        save(buildUploadFileId=file["id"])
        digest = upload_parts(package, file["attributes"]["uploadOperations"], size)
        committed = self.request("PATCH", "/v1/buildUploadFiles/" + urllib.parse.quote(file["id"], safe=""), {
            "type": "buildUploadFiles", "id": file["id"],
            "attributes": {"uploaded": True, "sourceFileChecksums": {"file": {"algorithm": "MD5", "hash": digest}}},
        })["data"]
        require(committed["id"] == file["id"] and committed["type"] == "buildUploadFiles"
                and committed.get("attributes", {}).get("assetDeliveryState", {}).get("state") != "FAILED",
                "Apple did not accept the uploaded file")


@contextlib.contextmanager
def credentials():
    key = os.environ.get("ASC_API_KEY_ID", "")
    issuer = os.environ.get("ASC_API_ISSUER_ID", "")
    encoded = os.environ.pop("ASC_API_PRIVATE_KEY_BASE64", "")
    require(re.fullmatch(r"[A-Z0-9]{10}", key), "Missing/invalid ASC_API_KEY_ID")
    require(re.fullmatch(r"[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}", issuer),
            "Missing/invalid ASC_API_ISSUER_ID")
    require(encoded and len(encoded) <= 8_192, "Missing/oversized API private key secret")
    value = base64.b64decode("".join(encoded.split()), validate=True)
    require(value.startswith(b"-----BEGIN PRIVATE KEY-----") and len(value) <= 4_096, "Expected a PKCS8 private key")
    yield AppleAPI(key, issuer, value.decode("ascii"))
