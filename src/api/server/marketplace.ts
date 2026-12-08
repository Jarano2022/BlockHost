import { Request, Response } from 'express';
import axios from 'axios';
import { mkdir, realpath, writeFile } from 'fs/promises';
import path from 'path';
import { prisma } from '../db';

const MODRINTH = 'https://api.modrinth.com/v2';
const CURSEFORGE = 'https://api.curseforge.com/v1';
const GAME_ID = 432;
const CURSEFORGE_MOD_LOADERS: Record<string, number> = { FORGE: 1, FABRIC: 4, NEOFORGE: 6 };

async function ownedModServer(serverId: string, userId: string) {
  return prisma.server.findFirst({ where: { id: serverId, ownerId: userId } });
}

function safeFilename(filename: string): string {
  const value = path.basename(filename).replace(/[\x00-\x1f]/g, '').replace(/[^a-zA-Z0-9._ -]/g, '_').trim();
  if (!value || value.startsWith('.') || !value.toLowerCase().endsWith('.jar')) throw new Error('El archivo del mod no es un .jar válido.');
  return value.slice(0, 180);
}

async function modDirectory(server: NonNullable<Awaited<ReturnType<typeof ownedModServer>>>): Promise<string> {
  const folderName = server.dataDirectory || server.id;
  if (path.basename(folderName) !== folderName || folderName === '.' || folderName === '..') throw new Error('Ruta de datos no válida.');
  const root = path.resolve(__dirname, '../../../servers', folderName);
  await mkdir(path.join(root, 'mods'), { recursive: true });
  const [serverBase, realRoot, mods] = await Promise.all([
    realpath(path.resolve(__dirname, '../../../servers')),
    realpath(root),
    realpath(path.join(root, 'mods'))
  ]);
  if (!realRoot.startsWith(`${serverBase}${path.sep}`) || !mods.startsWith(`${realRoot}${path.sep}`)) throw new Error('Ruta de mods no válida.');
  return mods;
}

function requireModdedServer(server: NonNullable<Awaited<ReturnType<typeof ownedModServer>>>): string {
  if (!CURSEFORGE_MOD_LOADERS[server.template]) throw new Error('Este servidor necesita Forge, NeoForge o Fabric para instalar mods.');
  return server.template.toLowerCase();
}

export async function searchMods(req: Request, res: Response): Promise<void> {
  const provider = String(req.query.provider || 'modrinth').toLowerCase();
  try {
    const server = await ownedModServer(String(req.query.serverId || ''), req.user!.userId);
    if (!server) { res.status(404).json({ error: 'Servidor no encontrado.' }); return; }
    const loader = requireModdedServer(server);
    const query = String(req.query.query || '').trim().slice(0, 100);
    if (!query) { res.json({ results: [] }); return; }
    if (provider === 'modrinth') {
      const facets = [['project_type:mod'], [`versions:${server.minecraftVersion}`], [`categories:${loader}`], ['environment:client_and_server', 'environment:server_only', 'environment:dedicated_server_only']];
      const response = await axios.get(`${MODRINTH}/search`, { params: { query, limit: 20, index: 'downloads', facets: JSON.stringify(facets) }, headers: { 'User-Agent': 'Blockhost/1.0 (server-mod-browser)' }, timeout: 12000 });
      const results = (response.data.hits || []).map((item: any) => ({
        provider, projectId: item.project_id, fileId: item.latest_version, title: item.title,
        description: item.description, downloads: item.downloads, icon: item.icon_url,
        projectUrl: `https://modrinth.com/mod/${item.slug}`
      }));
      res.json({ results }); return;
    }

    if (provider === 'curseforge') {
      const apiKey = process.env.CURSEFORGE_API_KEY;
      if (!apiKey) { res.status(503).json({ error: 'CurseForge no está configurado. Añade CURSEFORGE_API_KEY al .env y reinicia la API.' }); return; }
      const response = await axios.get(`${CURSEFORGE}/mods/search`, {
        params: { gameId: GAME_ID, classId: 6, searchFilter: query, gameVersion: server.minecraftVersion, modLoaderType: CURSEFORGE_MOD_LOADERS[server.template], pageSize: 20, sortField: 6, sortOrder: 'desc' },
        headers: { 'x-api-key': apiKey }, timeout: 12000
      });
      const results = (response.data.data || []).map((item: any) => {
        const file = (item.latestFilesIndexes || []).find((entry: any) => entry.gameVersion === server.minecraftVersion && entry.modLoader === CURSEFORGE_MOD_LOADERS[server.template])
          || (item.latestFilesIndexes || []).find((entry: any) => entry.gameVersion === server.minecraftVersion);
        return { provider, projectId: String(item.id), fileId: file ? String(file.fileId) : '', title: item.name, description: item.summary, downloads: item.downloadCount, icon: item.logo?.thumbnailUrl || '', projectUrl: item.links?.websiteUrl || '' };
      }).filter((item: any) => item.fileId);
      res.json({ results }); return;
    }
    res.status(400).json({ error: 'Proveedor no compatible.' });
  } catch (error) {
    console.error('Mod search failed:', axios.isAxiosError(error)
      ? { status: error.response?.status, code: error.code }
      : error instanceof Error ? error.message : 'Unknown error');
    if (provider === 'curseforge' && axios.isAxiosError(error) && error.response) {
      const status = error.response.status;
      const message = status === 401 || status === 403
        ? `CurseForge rechazó la clave o sus permisos (HTTP ${status}). Comprueba la clave de organización y vuelve a crear el contenedor API.`
        : status === 429
          ? 'CurseForge ha limitado las búsquedas temporalmente. Espera un momento y vuelve a intentarlo.'
          : `CurseForge respondió con HTTP ${status}.`;
      res.status(502).json({ error: message }); return;
    }
    res.status(502).json({ error: 'No se pudo buscar en el catálogo de mods.' });
  }
}

export async function installMod(req: Request, res: Response): Promise<void> {
  try {
    const { serverId, provider, projectId, fileId } = req.body as { serverId: string; provider: string; projectId: string; fileId?: string };
    const server = await ownedModServer(String(serverId || ''), req.user!.userId);
    if (!server) { res.status(404).json({ error: 'Servidor no encontrado.' }); return; }
    if (typeof projectId !== 'string' || !projectId.trim() || projectId.length > 100) { res.status(400).json({ error: 'Proyecto de mod no válido.' }); return; }
    const loader = requireModdedServer(server);
    let filename = '';
    let bytes: Buffer;
    if (provider === 'modrinth') {
      const versions = await axios.get(`${MODRINTH}/project/${encodeURIComponent(projectId)}/version`, {
        params: { game_versions: JSON.stringify([server.minecraftVersion]), loaders: JSON.stringify([loader]) },
        headers: { 'User-Agent': 'Blockhost/1.0 (server-mod-browser)' }, timeout: 12000
      });
      const version = versions.data?.[0];
      const file = version?.files?.find((candidate: any) => candidate.primary) || version?.files?.[0];
      if (!file?.url || !file?.filename) { res.status(404).json({ error: 'No hay una versión compatible para este servidor.' }); return; }
      filename = safeFilename(file.filename);
      const url = new URL(file.url);
      if (url.protocol !== 'https:' || !(url.hostname === 'modrinth.com' || url.hostname.endsWith('.modrinth.com'))) throw new Error('Dirección de descarga de Modrinth no válida.');
      const download = await axios.get<ArrayBuffer>(url.toString(), { responseType: 'arraybuffer', timeout: 30000, maxContentLength: 100 * 1024 * 1024 });
      bytes = Buffer.from(download.data);
    } else if (provider === 'curseforge') {
      const apiKey = process.env.CURSEFORGE_API_KEY;
      if (!apiKey) { res.status(503).json({ error: 'CurseForge no está configurado. Añade CURSEFORGE_API_KEY al .env.' }); return; }
      if (!/^\d+$/.test(String(projectId)) || !/^\d+$/.test(String(fileId))) { res.status(400).json({ error: 'Versión de CurseForge no válida.' }); return; }
      const response = await axios.get(`${CURSEFORGE}/mods/${projectId}/files/${fileId}`, { headers: { 'x-api-key': apiKey }, timeout: 12000 });
      const file = response.data.data;
      if (!file?.downloadUrl || !file?.fileName) { res.status(404).json({ error: 'CurseForge no ofrece una descarga directa para este archivo.' }); return; }
      filename = safeFilename(file.fileName);
      const url = new URL(file.downloadUrl);
      if (url.protocol !== 'https:' || !(url.hostname === 'forgecdn.net' || url.hostname.endsWith('.forgecdn.net'))) throw new Error('Dirección de descarga de CurseForge no válida.');
      const download = await axios.get<ArrayBuffer>(url.toString(), { responseType: 'arraybuffer', timeout: 30000, maxContentLength: 100 * 1024 * 1024 });
      bytes = Buffer.from(download.data);
    } else { res.status(400).json({ error: 'Proveedor no compatible.' }); return; }

    const directory = await modDirectory(server);
    const target = path.join(directory, filename);
    await writeFile(target, bytes!, { flag: 'wx' });
    res.status(201).json({ installed: true, filename });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') { res.status(409).json({ error: 'Ese mod ya está instalado.' }); return; }
    console.error('Mod installation failed:', axios.isAxiosError(error)
      ? { status: error.response?.status, code: error.code }
      : error instanceof Error ? error.message : 'Unknown error');
    if (req.body?.provider === 'curseforge' && axios.isAxiosError(error) && error.response) {
      const status = error.response.status;
      res.status(502).json({ error: status === 401 || status === 403
        ? `CurseForge rechazó la clave o sus permisos (HTTP ${status}). Comprueba la clave de organización y vuelve a crear el contenedor API.`
        : status === 429 ? 'CurseForge ha limitado las descargas temporalmente.' : `CurseForge respondió con HTTP ${status}.` }); return;
    }
    res.status(502).json({ error: error instanceof Error ? error.message : 'No se pudo instalar el mod.' });
  }
}
