import { memo } from "react";
import type { ShikiTokens } from "../editor/shikiClient.js";
import type { DiffLine, DiffLineType } from "./diffParser.js";
import { highlightedSpans } from "./MarkdownCode.js";
import { useDiffHighlight } from "./useDiffHighlight.js";

const GUTTER: Partial<Record<DiffLineType, string>> = { add: "+", del: "−", hunk: "⋯" };

const DiffRow = memo(function DiffRow({ line, tokens, numbers }: { line: DiffLine; tokens: ShikiTokens | null; numbers: boolean }) {
  return (
    <div className={`diff-line ${line.type}`}>
      {numbers && (
        <>
          <span className="diff-number">{line.oldNumber ?? ""}</span>
          <span className="diff-number">{line.newNumber ?? ""}</span>
        </>
      )}
      <span className="diff-gutter">{GUTTER[line.type] ?? ""}</span>
      <span className={tokens ? "diff-text diff-hl" : "diff-text"}>
        {line.text ? (tokens ? highlightedSpans(line.text, tokens) : line.text) : " "}
      </span>
    </div>
  );
});

/**
 * The rows of one file's diff, highlighted with the editor's syntax highlighter for the language
 * of `path`. `lines` must keep its identity between renders; `limit` shows only the first rows.
 */
export function DiffRows({
  path,
  lines,
  limit,
  numbers = true
}: {
  path: string;
  lines: DiffLine[];
  limit?: number;
  numbers?: boolean;
}) {
  const tokens = useDiffHighlight(path, lines);
  const shown = limit !== undefined && lines.length > limit ? lines.slice(0, limit) : lines;
  return (
    <>
      {shown.map((line, index) => (
        <DiffRow key={index} line={line} tokens={tokens?.[index] ?? null} numbers={numbers} />
      ))}
    </>
  );
}
