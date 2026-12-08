# Concepts Brief: Minecraft Server Hosting Platform

*   **Author:** Jarano2022
*   **Created:** 2026-12-07

## Problem Statement

There is no comprehensive, free, open-source, Docker-based Minecraft server hosting platform that:
- Can be self-hosted with full infrastructure orchestration and zero cost
- Provides a modern web UI with integrated terminal access
- Supports both Java and Bedrock editions
- Enables direct mod/plugin upload from a web manager
- Uses secure tunnel networking (no external DNS exposure)
- Uses a completely free, self-managed tunneling solution

Users currently must:
- Manage servers via complex command-line tools or expensive hosted panels
- Use separate plugins for different Java/Bedrock loaders (Forge, Fabric, Vanilla, NeoForge)
- Expose ports directly through DNS or paid tunneling services, which creates security or cost concerns
- Rely on commercial SaaS platforms that charge recurring fees

## User Needs

- **Self-hosting flexibility**: Platform must run in Docker containers with orchestration at zero cost
- **Free forever model**: No subscription fees, no premium tiers, no cloud service bills
- **Unified interface**: Single web UI managing both Java and Bedrock servers
- **In-browser terminal**: Access server console without SSH key management
- **Secure networking**: Completely free tunneling solution (no ngrok-like enterprise fees) for automatic port forwarding and security
- **Mod/plugin management**: Upload and configure mods/plugins directly from the web interface
- **Multiple loaders support**: Vanilla, Forge, Fabric, NeoForge for Java; standard Bedrock launcher for Bedrock
- **Open-source freedom**: Fully open-source codebase that users can audit, modify, and redistribute
- **Scalability**: Designed for efficient multi-tenant operations with proper container orchestration

## High-Level Solution

A completely free, open-source, Docker-based web application with:

1. **Backend Services (Dockerization)**
   - Web application frontend (React/Vue/Svelte)
   - Terminal access proxy (WebSocket-based)
   - Mod/plugin upload and management backend (Python/Go/Node.js)
   - API gateway for service orchestration

2. **Container Orchestration**
   - Docker Swarm or Kubernetes for scaling
   - Isolated Docker networks per server
   - Automatic resource provisioning and scaling
   - All orchestration code open-source and self-hostable

3. **Public Access Layer (Free Tunneling)**
   - Self-managed tunnel server (Cloudflare Tunnel, custom relay, or alternative)
   - Automatic port forwarding for each server
   - Secure access without exposing ports or paying external tunnel providers
   - No recurring tunnel costs like ngrok enterprise

4. **Multi-Loader Support**
   - Docker template system for different server types (Vanilla, Forge, Fabric, NeoForge, Bedrock)
   - Mod/plugin repository with version management
   - One-click mod installation/update from web UI

## Non-Goals

- **Payment processing**: Subscription management, Stripe integration, etc.
- **traditional DNS**: Using traditional DNS records subdomain.example.com is out of scope
- **Minecraft game development**: Creating new gamemodes, plugins, or mods is out of scope
- **Hardware purchase recommendations**: Financial advice for purchasing servers is out of scope

## Technical Constraints & Assumptions

- **Hosting**: Self-hosted on user's existing infrastructure at zero cost
- **Docker**: Must containerize all backend and server components
- **Orchestration**: Include Docker Swarm or Kubernetes as part of the platform
- **Terminal**: Must support in-browser terminal with WebSocket proxying
- **Tunneling**: Completely free tunneling solution (Cloudflare Tunnel or self-hosted relay) - no external tunnel service fees
- **Scale**: Designed for efficient multi-tenant operations (hundreds to thousands of concurrent servers)
- **Java Versions**: Support multiple Java versions (1.8, 11, 17, 21, etc.)
- **Orchestration**: Must be fully self-contained - no paid managed services

## Open Questions

- **Orchestration choice**: Docker Swarm vs Kubernetes - which should be primary, and in what scenarios would one be preferred over the other?
- **Tunnel provider**: Use ngrok enterprise, create custom tunneling service using cloud provider APIs (Cloudflare tunnel, ngrok API), or implement alternative tunneling?
- **Database choice**: PostgreSQL vs MySQL for structured data (users, servers, mods, etc.)
- **Authentication**: Native authentication (JWT, session-based), OAuth integration, or SAML/LDAP for enterprise features?
- **File storage**: Internal volume mounts vs object storage (S3-compatible) for world snapshots and backups
- **Restrictions for Bedrock**: Client-side launcher changes required, or purely server-side management?

## Critical User Journeys

### CUJ 1: User Creates a Minecraft Server

**Given**: User is logged into the web platform
**When**: User clicks "Create Server" and selects "Forge (Java 1.20.4)"
**Then**: Platform creates a Docker container for the server, assigns a unique tunnel endpoint, and shows the server is online with terminal access available

### CUJ 2: User Uploads and Installs Mods

**Given**: User is on a server management page
**When**: User uploads a Fabric mod file or enters a mod repository URL and clicks "Install"
**Then**: Platform automatically replicates and integrates the mod into the server's plugin/mods folder and restarts the server

### CUJ 3: User Connects to Server via Web Terminal

**Given**: User has an active server with tunnel endpoint
**When**: User clicks "Open Terminal" in the web UI and types commands
**Then**: Commands are proxied through the WebSocket tunnel and executed in the server container's console

### CUJ 4: Platform Scales Server Resources

**Given**: Platform administrator sets deployment to "Autoscale"
**When**: Server load exceeds defined threshold
**Then**: Orchestration engine automatically provisions additional Docker containers and load-balances connections

## Alternatives Weighed

### Alternative A: Use Existing Hosting Panel (Pterodactyl) as Foundation

**Pros:**
- Mature, battle-tested open-source panel
- Well-documented REST API and extensive community
- Task queue system for mod/plugin management
- Docker integration built-in
- Zero initial development cost for core infrastructure

**Cons:**
- Requires significant customization to add Bedrock support
- Tunneling requires integration with external services or complex self-hosting setup
- UI/assets are default but not modern SaaS-grade
- Customizing terminal access may be complex
- Licensing consideration: Pterodactyl egg templates may have restrictions on commercial use

**Reason for Consideration:** Fastest path to a working platform, but tunneling solution may add complexity and cost considerations.

### Alternative B: Build Fully Custom Solution from Scratch

**Pros:**
- Complete architectural control over all components
- Tailored specifically to free tunneling solutions (Cloudflare Tunnel, etc.)
- Modern design and tech stack can be chosen freely based on open-source preferences
- Full transparency - all code auditable and modifyable
- Modular structure allows independent scaling
- No licensing restrictions or dependency on third-party codebases

**Cons:**
- Higher initial development effort and testing required
- Must implement all foundational features (auth, queuing, orchestration) from scratch
- More maintenance responsibility for the full stack
- Potential higher technical risk during early development

**Reason for Consideration:** Best for an open-source, self-hosted platform with complete control and zero licensing concerns. The free tunneling focus requires custom implementation anyway.

### Alternative C: Hybrid (Pterodactyl Backend + Custom Frontend + Custom Infrastructure)

**Pros:**
- Leverage Pterodactyl's battle-tested task queue and container management
- Custom frontend can provide modern SaaS-style experience
- Custom infrastructure directly addresses free tunneling needs
- Modular approach keeps complexity manageable for development

**Cons:**
- Still requires integration work between components
- Two technical codebases to maintain (Pterodactyl + custom)
- Version updates of Pterodactyl must be manually synced with custom changes
- API contract changes in Pterodactyl can break custom integrations
- Licensing complexity with contribution to third-party project

**Reason for Selection Rejection by Author:** Multiple codebases increase maintenance burden and complexity. Custom infrastructure approach is cleaner for open-source focused project.
