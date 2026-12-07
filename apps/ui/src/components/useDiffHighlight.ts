import { useEffect, useMemo, useState } from "react";
import { baseName, shikiIdFor } from "../editor/languageMap.js";
import { cancelShikiHighlight, highlightWithShiki, type ShikiTokens } from "../editor/shikiClient.js";
import { SHIKI_MAX_CHARS } from "../editor/shikiProtocol.js";
import { diffLineTokens, diffSides, type DiffSide, type DiffSides } from "./diffHighlight.js";
import type { DiffLine } from "./diffParser.js";

interface DiffHighlight {
  sides: DiffSides;
  lang: string;
  tokens: Array<ShikiTokens | null>;
}

let nextOwner = 0;

function request(owner: string, lang: string, side: DiffSide | null): Promise<ShikiTokens | null> {
  if (!side || side.text.length === 0 || side.text.length > SHIKI_MAX_CHARS) return Promise.resolve(null);
  return highlightWithShiki(owner, lang, side.text);
}

/**
 * Syntax tokens for the lines of one file's diff, from the editor's highlighter and the language
 * the editor would pick for `path`. `lines` must keep its identity between renders. Returns `null`
 * until the tokens arrive, and for a language the highlighter does not know.
 */
export function useDiffHighlight(path: string, lines: DiffLine[]): Array<ShikiTokens | null> | null {
  const [owner] = useState(() => `diff:${nextOwner++}`);
  const [highlight, setHighlight] = useState<DiffHighlight | null>(null);
  const lang = useMemo(() => shikiIdFor(baseName(path)), [path]);
  const sides = useMemo(() => (lang ? diffSides(lines) : null), [lang, lines]);

  useEffect(() => {
    if (!lang || !sides) {
      setHighlight(null);
      return;
    }
    let live = true;
    const newOwner = `${owner}:new`;
    const oldOwner = `${owner}:old`;
    void Promise.all([request(newOwner, lang, sides.new), request(oldOwner, lang, sides.old)]).then(([newTokens, oldTokens]) => {
      if (!live) return;
      setHighlight(newTokens || oldTokens ? { sides, lang, tokens: diffLineTokens(lines.length, sides, newTokens, oldTokens) } : null);
    });
    return () => {
      live = false;
      cancelShikiHighlight(newOwner);
      cancelShikiHighlight(oldOwner);
    };
  }, [owner, lang, sides]);

  return highlight && highlight.sides === sides && highlight.lang === lang ? highlight.tokens : null;
}
