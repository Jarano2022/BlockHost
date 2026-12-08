import { Router } from 'express';
import { authenticateRequest } from '../auth/jwt';
import { prisma } from '../db';

const router = Router();

// Terminal input/output is handled over Socket.IO. This endpoint confirms that
// the authenticated user can access the requested server before connecting.
router.get('/:serverId', authenticateRequest, async (req, res) => {
  try {
    const server = await prisma.server.findFirst({
      where: { id: req.params.serverId, ownerId: req.user!.userId },
      select: { id: true, status: true }
    });

    if (!server) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }

    res.json({ serverId: server.id, status: server.status, transport: 'socket.io' });
  } catch (error) {
    console.error('Failed to check terminal access:', error);
    res.status(500).json({ error: 'Failed to check terminal access' });
  }
});

export default router;
