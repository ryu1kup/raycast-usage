import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { query } from "../src/cli.ts";

async function fixture(t: TestContext, body: string) {
  const dir = await mkdtemp(join(tmpdir(), "usage cli-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bin = join(dir, "cli");
  const script = `#!${process.execPath}
const send = msg => console.log(JSON.stringify(msg));
require("node:readline").createInterface({input:process.stdin}).on("line", line => {
  const msg = JSON.parse(line);
  ${body}
});`;
  await writeFile(bin, script, { mode: 0o700 });
  return bin;
}

test("Claude: request usage without sending a prompt", async (t) => {
  const bin = await fixture(t, `
    if (msg.type !== "control_request" || msg.request.subtype !== "get_usage") process.exit(2);
    send({type:"control_response",response:{request_id:msg.request_id,subtype:"success",
      response:{ rate_limits:{ five_hour:{ utilization:12 } } } }});
  `);
  assert.equal((await query("Claude", bin))?.windows[0].used, 12);
});

test("Codex: initialize first, ignore notifications and use the codex bucket", async (t) => {
  const bin = await fixture(t, `
    if (msg.method === "initialize") send({id:msg.id,result:{}});
    if (msg.method === "initialized") global.ready = true;
    if (global.ready && msg.method === "account/rateLimits/read") {
      send({method:"account/updated"});
      send({id:msg.id,result:{rateLimits:{primary:{usedPercent:1}},
        rateLimitsByLimitId:{codex:{primary:{usedPercent:78}}}}});
    }
  `);
  assert.equal((await query("Codex", bin))?.windows[0].used, 78);
});

test("an unavailable CLI or an empty response permits fallback", async (t) => {
  assert.equal(await query("Codex", "/does-not-exist/cli"), undefined);
  const bin = await fixture(t, `send({ type:"control_response", response:{request_id:msg.request_id,response:{rate_limits:null}} });`);
  assert.equal(await query("Claude", bin), undefined);
});

test("supply macOS login names when Raycast omits them", async (t) => {
  const bin = await fixture(t, `
    const {username} = require("node:os").userInfo();
    if (process.env.USER !== username || process.env.LOGNAME !== username) process.exit(2);
    send({type:"control_response",response:{request_id:msg.request_id,
      response:{rate_limits:{five_hour:{utilization:20}}}}});
  `);
  for (const key of ["USER", "LOGNAME"]) {
    const old = process.env[key];
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
    delete process.env[key];
  }
  assert.equal((await query("Claude", bin))?.windows[0].used, 20);
  assert.equal(process.env.USER, undefined);
});
