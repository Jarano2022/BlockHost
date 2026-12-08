ARG JAVA_VERSION=21
FROM eclipse-temurin:${JAVA_VERSION}-jdk

LABEL maintainer="Blockhost"
LABEL description="Fabric Minecraft Java Edition Server"

ENV SERVER_NAME="Fabric"
ENV SERVER_PORT=25565
ENV MEMORY=1G
ENV VERSION=LATEST
ENV LOADER_VERSION=
ENV SERVER_TYPE=FABRIC
ENV EULA=false

RUN apt-get update && apt-get install -y --no-install-recommends curl jq \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /data
COPY common/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 25565/tcp
VOLUME ["/data", "/mods", "/plugins"]
ENTRYPOINT ["/entrypoint.sh"]
