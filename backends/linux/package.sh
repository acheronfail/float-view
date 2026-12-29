#!/usr/bin/env bash
# Local and GitHub builds share the same x86-64 toolchain and package checks.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ $(uname -sm) == "Linux x86_64" ]] || { echo "Run on x86-64 Linux" >&2; exit 1; }
if [[ -z ${FLOAT_VIEW_VERSION:-} ]]; then
    FLOAT_VIEW_VERSION=$(node --strip-types --input-type=module -e \
        'import {resolveVersion} from "./.github/scripts/version.ts"; console.log(resolveVersion("HEAD", null, process.cwd(), true).version)')
fi
export FLOAT_VIEW_VERSION FLOAT_VIEW_BUILD_NUMBER=${FLOAT_VIEW_BUILD_NUMBER:-1}
identity=$(node --strip-types .github/scripts/version.ts native)
read -r marketing build <<< "$identity"
if [[ ${FLOAT_VIEW_CI_FRONTEND:-false} != true ]]; then
    npm --prefix frontend run build
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/float-view-linux.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
curl -fsSL --retry 3 https://github.com/AppImage/type2-runtime/releases/download/20251108/runtime-x86_64 -o "$work/runtime"
echo "2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d  $work/runtime" | sha256sum -c -
cargo fetch --locked --manifest-path backends/core/Cargo.toml --target x86_64-unknown-linux-gnu
registry="${CARGO_HOME:-$HOME/.cargo}/registry"
docker build --iidfile "$work/image" - < backends/linux/Dockerfile
mkdir -p "$work/cargo/registry/"{index,cache}
docker run --rm --network=none --user "$(id -u):$(id -g)" \
    -e HOME=/work -e CARGO_HOME=/work/cargo -e CARGO_TARGET_DIR=/work/target \
    -e PATH=/rust/bin:/usr/bin:/bin -w /src/backends/core \
    -v "$PWD:/src:ro" -v "$(rustc --print sysroot):/rust:ro" -v "$work:/work" \
    -v "$registry/cache:/work/cargo/registry/cache:ro" -v "$registry/index:/work/cargo/registry/index:ro" \
    "$(cat "$work/image")" bash /src/backends/linux/assemble.sh \
    "$FLOAT_VIEW_VERSION" "$marketing" "$build" "$(date -u +%F)"

out=.local/linux/packages
mkdir -p "$out"
for file in "$work/out/"*; do
    cp -p "$file" "$out/"
    sha256sum "$out/${file##*/}"
done
