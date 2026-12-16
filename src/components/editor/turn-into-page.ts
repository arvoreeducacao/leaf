import { blocksToPlainText } from './text-stats'

export const pageTitleLimit = 200

export type PageDraft = Readonly<{
  title: string
  content: string | null
}>

type SourceBlock = Readonly<{
  content?: unknown
  children?: unknown
}>

export function pageDraftFromBlock(block: SourceBlock): PageDraft {
  const title = blocksToPlainText([{ content: block.content }])
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, pageTitleLimit)
  const children = Array.isArray(block.children) ? block.children : []

  return {
    title,
    content: children.length > 0 ? JSON.stringify(children) : null,
  }
}
