# Contributing to Headwater

Thank you for your interest in contributing to Headwater! This document provides an overview of the repository structure and how to get started.

For the full contributing guide, see [developer.droposs.org/contributing](https://developer.droposs.org/contributing).

## Repository Structure

Headwater is a polyglot monorepo. Here's what each directory contains:

| Directory | Description | Stack |
|-----------|-------------|-------|
| `server/` | Main web application and API | Nuxt 3, TypeScript, Prisma, PostgreSQL |
| `desktop/` | Desktop client application | Tauri v2, Nuxt 4, Rust |
| `cli/` | Command-line client (`downpour`) | Rust |
| `torrential/` | BitTorrent service | Rust, axum |
| `libraries/droplet/` | Core file manifest/chunking library | Rust |
| `libraries/droplet_types/` | Shared type definitions | Rust |
| `libraries/libarchive/` | libarchive bindings | Rust |
| `libraries/native_model/` | Native model serialization | Rust |
| `libraries/base/` | Shared Nuxt layer (UI components) | Nuxt, TypeScript, Vue |
| `sites/docs/` | Documentation website | Astro |
| `sites/promo/` | Marketing/promo website | Next.js |
| `backend/` | Legacy Go backend (deprecated stub) | Go |
| `packages/` | Flatpak packaging | — |

## Prerequisites

- **Node.js** >= 24.0.0 (LTS recommended)
- **pnpm** 10.33.0 (managed via `packageManager` field)
- **Rust** (nightly for `libraries/droplet`, stable for other Rust crates)
- **PostgreSQL** (for server development)
- **libarchive-dev** (for Rust components that depend on it)

## Getting Started

### Server

```bash
cd server
cp .env.example .env  # Edit with your configuration
pnpm install
pnpm run dev
```

### Running Tests

```bash
cd server
pnpm run test           # Run all tests
pnpm run test:watch     # Watch mode
pnpm run test:coverage  # With coverage report
```

### Linting

```bash
cd server
pnpm run lint           # Check lint + format
pnpm run lint:fix       # Auto-fix issues
```

### Desktop

```bash
cd desktop/main
pnpm install
pnpm run dev            # Nuxt dev server
pnpm run tauri dev      # Full Tauri app
```

### Rust Components (CLI, Torrential, Libraries)

```bash
cd cli          # or torrential/, libraries/droplet/
cargo build
cargo test
cargo clippy
```

## Making Changes

1. Create a branch from `develop`: `git checkout -b my-feature`
2. Make your changes
3. Run tests and linting for the affected component
4. Submit a PR against `develop`

## CI Workflows

All components have CI workflows that run on PRs:

| Workflow | Component | Checks |
|----------|-----------|--------|
| `server-ci.yml` | Server | Typecheck, Lint, Test |
| `desktop-ci.yml` | Desktop | Typecheck, Clippy, Format |
| `cli-ci.yml` | CLI | Build, Test, Clippy, Format |
| `droplet-ci.yml` | Droplet library | Build, Test, Clippy, Format |
| `torrential-ci.yml` | Torrential | Build, Test |
| `sites-ci.yml` | Docs & Promo | Build, Lint |

## Code Style

- **TypeScript/Vue**: ESLint + Prettier (configured in `server/eslint.config.mjs`)
- **Rust**: `cargo fmt` + `cargo clippy`
- Server-side code must use the `logger` from `~/server/internal/logging` instead of `console.*` (enforced by ESLint `no-console` rule)

## Reporting Issues

- **Bugs**: Open a GitHub issue
- **Security vulnerabilities**: Email security@droposs.org (do NOT open a public issue)
