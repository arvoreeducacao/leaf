CREATE TYPE "public"."access_role" AS ENUM('viewer', 'commenter', 'editor');--> statement-breakpoint
CREATE TYPE "public"."comment_origin" AS ENUM('leaf', 'slack');--> statement-breakpoint
CREATE TYPE "public"."database_property_type" AS ENUM('text', 'number', 'select', 'multiSelect', 'date', 'checkbox', 'url', 'person', 'status', 'uniqueId', 'files');--> statement-breakpoint
CREATE TYPE "public"."database_view_type" AS ENUM('table', 'board', 'form', 'gallery', 'list', 'calendar', 'timeline');--> statement-breakpoint
CREATE TYPE "public"."document_kind" AS ENUM('page', 'database', 'row', 'template');--> statement-breakpoint
CREATE TYPE "public"."github_document_kind" AS ENUM('database', 'row', 'repo');--> statement-breakpoint
CREATE TYPE "public"."invite_role" AS ENUM('admin', 'member');--> statement-breakpoint
CREATE TYPE "public"."notification_kind" AS ENUM('mention');--> statement-breakpoint
CREATE TYPE "public"."notion_document_kind" AS ENUM('page', 'database', 'row');--> statement-breakpoint
CREATE TYPE "public"."organization_role" AS ENUM('owner', 'admin', 'member');--> statement-breakpoint
CREATE TYPE "public"."teamspace_access" AS ENUM('open', 'closed');--> statement-breakpoint
CREATE TYPE "public"."teamspace_role" AS ENUM('owner', 'member');--> statement-breakpoint
CREATE TABLE "account" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"issuer" varchar(255),
	"account_id" varchar(255) NOT NULL,
	"provider_id" varchar(255) NOT NULL,
	"user_id" varchar(36) NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp (3),
	"refresh_token_expires_at" timestamp (3),
	"scope" varchar(512),
	"password" varchar(512),
	"created_at" timestamp (3) NOT NULL,
	"updated_at" timestamp (3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "comments" (
	"id" varchar(21) PRIMARY KEY NOT NULL,
	"document_id" varchar(21) NOT NULL,
	"parent_id" varchar(21),
	"block_id" varchar(64),
	"author_id" varchar(36),
	"body" varchar(2000) NOT NULL,
	"origin" "comment_origin" DEFAULT 'leaf' NOT NULL,
	"external_id" varchar(64),
	"external_author_id" varchar(32),
	"external_author_name" varchar(255),
	"external_author_image" varchar(1024),
	"resolved_at" timestamp (3),
	"created_at" timestamp (3) NOT NULL,
	"updated_at" timestamp (3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "database_properties" (
	"id" varchar(21) PRIMARY KEY NOT NULL,
	"database_id" varchar(21) NOT NULL,
	"name" varchar(120) NOT NULL,
	"type" "database_property_type" DEFAULT 'text' NOT NULL,
	"options" text,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "database_view_drafts" (
	"id" varchar(21) PRIMARY KEY NOT NULL,
	"view_id" varchar(21) NOT NULL,
	"user_id" varchar(36) NOT NULL,
	"config" text,
	"updated_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "database_views" (
	"id" varchar(21) PRIMARY KEY NOT NULL,
	"database_id" varchar(21) NOT NULL,
	"name" varchar(120) NOT NULL,
	"type" "database_view_type" DEFAULT 'table' NOT NULL,
	"config" text,
	"public_token" varchar(64),
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL,
	CONSTRAINT "database_views_public_token_unique" UNIQUE("public_token")
);
--> statement-breakpoint
CREATE TABLE "document_favorites" (
	"id" varchar(21) PRIMARY KEY NOT NULL,
	"user_id" varchar(36) NOT NULL,
	"document_id" varchar(21) NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_link_scans" (
	"document_id" varchar(21) PRIMARY KEY NOT NULL,
	"scanned_at" timestamp (3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_links" (
	"source_id" varchar(21) NOT NULL,
	"target_id" varchar(21) NOT NULL,
	"context" varchar(255) DEFAULT '' NOT NULL,
	CONSTRAINT "document_links_source_id_target_id_pk" PRIMARY KEY("source_id","target_id")
);
--> statement-breakpoint
CREATE TABLE "document_realtime_state" (
	"document_id" varchar(21) PRIMARY KEY NOT NULL,
	"identity" varchar(24) NOT NULL,
	"state" "bytea" NOT NULL,
	"updated_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_shares" (
	"id" varchar(21) PRIMARY KEY NOT NULL,
	"document_id" varchar(21) NOT NULL,
	"grantee_email" varchar(255) NOT NULL,
	"role" "access_role" DEFAULT 'viewer' NOT NULL,
	"created_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_versions" (
	"id" varchar(21) PRIMARY KEY NOT NULL,
	"document_id" varchar(21) NOT NULL,
	"title" varchar(500) NOT NULL,
	"content" text,
	"author_id" varchar(36),
	"created_at" timestamp (3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_visits" (
	"user_id" varchar(36) NOT NULL,
	"document_id" varchar(21) NOT NULL,
	"visited_at" timestamp (3) NOT NULL,
	CONSTRAINT "document_visits_user_id_document_id_pk" PRIMARY KEY("user_id","document_id")
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" varchar(21) PRIMARY KEY NOT NULL,
	"owner_id" varchar(36) NOT NULL,
	"parent_id" varchar(21),
	"org_id" varchar(21),
	"teamspace_id" varchar(21),
	"org_access" "access_role",
	"kind" "document_kind" DEFAULT 'page' NOT NULL,
	"title" varchar(500) DEFAULT 'Sem título' NOT NULL,
	"icon" varchar(1024),
	"cover" varchar(2048),
	"cover_position" integer DEFAULT 50 NOT NULL,
	"cover_credit" varchar(1024),
	"content" text,
	"properties" text,
	"default_template_id" varchar(21),
	"public_token" varchar(64),
	"created_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL,
	"updated_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL,
	"deleted_at" timestamp (3),
	CONSTRAINT "documents_public_token_unique" UNIQUE("public_token")
);
--> statement-breakpoint
CREATE TABLE "form_webhooks" (
	"view_id" varchar(21) PRIMARY KEY NOT NULL,
	"url" varchar(500),
	"channel_id" varchar(32),
	"channel_name" varchar(120),
	"pull_thread" boolean DEFAULT true NOT NULL,
	"push_comments" boolean DEFAULT true NOT NULL,
	"created_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL,
	"updated_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "github_documents" (
	"user_id" varchar(36) NOT NULL,
	"github_id" varchar(191) NOT NULL,
	"document_id" varchar(21) NOT NULL,
	"kind" "github_document_kind" DEFAULT 'row' NOT NULL,
	"updated_at" timestamp (3),
	"synced_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL,
	CONSTRAINT "github_documents_user_id_github_id_pk" PRIMARY KEY("user_id","github_id")
);
--> statement-breakpoint
CREATE TABLE "jwks" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"public_key" text NOT NULL,
	"private_key" text NOT NULL,
	"alg" varchar(16),
	"crv" varchar(16),
	"created_at" timestamp (3) NOT NULL,
	"expires_at" timestamp (3)
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" varchar(21) PRIMARY KEY NOT NULL,
	"recipient_id" varchar(36) NOT NULL,
	"actor_id" varchar(36),
	"document_id" varchar(21) NOT NULL,
	"kind" "notification_kind" DEFAULT 'mention' NOT NULL,
	"source_key" varchar(64) NOT NULL,
	"read_at" timestamp (3),
	"created_at" timestamp (3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notion_connections" (
	"user_id" varchar(36) PRIMARY KEY NOT NULL,
	"access_token" text NOT NULL,
	"workspace_id" varchar(64),
	"workspace_name" varchar(255),
	"bot_id" varchar(64),
	"created_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL,
	"updated_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notion_documents" (
	"user_id" varchar(36) NOT NULL,
	"notion_id" varchar(64) NOT NULL,
	"document_id" varchar(21) NOT NULL,
	"parent_notion_id" varchar(64),
	"kind" "notion_document_kind" DEFAULT 'page' NOT NULL,
	"last_edited_at" timestamp (3),
	"created_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL,
	"updated_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL,
	CONSTRAINT "notion_documents_user_id_notion_id_pk" PRIMARY KEY("user_id","notion_id")
);
--> statement-breakpoint
CREATE TABLE "oauth_access_tokens" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"token" varchar(255),
	"client_id" varchar(64) NOT NULL,
	"session_id" varchar(36),
	"user_id" varchar(36),
	"reference_id" varchar(64),
	"authorization_code_id" varchar(255),
	"refresh_id" varchar(36),
	"resources" text,
	"requested_user_info_claims" text,
	"scopes" text NOT NULL,
	"confirmation" text,
	"revoked" timestamp (3),
	"expires_at" timestamp (3),
	"created_at" timestamp (3),
	CONSTRAINT "oauth_access_tokens_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "oauth_client_assertions" (
	"id" varchar(128) PRIMARY KEY NOT NULL,
	"expires_at" timestamp (3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "oauth_client_resources" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"client_id" varchar(64) NOT NULL,
	"resource_id" varchar(512) NOT NULL,
	"metadata" text,
	"created_at" timestamp (3)
);
--> statement-breakpoint
CREATE TABLE "oauth_clients" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"client_id" varchar(64) NOT NULL,
	"client_secret" varchar(255),
	"client_discovery_id" varchar(64),
	"disabled" boolean DEFAULT false NOT NULL,
	"skip_consent" boolean,
	"enable_end_session" boolean,
	"subject_type" varchar(16),
	"scopes" text,
	"client_credentials_scopes" text,
	"user_id" varchar(36),
	"reference_id" varchar(64),
	"name" varchar(255),
	"uri" varchar(2048),
	"icon" varchar(2048),
	"contacts" text,
	"tos" varchar(2048),
	"policy" varchar(2048),
	"software_id" varchar(255),
	"software_version" varchar(64),
	"software_statement" text,
	"redirect_uris" text NOT NULL,
	"post_logout_redirect_uris" text,
	"backchannel_logout_uri" varchar(2048),
	"backchannel_logout_session_required" boolean,
	"token_endpoint_auth_method" varchar(32),
	"application_type" varchar(16),
	"jwks" text,
	"jwks_uri" varchar(2048),
	"grant_types" text,
	"response_types" text,
	"require_pkce" boolean,
	"dpop_bound_access_tokens" boolean DEFAULT false NOT NULL,
	"metadata" text,
	"created_at" timestamp (3),
	"updated_at" timestamp (3),
	CONSTRAINT "oauth_clients_client_id_unique" UNIQUE("client_id")
);
--> statement-breakpoint
CREATE TABLE "oauth_consents" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"client_id" varchar(64) NOT NULL,
	"user_id" varchar(36),
	"reference_id" varchar(64),
	"resources" text,
	"requested_user_info_claims" text,
	"scopes" text NOT NULL,
	"created_at" timestamp (3),
	"updated_at" timestamp (3)
);
--> statement-breakpoint
CREATE TABLE "oauth_refresh_tokens" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"token" varchar(255) NOT NULL,
	"client_id" varchar(64) NOT NULL,
	"session_id" varchar(36),
	"user_id" varchar(36) NOT NULL,
	"reference_id" varchar(64),
	"authorization_code_id" varchar(255),
	"resources" text,
	"requested_user_info_claims" text,
	"scopes" text NOT NULL,
	"confirmation" text,
	"rotation_replay_response" text,
	"rotation_replay_expires_at" timestamp (3),
	"rotated_at" timestamp (3),
	"auth_time" timestamp (3),
	"revoked" timestamp (3),
	"expires_at" timestamp (3),
	"created_at" timestamp (3),
	CONSTRAINT "oauth_refresh_tokens_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "oauth_resources" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"identifier" varchar(512) NOT NULL,
	"name" varchar(255) NOT NULL,
	"access_token_ttl" integer,
	"refresh_token_ttl" integer,
	"signing_algorithm" varchar(16),
	"signing_key_id" varchar(36),
	"allowed_scopes" text,
	"custom_claims" text,
	"dpop_bound_access_tokens_required" boolean DEFAULT false NOT NULL,
	"disabled" boolean DEFAULT false NOT NULL,
	"policy_version" integer DEFAULT 1 NOT NULL,
	"metadata" text,
	"created_at" timestamp (3),
	"updated_at" timestamp (3),
	CONSTRAINT "oauth_resources_identifier_unique" UNIQUE("identifier")
);
--> statement-breakpoint
CREATE TABLE "organization_invites" (
	"id" varchar(21) PRIMARY KEY NOT NULL,
	"org_id" varchar(21) NOT NULL,
	"email" varchar(255) NOT NULL,
	"role" "invite_role" DEFAULT 'member' NOT NULL,
	"created_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organization_members" (
	"id" varchar(21) PRIMARY KEY NOT NULL,
	"org_id" varchar(21) NOT NULL,
	"user_id" varchar(36) NOT NULL,
	"role" "organization_role" DEFAULT 'member' NOT NULL,
	"created_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" varchar(21) PRIMARY KEY NOT NULL,
	"name" varchar(255) NOT NULL,
	"icon" varchar(1024),
	"invite_token" varchar(64),
	"created_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL,
	CONSTRAINT "organizations_invite_token_unique" UNIQUE("invite_token")
);
--> statement-breakpoint
CREATE TABLE "passkey" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"name" varchar(255),
	"public_key" text NOT NULL,
	"user_id" varchar(36) NOT NULL,
	"credential_id" varchar(255) NOT NULL,
	"counter" integer NOT NULL,
	"device_type" varchar(64) NOT NULL,
	"backed_up" boolean NOT NULL,
	"transports" varchar(255),
	"created_at" timestamp (3) NOT NULL,
	"aaguid" varchar(64)
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"expires_at" timestamp (3) NOT NULL,
	"token" varchar(255) NOT NULL,
	"created_at" timestamp (3) NOT NULL,
	"updated_at" timestamp (3) NOT NULL,
	"ip_address" varchar(64),
	"user_agent" varchar(512),
	"user_id" varchar(36) NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "sidebar_preferences" (
	"user_id" varchar(36) PRIMARY KEY NOT NULL,
	"sections" text NOT NULL,
	"updated_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "slack_threads" (
	"document_id" varchar(21) PRIMARY KEY NOT NULL,
	"view_id" varchar(21),
	"channel_id" varchar(32) NOT NULL,
	"message_ts" varchar(32) NOT NULL,
	"created_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teamspace_members" (
	"id" varchar(21) PRIMARY KEY NOT NULL,
	"teamspace_id" varchar(21) NOT NULL,
	"user_id" varchar(36) NOT NULL,
	"role" "teamspace_role" DEFAULT 'member' NOT NULL,
	"created_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teamspaces" (
	"id" varchar(21) PRIMARY KEY NOT NULL,
	"org_id" varchar(21) NOT NULL,
	"name" varchar(255) NOT NULL,
	"access" "teamspace_access" DEFAULT 'open' NOT NULL,
	"created_at" timestamp (3) DEFAULT (now() at time zone 'utc') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"name" varchar(255) NOT NULL,
	"email" varchar(255) NOT NULL,
	"email_verified" boolean NOT NULL,
	"image" text,
	"created_at" timestamp (3) NOT NULL,
	"updated_at" timestamp (3) NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"identifier" varchar(255) NOT NULL,
	"value" varchar(2048) NOT NULL,
	"expires_at" timestamp (3) NOT NULL,
	"created_at" timestamp (3) NOT NULL,
	"updated_at" timestamp (3) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_parent_id_comments_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "database_properties" ADD CONSTRAINT "database_properties_database_id_documents_id_fk" FOREIGN KEY ("database_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "database_view_drafts" ADD CONSTRAINT "database_view_drafts_view_id_database_views_id_fk" FOREIGN KEY ("view_id") REFERENCES "public"."database_views"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "database_view_drafts" ADD CONSTRAINT "database_view_drafts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "database_views" ADD CONSTRAINT "database_views_database_id_documents_id_fk" FOREIGN KEY ("database_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_favorites" ADD CONSTRAINT "document_favorites_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_favorites" ADD CONSTRAINT "document_favorites_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_link_scans" ADD CONSTRAINT "document_link_scans_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_links" ADD CONSTRAINT "document_links_source_id_documents_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_links" ADD CONSTRAINT "document_links_target_id_documents_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_realtime_state" ADD CONSTRAINT "document_realtime_state_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_shares" ADD CONSTRAINT "document_shares_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_visits" ADD CONSTRAINT "document_visits_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_visits" ADD CONSTRAINT "document_visits_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_parent_id_documents_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_teamspace_id_teamspaces_id_fk" FOREIGN KEY ("teamspace_id") REFERENCES "public"."teamspaces"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_default_template_id_documents_id_fk" FOREIGN KEY ("default_template_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_webhooks" ADD CONSTRAINT "form_webhooks_view_id_database_views_id_fk" FOREIGN KEY ("view_id") REFERENCES "public"."database_views"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_documents" ADD CONSTRAINT "github_documents_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_documents" ADD CONSTRAINT "github_documents_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_id_user_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notion_connections" ADD CONSTRAINT "notion_connections_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notion_documents" ADD CONSTRAINT "notion_documents_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notion_documents" ADD CONSTRAINT "notion_documents_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_access_tokens" ADD CONSTRAINT "oauth_access_tokens_client_id_oauth_clients_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_clients"("client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_access_tokens" ADD CONSTRAINT "oauth_access_tokens_session_id_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."session"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_access_tokens" ADD CONSTRAINT "oauth_access_tokens_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_access_tokens" ADD CONSTRAINT "oauth_access_tokens_refresh_id_oauth_refresh_tokens_id_fk" FOREIGN KEY ("refresh_id") REFERENCES "public"."oauth_refresh_tokens"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_client_resources" ADD CONSTRAINT "oauth_client_resources_client_id_oauth_clients_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_clients"("client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_client_resources" ADD CONSTRAINT "oauth_client_resources_resource_id_oauth_resources_identifier_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."oauth_resources"("identifier") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_clients" ADD CONSTRAINT "oauth_clients_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_consents" ADD CONSTRAINT "oauth_consents_client_id_oauth_clients_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_clients"("client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_consents" ADD CONSTRAINT "oauth_consents_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_refresh_tokens" ADD CONSTRAINT "oauth_refresh_tokens_client_id_oauth_clients_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_clients"("client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_refresh_tokens" ADD CONSTRAINT "oauth_refresh_tokens_session_id_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."session"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_refresh_tokens" ADD CONSTRAINT "oauth_refresh_tokens_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_invites" ADD CONSTRAINT "organization_invites_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "passkey" ADD CONSTRAINT "passkey_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sidebar_preferences" ADD CONSTRAINT "sidebar_preferences_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slack_threads" ADD CONSTRAINT "slack_threads_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slack_threads" ADD CONSTRAINT "slack_threads_view_id_database_views_id_fk" FOREIGN KEY ("view_id") REFERENCES "public"."database_views"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teamspace_members" ADD CONSTRAINT "teamspace_members_teamspace_id_teamspaces_id_fk" FOREIGN KEY ("teamspace_id") REFERENCES "public"."teamspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teamspace_members" ADD CONSTRAINT "teamspace_members_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teamspaces" ADD CONSTRAINT "teamspaces_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "comments_document_id_created_at_idx" ON "comments" USING btree ("document_id","created_at");--> statement-breakpoint
CREATE INDEX "comments_parent_id_idx" ON "comments" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "comments_author_id_idx" ON "comments" USING btree ("author_id");--> statement-breakpoint
CREATE UNIQUE INDEX "comments_document_id_external_id_idx" ON "comments" USING btree ("document_id","external_id");--> statement-breakpoint
CREATE INDEX "database_properties_database_id_position_idx" ON "database_properties" USING btree ("database_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "database_view_drafts_view_user_idx" ON "database_view_drafts" USING btree ("view_id","user_id");--> statement-breakpoint
CREATE INDEX "database_view_drafts_user_id_idx" ON "database_view_drafts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "database_views_database_id_position_idx" ON "database_views" USING btree ("database_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "document_favorites_user_document_idx" ON "document_favorites" USING btree ("user_id","document_id");--> statement-breakpoint
CREATE INDEX "document_favorites_user_id_idx" ON "document_favorites" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "document_links_target_id_idx" ON "document_links" USING btree ("target_id");--> statement-breakpoint
CREATE UNIQUE INDEX "document_shares_doc_email_unq" ON "document_shares" USING btree ("document_id","grantee_email");--> statement-breakpoint
CREATE INDEX "document_shares_grantee_email_idx" ON "document_shares" USING btree ("grantee_email");--> statement-breakpoint
CREATE INDEX "document_versions_document_id_created_at_idx" ON "document_versions" USING btree ("document_id","created_at");--> statement-breakpoint
CREATE INDEX "document_versions_author_id_idx" ON "document_versions" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "document_visits_user_visited_idx" ON "document_visits" USING btree ("user_id","visited_at");--> statement-breakpoint
CREATE INDEX "document_visits_document_id_idx" ON "document_visits" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "documents_owner_id_idx" ON "documents" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "documents_parent_id_idx" ON "documents" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "documents_org_id_idx" ON "documents" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "documents_teamspace_id_idx" ON "documents" USING btree ("teamspace_id");--> statement-breakpoint
CREATE INDEX "documents_kind_parent_id_idx" ON "documents" USING btree ("kind","parent_id");--> statement-breakpoint
CREATE INDEX "github_documents_document_id_idx" ON "github_documents" USING btree ("document_id");--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_recipient_document_source_idx" ON "notifications" USING btree ("recipient_id","document_id","source_key");--> statement-breakpoint
CREATE INDEX "notifications_recipient_created_at_idx" ON "notifications" USING btree ("recipient_id","created_at");--> statement-breakpoint
CREATE INDEX "notifications_document_id_idx" ON "notifications" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "notifications_actor_id_idx" ON "notifications" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "notion_documents_document_id_idx" ON "notion_documents" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "notion_documents_user_parent_idx" ON "notion_documents" USING btree ("user_id","parent_notion_id");--> statement-breakpoint
CREATE INDEX "oauth_access_tokens_client_id_idx" ON "oauth_access_tokens" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "oauth_access_tokens_user_id_idx" ON "oauth_access_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "oauth_access_tokens_session_id_idx" ON "oauth_access_tokens" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "oauth_access_tokens_authorization_code_id_idx" ON "oauth_access_tokens" USING btree ("authorization_code_id");--> statement-breakpoint
CREATE INDEX "oauth_access_tokens_refresh_id_idx" ON "oauth_access_tokens" USING btree ("refresh_id");--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_client_resources_client_resource_unq" ON "oauth_client_resources" USING btree ("client_id","resource_id");--> statement-breakpoint
CREATE INDEX "oauth_clients_user_id_idx" ON "oauth_clients" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "oauth_consents_client_id_idx" ON "oauth_consents" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "oauth_consents_user_id_idx" ON "oauth_consents" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "oauth_refresh_tokens_client_id_idx" ON "oauth_refresh_tokens" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "oauth_refresh_tokens_user_id_idx" ON "oauth_refresh_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "oauth_refresh_tokens_session_id_idx" ON "oauth_refresh_tokens" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "oauth_refresh_tokens_authorization_code_id_idx" ON "oauth_refresh_tokens" USING btree ("authorization_code_id");--> statement-breakpoint
CREATE UNIQUE INDEX "organization_invites_org_email_unq" ON "organization_invites" USING btree ("org_id","email");--> statement-breakpoint
CREATE INDEX "organization_invites_email_idx" ON "organization_invites" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "organization_members_org_user_unq" ON "organization_members" USING btree ("org_id","user_id");--> statement-breakpoint
CREATE INDEX "organization_members_user_id_idx" ON "organization_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "passkey_user_idx" ON "passkey" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "passkey_credential_idx" ON "passkey" USING btree ("credential_id");--> statement-breakpoint
CREATE UNIQUE INDEX "slack_threads_channel_message_ts_idx" ON "slack_threads" USING btree ("channel_id","message_ts");--> statement-breakpoint
CREATE UNIQUE INDEX "teamspace_members_teamspace_user_unq" ON "teamspace_members" USING btree ("teamspace_id","user_id");--> statement-breakpoint
CREATE INDEX "teamspace_members_user_id_idx" ON "teamspace_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "teamspaces_org_id_idx" ON "teamspaces" USING btree ("org_id");--> statement-breakpoint
CREATE TABLE "documents_fts" (
	"document_id" varchar(21) PRIMARY KEY NOT NULL,
	"title" varchar(500) NOT NULL,
	"body" text NOT NULL,
	"title_vector" tsvector NOT NULL,
	"body_vector" tsvector NOT NULL,
	"search_vector" tsvector GENERATED ALWAYS AS ("title_vector" || "body_vector") STORED,
	"indexed_at" timestamp (3) NOT NULL
);
--> statement-breakpoint
CREATE INDEX "documents_fts_search_idx" ON "documents_fts" USING gin ("search_vector");--> statement-breakpoint
CREATE TABLE "document_chunks" (
	"document_id" varchar(21) NOT NULL,
	"chunk_index" integer NOT NULL,
	"body" text NOT NULL,
	"embedding" bytea NOT NULL,
	"model" varchar(120) NOT NULL,
	"indexed_at" timestamp (3) NOT NULL,
	CONSTRAINT "document_chunks_document_id_chunk_index_pk" PRIMARY KEY("document_id","chunk_index")
);
--> statement-breakpoint
ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_chunks_indexed_at_idx" ON "document_chunks" USING btree ("indexed_at");
