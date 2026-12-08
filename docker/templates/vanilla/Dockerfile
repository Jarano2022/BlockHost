# Vanilla Minecraft Server Dockerfile
# Uses official Minecraft server JAR

ARG JAVA_VERSION=21
FROM eclipse-temurin:${JAVA_VERSION}-jdk

LABEL maintainer="EMG-Platform"
LABEL description="Vanilla Minecraft Java Edition Server"

# Set environment variables
ENV SERVER_NAME="Vanilla"
ENV SERVER_PORT=25565
ENV MEMORY=1G
ENV EULA=false
ENV VERSION=LATEST
ENV SERVER_TYPE=VANILLA

# Install required packages
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    jq \
    && rm -rf /var/lib/apt/lists/*

# Create server directory
WORKDIR /data

# Download and run Minecraft server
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
