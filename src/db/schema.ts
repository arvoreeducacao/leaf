import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  boolean,
  customType,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core'

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType() {
    return 'bytea'
  },
  fromDriver(value) {
    return new Uint8Array(value)
  },
  toDriver(value) {
    return Buffer.from(value)
  },
})

const jsonText = customType<{ data: unknown; driverData: string }>({
  dataType() {
    return 'text'
  },
  fromDriver(value) {
    try {
      return JSON.parse(value) as unknown
    } catch {
      return value
    }
  },
  toDriver(value) {
    return typeof value === 'string' ? value : JSON.stringify(value)
  },
})

const AUTH_ID = 36
const APP_ID = 21

const utcNow = sql`(now() at time zone 'utc')`

export const organizationRole = pgEnum('organization_role', [
  'owner',
  'admin',
  'member',
])

export const inviteRole = pgEnum('invite_role', ['admin', 'member'])

export const teamspaceAccess = pgEnum('teamspace_access', ['open', 'closed'])

export const teamspaceRole = pgEnum('teamspace_role', ['owner', 'member'])

export const accessRole = pgEnum('access_role', [
  'viewer',
  'commenter',
  'editor',
])

export const documentKind = pgEnum('document_kind', [
  'page',
  'database',
  'row',
  'template',
])

export const databasePropertyType = pgEnum('database_property_type', [
  'text',
  'number',
  'select',
  'multiSelect',
  'date',
  'checkbox',
  'url',
  'person',
  'status',
  'uniqueId',
  'files',
])

export const databaseViewType = pgEnum('database_view_type', [
  'table',
  'board',
  'form',
  'gallery',
  'list',
  'calendar',
  'timeline',
])

export const commentOrigin = pgEnum('comment_origin', ['leaf', 'slack'])

export const notificationKind = pgEnum('notification_kind', ['mention'])

export const notionDocumentKind = pgEnum('notion_document_kind', [
  'page',
  'database',
  'row',
])

export const githubDocumentKind = pgEnum('github_document_kind', [
  'database',
  'row',
  'repo',
])

export const user = pgTable('user', {
  id: varchar('id', { length: AUTH_ID }).primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  emailVerified: boolean('email_verified')
    .$defaultFn(() => false)
    .notNull(),
  image: text('image'),
  createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
    .$defaultFn(() => new Date())
    .notNull(),
  updatedAt: timestamp('updated_at', { mode: 'date', precision: 3 })
    .$defaultFn(() => new Date())
    .notNull(),
})

export const session = pgTable('session', {
  id: varchar('id', { length: AUTH_ID }).primaryKey(),
  expiresAt: timestamp('expires_at', { mode: 'date', precision: 3 }).notNull(),
  token: varchar('token', { length: 255 }).notNull().unique(),
  createdAt: timestamp('created_at', { mode: 'date', precision: 3 }).notNull(),
  updatedAt: timestamp('updated_at', { mode: 'date', precision: 3 }).notNull(),
  ipAddress: varchar('ip_address', { length: 64 }),
  userAgent: varchar('user_agent', { length: 512 }),
  userId: varchar('user_id', { length: AUTH_ID })
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
})

export const account = pgTable('account', {
  id: varchar('id', { length: AUTH_ID }).primaryKey(),
  issuer: varchar('issuer', { length: 255 }),
  accountId: varchar('account_id', { length: 255 }).notNull(),
  providerId: varchar('provider_id', { length: 255 }).notNull(),
  userId: varchar('user_id', { length: AUTH_ID })
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', {
    mode: 'date',
    precision: 3,
  }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', {
    mode: 'date',
    precision: 3,
  }),
  scope: varchar('scope', { length: 512 }),
  password: varchar('password', { length: 512 }),
  createdAt: timestamp('created_at', { mode: 'date', precision: 3 }).notNull(),
  updatedAt: timestamp('updated_at', { mode: 'date', precision: 3 }).notNull(),
})

export const verification = pgTable('verification', {
  id: varchar('id', { length: AUTH_ID }).primaryKey(),
  identifier: varchar('identifier', { length: 255 }).notNull(),
  value: varchar('value', { length: 2048 }).notNull(),
  expiresAt: timestamp('expires_at', { mode: 'date', precision: 3 }).notNull(),
  createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
    .$defaultFn(() => new Date())
    .notNull(),
  updatedAt: timestamp('updated_at', { mode: 'date', precision: 3 })
    .$defaultFn(() => new Date())
    .notNull(),
})

export const passkey = pgTable(
  'passkey',
  {
    id: varchar('id', { length: AUTH_ID }).primaryKey(),
    name: varchar('name', { length: 255 }),
    publicKey: text('public_key').notNull(),
    userId: varchar('user_id', { length: AUTH_ID })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    credentialID: varchar('credential_id', { length: 255 }).notNull(),
    counter: integer('counter').notNull(),
    deviceType: varchar('device_type', { length: 64 }).notNull(),
    backedUp: boolean('backed_up').notNull(),
    transports: varchar('transports', { length: 255 }),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
      .$defaultFn(() => new Date())
      .notNull(),
    aaguid: varchar('aaguid', { length: 64 }),
  },
  (table) => [
    index('passkey_user_idx').on(table.userId),
    uniqueIndex('passkey_credential_idx').on(table.credentialID),
  ],
)

export const organizations = pgTable('organizations', {
  id: varchar('id', { length: APP_ID }).primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  icon: varchar('icon', { length: 1024 }),
  inviteToken: varchar('invite_token', { length: 64 }).unique(),
  createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
    .notNull()
    .default(utcNow),
})

export const organizationMembers = pgTable(
  'organization_members',
  {
    id: varchar('id', { length: APP_ID }).primaryKey(),
    orgId: varchar('org_id', { length: APP_ID })
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: varchar('user_id', { length: AUTH_ID })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: organizationRole('role').notNull().default('member'),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
      .notNull()
      .default(utcNow),
  },
  (table) => [
    uniqueIndex('organization_members_org_user_unq').on(
      table.orgId,
      table.userId,
    ),
    index('organization_members_user_id_idx').on(table.userId),
  ],
)

export const organizationInvites = pgTable(
  'organization_invites',
  {
    id: varchar('id', { length: APP_ID }).primaryKey(),
    orgId: varchar('org_id', { length: APP_ID })
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    email: varchar('email', { length: 255 }).notNull(),
    role: inviteRole('role').notNull().default('member'),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
      .notNull()
      .default(utcNow),
  },
  (table) => [
    uniqueIndex('organization_invites_org_email_unq').on(
      table.orgId,
      table.email,
    ),
    index('organization_invites_email_idx').on(table.email),
  ],
)

export const teamspaces = pgTable(
  'teamspaces',
  {
    id: varchar('id', { length: APP_ID }).primaryKey(),
    orgId: varchar('org_id', { length: APP_ID })
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 255 }).notNull(),
    access: teamspaceAccess('access').notNull().default('open'),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
      .notNull()
      .default(utcNow),
  },
  (table) => [index('teamspaces_org_id_idx').on(table.orgId)],
)

export const teamspaceMembers = pgTable(
  'teamspace_members',
  {
    id: varchar('id', { length: APP_ID }).primaryKey(),
    teamspaceId: varchar('teamspace_id', { length: APP_ID })
      .notNull()
      .references(() => teamspaces.id, { onDelete: 'cascade' }),
    userId: varchar('user_id', { length: AUTH_ID })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: teamspaceRole('role').notNull().default('member'),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
      .notNull()
      .default(utcNow),
  },
  (table) => [
    uniqueIndex('teamspace_members_teamspace_user_unq').on(
      table.teamspaceId,
      table.userId,
    ),
    index('teamspace_members_user_id_idx').on(table.userId),
  ],
)

export const documents = pgTable(
  'documents',
  {
    id: varchar('id', { length: APP_ID }).primaryKey(),
    ownerId: varchar('owner_id', { length: AUTH_ID })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    parentId: varchar('parent_id', { length: APP_ID }).references(
      (): AnyPgColumn => documents.id,
      { onDelete: 'set null' },
    ),
    orgId: varchar('org_id', { length: APP_ID }).references(
      () => organizations.id,
      { onDelete: 'set null' },
    ),
    teamspaceId: varchar('teamspace_id', { length: APP_ID }).references(
      () => teamspaces.id,
      { onDelete: 'set null' },
    ),
    orgAccess: accessRole('org_access'),
    kind: documentKind('kind').notNull().default('page'),
    title: varchar('title', { length: 500 }).notNull().default('Sem título'),
    icon: varchar('icon', { length: 1024 }),
    cover: varchar('cover', { length: 2048 }),
    coverPosition: integer('cover_position').notNull().default(50),
    coverCredit: varchar('cover_credit', { length: 1024 }),
    content: text('content'),
    properties: text('properties'),
    defaultTemplateId: varchar('default_template_id', {
      length: APP_ID,
    }).references((): AnyPgColumn => documents.id, {
      onDelete: 'set null',
    }),
    publicToken: varchar('public_token', { length: 64 }).unique(),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
      .notNull()
      .default(utcNow),
    updatedAt: timestamp('updated_at', { mode: 'date', precision: 3 })
      .notNull()
      .default(utcNow),
    deletedAt: timestamp('deleted_at', { mode: 'date', precision: 3 }),
  },
  (table) => [
    index('documents_owner_id_idx').on(table.ownerId),
    index('documents_parent_id_idx').on(table.parentId),
    index('documents_org_id_idx').on(table.orgId),
    index('documents_teamspace_id_idx').on(table.teamspaceId),
    index('documents_kind_parent_id_idx').on(table.kind, table.parentId),
  ],
)

export const databaseProperties = pgTable(
  'database_properties',
  {
    id: varchar('id', { length: APP_ID }).primaryKey(),
    databaseId: varchar('database_id', { length: APP_ID })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    type: databasePropertyType('type').notNull().default('text'),
    options: text('options'),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
      .notNull()
      .default(utcNow),
  },
  (table) => [
    index('database_properties_database_id_position_idx').on(
      table.databaseId,
      table.position,
    ),
  ],
)

export const databaseViews = pgTable(
  'database_views',
  {
    id: varchar('id', { length: APP_ID }).primaryKey(),
    databaseId: varchar('database_id', { length: APP_ID })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    type: databaseViewType('type').notNull().default('table'),
    config: text('config'),
    publicToken: varchar('public_token', { length: 64 }).unique(),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
      .notNull()
      .default(utcNow),
  },
  (table) => [
    index('database_views_database_id_position_idx').on(
      table.databaseId,
      table.position,
    ),
  ],
)

export const formWebhooks = pgTable('form_webhooks', {
  viewId: varchar('view_id', { length: APP_ID })
    .primaryKey()
    .references(() => databaseViews.id, { onDelete: 'cascade' }),
  url: varchar('url', { length: 500 }),
  channelId: varchar('channel_id', { length: 32 }),
  channelName: varchar('channel_name', { length: 120 }),
  pullThread: boolean('pull_thread').notNull().default(true),
  pushComments: boolean('push_comments').notNull().default(true),
  createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
    .notNull()
    .default(utcNow),
  updatedAt: timestamp('updated_at', { mode: 'date', precision: 3 })
    .notNull()
    .default(utcNow),
})

export const slackThreads = pgTable(
  'slack_threads',
  {
    documentId: varchar('document_id', { length: APP_ID })
      .primaryKey()
      .references(() => documents.id, { onDelete: 'cascade' }),
    viewId: varchar('view_id', { length: APP_ID }).references(
      () => databaseViews.id,
      { onDelete: 'set null' },
    ),
    channelId: varchar('channel_id', { length: 32 }).notNull(),
    messageTs: varchar('message_ts', { length: 32 }).notNull(),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
      .notNull()
      .default(utcNow),
  },
  (table) => [
    uniqueIndex('slack_threads_channel_message_ts_idx').on(
      table.channelId,
      table.messageTs,
    ),
  ],
)

export const documentRealtimeState = pgTable('document_realtime_state', {
  documentId: varchar('document_id', { length: APP_ID })
    .primaryKey()
    .references(() => documents.id, { onDelete: 'cascade' }),
  identity: varchar('identity', { length: 24 }).notNull(),
  state: bytea('state').notNull(),
  updatedAt: timestamp('updated_at', { mode: 'date', precision: 3 })
    .notNull()
    .default(utcNow),
})

export const documentShares = pgTable(
  'document_shares',
  {
    id: varchar('id', { length: APP_ID }).primaryKey(),
    documentId: varchar('document_id', { length: APP_ID })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    granteeEmail: varchar('grantee_email', { length: 255 }).notNull(),
    role: accessRole('role').notNull().default('viewer'),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
      .notNull()
      .default(utcNow),
  },
  (table) => [
    uniqueIndex('document_shares_doc_email_unq').on(
      table.documentId,
      table.granteeEmail,
    ),
    index('document_shares_grantee_email_idx').on(table.granteeEmail),
  ],
)

export const documentVersions = pgTable(
  'document_versions',
  {
    id: varchar('id', { length: APP_ID }).primaryKey(),
    documentId: varchar('document_id', { length: APP_ID })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 500 }).notNull(),
    content: text('content'),
    authorId: varchar('author_id', { length: AUTH_ID }).references(
      () => user.id,
      { onDelete: 'set null' },
    ),
    createdAt: timestamp('created_at', {
      mode: 'date',
      precision: 3,
    }).notNull(),
  },
  (table) => [
    index('document_versions_document_id_created_at_idx').on(
      table.documentId,
      table.createdAt,
    ),
    index('document_versions_author_id_idx').on(table.authorId),
  ],
)

export const comments = pgTable(
  'comments',
  {
    id: varchar('id', { length: APP_ID }).primaryKey(),
    documentId: varchar('document_id', { length: APP_ID })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    parentId: varchar('parent_id', { length: APP_ID }).references(
      (): AnyPgColumn => comments.id,
      { onDelete: 'cascade' },
    ),
    blockId: varchar('block_id', { length: 64 }),
    authorId: varchar('author_id', { length: AUTH_ID }).references(
      () => user.id,
      { onDelete: 'set null' },
    ),
    body: varchar('body', { length: 2000 }).notNull(),
    origin: commentOrigin('origin').notNull().default('leaf'),
    externalId: varchar('external_id', { length: 64 }),
    externalAuthorId: varchar('external_author_id', { length: 32 }),
    externalAuthorName: varchar('external_author_name', { length: 255 }),
    externalAuthorImage: varchar('external_author_image', { length: 1024 }),
    resolvedAt: timestamp('resolved_at', { mode: 'date', precision: 3 }),
    createdAt: timestamp('created_at', {
      mode: 'date',
      precision: 3,
    }).notNull(),
    updatedAt: timestamp('updated_at', {
      mode: 'date',
      precision: 3,
    }).notNull(),
  },
  (table) => [
    index('comments_document_id_created_at_idx').on(
      table.documentId,
      table.createdAt,
    ),
    index('comments_parent_id_idx').on(table.parentId),
    index('comments_author_id_idx').on(table.authorId),
    uniqueIndex('comments_document_id_external_id_idx').on(
      table.documentId,
      table.externalId,
    ),
  ],
)

export const notifications = pgTable(
  'notifications',
  {
    id: varchar('id', { length: APP_ID }).primaryKey(),
    recipientId: varchar('recipient_id', { length: AUTH_ID })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    actorId: varchar('actor_id', { length: AUTH_ID }).references(
      () => user.id,
      { onDelete: 'set null' },
    ),
    documentId: varchar('document_id', { length: APP_ID })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    kind: notificationKind('kind').notNull().default('mention'),
    sourceKey: varchar('source_key', { length: 64 }).notNull(),
    readAt: timestamp('read_at', { mode: 'date', precision: 3 }),
    createdAt: timestamp('created_at', {
      mode: 'date',
      precision: 3,
    }).notNull(),
  },
  (table) => [
    uniqueIndex('notifications_recipient_document_source_idx').on(
      table.recipientId,
      table.documentId,
      table.sourceKey,
    ),
    index('notifications_recipient_created_at_idx').on(
      table.recipientId,
      table.createdAt,
    ),
    index('notifications_document_id_idx').on(table.documentId),
    index('notifications_actor_id_idx').on(table.actorId),
  ],
)

export const notionDocuments = pgTable(
  'notion_documents',
  {
    userId: varchar('user_id', { length: AUTH_ID })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    notionId: varchar('notion_id', { length: 64 }).notNull(),
    documentId: varchar('document_id', { length: APP_ID })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    parentNotionId: varchar('parent_notion_id', { length: 64 }),
    kind: notionDocumentKind('kind').notNull().default('page'),
    lastEditedAt: timestamp('last_edited_at', { mode: 'date', precision: 3 }),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
      .notNull()
      .default(utcNow),
    updatedAt: timestamp('updated_at', { mode: 'date', precision: 3 })
      .notNull()
      .default(utcNow),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.notionId] }),
    index('notion_documents_document_id_idx').on(table.documentId),
    index('notion_documents_user_parent_idx').on(
      table.userId,
      table.parentNotionId,
    ),
  ],
)

export const githubDocuments = pgTable(
  'github_documents',
  {
    userId: varchar('user_id', { length: AUTH_ID })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    githubId: varchar('github_id', { length: 191 }).notNull(),
    documentId: varchar('document_id', { length: APP_ID })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    kind: githubDocumentKind('kind').notNull().default('row'),
    updatedAt: timestamp('updated_at', { mode: 'date', precision: 3 }),
    syncedAt: timestamp('synced_at', { mode: 'date', precision: 3 })
      .notNull()
      .default(utcNow),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.githubId] }),
    index('github_documents_document_id_idx').on(table.documentId),
  ],
)

export const notionConnections = pgTable('notion_connections', {
  userId: varchar('user_id', { length: AUTH_ID })
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token').notNull(),
  workspaceId: varchar('workspace_id', { length: 64 }),
  workspaceName: varchar('workspace_name', { length: 255 }),
  botId: varchar('bot_id', { length: 64 }),
  createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
    .notNull()
    .default(utcNow),
  updatedAt: timestamp('updated_at', { mode: 'date', precision: 3 })
    .notNull()
    .default(utcNow),
})

export const sidebarPreferences = pgTable('sidebar_preferences', {
  userId: varchar('user_id', { length: AUTH_ID })
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  sections: text('sections').notNull(),
  updatedAt: timestamp('updated_at', { mode: 'date', precision: 3 })
    .notNull()
    .default(utcNow),
})

export const documentFavorites = pgTable(
  'document_favorites',
  {
    id: varchar('id', { length: APP_ID }).primaryKey(),
    userId: varchar('user_id', { length: AUTH_ID })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    documentId: varchar('document_id', { length: APP_ID })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 })
      .notNull()
      .default(utcNow),
  },
  (table) => [
    uniqueIndex('document_favorites_user_document_idx').on(
      table.userId,
      table.documentId,
    ),
    index('document_favorites_user_id_idx').on(table.userId),
  ],
)

export const documentVisits = pgTable(
  'document_visits',
  {
    userId: varchar('user_id', { length: AUTH_ID })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    documentId: varchar('document_id', { length: APP_ID })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    visitedAt: timestamp('visited_at', {
      mode: 'date',
      precision: 3,
    }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.documentId] }),
    index('document_visits_user_visited_idx').on(table.userId, table.visitedAt),
    index('document_visits_document_id_idx').on(table.documentId),
  ],
)

export const documentLinks = pgTable(
  'document_links',
  {
    sourceId: varchar('source_id', { length: APP_ID })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    targetId: varchar('target_id', { length: APP_ID })
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    context: varchar('context', { length: 255 }).notNull().default(''),
  },
  (table) => [
    primaryKey({ columns: [table.sourceId, table.targetId] }),
    index('document_links_target_id_idx').on(table.targetId),
  ],
)

export const documentLinkScans = pgTable('document_link_scans', {
  documentId: varchar('document_id', { length: APP_ID })
    .primaryKey()
    .references(() => documents.id, { onDelete: 'cascade' }),
  scannedAt: timestamp('scanned_at', { mode: 'date', precision: 3 }).notNull(),
})

export const databaseViewDrafts = pgTable(
  'database_view_drafts',
  {
    id: varchar('id', { length: APP_ID }).primaryKey(),
    viewId: varchar('view_id', { length: APP_ID })
      .notNull()
      .references(() => databaseViews.id, { onDelete: 'cascade' }),
    userId: varchar('user_id', { length: AUTH_ID })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    config: text('config'),
    updatedAt: timestamp('updated_at', { mode: 'date', precision: 3 })
      .notNull()
      .default(utcNow),
  },
  (table) => [
    uniqueIndex('database_view_drafts_view_user_idx').on(
      table.viewId,
      table.userId,
    ),
    index('database_view_drafts_user_id_idx').on(table.userId),
  ],
)

export type Document = typeof documents.$inferSelect
export type DocumentKind = Document['kind']
export type DatabaseProperty = typeof databaseProperties.$inferSelect
export type DatabasePropertyType = DatabaseProperty['type']
export type DatabaseView = typeof databaseViews.$inferSelect
export type FormWebhook = typeof formWebhooks.$inferSelect
export type DatabaseViewType = DatabaseView['type']
export type DatabaseViewDraft = typeof databaseViewDrafts.$inferSelect
export type DocumentShare = typeof documentShares.$inferSelect
export type ShareRole = DocumentShare['role']
export type Organization = typeof organizations.$inferSelect
export type OrganizationMember = typeof organizationMembers.$inferSelect
export type OrganizationRole = OrganizationMember['role']
export type OrganizationInvite = typeof organizationInvites.$inferSelect
export type InviteRole = OrganizationInvite['role']
export type OrgAccess = NonNullable<Document['orgAccess']>
export type Teamspace = typeof teamspaces.$inferSelect
export type TeamspaceAccess = Teamspace['access']
export type TeamspaceMember = typeof teamspaceMembers.$inferSelect
export type TeamspaceRole = TeamspaceMember['role']
export type DocumentVersion = typeof documentVersions.$inferSelect
export type Comment = typeof comments.$inferSelect
export type CommentOrigin = Comment['origin']
export type SlackThread = typeof slackThreads.$inferSelect
export type Notification = typeof notifications.$inferSelect
export type NotionConnection = typeof notionConnections.$inferSelect

const OAUTH_CLIENT_ID = 64

export const jwks = pgTable('jwks', {
  id: varchar('id', { length: AUTH_ID }).primaryKey(),
  publicKey: text('public_key').notNull(),
  privateKey: text('private_key').notNull(),
  alg: varchar('alg', { length: 16 }),
  crv: varchar('crv', { length: 16 }),
  createdAt: timestamp('created_at', { mode: 'date', precision: 3 }).notNull(),
  expiresAt: timestamp('expires_at', { mode: 'date', precision: 3 }),
})

export const oauthClients = pgTable(
  'oauth_clients',
  {
    id: varchar('id', { length: AUTH_ID }).primaryKey(),
    clientId: varchar('client_id', { length: OAUTH_CLIENT_ID })
      .notNull()
      .unique(),
    clientSecret: varchar('client_secret', { length: 255 }),
    clientDiscoveryId: varchar('client_discovery_id', { length: 64 }),
    disabled: boolean('disabled').notNull().default(false),
    skipConsent: boolean('skip_consent'),
    enableEndSession: boolean('enable_end_session'),
    subjectType: varchar('subject_type', { length: 16 }),
    scopes: jsonText('scopes'),
    clientCredentialsScopes: jsonText('client_credentials_scopes'),
    userId: varchar('user_id', { length: AUTH_ID }).references(() => user.id, {
      onDelete: 'set null',
    }),
    referenceId: varchar('reference_id', { length: 64 }),
    name: varchar('name', { length: 255 }),
    uri: varchar('uri', { length: 2048 }),
    icon: varchar('icon', { length: 2048 }),
    contacts: jsonText('contacts'),
    tos: varchar('tos', { length: 2048 }),
    policy: varchar('policy', { length: 2048 }),
    softwareId: varchar('software_id', { length: 255 }),
    softwareVersion: varchar('software_version', { length: 64 }),
    softwareStatement: text('software_statement'),
    redirectUris: jsonText('redirect_uris').notNull(),
    postLogoutRedirectUris: jsonText('post_logout_redirect_uris'),
    backchannelLogoutUri: varchar('backchannel_logout_uri', { length: 2048 }),
    backchannelLogoutSessionRequired: boolean(
      'backchannel_logout_session_required',
    ),
    tokenEndpointAuthMethod: varchar('token_endpoint_auth_method', {
      length: 32,
    }),
    applicationType: varchar('application_type', { length: 16 }),
    jwks: text('jwks'),
    jwksUri: varchar('jwks_uri', { length: 2048 }),
    grantTypes: jsonText('grant_types'),
    responseTypes: jsonText('response_types'),
    requirePKCE: boolean('require_pkce'),
    dpopBoundAccessTokens: boolean('dpop_bound_access_tokens')
      .notNull()
      .default(false),
    metadata: jsonText('metadata'),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 }),
    updatedAt: timestamp('updated_at', { mode: 'date', precision: 3 }),
  },
  (table) => [index('oauth_clients_user_id_idx').on(table.userId)],
)

export const oauthResources = pgTable('oauth_resources', {
  id: varchar('id', { length: AUTH_ID }).primaryKey(),
  identifier: varchar('identifier', { length: 512 }).notNull().unique(),
  name: varchar('name', { length: 255 }).notNull(),
  accessTokenTtl: integer('access_token_ttl'),
  refreshTokenTtl: integer('refresh_token_ttl'),
  signingAlgorithm: varchar('signing_algorithm', { length: 16 }),
  signingKeyId: varchar('signing_key_id', { length: AUTH_ID }),
  allowedScopes: jsonText('allowed_scopes'),
  customClaims: jsonText('custom_claims'),
  dpopBoundAccessTokensRequired: boolean('dpop_bound_access_tokens_required')
    .notNull()
    .default(false),
  disabled: boolean('disabled').notNull().default(false),
  policyVersion: integer('policy_version').notNull().default(1),
  metadata: jsonText('metadata'),
  createdAt: timestamp('created_at', { mode: 'date', precision: 3 }),
  updatedAt: timestamp('updated_at', { mode: 'date', precision: 3 }),
})

export const oauthClientResources = pgTable(
  'oauth_client_resources',
  {
    id: varchar('id', { length: AUTH_ID }).primaryKey(),
    clientId: varchar('client_id', { length: OAUTH_CLIENT_ID })
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: 'cascade' }),
    resourceId: varchar('resource_id', { length: 512 })
      .notNull()
      .references(() => oauthResources.identifier, { onDelete: 'cascade' }),
    metadata: jsonText('metadata'),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 }),
  },
  (table) => [
    uniqueIndex('oauth_client_resources_client_resource_unq').on(
      table.clientId,
      table.resourceId,
    ),
  ],
)

export const oauthRefreshTokens = pgTable(
  'oauth_refresh_tokens',
  {
    id: varchar('id', { length: AUTH_ID }).primaryKey(),
    token: varchar('token', { length: 255 }).notNull().unique(),
    clientId: varchar('client_id', { length: OAUTH_CLIENT_ID })
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: 'cascade' }),
    sessionId: varchar('session_id', { length: AUTH_ID }).references(
      () => session.id,
      { onDelete: 'set null' },
    ),
    userId: varchar('user_id', { length: AUTH_ID })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    referenceId: varchar('reference_id', { length: 64 }),
    authorizationCodeId: varchar('authorization_code_id', { length: 255 }),
    resources: jsonText('resources'),
    requestedUserInfoClaims: jsonText('requested_user_info_claims'),
    scopes: jsonText('scopes').notNull(),
    confirmation: jsonText('confirmation'),
    rotationReplayResponse: text('rotation_replay_response'),
    rotationReplayExpiresAt: timestamp('rotation_replay_expires_at', {
      mode: 'date',
      precision: 3,
    }),
    rotatedAt: timestamp('rotated_at', { mode: 'date', precision: 3 }),
    authTime: timestamp('auth_time', { mode: 'date', precision: 3 }),
    revoked: timestamp('revoked', { mode: 'date', precision: 3 }),
    expiresAt: timestamp('expires_at', { mode: 'date', precision: 3 }),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 }),
  },
  (table) => [
    index('oauth_refresh_tokens_client_id_idx').on(table.clientId),
    index('oauth_refresh_tokens_user_id_idx').on(table.userId),
    index('oauth_refresh_tokens_session_id_idx').on(table.sessionId),
    index('oauth_refresh_tokens_authorization_code_id_idx').on(
      table.authorizationCodeId,
    ),
  ],
)

export const oauthAccessTokens = pgTable(
  'oauth_access_tokens',
  {
    id: varchar('id', { length: AUTH_ID }).primaryKey(),
    token: varchar('token', { length: 255 }).unique(),
    clientId: varchar('client_id', { length: OAUTH_CLIENT_ID })
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: 'cascade' }),
    sessionId: varchar('session_id', { length: AUTH_ID }).references(
      () => session.id,
      { onDelete: 'set null' },
    ),
    userId: varchar('user_id', { length: AUTH_ID }).references(() => user.id, {
      onDelete: 'cascade',
    }),
    referenceId: varchar('reference_id', { length: 64 }),
    authorizationCodeId: varchar('authorization_code_id', { length: 255 }),
    refreshId: varchar('refresh_id', { length: AUTH_ID }).references(
      () => oauthRefreshTokens.id,
      { onDelete: 'set null' },
    ),
    resources: jsonText('resources'),
    requestedUserInfoClaims: jsonText('requested_user_info_claims'),
    scopes: jsonText('scopes').notNull(),
    confirmation: jsonText('confirmation'),
    revoked: timestamp('revoked', { mode: 'date', precision: 3 }),
    expiresAt: timestamp('expires_at', { mode: 'date', precision: 3 }),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 }),
  },
  (table) => [
    index('oauth_access_tokens_client_id_idx').on(table.clientId),
    index('oauth_access_tokens_user_id_idx').on(table.userId),
    index('oauth_access_tokens_session_id_idx').on(table.sessionId),
    index('oauth_access_tokens_authorization_code_id_idx').on(
      table.authorizationCodeId,
    ),
    index('oauth_access_tokens_refresh_id_idx').on(table.refreshId),
  ],
)

export const oauthConsents = pgTable(
  'oauth_consents',
  {
    id: varchar('id', { length: AUTH_ID }).primaryKey(),
    clientId: varchar('client_id', { length: OAUTH_CLIENT_ID })
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: 'cascade' }),
    userId: varchar('user_id', { length: AUTH_ID }).references(() => user.id, {
      onDelete: 'cascade',
    }),
    referenceId: varchar('reference_id', { length: 64 }),
    resources: jsonText('resources'),
    requestedUserInfoClaims: jsonText('requested_user_info_claims'),
    scopes: jsonText('scopes').notNull(),
    createdAt: timestamp('created_at', { mode: 'date', precision: 3 }),
    updatedAt: timestamp('updated_at', { mode: 'date', precision: 3 }),
  },
  (table) => [
    index('oauth_consents_client_id_idx').on(table.clientId),
    index('oauth_consents_user_id_idx').on(table.userId),
  ],
)

export const oauthClientAssertions = pgTable('oauth_client_assertions', {
  id: varchar('id', { length: 128 }).primaryKey(),
  expiresAt: timestamp('expires_at', { mode: 'date', precision: 3 }).notNull(),
})

export type Jwk = typeof jwks.$inferSelect
export type OAuthClient = typeof oauthClients.$inferSelect
export type OAuthConsent = typeof oauthConsents.$inferSelect

export type GithubDocument = typeof githubDocuments.$inferSelect
export type GithubDocumentKind = GithubDocument['kind']
export type SidebarPreference = typeof sidebarPreferences.$inferSelect
export type DocumentFavorite = typeof documentFavorites.$inferSelect
