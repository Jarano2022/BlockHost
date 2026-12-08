import { Request, Response } from 'express';
import { constants } from 'fs';
import { spawn } from 'child_process';
import { lstat, mkdir, readFile as readFileAsync, readdir, realpath, rm, writeFile as writeFileAsync } from 'fs/promises';
import path from 'path';
import { prisma } from '../db';

const serversRoot = path.resolve(__dirname, '../../../servers');
const MAX_FILE_BYTES = 1024 * 1024;

async function getServerRoot(req: Request): Promise<{ root: string; port: number | null } | null> {
  const server = await prisma.server.findFirst({
    where: { id: req.params.id, ownerId: req.user!.userId },
    select: { id: true, dataDirectory: true, port: true }
  });
  if (!server) return null;
  const directory = server.dataDirectory || server.id;
  if (path.basename(directory) !== directory || directory === '.' || directory === '..') {
    throw new Error('Invalid server data directory.');
  }
  const root = path.join(serversRoot, directory);
  await mkdir(serversRoot, { recursive: true });
  await mkdir(root, { recursive: true });
  const [serverBase, actualRoot] = await Promise.all([realpath(serversRoot), realpath(root)]);
  if (!actualRoot.startsWith(`${serverBase}${path.sep}`)) throw new Error('Server directory resolves outside the data folder.');
  return { root: actualRoot, port: server.port };
}

async function resolveSafePath(root: string, requestedPath: unknown, allowMissing: boolean): Promise<string> {
  if (typeof requestedPath !== 'string' || requestedPath.length > 500 || requestedPath.includes('\\')) {
    throw new Error('Invalid file path.');
  }
  const segments = requestedPath.split('/').filter(Boolean);
  if (segments.some((part) => part === '.' || part === '..' || part.startsWith('.'))) {
    throw new Error('Hidden files and path traversal are not allowed.');
  }
  const rootReal = await realpath(root);
  let current = rootReal;
  for (const [index, segment] of segments.entries()) {
    current = path.join(current, segment);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink()) throw new Error('Symbolic links cannot be accessed.');
      if (index < segments.length - 1 && !info.isDirectory()) throw new Error('Invalid directory path.');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' && allowMissing) break;
      throw error;
    }
  }
  if (!current.startsWith(`${rootReal}${path.sep}`) && current !== rootReal) throw new Error('Invalid file path.');
  return current;
}

export const listFiles = async (req: Request, res: Response): Promise<void> => {
  try {
    const serverRoot = await getServerRoot(req);
    if (!serverRoot) { res.status(404).json({ error: 'Server not found.' }); return; }
    const directory = await resolveSafePath(serverRoot.root, req.query.path || '', false);
    const entries = await readdir(directory, { withFileTypes: true });
    res.json({ path: String(req.query.path || ''), entries: entries.filter((entry) => !entry.name.startsWith('.')).map((entry) => ({
      name: entry.name, type: entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : 'other'
    })).filter((entry) => entry.type !== 'other').sort((a, b) => a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'directory' ? -1 : 1) });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Could not list files.' });
  }
};

export const readFile = async (req: Request, res: Response): Promise<void> => {
  try {
    const serverRoot = await getServerRoot(req);
    if (!serverRoot) { res.status(404).json({ error: 'Server not found.' }); return; }
    const filePath = await resolveSafePath(serverRoot.root, req.query.path, false);
    const info = await lstat(filePath);
    if (!info.isFile() || info.size > MAX_FILE_BYTES) { res.status(400).json({ error: 'Only files up to 1 MB can be opened.' }); return; }
    const content = await readFileAsync(filePath, 'utf8');
    res.json({ path: String(req.query.path), content });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' && req.query.path === 'server.properties') {
      const serverRoot = await getServerRoot(req);
      res.json({ path: 'server.properties', content: `server-port=${serverRoot?.port || 25565}\nonline-mode=true\n` });
      return;
    }
    res.status(400).json({ error: error instanceof Error ? error.message : 'Could not read file.' });
  }
};

export const writeFile = async (req: Request, res: Response): Promise<void> => {
  try {
    const serverRoot = await getServerRoot(req);
    if (!serverRoot) { res.status(404).json({ error: 'Server not found.' }); return; }
    const filePath = await resolveSafePath(serverRoot.root, req.body.path, true);
    const existing = await lstat(filePath).catch(() => null);
    if (existing && (!existing.isFile() || existing.size > MAX_FILE_BYTES)) { res.status(400).json({ error: 'Only files up to 1 MB can be edited.' }); return; }
    if (typeof req.body.content !== 'string' || Buffer.byteLength(req.body.content, 'utf8') > MAX_FILE_BYTES) {
      res.status(400).json({ error: 'File content must be under 1 MB.' }); return;
    }
    if (!existing) await mkdir(path.dirname(filePath), { recursive: true });
    await writeFileAsync(filePath, req.body.content, { encoding: 'utf8', flag: existing ? 'w' : constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY });
    res.json({ saved: true });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Could not save file.' });
  }
};

export const deleteFile = async (req: Request, res: Response): Promise<void> => {
  try {
    const serverRoot = await getServerRoot(req);
    if (!serverRoot) { res.status(404).json({ error: 'Server not found.' }); return; }
    const filePath = await resolveSafePath(serverRoot.root, req.query.path, false);
    if (filePath === await realpath(serverRoot.root)) { res.status(400).json({ error: 'The server root cannot be deleted.' }); return; }
    await rm(filePath, { recursive: true, force: false });
    res.json({ deleted: true });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Could not delete the file.' });
  }
};

export const uploadFile = async (req: Request, res: Response): Promise<void> => {
  try {
    const serverRoot = await getServerRoot(req);
    if (!serverRoot) { res.status(404).json({ error: 'Server not found.' }); return; }
    if (!req.file) { res.status(400).json({ error: 'Choose a file to upload.' }); return; }
    const folderPath = String(req.body.path || '');
    const directory = await resolveSafePath(serverRoot.root, folderPath, false);
    if (!(await lstat(directory)).isDirectory()) { res.status(400).json({ error: 'Upload destination must be a directory.' }); return; }
    const filename = path.basename(req.file.originalname).replace(/[\x00-\x1f]/g, '').trim();
    if (!filename || filename.startsWith('.')) { res.status(400).json({ error: 'Invalid file name.' }); return; }
    if (path.basename(directory) === 'mods' && path.extname(filename).toLowerCase() !== '.jar') {
      res.status(400).json({ error: 'Only .jar files can be uploaded to the mods directory.' }); return;
    }
    const target = await resolveSafePath(serverRoot.root, [folderPath, filename].filter(Boolean).join('/'), true);
    await writeFileAsync(target, req.file.buffer, { flag: constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY });
    res.status(201).json({ uploaded: true, filename });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    res.status(code === 'EEXIST' ? 409 : 400).json({ error: code === 'EEXIST' ? 'A file with that name already exists.' : error instanceof Error ? error.message : 'Could not upload file.' });
  }
};

export const downloadFile = async (req: Request, res: Response): Promise<void> => {
  try {
    const serverRoot = await getServerRoot(req);
    if (!serverRoot) { res.status(404).json({ error: 'Server not found.' }); return; }
    const requestedPath = String(req.query.path || '');
    const target = await resolveSafePath(serverRoot.root, requestedPath, false);
    const stat = await lstat(target);
    if (stat.isFile()) { res.download(target, path.basename(target)); return; }
    if (!stat.isDirectory() || target === await realpath(serverRoot.root)) { res.status(400).json({ error: 'Choose a file or a subdirectory to download.' }); return; }
    const relativeDirectory = path.relative(serverRoot.root, target);
    const archiveName = `${path.basename(target)}.tar.gz`;
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${archiveName}"`);
    const archive = spawn('tar', ['-czf', '-', '-C', serverRoot.root, relativeDirectory]);
    archive.stdout.pipe(res);
    archive.stderr.on('data', (chunk: Buffer) => console.error('Could not archive server directory:', chunk.toString()));
    archive.on('error', () => { if (!res.headersSent) res.status(500).end('Could not create archive.'); else res.destroy(); });
    archive.on('close', (code) => { if (code !== 0 && !res.destroyed) res.destroy(); });
  } catch (error) {
    if (!res.headersSent) res.status(400).json({ error: error instanceof Error ? error.message : 'Could not download the file.' });
  }
};
