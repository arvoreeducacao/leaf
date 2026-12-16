import { describe, expect, it } from 'vitest'

import {
  pageDraftFromBlock,
  pageTitleLimit,
} from '@/components/editor/turn-into-page'

describe('pageDraftFromBlock', () => {
  it('uses the block text as the page title', () => {
    const draft = pageDraftFromBlock({
      content: [
        { type: 'text', text: 'Biblion ' },
        {
          type: 'link',
          href: '/doc/abc',
          content: [{ type: 'text', text: 'docs' }],
        },
      ],
      children: [],
    })

    expect(draft).toEqual({ title: 'Biblion docs', content: null })
  })

  it('moves the nested blocks into the page content', () => {
    const children = [
      { type: 'paragraph', content: [{ type: 'text', text: 'inside' }] },
    ]

    const draft = pageDraftFromBlock({
      content: [{ type: 'text', text: 'Toggle' }],
      children,
    })

    expect(draft.title).toBe('Toggle')
    expect(JSON.parse(draft.content ?? '')).toEqual(children)
  })

  it('keeps the title on one line and inside the limit', () => {
    const draft = pageDraftFromBlock({
      content: [
        { type: 'text', text: `line one\nline two ${'x'.repeat(300)}` },
      ],
    })

    expect(draft.title.startsWith('line one line two')).toBe(true)
    expect(draft.title).toHaveLength(pageTitleLimit)
  })

  it('returns an empty title for an empty block', () => {
    expect(pageDraftFromBlock({ content: [] })).toEqual({
      title: '',
      content: null,
    })
  })
})
