// The uptime probe's failure path (audiokit decision 0104), against a local server and a stub `gh`:
// no real issue is ever opened.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = new URL("../.github/uptime-probe/probe.sh", import.meta.url).pathname;
let server;
let okUrl;
const deadUrl = "http://127.0.0.1:1/ready";

before(async () => {
  server = http.createServer((_req, res) => res.end("ok"));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  okUrl = `http://127.0.0.1:${server.address().port}/ready`;
});
after(() => server.close());

async function run({ api, billing, previous, open = "0" }) {
  const dir = mkdtempSync(join(tmpdir(), "probe-"));
  const log = join(dir, "gh.log");
  const stub = join(dir, "gh");
  writeFileSync(
    stub,
    `#!/usr/bin/env bash\necho "$*" | tr '\\n' ' ' >> "${log}"; echo >> "${log}"\nif [ "$1 $2" = "issue list" ]; then echo "${open}"; fi\n`,
  );
  chmodSync(stub, 0o755);
  const result = await new Promise((resolve) => {
    const child = spawn("bash", [script], {
      env: {
        PATH: process.env.PATH,
        PROBE_API_URL: api,
        PROBE_BILLING_URL: billing,
        PROBE_PREVIOUS: previous,
        PROBE_RETRY_SLEEP: "0",
        PROBE_GH: stub,
      },
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.on("close", (status) => resolve({ status, stdout: out }));
  });
  const calls = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : [];
  return { status: result.status, calls, out: result.stdout };
}

test("healthy services: exit 0 and gh is never called", async () => {
  const r = await run({ api: okUrl, billing: okUrl, previous: "failure" });
  assert.equal(r.status, 0);
  assert.deepEqual(r.calls, []);
});

test("first failure: the run fails but no issue is opened", async () => {
  const r = await run({ api: okUrl, billing: deadUrl, previous: "success" });
  assert.equal(r.status, 1);
  assert.deepEqual(r.calls, []);
});

test("second failure in a row: one issue for Nate, labelled blocking", async () => {
  const r = await run({ api: deadUrl, billing: okUrl, previous: "failure" });
  assert.equal(r.status, 1);
  const create = r.calls.filter((c) => c.startsWith("issue create"));
  assert.equal(create.length, 1);
  assert.match(create[0], /--assignee natehouk/);
  assert.match(create[0], /--label to:nate/);
  assert.match(create[0], /--label blocking/);
});

test("second failure with an issue already open: no second issue", async () => {
  const r = await run({ api: deadUrl, billing: deadUrl, previous: "failure", open: "1" });
  assert.equal(r.status, 1);
  assert.equal(r.calls.filter((c) => c.startsWith("issue create")).length, 0);
});

test("workflow: only a scheduled run reads the previous result, so a manual run never counts the streak", () => {
  const wf = readFileSync(new URL("../.github/workflows/uptime-probe.yml", import.meta.url), "utf8");
  assert.match(wf, /EVENT_NAME: \$\{\{ github\.event_name \}\}/);
  assert.match(wf, /previous=none\n\s+if \[ "\$\{EVENT_NAME\}" = "schedule" \]; then\n\s+previous="\$\(gh api/);
});
