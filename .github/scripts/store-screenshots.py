"""Synchronize the numbered galleries from just store-screenshots."""
import argparse
import hashlib
import importlib.util
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backends/apple"))
import apple_api as apple
from apple_api import require

spec = importlib.util.spec_from_file_location("play", Path(__file__).with_name("android-upload.py"))
play = importlib.util.module_from_spec(spec)
spec.loader.exec_module(play)

FILES = ("01-live.jpg", "02-charts.jpg", "03-tunes.jpg", "04-configuration.jpg", "05-bms.jpg", "06-settings.jpg")
SIZES = {
    "ios/iphone": "1179x2556", "ios/ipad": "2048x2732", "ios/iphone-duo-outer": "1398x2034",
    "macos/mac": "2880x1800", "android/phone": "1440x2560", "android/tablet": "2048x2732",
}
ARTWORK = {
    "ios/creative/header.png": ("PRODUCT_PAGE_HEADER_ASSET", "3840x1646"),
    "ios/creative/search.png": ("APP_STORE_SEARCH_RESULTS_ASSET", "3840x2560"),
}
SCREENSHOT = "APP_SCREENSHOT"
STORES = {"ios": ("ios",), "macos": ("macos",), "apple": ("ios", "macos"),
          "google": ("android",), "all": ("ios", "macos", "android")}
PLAY_GROUPS = {"phoneScreenshots": "android/phone", "sevenInchScreenshots": "android/tablet",
               "tenInchScreenshots": "android/tablet"}
APPLE_APPS = {"ios": ("IOS", "fail.acheron.floatview"), "macos": ("MAC_OS", "fail.acheron.floatview.macos")}
DISPLAYS = {
    "ios/iphone": ("IPHONE_APP_STORE", "IPHONE_DYNAMIC_ISLAND_MEDIUM_DISPLAY"),
    "ios/iphone-duo-outer": ("IPHONE_APP_STORE", "IPHONE_DUO"),
    "ios/ipad": ("IPAD_APP_STORE", "IPAD_13_DISPLAY"),
    "macos/mac": ("MAC_APP_STORE", "DEFAULT"),
}


def checked_id(value):
    require(isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9._~-]{1,256}", value)
            and value not in (".", ".."), "Invalid store resource ID")
    return value


def language(value):
    require(re.fullmatch(r"[A-Za-z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,3}", value), "Invalid store locale")
    return value


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def validate_image(path, size):
    require(not path.is_symlink() and path.is_file() and 0 < path.stat().st_size <= 16_000_000,
            f"Invalid file or size at {path}")
    data = path.read_bytes()
    if path.suffix == ".png":
        # PNG IHDR color type 2 is truecolor without an alpha channel.
        require(data.startswith(b"\x89PNG\r\n\x1a\n") and data[24:26] == b"\x08\x02",
                f"Expected 8-bit RGB PNG at {path}")
        codec = "png"
    else:
        require(len(data) <= 8_000_000 and data.startswith(b"\xff\xd8") and data.endswith(b"\xff\xd9"),
                f"Invalid JPEG {path}")
        codec = "jpeg"
    check = subprocess.run(["magick", "-limit", "width", "4096", "-limit", "height", "4096",
                            "-regard-warnings", codec + ":-", "-format", "%wx%h", "info:"],
                           input=data, capture_output=True, timeout=15,
                           env={k: os.environ[k] for k in ("PATH", "TMPDIR") if k in os.environ})
    require(check.returncode == 0 and check.stdout.decode() == size, f"Expected {size} {codec} at {path}")
    return hashlib.sha256(data).hexdigest()


def galleries(root, platforms):
    result = {}
    for group, size in SIZES.items():
        if group.split("/")[0] not in platforms:
            continue
        folder = root / group
        require(folder.is_dir() and folder.resolve() == folder, f"Missing or linked folder {group}")
        require(sorted(p.name for p in folder.iterdir() if not p.name.startswith(".")) == list(FILES),
                f"Expected exactly six numbered JPEGs in {group}")
        files = {}
        for name in FILES:
            path = folder / name
            files[validate_image(path, size)] = path
        require(len(files) == len(FILES), f"Duplicate screenshots in {group}")
        result[group] = files
    if "ios" in platforms:
        folder = root / "ios/creative"
        require(not folder.is_symlink(), "Linked creative folder")
        if folder.exists():
            for name, (_, size) in ARTWORK.items():
                path = root / name
                result[name] = {validate_image(path, size): path}
        else:
            print("No ios/creative folder. Leaving Header and Search Results unchanged.")
    return result


def report(label, before, desired):
    if before == list(desired):
        print(f"{label}: unchanged")
        return False
    changes = [path.name for i, (key, path) in enumerate(desired.items()) if i >= len(before) or before[i] != key]
    print(f"{label}: replace {len(before)} with {len(desired)}, changed positions {', '.join(changes) or 'remove extras'}")
    return True


class Play:
    def __init__(self, token, locale):
        self.token = token
        self.locale = locale
        self.edit = None
        self.changes = {}

    def call(self, method, suffix="", data=None):
        url = play.BASE + ("/" + self.edit if self.edit else "") + suffix
        if data is not None:
            url = url.replace("/androidpublisher/v3/", "/upload/androidpublisher/v3/") + "?uploadType=media"
            return play.request(method, url, data, self.token, "image/jpeg")
        return play.request(method, url, b"{}" if method == "POST" else None, self.token)

    def images(self, path):
        images = self.call("GET", path).get("images", [])
        require(len(images) <= 8 and all(re.fullmatch("[0-9a-fA-F]{64}", i["sha256"]) for i in images),
                "Unexpected Play gallery or checksum")
        return [(checked_id(i["id"]), i["sha256"].lower()) for i in images]

    def preview(self, files):
        print("Google Play: opening a temporary edit. Do not run other Play edits concurrently.")
        self.edit = checked_id(self.call("POST")["id"])
        locale = language(self.locale or self.call("GET", "/details")["defaultLanguage"])
        listings = self.call("GET", "/listings").get("listings", [])
        require(any(item["language"] == locale for item in listings), f"Missing Play listing for {locale}")
        for slot, group in PLAY_GROUPS.items():
            path = f"/listings/{locale}/{slot}"
            before = self.images(path)
            if report(f"Play {locale} {slot}", [key for _, key in before], files[group]):
                self.changes[path] = (before, files[group])

    def apply(self):
        if not self.changes:
            return
        for path, (before, desired) in self.changes.items():
            print("Staging Play " + path)
            # Uploads append. Keep the longest prefix already present in order.
            pending = list(desired.items())
            for identifier, old in before:
                if pending and old == pending[0][0]:
                    pending.pop(0)
                else:
                    self.call("DELETE", path + "/" + identifier)
            for key, file in pending:
                data = file.read_bytes()
                require(hashlib.sha256(data).hexdigest() == key, "Screenshot changed since preview")
                self.call("POST", path, data)
            require([key for _, key in self.images(path)] == list(desired), "Play staged hashes or order differ")
        self.call("POST", ":validate")
        # A lost commit response is ambiguous. Never automatically repeat or cancel it.
        try:
            result = self.call("POST", ":commit?changesInReviewBehavior=ERROR_IF_IN_REVIEW")
        except play.GoogleError:
            raise
        except Exception:
            self.edit = None
            raise
        identifier, self.edit = self.edit, None
        require(result["id"] == identifier, "Unexpected Play commit response")
        print("Google Play committed the verified edit.")

    def discard(self):
        if self.edit:
            self.call("DELETE")
            print("Discarded temporary Play edit.")


def relationship(kind, identifier):
    return {"data": {"type": kind, "id": identifier}}


def rows(api, path, **query):
    result = api.request("GET", "/v1/" + path + "?" + urlencode(query))
    require(not result.get("links", {}).get("next"), f"Incomplete Apple results for {path}")
    return result["data"]


def one(items, message):
    matches = list(items)
    require(len(matches) == 1, message)
    return matches[0]


def profiles(api, files):
    refs = rows(api, "appAssetLibraryRefData", **{
        "filter[placementTypes]": ",".join([SCREENSHOT] + [t for f, (t, _) in ARTWORK.items() if f in files]),
        "fields[appAssetLibraryRefData]": "placementProfileGroups,placementTypes",
    })
    groups = [group for ref in refs for group in ref["attributes"]["placementProfileGroups"]]
    result = {}
    for folder in (DISPLAYS.keys() | ARTWORK.keys()) & files.keys():
        if folder in ARTWORK:
            placement_type = ARTWORK[folder][0]
            group = "DEFAULT_PROFILE"
        else:
            placement_type = SCREENSHOT
            ids = {g["placementProfileGroupId"] for g in groups
                   if (g["platform"], g["displayClassId"]) == DISPLAYS[folder]}
            group = one(ids, f"Missing or ambiguous Apple screenshot profile for {folder}")
        specs = {spec for ref in refs for kind in ref["attributes"]["placementTypes"]
                 if kind["placementTypeId"] == placement_type for m in kind["specMappings"]
                 if m["placementGroupId"] == group for spec in m["specs"]}
        require(specs, f"No compatible Apple specifications for {folder}")
        result[folder] = (placement_type, group, specs)
    return result


IMAGES = "appAssetLibraryImages"
PLACEMENTS = "appAssetLibraryPlacements"
LOCALIZATIONS = "appStoreVersionLocalizations"
EDITABLE = ("PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED")
PLACED = {"ACTIVE", "PARENT_PREPARE_FOR_SUBMISSION"}
READY = {"COMPLETE", "PREPARE_FOR_SUBMISSION", "READY_FOR_REVIEW", "ACCEPTED", "APPROVED"}


def image_key(image, category):
    attrs = image["attributes"]
    if attrs["state"] in READY and attrs["category"] == category:
        match = re.fullmatch(r"fv-([0-9a-f]{64})\.(?:jpg|png)", attrs["fileName"])
        if match:
            return match[1]
    return None


class Apple:
    def __init__(self, api, platform, locale):
        self.api = api
        self.platform = platform
        self.locale = locale
        self.changes = {}

    def preview(self, files, groups):
        platform, bundle = APPLE_APPS[self.platform]
        # Apple's filter for the iOS bundle also returns the .macos sibling.
        apps = rows(self.api, "apps", **{"filter[bundleId]": bundle})
        app = one((a for a in apps if a["attributes"]["bundleId"] == bundle), f"Expected one app for {bundle}")
        app_id = checked_id(app["id"])
        self.locale = language(self.locale or app["attributes"]["primaryLocale"])
        versions = rows(self.api, f"apps/{app_id}/appStoreVersions",
                        **{"filter[platform]": platform, "filter[appVersionState]": ",".join(EDITABLE)})
        version = one((v for v in versions if v["attributes"]["platform"] == platform
                       and v["attributes"]["appVersionState"] in EDITABLE),
                      f"Expected one {platform} version in Prepare for Submission or Developer Rejected")
        self.label = f"{platform} {version['attributes']['versionString']} {self.locale}"
        localizations = rows(self.api, f"appStoreVersions/{checked_id(version['id'])}/{LOCALIZATIONS}",
                             **{"filter[locale]": self.locale})
        loc = one((loc for loc in localizations if loc["attributes"]["locale"] == self.locale),
                  f"Missing localization for {self.label}")
        self.loc = checked_id(loc["id"])
        self.library = checked_id(self.api.request("GET", f"/v1/apps/{app_id}/assetLibrary")["data"]["id"])
        for folder, desired in files.items():
            if folder.startswith(self.platform + "/"):
                placement_type, group, specs = groups[folder]
                before = self.current(placement_type, group)
                if report(f"{self.label} {folder}", [key for _, key in before], desired):
                    self.changes[placement_type, group] = (before, desired, specs)

    def current(self, placement_type, group):
        query = {"filter[placementType]": placement_type, "filter[placementGroup]": group,
                 "sort": "placementGroupPosition", "include": "image"}
        result = self.api.request("GET", f"/v1/{LOCALIZATIONS}/{self.loc}/placements?" + urlencode(query))
        require(not result.get("links", {}).get("next"), "Incomplete placement list")
        images = {i["id"]: i for i in result.get("included", []) if i["type"] == IMAGES}
        ordered = []
        for item in result["data"]:
            attrs = item["attributes"]
            require(attrs["placementType"] == placement_type and attrs["placementGroup"] == group
                    and attrs["state"] in PLACED, "Unexpected Apple placement or state")
            require("image" in item["relationships"] and attrs.get("mediaType", "IMAGE") == "IMAGE",
                    f"Refusing to replace a video in {placement_type}")
            image = images[item["relationships"]["image"]["data"]["id"]]
            category = "APP_SCREENSHOTS_AND_PREVIEWS" if placement_type == SCREENSHOT else "CREATIVE_ASSETS"
            ordered.append((checked_id(item["id"]), image_key(image, category)))
        require(len(ordered) <= (10 if placement_type == SCREENSHOT else 1), "Unexpected Apple placement count")
        return ordered

    def prepare(self, key, path, specs):
        name = "fv-" + key + path.suffix
        category = "CREATIVE_ASSETS" if path.suffix == ".png" else "APP_SCREENSHOTS_AND_PREVIEWS"
        existing = rows(self.api, f"appAssetLibraries/{self.library}/images", **{"filter[referenceName]": name})
        for image in existing:
            if image_key(image, category) == key:
                require(image["attributes"]["specId"] in specs, f"Incompatible Apple image size for {path}")
                return checked_id(image["id"])
        require(not existing, f"Check unfinished library upload for {name}")
        size = path.stat().st_size
        require(digest(path) == key, "Screenshot changed since preview")
        created = self.api.request("POST", "/v1/" + IMAGES, {
            "type": IMAGES, "attributes": {"fileName": name, "fileSize": size, "referenceName": name,
                                          "category": category},
            "relationships": {"assetLibrary": relationship("appAssetLibraries", self.library)},
        })["data"]
        identifier = checked_id(created["id"])
        apple.upload_parts(path, created["attributes"]["uploadOperations"], size)
        require(digest(path) == key, "Screenshot changed during upload")
        url = f"/v1/{IMAGES}/{identifier}"
        image = self.api.request("PATCH", url, {"type": IMAGES, "id": identifier, "attributes": {"uploaded": True}})["data"]
        for attempt in range(31):
            if attempt:
                time.sleep(2)
                image = self.api.request("GET", url)["data"]
            require(image["id"] == identifier, "Unexpected Apple upload response")
            if image_key(image, category) == key:
                require(image["attributes"]["specId"] in specs, f"Incompatible Apple image size for {path}")
                return identifier
            require(image["attributes"]["state"] in ("AWAITING_UPLOAD", "UPLOAD_COMPLETE"),
                    f"Apple failed to process {path.name}")
        raise ValueError(f"Apple processing timed out for {path.name}")

    def remove(self, identifier):
        self.api.request("DELETE", f"/v1/{PLACEMENTS}/{identifier}")

    def apply(self):
        for (placement_type, group), (before, desired, specs) in self.changes.items():
            print(f"Updating {self.label} {placement_type} {group}")
            limit = 10 if placement_type == SCREENSHOT else 1
            keep = {}
            obsolete = []
            for identifier, key in before:
                if key in desired and key not in keep:
                    keep[key] = identifier
                else:
                    obsolete.append(identifier)
            new = {key: self.prepare(key, path, specs) for key, path in desired.items() if key not in keep}
            require(self.current(placement_type, group) == before, "Apple placements changed since preview")
            scope = {"appStoreVersionLocalization": relationship(LOCALIZATIONS, self.loc)}
            for key, image in new.items():
                if len(keep) + len(obsolete) >= limit:
                    self.remove(obsolete.pop())
                placement = self.api.request("POST", "/v1/" + PLACEMENTS, {
                    "type": PLACEMENTS, "attributes": {"placementGroup": group, "placementType": placement_type},
                    "relationships": {**scope, "image": relationship(IMAGES, image)},
                })["data"]
                require(placement["attributes"]["state"] in PLACED,
                        "Check Apple placement processing before retrying")
                keep[key] = checked_id(placement["id"])
            for identifier in obsolete:
                self.remove(identifier)
            if placement_type == SCREENSHOT:
                order = [relationship(PLACEMENTS, keep[key])["data"] for key in desired]
                kind = "appAssetLibraryPlacementOrderingRequests"
                self.api.request("POST", "/v1/" + kind, {
                    "type": kind, "attributes": {"placementGroup": group},
                    "relationships": {**scope, "orderedPlacements": {"data": order}},
                })
            require(self.current(placement_type, group) == [(keep[key], key) for key in desired], "Apple gallery verification failed")
            print(f"Verified {self.label} {placement_type} {group}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", nargs="?", default="")
    parser.add_argument("--store", choices=STORES, default="all")
    parser.add_argument("--locale", default="", help="Existing locale, defaults to each app's primary language")
    parser.add_argument("--apply", action="store_true", help="Write the selected screenshot groups")
    parser.add_argument("--local-only", action="store_true", help="Validate files without credentials or network")
    args = parser.parse_args()
    if args.locale:
        language(args.locale)
    if args.folder:
        root = Path(args.folder).resolve()
    else:
        require(not args.apply, "Specify the reviewed screenshot directory to upload")
        exports = [p for p in (ROOT / ".local").glob("store-screenshots-*")
                   if re.fullmatch(r"store-screenshots-\d{8}T\d{6}Z", p.name) and p.is_dir() and not p.is_symlink()]
        require(exports, "Run just store-screenshots first or give an export directory")
        root = max(exports)
    print("Checking", root)
    platforms = STORES[args.store]
    files = galleries(root, platforms)
    print(f"Validated {sum(map(len, files.values()))} store images.")
    if args.local_only:
        return
    stores = []
    google = None
    try:
        if args.store != "google":
            with apple.credentials() as api:
                groups = profiles(api, files)
                for platform in platforms:
                    if platform in APPLE_APPS:
                        store = Apple(api, platform, args.locale)
                        store.preview(files, groups)
                        stores.append(store)
        if "android" in platforms:
            google = Play(play.authenticate(), args.locale)
            google.preview(files)
            stores.append(google)
        if args.apply:
            for store in stores:
                store.apply()
        else:
            print("Preview only. No listing changes.")
    finally:
        if google:
            google.discard()


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Never print response bodies, signed URLs, credentials or remote exception traces.
        if isinstance(error, play.GoogleError):
            print(f"Google Play HTTP {error.code}. Check permissions and current edit status.", file=sys.stderr)
        elif type(error) is ValueError:
            print(error, file=sys.stderr)
        elif isinstance(error, FileNotFoundError):
            print("Missing file or tool. Check ImageMagick, Node and OpenSSL.", file=sys.stderr)
        else:
            print(f"Store sync stopped ({type(error).__name__}). Check credentials and API responses.", file=sys.stderr)
        sys.exit("Inspect the selected stores and preview again before retrying.")
