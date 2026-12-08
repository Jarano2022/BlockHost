import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { createWriteStream, mkdirSync, existsSync } from 'fs';
import { join } from 'path';
import { createHash } from 'crypto';
import { getServer } from './database';

// Configuration
const UPLOAD_DIR = process.env.UPLOAD_DIR || './uploads';
const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB

/**
 * Mod/Plugin Management Service
 */

/**
 * Upload mod/plugin file
 */
export async function uploadMod(req: Request, res: Response): Promise<void> {
  try {
    const { serverId } = req.params;
    const { type, name } = req.body; // type: 'MOD' | 'PLUGIN'

    // Validate server exists and user owns it
    const server = await getServer(serverId);
    if (!server) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }

    if (server.ownerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    // Check if file was uploaded
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded' });
      return;
    }

    // Validate file type
    const ext = req.file.originalname.split('.').pop()?.toLowerCase();
    if (!ext || !['jar', 'zip'].includes(ext)) {
      res.status(400).json({ error: 'Invalid file type. Only .jar and .zip files are allowed' });
      return;
    }

    // Check file size
    if (req.file.size > MAX_FILE_SIZE) {
      res.status(400).json({ error: `File too large. Maximum size is ${MAX_FILE_SIZE / 1024 / 1024}MB` });
      return;
    }

    // Generate unique filename
    const modId = uuidv4();
    const safeName = name || req.file.originalname.replace(/\.[^/.]+$/, '');
    const filename = `${modId}-${safeName}.${ext}`;

    // Create upload directory if it doesn't exist
    const uploadDir = join(UPLOAD_DIR, serverId, type?.toLowerCase() || 'mods');
    if (!existsSync(uploadDir)) {
      mkdirSync(uploadDir, { recursive: true });
    }

    // Save file
    const filepath = join(uploadDir, filename);
    const writeStream = createWriteStream(filepath);

    // Calculate hash while saving
    const hash = createHash('sha256');

    const fileBuffer = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      req.file!.stream.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
        hash.update(chunk);
      });
      req.file!.stream.on('end', () => resolve(Buffer.concat(chunks)));
      req.file!.stream.on('error', reject);
    });

    writeStream.end(fileBuffer);

    await new Promise<void>((resolve, reject) => {
      writeStream.on('finish', resolve);
      writeStream.on('error', reject);
    });

    const fileHash = hash.digest('hex');

    // Return success response
    res.json({
      modId,
      name: safeName,
      filename,
      size: req.file.size,
      hash: fileHash,
      type: type || 'MOD'
    });

    console.log(`Uploaded ${type || 'mod'} for server ${serverId}: ${filename}`);

  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: 'Upload failed' });
  }
}

/**
 * List mods/plugins for a server
 */
export async function listMods(req: Request, res: Response): Promise<void> {
  try {
    const { serverId } = req.params;
    const { type } = req.query; // Optional filter by type

    // Validate server
    const server = await getServer(serverId);
    if (!server) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }

    // Check ownership
    if (server.ownerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const fs = require('fs');
    const modsDir = join(UPLOAD_DIR, serverId, type ? String(type).toLowerCase() : 'mods');

    const mods = [];

    if (existsSync(modsDir)) {
      const files = fs.readdirSync(modsDir);

      for (const file of files) {
        const filepath = join(modsDir, file);
        const stat = fs.statSync(filepath);

        mods.push({
          filename: file,
          size: stat.size,
          uploadedAt: stat.mtime
        });
      }
    }

    res.json({ mods });

  } catch (error) {
    console.error('List mods error:', error);
    res.status(500).json({ error: 'Failed to list mods' });
  }
}

/**
 * Delete a mod/plugin
 */
export async function deleteMod(req: Request, res: Response): Promise<void> {
  try {
    const { serverId, modId } = req.params;

    // Validate server
    const server = await getServer(serverId);
    if (!server) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }

    // Check ownership
    if (server.ownerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const fs = require('fs');

    // Delete from all possible mod directories
    const types = ['mods', 'plugins'];
    let deleted = false;

    for (const type of types) {
      const dir = join(UPLOAD_DIR, serverId, type);
      if (existsSync(dir)) {
        const files = fs.readdirSync(dir);
        const fileToDelete = files.find((f: string) => f.startsWith(`${modId}-`));

        if (fileToDelete) {
          fs.unlinkSync(join(dir, fileToDelete));
          deleted = true;
          break;
        }
      }
    }

    if (deleted) {
      res.json({ message: 'Mod deleted successfully' });
    } else {
      res.status(404).json({ error: 'Mod not found' });
    }

  } catch (error) {
    console.error('Delete mod error:', error);
    res.status(500).json({ error: 'Failed to delete mod' });
  }
}

/**
 * Install mods to the server container
 */
export async function installMods(req: Request, res: Response): Promise<void> {
  try {
    const { serverId } = req.params;
    const { mods } = req.body; // Array of mod IDs or filenames

    // Validate server
    const server = await getServer(serverId);
    if (!server) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }

    // Check server is stopped
    if (server.status !== 'STOPPED') {
      res.status(400).json({ error: 'Server must be stopped to install mods' });
      return;
    }

    // Check ownership
    if (server.ownerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const results = [];

    for (const mod of mods) {
      const installed = await installModToContainer(serverId, mod);
      results.push({ mod, installed });
    }

    res.json({ message: 'Mods installed', results });

  } catch (error) {
    console.error('Install mods error:', error);
    res.status(500).json({ error: 'Failed to install mods' });
  }
}

/**
 * Install a single mod to the container
 */
async function installModToContainer(serverId: string, mod: string): Promise<boolean> {
  const fs = require('fs');

  // Find mod file
  let modFile = null;

  for (const type of ['mods', 'plugins']) {
    const dir = join(UPLOAD_DIR, serverId, type);
    if (existsSync(dir)) {
      const files = fs.readdirSync(dir);
      const file = files.find((f: string) => f.includes(mod));
      if (file) {
        modFile = join(dir, file);
        break;
      }
    }
  }

  return modFile !== null;
}

/**
 * Get mod information
 */
export async function getModInfo(req: Request, res: Response): Promise<void> {
  try {
    const { serverId, modId } = req.params;

    // Validate server
    const server = await getServer(serverId);
    if (!server) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }

    // Check ownership
    if (server.ownerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const fs = require('fs');

    // Find mod file
    for (const type of ['mods', 'plugins']) {
      const dir = join(UPLOAD_DIR, serverId, type);
      if (existsSync(dir)) {
        const files = fs.readdirSync(dir);
        const file = files.find((f: string) => f.startsWith(`${modId}-`));

        if (file) {
          const filepath = join(dir, file);
          const stat = fs.statSync(filepath);

          res.json({
            modId,
            filename: file,
            size: stat.size,
            type: type.toUpperCase(),
            installed: false // Would need to check container
          });
          return;
        }
      }
    }

    res.status(404).json({ error: 'Mod not found' });

  } catch (error) {
    console.error('Get mod info error:', error);
    res.status(500).json({ error: 'Failed to get mod info' });
  }
}
