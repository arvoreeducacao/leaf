import { blocksToPlainText } from './text-stats'

export const pageTitleLimit = 200

export type PageDraft = Readonly<{
  title: string
  content: string | null
}>

type SourceBlock = Readonly<{
  type?: unknown
  props?: unknown
  content?: unknown
  children?: unknown
}>

function blockFingerprint(block: SourceBlock) {
  return JSON.stringify([
    block.type,
    block.props,
    block.content,
    block.children,
  ])
}

export function blockChangedSince(
  snapshot: SourceBlock,
  current: SourceBlock,
): boolean {
  return blockFingerprint(snapshot) !== blockFingerprint(current)
}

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
