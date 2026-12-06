# Deploying Leaf

Leaf reads everything about where it runs from the environment, so deploying is
mostly a matter of setting variables. The full list is in the root README.

## Trying it

From the repository root:

```bash
docker compose up
```

That brings up PostgreSQL, an S3-compatible store and the app on
`http://localhost:3000`. Migrations run on boot. Create an account at `/signup`.

The credentials in `docker-compose.yml` are placeholders and the compose file is
meant for trying Leaf out, not for running it for other people. At minimum,
change `BETTER_AUTH_SECRET` and every password before pointing a domain at it.

## Running it for real

The pieces you need:

- **PostgreSQL 17** (or RDS / Aurora PostgreSQL), reachable at `DATABASE_URL`
- **An S3-compatible bucket** for uploads
- **Two processes from the same image**: the Next.js app, and the collaboration
  server (`node scripts/dev-realtime.mjs`) that speaks the y-websocket protocol.
  Point the app at it with `LEAF_REALTIME_URL` and share `LEAF_REALTIME_SECRET`
  between them. The app also calls that process over plain HTTP to write into
  rooms that are open (MCP writes, for one): set `LEAF_REALTIME_SERVER_URL` to
  its internal address when the public `LEAF_REALTIME_URL` does not route HTTP
  to the same process.

Anything else — SSO, AI, Unsplash, Notion import, semantic search — is optional
and switches itself off when its keys are absent.

**Restarting the collaboration server** drops every open connection, so restart
it only when its code changes. Each image built by `.github/workflows/deploy.yml`
carries a `realtime-<fingerprint>` tag computed from `scripts/dev-realtime.mjs`,
`package.json`, `pnpm-lock.yaml` and the `Dockerfile`: two images with the same
fingerprint run the same collaboration code. On `SIGTERM` the server refuses new
connections, saves every room, closes the open connections with `1012` (service
restart), then saves each room once more and answers `503` to any later write
from the app, which the app treats as the server being down. It gives up after
25 s (`LEAF_REALTIME_SHUTDOWN_MS`). Tabs reconnect on their own and keep their
text on the device meanwhile. Give the process a longer grace period than that,
and run a single replica that stops before the new one starts: rooms live in
memory, and the last save wins.

## Árvore's own deployment

Árvore runs Leaf on EKS. Those manifests are not in this repository: they name
an AWS account, roles and a cluster, and none of that is useful to anyone else.
The GitHub Actions workflow in `.github/workflows/deploy.yml` is here, with
every identifier read from repository secrets and variables.
