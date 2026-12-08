import { Server as SocketIOServer, Socket } from 'socket.io';
import { DockerManager } from '../server/docker';
import { createDockerClient } from '../docker-client';
import { verifyToken } from '../auth/jwt';
import { prisma } from '../db';

const docker = createDockerClient();
const dockerManager = new DockerManager();

interface TerminalSession {
  serverId: string;
  stream: NodeJS.ReadWriteStream;
}

type AuthenticatedSocket = Socket & {
  data: Socket['data'] & { terminalSession?: TerminalSession; userId?: string; role?: string };
};

export class TerminalProxy {
  constructor(private readonly io: SocketIOServer) {
    this.authenticateSockets();
    this.setupHandlers();
  }

  private authenticateSockets(): void {
    this.io.use((socket, next) => {
      const token = socket.handshake.auth?.token;
      const user = typeof token === 'string' ? verifyToken(token) : null;
      if (!user) {
        next(new Error('Unauthorized'));
        return;
      }
      socket.data.userId = user.userId;
      socket.data.role = user.role;
      next();
    });
  }

  private setupHandlers(): void {
    this.io.on('connection', (rawSocket) => {
      const socket = rawSocket as AuthenticatedSocket;

      socket.on('terminal:connect', async (data: { serverId: string }) => {
        await this.handleConnect(socket, data?.serverId);
      });

      socket.on('terminal:exec', (data: { command: string }) => {
        this.handleCommand(socket, data?.command);
      });

      socket.on('disconnect', () => this.closeSession(socket));
    });
  }

  private async handleConnect(socket: AuthenticatedSocket, serverId: string): Promise<void> {
    if (!serverId) {
      socket.emit('terminal:error', { message: 'Server ID is required.' });
      return;
    }

    try {
      const server = await prisma.server.findFirst({
        where: {
          id: serverId,
          ...(socket.data.role === 'ADMIN' ? {} : { ownerId: socket.data.userId })
        },
        select: { id: true }
      });
      if (!server) {
        socket.emit('terminal:error', { message: 'Server not found or access denied.' });
        return;
      }

      const status = await dockerManager.getContainerStatus(serverId);
      if (status !== 'running') {
        socket.emit('terminal:error', { message: `Server is not running (status: ${status}).` });
        return;
      }

      this.closeSession(socket);
      const container = docker.getContainer(`mc-${serverId}`);
      const stream = await container.attach({
        logs: true,
        stream: true,
        stdin: true,
        stdout: true,
        stderr: true
      });

      socket.data.terminalSession = { serverId, stream };
      stream.on('data', (chunk: Buffer) => socket.emit('terminal:output', chunk.toString()));
      stream.on('error', (error: Error) => {
        socket.emit('terminal:error', { message: error.message });
      });
      socket.emit('terminal:ready');
    } catch (error) {
      console.error(`Terminal connection failed for ${serverId}:`, error);
      socket.emit('terminal:error', {
        message: error instanceof Error ? error.message : 'Failed to connect to the server console.'
      });
    }
  }

  private handleCommand(socket: AuthenticatedSocket, command: string): void {
    const session = socket.data.terminalSession;
    if (!session) {
      socket.emit('terminal:error', { message: 'Connect to a running server first.' });
      return;
    }
    if (typeof command !== 'string' || command.length === 0 || command.length > 2048) {
      socket.emit('terminal:error', { message: 'Command must be between 1 and 2048 characters.' });
      return;
    }
    session.stream.write(`${command}\n`);
  }

  private closeSession(socket: AuthenticatedSocket): void {
    const session = socket.data.terminalSession;
    if (session) {
      session.stream.destroy();
      delete socket.data.terminalSession;
    }
  }
}

export function initializeSocketIO(io: SocketIOServer): TerminalProxy {
  return new TerminalProxy(io);
}
