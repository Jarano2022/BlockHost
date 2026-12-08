import { Router } from 'express';
import multer from 'multer';
import { authenticateRequest } from '../auth/jwt';
import { deleteMod, getModInfo, installMods, listMods, uploadMod } from '../server/mod';
import { installMod as installMarketplaceMod, searchMods } from '../server/marketplace';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024 } });

router.use(authenticateRequest);
router.get('/search', searchMods);
router.post('/marketplace-install', installMarketplaceMod);
router.get('/:serverId', listMods);
router.post('/:serverId', upload.single('file'), uploadMod);
router.post('/:serverId/install', installMods);
router.get('/:serverId/:modId', getModInfo);
router.delete('/:serverId/:modId', deleteMod);

export default router;
