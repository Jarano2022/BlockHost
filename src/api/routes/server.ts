import { Router } from 'express';
import { authenticateRequest } from '../auth/jwt';
import {
  create,
  deleteServer,
  getAvailablePort,
  getAll,
  getById,
  getStatus,
  start,
  stop,
  update
} from '../server/controller';
import { getLoaderVersions, getMinecraftVersionCatalog } from '../server/version-catalog-controller';
import { listFiles, readFile, writeFile } from '../server/files';
import { deleteFile, downloadFile, uploadFile } from '../server/files';
import multer from 'multer';

const router = Router();
const fileUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024 } });

router.use(authenticateRequest);
router.post('/', create);
router.get('/', getAll);
router.get('/catalog', getMinecraftVersionCatalog);
router.get('/loader-versions', getLoaderVersions);
router.get('/available-port', getAvailablePort);
router.get('/:id', getById);
router.patch('/:id', update);
router.get('/:id/files', listFiles);
router.get('/:id/files/content', readFile);
router.put('/:id/files/content', writeFile);
router.delete('/:id/files/content', deleteFile);
router.get('/:id/files/download', downloadFile);
router.post('/:id/files/upload', fileUpload.single('file'), uploadFile);
router.delete('/:id', deleteServer);
router.get('/:id/status', getStatus);
router.post('/:id/start', start);
router.post('/:id/stop', stop);

export default router;
