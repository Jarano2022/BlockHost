import Docker from 'dockerode';
import { chownSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'fs';
import path from 'path';
import { ServerTemplate } from '../types';
import { createDockerClient } from '../docker-client';
import { ServerContainerConfig, TemplateConfig } from './types';
import { getTemplateConfig } from './template';

const docker = createDockerClient();

/**
 * Docker operations for Minecraft servers
 */
export class DockerManager {
  private readonly serverOperations = new Map<string, Promise<void>>();

  private runServerOperation(serverId: string, operation: () => Promise<void>): Promise<void> {
    const current = this.serverOperations.get(serverId);
    if (current) return current;

    const pending = operation();
    this.serverOperations.set(serverId, pending);
    return pending.finally(() => {
      if (this.serverOperations.get(serverId) === pending) this.serverOperations.delete(serverId);
    });
  }

  /**
   * Create Docker image from template if not exists
   */
  async ensureImage(template: ServerTemplate, javaVersion: ServerContainerConfig['javaVersion']): Promise<void> {
    const config = getTemplateConfig(template);
    const imageName = this.imageName(template, javaVersion);

    try {
      await docker.getImage(imageName).inspect();
    } catch {
      // Image doesn't exist, build it
      await this.buildImage(template, config, javaVersion);
    }
  }

  /**
   * Build Docker image for template
   */
  async buildImage(template: ServerTemplate, config: TemplateConfig, javaVersion: ServerContainerConfig['javaVersion']): Promise<void> {
    const imageName = this.imageName(template, javaVersion);
    const projectRoot = path.resolve(__dirname, '../../../');
    const buildContext = path.resolve(projectRoot, config.buildContext);
    const dockerfilePath = path.resolve(buildContext, config.dockerfile);

    if (!existsSync(dockerfilePath)) {
      throw new Error(`Docker template for ${template} was not found: ${dockerfilePath}`);
    }

    const buildStream = await docker.buildImage({
      context: buildContext,
      src: readdirSync(buildContext).filter((entry) => existsSync(path.join(buildContext, entry)))
    }, {
      t: imageName,
      dockerfile: config.dockerfile,
      buildargs: { JAVA_VERSION: javaVersion.replace('JAVA_', '') }
    });
    await new Promise<void>((resolve, reject) => {
      docker.modem.followProgress(buildStream, (error, output) => {
        if (error) {
          reject(error);
          return;
        }
        const buildError = output.find((entry) => entry.error);
        if (buildError) {
          reject(new Error(buildError.error));
          return;
        }
        resolve();
      });
    });
  }

  /**
   * Start a Minecraft server container
   */
  async startServer(config: ServerContainerConfig): Promise<void> {
    return this.runServerOperation(config.serverId, () => this.startServerInternal(config));
  }

  private async startServerInternal(config: ServerContainerConfig): Promise<void> {
    const imageName = this.imageName(config.template, config.javaVersion);
    const hostUid = process.env.HOST_UID || '1000';
    const hostGid = process.env.HOST_GID || '1000';
    const projectRoot = path.resolve(__dirname, '../../../');
    const hostProjectRoot = process.env.HOST_PROJECT_DIR || projectRoot;
    if (!path.isAbsolute(hostProjectRoot)) {
      throw new Error('HOST_PROJECT_DIR must be an absolute path on the Docker host.');
    }
    const directoryName = path.basename(config.dataDirectory);
    if (directoryName !== config.dataDirectory || !directoryName) {
      throw new Error('Invalid server data directory.');
    }
    const dataDirectory = path.join(hostProjectRoot, 'servers', directoryName);
    const localDirectory = path.join(projectRoot, 'servers', directoryName);
    const modsDirectory = path.join(dataDirectory, 'mods');
    const pluginsDirectory = path.join(dataDirectory, 'plugins');
    const backupsDirectory = path.join(dataDirectory, 'backups');

    mkdirSync(localDirectory, { recursive: true });
    mkdirSync(path.join(localDirectory, 'mods'), { recursive: true });
    mkdirSync(path.join(localDirectory, 'plugins'), { recursive: true });
    mkdirSync(path.join(localDirectory, 'backups'), { recursive: true });
    writeFileSync(path.join(localDirectory, 'server.json'), `${JSON.stringify({
      id: config.serverId,
      name: config.name,
      template: config.template,
      minecraftVersion: config.minecraftVersion,
      dataDirectory: `servers/${directoryName}`
    }, null, 2)}\n`);
    for (const directory of [localDirectory, path.join(localDirectory, 'mods'), path.join(localDirectory, 'plugins'), path.join(localDirectory, 'backups')]) {
      chownSync(directory, Number(hostUid), Number(hostGid));
    }

    // Ensure image exists
    await this.ensureImage(config.template, config.javaVersion);
    await this.migrateLegacyDataVolume(config, dataDirectory, hostUid, hostGid);

    // Create container
    const container = await docker.createContainer({
      Image: imageName,
      name: `mc-${config.serverId}`,
      Env: [
        `SERVER_NAME=${config.name}`,
        `SERVER_PORT=${config.port}`,
        `MEMORY=${config.memory}`,
        `VERSION=${config.minecraftVersion}`,
        `LOADER_VERSION=${config.loaderVersion || ''}`,
        `EULA=${config.eulaAccepted ? 'true' : 'false'}`,
        `TUNNEL_URL=${config.tunnelUrl || ''}`
      ],
      AttachStdin: true,
      AttachStdout: true,
      AttachStderr: true,
      OpenStdin: true,
      StdinOnce: false,
      Tty: true,
      User: `${hostUid}:${hostGid}`,
      HostConfig: {
        Memory: config.ramLimit * 1024 * 1024, // ramLimit is stored in MB
        NanoCpus: Math.floor(config.cpuLimit * 1e9),
        NetworkMode: 'host',
        Binds: [
          `${dataDirectory}:/data`,
          `${modsDirectory}:/mods`,
          `${pluginsDirectory}:/plugins`,
          `${backupsDirectory}:/backups`
        ],
        AutoRemove: false,
        RestartPolicy: {
          Name: 'unless-stopped'
        }
      },
     Labels: {
        'com.mc-platform.server.id': config.serverId,
        'com.mc-platform.owner.id': config.ownerId
      }
    } as Docker.ContainerCreateOptions);

    // Start container
    await container.start();

    console.log(`Started container for server ${config.serverId}`);
  }

  private imageName(template: ServerTemplate, javaVersion: ServerContainerConfig['javaVersion']): string {
    return `mc-server-${template.toLowerCase()}:v3-java${javaVersion.replace('JAVA_', '')}`;
  }

  async recreateServer(config: ServerContainerConfig): Promise<void> {
    return this.runServerOperation(config.serverId, async () => {
      await this.removeServer(config.serverId);
      await this.startServerInternal(config);
    });
  }

  private async migrateLegacyDataVolume(
    config: ServerContainerConfig,
    dataDirectory: string,
    hostUid: string,
    hostGid: string
  ): Promise<void> {
    const localDataDirectory = path.join(path.resolve(__dirname, '../../../'), 'servers', config.dataDirectory);
    const markerPath = path.join(localDataDirectory, '.legacy-volume-migrated');
    if (existsSync(markerPath)) return;

    const volumeName = `mc-data-${config.serverId}`;
    try {
      await docker.getVolume(volumeName).inspect();
    } catch {
      writeFileSync(markerPath, 'No legacy Docker volume existed when this folder was created.\n');
      return;
    }

    const migrator = await docker.createContainer({
      Image: this.imageName(config.template, config.javaVersion),
      Entrypoint: ['/bin/sh', '-c'],
      Cmd: [
        'set -eu; if [ -n "$(ls -A /source 2>/dev/null || true)" ]; then cp -a /source/. /target/; fi; touch /target/.legacy-volume-migrated; chown -R "$HOST_UID:$HOST_GID" /target'
      ],
      Env: [`HOST_UID=${hostUid}`, `HOST_GID=${hostGid}`],
      HostConfig: {
        Binds: [`${volumeName}:/source:ro`, `${dataDirectory}:/target`]
      }
    } as Docker.ContainerCreateOptions);

    try {
      await migrator.start();
      const result = await migrator.wait();
      if (result.StatusCode !== 0) {
        throw new Error(`Could not copy legacy data volume ${volumeName} (exit ${result.StatusCode}).`);
      }
    } finally {
      try { await migrator.remove({ force: true, v: true }); } catch { /* already removed */ }
    }
  }

  /**
   * Stop a Minecraft server container
   */
  async stopServer(serverId: string): Promise<void> {
    const containerName = `mc-${serverId}`;

    const container = await docker.getContainer(containerName);

    // Try graceful stop first
    try {
      await container.stop({ t: 10 });
    } catch {
      // Container may not exist or already stopped
    }

    console.log(`Stopped container for server ${serverId}`);
  }

  /**
   * Restart a Minecraft server container
   */
  async restartServer(serverId: string): Promise<void> {
    const containerName = `mc-${serverId}`;

    try {
      const container = await docker.getContainer(containerName);
      await container.restart({ t: 5 });
    } catch (error) {
      console.error(`Failed to restart server ${serverId}:`, error);
      throw error;
    }
  }

  /**
   * Get container logs
   */
  async getLogs(serverId: string, tail: number = 100): Promise<string> {
    const containerName = `mc-${serverId}`;

    const container = await docker.getContainer(containerName);
    const logStream = await container.logs({
      stdout: true,
      stderr: true,
      tail,
      follow: false
    });

    return logStream.toString();
  }

  /**
   * Get container status
   */
  async getContainerStatus(serverId: string): Promise<string> {
    const containerName = `mc-${serverId}`;

    try {
      const container = await docker.getContainer(containerName);
      const data = await container.inspect();
      // Docker may briefly report "running" between automatic restarts. Treat
      // repeated restarts as a failure so the panel doesn't claim the game is online.
      if (data.State.Status === 'running' && data.RestartCount >= 3) return 'restarting';
      return data.State.Status as string;
    } catch {
      return 'NOT_FOUND';
    }
  }

  /**
   * Execute command in container
   */
  async execInContainer(serverId: string, command: string): Promise<{
    output: string;
    exitCode: number;
  }> {
    const containerName = `mc-${serverId}`;

    const container = await docker.getContainer(containerName);

    const exec = await container.exec({
      Cmd: ['/bin/bash', '-c', command],
      AttachStdout: true,
      AttachStderr: true
    });

    const stream = await exec.start({ hijack: true, stdin: false });

    return new Promise((resolve, reject) => {
      let output = '';
      const timeout = setTimeout(() => {
        resolve({ output, exitCode: 0 });
      }, 10000);

      stream.on('data', (chunk: Buffer) => {
        output += chunk.toString();
      });

      exec.inspect((err, execJSON) => {
        if (err) reject(err);
        clearTimeout(timeout);
        resolve({
          output,
          exitCode: execJSON?.ExitCode || 0
        });
      });
    });
  }

  /**
   * Remove container and volumes
   */
  async removeServer(serverId: string): Promise<void> {
    const containerName = `mc-${serverId}`;

    try {
      const container = await docker.getContainer(containerName);
      await container.remove({ force: true });
    } catch (error) {
      if (!(error instanceof Error && /no such container|not found|no such image/i.test(error.message))) {
        console.error(`Failed to remove container for server ${serverId}:`, error);
      }
    }
  }

  /**
   * Create Docker volumes for server
   */
  async createVolumes(serverId: string): Promise<void> {
    const volumes = [
      `mc-data-${serverId}`,
      `mc-mods-${serverId}`,
      `mc-plugins-${serverId}`,
      `mc-backups-${serverId}`
    ];

    for (const volumeName of volumes) {
      try {
        await docker.createVolume({ Name: volumeName });
      } catch {
        // Volume may already exist
      }
    }
  }

  /**
   * Remove Docker volumes for server
   */
  async removeVolumes(serverId: string): Promise<void> {
    const volumes = [
      `mc-data-${serverId}`,
      `mc-mods-${serverId}`,
      `mc-plugins-${serverId}`,
      `mc-backups-${serverId}`
    ];

    for (const volumeName of volumes) {
      try {
        const volume = docker.getVolume(volumeName);
        await volume.remove();
      } catch (error) {
        // Volume may not exist
      }
    }
  }
}

/**
 * Get template path for Dockerfile
 */
export function getTemplatePath(template: ServerTemplate): string {
  return `/docker/templates/${template.toLowerCase()}/Dockerfile`;
}
