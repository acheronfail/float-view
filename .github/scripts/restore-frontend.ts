import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Native jobs share one HTML file, including when re-running only failed jobs.
export function restoreFrontend(
  env: NodeJS.ProcessEnv,
  download: (args: string[]) => void,
) {
  const {
    GITHUB_RUN_ID,
    GITHUB_REPOSITORY,
    RUNNER_TEMP,
    ARTIFACT,
    SHA256,
    GITHUB_ENV,
  } = env;
  assert(
    GITHUB_RUN_ID &&
      GITHUB_REPOSITORY &&
      RUNNER_TEMP &&
      ARTIFACT &&
      SHA256 &&
      GITHUB_ENV,
  );
  const dir = join(RUNNER_TEMP, "frontend");
  download([
    "run",
    "download",
    GITHUB_RUN_ID,
    "--repo",
    GITHUB_REPOSITORY,
    "--name",
    ARTIFACT,
    "--dir",
    dir,
  ]);
  const file = join(dir, "index.html");
  assert(lstatSync(file).isFile(), "Missing shared frontend");
  const html = readFileSync(file);
  assert(
    html.length && createHash("sha256").update(html).digest("hex") === SHA256,
    "Shared frontend checksum mismatch",
  );
  mkdirSync("frontend/build", { recursive: true });
  writeFileSync("frontend/build/index.html", html);
  appendFileSync(GITHUB_ENV, "FLOAT_VIEW_CI_FRONTEND=true\n");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  restoreFrontend(process.env, (args) =>
    execFileSync("gh", args, { stdio: "inherit" }),
  );
}
