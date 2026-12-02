import { useState, useSyncExternalStore } from "react";
import { Check, Copy } from "lucide-react";
import { useNotifs } from "./Notifications.js";
import { relativeTime } from "./prDetailModel.js";

const TICK_MS = 30000;
const listeners = new Set<() => void>();
let sharedNow = Date.now();
let timer: number | undefined;

function subscribeNow(listener: () => void): () => void {
  listeners.add(listener);
  if (timer === undefined) {
    sharedNow = Date.now();
    timer = window.setInterval(() => {
      sharedNow = Date.now();
      for (const notify of listeners) notify();
    }, TICK_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };
}

function RelativeTime({ date }: { date: Date }) {
  const now = useSyncExternalStore(subscribeNow, () => sharedNow);
  return (
    <time dateTime={date.toISOString()} title={date.toLocaleString()}>
      {relativeTime(date.getTime(), Math.max(now, Date.now()))}
    </time>
  );
}

export function MessageMeta({ text, timestamp, className }: { text: string; timestamp: number | undefined; className?: string }) {
  const [copied, setCopied] = useState(false);
  const date = timestamp === undefined ? undefined : new Date(timestamp);
  const validDate = date && Number.isFinite(date.getTime()) ? date : undefined;

  const copy = () => {
    if (!navigator.clipboard) return;
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {
        useNotifs.getState().push({
          kind: "error",
          title: "Could not copy message",
          message: "Clipboard access failed."
        });
      });
  };

  return (
    <div className={`msg-meta${className ? ` ${className}` : ""}`}>
      {validDate && <RelativeTime date={validDate} />}
      <button
        type="button"
        className="msg-meta-copy"
        onClick={copy}
        title={copied ? "Copied" : "Copy message"}
        aria-label="Copy message"
      >
        <span className="msg-meta-copy-status" aria-live="polite">
          {copied ? "Copied" : ""}
        </span>
        {copied ? <Check aria-hidden="true" size={14} /> : <Copy aria-hidden="true" size={14} />}
      </button>
    </div>
  );
}
