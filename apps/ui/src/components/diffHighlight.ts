import type { ShikiTokens } from "../editor/shikiClient.js";
import type { DiffLine } from "./diffParser.js";

export interface DiffSide {
  text: string;
  rows: number[];
}

export interface DiffSides {
  old: DiffSide | null;
  new: DiffSide | null;
}

const NO_TOKENS: ShikiTokens = { spans: new Int32Array(0), styles: [] };

function sideOf(lines: DiffLine[], own: "add" | "del"): DiffSide | null {
  const rows: number[] = [];
  const texts: string[] = [];
  lines.forEach((line, index) => {
    if (line.type !== "ctx" && line.type !== own) return;
    rows.push(index);
    texts.push(line.text);
  });
  return rows.length > 0 ? { text: texts.join("\n"), rows } : null;
}

/**
 * A diff interleaves two versions of the file, so each one is highlighted as its own text: the
 * new side is context plus added lines, the old side context plus removed lines. The old side is
 * only built when something was removed, since context lines take their tokens from the new one.
 */
export function diffSides(lines: DiffLine[]): DiffSides {
  return {
    old: lines.some((line) => line.type === "del") ? sideOf(lines, "del") : null,
    new: sideOf(lines, "add")
  };
}

export function splitTokensByLine(text: string, tokens: ShikiTokens): ShikiTokens[] {
  const { spans, styles } = tokens;
  const out: ShikiTokens[] = [];
  let cursor = 0;
  let start = 0;
  while (start <= text.length) {
    const newline = text.indexOf("\n", start);
    const end = newline === -1 ? text.length : newline;
    const line: number[] = [];
    while (cursor + 2 < spans.length && spans[cursor] < end) {
      const from = Math.max(spans[cursor], start);
      const to = Math.min(spans[cursor + 1], end);
      if (to > from) line.push(from - start, to - start, spans[cursor + 2]);
      if (spans[cursor + 1] > end) break;
      cursor += 3;
    }
    out.push(line.length > 0 ? { spans: Int32Array.from(line), styles } : NO_TOKENS);
    start = end + 1;
  }
  return out;
}

/** Tokens per diff line; `null` for a line whose side was not highlighted (hunk headers, notes). */
export function diffLineTokens(
  count: number,
  sides: DiffSides,
  newTokens: ShikiTokens | null,
  oldTokens: ShikiTokens | null
): Array<ShikiTokens | null> {
  const out = new Array<ShikiTokens | null>(count).fill(null);
  const apply = (side: DiffSide | null, tokens: ShikiTokens | null): void => {
    if (!side || !tokens) return;
    const perLine = splitTokensByLine(side.text, tokens);
    side.rows.forEach((row, index) => {
      out[row] = perLine[index] ?? NO_TOKENS;
    });
  };
  apply(sides.old, oldTokens);
  apply(sides.new, newTokens);
  return out;
}
