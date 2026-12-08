# Minecraft Server Hosting Platform

*   **Author:** Jarano2022
*   **Status:** Proposed
*   **Date:** 2026-12-07

--------------------------------------------------------------------------------

## Overview

A completely free, open-source, Docker-based Minecraft server hosting platform that enables users to create, configure, and manage Minecraft servers without recurring fees or commercial dependencies. The platform provides a modern web interface with integrated terminal access, supports both Java and Bedrock editions with multiple loaders (Vanilla, Forge, Fabric, NeoForge), and includes built-in management tools for mods and plugins. Users self-host the platform on their own infrastructure, and the system uses free, self-managed tunneling for secure public access to server endpoints without DNS exposure or paid tunneling services.

## The Problem

Users currently face multiple barriers when managing Minecraft servers:

1. **Cost barriers**: Commercial hosting platforms charge recurring fees (often $5-20/month per server), and free tiers have severe limitations
2. **Complexity**: Managing servers requires technical expertise with command-line tools, SSH, and complex server configuration
3. **Security concerns**: Exposing servers directly via DNS/IP requires firewall management and increases attack surface
4. **Mod management**: Installing mods requires manual file uploads via FTP/sftp, game restarts, and version compatibility management
5. **Platform limitations**: Existing open-source panels like Pterodactyl have licensing restrictions, UI limitations, or require paid third-party tunneling services
6. **Inaccessible interfaces**: Terminal access requires SSH key management, which is inconvenient for non-technical users

Organizations and communities that want to host custom Minecraft servers for players (minigames, modpacks, creative worlds) must either pay for commercial hosting or expend significant effort to self-host with limited tooling.

## Goals

- Enable self-hosted Minecraft server management with zero recurring costs (free forever)
- Provide a modern, web-based UI with integrated terminal access for all server operations
- Support both Java and Bedrock editions with multiple loaders (Vanilla, Forge, Fabric, NeoForge, and custom loaders)
- Facilitate direct mod/plugin upload and management from the web interface with automatic version compatibility checks
- Deliver secure public access via free tunneling solution (Cloudflare Tunnel or self-hosted relay) without exposing ports to external DNS
- Ensure complete transparency and open-source availability of the entire platform for auditability and modification
- Scale efficiently across multiple containers with orchestration support (Docker Swarm or Kubernetes)
- Provide intuitive server provisioning with one-click installation of pre-configured server templates
- Enable administrators to monitor server health, resource usage, and performance metrics from the web interface

## Non-Goals

- Payment processing, subscription management, or commercial pricing tiers (the platform is free and open-source)
- Traditional DNS-based domain management (subdomain allocation via public DNS registrars)
- Minecraft game development (creating new plugins, mods, gamemodes, or content)
- Hardware purchase recommendations or financial advice for infrastructure
- Game updates or player behavior moderation tools
- Multiplayer matchmaking or lobby services
- Real-time server analytics dashboards beyond basic metrics
- Integration with external authentication providers (OAuth, SAML, LDAP) for enterprise features

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Use Existing Hosting Panel (Pterodactyl) as Foundation

**Pros:**
- Mature, battle-tested open-source panel with extensive community documentation and support
- Well-documented REST API for programmatic control and external integrations
- Built-in task queue system for asynchronous mod/plugin management and server restarts
- Native Docker integration with egg templates for different server types
- Faster initial development - core infrastructure and basic features already implemented
- Established user base reduces adoption friction for targeted use case

**Cons:**
- **Bedrock support requires significant custom work**: Pterodactyl has limited Bedrock integration; custom development needed to add Bedrock server provisioning and management
- **Tunneling integration complexity**: To avoid paid tunneling services (ngrok enterprise, etc.), substantial integration work required to connect Pterodactyl with Cloudflare Tunnel or build custom relay system
- **UI/UX limitations**: Default Pterodactyl UI is functional but lacks modern SaaS-grade polish and developer-friendly aesthetics
- **Terminal access is complex**: Custom WebSocket-based terminal implementation on top of Pterodactyl's existing architecture requires middleware development
- **Licensing considerations**: While Pterodactyl is open-source, contributions and usage terms around egg templates and custom integrations require careful legal review
- **Feature creep risk**: Managing both Pterodactyl core and custom integrations creates fragmentation; feature parity across systems becomes difficult to maintain

**Rejected by author**: Too complex for a platform that must integrate Free Cloudflare Tunnel with minimal dependencies. The significant additional development effort outweighs the benefits of using battle-tested infrastructure. Additionally, mixing third-party codebases (Pterodactyl + custom tunneling + custom terminal) increases maintenance burden and introduces fragility through integration points.

### Alternative B: Build Fully Custom Solution from Scratch

**Pros:**
- **Complete architectural control**: Every component designed specifically for free tunneling and open-source requirements
- **Tailored networking solution**: Direct integration with Cloudflare Tunnel or custom relay optimized for cost-free operation
- **Modern technology stack**: Choose frontend framework, backend language, and infrastructure tools based on current best practices
- **Full transparency**: Entire codebase is self-hosted, open-source, and easily auditable for security
- **Modular architecture**: Services can scale independently based on usage patterns
- **No licensing restrictions or dependency risks**: Freedom to modify any part of the stack without external code constraints
- **Single contract of truth**: All system logic lives in one codebase, simplifying maintenance and upgrade processes

**Cons:**
- **Higher initial development effort**: All foundational features (authentication, queuing, orchestration, networking, monitoring) must be implemented from scratch
- **Testing and validation overhead**: Must build comprehensive test suites and validation procedures similar to mature platforms
- **Technical risk**: Early development phase has higher potential for uncaught bugs, especially in critical areas like Docker container management and tunneling
- **Longer time to production**: Fastest path to a working MVP requires months of dedicated development
- **Maintenance responsibility**: Full-stack implementation means developer owns critical path for all features

**Rejected by author**: The increase in development time is justified by avoiding the complexity of integrating with third-party systems (Pterodactyl) and the licensing considerations. The platform's core requirement is free tunneling with open-source transparency - a custom approach provides the cleanest architecture and maintains codebase purity while offering better long-term maintainability and flexibility. Carpenter's choice: build it right from scratch vs maintain custom integrations on top of existent systems.

### Alternative C: Hybrid (Pterodactyl Backend + Custom Frontend + Custom Tunneling Infrastructure)

**Pros:**
- Leverage Pterodactyl's battle-tested task queue and container management as foundation
- Custom terminal interface can provide modern, developer-friendly async terminal with enhanced features
- Custom frontend can deliver modern SaaS-grade UI with better user experience than default Pterodactyl portal
- Dedicated custom infrastructure directly addresses free tunneling needs without complex Pterodactyl tunneling integration
- Split development responsibilities: maintain core Pterodactyl vs customize behavior on top

**Cons:**
- **Two technical codebases**: Requires maintenance of both Pterodactyl codebase and custom extensions, doubling development and upgrade effort
- **Integration complexity**: API contract changes in Pterodactyl may break custom integrations, requiring careful version pinning and API contract monitoring
- **Fragility**: Multiple codebases with integration points increases surface area for bugs, version conflicts, and dependency issues
- **Sync challenges**: Pterodactyl updates require manual merging with custom changes to maintain compatibility
- **License complexity**: Incorporating contributions from third-party Pterodactyl repository introduces legal and compliance complexity
- **Maintenance cognitive load**: Developers must understand both codebases, integration patterns, and support between them

**Rejected by author**: The hybrid approach presents too many fragility points for a free, self-hosted project. The existence of a third-party codebase introduces maintenance burden that outweighs the gained time from reusing its foundations. A fully custom solution, while requiring more initial development, provides single-point maintenance with cleaner architecture and complete control over the tunneling integration and feature set.

## Technical Plan

### High-Level Architecture

The platform consists of four main layers:

1. **Application Layer**: Web UI, terminal proxy, and management APIs
2. **Infrastructure Layer**: Docker orchestration, networking, and resource management
3. **Tunneling Layer**: Free secure tunneling for server public access
4. **Server Management Layer**: Server lifecycle, mod/plugin management, and world operations

```
┌─────────────────────────────────────────────────────────────────┐
│                         Application Layer                       │
├─────────────────────────────────────────────────────────────────┤
│  Web UI (Frontend)    Terminal Proxy   Mod Plugin API          │
│  - Server list        WebSocket Relay  - Mod upload           │
│  - Server creation    - Command proxy   - Dependency checking │
│  - Config management  - Input/output    - Version management   │
│  - User authentication                                ────────┘
├─────────────────────────────────────────────────────────────────┤
│                      Infrastructure Layer                       │
├─────────────────────────────────────────────────────────────────┤
│  Orchestration Engine   Docker Networks   Volume Storage       │
│  (Docker Swarm/K8s)     - Per-server        - Worlds           │
│  - Container scheduling  isolation         - Mods             │
│  - Rule-based placement    |               - Backups          │
│  - Auto-scaling           ↕              Resource Monitor    │
│  - Health checks                       - CPU/RAM limits    │
├─────────────────────────────────────────────────────────────────┤
│                       Tunneling Layer                            │
├─────────────────────────────────────────────────────────────────┤
│  Tunnel Service (Cloudflare Tunnel / Self-hosted Relay)         │
│  - Server endpoint assignment                                  │
│  - Automatic port mapping                                      │
│  - SSL/TLS termination                                         │
│  - Request routing to Docker containers                         │
├─────────────────────────────────────────────────────────────────┤
│                     Server Management Layer                      │
├─────────────────────────────────────────────────────────────────┤
│  Docker Templates    Server Lifecycle    Mod Repository         │
│  - Vanilla           - Start/Stop         - Upload              │
│  - Forge             - Restart            - Install             │
│  - Fabric            - Update             - Uninstall           │
│  - NeoForge          - Delete             - Dependency resolver │
│  - Bedrock           - Backup/restore     - Version checking   │
└─────────────────────────────────────────────────────────────────┘
```

### System Components

#### 1. Web UI Frontend

**Technology Stack**: React + TypeScript + Modern UI library (Shadcn UI or similar)
**Architecture**: SPA with API-driven rendering

**Core Features**:
- Server listing and management dashboard
- One-click server creation wizard with template selection
- Real-time terminal interface with command execution
- Mod/plugin repository browser with search and filtering
- Server configuration editor with form validation
- Resource usage monitoring (CPU, RAM, disk, network)
- User authentication and authorization management

**Key APIs**:
- `POST /api/servers` - Create new server
- `GET /api/servers/{id}` - Get server details
- `PUT /api/servers/{id}/config` - Update server configuration
- `GET /api/servers/{id}/status` - Server runtime status
- `POST /api/servers/{id}/terminal/{command}` - Execute terminal command
- `POST /api/mods` - Upload mod/plugin
- `GET /api/mods` - List available mods
- `POST /api/backups` - Create server backup

#### 2. Terminal Access Proxy

**Technology Stack**: Node.js (WebSocket Server) + Browser JavaScript Client
**Protocol**: WebSocket with WS-Security encryption

**Mechanism**:
1. User opens terminal in web UI → establishes WebSocket connection to proxy
2. Proxy authenticates user session and retrieves server container ID
3. Commands from browser are forwarded to Docker container via `docker exec`
4. Output from server is streamed back to browser through WebSocket
5. Multiple concurrent terminal sessions supported per server

**Security**:
- User authentication required for all terminal access
- Session timeout controls
- Command logging for audit trails

#### 3. Docker Orchestration Engine

**Technology Stack**: Docker Swarm (development) or Kubernetes (production)
**Service**: Container orchestration, networking, and resource management

**Core Capabilities**:
- **Container Scheduling**: Automatic placement of Docker containers based on resource requirements
- **Replica Management**: Scale containers based on traffic and server load
- **Service Discovery**: Internal DNS for container communication
- **Health Checks**: Automatic restart of unhealthy containers
- **Auto-Scaling**: Dynamic resource allocation based on CPU/RAM thresholds

**Docker Networks**:
- **Public**: Nodes exposed via tunnel (lantern, proxy-bastion, etc.)
- **Private**: Internal Docker network for API servers, database, etc.
- **Per-Server Isolation**: Each server has its own network namespace for security

**Volume Storage**:
- **Persistent Storage**: Docker volumes for worlds, mods, plugins (`/data/worlds`, `/data/minecraft`)
- **Backup Storage**: Periodic snapshots of world data to backup services
- **Mod Repository**: Shared volume for application-level mod files

#### 4. Free Tunneling Service

**Technology Stack**: Cloudflare Tunnel (recommended) or Self-hosted Relay (alternative)
**Cost**: Zero (self-hosted, no commercial tunnel provider fees)

**Cloudflare Tunnel Approach**:
1. Platform mounts Cloudflare Tunnel agent on each server container
2. Tunnel agent establishes outbound connection to Cloudflare infrastructure
3. Server container listens on internal port (25565, 19132 for Bedrock)
4. Cloudflare proxies traffic from public internet to tunnel endpoint
5. No port forwarding, firewall configuration, or DNS setup required

**Self-hosted Relay Approach**:
1. Relay service runs as a container exposing public endpoints
2. Server containers connect to relay service via TLS-encrypted connection
3. Relay service proxies traffic between public internet and internal Docker containers
4. Requires external TLS certificate or self-signed certificate with client authentication

**Tunnel Management**:
- Automatic tunnel endpoint generation per server (e.g., `server-{uuid}.tunnel.example.com`)
- TLS certificate management (Cloudflare API or LetsEncrypt)
- Health monitoring of tunnel connections

#### 5. Mod/Plugin Management System

**Technology Stack**: REST API (Node.js/Go) + IndexedDB/PostgreSQL for metadata storage
**Features**: Upload, version tracking, dependency resolution, installation automation

**Mod Repository**:
- **Server-side storage**: Persistent volume for downloaded mods ( `/data/mods` )
- **Metadata database**: PostgreSQL tables for mod file tracking (name, version, dependency list, file hash)
- **Dependency resolution**: Python script that resolves mod dependencies and validates compatibility
- **Version checking**: Compare mod versions against version constraints

**Installation Flow**:
1. User uploads mod file via web UI → API validates file type and hash
2. System extracts mod metadata (if available) and checks version compatibility
3. System places mod file in server's `mods` or `plugins` directory via Docker exec
4. System restarts server if required to load new mods
5. System logs installation success/failure and shows user

#### 6. Server Lifecycle Manager

**Technology Stack**: Cron jobs + Docker SDK/CLI
**Function**: Automated server management tasks

**Managing Flows**:
- **Server Start**: `docker run` with selected Docker image and configuration
- **Server Stop**: `docker stop` + save world state to backup
- **Server Restart**: `docker restart` with grace period for world save
- **Server Update**: Pull new Docker image, migrate world data, restart
- **Server Deletion**: Cleanup containers, volumes, tunnel endpoints

**Backup System**:
- Scheduled world backups (e.g., daily at 04:00 UTC)
- Backup compression and retention policy (keep last 7 days, 4 weeks, etc.)
- One-click restore from backup UI

#### 7. User Management System

**Technology Stack**: PostgreSQL + JWT tokens (stateless authentication)
**Features**: Authentication, role-based access control, user session management

**User Roles**:
- **Administrator**: Full access to all servers and system configuration
- **User**: Can only manage assigned servers

**Authentication Flow**:
1. User signs up via web UI → system creates user account in PostgreSQL
2. User sets password → system hashes password with bcrypt
3. Login request received → system validates credentials and issues JWT token
4. JWT token included in API requests for authorization
5. Token default expiration: 24 hours with refresh token option

### Data Flow Diagram

```
User (Web Browser)
    │
    ├─► Create Server
    │    └─► POST /api/servers (CreateRequest)
    │         │
    │         └─► Controller validates request
    │              │
    │              ├─► User auth verified
    │              ├─► Template selected
    │              └─► Resource allocation confirmed
    │
    │──────────────► Orchestrator
    │                 │
    │                 ├─► Schedule container start
    │                 ├─► Create Docker volume (worlds)
    │                 └─► Deploy Docker container
    │
    │◄──────────────┘
    │
    ├─► Access Server
    │    └─► GET /api/servers/{id}
    │         │
    │         └─► Return server status and tunnel endpoint
    │
    ├─► Open Terminal
    │    └─► WebSocket upgrade to /api/terminal
    │         │
    │         ├─► Proxy streams input to server
    │         └─► Proxy streams output to user
    │
    ├─► Upload Mod
    │    └─► POST /api/mods (multipart/form-data)
    │         │
    │         ├───► API receives mod file
    │         ├─► Compute file hash
    │         ├─► Extract metadata (if available)
    │         ├─► Store in `/data/mods` directory
    │         ├─► Update metadata database
    │         └─► Install to selected server
    │
    └─► Restore Backup
         └─► POST /api/backups/{id}/restore
              │
              ├─► Verify backup integrity
              ├─► Clone server container
              ├─► Restore world data
              └─► Start restored server
```

### API Design Highlights

**Authentication Middleware**:
```typescript
function authenticateRequest(req, res, next) {
  const token = req.headers['authorization']?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: 'Unauthorized' })

  // Verify JWT token (cross-service JWT with long expiration for cached tokens)
  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(401).json({ error: 'Invalid token' })
    req.user = user
    next()
  })
}
```

**Server Management APIs**:
- **Create**: `POST /api/servers` - Payload: `{ template: "forge-1.20.4", name: "My Server", cpu: 2, ram: 4 }`
- **Status**: `GET /api/servers/{id}` - Returns: `{ id, status: "running", port: 25565, uptime: 7200, tunnel: "xyz.tunnel.example.com" }`
- **Terminal**: `WebSocket /api/terminal/{server_id}` - Bidirectional streaming
- **Mod Install**: `POST /api/mods -> PUT /api/servers/{id}/mods/{mod_id}` - Two-step process

**Docker Integration**:
- API commands execute via `docker.sock` mounted into orchestration container
- Orchestration container uses Docker Go SDK for programmatic container management
- Node.js agents on each server container for local lifecycle management

### Security Considerations

**Authentication & Authorization**:
- JWT tokens with secure signing and expiration
- Role-based access control (admin vs. user roles)
- Session management with token refresh
- Password hashing with bcrypt

**Network Security**:
- All server access via tunnel endpoints (no direct public exposure)
- Docker networks isolate server containers from containers API servers
- TLS termination at tunnel edge (Cloudflare) or relay service
- Self-hosted relay uses TLS with client authentication

**Data Security**:
- PostgreSQL encrypted at rest
- SSL/TLS for all API communication
- Audit logging for critical operations (server deletion, mod installation)
- Regular security updates for dependencies

**Isolation**:
- Each server container runs in isolated Docker network namespace
- Container resource limits prevent out-of-memory crashes affecting other services
- Separate Docker volumes for each server's world data

--------------------------------------------------------------------------------

## Non-Functional Requirements

### Performance & Latency
- Server creation: Target < 30 seconds from API request to running container
- Terminal response: < 100ms lag for command echo, < 1s for command output
- Mod upload: Support files up to 100MB with progress feedback
- API response: 95th percentile < 200ms for authenticated requests

### Scalability
- Horizontal scaling: Multiple API instances behind load balancer
- Container scheduling: Support 100+ concurrent servers per host
- Resource isolation: CPU/memory limits per container prevent noisy neighbors

## Detailed Implementation Plan

### Target Architecture

The platform will be implemented as a collection of Docker Compose services:

```
mc-hosting-platform/
├── docker-compose.yml              # Root orchestration
├── .env                            # Environment configuration
├── scripts/
│   ├── init-db.ts                  # Database initialization
│   └── migrate.ts                  # Schema migrations
├── src/
│   ├── api/                        # API Gateway and Services
│   │   ├── server/                 # Server Management API
│   │   ├── terminal/               # WebSocket Terminal Proxy
│   │   ├── mods/                   # Mod/Plugin Management API
│   │   ├── auth/                   # Authentication Service
│   │   └── index.ts                # Main API Gateway
│   ├── web/                        # Web Frontend Application
│   │   ├── pages/                  # React Page Components
│   │   ├── components/             # Reusable UI Components
│   │   ├── hooks/                  # React Hooks
│   │   └── App.tsx                 # Main Router/SPA Entry
│   ├── worker/                     # Background Task Worker
│   │   └── scheduler.ts            # Cron-based task runner
│   └── tunnel/                     # Tunnel Service Agent
│       ├── cloudflare.ts           # Cloudflare Tunnel Integration
│       └── relay.ts                # Self-hosted Relay Client
├── docker/
│   ├── api/Dockerfile              # API Server Dockerfile
│   ├── web/Dockerfile              # Frontend Dockerfile
│   ├── worker/Dockerfile           # Worker Server Dockerfile
│   └── templates/
│       ├── vanilla/
│       │   └── Dockerfile          # Vanilla Minecraft template
│       ├── forge/
│       │   └── Dockerfile          # Forge modpack template
│       ├── fabric/
│       │   └── Dockerfile          # Fabric modpack template
│       ├── neoforge/
│       │   └── Dockerfile          # NeoForge modpack template
│       └── bedrock/
│           └── Dockerfile          # Bedrock Edition template
├── prisma/
│   ├── schema.prisma               # PostgreSQL schema
│   └── migrations/                 # Database migrations
├── package.json                    # Root package.json (Monorepo)
├── tsconfig.json                   # TypeScript configuration
└── README.md                       # Platform documentation
```

### Service Implementations

#### 1. API Gateway Service (`src/api/index.ts`)

**Purpose**: Central routing point for all API requests

**File Changes**:
- `[src/api/index.ts]` (Create) - Express.js TypeScript server with middleware
- `[src/api/middleware/auth.ts]` (Create) - JWT verification middleware
- `[src/api/routes/server.ts]` (Create) - Server CRUD endpoints
- `[src/api/routes/terminal.ts]` (Create) - Terminal WebSocket upgrade handler

**Dependencies to install**:
- `express` - HTTP server framework
- `socket.io` - WebSocket server for terminal streaming
- `jsonwebtoken` - JWT handling
- `@prisma/client` - Database ORM
- `bcrypt` - Password hashing
- `zod` - Request validation
- `multer` - File upload handling

**Rationale**: TypeScript provides type safety for complex API logic. Express.js handles routing efficiently. Socket.IO simplifies WebSocket connection management for terminal streaming.

#### 2. Server Management Service (`src/api/server`)

**Purpose**: Handle server lifecycle and configuration

**File Changes**:
- `[src/api/server/types.ts]` (Create) - TypeScript interfaces for Server, Template, Status
- `[src/api/server/controller.ts]` (Create) - Server lifecycle commands (start, stop, restart)
- `[src/api/server/docker.ts]` (Create) - Docker SDK integration for container operations
- `[src/api/server/template.ts]` (Create) - Template selection and validation
- `[src/api/server/database.ts]` (Create) - Prisma queries for server persistence

**Implementation details**:
- Use Docker Node SDK (`dockerode`-style) to execute `docker run`, `docker stop`, `docker rm`
- Implement resource allocation (CPU shares, memory limits via `--cpus`, `--memory`)
- Store server configurations in PostgreSQL via Prisma ORM
- Generate unique server IDs using UUID v7

**Rationale**: Separating server logic into its own module enables easier testing and future extension to support multiple container runtimes.

#### 3. Terminal Proxy Service (`src/api/terminal`)

**Purpose**: Bidirectional WebSocket proxy for in-browser terminal access

**File Changes**:
- `[src/api/terminal/proxy.ts]` (Create) - Socket.IO handler for terminal sessions
- `[src/api/terminal/stream.ts]` (Create) - Docker exec stream handling
- `[src/api/terminal/types.ts]` (Create) - Terminal session type definitions

**Mechanism**:
1. When client connects: `const socket = io('/terminal')` with JWT auth
2. Request `dockerContainer.execStart({ AttachStdin: true, AttachStdout: true, AttachStderr: true })`
3. Stream Docker exec stdout to WebSocket client
4. Stream client keyboard input to Docker exec stdin
5. Handle reconnection if connection drops (resume within 5 minutes)

**Rationale**: Socket.IO provides built-in reconnection, binary stream support, and fallback mechanisms for older browsers.

#### 4. Mod/Plugin Management Service (`src/api/mods`)

**Purpose**: Handle mod file uploads, dependency resolution, and server installation

**File Changes**:
- `[src/api/mods/types.ts]` (Create) - Mod, Plugin, Dependency types
- `[src/api/mods/upload.ts]` (Create) - File upload handling and validation
- `[src/api/mods/repository.ts]` (Create) - Local mod repository scanner and catalog
- `[src/api/mods/installer.ts]` (Create) - Dependency resolution and installation to server containers
- `[src/web/components/ModUpload.tsx]` (Create) - Frontend component for mod upload

**Implementation details**:
- File size limit: 100MB per mod file
- Supported formats: `.jar` (Java) and `.mcpack` (Bedrock add-on pack)
- Hash computation: SHA-256 for deduplication and integrity checking
- Dependency resolver: Parse `META-INF/mods.toml` (Forge) and `fabric.mod.json` (Fabric)

**Rationale**: Centralized mod management with metadata tracking enables efficient reuse across servers and simplifies dependency management.

#### 5. Authentication Service (`src/api/auth`)

**Purpose**: User account creation, login, and JWT token issuance

**File Changes**:
- `[src/api/auth/controller.ts]` (Create) - Register, login endpoints
- `[src/api/auth/jwt.ts]` (Create) - Token generation and verification utilities
- `[src/api/auth/password.ts]` (Create) - bcrypt password hashing utilities
- `[prisma/schema.prisma]` (Create) - User table schema in Prisma DSL

**Database Schema** (Prisma):
```prisma
model User {
  id          String   @id @default(uuid())
  email       String   @unique
  password    String
  role        Role     @default(USER)
  createdAt   DateTime @default(now())
  servers     Server[] @relation("UserServers")
}

model Server {
  id          String   @id @default(uuid())
  name        String
  template    Template @default(VANILLA)
  javaVersion JavaVersion @default(JAVA_17)
  status      Status   @default(PENDING)
  port        Int
  tunnelUrl   String?
  cpuLimit    Float    @default(1.0)
  ramLimit    Int      @default(1024)
  createdAt   DateTime @default(now())
  ownerId     String
  owner       User     @relation("UserServers", fields: [ownerId], references: [id])
}

enum Role {
  USER
  ADMIN
}

enum Template {
  VANILLA
  FORGE
  FABRIC
  NEOFORGE
  BEDROCK
}
```

**Rationale**: Prisma provides type-safe database access with automatic migrations. Separate auth module enables cleaner code organization and future expansion (OAuth, SSO).

#### 6. Web Frontend (`src/web`)

**Purpose**: User-facing React application for server management

**File Changes**:
- `[src/web/App.tsx]` (Create) - Main router with protected routes
- `[src/web/main.tsx]` (Create) - React entry point with Vite HMR
- `[src/web/components/ServerDashboard.tsx]` (Create) - Server listing and creation wizard
- `[src/web/components/TerminalView.tsx]` (Create) - Integrated terminal component
- `[src/web/components/ModManager.tsx]` (Create) - Mod upload and management UI
- `[src/web/hooks/useServers.ts]` (Create) - React hook for server data fetching
- `[src/web/lib/api.ts]` (Create) - API client with JWT token handling

**Dependencies**:
- `react`, `react-dom` - Core React library
- `react-router-dom` - Client-side routing
- `@radix-ui/react-*` - Accessible UI primitives
- `react-query` - Server state management with caching
- `socket.io-client` - WebSocket client for terminal streaming
- `zod` - Form validation schemas

**Rationale**: React provides component-based architecture with excellent dev tools. React Query handles caching and re-fetching intelligently. Radix UI ensures accessibility compliance.

#### 7. Background Worker (`src/worker`)

**Purpose**: Non-blocking operations for backups, updates, and scheduled tasks

**File Changes**:
- `[src/worker/scheduler.ts]` (Create) - Cron job scheduler with BullMQ or similar
- `[src/worker/tasks/backup.ts]` (Create) - World backup task implementation
- `[src/worker/tasks/update.ts]` (Create) - Server version update task
- `[src/worker/tasks/cleanup.ts]` (Create) - Periodic resource cleanup

**Task Examples**:
- `0 4 * * *` - Daily backup at 04:00 UTC
- `0 0 * * 0` - Weekly server restart on Sundays
- `*/30 * * * *` - Health check every 30 minutes

**Rationale**: Separating background operations keeps the API responsive. Worker pattern prevents request timeouts during long-running operations like world backup.

#### 8. Tunnel Service (`src/tunnel`)

**Purpose**: Manage free tunneling for public server access (Cloudflare Tunnel preferred)

**File Changes**:
- `[src/tunnel/cloudflare.ts]` (Create) - Cloudflare Tunnel client for token acquisition and tunnel management
- `[src/tunnel/relay.ts]` (Create) - Self-hosted relay implementation (alternative)
- `[src/tunnel/monitor.ts]` (Create) - Health monitoring for active tunnels

**Cloudflare Tunnel Integration**:
1. Use `cloudflared` CLI or API to create tunnel
2. Set tunnel credentials stored in Docker secrets
3. Generate per-server tunnel config: `{"tunnel": "<uuid>", "credentials": "/etc/cloudflared/<uuid>.json"}`
4. Run `cloudflared tunnel --config <config> <minecraft_port>` in server container

**Self-hosted Relay (Fallback)**:
1. Nginx or Traefik running on public host
2. Server containers connect via reverse proxy with client cert auth
3. Port forwarding managed by reverse proxy configuration

**Rationale**: Cloudflare Tunnel provides free, zero-config, secure tunneling ideal for the platform's cost-free requirement. Self-hosted relay is documented as fallback for edge cases.

#### 9. Template System (`docker/templates`)

**Purpose**: Server type definitions and Docker images

**Files to Create**:
- `[docker/templates/vanilla/Dockerfile]` - Build script for vanilla Minecraft server
- `[docker/templates/forge/Dockerfile]` - Forge-specific base image
- `[docker/templates/fabric/Dockerfile]` - Fabric-specific base image
- `[docker/templates/neoforge/Dockerfile]` - NeoForge-specific base image
- `[docker/templates/bedrock/Dockerfile]` - Bedrock server container
- `[docker/templates/shared/installer.sh]` - Startup script for all templates to handle mod installation

**Example Dockerfile (Vanilla)**:
```dockerfile
FROM openjdk:17-jdk-slim

RUN apt-get update && apt-get install -y curl jq
RUN mkdir -p /data /mods /plugins

COPY installer.sh /opt/installer.sh
RUN chmod +x /opt/installer.sh

WORKDIR /data

EXPOSE 25565

CMD ["/bin/bash", "-c", "java -Xms${MEMORY:-1G} -Xmx${MEMORY:-1G} -jar server.jar"]
```

**Rationale**: Pre-built templates enable rapid server provisioning (no compilation during server creation). Shared installer script handles mod placement uniformly.

#### 10. Docker Orchestration (`docker-compose.yml`)

**Purpose**: Production-grade container service definitions

```yaml
version: '3.8'
services:
  api:
    build:
      context: .
      dockerfile: docker/api/Dockerfile
    ports:
      - "3000:3000"
    volumes:
      - docker.sock:/var/run/docker.sock:ro
    environment:
      - NODE_ENV=production
      - DATABASE_URL=postgresql://...
    depends_on:
      - db
      - redis

  web:
    build:
      context: .
      dockerfile: docker/web/Dockerfile
    ports:
      - "80:80"
      - "443:443"
    environment:
      - VITE_API_URL=http://api:3000

  worker:
    build:
      context: .
      dockerfile: docker/worker/Dockerfile
    environment:
      - REDIS_URL=redis://redis:6379
    depends_on:
      - redis

  db:
    image: postgres:16-alpine
    volumes:
      - db-data:/var/lib/postgresql/data
    environment:
      - POSTGRES_DB=mc_platform
      - POSTGRES_USER=mc_user
      - POSTGRES_PASSWORD=mc_password

  redis:
    image: redis:7-alpine
    volumes:
      - redis-data:/data

  tunnel-agent:
    image: cloudflare/cloudflared:2024.8.0
    command: tunnel run --no-autoupdate
    volumes:
      - ./tunnel-credentials:/etc/cloudflared:ro
    depends_on:
      - api

volumes:
  db-data:
  redis-data:
  docker.sock:
```

**Rationale**: Docker Compose simplifies development environment setup. Production deployments can use Docker Swarm or Kubernetes while maintaining same service definitions.

### Verification Plan

**Compilation/Build**:
- `npm run build` in each package - TypeScript compilation with no errors
- `docker compose build` - All images build successfully
- `docker compose up -d` - All services start without errors

**Unit Tests**:
- `npm run test:unit` - Jest tests for:
  - Server creation/validation logic
  - Authentication and JWT verification
  - Mod dependency resolution
  - Tunnel endpoint generation
  - Container command translation

**Integration Tests**:
- `npm run test:integration` - Test scenarios:
  - User registration and login flow
  - Server creation and status transition (pending → starting → running)
  - Terminal WebSocket connection and command execution
  - Mod upload and installation to running server
  - Backup creation and restoration
  - Tunnel endpoint generation and accessibility

**Static Analysis & Linting**:
- `npm run lint` - ESLint with TypeScript rules
- `npm run typecheck` - Strict TypeScript compilation
- `npm run format` - Prettier formatting check

**Test Coverage Requirement**: 80%+ branch coverage for core business logic (server lifecycle, authentication, mod management)

**End-to-End Tests**:
- `npm run test:e2e` - Cypress tests covering:
  1. User creates account and logs in
  2. User creates a new Vanilla server
  3. User opens terminal and runs status command
  4. User uploads a test mod
  5. User views server resource usage
  6. User stops and restarts server
  7. User deletes server and verifies cleanup

**Manual Verification**:
- Deploy to test environment with Docker Swarm or single Docker host
- Verify Cloudflare Tunnel registration succeeds
- Verify terminal WebSocket streams correctly
- Verify mod installation works across different loaders
- Verify Bedrock server can be created and accessed via tunnel

--------------------------------------------------------------------------------

<!-- Provenance: Indicates initial structural drafting via EGM. -->

*Drafted with EGM*