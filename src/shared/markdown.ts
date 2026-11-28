/**
 * The small Markdown that deck primers use (DeckPrimer.tsx), parsed into plain data that React
 * renders as elements. No HTML is ever passed through: a primer is someone else's text on a share
 * link, so anything that isn't the syntax below shows as the literal characters typed.
 *
 *   # / ## / ### headings      - or * bullet lists      1. numbered lists      > quotes
 *   **bold**   *italic*   `code`   [text](https://link)   blank line = new paragraph
 */

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'bold'; children: Inline[] }
  | { type: 'italic'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: Inline[] }

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3; id: string; text: string; children: Inline[] }
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'list'; ordered: boolean; items: Inline[][] }
  | { type: 'quote'; children: Inline[] }

export const PRIMER_MAX_LENGTH = 20000

/** Only web links; `javascript:` and the like stay plain text. */
function safeHref(url: string): string | null {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null
  } catch {
    return null
  }
}

export function parseInline(text: string): Inline[] {
  const out: Inline[] = []
  let plain = ''
  const flush = () => {
    if (plain) out.push({ type: 'text', text: plain })
    plain = ''
  }
  let i = 0
  while (i < text.length) {
    const rest = text.slice(i)
    let m: RegExpExecArray | null
    if ((m = /^`([^`]+)`/.exec(rest))) {
      flush()
      out.push({ type: 'code', text: m[1] })
    } else if ((m = /^\*\*(.+?)\*\*/.exec(rest))) {
      flush()
      out.push({ type: 'bold', children: parseInline(m[1]) })
    } else if ((m = /^\*([^*\s](?:[^*]*[^*\s])?)\*/.exec(rest))) {
      flush()
      out.push({ type: 'italic', children: parseInline(m[1]) })
    } else if ((m = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest)) && safeHref(m[2])) {
      flush()
      out.push({ type: 'link', href: safeHref(m[2])!, children: parseInline(m[1]) })
    } else {
      plain += text[i]
      i++
      continue
    }
    i += m[0].length
  }
  flush()
  return out
}

/** A heading's anchor: its words, lower case, joined by dashes (made unique by the caller). */
function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'section'
  )
}

export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = []
  const used = new Map<string, number>()
  let paragraph: string[] = []
  let list: { ordered: boolean; items: string[] } | null = null
  let quote: string[] = []

  const endParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', children: parseInline(paragraph.join(' ')) })
    paragraph = []
  }
  const endList = () => {
    if (list) blocks.push({ type: 'list', ordered: list.ordered, items: list.items.map(parseInline) })
    list = null
  }
  const endQuote = () => {
    if (quote.length) blocks.push({ type: 'quote', children: parseInline(quote.join(' ')) })
    quote = []
  }
  const endAll = () => {
    endParagraph()
    endList()
    endQuote()
  }

  for (const raw of source.slice(0, PRIMER_MAX_LENGTH).split(/\r?\n/)) {
    const line = raw.trim()
    let m: RegExpExecArray | null
    if (!line) {
      endAll()
    } else if ((m = /^(#{1,3})\s+(.+)$/.exec(line))) {
      endAll()
      const text = m[2].replace(/\s+#+$/, '')
      const base = slug(text)
      const n = used.get(base) ?? 0
      used.set(base, n + 1)
      blocks.push({ type: 'heading', level: m[1].length as 1 | 2 | 3, id: n ? `${base}-${n + 1}` : base, text, children: parseInline(text) })
    } else if ((m = /^[-*]\s+(.+)$/.exec(line)) || (m = /^\d+[.)]\s+(.+)$/.exec(line))) {
      const ordered = /^\d/.test(line)
      endParagraph()
      endQuote()
      if (list && list.ordered !== ordered) endList()
      list ??= { ordered, items: [] }
      list.items.push(m[1])
    } else if ((m = /^>\s?(.*)$/.exec(line))) {
      endParagraph()
      endList()
      quote.push(m[1])
    } else if (list) {
      // A line under a list item continues it.
      list.items[list.items.length - 1] += ` ${line}`
    } else {
      endQuote()
      paragraph.push(line)
    }
  }
  endAll()
  return blocks
}

/** The table of contents: the level-1 and level-2 headings, when there are at least two. */
export function tableOfContents(blocks: Block[]): { id: string; text: string; level: number }[] {
  const headings = blocks.flatMap((b) => (b.type === 'heading' && b.level <= 2 ? [{ id: b.id, text: b.text, level: b.level }] : []))
  return headings.length >= 2 ? headings : []
}
