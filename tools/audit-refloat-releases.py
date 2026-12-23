#!/usr/bin/env python3
"""Materialize and check the tagged Refloat schema corpus without changing fixture authority."""

import argparse
import collections
import hashlib
import json
import re
import runpy
import struct
import subprocess
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TOOLS = runpy.run_path(str(ROOT / "tools/generate-refloat-configuration-fixtures.py"))
FIXTURES = ROOT / "backends/fixtures/refloat-configuration"
AUDIT = ROOT / ".local/refloat-release-audit"


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args])


def digest(data):
    return hashlib.sha256(data).hexdigest()


def config_status(inspector, path, version, xml, schema, signature):
    defaults = path.with_suffix(".defaults.bin")
    defaults.write_bytes(TOOLS["encode_values"](
        schema, {field["name"]: field["default"] for field in schema["fields"]}, signature
    ))
    result = subprocess.run([inspector, path, version, defaults], capture_output=True, text=True)
    if result.returncode:
        raise ValueError(f"{path}: {result.stderr.strip()}")
    facts = dict(token.split("=", 1) for token in result.stdout.split())
    if facts["fingerprint"] != digest(xml) or facts["profile"] != TOOLS["schema_profile_key"](xml):
        raise ValueError(f"Independent fingerprint or schema profile mismatch: {path}")
    if int(facts["wire_signature"]) != signature or int(facts["decoded_values"]) != len(schema["fields"]):
        raise ValueError(f"Independent signature or full values decode mismatch: {path}")
    expected_write_family = str(signature == 421_162_011).lower()
    if facts["limited_write_family"] != expected_write_family:
        raise ValueError(f"Unexpected configuration wire family: {path}")
    if "audited_version" in facts:
        return "audited-profile"
    if "runtime_version" not in facts:
        return "unresolved-identity"
    return "runtime-1.3-wire" if expected_write_family == "true" else "runtime-read-only"


def lighting_command(code):
    command = int(re.search(rb"COMMAND_LIGHTS_CONTROL\s*=\s*(\d+)", code)[1])
    request, response = (
        re.search(rb"^static void lights_control_" + name + rb"\(.*?^}", code, re.M | re.S)[0]
        for name in (b"request", b"response")
    )
    width, mask, guard = {
        202: (b"len < 2", b"uint8_t mask = buffer[0]", b"if (mask != 0)"),
        20: (b"len < 5", b"uint32_t mask = buffer_get_uint32", b"if ((mask & 0xff) != 0)"),
    }[command]
    assert width in request and mask in request and guard in request
    assert re.search(rb"if \(mask & 0x1\) \{[^}]+value & 0x1", request)
    assert re.search(rb"if \(mask & 0x2\) \{[^}]+value & 0x2", request)
    assert b"bufsize = 3" in response and b"COMMAND_LIGHTS_CONTROL" in response
    assert re.search(rb"headlights_(?:on|enabled) << 1 \| .*->(?:on|enabled);", response)
    return str(command)


def layout_key(schema):
    # CRC32C omits fixed-point scales and all presentation fields. Audit both
    # before sharing a decoder, including members of the General Tune group.
    general = {name for group in schema["groups"] if group["name"] == "General"
               for section in group["subgroups"] for name in section["entries"]}
    # This excluded input setting changed presentation within a testing series.
    general.discard("inputtilt_deadband")
    keys = ("name", "type", "wireType", "wireScale", "choices", "maximumLength")
    presentation = ("longName", "editorScale", "editorDecimals", "editAsPercentage", "suffix")
    return [
        (tuple(f.get(k) for k in keys),
         tuple(f.get(k) for k in presentation) if f["name"] in general else None,
         max(abs(f["minimum"]), abs(f["maximum"])) if f["name"] in general and f.get("editAsPercentage") else None)
        for f in schema["fields"]
    ]


def catalog(schemas, check):
    directory = ROOT / "backends/core/refloat-configuration-service/src"
    blob = directory / "schemas.bin"
    index = directory / "schemas.tsv"
    packed = bytearray()
    rows = []
    keys = {}
    stored = blob.read_bytes() if check else None
    lines = index.read_text().splitlines() if check else []
    if check and len(lines) != len(schemas):
        raise ValueError("Bundled schema count differs from release corpus")
    for i, (fingerprint, (signature, xml, versions)) in enumerate(sorted(schemas.items())):
        offset = len(packed)
        if check:
            # Host compressors may vary. Audit the actual shipping byte ranges.
            data = stored[offset:int(lines[i].split("\t")[2])]
            if (int.from_bytes(data[:4], "big") != len(xml) or zlib.decompress(data[4:]) != xml
                    or data[-4:] != struct.pack(">I", zlib.adler32(xml))):
                raise ValueError(f"Invalid bundled XML for {fingerprint}")
        else:
            data = struct.pack(">I", len(xml)) + zlib.compress(xml, 9)
        for version in versions:
            key = (version, signature, len(data), data[:4], data[-4:])
            if key in keys:
                raise ValueError(f"Ambiguous schema probes for {version}: {keys[key]} and {fingerprint}")
            keys[key] = fingerprint
        packed.extend(data)
        rows.append(f"{signature:08x}\t{offset}\t{len(packed)}\t{fingerprint}\t{','.join(sorted(versions))}\n")
    if check:
        if index.read_text() != "".join(rows) or packed != stored:
            raise ValueError("Bundled schema catalogue differs from release corpus")
    else:
        index.write_text("".join(rows))
        blob.write_bytes(packed)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--upstream", type=Path, help="additional repository with release tags")
    parser.add_argument("--check", action="store_true", help="compare results with the checked-in inventory")
    args = parser.parse_args()
    manifest = FIXTURES / "release-corpus.tsv"
    if args.upstream and not args.upstream.is_dir():
        parser.error(f"missing fetched release tags in {args.upstream}; see {FIXTURES / 'README.md'}")

    sources = {}
    repos = [ROOT / "vendor/refloat"]
    if args.upstream:
        repos.append(args.upstream)
    for repo in repos:
        for tag in git(repo, "tag", "--list").decode().splitlines():
            commit = git(repo, "rev-parse", f"refs/tags/{tag}^{{commit}}").decode().strip()
            if tag in sources and sources[tag][1] != commit:
                raise ValueError(f"Source repositories disagree about {tag}")
            sources[tag] = (repo, commit)

    cargo = ROOT / "backends/core"
    subprocess.run(
        ["cargo", "build", "--quiet", "--locked", "--offline", "-p",
         "float-view-refloat-configuration-service", "--example", "inspect-board-schema"],
        cwd=cargo, check=True,
    )
    metadata = subprocess.check_output(
        ["cargo", "metadata", "--format-version", "1", "--no-deps", "--offline"], cwd=cargo
    )
    inspector = Path(json.loads(metadata)["target_directory"]) / "debug/examples/inspect-board-schema"
    directory = AUDIT / "schemas"
    directory.mkdir(parents=True, exist_ok=True)
    release = json.loads((FIXTURES / "configuration-release.json").read_text())
    rows = []
    layouts = {}
    schemas = {}
    write_safety_source = 0
    for tag, (repo, commit) in sorted(sources.items()):
        version = git(repo, "show", f"{commit}:version").decode().strip()
        xml = git(repo, "show", f"{commit}:{TOOLS['SOURCE_PATH']}")
        source = git(repo, "show", f"{commit}:src/main.c")
        wire = version if b"actual COMMAND_INFO version" in source else ".".join(version.split(".")[:2])
        public = bool(re.search(rb"COMMAND_REALTIME_DATA\s*=\s*33\b", source))
        schema_hash = digest(xml)
        xml_file = directory / f"{schema_hash}.xml"
        schema_file = xml_file.with_suffix(".qcompress")
        xml_file.write_bytes(xml)
        schema_file.write_bytes(struct.pack(">I", len(xml)) + zlib.compress(xml, 9))
        schema = TOOLS["parse_schema"](xml)
        signature = TOOLS["signature"](schema)
        lighting = lighting_command(source)
        assert not public or lighting == "20"
        imu_timeout = b"alert_tracker_add(&d->alert_tracker, &d->time, ALERT_IMU_TIMEOUT" in source
        if imu_timeout:
            write_safety_source += 1
        if tag == release["tag"]:
            packed = (FIXTURES / release["files"]["schema"]).read_bytes()
            assert commit == release["commit"]
            assert digest(packed) == release["schemaSha256"]
            assert zlib.decompress(packed[4:]) == xml
            assert schema_hash == release["schemaFingerprintSha256"]
            assert TOOLS["schema_profile_key"](xml) == release["schemaProfileSha256"]
            assert signature == release["wireSignature"]
            parsed = TOOLS["parse_schema"](xml)
            defaults = {field["name"]: field["default"] for field in parsed["fields"]}
            assert TOOLS["encode_values"](parsed, defaults, signature) == (
                FIXTURES / release["files"]["default"]
            ).read_bytes()
            # Check the configuration and IMU alert interfaces used on this beta.
            stable_repo, stable_commit = sources["v1.3.1"]
            stable = git(stable_repo, "show", f"{stable_commit}:src/main.c")
            def configuration_callbacks(code):
                return code.split(b"static int get_cfg(", 1)[1].split(b"static int get_cfg_xml(", 1)[0]

            assert configuration_callbacks(source) == configuration_callbacks(stable)
            for document in ("INFO", "REALTIME_DATA", "ALERTS_LIST"):
                path = f"doc/commands/{document}.md"
                assert git(repo, "show", f"{commit}:{path}") == git(stable_repo, "show", f"{stable_commit}:{path}")
        status = config_status(inspector, schema_file, wire, xml, schema, signature)
        key = layout_key(schema)
        previous, layout = layouts.setdefault(signature, (key, schema_file))
        _, _, versions = schemas.setdefault(schema_hash, (signature, xml, set()))
        subprocess.run([inspector, layout, wire, schema_file.with_suffix(".defaults.bin")],
                       stdout=subprocess.DEVNULL, check=True)
        if previous != key:
            raise ValueError(f"Conflicting Live decode or Tune presentation for {tag} ({signature:08x})")
        versions.add(wire)
        rows.append((tag, version, commit, wire, "33" if public else "-", schema_hash, str(len(xml)), str(signature), lighting, "yes" if imu_timeout else "no", status))

    header = ("tag", "source_version", "commit", "info_version", "selectable_command",
              "source_schema_sha256", "xml_bytes", "wire_crc32c", "lighting_command", "imu_timeout_source", "schema_validation")
    inventory = "\n".join("\t".join(row) for row in (header, *rows)) + "\n"
    catalog(schemas, args.check)
    if args.check:
        if manifest.read_text() != inventory:
            raise SystemExit("Refloat release corpus differs from the checked-in inventory.")
    else:
        manifest.write_text(inventory)
    print(f"Checked {len(layouts)} Live layouts.")
    print(f"Checked {len(rows)} tags and {len({row[5] for row in rows})} distinct schemas.")
    print(f"Lighting command 20 in {sum(row[8] == '20' for row in rows)} tags, "
          f"command 202 in {sum(row[8] == '202' for row in rows)} tags.")
    print(f"IMU timeout alert source present in {write_safety_source} tags.")
    for status, count in sorted(collections.Counter(row[-1] for row in rows).items()):
        print(f"  {status}: {count}")


if __name__ == "__main__":
    main()
