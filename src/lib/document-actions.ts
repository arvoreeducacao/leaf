'use server'

import { and, eq, inArray, isNull } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import { getTranslations } from 'next-intl/server'
import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { redirect } from 'next/navigation'

import { db } from '@/db'
import { documentFavorites, documents } from '@/db/schema'
import { getActiveMembership } from '@/lib/active-org'
import { getSession } from '@/lib/auth'
import {
  canEdit,
  getDocumentAccess,
  getTrashedDocumentAccess,
} from '@/lib/authz'
import { copyDatabaseInto } from '@/lib/databases'
import {
  countFavorites,
  favoriteLimit,
  isFavorite,
  nextFavoritePosition,
} from '@/lib/favorites'
import { persistDocumentContent } from '@/lib/document-content'
import { retitleLinksToDocument } from '@/lib/document-link-propagation'
import { duplicatePlacement } from '@/lib/duplicate-placement'
import {
  type CoverCredit,
  clampCoverPosition,
  defaultCoverPosition,
  normalizeCover,
  normalizeCoverCredit,
  serializeCoverCredit,
} from '@/lib/document-cover'
import { normalizeDocumentIcon } from '@/lib/document-icon'
import { listOwnedDocuments, listSubtreeIds } from '@/lib/documents'
import { closeRealtimeConnections } from '@/lib/realtime-room'
import { signalDocumentChanged } from '@/lib/realtime-signals'
import { indexDocument, removeDocumentFromIndex } from '@/lib/search-index'
import { registerUnsplashDownload, unsplashAccessKey } from '@/lib/unsplash'

export type ActionResult = { ok: true } | { ok: false; error: string }

async function errorMessages() {
  return getTranslations('errors')
}

async function notAllowedResult(): Promise<{ ok: false; error: string }> {
  const t = await errorMessages()

  return { ok: false, error: t('notAllowed') }
}

async function requireSession() {
  const session = await getSession()

  if (!session) {
    redirect('/login')
  }

  return session
}

export async function createDocument() {
  const session = await requireSession()
  const id = nanoid(12)
  const now = new Date()
  const membership = await getActiveMembership(session.user.id)

  await db.insert(documents).values({
    id,
    ownerId: session.user.id,
    orgId: membership?.orgId ?? null,
    title: (await getTranslations('document'))('untitled'),
    createdAt: now,
    updatedAt: now,
  })

  revalidatePath('/', 'layout')
  redirect(`/doc/${id}`)
}

export type ChildDocumentDraft = Readonly<{
  title?: string
  content?: string | null
}>

export async function createChildDocument(
  parentId: string,
  draft: ChildDocumentDraft = {},
): Promise<
  { ok: true; id: string; title: string } | { ok: false; error: string }
> {
  const session = await requireSession()

  if (!canEdit(await getDocumentAccess(parentId, session))) {
    return notAllowedResult()
  }

  const parent = await db.query.documents.findFirst({
    where: and(eq(documents.id, parentId), isNull(documents.deletedAt)),
  })

  if (!parent) {
    return notAllowedResult()
  }

  const id = nanoid(12)
  const now = new Date()
  const requestedTitle =
    typeof draft.title === 'string' ? draft.title.trim().slice(0, 200) : ''
  const title =
    requestedTitle.length > 0
      ? requestedTitle
      : (await getTranslations('document'))('untitled')

  await db.insert(documents).values({
    id,
    ownerId: parent.ownerId,
    parentId: parent.id,
    orgId: parent.orgId,
    teamspaceId: parent.teamspaceId,
    orgAccess: parent.orgAccess,
    title,
    createdAt: now,
    updatedAt: now,
  })

  const content = typeof draft.content === 'string' ? draft.content : null
  let persisted = false

  if (content) {
    try {
      persisted = await persistDocumentContent(id, content, session.user.id)
    } catch (error) {
      await db.delete(documents).where(eq(documents.id, id))
      throw error
    }
  }

  if (!persisted) {
    await indexDocument(id)
  }

  revalidatePath('/', 'layout')

  return { ok: true, id, title }
}

export async function renameDocument(
  id: string,
  title: string,
): Promise<ActionResult> {
  const session = await requireSession()
  const access = await getDocumentAccess(id, session)

  if (!canEdit(access)) {
    return notAllowedResult()
  }

  const trimmed = title.trim().slice(0, 200)
  const current = await db.query.documents.findFirst({
    where: eq(documents.id, id),
  })
  const next =
    trimmed.length > 0
      ? trimmed
      : (await getTranslations('document'))('untitled')

  await db
    .update(documents)
    .set({ title: next, updatedAt: new Date() })
    .where(eq(documents.id, id))

  await indexDocument(id)

  if (current) {
    const previous = current.title

    after(async () => {
      const retitled = await retitleLinksToDocument(
        id,
        previous,
        next,
        session.user.id,
      )

      if (retitled > 0) {
        revalidatePath('/', 'layout')
      }
    })
  }

  revalidatePath('/', 'layout')
  revalidatePath(`/doc/${id}`)

  after(() => signalDocumentChanged(id))

  return { ok: true }
}

export async function setDocumentIcon(
  id: string,
  icon: string,
): Promise<ActionResult> {
  const session = await requireSession()
  const access = await getDocumentAccess(id, session)

  if (!canEdit(access)) {
    return notAllowedResult()
  }

  const value = normalizeDocumentIcon(icon)

  if (!value) {
    return { ok: false, error: (await errorMessages())('iconInvalid') }
  }

  await db
    .update(documents)
    .set({ icon: value, updatedAt: new Date() })
    .where(and(eq(documents.id, id), isNull(documents.deletedAt)))

  revalidatePath('/', 'layout')
  revalidatePath(`/doc/${id}`)

  after(() => signalDocumentChanged(id))

  return { ok: true }
}

export async function removeDocumentIcon(id: string): Promise<ActionResult> {
  const session = await requireSession()
  const access = await getDocumentAccess(id, session)

  if (!canEdit(access)) {
    return notAllowedResult()
  }

  await db
    .update(documents)
    .set({ icon: null, updatedAt: new Date() })
    .where(and(eq(documents.id, id), isNull(documents.deletedAt)))

  revalidatePath('/', 'layout')
  revalidatePath(`/doc/${id}`)

  after(() => signalDocumentChanged(id))

  return { ok: true }
}

export type CoverInput = Readonly<{
  cover: string
  credit?: CoverCredit | null
  unsplashDownloadLocation?: string | null
}>

export async function setDocumentCover(
  id: string,
  input: CoverInput,
): Promise<ActionResult> {
  const session = await requireSession()
  const access = await getDocumentAccess(id, session)

  if (!canEdit(access)) {
    return notAllowedResult()
  }

  const cover = normalizeCover(input.cover)

  if (!cover) {
    return { ok: false, error: (await errorMessages())('coverInvalid') }
  }

  const credit = normalizeCoverCredit(input.credit)

  await db
    .update(documents)
    .set({
      cover,
      coverPosition: defaultCoverPosition,
      coverCredit: serializeCoverCredit(credit),
      updatedAt: new Date(),
    })
    .where(and(eq(documents.id, id), isNull(documents.deletedAt)))

  const key = unsplashAccessKey()

  if (key && input.unsplashDownloadLocation) {
    await registerUnsplashDownload(input.unsplashDownloadLocation, key)
  }

  revalidatePath(`/doc/${id}`)

  after(() => signalDocumentChanged(id))

  return { ok: true }
}

export async function setDocumentCoverPosition(
  id: string,
  position: number,
): Promise<ActionResult> {
  const session = await requireSession()
  const access = await getDocumentAccess(id, session)

  if (!canEdit(access)) {
    return notAllowedResult()
  }

  await db
    .update(documents)
    .set({ coverPosition: clampCoverPosition(position) })
    .where(and(eq(documents.id, id), isNull(documents.deletedAt)))

  revalidatePath(`/doc/${id}`)

  after(() => signalDocumentChanged(id))

  return { ok: true }
}

export async function removeDocumentCover(id: string): Promise<ActionResult> {
  const session = await requireSession()
  const access = await getDocumentAccess(id, session)

  if (!canEdit(access)) {
    return notAllowedResult()
  }

  await db
    .update(documents)
    .set({
      cover: null,
      coverPosition: defaultCoverPosition,
      coverCredit: null,
      updatedAt: new Date(),
    })
    .where(and(eq(documents.id, id), isNull(documents.deletedAt)))

  revalidatePath(`/doc/${id}`)

  after(() => signalDocumentChanged(id))

  return { ok: true }
}

export async function updateDocumentContent(
  id: string,
  contentJSON: string,
): Promise<ActionResult> {
  const session = await requireSession()
  const access = await getDocumentAccess(id, session)

  if (!canEdit(access)) {
    return notAllowedResult()
  }

  await persistDocumentContent(id, contentJSON, session.user.id)

  return { ok: true }
}

export type DuplicateResult =
  | { ok: true; id: string }
  | { ok: false; error: string }

export async function duplicateDocument(
  id: string,
): Promise<DuplicateResult> {
  const session = await requireSession()
  const access = await getDocumentAccess(id, session)

  if (!access) {
    return notAllowedResult()
  }

  const source = await db.query.documents.findFirst({
    where: and(eq(documents.id, id), isNull(documents.deletedAt)),
  })

  if (!source) {
    return { ok: false, error: (await errorMessages())('documentNotFound') }
  }

  const placement = duplicatePlacement(source, access)

  if (!placement) {
    return notAllowedResult()
  }

  const copyId = nanoid(12)
  const now = new Date()

  await db.insert(documents).values({
    id: copyId,
    ownerId: session.user.id,
    ...placement,
    kind: source.kind,
    title: (await getTranslations('document'))('copyTitle', {
      title: source.title,
    }).slice(0, 200),
    icon: source.icon,
    cover: source.cover,
    content: source.content,
    properties: source.properties,
    createdAt: now,
    updatedAt: now,
  })

  if (source.kind === 'database') {
    const rowIds = await copyDatabaseInto(
      source.id,
      copyId,
      session.user.id,
      now,
    )

    for (const rowId of rowIds) {
      await indexDocument(rowId)
    }
  }

  await indexDocument(copyId)

  revalidatePath('/', 'layout')

  return { ok: true, id: copyId }
}

export type MoveTarget = Readonly<{
  id: string
  title: string
  path: string
}>

export type MoveTargetsResult =
  | { ok: true; targets: Array<MoveTarget>; currentParentId: string | null }
  | { ok: false; error: string }

export async function listMoveTargets(
  documentId: string,
): Promise<MoveTargetsResult> {
  const session = await requireSession()
  const access = await getDocumentAccess(documentId, session)

  if (access !== 'owner') {
    return notAllowedResult()
  }

  const owned = await listOwnedDocuments(session.user.id)
  const blocked = new Set(await listSubtreeIds(documentId, session.user.id))
  const byId = new Map(owned.map((item) => [item.id, item]))

  function pathOf(id: string): string {
    const titles: Array<string> = []
    const seen = new Set<string>()
    let current = byId.get(id)

    while (current && !seen.has(current.id)) {
      seen.add(current.id)
      titles.unshift(current.title)
      current = current.parentId ? byId.get(current.parentId) : undefined
    }

    return titles.join(' / ')
  }

  const targets = owned
    .filter((item) => !blocked.has(item.id))
    .map((item) => ({ id: item.id, title: item.title, path: pathOf(item.id) }))
    .sort((left, right) => left.path.localeCompare(right.path, 'pt-BR'))

  return {
    ok: true,
    targets,
    currentParentId: byId.get(documentId)?.parentId ?? null,
  }
}

export async function moveDocument(
  id: string,
  parentId: string | null,
): Promise<ActionResult> {
  const session = await requireSession()
  const access = await getDocumentAccess(id, session)

  if (access !== 'owner') {
    return notAllowedResult()
  }

  if (parentId === id) {
    return { ok: false, error: (await errorMessages())('selfParent') }
  }

  if (parentId) {
    const targetAccess = await getDocumentAccess(parentId, session)

    if (targetAccess !== 'owner') {
      return notAllowedResult()
    }

    const subtree = await listSubtreeIds(id, session.user.id)

    if (subtree.includes(parentId)) {
      return { ok: false, error: (await errorMessages())('descendantParent') }
    }
  }

  await db
    .update(documents)
    .set({ parentId, updatedAt: new Date() })
    .where(and(eq(documents.id, id), isNull(documents.deletedAt)))

  const subtree = await listSubtreeIds(id, session.user.id)

  if (parentId) {
    const parent = await db.query.documents.findFirst({
      where: eq(documents.id, parentId),
    })

    if (parent) {
      await db
        .update(documents)
        .set({
          teamspaceId: parent.teamspaceId,
          orgId: parent.orgId,
          orgAccess: parent.orgAccess,
        })
        .where(inArray(documents.id, subtree))
    }
  }

  await closeRealtimeConnections({ documentIds: subtree })

  revalidatePath('/', 'layout')
  revalidatePath(`/doc/${id}`)

  return { ok: true }
}

export async function moveToTrash(id: string): Promise<ActionResult> {
  const session = await requireSession()
  const access = await getDocumentAccess(id, session)

  if (access !== 'owner') {
    return notAllowedResult()
  }

  const subtree = await listSubtreeIds(id, session.user.id)

  await db
    .update(documents)
    .set({ deletedAt: new Date() })
    .where(and(inArray(documents.id, subtree), isNull(documents.deletedAt)))

  await closeRealtimeConnections({ documentIds: subtree, reason: 'trashed' })

  revalidatePath('/', 'layout')

  return { ok: true }
}

export async function restoreDocument(id: string): Promise<ActionResult> {
  const session = await requireSession()
  const access = await getTrashedDocumentAccess(id, session)

  if (access !== 'owner') {
    return notAllowedResult()
  }

  const document = await db.query.documents.findFirst({
    where: eq(documents.id, id),
  })

  if (!document) {
    return notAllowedResult()
  }

  const subtree = await listSubtreeIds(id, session.user.id)
  const now = new Date()

  if (document.parentId) {
    const parent = await db.query.documents.findFirst({
      where: eq(documents.id, document.parentId),
    })

    if (!parent || parent.deletedAt) {
      await db
        .update(documents)
        .set({ parentId: null })
        .where(eq(documents.id, id))
    }
  }

  await db
    .update(documents)
    .set({ deletedAt: null, updatedAt: now })
    .where(inArray(documents.id, subtree))

  revalidatePath('/', 'layout')

  return { ok: true }
}

export async function deleteForever(id: string): Promise<ActionResult> {
  const session = await requireSession()
  const access = await getTrashedDocumentAccess(id, session)

  if (access !== 'owner') {
    return notAllowedResult()
  }

  const subtree = await listSubtreeIds(id, session.user.id)

  await db
    .update(documents)
    .set({ parentId: null })
    .where(inArray(documents.id, subtree))

  await db.delete(documents).where(inArray(documents.id, subtree))

  for (const documentId of subtree) {
    await removeDocumentFromIndex(documentId)
  }

  revalidatePath('/', 'layout')

  return { ok: true }
}

export async function toggleFavorite(id: string): Promise<ActionResult> {
  const session = await requireSession()
  const access = await getDocumentAccess(id, session)

  if (!access) {
    return notAllowedResult()
  }

  const favorited = await isFavorite(session.user.id, id)

  if (favorited) {
    await db
      .delete(documentFavorites)
      .where(
        and(
          eq(documentFavorites.userId, session.user.id),
          eq(documentFavorites.documentId, id),
        ),
      )

    revalidatePath('/', 'layout')

    return { ok: true }
  }

  if ((await countFavorites(session.user.id)) >= favoriteLimit) {
    const t = await errorMessages()

    return { ok: false, error: t('favoriteLimit', { count: favoriteLimit }) }
  }

  await db.insert(documentFavorites).values({
    id: nanoid(12),
    userId: session.user.id,
    documentId: id,
    position: await nextFavoritePosition(session.user.id),
  })

  revalidatePath('/', 'layout')

  return { ok: true }
}
