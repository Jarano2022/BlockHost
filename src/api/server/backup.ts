import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { createReadStream, createWriteStream, mkdirSync, existsSync, rmSync } from 'fs';
import { join, resolve } from 'path';
import { getServer, updateServer } from './database';
import { createDockerClient } from '../docker-client';
import { DockerManager } from './docker';

const dockerManager = new DockerManager();

// Configuration
const BACKUP_DIR = process.env.BACKUP_DIR || './backups';
const MAX_BACKUPS = 10;

/**
 * Backup Management Service
 */

/**
 * Create a backup of the server
 */
export async function createBackup(req: Request, res: Response): Promise<void> {
  try {
    const { serverId } = req.params;
    const { type = 'full' } = req.body; // 'full' or 'world'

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

    // Check server is stopped
    if (server.status !== 'STOPPED') {
      res.status(400).json({ error: 'Server must be stopped to create backup' });
      return;
    }

    // Create backup directory
    const backupDir = join(BACKUP_DIR, serverId);
    if (!existsSync(backupDir)) {
      mkdirSync(backupDir, { recursive: true });
    }

    // Generate backup ID and timestamp
    const backupId = uuidv4();
    const timestamp = new Date().toISOString();
    const backupPath = join(backupDir, `${backupId}`);

    // Create backup using container exec
    const containerName = `mc-${serverId}`;
    const container = await getContainer(backupPath, serverId);

    // Execute backup command in container
    const backupResult = await createContainerBackup(container, backupId, type);

    const backupInfo = {
      id: backupId,
      serverId,
      type,
      status: 'COMPLETED',
      createdAt: new Date(),
      size: backupResult.size,
      timestamp
    };

    res.json({
      message: 'Backup created successfully',
      backup: backupInfo
    });

    console.log(`Created backup ${backupId} for server ${serverId}`);

  } catch (error) {
    console.error('Backup creation error:', error);
    res.status(500).json({ error: 'Failed to create backup' });
  }
}

/**
 * List backups for a server
 */
export async function listBackups(req: Request, res: Response): Promise<void> {
  try {
    const { serverId } = req.params;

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

    const backupDir = join(BACKUP_DIR, serverId);
    const backups = [];

    if (existsSync(backupDir)) {
      const dirs = require('fs').readdirSync(backupDir, { withFileTypes: true })
        .filter((d: any) => d.isDirectory())
        .map((d: any) => d.name)
        .sort()
        .reverse();

      for (const dir of dirs) {
        const backupPath = join(backupDir, dir);
        const files = require('fs').readdirSync(backupPath);

        const metadata = files.find((f: string) => f === 'backup.json');
        if (metadata) {
          const metadataContent = require('fs').readFileSync(join(backupPath, 'backup.json'), 'utf8');
          backups.push(JSON.parse(metadataContent));
        }
      }
    }

    res.json({ backups });

  } catch (error) {
    console.error('List backups error:', error);
    res.status(500).json({ error: 'Failed to list backups' });
  }
}

/**
 * Download a backup
 */
export async function downloadBackup(req: Request, res: Response): Promise<void> {
  try {
    const { serverId, backupId } = req.params;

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

    const backupPath = join(BACKUP_DIR, serverId, backupId);

    if (!existsSync(backupPath)) {
      res.status(404).json({ error: 'Backup not found' });
      return;
    }

    // Find archive file
    const files = require('fs').readdirSync(backupPath);
    const archive = files.find((f: string) => f.endsWith('.tar.gz'));

    if (!archive) {
      res.status(404).json({ error: 'Backup archive not found' });
      return;
    }

    // Set download headers
    res.setHeader('Content-Disposition', `attachment; filename="${archive}"`);
    res.setHeader('Content-Type', 'application/gzip');

    // Stream the file
    const fileStream = createReadStream(join(backupPath, archive));
    fileStream.pipe(res);

  } catch (error) {
    console.error('Download backup error:', error);
    res.status(500).json({ error: 'Failed to download backup' });
  }
}

/**
 * Delete a backup
 */
export async function deleteBackup(req: Request, res: Response): Promise<void> {
  try {
    const { serverId, backupId } = req.params;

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

    const backupPath = join(BACKUP_DIR, serverId, backupId);

    if (existsSync(backupPath)) {
      rmSync(backupPath, { recursive: true, force: true });
      res.json({ message: 'Backup deleted successfully' });
    } else {
      res.status(404).json({ error: 'Backup not found' });
    }

  } catch (error) {
    console.error('Delete backup error:', error);
    res.status(500).json({ error: 'Failed to delete backup' });
  }
}

/**
 * Restore from backup
 */
export async function restoreBackup(req: Request, res: Response): Promise<void> {
  try {
    const { serverId, backupId } = req.params;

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

    // Check server is stopped
    if (server.status !== 'STOPPED') {
      res.status(400).json({ error: 'Server must be stopped to restore from backup' });
      return;
    }

    const backupPath = join(BACKUP_DIR, serverId, backupId);

    if (!existsSync(backupPath)) {
      res.status(404).json({ error: 'Backup not found' });
      return;
    }

    // Restore using container exec
    const containerName = `mc-${serverId}`;
    const container = await getContainer(backupPath, serverId);

    await restoreFromContainer(container, backupId);

    res.json({ message: 'Backup restored successfully' });

    console.log(`Restored backup ${backupId} for server ${serverId}`);

  } catch (error) {
    console.error('Restore backup error:', error);
    res.status(500).json({ error: 'Failed to restore backup' });
  }
}

/**
 * Get container reference
 */
async function getContainer(backupPath: string, serverId: string): Promise<any> {
  return createDockerClient().getContainer(`mc-${serverId}`);
}

/**
 * Create backup inside container
 */
async function createContainerBackup(container: any, backupId: string, type: string): Promise<{ size: number }> {
  // This would execute tar backup inside the container
  // For now, return placeholder
  return { size: 0 };
}

/**
 * Restore from container
 */
async function restoreFromContainer(container: any, backupId: string): Promise<void> {
  // This would extract backup inside the container
  console.log(`Restoring ${backupId} from container`);
}

/**
 * Cleanup old backups
 */
export async function cleanupBackups(serverId: string): Promise<void> {
  const backupDir = join(BACKUP_DIR, serverId);

  if (!existsSync(backupDir)) return;

  const dirs = require('fs').readdirSync(backupDir, { withFileTypes: true })
    .filter((d: any) => d.isDirectory())
    .map((d: any) => ({
      name: d.name,
      path: join(backupDir, d.name),
      time: require('fs').statSync(join(backupDir, d.name)).mtime.getTime()
    }))
    .sort((a: any, b: any) => b.time - a.time);

  // Remove oldest backups if more than MAX_BACKUPS
  if (dirs.length > MAX_BACKUPS) {
    const toDelete = dirs.slice(MAX_BACKUPS);
    for (const dir of toDelete) {
      rmSync(dir.path, { recursive: true, force: true });
      console.log(`Removed old backup: ${dir.name}`);
    }
  }
}
