import { describe, expect, it } from "bun:test";
import { parseUserInline, parseUserMarkdown } from "./userMessageMarkdown.js";

describe("parseUserInline", () => {
  it("parses inline code, bold and italic", () => {
    expect(parseUserInline("use `curl -u` with **care**, *really*")).toEqual([
      { kind: "text", value: "use " },
      { kind: "code", value: "curl -u" },
      { kind: "text", value: " with " },
      { kind: "strong", children: [{ kind: "text", value: "care" }] },
      { kind: "text", value: ", " },
      { kind: "em", children: [{ kind: "text", value: "really" }] }
    ]);
  });

  it("parses inline code inside bold and keeps trailing punctuation outside emphasis", () => {
    expect(parseUserInline("**run `foo`** and *this*.")).toEqual([
      { kind: "strong", children: [{ kind: "text", value: "run " }, { kind: "code", value: "foo" }] },
      { kind: "text", value: " and " },
      { kind: "em", children: [{ kind: "text", value: "this" }] },
      { kind: "text", value: "." }
    ]);
  });

  it("keeps glob wildcards literal even when several share a line", () => {
    for (const text of [
      "check src/*.ts and test/*.ts",
      "**/*.md and **/*.txt",
      "src/**/foo/**/*.ts",
      "**/node_modules/**",
      "match .* then .*?",
      "***x***"
    ]) {
      expect(parseUserInline(text)).toEqual([{ kind: "text", value: text }]);
    }
  });

  it("leaves markers inside code alone", () => {
    expect(parseUserInline("`logs-*-**x**`")).toEqual([{ kind: "code", value: "logs-*-**x**" }]);
  });

  it("does not treat loose or word-bound asterisks as emphasis", () => {
    for (const text of ["a * b * c", "glob /api/* and /web/*", "2*3*4", "** not bold **", "`unclosed"]) {
      expect(parseUserInline(text)).toEqual([{ kind: "text", value: text }]);
    }
  });
});

describe("parseUserMarkdown", () => {
  it("keeps line breaks and turns ATX headings into heading nodes", () => {
    expect(parseUserMarkdown("## Facts `x`\n- one\n- **two**")).toEqual([
      { kind: "heading", children: [{ kind: "text", value: "Facts " }, { kind: "code", value: "x" }] },
      { kind: "text", value: "\n- one\n- " },
      { kind: "strong", children: [{ kind: "text", value: "two" }] }
    ]);
  });

  it("does not take #tags or #123 for headings", () => {
    expect(parseUserMarkdown("#123 and #tag")).toEqual([{ kind: "text", value: "#123 and #tag" }]);
  });

  it("parses fenced code without inline markup and drops the newline after it", () => {
    expect(parseUserMarkdown("run:\n```sh\necho **hi**\n```\nthen *go*")).toEqual([
      { kind: "text", value: "run:\n" },
      { kind: "fence", value: "echo **hi**" },
      { kind: "text", value: "then " },
      { kind: "em", children: [{ kind: "text", value: "go" }] }
    ]);
  });

  it("runs an unclosed fence to the end", () => {
    expect(parseUserMarkdown("```\na\nb")).toEqual([{ kind: "fence", value: "a\nb" }]);
  });

  it("returns plain text untouched", () => {
    expect(parseUserMarkdown("hello\n\nworld")).toEqual([{ kind: "text", value: "hello\n\nworld" }]);
    expect(parseUserMarkdown("")).toEqual([]);
  });
});
