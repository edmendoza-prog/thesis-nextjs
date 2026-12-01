'use client';

import React from 'react';
import { formatReadableLessonText } from '@/lib/documentParser';

const PRESERVED_ACRONYMS = new Set([
  'UI', 'UX', 'API', 'APIS', 'SSO', 'WCAG', 'HCI', 'ITEC', 'CITEC', 'IRB', 'ACM',
  'SQA', 'LMS', 'HTML', 'CSS', 'JS', 'TS', 'SQL', 'JSON', 'XML', 'HTTP', 'HTTPS',
  'REST', 'SDK', 'IDE', 'AI', 'ML', 'NLP', 'CPU', 'GPU', 'RAM', 'OS', 'DB', 'PDF',
  'URL', 'URI', 'JWT', 'MFA', 'OAUTH', 'RBAC', 'GDPR', 'HIPAA', 'ISO', 'IEEE', 'QA',
  'II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX',
]);

const SMALL_TITLE_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into',
  'nor', 'of', 'on', 'onto', 'or', 'per', 'the', 'to', 'via', 'vs', 'vs.', 'with',
]);

function isShoutyCaps(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length < 3) return false;
  if (!/\p{Lu}/u.test(trimmed)) return false;
  if (/\p{Ll}/u.test(trimmed)) return false;
  return true;
}

/** Converts ALL-CAPS headings into readable Title Case while preserving acronyms. */
function smartTitleCase(line: string): string {
  if (!isShoutyCaps(line)) return line;
  const tokens = line.toLowerCase().split(/(\s+|[:/—–|-])/);
  let wordIndex = 0;
  const totalWords = tokens.filter((t) => /[a-z]/i.test(t)).length;

  return tokens
    .map((tok) => {
      if (!/[a-z]/i.test(tok)) return tok;
      const currentIdx = wordIndex++;
      const upperClean = tok.replace(/[^a-z0-9]/gi, '').toUpperCase();
      if (PRESERVED_ACRONYMS.has(upperClean)) {
        return tok.toUpperCase();
      }
      if (currentIdx > 0 && currentIdx < totalWords - 1 && SMALL_TITLE_WORDS.has(tok)) {
        return tok;
      }
      return tok.charAt(0).toUpperCase() + tok.slice(1);
    })
    .join('');
}

/** Renders bold lead-ins for items like "Title — Description" or "Label: Explanation". */
function renderRichItemText(text: string): React.ReactNode {
  const dashMatch = text.match(/^([^—]{2,60})\s+—\s+([\s\S]+)$/);
  if (dashMatch && !/[.!?]/.test(dashMatch[1])) {
    return (
      <>
        <strong className="font-bold text-[#1E293B]">{dashMatch[1].trim()}</strong>
        <span className="text-slate-400 mx-1.5">—</span>
        <span>{dashMatch[2].trim()}</span>
      </>
    );
  }

  const colonMatch = text.match(/^([A-Z][^:]{1,48}):\s+([\s\S]+)$/);
  if (colonMatch && !/[.!?]/.test(colonMatch[1])) {
    return (
      <>
        <strong className="font-bold text-[#1E293B]">{colonMatch[1].trim()}:</strong>{' '}
        <span>{colonMatch[2].trim()}</span>
      </>
    );
  }

  return text;
}

type ParsedBlock =
  | { kind: 'kicker'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'subheading'; text: string }
  | { kind: 'quote'; text: string }
  | { kind: 'ol'; items: { num: string; text: string }[] }
  | { kind: 'ul'; items: string[] }
  | { kind: 'p'; text: string };

function parseSectionBlocks(body: string, hasSectionBadge: boolean): ParsedBlock[] {
  const rawLines = body.split('\n');
  const blocks: ParsedBlock[] = [];
  let hasMainHeading = false;

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i].trim();
    if (!line) continue;

    // 1. Numbered list item ("1. ...")
    const numMatch = line.match(/^(\d{1,2})\.\s+([\s\S]+)$/);
    if (numMatch) {
      const prev = blocks[blocks.length - 1];
      const item = { num: numMatch[1], text: numMatch[2].trim() };
      if (prev && prev.kind === 'ol') {
        prev.items.push(item);
      } else {
        blocks.push({ kind: 'ol', items: [item] });
      }
      continue;
    }

    // 2. Bulleted list item ("• ..." or "- ...")
    const bulletMatch = line.match(/^(?:•|-|\*)\s+([\s\S]+)$/);
    if (bulletMatch) {
      const prev = blocks[blocks.length - 1];
      const itemText = bulletMatch[1].trim();
      if (prev && prev.kind === 'ul') {
        prev.items.push(itemText);
      } else {
        blocks.push({ kind: 'ul', items: [itemText] });
      }
      continue;
    }

    // 3. Chapter / Module / Unit kicker label
    if (/^(?:chapter|module|unit|part|section)\s+\d+(?:\s*[:—-].*)?$/i.test(line) && line.length <= 48) {
      blocks.push({ kind: 'kicker', text: line.toUpperCase() });
      continue;
    }

    // 4. Quoted callout
    if (/^["“][\s\S]+["”]$/.test(line) && line.length <= 240) {
      blocks.push({ kind: 'quote', text: line });
      continue;
    }

    // 5. Primary section heading (first short title / ALL-CAPS title in the section)
    const isShortNoPeriod =
      line.length <= 85 &&
      !/[.!?]$/.test(line) &&
      !line.startsWith('(');

    if (!hasMainHeading && hasSectionBadge && blocks.filter((b) => b.kind !== 'kicker').length === 0 && isShortNoPeriod) {
      hasMainHeading = true;
      blocks.push({ kind: 'heading', text: smartTitleCase(line) });
      continue;
    }

    // 6. Subheading (ALL-CAPS label or short standalone title line followed by content)
    if (isShoutyCaps(line) && line.length <= 80 && !line.includes('|')) {
      if (!hasMainHeading && blocks.length <= 1) {
        hasMainHeading = true;
        blocks.push({ kind: 'heading', text: smartTitleCase(line) });
      } else {
        blocks.push({ kind: 'subheading', text: smartTitleCase(line) });
      }
      continue;
    }

    const nextNonEmpty = rawLines.slice(i + 1).find((l) => l.trim().length > 0)?.trim() || '';
    if (
      line.length <= 52 &&
      !/[.!?,;:]$/.test(line) &&
      /^[A-Z]/.test(line) &&
      Boolean(nextNonEmpty) &&
      line.split(/\s+/).length <= 7
    ) {
      if (!hasMainHeading && blocks.filter((b) => b.kind !== 'kicker').length === 0) {
        hasMainHeading = true;
        blocks.push({ kind: 'heading', text: line });
      } else {
        blocks.push({ kind: 'subheading', text: line });
      }
      continue;
    }

    // 7. Regular paragraph
    blocks.push({ kind: 'p', text: line });
  }

  return blocks;
}

export default function LessonContentRenderer({
  content,
  fontSizeClass = 'text-base leading-relaxed',
}: {
  content: string;
  fontSizeClass?: string;
}) {
  const formatted = React.useMemo(() => formatReadableLessonText(content || ''), [content]);

  const sections = React.useMemo(() => {
    const rawSections = formatted.split(/\n(?=(?:---\s*Page\s+\d+\s*---|===\s*Slide\s+\d+\s*===))/i);
    return rawSections
      .map((sec) => {
        const m = sec.match(/^(?:---\s*(Page\s+\d+)\s*---|===\s*(Slide\s+\d+)\s*===)\s*\n?([\s\S]*)$/i);
        if (m) {
          const badge = m[1] || m[2] || '';
          const body = (m[3] || '').trim();
          return { badge, blocks: parseSectionBlocks(body, true) };
        }
        return { badge: '', blocks: parseSectionBlocks(sec.trim(), false) };
      })
      .filter((s) => s.blocks.length > 0);
  }, [formatted]);

  return (
    <div className={`space-y-6 text-[#1E293B] font-sans selection:bg-[#BAC4FF] ${fontSizeClass}`}>
      {sections.map((sec, sIdx) => (
        <section
          key={sIdx}
          className={
            sIdx > 0
              ? 'pt-6 border-t border-slate-200/90 space-y-3.5'
              : 'space-y-3.5'
          }
        >
          {sec.badge && (
            <div>
              <span className="inline-flex items-center rounded-lg bg-[#EDF0FF] px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#4255FF] border border-indigo-200/70">
                {sec.badge}
              </span>
            </div>
          )}

          {sec.blocks.map((block, bIdx) => {
            switch (block.kind) {
              case 'kicker':
                return (
                  <div
                    key={bIdx}
                    className="text-[11px] font-extrabold uppercase tracking-widest text-[#4255FF] pt-1"
                  >
                    {block.text}
                  </div>
                );
              case 'heading':
                return (
                  <h4
                    key={bIdx}
                    className="font-heading text-lg sm:text-xl font-extrabold text-[#1E293B] tracking-tight leading-snug"
                  >
                    {block.text}
                  </h4>
                );
              case 'subheading':
                return (
                  <h5
                    key={bIdx}
                    className="font-heading text-sm sm:text-base font-bold text-[#2E3856] pt-2 leading-snug"
                  >
                    {block.text}
                  </h5>
                );
              case 'quote':
                return (
                  <blockquote
                    key={bIdx}
                    className="rounded-r-xl border-l-4 border-[#4255FF] bg-indigo-50/50 px-4 py-3 italic text-slate-700"
                  >
                    {block.text}
                  </blockquote>
                );
              case 'ol':
                return (
                  <ol key={bIdx} className="space-y-2.5 pt-1">
                    {block.items.map((item, iIdx) => (
                      <li
                        key={iIdx}
                        className="flex items-start gap-3 rounded-xl bg-slate-50/90 border border-slate-200/70 px-3.5 py-2.5"
                      >
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#4255FF] text-xs font-extrabold text-white shadow-2xs">
                          {item.num}
                        </span>
                        <span className="min-w-0 flex-1 text-slate-700 leading-relaxed">
                          {renderRichItemText(item.text)}
                        </span>
                      </li>
                    ))}
                  </ol>
                );
              case 'ul':
                return (
                  <ul key={bIdx} className="space-y-2 pt-0.5 pl-1">
                    {block.items.map((item, iIdx) => (
                      <li key={iIdx} className="flex items-start gap-2.5 text-slate-700 leading-relaxed">
                        <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#4255FF]" />
                        <span className="min-w-0 flex-1">{renderRichItemText(item)}</span>
                      </li>
                    ))}
                  </ul>
                );
              case 'p':
              default:
                return (
                  <p key={bIdx} className="text-slate-700 leading-relaxed">
                    {block.text}
                  </p>
                );
            }
          })}
        </section>
      ))}
    </div>
  );
}
