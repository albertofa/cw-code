import { describe, expect, it } from "bun:test";
import type { ShikiTokens } from "../editor/shikiClient.js";
import { diffLineTokens, diffSides, splitTokensByLine } from "./diffHighlight.js";
import type { DiffLine } from "./diffParser.js";

function tokens(spans: number[], styles: string[] = ["a", "b"]): ShikiTokens {
  return { spans: Int32Array.from(spans), styles };
}

function spansOf(line: ShikiTokens | null): number[] | null {
  return line ? Array.from(line.spans) : null;
}

const LINES: DiffLine[] = [
  { type: "hunk", text: "@@ -1,3 +1,3 @@" },
  { type: "ctx", text: "const a = 1;" },
  { type: "del", text: "let b = 2;" },
  { type: "add", text: "const b = 3;" },
  { type: "meta", text: "\\ No newline at end of file" }
];

describe("diffSides", () => {
  it("builds each version of the file from context plus its own lines", () => {
    const sides = diffSides(LINES);
    expect(sides.new).toEqual({ text: "const a = 1;\nconst b = 3;", rows: [1, 3] });
    expect(sides.old).toEqual({ text: "const a = 1;\nlet b = 2;", rows: [1, 2] });
  });

  it("skips the old side when nothing was removed", () => {
    const sides = diffSides(LINES.filter((line) => line.type !== "del"));
    expect(sides.old).toBeNull();
    expect(sides.new?.rows).toEqual([1, 2]);
  });

  it("has no new side for a file that was only removed", () => {
    const sides = diffSides([{ type: "del", text: "bye" }]);
    expect(sides.new).toBeNull();
    expect(sides.old).toEqual({ text: "bye", rows: [0] });
  });
});

describe("splitTokensByLine", () => {
  it("rebases each line's spans on the line start", () => {
    const text = "ab cd\n\nef";
    const lines = splitTokensByLine(text, tokens([0, 2, 0, 3, 5, 1, 7, 9, 0]));
    expect(lines.map(spansOf)).toEqual([[0, 2, 0, 3, 5, 1], [], [0, 2, 0]]);
    expect(lines[0].styles).toEqual(["a", "b"]);
  });

  it("cuts a span that runs over a line break", () => {
    const lines = splitTokensByLine("ab\ncd", tokens([1, 4, 1]));
    expect(lines.map(spansOf)).toEqual([[1, 2, 1], [0, 1, 1]]);
  });

  it("returns one entry per line without tokens", () => {
    expect(splitTokensByLine("a\nb\n", tokens([])).map(spansOf)).toEqual([[], [], []]);
  });
});

describe("diffLineTokens", () => {
  it("maps both sides back to diff lines and leaves headers and notes alone", () => {
    const sides = diffSides(LINES);
    const result = diffLineTokens(LINES.length, sides, tokens([0, 5, 0, 13, 18, 0]), tokens([0, 5, 1, 13, 16, 1]));
    expect(result.map(spansOf)).toEqual([null, [0, 5, 0], [0, 3, 1], [0, 5, 0], null]);
  });

  it("keeps removed lines plain when only the new side was highlighted", () => {
    const sides = diffSides(LINES);
    const result = diffLineTokens(LINES.length, sides, tokens([0, 5, 0]), null);
    expect(result.map(spansOf)).toEqual([null, [0, 5, 0], null, [], null]);
  });
});
