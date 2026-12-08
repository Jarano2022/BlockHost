import { PrismaClient } from '@prisma/client';
import { ServerStatus } from '../types';

const prisma = new PrismaClient();

/**
 * Create a new server record
 */
export async function createServer(data: {
  id: string;
  name: string;
  template: string;
  javaVersion: string;
  ownerId: string;
}) {
  return prisma.server.create({
    data: {
      id: data.id,
      name: data.name,
      template: data.template as any,
      javaVersion: data.javaVersion as any,
      status: 'PENDING',
      cpuLimit: 1.0,
      ramLimit: 1024,
      ownerId: data.ownerId
    }
  });
}

/**
 * Get server by ID
 */
export async function getServer(id: string) {
  return prisma.server.findUnique({
    where: { id },
    include: { mods: true }
  });
}

/**
 * Get servers by owner
 */
export async function getServersByOwner(ownerId: string) {
  return prisma.server.findMany({
    where: { ownerId },
    orderBy: { createdAt: 'desc' }
  });
}

/**
 * Update server status
 */
export async function updateServerStatus(id: string, status: ServerStatus) {
  return prisma.server.update({
    where: { id },
    data: { status }
  });
}

/**
 * Update server details
 */
export async function updateServer(id: string, data: Partial<{
  name: string;
  status: ServerStatus;
  port: number;
  tunnelUrl: string;
  cpuLimit: number;
  ramLimit: number;
}>) {
  return prisma.server.update({
    where: { id },
    data
  });
}

/**
 * Delete server record
 */
export async function deleteServer(id: string) {
  return prisma.server.delete({
    where: { id }
  });
}

/**
 * Get all servers (admin only)
 */
export async function getAllServers() {
  return prisma.server.findMany({
    include: { owner: { select: { email: true, role: true } } },
    orderBy: { createdAt: 'desc' }
  });
}

export { prisma };