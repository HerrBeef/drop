---
title: Quickstart
---
This guide quickly runs through how to get set up with Headwater in about five minutes, depending on your experience.

## Setting up the instance

The easiest way to get Headwater running is using our pre-built Docker container.

```yaml compose.yaml
services:
  postgres:
    image: postgres:19-alpine
    healthcheck:
      test: pg_isready -d drop -U drop
      interval: 30s
      timeout: 60s
      retries: 5
      start_period: 10s
    volumes:
      - ./db:/var/lib/postgresql
    environment:
      - POSTGRES_PASSWORD=drop
      - POSTGRES_USER=drop
      - POSTGRES_DB=drop
  drop:
    image: ghcr.io/drop-oss/drop:0.4.0-rc-5
    depends_on:
      postgres:
        condition: service_healthy
    ports:
      - 3000:3000
    volumes:
      - ./library:/library
      - ./data:/data
    environment:
      - DATABASE_URL=postgres://drop:drop@postgres:5432/drop
      - EXTERNAL_URL=http://localhost:3000 # default, customise if accessing from another computer or behind a reverse proxy
```

**The main things in this `compose.yaml` is the volumes attached to the `drop` service:**

1. `./library` is where you will put your games to be imported into Headwater. See '[Creating a library](/headwater/docs/admin/guides/creating-library/)' once you're set up.
2. `./data` is where Headwater will store anything that's using the default file-system backed storage system. Typically, these are objects.

:::note[PostgreSQL versions]
Headwater works with PostgreSQL 14 through 19. The example above uses PostgreSQL 19, which we verified end-to-end (migrations, authentication, queries). Note that Prisma ORM 7.x, which Headwater uses, officially lists support only up to PostgreSQL 18 — version 19 is verified by us but not yet in Prisma's support matrix.

PostgreSQL 18+ Docker images changed their data layout: the database now lives in a version-specific subdirectory (e.g. `/var/lib/postgresql/19/docker`), so the volume must be mounted at `/var/lib/postgresql`, not `/var/lib/postgresql/data`. The image refuses to start with the old mount path.

If you upgrade an existing instance across PostgreSQL major versions (e.g. 14 to 19), you cannot simply change the image tag — the data directory is incompatible between major versions. Use `pg_upgrade` or dump and restore.
:::

:::caution[Volume permissions]
The container runs as an unprivileged user (UID 1000), but Docker creates bind-mounted host directories as root. Make sure `./library` and `./data` are writable by UID 1000 before starting the container, otherwise Headwater fails to start with permission errors (e.g. on `/data/.session-secret`):

```bash
mkdir -p ./library ./data
sudo chown -R 1000:1000 ./library ./data
```
:::

:::tip
If you want to, you can generate a more secure PostgreSQL username & password.
:::
