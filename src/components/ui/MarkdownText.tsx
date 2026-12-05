"use client";

import { Fragment, type ReactNode } from "react";

const LINK_RE = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/;

function inline(text: string): ReactNode[] {
  return text.split(/(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*\*[^*]+\*\*|`[^`]+`|_\([^)]*\)_|\*[^*\n]+\*)/g).map((part, i) => {
    const link = LINK_RE.exec(part);
    if (link)
      return (
        <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--hp-blue)] underline underline-offset-2">
          {link[1]}
        </a>
      );
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (/^`[^`]+`$/.test(part)) return <code key={i} className="rounded bg-[var(--hp-blue-soft)] px-1 font-mono text-[0.92em]">{part.slice(1, -1)}</code>;
    if (/^_\(.*\)_$/.test(part)) return <em key={i} className="text-[var(--hp-muted)]">{part.slice(1, -1)}</em>;
    if (/^\*[^*\n]+\*$/.test(part)) return <em key={i} className="text-[var(--hp-ink-secondary)]">{part.slice(1, -1)}</em>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

const TABLE_ROW_RE = /^\s*\|.*\|\s*$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/;

function splitRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

/** Bảng Markdown: cuộn ngang trên màn 390 px, hàng đầu là tiêu đề. */
function MdTable({ rows }: { rows: string[] }) {
  const body = rows.filter((r) => !TABLE_SEP_RE.test(r)).map(splitRow);
  const [head, ...rest] = body;
  if (!head) return null;
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <table className="min-w-full border-collapse text-[13px] leading-snug">
        <thead>
          <tr>
            {head.map((c, j) => (
              <th key={j} className="border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-2 py-1.5 text-left font-semibold">
                {inline(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rest.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className="border border-[var(--hp-border)] px-2 py-1.5 align-top">
                  {c.split(/<br\s*\/?>/i).map((part, k) => (
                    <span key={k} className="block">
                      {inline(part)}
                    </span>
                  ))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Hiển thị Markdown gọn của câu trả lời AI: tiêu đề, gạch đầu dòng, đánh số, bảng (cuộn ngang), trích dẫn, liên kết. */
export function MarkdownText({ text }: { text: string }) {
  const lines = text.split("\n");
  const out: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] ?? "").trimEnd();
    if (TABLE_ROW_RE.test(line)) {
      const rows: string[] = [];
      while (i < lines.length && (TABLE_ROW_RE.test(lines[i] ?? "") || TABLE_SEP_RE.test(lines[i] ?? ""))) rows.push(lines[i++] ?? "");
      i--;
      out.push(<MdTable key={i} rows={rows} />);
      continue;
    }
    if (!line.trim()) {
      out.push(<div key={i} className="h-1" aria-hidden />);
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      out.push(<hr key={i} className="my-1 border-[var(--hp-border)]" />);
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      out.push(<p key={i} className="pt-1 font-bold">{inline(h[2] ?? "")}</p>);
      continue;
    }
    const quote = /^\s*>\s?(.*)$/.exec(line);
    if (quote) {
      out.push(<p key={i} className="border-l-4 border-[var(--hp-border-strong)] pl-3 text-[var(--hp-ink-secondary)]">{inline(quote[1] ?? "")}</p>);
      continue;
    }
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    if (bullet) {
      out.push(<p key={i} className="flex gap-2 pl-1"><span aria-hidden>•</span><span>{inline(bullet[1] ?? "")}</span></p>);
      continue;
    }
    const num = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
    if (num) {
      out.push(<p key={i} className="flex gap-2 pl-1"><span className="hp-num font-semibold">{num[1]}.</span><span>{inline(num[2] ?? "")}</span></p>);
      continue;
    }
    out.push(<p key={i}>{inline(line)}</p>);
  }
  return <div className="space-y-1.5 text-[15px] leading-relaxed sm:text-base">{out}</div>;
}
