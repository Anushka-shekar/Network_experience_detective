/**
 * Lightweight, XSS-safe Markdown renderer using pure React elements (no dangerouslySetInnerHTML).
 * Supports fenced code blocks, headings, bullet/numbered lists, bold, italic, and inline code.
 */

function renderInline(text, keyPrefix = "") {
  const parts = [];
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={`${keyPrefix}-c-${idx++}`}
          className="rounded border border-line bg-elevated px-1.5 py-0.5 font-mono-ui text-[11px] text-accent"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={`${keyPrefix}-b-${idx++}`} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em key={`${keyPrefix}-i-${idx++}`} className="italic text-ink/90">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export default function MarkdownMessage({ content }) {
  const raw = String(content || "");
  const segments = raw.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 text-xs leading-relaxed">
      {segments.map((seg, sIdx) => {
        if (seg.startsWith("```") && seg.endsWith("```")) {
          const inner = seg.slice(3, -3);
          const firstNewline = inner.indexOf("\n");
          const hasLang = firstNewline > -1 && /^[a-z0-9_-]+$/i.test(inner.slice(0, firstNewline).trim());
          const lang = hasLang ? inner.slice(0, firstNewline).trim() : null;
          const code = hasLang ? inner.slice(firstNewline + 1) : inner;

          return (
            <div key={`code-${sIdx}`} className="overflow-hidden rounded-lg border border-line bg-canvas">
              {lang && (
                <div className="border-b border-line bg-elevated px-3 py-1 font-mono-ui text-[10px] uppercase text-muted">
                  {lang}
                </div>
              )}
              <pre className="overflow-x-auto p-3 font-mono-ui text-[11px] text-ink">
                <code>{code.replace(/\n$/, "")}</code>
              </pre>
            </div>
          );
        }

        const lines = seg.split(/\r?\n/);
        const blocks = [];
        let listItems = [];
        let listType = null;

        const flushList = (key) => {
          if (!listItems.length) return;
          if (listType === "ol") {
            blocks.push(
              <ol key={`ol-${key}`} className="list-decimal space-y-1 pl-5 text-subtle">
                {listItems.map((li, i) => (
                  <li key={i}>{renderInline(li, `${sIdx}-ol-${key}-${i}`)}</li>
                ))}
              </ol>
            );
          } else {
            blocks.push(
              <ul key={`ul-${key}`} className="list-disc space-y-1 pl-5 text-subtle">
                {listItems.map((li, i) => (
                  <li key={i}>{renderInline(li, `${sIdx}-ul-${key}-${i}`)}</li>
                ))}
              </ul>
            );
          }
          listItems = [];
          listType = null;
        };

        lines.forEach((line, lIdx) => {
          const trimmed = line.trim();
          if (!trimmed) {
            flushList(lIdx);
            return;
          }
          const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
          if (headingMatch) {
            flushList(lIdx);
            blocks.push(
              <p key={`h-${lIdx}`} className="pt-1 text-xs font-semibold text-ink">
                {renderInline(headingMatch[2], `${sIdx}-h-${lIdx}`)}
              </p>
            );
            return;
          }
          const ulMatch = trimmed.match(/^[-*•]\s+(.+)$/);
          if (ulMatch) {
            if (listType && listType !== "ul") flushList(lIdx);
            listType = "ul";
            listItems.push(ulMatch[1]);
            return;
          }
          const olMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
          if (olMatch) {
            if (listType && listType !== "ol") flushList(lIdx);
            listType = "ol";
            listItems.push(olMatch[1]);
            return;
          }
          flushList(lIdx);
          blocks.push(
            <p key={`p-${lIdx}`} className="whitespace-pre-wrap">
              {renderInline(line, `${sIdx}-p-${lIdx}`)}
            </p>
          );
        });
        flushList("end");

        return <div key={`seg-${sIdx}`} className="space-y-1.5">{blocks}</div>;
      })}
    </div>
  );
}
