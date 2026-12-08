# Repository Guidelines

## Project Structure

- `src/api/` contains the Express API, authentication, server lifecycle, Docker integration, and Socket.IO terminal.
- `src/web/` contains the React/Vite dashboard, API client, and styles.
- `src/worker/` and `src/tunnel/` hold background-task and tunnel code.
- `prisma/schema.prisma` and `prisma/migrations/` define the PostgreSQL data model and its migration history.
- `docker/templates/` contains Dockerfiles and entrypoints for Minecraft server types. `servers/` stores editable server data on the host.
- `docs/` contains design notes. Jest is configured, but no test files are currently present.

## Development and Build Commands

- `npm run dev` starts the Docker Compose development stack (web, API, PostgreSQL, and Redis); open `http://localhost:5173`.
- `npm run dev:local` runs the API and web processes on the host; provide reachable database and Redis services in `.env`.
- `npm run build:web` creates the production web bundle in `src/web/dist/`.
- `npm test` runs Jest; add tests alongside code using `*.test.ts` or `*.test.tsx` naming.
- `npm run typecheck` runs the root TypeScript check. `npm run prisma:generate` regenerates Prisma Client; use `npm run prisma:migrate` for local schema changes.

## Code Style and Naming

Use TypeScript with strict checks and two-space indentation. Follow nearby patterns: camelCase for functions and variables, PascalCase for React components and types, and uppercase names for constants. Keep API routes thin and put server lifecycle logic in `src/api/server/`. Name new Prisma migrations with a timestamped, descriptive directory. There is no format script; review formatting and lint output before committing. `npm run lint` runs ESLint with `--fix` and may modify files.

## Testing Changes

Run `npm run build:web` for web changes and `npm run typecheck` for TypeScript changes. For API or schema changes, run the development stack and verify the affected flow; migrations must apply with `npx prisma migrate deploy` in Docker. Add focused Jest coverage when introducing testable behavior; no coverage threshold is configured.

## Commits and Pull Requests

No repository commit history is available to establish an existing convention. Use short imperative messages, preferably scoped, such as `feat(api): reserve server ports`. Pull requests should explain behavior changes, list validation commands, include screenshots for UI changes, and call out Prisma migrations or Docker configuration changes.

## Configuration and Safety

Keep secrets in `.env`; never commit credentials. The API has access to the Docker socket, and Minecraft containers use host networking, so limit this stack to trusted environments and reserve a distinct host port for each server.
