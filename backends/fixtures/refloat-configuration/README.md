# Refloat configuration fixtures

These immutable fixtures are regenerated from the offline `vendor/refloat`
repository by `tools/generate-refloat-configuration-fixtures.py`. The manifest
pins each stable tag, commit, source path, source digest, exact VESC Tool
Qt-`qCompress` bytes, canonical normalized-schema fingerprint, CRC32C wire
signature, field counts, payload digests, and version-specific readback
normalization.

`schemas/` contains the exact generated command-92 byte stream. `values/`
contains complete signed command-93/94 bodies and representative command-95
write/readback bodies. `adversarial.json` and `routes.json` define shared
negative and command/routing vectors without raw device identity.

Regenerate deliberately after auditing a new stable source tag:

```sh
python3 tools/generate-refloat-configuration-fixtures.py
```

Generation requires the installed VESC Tool CLI because its XML writer plus
`qCompress(..., 9)` output is the firmware source of truth.

For a newly supported release, first fetch its tag into the offline
`vendor/refloat` mirror and audit the exact `src/conf/settings.xml` plus the
firmware serialization code. Add the tag/commit to the generator allowlist,
regenerate, then review the manifest diff: source and compressed digests,
normalized fingerprint, CRC32C signature, field counts, complete defaults,
representative write, and expected normalization/readback must all be explained.
Update the shared Rust audited catalog and run its full valid and adversarial
fixture tables. Never reuse a nearby patch's fingerprint, infer a
release from INFO alone, or hand-edit generated schema/value bytes.

The conformance-owned TypeScript model reads these immutable bytes directly.
Native application packages do not contain these fixtures. Rust codec tests
continue to use them as independent protocol evidence.

## Tagged release corpus

[release-corpus.tsv](release-corpus.tsv) pins upstream tags and their source
schemas, including previews and dated test builds. Distinct schemas are
materialized as XML and Qt-compatible compressed fixtures under the ignored
`.local/refloat-release-audit/schemas/` directory. The inventory records the
production schema and signed-default decode results checked against independent
fingerprints, profile keys, signatures and field counts. It records the source
INFO version, command-33, lighting command and IMU timeout implementation.
The runtime 1.3 wire result identifies the signature family. Live writes also
require independently qualified alert semantics and current runtime evidence.

The Rust configuration service embeds the full release XML in
`backends/core/refloat-configuration-service/src/schemas.bin`, indexed by
`schemas.tsv`. The service tests check every pinned release on pull requests and
app builds. The [daily source audit](../../../.github/workflows/refloat-schemas.yml)
also checks upstream tags and fails on missing releases or probe conflicts.
After reviewing a new release run `python3 tools/audit-refloat-releases.py`
to regenerate the inventory and catalogue, then run the checks below.
Review changes to compressed lengths against VESC Tool output since another
compressor can change the probes even for identical XML.

Fetch the upstream tags into the submodule and recheck the inventory from the
repository root:

```sh
git -C vendor/refloat fetch origin --tags
python3 tools/audit-refloat-releases.py --check
```

Stable 1.2.4 shares the 1.2.3 firmware sources. Stable 1.3.2 differs from
1.3.2-beta1 only in the version file. The generator compares every reused
artifact against the tagged source, including the revised 1.3.2 schema.

[configuration-release.json](configuration-release.json) pins the exact
command-92 bytes extracted from the published 1.3.2-beta1 ELF and the
source-derived default value payload used by direct and CAN conformance.
The schema's protected limits differ from 1.3.1 even though the published
wire signatures agree. The release corpus check also compares its configuration
callbacks and documented INFO, realtime and alert interfaces against 1.3.1.
