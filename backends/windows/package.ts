import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  assetNames,
  buildNumber,
  parseVersion,
  resolveVersion,
} from "../../.github/scripts/version.ts";

assert.equal(
  process.platform,
  "win32",
  "Build on x64 Windows with MSVC and NSIS 3",
);
const root = resolve(import.meta.dirname, "../..");
const core = join(root, "backends/core");
const target = "x86_64-pc-windows-msvc";
const env = process.env;
const version =
  env.FLOAT_VIEW_VERSION ?? resolveVersion("HEAD", null, root, true).version;
const marketing = parseVersion(version).appVersion;
const build = buildNumber(env.FLOAT_VIEW_BUILD_NUMBER ?? "1");
const [setup, zip] = assetNames(version, ["windows"]);
assert(setup && zip && env.SystemRoot);
// Git Bash can put GNU tar (no ZIP support) first on PATH.
const tar = join(env.SystemRoot, "System32/tar.exe");
env.FLOAT_VIEW_VERSION = version;
env.FLOAT_VIEW_MARKETING_VERSION = marketing;
env.FLOAT_VIEW_BUILD_NUMBER = build;
if (env.FLOAT_VIEW_CI_FRONTEND !== "true") {
  execFileSync("cmd.exe", ["/d", "/c", "npm --prefix frontend run build"], {
    cwd: root,
    stdio: "inherit",
  });
}
assert(
  readFileSync(join(root, "frontend/build/index.html")).includes(version),
  "Wrong frontend release version",
);

// Explicit --target keeps the host's procedural macros dynamically linked.
// The downloaded app must start without developer tools or the VC++ redistributable.
const targetDir = resolve(core, env.CARGO_TARGET_DIR ?? "target");
execFileSync(
  "cargo",
  [
    "build",
    "--locked",
    "--release",
    "--target",
    target,
    "-p",
    "float-view-windows",
  ],
  {
    cwd: core,
    env: {
      ...env,
      CARGO_TARGET_DIR: targetDir,
      RUSTFLAGS: "-C target-feature=+crt-static",
    },
    stdio: "inherit",
  },
);

const work = mkdtempSync(join(tmpdir(), "float-view-package-"));
const payload = join(work, "Float View");
const output = join(root, ".local/windows/packages");
try {
  mkdirSync(payload);
  copyFileSync(
    join(targetDir, target, "release/float-view-windows.exe"),
    join(payload, "FloatView.exe"),
  );
  copyFileSync(
    join(core, "windows-host/FloatView.png"),
    join(payload, "FloatView.png"),
  );
  for (const file of ["LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.txt"])
    copyFileSync(join(root, file), join(payload, file));

  const compiler =
    env.MAKENSIS ?? join(env["ProgramFiles(x86)"]!, "NSIS/Bin/makensis.exe");
  execFileSync(
    compiler,
    [
      "/WX",
      "/V2",
      "/DVersion=" + version,
      "/DBuild=" + build,
      "/DMarketingVersion=" + marketing + ".0",
      "/DFileVersion=0.0." +
        (Number(build) >>> 16) +
        "." +
        (Number(build) & 65535),
      "/DPayload=" + payload,
      "/DOutput=" + join(work, setup),
      join(import.meta.dirname, "installer.nsi"),
    ],
    { stdio: "inherit" },
  );
  execFileSync(tar, ["-caf", zip, "Float View"], { cwd: work });
  const unpacked = join(work, "unpacked");
  mkdirSync(unpacked);
  // Windows tar can lose non-ASCII profile names in command-line arguments.
  execFileSync(tar, ["-xf", zip, "-C", "unpacked"], { cwd: work });
  const portable = join(unpacked, "Float View");
  assert.deepEqual(readdirSync(portable).sort(), readdirSync(payload).sort());
  for (const file of readdirSync(payload)) {
    assert.ok(
      readFileSync(join(payload, file)).equals(
        readFileSync(join(portable, file)),
      ),
      file,
    );
  }
  execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "RemoteSigned",
      "-File",
      join(import.meta.dirname, "verify.ps1"),
      "-Portable",
      portable,
      "-Setup",
      join(work, setup),
      ...(process.argv.includes("--test-install") ? ["-TestInstall"] : []),
    ],
    { stdio: "inherit" },
  );

  mkdirSync(output, { recursive: true });
  for (const file of [setup, zip]) {
    copyFileSync(join(work, file), join(output, file));
    console.log(
      createHash("sha256")
        .update(readFileSync(join(output, file)))
        .digest("hex"),
      file,
    );
  }
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 10 });
}
