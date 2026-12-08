# Blockhost

Self-hosted Minecraft server management with a web panel and Docker-based server containers.

## Run the development stack

Requirements: Docker Engine and the Docker Compose plugin.

1. Copy `.env.example` to `.env` and set your own `POSTGRES_PASSWORD` and `JWT_SECRET`. To browse CurseForge mods, also set `CURSEFORGE_API_KEY` in single quotes (for example, `CURSEFORGE_API_KEY='$2a$10$YOUR_KEY'`) so Compose preserves its `$` characters. Modrinth works without a key.
2. Run `npm run dev` from this directory.
3. Open <http://localhost:5173>.

Compose starts the web panel, API, PostgreSQL, and Redis. The API applies Prisma migrations before it starts. PostgreSQL and Redis stay on the internal Docker network; PostgreSQL data persists in the `postgres-data` volume.

The API mounts `/var/run/docker.sock` so it can build Minecraft images from the template directories in this project and start server containers with the host Docker Engine. Keep the Docker socket mount restricted to a trusted, self-hosted environment.

The default PostgreSQL password in Compose is for local development only. Set a private value in `.env` before using this stack beyond local development.
