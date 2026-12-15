import { describe, expect, it } from "bun:test";
import { parseUserInline, parseUserMarkdown } from "./userMessageMarkdown.js";

describe("parseUserInline", () => {
  it("parses inline code, bold and italic", () => {
    expect(parseUserInline("use `curl -u` with **care**, *really*")).toEqual([
      { kind: "text", value: "use " },
      { kind: "code", value: "curl -u" },
      { kind: "text", value: " with " },
      { kind: "strong", value: "care" },
      { kind: "text", value: ", " },
      { kind: "em", value: "really" }
    ]);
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
      { kind: "strong", value: "two" }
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
      { kind: "em", value: "go" }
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
