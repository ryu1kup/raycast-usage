import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { parseClaude, parseCodex, record, type Provider, type Snapshot } from "./quota.ts";

function executable(name: string) {
  const dirs = [".local/bin", ".nix-profile/bin", ".volta/bin"].map((dir) => join(homedir(), dir));
  dirs.push("/opt/homebrew/bin", "/usr/local/bin");
  return dirs.map((dir) => join(dir, name)).find((path) => existsSync(path)) ?? name;
}

const claudeArgs = [
  "-p", "--safe-mode", "--no-session-persistence", "--verbose", "--input-format", "stream-json",
  "--output-format", "stream-json", "--tools", "",
];

// Send control messages only. The CLI owns its authentication and receives no user prompt.
export function query(provider: Exclude<Provider, "Sakana Code">, binary = executable(provider.toLowerCase())): Promise<Snapshot | undefined> {
  const claude = provider === "Claude";
  return new Promise((resolve) => {
    // Raycast may omit the login name Claude Code needs to find its macOS account.
    const { username } = userInfo();
    const child = spawn(binary, claude ? claudeArgs : ["app-server", "--stdio"], {
      cwd: homedir(),
      env: { ...process.env, USER: process.env.USER || username, LOGNAME: process.env.LOGNAME || username },
      stdio: ["pipe", "pipe", "ignore"],
    });
    const lines = createInterface({ input: child.stdout });
    const timer = setTimeout(finish, 7000);
    let done = false;
    function finish(data?: Snapshot) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      lines.close();
      child.stdin.end();
      if (child.exitCode === null) child.kill();
      resolve(data);
    }
    child.on("error", () => finish());
    child.stdin.on("error", () => finish());
    child.on("close", () => finish());

    const send = (message: object) => child.stdin.write(JSON.stringify(message) + "\n");
    lines.on("line", (line) => {
      if (done) return;
      try {
        const msg = record(JSON.parse(line));
        if (claude) {
          const reply = record(msg.response);
          if (msg.type === "control_response" && reply.request_id === "usage") {
            finish(parseClaude(record(reply.response).rate_limits));
          }
        } else if (msg.id === 1 && msg.result) {
          send({ method: "initialized" });
          send({ id: 2, method: "account/rateLimits/read", params: { excludeResetCreditDetails: true } });
        } else if (msg.id === 2) {
          const result = record(msg.result);
          const bucket = record(result.rateLimitsByLimitId).codex ?? result.rateLimits;
          finish(parseCodex({ ...record(bucket), ordinaryUsageAllowed: result.ordinaryUsageAllowed }));
        } else if (msg.error) {
          finish();
        }
      } catch {
        // Ignore non-protocol lines. Never log CLI output.
      }
    });
    if (claude) {
      send({ type: "control_request", request_id: "usage", request: { subtype: "get_usage", skip_behaviors: true } });
    } else {
      send({ id: 1, method: "initialize", params: { clientInfo: { name: "raycast_usage", version: "1.0.0" } } });
    }
  });
}
