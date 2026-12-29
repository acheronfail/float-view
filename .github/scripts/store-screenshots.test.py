import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

spec = importlib.util.spec_from_file_location("screens", Path(__file__).with_name("store-screenshots.py"))
s = importlib.util.module_from_spec(spec)
spec.loader.exec_module(s)


class Galleries(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.files = {}
        for group in s.SIZES:
            folder = self.root / group
            folder.mkdir(parents=True)
            self.files[group] = {}
            for name in s.FILES:
                path = folder / name
                path.write_bytes(b"\xff\xd8" + str(path).encode() + b"\xff\xd9")
                self.files[group][s.digest(path)] = path

    def test_input_validation_before_store_access(self):
        mac = self.files["macos/mac"]
        with patch.object(s.subprocess, "run", return_value=Mock(returncode=0, stdout=b"2880x1800")) as run:
            self.assertEqual(s.galleries(self.root, ["macos"]), {"macos/mac": mac})
            run.return_value.stdout = b"1x1"
            with self.assertRaisesRegex(ValueError, "2880x1800"):
                s.galleries(self.root, ["macos"])
            next(iter(mac.values())).unlink()
            with self.assertRaisesRegex(ValueError, "six numbered"):
                s.galleries(self.root, ["macos"])
        for locale in ("en/US", "../", "en?"):
            self.assertRaises(ValueError, s.language, locale)

    def test_creative_folder_is_optional_but_must_be_complete(self):
        with patch.object(s, "validate_image", side_effect=lambda p, size: s.digest(p)):
            self.assertEqual(len(s.galleries(self.root, ["ios"])), 3)
            folder = self.root / "ios/creative"
            folder.mkdir()
            (folder / "header.png").write_bytes(b"header")
            self.assertRaises(FileNotFoundError, s.galleries, self.root, ["ios"])
            (folder / "search.png").write_bytes(b"search")
            self.assertEqual(len(s.galleries(self.root, ["ios"])), 5)
        self.assertRaisesRegex(ValueError, "RGB PNG", s.validate_image, folder / "header.png", "3840x1646")

    def test_no_implicit_upload_directory(self):
        with patch.object(s.sys, "argv", ["sync", "--apply"]):
            self.assertRaisesRegex(ValueError, "reviewed", s.main)

    def play(self, broken=False):
        self.calls = []
        slots = {slot: list(self.files[group]) for slot, group in s.PLAY_GROUPS.items()}
        slots["phoneScreenshots"][1] = "0" * 64

        def send(method, url, data=None, token=None, content_type=None):
            self.calls.append((method, url))
            self.assertEqual(token, "token")
            suffix = url.split("/edits")[1]
            if not suffix or suffix.startswith("/edit:"):
                return {"id": "edit"}
            if suffix == "/edit/details":
                return {"defaultLanguage": "en-AU"}
            if suffix == "/edit/listings":
                return {"listings": [{"language": "en-AU"}]}
            if suffix == "/edit":
                self.assertEqual(method, "DELETE")
                return {}
            self.assertTrue(suffix.startswith("/edit/listings/en-AU/"))
            slot = suffix.split("/")[4].split("?")[0]
            if method == "DELETE":
                slots[slot].remove(suffix.split("/")[-1])
            elif method == "POST":
                self.assertEqual(content_type, "image/jpeg")
                self.assertIn("/upload/androidpublisher/", url)
                slots[slot].append("0" * 64 if broken else hashlib.sha256(data).hexdigest())
            else:
                return {"images": [{"id": key, "sha256": key} for key in slots[slot]]}
        return send

    def test_play_preview_discards_and_upload_verifies_then_commits(self):
        with patch.object(s.play, "request", self.play()):
            store = s.Play("token", "")
            store.preview(self.files)
            store.discard()
            self.assertEqual(self.calls[-1], ("DELETE", s.play.BASE + "/edit"))
            self.assertFalse(any("/upload/" in url or ":commit" in url for _, url in self.calls))
            store = s.Play("token", "")
            store.preview(self.files)
            store.apply()
            store.discard()
            self.assertEqual(sum("/upload/" in url for _, url in self.calls), 5)
            self.assertTrue(self.calls[-2][1].endswith(":validate"))
            self.assertTrue(self.calls[-1][1].endswith(":commit?changesInReviewBehavior=ERROR_IF_IN_REVIEW"))
            again = s.Play("token", "")
            again.preview(self.files)
            self.assertFalse(again.changes)
            again.discard()

    def test_play_lost_commit_response_is_not_retried(self):
        send = self.play()

        def disconnect(method, url, *args):
            result = send(method, url, *args)
            if ":commit" in url:
                raise ValueError("connection lost")
            return result

        with patch.object(s.play, "request", disconnect):
            store = s.Play("token", "")
            store.preview(self.files)
            self.assertRaisesRegex(ValueError, "connection lost", store.apply)
            store.discard()
            self.assertIn(":commit", self.calls[-1][1])
            self.assertEqual(sum(":commit" in url for _, url in self.calls), 1)

    def test_play_rejects_mismatched_staging_and_discards(self):
        with patch.object(s.play, "request", self.play(broken=True)), patch.object(s.play, "authenticate", return_value="token"), \
                patch.object(s, "galleries", return_value=self.files), \
                patch.object(s.sys, "argv", ["sync", "--apply", "--store", "google", str(self.root)]):
            self.assertRaisesRegex(ValueError, "staged", s.main)
            self.assertFalse(any(":commit" in url for _, url in self.calls))
            self.assertEqual(self.calls[-1], ("DELETE", s.play.BASE + "/edit"))

    def apple(self):
        self.folder = "ios/iphone"
        self.keys = list(self.files[self.folder])
        self.placed = ["manual", self.keys[1], self.keys[0]]
        self.mutations = []
        self.versions = [{"id": "v", "attributes": {"appVersionState": "PREPARE_FOR_SUBMISSION",
                                                    "platform": "IOS", "versionString": "1.2"}}]

        def image(key):
            return {"type": s.IMAGES, "id": key, "attributes": {
                "state": "PREPARE_FOR_SUBMISSION", "fileName": f"fv-{key}.jpg",
                "category": "APP_SCREENSHOTS_AND_PREVIEWS", "specId": "size"}}

        def placement(key):
            return {"id": "p-" + key, "attributes": {"placementType": "APP_SCREENSHOT",
                    "placementGroup": "phone", "state": "ACTIVE"},
                    "relationships": {"image": s.relationship(s.IMAGES, key)}}

        def request(method, url, body=None):
            path = urlsplit(url).path
            if method != "GET":
                self.mutations.append(path)
            if path == "/v1/appAssetLibraryRefData":
                return {"data": [{"attributes": {"placementProfileGroups": [{
                    "placementProfileGroupId": "phone", "platform": "IPHONE_APP_STORE",
                    "displayClassId": "IPHONE_DYNAMIC_ISLAND_MEDIUM_DISPLAY"}],
                    "placementTypes": [{"placementTypeId": "APP_SCREENSHOT", "specMappings": [
                        {"placementGroupId": "phone", "specs": ["size"]}]}]}}]}
            if path == "/v1/apps":
                return {"data": [{"id": "43", "attributes": {"bundleId": "fail.acheron.floatview.macos"}},
                                 {"id": "42", "attributes": {"bundleId": "fail.acheron.floatview",
                                                            "primaryLocale": "en-AU"}}]}
            if path == "/v1/apps/42/appStoreVersions":
                return {"data": self.versions}
            if path == "/v1/appStoreVersions/v/appStoreVersionLocalizations":
                return {"data": [{"id": "loc", "attributes": {"locale": "en-AU"}}]}
            if path == "/v1/apps/42/assetLibrary":
                return {"data": {"id": "lib"}}
            if path == "/v1/appStoreVersionLocalizations/loc/placements":
                self.assertEqual(parse_qs(urlsplit(url).query)["sort"], ["placementGroupPosition"])
                return {"data": list(map(placement, self.placed)), "included": list(map(image, self.placed))}
            if path == "/v1/appAssetLibraries/lib/images":
                return {"data": []}
            if path == "/v1/appAssetLibraryImages":
                key = body["attributes"]["fileName"][3:-4]
                return {"data": {"id": key, "attributes": {"uploadOperations": []}}}
            if method == "PATCH":
                self.assertTrue(body["attributes"]["uploaded"])
                return {"data": image(body["id"])}
            if method == "DELETE":
                self.assertEqual(path, "/v1/appAssetLibraryPlacements/p-manual")
                self.placed.remove("manual")
                return
            self.assertEqual(body["relationships"]["appStoreVersionLocalization"]["data"]["id"], "loc")
            if path == "/v1/appAssetLibraryPlacements":
                key = body["relationships"]["image"]["data"]["id"]
                self.placed.append(key)
                return {"data": placement(key)}
            self.assertEqual(path, "/v1/appAssetLibraryPlacementOrderingRequests")
            order = [p["id"][2:] for p in body["relationships"]["orderedPlacements"]["data"]]
            self.assertCountEqual(self.placed, order)
            self.placed = order
            return {}
        api = Mock()
        api.request.side_effect = request
        self.apple_files = {self.folder: self.files[self.folder]}
        self.groups = s.profiles(api, self.apple_files)
        return s.Apple(api, "ios", "")

    def test_creative_placements_share_profile_but_never_reorder(self):
        store = self.apple()
        files = {name: {key: self.root / name} for name, key in zip(s.ARTWORK, self.keys)}
        groups = {name: (kind, "DEFAULT_PROFILE", {"size"}) for name, (kind, _) in s.ARTWORK.items()}
        with patch.object(store, "current", return_value=[("old", None)]):
            store.preview(files, groups)
        self.assertEqual(len(store.changes), 2)
        for folder, (kind, _) in s.ARTWORK.items():
            key = next(iter(files[folder]))
            single = self.apple()
            single.changes = {(kind, "DEFAULT_PROFILE"): store.changes[kind, "DEFAULT_PROFILE"]}
            single.loc, single.label = "loc", "iOS"
            single.api.request = Mock(return_value={"data": {"id": "new", "attributes": {"state": "ACTIVE"}}})
            with patch.object(single, "current", side_effect=[[("old", None)], [("new", key)]]), \
                    patch.object(single, "prepare", return_value="image"):
                single.apply()
            delete, create = single.api.request.call_args_list
            self.assertEqual(delete.args, ("DELETE", "/v1/appAssetLibraryPlacements/old"))
            self.assertEqual(create.args[2]["attributes"], {"placementType": kind, "placementGroup": "DEFAULT_PROFILE"})

    def test_existing_video_is_preserved(self):
        store = self.apple()
        store.loc = "loc"
        store.api.request = Mock(return_value={"data": [{
            "attributes": {"state": "ACTIVE", "mediaType": "VIDEO", "placementType": "PRODUCT_PAGE_HEADER_ASSET",
                           "placementGroup": "DEFAULT_PROFILE"}, "relationships": {"video": {}}}]})
        self.assertRaisesRegex(ValueError, "video", store.current, "PRODUCT_PAGE_HEADER_ASSET", "DEFAULT_PROFILE")

    def test_apple_uses_existing_assets_and_preserves_order(self):
        store = self.apple()
        store.preview(self.apple_files, self.groups)
        self.assertFalse(self.mutations)

        with patch.object(s.apple, "upload_parts") as upload:
            store.apply()
            self.assertEqual(upload.call_count, 4)
            self.assertEqual(self.keys, self.placed)
            again = s.Apple(store.api, "ios", "")
            again.preview(self.apple_files, self.groups)
            self.assertFalse(again.changes)

    def test_apple_accepts_developer_rejected_but_excludes_in_review(self):
        store = self.apple()
        self.versions[0]["attributes"]["appVersionState"] = "DEVELOPER_REJECTED"
        store.preview(self.apple_files, self.groups)
        self.assertIn((s.SCREENSHOT, "phone"), store.changes)
        self.versions[0]["attributes"]["appVersionState"] = "IN_REVIEW"
        with self.assertRaisesRegex(ValueError, "Prepare for Submission"):
            store.preview(self.apple_files, self.groups)
        self.assertFalse(self.mutations)

    def test_apple_rechecks_placement_ids_before_removing_any(self):
        store = self.apple()
        store.preview(self.apple_files, self.groups)
        self.placed.reverse()
        with patch.object(store, "prepare", return_value="image"):
            self.assertRaisesRegex(ValueError, "changed since preview", store.apply)
        self.assertFalse(self.mutations)

    def test_missing_version_or_failed_transfer_does_not_remove_placements(self):
        store = self.apple()
        self.versions.clear()
        with self.assertRaisesRegex(ValueError, "Prepare for Submission"):
            store.preview(self.apple_files, self.groups)
        self.assertFalse(self.mutations)
        store = self.apple()
        store.preview(self.apple_files, self.groups)
        with patch.object(s.apple, "upload_parts", side_effect=ValueError("transfer failed")):
            self.assertRaisesRegex(ValueError, "transfer failed", store.apply)
        self.assertEqual(self.mutations, ["/v1/appAssetLibraryImages"])
        self.assertIn("manual", self.placed)


if __name__ == "__main__":
    unittest.main()
