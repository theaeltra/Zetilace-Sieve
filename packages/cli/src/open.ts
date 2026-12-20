import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function shouldSkipOpen(): boolean {
  return Boolean(process.env["VITEST"] || process.env["CI"] || process.env["SIEVE_NO_OPEN"]);
}

/**
 * Best-effort local browser/file opener. Never throws, never waits for the
 * spawned launcher, and stays disabled during tests/CI to avoid side effects.
 */
export function openLocalFile(filePath: string): void {
  if (shouldSkipOpen()) {
    return;
  }
  const target = path.resolve(filePath);
  if (!fs.existsSync(target)) {
    return;
  }
  try {
    let command: string;
    let args: string[];
    if (process.platform === "darwin") {
      command = "open";
      args = [target];
    } else if (process.platform === "win32") {
      command = "cmd";
      args = ["/c", "start", "", target];
    } else {
      command = "xdg-open";
      args = [target];
    }
    const child = spawn(command, args, { detached: true, stdio: "ignore" });
    child.on("error", () => {
      /* opener missing or blocked: output file is already written */
    });
    child.unref();
  } catch {
    /* best-effort only */
  }
}
