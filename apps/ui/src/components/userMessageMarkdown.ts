// A deliberately small Markdown subset for the user's own message bubble: inline code, bold,
// italic, ATX headings and fenced code. Everything else stays literal text, and line breaks are
// kept exactly as typed (the bubble renders with `white-space: pre-wrap`), so a prompt never
// reflows into a document.

export type UserInline =
  | { kind: "text"; value: string }
  | { kind: "code"; value: string }
  | { kind: "strong"; value: string }
  | { kind: "em"; value: string };

export type UserMdNode = UserInline | { kind: "heading"; children: UserInline[] } | { kind: "fence"; value: string };

const INLINE =
  /`([^`\n]+)`|\*\*(?=\S)(.+?)(?<=\S)\*\*(?!\*)|(?<![\w*])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![\w*])/g;
const HEADING = /^#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

export function parseUserInline(line: string): UserInline[] {
  const out: UserInline[] = [];
  let cursor = 0;
  for (const match of line.matchAll(INLINE)) {
    const start = match.index;
    if (start > cursor) out.push({ kind: "text", value: line.slice(cursor, start) });
    if (match[1] !== undefined) out.push({ kind: "code", value: match[1] });
    else if (match[2] !== undefined) out.push({ kind: "strong", value: match[2] });
    else out.push({ kind: "em", value: match[3] });
    cursor = start + match[0].length;
  }
  if (cursor < line.length) out.push({ kind: "text", value: line.slice(cursor) });
  return out;
}

function pushText(out: UserMdNode[], value: string): void {
  const last = out[out.length - 1];
  if (last?.kind === "text") last.value += value;
  else out.push({ kind: "text", value });
}

function pushInline(out: UserMdNode[], nodes: UserInline[]): void {
  for (const node of nodes) {
    if (node.kind === "text") pushText(out, node.value);
    else out.push(node);
  }
}

export function parseUserMarkdown(text: string): UserMdNode[] {
  const out: UserMdNode[] = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const newline = i < lines.length - 1 ? "\n" : "";
    const fence = FENCE.exec(line);
    if (fence) {
      const marker = fence[1];
      const close = new RegExp(`^ {0,3}${marker[0] === "`" ? "`" : "~"}{${marker.length},}[ \\t]*$`);
      let end = i + 1;
      while (end < lines.length && !close.test(lines[end])) end++;
      out.push({ kind: "fence", value: lines.slice(i + 1, end).join("\n") });
      // The fence renders as a block, which already ends its line; the newline after the
      // closing marker would otherwise show as an empty line under it.
      i = end;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) out.push({ kind: "heading", children: parseUserInline(heading[1]) });
    else pushInline(out, parseUserInline(line));
    if (newline) pushText(out, newline);
  }
  return out;
}
