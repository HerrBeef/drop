# Architecture Overview

Headwater is an open-source game distribution platform. This document describes how the various components fit together.

## High-Level Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Clients                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │  Web Browser │  │ Desktop App  │  │ CLI (downpour)│      │
│  │  (Nuxt 3)    │  │ (Tauri v2)   │  │    (Rust)    │      │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘      │
└─────────┼──────────────────┼──────────────────┼──────────────┘
          │                  │                  │
          └──────────────────┼──────────────────┘
                             │
                    ┌────────▼────────┐
                    │   Headwater Server   │
                    │   (Nuxt 3/Nitro)│
                    │                 │
                    │  ┌───────────┐  │
                    │  │  Prisma   │  │
                    │  │ PostgreSQL│  │
                    │  └───────────┘  │
                    │                 │
                    │  ┌───────────┐  │
                    │  │Torrential │  │
                    │  │  (Rust)   │◄─┼── BitTorrent P2P
                    │  └───────────┘  │
                    └─────────────────┘
```

## Components

### Server (`server/`)

The central hub. Built with Nuxt 3 (full-stack Vue framework) and Nitro (server engine).

- **API**: RESTful endpoints under `server/server/api/v1/`
- **Authentication**: Multi-provider auth (username/password, OIDC, WebAuthn/passkeys, TOTP)
- **Database**: PostgreSQL via Prisma ORM (`server/prisma/`)
- **Session management**: Database-backed sessions (`server/server/internal/session/`)
- **Task system**: Background job processing with WebSocket progress updates (`server/server/internal/tasks/`)
- **Metadata**: Game metadata from multiple providers (IGDB, PCGamingWiki, LaunchBox, GiantBomb)
- **Object storage**: Content-addressable file storage (`server/server/internal/objects/`)

Key directories:
```
server/
├── server/
│   ├── api/v1/          # REST API endpoints
│   ├── internal/        # Core business logic
│   │   ├── auth/        # Authentication providers
│   │   ├── session/     # Session management
│   │   ├── tasks/       # Background task system
│   │   ├── objects/     # File/object storage
│   │   ├── metadata/    # Game metadata providers
│   │   └── services/    # External service integrations
│   └── proto/           # Protobuf definitions
├── components/          # Vue components
├── pages/               # Vue pages (file-based routing)
├── composables/         # Vue composables
├── prisma/              # Database schema and migrations
└── i18n/                # Internationalization
```

### Desktop (`desktop/`)

Cross-platform desktop client built with Tauri v2 (Rust backend + web frontend).

- **Frontend**: Nuxt 4 SPA (`desktop/main/`)
- **Backend**: Rust with Tauri (`desktop/src-tauri/`)
- **Features**: Game library management, downloads, cloud saves, Proton integration

### CLI (`cli/`)

Command-line client called `downpour`, written in Rust. Used for headless game downloads and uploads.

### Torrential (`torrential/`)

BitTorrent service written in Rust (axum framework). Handles P2P distribution of game files. Communicates with the main server via protobuf-defined RPC.

### Libraries (`libraries/`)

Shared libraries used across components:

- **`droplet/`**: Core Rust library for file manifest generation, chunk-based deduplication, and archive handling
- **`droplet_types/`**: Shared type definitions between Rust components
- **`libarchive/`**: Rust bindings for libarchive (7z, zip, tar support)
- **`native_model/`**: Serialization framework for native data models
- **`base/`**: Shared Nuxt layer with common Vue components and composables

### Sites (`sites/`)

- **`docs/`**: Documentation website (Astro + Starlight)
- **`promo/`**: Marketing website (Next.js + Sanity CMS)

## Data Flow

### Game Download Flow

1. Client requests game from server API
2. Server returns manifest (list of chunks) and torrential service info
3. Client downloads chunks via BitTorrent (torrential) or direct HTTP
4. Client reconstructs files from chunks using droplet library
5. Server tracks download stats and user library

### Authentication Flow

1. Client initiates auth (password, OIDC, WebAuthn)
2. Server validates credentials and creates session
3. Session token stored in HTTP-only cookie
4. Subsequent requests authenticated via session cookie
5. ACL system controls access to resources

## Technology Decisions

- **Nuxt 3** for server: Full-stack framework enables SSR, API routes, and frontend in one codebase
- **Prisma** for database: Type-safe ORM with migration support
- **Rust** for performance-critical components: File processing, BitTorrent, desktop backend
- **Tauri v2** for desktop: Smaller bundle size and better security than Electron
- **Protobuf** for service communication: Type-safe RPC between server and torrential
- **pnpm workspaces**: Monorepo management with shared dependencies
