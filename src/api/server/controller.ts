import { Request, Response } from 'express';
import { JavaVersion, Status, Template } from '@prisma/client';
import { prisma } from '../db';
import { DockerManager } from './docker';
import { JavaServerTemplate, versionCatalog } from './version-catalog';

const dockerManager = new DockerManager();
const MIN_SERVER_PORT = 25565;
const MAX_SERVER_PORT = 65535;

async function findAvailablePort(): Promise<number> {
  const rows = await prisma.server.findMany({
    where: { port: { not: null } },
    select: { port: true }
  });
  const occupied = new Set(rows.map(({ port }) => port).filter((port): port is number => port !== null));
  for (let port = MIN_SERVER_PORT; port <= MAX_SERVER_PORT; port += 1) {
    if (!occupied.has(port)) return port;
  }
  throw new Error('No server ports are available.');
}

export const getAvailablePort = async (_req: Request, res: Response): Promise<void> => {
  try {
    res.json({ port: await findAvailablePort() });
  } catch (error) {
    console.error('Failed to find an available server port:', error);
    res.status(503).json({ error: 'No server ports are available.' });
  }
};

function makeDataDirectory(name: string, serverId: string): string {
  const slug = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  return `${slug || 'minecraft-server'}-${serverId.slice(0, 8)}`;
}

function javaVersionForMinecraft(version: string): JavaVersion {
  const [majorText, minorText, patchText] = version.match(/^\d+(?:\.\d+){0,2}/)?.[0].split('.') || [];
  const major = Number(majorText);
  const minor = Number(minorText);
  const patch = Number(patchText || 0);
  if (major >= 26) return 'JAVA_25';
  if (major === 1 && minor < 17) return 'JAVA_8';
  if (major === 1 && (minor < 20 || (minor === 20 && patch < 5))) return 'JAVA_17';
  return 'JAVA_21';
}

export const create = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.userId;
    const { name, template = 'VANILLA', loaderVersion = null, eulaAccepted } = req.body;
    if (eulaAccepted !== true) {
      res.status(400).json({ error: 'You must accept the Minecraft EULA before creating a server.' });
      return;
    }
    const supportedTemplates: JavaServerTemplate[] = ['VANILLA', 'FORGE', 'FABRIC', 'NEOFORGE'];
    if (!supportedTemplates.includes(template as JavaServerTemplate)) {
      res.status(400).json({ error: 'Choose Vanilla, Forge, Fabric, or NeoForge.' });
      return;
    }
    const port = req.body.port === undefined ? await findAvailablePort() : Number(req.body.port);
    if (!Number.isInteger(port) || port < MIN_SERVER_PORT || port > MAX_SERVER_PORT) {
      res.status(400).json({ error: `Choose a port between ${MIN_SERVER_PORT} and ${MAX_SERVER_PORT}.` });
      return;
    }
    if (await prisma.server.findUnique({ where: { port } })) {
      res.status(409).json({ error: `Port ${port} is already assigned to another server.` });
      return;
    }
    const catalog = await versionCatalog.getCatalog();
    const minecraftVersion: string = req.body.minecraftVersion || catalog.latestVersions[template as JavaServerTemplate];
    const versions = await versionCatalog.getLoaderVersions(template as JavaServerTemplate, minecraftVersion);
    if (template !== 'VANILLA' && (!loaderVersion || !versions.versions.includes(loaderVersion))) {
      res.status(400).json({ error: `Choose a valid ${template} version for Minecraft ${minecraftVersion}.` });
      return;
    }
    const selectedJavaVersion = javaVersionForMinecraft(minecraftVersion);
    const server = await prisma.server.create({
      data: {
        name,
        template: template as Template,
        javaVersion: selectedJavaVersion,
        minecraftVersion,
        loaderVersion: template === 'VANILLA' ? null : loaderVersion,
        port,
        eulaAccepted: true,
        status: 'PENDING',
        ownerId: userId
      }
    });

    const dataDirectory = makeDataDirectory(server.name, server.id);
    await prisma.server.update({ where: { id: server.id }, data: { dataDirectory } });
    await dockerManager.startServer({
      serverId: server.id,
      name: server.name,
      template: server.template,
      javaVersion: server.javaVersion,
      minecraftVersion: server.minecraftVersion,
      loaderVersion: server.loaderVersion,
      eulaAccepted: server.eulaAccepted,
      dataDirectory,
      port: server.port!,
      // Leave headroom for the JVM's native memory and the container runtime.
      memory: `${Math.max(512, Math.floor(server.ramLimit * 0.75))}M`,
      cpuLimit: server.cpuLimit,
      ramLimit: server.ramLimit,
      dataVolume: `mc-data-${server.id}`,
      modVolume: `mc-mods-${server.id}`,
      ownerId: server.ownerId
    });

    const updated = await prisma.server.update({
      where: { id: server.id },
      data: { status: 'RUNNING' }
    });
    res.status(201).json({ server: updated });
  } catch (error) {
    console.error('Failed to create server:', error);
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      res.status(409).json({ error: 'That port was assigned to another server. Choose a different port.' });
      return;
    }
    res.status(500).json({ error: 'Failed to create server' });
  }
};

export const getAll = async (req: Request, res: Response): Promise<void> => {
  try {
    const servers = await prisma.server.findMany({
      where: { ownerId: req.user!.userId },
      orderBy: { createdAt: 'desc' }
    });
    const currentServers = await Promise.all(servers.map(async (server) => {
      const runtimeStatus = await dockerManager.getContainerStatus(server.id);
      const status: Status = runtimeStatus === 'running'
        ? 'RUNNING'
        : ['restarting', 'dead'].includes(runtimeStatus)
          ? 'ERROR'
          : 'STOPPED';
      if (server.status !== status) {
        await prisma.server.update({ where: { id: server.id }, data: { status } });
      }
      return { ...server, status };
    }));
    res.json({ servers: currentServers });
  } catch (error) {
    console.error('Failed to get servers:', error);
    res.status(500).json({ error: 'Failed to get servers' });
  }
};

export const getById = async (req: Request, res: Response): Promise<void> => {
  try {
    const server = await prisma.server.findFirst({
      where: { id: req.params.id, ownerId: req.user!.userId }
    });
    if (!server) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }
    const status = await dockerManager.getContainerStatus(server.id);
    const updated = await prisma.server.update({
      where: { id: server.id },
      data: { status: (status === 'running' ? 'RUNNING' : 'STOPPED') as Status }
    });
    res.json({ server: updated });
  } catch (error) {
    console.error('Failed to get server:', error);
    res.status(500).json({ error: 'Failed to get server' });
  }
};

export const update = async (req: Request, res: Response): Promise<void> => {
  try {
    const server = await prisma.server.findFirst({ where: { id: req.params.id, ownerId: req.user!.userId } });
    if (!server) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }
    const data: { name?: string; port?: number; ramLimit?: number; cpuLimit?: number } = {};
    if (req.body.name !== undefined) {
      if (typeof req.body.name !== 'string' || !req.body.name.trim() || req.body.name.trim().length > 40) {
        res.status(400).json({ error: 'Server name must be between 1 and 40 characters.' }); return;
      }
      data.name = req.body.name.trim();
    }
    if (req.body.port !== undefined) {
      const port = Number(req.body.port);
      if (!Number.isInteger(port) || port < MIN_SERVER_PORT || port > MAX_SERVER_PORT) {
        res.status(400).json({ error: `Choose a port between ${MIN_SERVER_PORT} and ${MAX_SERVER_PORT}.` }); return;
      }
      const conflict = await prisma.server.findFirst({ where: { port, id: { not: server.id } }, select: { id: true } });
      if (conflict) { res.status(409).json({ error: `Port ${port} is already assigned to another server.` }); return; }
      data.port = port;
    }
    if (req.body.ramLimit !== undefined) {
      const ram = Number(req.body.ramLimit);
      if (!Number.isInteger(ram) || ram < 512 || ram > 131072) { res.status(400).json({ error: 'RAM must be between 512 and 131072 MB.' }); return; }
      data.ramLimit = ram;
    }
    if (req.body.cpuLimit !== undefined) {
      const cpu = Number(req.body.cpuLimit);
      if (!Number.isFinite(cpu) || cpu < 0.5 || cpu > 64) { res.status(400).json({ error: 'CPU limit must be between 0.5 and 64 cores.' }); return; }
      data.cpuLimit = cpu;
    }
    const updated = await prisma.server.update({ where: { id: server.id }, data });
    const runtimeStatus = await dockerManager.getContainerStatus(server.id);
    if (Object.keys(data).length && ['running', 'restarting'].includes(runtimeStatus)) {
      await dockerManager.recreateServer({
        serverId: updated.id, name: updated.name, template: updated.template,
        javaVersion: updated.javaVersion, minecraftVersion: updated.minecraftVersion,
        loaderVersion: updated.loaderVersion, eulaAccepted: updated.eulaAccepted,
        dataDirectory: updated.dataDirectory || makeDataDirectory(updated.name, updated.id),
        port: updated.port || await findAvailablePort(),
        memory: `${Math.max(512, Math.floor(updated.ramLimit * 0.75))}M`,
        cpuLimit: updated.cpuLimit, ramLimit: updated.ramLimit,
        dataVolume: `mc-data-${updated.id}`, modVolume: `mc-mods-${updated.id}`,
        ownerId: updated.ownerId
      });
    }
    res.json({ server: updated });
  } catch (error) {
    console.error('Failed to update server:', error);
    res.status(500).json({ error: 'Failed to update server' });
  }
};

export const deleteServer = async (req: Request, res: Response): Promise<void> => {
  try {
    const server = await prisma.server.findFirst({
      where: { id: req.params.id, ownerId: req.user!.userId }
    });
    if (!server) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }
    await dockerManager.removeServer(server.id);
    await prisma.server.delete({ where: { id: server.id } });
    res.json({ message: 'Server deleted successfully' });
  } catch (error) {
    console.error('Failed to delete server:', error);
    res.status(500).json({ error: 'Failed to delete server' });
  }
};

export const getStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const server = await prisma.server.findFirst({
      where: { id: req.params.id, ownerId: req.user!.userId },
      select: { id: true }
    });
    if (!server) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }
    res.json({ status: await dockerManager.getContainerStatus(server.id) });
  } catch (error) {
    console.error('Failed to get status:', error);
    res.status(500).json({ error: 'Failed to get status' });
  }
};

export const start = async (req: Request, res: Response): Promise<void> => {
  try {
    const server = await prisma.server.findFirst({
      where: { id: req.params.id, ownerId: req.user!.userId }
    });
    if (!server) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }
    const eulaAccepted = server.eulaAccepted || req.body.eulaAccepted === true;
    if (!eulaAccepted) {
      res.status(400).json({ error: 'Accept the Minecraft EULA before starting this server.' });
      return;
    }
    const dataDirectory = server.dataDirectory || makeDataDirectory(server.name, server.id);
    const javaVersion = javaVersionForMinecraft(server.minecraftVersion);
    const port = server.port ?? await findAvailablePort();
    if (!server.dataDirectory || !server.eulaAccepted || server.javaVersion !== javaVersion || !server.port) {
      await prisma.server.update({
        where: { id: server.id },
        data: { dataDirectory, eulaAccepted: true, javaVersion, port }
      });
    }
    await dockerManager.recreateServer({
      serverId: server.id,
      name: server.name,
      template: server.template,
      javaVersion,
      minecraftVersion: server.minecraftVersion,
      loaderVersion: server.loaderVersion,
      eulaAccepted,
      dataDirectory,
      port,
      memory: `${Math.max(512, Math.floor(server.ramLimit * 0.75))}M`,
      cpuLimit: server.cpuLimit,
      ramLimit: server.ramLimit,
      dataVolume: `mc-data-${server.id}`,
      modVolume: `mc-mods-${server.id}`,
      ownerId: server.ownerId
    });
    const updated = await prisma.server.update({
      where: { id: server.id }, data: { status: 'RUNNING' }
    });
    res.json({ server: updated });
  } catch (error) {
    console.error('Failed to start server:', error);
    res.status(500).json({ error: 'Failed to start server' });
  }
};

export const stop = async (req: Request, res: Response): Promise<void> => {
  try {
    const server = await prisma.server.findFirst({
      where: { id: req.params.id, ownerId: req.user!.userId }
    });
    if (!server) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }
    await dockerManager.stopServer(server.id);
    const updated = await prisma.server.update({
      where: { id: server.id }, data: { status: 'STOPPED' }
    });
    res.json({ server: updated });
  } catch (error) {
    console.error('Failed to stop server:', error);
    res.status(500).json({ error: 'Failed to stop server' });
  }
};
