import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { restoreFrontend } from "./restore-frontend.ts";

test("every native job restores exactly the HTML of the selected prepare attempt", () => {
  const root = mkdtempSync(join(tmpdir(), "float-view frontend "));
  const cwd = process.cwd();
  const html = Buffer.from("<!DOCTYPE html>\r\n<html>Ride safely</html>\n");
  const temp = join(root, "runner temp");
  const vars = join(temp, "env");
  const env = {
    GITHUB_RUN_ID: "123",
    GITHUB_REPOSITORY: "owner/repo",
    RUNNER_TEMP: temp,
    ARTIFACT: "frontend-2",
    SHA256: createHash("sha256").update(html).digest("hex"),
    GITHUB_ENV: vars,
  };
  const page = join(temp, "frontend/index.html");
  function restore(bytes: Buffer) {
    restoreFrontend(env, (args) => {
      assert.deepEqual(args, [
        "run",
        "download",
        "123",
        "--repo",
        "owner/repo",
        "--name",
        "frontend-2",
        "--dir",
        join(temp, "frontend"),
      ]);
      mkdirSync(join(temp, "frontend"), { recursive: true });
      writeFileSync(page, bytes);
    });
  }
  try {
    process.chdir(root);
    for (const invalid of [Buffer.alloc(0), Buffer.from("old")]) {
      assert.throws(() => restore(invalid), /checksum mismatch/);
      assert.ok(!existsSync("frontend/build/index.html") && !existsSync(vars));
    }
    restore(html);
    assert.deepEqual(readFileSync("frontend/build/index.html"), html);
    assert.equal(readFileSync(vars, "utf8"), "FLOAT_VIEW_CI_FRONTEND=true\n");
  } finally {
    process.chdir(cwd);
    rmSync(root, { recursive: true, force: true });
  }
});
