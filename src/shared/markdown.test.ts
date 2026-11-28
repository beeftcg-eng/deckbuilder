import { describe, expect, it } from 'vitest'
import { parseInline, parseMarkdown, tableOfContents } from './markdown'

describe('primer Markdown', () => {
  it('reads headings, paragraphs, lists and quotes', () => {
    const blocks = parseMarkdown('# Plan\nGo wide\nthen big.\n\n- one\n- two\n  more\n1. first\n> careful')
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'list', 'list', 'quote'])
    expect(blocks[1]).toEqual({ type: 'paragraph', children: [{ type: 'text', text: 'Go wide then big.' }] })
    expect(blocks[2]).toMatchObject({ ordered: false, items: [[{ text: 'one' }], [{ text: 'two more' }]] })
    expect(blocks[3]).toMatchObject({ ordered: true })
  })

  it('reads bold, italic, code and links', () => {
    expect(parseInline('**big** and *small* `x` [site](https://example.com/a)')).toEqual([
      { type: 'bold', children: [{ type: 'text', text: 'big' }] },
      { type: 'text', text: ' and ' },
      { type: 'italic', children: [{ type: 'text', text: 'small' }] },
      { type: 'text', text: ' ' },
      { type: 'code', text: 'x' },
      { type: 'text', text: ' ' },
      { type: 'link', href: 'https://example.com/a', children: [{ type: 'text', text: 'site' }] },
    ])
  })

  it('never makes a link out of anything but http(s), and leaves HTML as text', () => {
    expect(parseInline('[x](javascript:alert(1))').every((n) => n.type === 'text')).toBe(true)
    expect(parseInline('[x](data:text/html,hi)').every((n) => n.type === 'text')).toBe(true)
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([{ type: 'text', text: '<img src=x onerror=alert(1)>' }])
  })

  it('gives headings unique ids and a contents list once there are two', () => {
    const blocks = parseMarkdown('## Matchups\n## Matchups\n### Detail')
    expect(blocks.map((b) => (b.type === 'heading' ? b.id : ''))).toEqual(['matchups', 'matchups-2', 'detail'])
    expect(tableOfContents(blocks).map((h) => h.id)).toEqual(['matchups', 'matchups-2'])
    expect(tableOfContents(parseMarkdown('## Only one'))).toEqual([])
  })

  it('leaves a lone asterisk alone', () => {
    expect(parseInline('2 * 3 = 6')).toEqual([{ type: 'text', text: '2 * 3 = 6' }])
  })
})
