import { Request, Response } from 'express';
import { JavaServerTemplate, versionCatalog } from './version-catalog';

const supportedTemplates: JavaServerTemplate[] = ['VANILLA', 'FORGE', 'FABRIC', 'NEOFORGE'];

export const getMinecraftVersionCatalog = async (_req: Request, res: Response): Promise<void> => {
  try {
    res.json(await versionCatalog.getCatalog());
  } catch (error) {
    console.error('Failed to load Minecraft version catalog:', error);
    res.status(502).json({ error: 'Could not load Minecraft versions. Retry shortly.' });
  }
};

export const getLoaderVersions = async (req: Request, res: Response): Promise<void> => {
  try {
    const template = req.query.template;
    const minecraftVersion = req.query.minecraftVersion;
    if (typeof template !== 'string' || !supportedTemplates.includes(template as JavaServerTemplate)
      || typeof minecraftVersion !== 'string' || !minecraftVersion) {
      res.status(400).json({ error: 'A supported template and Minecraft version are required.' });
      return;
    }
    const versions = await versionCatalog.getLoaderVersions(template as JavaServerTemplate, minecraftVersion);
    res.json(versions);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Could not load loader versions.' });
  }
};
