import type { ReactNode } from 'react'
import { parseMarkdown, tableOfContents, type Block, type Inline } from '../shared/markdown'
import { t } from '../shared/i18n'

function inline(nodes: Inline[]): ReactNode[] {
  return nodes.map((node, i) => {
    switch (node.type) {
      case 'text':
        return node.text
      case 'bold':
        return <strong key={i}>{inline(node.children)}</strong>
      case 'italic':
        return <em key={i}>{inline(node.children)}</em>
      case 'code':
        return <code key={i}>{node.text}</code>
      case 'link':
        return (
          <a key={i} href={node.href} target="_blank" rel="noopener noreferrer nofollow">
            {inline(node.children)}
          </a>
        )
    }
  })
}

function block(b: Block, i: number, idPrefix: string): ReactNode {
  switch (b.type) {
    case 'heading': {
      const Tag = (['h3', 'h4', 'h5'] as const)[b.level - 1]
      return (
        <Tag key={i} id={`${idPrefix}${b.id}`}>
          {inline(b.children)}
        </Tag>
      )
    }
    case 'paragraph':
      return <p key={i}>{inline(b.children)}</p>
    case 'quote':
      return <blockquote key={i}>{inline(b.children)}</blockquote>
    case 'list': {
      const items = b.items.map((item, j) => <li key={j}>{inline(item)}</li>)
      return b.ordered ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>
    }
  }
}

/**
 * A primer's Markdown (shared/markdown.ts) as elements, with a table of contents when it has two or
 * more sections. Heading ids get `idPrefix` so two primers on one page can't collide.
 */
export function Markdown({ source, idPrefix = 'md-' }: { source: string; idPrefix?: string }) {
  const blocks = parseMarkdown(source)
  const toc = tableOfContents(blocks)
  return (
    <div className="markdown">
      {toc.length > 0 && (
        <nav className="markdown-toc" aria-label={t.primer.contents}>
          <strong>{t.primer.contents}</strong>
          <ul>
            {toc.map((h) => (
              <li key={h.id} className={h.level === 2 ? 'markdown-toc-sub' : undefined}>
                <a
                  href={`#${idPrefix}${h.id}`}
                  onClick={(e) => {
                    e.preventDefault()
                    document.getElementById(`${idPrefix}${h.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }}
                >
                  {h.text}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {blocks.map((b, i) => block(b, i, idPrefix))}
    </div>
  )
}
