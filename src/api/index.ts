import express from 'express';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';
import winston from 'winston';

import authRoutes from './routes/auth';
import serverRoutes from './routes/server';
import terminalRoutes from './routes/terminal';
import modRoutes from './routes/mods';
import { initializeSocketIO } from './terminal/socket';
import { prisma } from './db';
import { versionCatalog } from './server/version-catalog';

dotenv.config();
versionCatalog.initialize();

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.simple()
    })
  ]
});

const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true
  }
});

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request logging middleware
app.use((req, _res, next) => {
  logger.info(`${req.method} ${req.path}`, {
    ip: req.ip,
    userAgent: req.get('User-Agent')
  });
  next();
});

// Health check endpoint (no auth required)
app.get('/api/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'healthy', database: 'connected', timestamp: new Date().toISOString() });
  } catch (error) {
    logger.warn('Health check failed: database unavailable', {
      error: error instanceof Error ? error.message : 'Unknown database error'
    });
    res.status(503).json({ status: 'unhealthy', database: 'unavailable', timestamp: new Date().toISOString() });
  }
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/servers', serverRoutes);
app.use('/api/terminal', terminalRoutes);
app.use('/api/mods', modRoutes);

// Error handling middleware
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error('Unhandled error', { error: err.message, stack: err.stack });
  res.status(500).json({ error: 'Internal Server Error' });
});

// Initialize Socket.IO for terminal access
initializeSocketIO(io);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  logger.info(`API server listening on port ${PORT}`, { port: PORT, environment: process.env.NODE_ENV });
});

export default app;
export { io };
