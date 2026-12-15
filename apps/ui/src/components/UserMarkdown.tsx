import { useMemo, type ReactNode } from "react";
import { parseUserMarkdown, type UserInline } from "./userMessageMarkdown.js";

const plain = (value: string): ReactNode => value;

function renderInline(node: UserInline, key: number, renderText: (value: string) => ReactNode): ReactNode {
  switch (node.kind) {
    case "text":
      return <span key={key}>{renderText(node.value)}</span>;
    case "code":
      return <code key={key}>{node.value}</code>;
    case "strong":
      return <strong key={key}>{node.children.map((child, i) => renderInline(child, i, renderText))}</strong>;
    case "em":
      return <em key={key}>{node.children.map((child, i) => renderInline(child, i, renderText))}</em>;
  }
}

// Light Markdown for text the user typed: see userMessageMarkdown.ts for the subset. `renderText`
// decorates plain runs (skill chips, for example); code is never decorated.
export function UserMarkdown({ text, renderText = plain }: { text: string; renderText?: (value: string) => ReactNode }) {
  const nodes = useMemo(() => parseUserMarkdown(text), [text]);
  return nodes.map((node, i) => {
    if (node.kind === "heading") {
      return (
        <span key={i} className="msg-user-heading">
          {node.children.map((child, j) => renderInline(child, j, renderText))}
        </span>
      );
    }
    if (node.kind === "fence") {
      return (
        <code key={i} className="msg-user-fence">
          {node.value}
        </code>
      );
    }
    return renderInline(node, i, renderText);
  });
}
