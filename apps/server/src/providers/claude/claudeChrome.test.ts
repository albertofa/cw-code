import { describe, expect, it, vi } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { claudeGlobalConfigPath, readClaudeChromeDefault } from "./claudeChrome.js";

function writeConfig(content: string): string {
  const path = join(mkdtempSync(join(tmpdir(), "claude-chrome-")), ".claude.json");
  writeFileSync(path, content);
  return path;
}

describe("claudeGlobalConfigPath", () => {
  it("defaults to ~/.claude.json", () => {
    expect(claudeGlobalConfigPath({})).toBe(join(homedir(), ".claude.json"));
  });

  it("follows CLAUDE_CONFIG_DIR", () => {
    expect(claudeGlobalConfigPath({ CLAUDE_CONFIG_DIR: join("C:", "cfg") })).toBe(join("C:", "cfg", ".claude.json"));
  });
});

describe("readClaudeChromeDefault", () => {
  it("follows the CLI default when it is set and the fallback otherwise", () => {
    expect(readClaudeChromeDefault(false, writeConfig(JSON.stringify({ claudeInChromeDefaultEnabled: true })))).toBe(true);
    expect(readClaudeChromeDefault(true, writeConfig(JSON.stringify({ claudeInChromeDefaultEnabled: false })))).toBe(false);
    expect(readClaudeChromeDefault(true, writeConfig(JSON.stringify({})))).toBe(true);
    expect(readClaudeChromeDefault(false, writeConfig(JSON.stringify({ claudeInChromeDefaultEnabled: "yes" })))).toBe(false);
  });

  it("uses the fallback for a missing config without warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(readClaudeChromeDefault(true, join(tmpdir(), "missing-claude-config", ".claude.json"))).toBe(true);
    expect(readClaudeChromeDefault(false, writeConfig("null"))).toBe(false);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("warns and uses the fallback for unreadable or malformed config", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(readClaudeChromeDefault(true, mkdtempSync(join(tmpdir(), "claude-chrome-dir-")))).toBe(true);
    expect(readClaudeChromeDefault(false, writeConfig("{not json"))).toBe(false);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
