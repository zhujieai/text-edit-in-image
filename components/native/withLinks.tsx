import type { ReactNode } from "react";

const LINK_RE = /\[([^\]]+)\]\(([^)\s]+)\)/g;

/** Approved body strings carry markdown links ("see [the privacy policy](/privacy/)").
 * Render such a string as nodes, with real anchors in place of the markup. */
export function withLinks(text: string): ReactNode {
  const parts: ReactNode[] = [];
  let last = 0;
  let key = 0;
  let match: RegExpExecArray | null;
  LINK_RE.lastIndex = 0;
  while ((match = LINK_RE.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push(
      <a key={key++} href={match[2]}>
        {match[1]}
      </a>,
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
