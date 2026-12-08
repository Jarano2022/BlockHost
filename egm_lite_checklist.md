# EGM-Lite Execution Checklist: Minecraft Server Hosting Platform

**Target**: Create a completely free, open-source Minecraft server hosting platform with web UI, terminal access, multiple loaders (Vanilla, Forge, Fabric, NeoForge, Bedrock), and free Cloudflare Tunnel support.

**Created**: 2026-12-07
**Author**: Jarano2022
**Status**: Ready for implementation

---

## Phase 1: Project Foundation & Monorepo Setup

### Directory Structure
- [ ] Create project directory structure (`src/api`, `src/web`, `src/worker`, `src/tunnel`, `docker/templates`, `prisma/migrations`)
- [ ] Create `package.json` with monorepo configuration using workspaces
- [ ] Configure `tsconfig.json` with strict settings and path aliases
- [ ] Create `.env.example` with all required environment variables (DATABASE_URL, JWT_SECRET, REDIS_URL, CLOUDFLARE_TUNNEL_TOKEN)

### Core Configuration
- [ ] Initialize Prisma schema in `prisma/schema.prisma` with User, Server, Mod, Role, Template, Status, JavaVersion enums
- [ ] Create `README.md` with project overview and setup instructions
- [ ] Create `.gitignore` excluding env files, node_modules, and Docker artifacts

---

## Phase 2: Backend Infrastructure - API Gateway & Database

### Database Layer
- [ ] Create Prisma schema with models: User (id, email, password, role, createdAt, servers[]), Server (id, name, template, javaVersion, status, port, tunnelUrl, cpuLimit, ramLimit, createdAt, ownerId, owner), Mod (id, name, version, type, filePath, dependencies, hash, createdAt)
- [ ] Generate Prisma client: `npx prisma generate`
- [ ] Create database migration: `npx prisma migrate dev --name init`

### Authentication Service
- [ ] Create `src/api/auth/controller.ts` - Register/login endpoints with JWT token generation
- [ ] Create `src/api/auth/jwt.ts` - JWT signing/verification utilities with secret from env
- [ ] Create `src/api/auth/password.ts` - bcrypt password hashing utilities
- [ ] Test authentication flow with unit tests

### API Gateway
- [ ] Create `src/api/index.ts` - Express.js server setup with JSON body parsing, CORS, logging
- [ ] Create `src/api/middleware/auth.ts` - JWT verification middleware
- [ ] Create `src/api/routes/auth.ts` - Authentication routes connecting to auth controller
- [ ] Add health check endpoint: `GET /api/health`

---

## Phase 3: Server Management System

### Types & Models
- [ ] Create `src/api/server/types.ts` - TypeScript interfaces for Server, Template (VANILLA, FORGE, FABRIC, NEOFORGE, BEDROCK), Status (PENDING, STARTING, RUNNING, STOPPED, ERROR), JavaVersion (JAVA_8, JAVA_11, JAVA_17, JAVA_21)

### Template System
- [ ] Create `src/api/server/template.ts` - Template validation and configuration mapping
- [ ] Create `docker/templates/vanilla/Dockerfile` - OpenJDK 17-based vanilla server image
- [ ] Create `docker/templates/forge/Dockerfile` - Forge-specific Docker image
- [ ] Create `docker/templates/fabric/Dockerfile` - Fabric-specific Docker image
- [ ] Create `docker/templates/neoforge/Dockerfile` - NeoForge-specific Docker image
- [ ] Create `docker/templates/bedrock/Dockerfile` - Bedrock server container

### Server Controller
- [ ] Create `src/api/server/controller.ts` - Server lifecycle methods (create, start, stop, restart, delete, getStatus)
- [ ] Create `src/api/server/docker.ts` - Docker SDK integration for container operations (run, stop, rm, exec, inspect)
- [ ] Create `src/api/server/database.ts` - Prisma queries for server persistence

### Server Routes
- [ ] Create `src/api/routes/server.ts` - REST endpoints: POST/GET/PUT/DELETE /api/servers

---

## Phase 4: Terminal Proxy Service

### Terminal Types
- [ ] Create `src/api/terminal/types.ts` - Terminal session types and configuration

### Terminal Proxy
- [ ] Create `src/api/terminal/proxy.ts` - Socket.IO handler for terminal WebSocket sessions with JWT auth
- [ ] Create `src/api/terminal/stream.ts` - Docker exec stream handling (stdin/stdout/stderr)

### Terminal Routes
- [ ] Create `src/api/routes/terminal.ts` - WebSocket upgrade at `GET /api/terminal/:serverId`

---

## Phase 5: Mod/Plugin Management

### Mod Types
- [ ] Create `src/api/mods/types.ts` - Mod, Plugin, Dependency types with metadata

### Upload Handler
- [ ] Create `src/api/mods/upload.ts` - File upload validation, size limits (100MB), SHA-256 hash computation, supported formats detection (.jar, .mcpack)

### Repository System
- [ ] Create `src/api/mods/repository.ts` - Local mod repository scanner and catalog with metadata extraction (mods.toml, fabric.mod.json)

### Installer
- [ ] Create `src/api/mods/installer.ts` - Dependency resolution algorithm and installation to server containers via Docker exec

### Mod Routes
- [ ] Create `src/api/routes/mods.ts` - POST /api/mods (upload), GET /api/mods (list), POST /api/mods/:id/install

---

## Phase 6: Web Frontend

### Core Setup
- [ ] Create `src/web/package.json` - React, Vite, TypeScript dependencies
- [ ] Create `src/web/vite.config.ts` - Vite configuration with path aliases
- [ ] Create `src/web/index.html` - HTML entry point

### Components
- [ ] Create `src/web/components/App.tsx` - Main App with React Router
- [ ] Create `src/web/components/ServerDashboard.tsx` - Server list and creation wizard
- [ ] Create `src/web/components/ServerForm.tsx` - Server creation form with template selection
- [ ] Create `src/web/components/TerminalView.tsx` - Integrated terminal with Socket.IO
- [ ] Create `src/web/components/ModManager.tsx` - Mod upload and management UI

### Hooks & API
- [ ] Create `src/web/lib/api.ts` - API client with JWT token handling and interceptors
- [ ] Create `src/web/hooks/useServers.ts` - React hook for server data fetching with React Query
- [ ] Create `src/web/hooks/useAuth.ts` - Authentication state management

---

## Phase 7: Tunnel Service

### Cloudflare Integration
- [ ] Create `src/tunnel/cloudflare.ts` - Cloudflare Tunnel client for token acquisition and tunnel management via API
- [ ] Create `src/tunnel/types.ts` - Tunnel configuration types

### Relay Fallback
- [ ] Create `src/tunnel/relay.ts` - Self-hosted relay implementation (Nginx/Traefik proxy pattern)

### Tunnel Monitor
- [ ] Create `src/tunnel/monitor.ts` - Health monitoring for active tunnels

---

## Phase 8: Background Worker

### Worker Setup
- [ ] Create `src/worker/package.json` - Worker dependencies (BullMQ or Agenda for job queue)
- [ ] Create `src/worker/index.ts` - Worker entry point with Redis connection

### Task Definitions
- [ ] Create `src/worker/tasks/backup.ts` - World backup task implementation
- [ ] Create `src/worker/tasks/update.ts` - Server update task
- [ ] Create `src/worker/tasks/cleanup.ts` - Periodic resource cleanup

### Scheduler
- [ ] Create `src/worker/scheduler.ts` - Cron job scheduler with BullMQ

---

## Phase 9: Docker Orchestration

### Docker Compose
- [ ] Create `docker-compose.yml` with services: api, web, worker, db (PostgreSQL), redis, tunnel-agent
- [ ] Configure volumes for persistent data (db-data, redis-data, minecraft-data)

### Dockerfiles
- [ ] Create `docker/api/Dockerfile` - Node.js API server image
- [ ] Create `docker/web/Dockerfile` - React frontend build and serve
- [ ] Create `docker/worker/Dockerfile` - Worker server image

---

## Phase 10: Testing & Verification

### Unit Tests
- [ ] Configure Jest with TypeScript support
- [ ] Create tests for: authentication (JWT, password hashing), server lifecycle, mod dependency resolution
- [ ] Achieve 80%+ branch coverage for core business logic

### Integration Tests
- [ ] Set up test database (SQLite for integration tests)
- [ ] Create test scenarios: user registration/login, server creation/status transitions, terminal WebSocket connection, mod upload/installation

### Docker Tests
- [ ] Build all Docker images: `docker compose build`
- [ ] Bring up full stack: `docker compose up -d`
- [ ] Verify all services start without errors: `docker compose logs`

---

## Phase 11: Documentation

- [ ] Update `README.md` with setup instructions (local, Docker)
- [ ] Add API documentation (OpenAPI/Swagger or markdown)
- [ ] Document environment variables and their requirements
- [ ] Add troubleshooting guide

---

## 🔍 Assumption Lifecycle Legend

- `[⚠️ UNVERIFIED]`: Requires indisputable evidence to verify
- `[⏳ ACK]`: Acknowledged assumption, risk accepted, empirical test scheduled

### Verified Assumptions
- `[⏳ ACK]` Cloudflare Tunnel agent available as Docker image `cloudflare/cloudflared`
- `[⏳ ACK]` MongoDB/PostgreSQL available for production use
- `[⏳ ACK]` WebSocket terminal proxy acceptable for user experience
- `[✅ VERIFIED]` Socket.IO library supports reconnection and binary streams

### Unverified Assumptions
- `[⚠️ UNVERIFIED]` Cloudflare Tunnel API rate limits won't block automated tunnel creation in production

---

## Estimated Timeline

| Phase | Estimated Time | Dependencies |
|-------|---------------|--------------|
| 1-2   | 2 hours       | None         |
| 3-4   | 3 hours       | Phase 2      |
| 5     | 2 hours       | Phase 3      |
| 6     | 3 hours       | Phases 2-4   |
| 7-9   | 2 hours       | Phases 2-6   |
| 10    | 2 hours       | All phases   |
| 11    | 1 hour        | Phase 10     |
| **Total** | **~15 hours** | - |

---

**Ready for implementation. Please type `exec` to begin, or `goldfish`/`review` for a spec review first.**