import { Router } from 'express';
import { register, login, getProfile } from '../auth/controller';
import { authenticateRequest } from '../auth/jwt';

const router = Router();

/**
 * @route POST /api/auth/register
 * @description Register a new user
 * @access Public
 */
router.post('/register', register);

/**
 * @route POST /api/auth/login
 * @description Login with email and password
 * @access Public
 */
router.post('/login', login);

/**
 * @route GET /api/auth/profile
 * @description Get current user profile
 * @access Private (requires valid JWT token)
 */
router.get('/profile', authenticateRequest, getProfile);

export default router;