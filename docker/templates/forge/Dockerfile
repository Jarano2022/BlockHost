# Forge Minecraft Server Dockerfile
# Supports Forge modpacks

ARG JAVA_VERSION=21
FROM eclipse-temurin:${JAVA_VERSION}-jdk

LABEL maintainer="EMG-Platform"
LABEL description="Forge Minecraft Server"

# Set environment variables
ENV SERVER_NAME="Forge"
ENV SERVER_PORT=25565
ENV MEMORY=2G
ENV VERSION=1.21.4
ENV LOADER_VERSION=
ENV EULA=false
ENV SERVER_TYPE=FORGE

# Install required packages
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    jq \
    && rm -rf /var/lib/apt/lists/*

# Create server directory
WORKDIR /data

# Download and run Minecraft Forge server
COPY common/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

ENTRYPOINT ["/entrypoint.sh"]

# Expose ports
EXPOSE 25565/tcp
EXPOSE 19132/udp
EXPOSE 25575/tcp

# Volume mounts for persistence
VOLUME ["/data"]
VOLUME ["/mods"]
VOLUME ["/plugins"]
