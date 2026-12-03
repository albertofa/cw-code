import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function claudeGlobalConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(env["CLAUDE_CONFIG_DIR"] || homedir(), ".claude.json");
}

/** The CLI's own `claudeInChromeDefaultEnabled` when it is set, else `fallback`. */
export function readClaudeChromeDefault(fallback: boolean, configPath = claudeGlobalConfigPath()): boolean {
  try {
    const config: unknown = JSON.parse(readFileSync(configPath, "utf8"));
    const value = typeof config === "object" && config !== null ? (config as Record<string, unknown>)["claudeInChromeDefaultEnabled"] : undefined;
    return typeof value === "boolean" ? value : fallback;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      console.warn(`claude config unreadable, Claude in Chrome setting left at its default: ${(err as Error).message}`);
    }
    return fallback;
  }
}
