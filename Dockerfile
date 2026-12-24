# syntax=docker/dockerfile:1

# Pinned to trixie so the glibc here matches the torrential build stage
# (a bookworm build would not run on trixie and vice versa). The libarchive
# runtime package is named `libarchive13t64` on trixie (bookworm: libarchive13).
FROM node:24-trixie-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
WORKDIR /app

## install exactly the pnpm version from package.json's packageManager field (Node 25+ no longer ships corepack)
COPY package.json ./
RUN PNPM_VERSION="$(node -p "require('./package.json').packageManager.split('@')[1].split('+')[0]")" \
    && npm install -g "pnpm@$PNPM_VERSION"

COPY . .

### INSTALL DEPS ONCE
FROM base AS deps
RUN pnpm install --frozen-lockfile --ignore-scripts

### BUILD TORRENTIAL
# Trixie-pinned to match the runtime image's glibc (a bookworm build would not run on trixie).
FROM rustlang/rust:nightly-trixie-slim AS torrential-build
## libarchive-dev + pkg-config let libarchive3-sys link libarchive dynamically (glibc).
## protobuf-compiler is kept for parity (torrential's build.rs uses a vendored protoc).
RUN apt-get update && apt-get install -y --no-install-recommends \
    pkg-config \
    libarchive-dev \
    protobuf-compiler \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY . .
RUN cargo build --release --manifest-path ./torrential/Cargo.toml

### BUILD APP
FROM base AS build-system

ENV NODE_ENV=production
ENV NUXT_TELEMETRY_DISABLED=1

## add git so headwater can determine its git ref at build
RUN apt-get update && apt-get install -y --no-install-recommends git \
    && rm -rf /var/lib/apt/lists/*

## copy deps and rest of project files
COPY . .
COPY --from=deps /app/node_modules ./node_modules


ARG BUILD_HEADWATER_VERSION
ARG BUILD_GIT_REF

## build
RUN pnpm run --filter=headwater postinstall && pnpm run --filter=headwater build


# create run environment for Headwater
FROM base AS run-system

ENV NODE_ENV=production
ENV NUXT_TELEMETRY_DISABLED=1

# The base stage's `COPY . .` puts the whole repo into the runtime WORKDIR (/app),
# but at runtime only the artifacts copied explicitly below are needed. Remove the
# inherited `torrential` source dir: the service resolves the binary by scanning
# the cwd for `torrential`, and a directory there is spawned as ./torrential and
# fails with EACCES. With it gone, resolution falls through to the `torrential`
# binary installed on PATH (/usr/bin/torrential) below.
RUN rm -rf /app/torrential

# RUN --mount=type=cache,target=/root/.yarn YARN_CACHE_FOLDER=/root/.yarn yarn add --network-timeout 1000000 --no-lockfile --ignore-scripts prisma@6.11.1
## runtime deps:
##  - libarchive13t64: torrential now links libarchive dynamically (glibc build)
##  - p7zip-full: provides the 7z CLI
##  - nginx: front-end proxy
##  - openssl + ca-certificates: required by Prisma's query engine on Debian
## pnpm itself is provided by npm (enabled in the base stage)
RUN apt-get update && apt-get install -y --no-install-recommends \
    libarchive13t64 \
    p7zip-full \
    nginx \
    openssl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN pnpm install prisma@7.10.1 --global
# init prisma to download all required files
RUN pnpm prisma init

COPY --from=build-system /app/server/prisma.config.ts ./
COPY --from=build-system /app/server/.output ./app
COPY --from=build-system /app/server/prisma ./prisma
COPY --from=build-system /app/server/build ./startup
COPY --from=build-system /app/server/build/nginx.conf /nginx.conf
COPY --from=torrential-build /build/torrential/target/release/torrential /usr/bin/

# Run as a non-root user. The base image already ships the `node` user at
# UID/GID 1000, so rename it to `headwater` rather than creating a new user
# (groupadd/useradd with uid 1000 fails with "GID '1000' already exists").
# nginx listens on 3000 (unprivileged) with all paths relative to its prefix
# under DATA, so no root privileges are needed at runtime.
RUN groupmod --new-name headwater node \
    && usermod --login headwater --home /home/headwater --move-home node \
    && mkdir -p /library /data \
    && chown -R headwater:headwater /app /library /data /pnpm /nginx.conf

ENV LIBRARY="/library"
ENV DATA="/data"
ENV NGINX_CONFIG="/nginx.conf"
# Nuxt's port
ENV PORT=4000

USER headwater

CMD ["sh", "/app/startup/launch.sh"]
