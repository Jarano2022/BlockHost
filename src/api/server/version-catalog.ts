import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { ServerTemplate } from '../types';

export type JavaServerTemplate = Extract<ServerTemplate, 'VANILLA' | 'FORGE' | 'FABRIC' | 'NEOFORGE'>;

export interface MinecraftVersionCatalog {
  checkedAt: string;
  latestMinecraftVersion: string;
  latestVersions: Record<JavaServerTemplate, string>;
  versions: Record<JavaServerTemplate, string[]>;
}

export interface LoaderVersions {
  versions: string[];
  latestVersion: string | null;
}

interface PersistedCatalog {
  catalog: MinecraftVersionCatalog;
  loaderVersions: Partial<Record<JavaServerTemplate, Record<string, string[]>>>;
  forgeLatest?: Record<string, string>;
}

interface MojangManifest {
  latest?: { release?: string };
  versions?: Array<{ id: string; type: string }>;
}

interface FabricGameVersion { version: string; stable: boolean }
interface ForgePromotions { promos?: Record<string, string> }

const DAY_MS = 24 * 60 * 60 * 1000;
const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const FABRIC_META = 'https://meta.fabricmc.net/v2';
const FORGE_PROMOTIONS = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json';
const FORGE_METADATA = 'https://maven.minecraftforge.net/net/minecraftforge/forge/maven-metadata.xml';
const NEOFORGE_VERSIONS = 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge';
const LEGACY_NEOFORGE_VERSIONS = 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/forge';
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const cachePath = path.resolve(__dirname, '../../../cache/minecraft-version-catalog.json');

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Version source returned HTTP ${response.status}: ${url}`);
  return response.json() as Promise<T>;
}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Version source returned HTTP ${response.status}: ${url}`);
  return response.text();
}

function parseNeoForgeMinecraftVersion(version: string): string | null {
  const legacy = version.match(/^1\.20\.1-/);
  if (legacy) return '1.20.1';
  const match = version.match(/^(\d+)\.(\d+)\./);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  if (major >= 20 && major <= 25) return `1.${major}.${minor}`;
  if (major >= 26) return `${major}.${minor}`;
  return null;
}

function extractNeoForgeVersions(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  if (value && typeof value === 'object' && 'versions' in value && Array.isArray(value.versions)) {
    return value.versions.filter((item): item is string => typeof item === 'string');
  }
  return [];
}

async function fetchFabricLoaderVersions(minecraftVersion: string): Promise<string[]> {
  const entries = await fetchJson<Array<{ loader?: { version?: string; stable?: boolean } }>>(
    `${FABRIC_META}/versions/loader/${encodeURIComponent(minecraftVersion)}`
  );
  const versions = entries.map((entry) => entry.loader?.version)
    .filter((version): version is string => Boolean(version));
  const stable = entries.find((entry) => entry.loader?.stable)?.loader?.version;
  const unique = [...new Set(versions)];
  return stable ? [stable, ...unique.filter((version) => version !== stable)] : unique;
}

class VersionCatalogService {
  private persisted: PersistedCatalog | null = null;
  private refreshInFlight: Promise<void> | null = null;

  initialize(): void {
    this.loadCache();
    const timer = setInterval(() => {
      void this.refresh().catch((error: unknown) => console.error('Daily Minecraft catalog refresh failed:', error));
    }, DAY_MS);
    timer.unref();
    if (!this.isFresh()) {
      void this.refresh().catch((error: unknown) => console.error('Initial Minecraft catalog refresh failed:', error));
    }
  }

  async getCatalog(): Promise<MinecraftVersionCatalog> {
    if (!this.isFresh()) {
      try { await this.refresh(); }
      catch (error) {
        if (!this.persisted) throw error;
      }
    }
    if (!this.persisted) throw new Error('Minecraft version catalog is unavailable.');
    return this.persisted.catalog;
  }

  async getLoaderVersions(template: JavaServerTemplate, minecraftVersion: string): Promise<LoaderVersions> {
    const catalog = await this.getCatalog();
    if (!catalog.versions[template].includes(minecraftVersion)) {
      throw new Error(`${template} does not provide Minecraft ${minecraftVersion}.`);
    }

    if (template === 'VANILLA') return { versions: [], latestVersion: null };
    const cached = this.persisted?.loaderVersions?.[template]?.[minecraftVersion];
    if (template !== 'FABRIC' && cached?.length) {
      return {
        versions: cached,
        latestVersion: template === 'FORGE'
          ? this.persisted?.forgeLatest?.[minecraftVersion] || cached[0]
          : cached[0]
      };
    }

    if (template === 'FABRIC') {
      const versions = await fetchFabricLoaderVersions(minecraftVersion);
      return { versions, latestVersion: versions[0] || null };
    }

    return { versions: cached || [], latestVersion: cached?.[0] || null };
  }

  private loadCache(): void {
    try {
      if (existsSync(cachePath)) this.persisted = JSON.parse(readFileSync(cachePath, 'utf8')) as PersistedCatalog;
    } catch (error) {
      console.warn('Could not read Minecraft catalog cache:', error);
    }
  }

  private isFresh(): boolean {
    const checkedAt = this.persisted?.catalog.checkedAt;
    return Boolean(checkedAt && Date.now() - new Date(checkedAt).getTime() < DAY_MS);
  }

  private async refresh(): Promise<void> {
    if (this.refreshInFlight) return this.refreshInFlight;
    this.refreshInFlight = this.refreshProviders();
    try { await this.refreshInFlight; }
    finally { this.refreshInFlight = null; }
  }

  private async refreshProviders(): Promise<void> {
    const prior = this.persisted;
    const [manifestResult, forgePromotionsResult, forgeMetadataResult, fabricResult, neoForgeResult, legacyNeoForgeResult] = await Promise.allSettled([
      fetchJson<MojangManifest>(MANIFEST_URL),
      fetchJson<ForgePromotions>(FORGE_PROMOTIONS),
      fetchText(FORGE_METADATA),
      fetchJson<FabricGameVersion[]>(`${FABRIC_META}/versions/game`),
      fetchJson<unknown>(NEOFORGE_VERSIONS),
      fetchJson<unknown>(LEGACY_NEOFORGE_VERSIONS)
    ]);

    if (manifestResult.status === 'rejected' && !prior) throw manifestResult.reason;
    const manifest = manifestResult.status === 'fulfilled' ? manifestResult.value : null;
    const officialVersions = manifest?.versions?.filter((version) => version.type === 'release').map((version) => version.id)
      || prior?.catalog.versions.VANILLA || [];
    const officialSet = new Set(officialVersions);
    const forgePromos = forgePromotionsResult.status === 'fulfilled'
      ? forgePromotionsResult.value.promos || {}
      : {};
    const forgeVersionsFromMaven = forgeMetadataResult.status === 'fulfilled'
      ? [...forgeMetadataResult.value.matchAll(/<version>([^<]+)<\/version>/g)].map((match) => match[1])
      : [];

    const forgeByGame: Record<string, string[]> = {};
    const sortedGameVersions = [...officialVersions].sort((a, b) => b.length - a.length);
    for (const loaderVersion of forgeVersionsFromMaven) {
      const gameVersion = sortedGameVersions.find((version) => loaderVersion.startsWith(`${version}-`));
      if (gameVersion) (forgeByGame[gameVersion] ||= []).push(loaderVersion.slice(gameVersion.length + 1));
    }
    if (forgeMetadataResult.status === 'rejected' && prior?.loaderVersions?.FORGE) {
      Object.assign(forgeByGame, prior.loaderVersions.FORGE);
    }
    const forgeLatest: Record<string, string> = {};
    if (forgePromotionsResult.status === 'rejected' && prior?.forgeLatest) Object.assign(forgeLatest, prior.forgeLatest);
    for (const [key, version] of Object.entries(forgePromos)) {
      const match = key.match(/^(.+)-latest$/);
      if (match && officialSet.has(match[1])) {
        forgeLatest[match[1]] = version;
        (forgeByGame[match[1]] ||= []).push(version);
      }
    }
    for (const [gameVersion, versions] of Object.entries(forgeByGame)) {
      const latest = forgeLatest[gameVersion];
      forgeByGame[gameVersion] = [...new Set(versions)].sort((a, b) => collator.compare(b, a));
      if (latest) forgeByGame[gameVersion] = [latest, ...forgeByGame[gameVersion].filter((version) => version !== latest)];
    }

    const fabricGameVersions = fabricResult.status === 'fulfilled'
      ? new Set(fabricResult.value.filter((version) => version.stable).map((version) => version.version))
      : new Set(prior?.catalog.versions.FABRIC || []);
    const fabricLoaderCache = { ...(prior?.loaderVersions?.FABRIC || {}) };
    const newestFabricGame = officialVersions.find((version) => fabricGameVersions.has(version));
    if (newestFabricGame) {
      try {
        fabricLoaderCache[newestFabricGame] = await fetchFabricLoaderVersions(newestFabricGame);
      } catch (error) {
        console.warn(`Could not refresh Fabric loader versions for Minecraft ${newestFabricGame}:`, error);
      }
    }
    const neoForgeVersionStrings = [
      ...(neoForgeResult.status === 'fulfilled' ? extractNeoForgeVersions(neoForgeResult.value) : []),
      ...(legacyNeoForgeResult.status === 'fulfilled' ? extractNeoForgeVersions(legacyNeoForgeResult.value) : [])
    ];
    const neoForgeByGame: Record<string, string[]> = {};
    for (const version of new Set(neoForgeVersionStrings)) {
      const gameVersion = parseNeoForgeMinecraftVersion(version);
      if (gameVersion && officialSet.has(gameVersion)) (neoForgeByGame[gameVersion] ||= []).push(version);
    }
    // Keep versions from a source that is temporarily unavailable so the
    // daily refresh does not accidentally hide older supported game versions.
    if (prior?.loaderVersions?.NEOFORGE
      && (neoForgeResult.status === 'rejected' || legacyNeoForgeResult.status === 'rejected')) {
      for (const [gameVersion, previousVersions] of Object.entries(prior.loaderVersions.NEOFORGE)) {
        neoForgeByGame[gameVersion] = [...new Set([...(neoForgeByGame[gameVersion] || []), ...previousVersions])];
      }
    }
    for (const versions of Object.values(neoForgeByGame)) versions.sort((a, b) => collator.compare(b, a));

    const forgeGames = new Set(Object.keys(forgeByGame));
    const neoForgeGames = new Set(Object.keys(neoForgeByGame));
    const fabricGames = fabricResult.status === 'rejected'
      ? new Set(prior?.catalog.versions.FABRIC || [])
      : fabricGameVersions;
    const versions: MinecraftVersionCatalog['versions'] = {
      VANILLA: officialVersions,
      FORGE: officialVersions.filter((version) => forgeGames.has(version)),
      FABRIC: officialVersions.filter((version) => fabricGames.has(version)),
      NEOFORGE: officialVersions.filter((version) => neoForgeGames.has(version))
    };
    const latestMinecraftVersion = manifest?.latest?.release || prior?.catalog.latestMinecraftVersion || officialVersions[0];
    const latestVersions: MinecraftVersionCatalog['latestVersions'] = {
      VANILLA: latestMinecraftVersion,
      FORGE: versions.FORGE[0] || latestMinecraftVersion,
      FABRIC: versions.FABRIC[0] || latestMinecraftVersion,
      NEOFORGE: versions.NEOFORGE[0] || latestMinecraftVersion
    };
    const loaderVersions: PersistedCatalog['loaderVersions'] = {
      ...(prior?.loaderVersions || {}),
      FORGE: forgeByGame,
      NEOFORGE: neoForgeByGame
    };
    loaderVersions.FABRIC = fabricLoaderCache;

    this.persisted = {
      catalog: { checkedAt: new Date().toISOString(), latestMinecraftVersion, latestVersions, versions },
      loaderVersions,
      forgeLatest
    };
    mkdirSync(path.dirname(cachePath), { recursive: true });
    writeFileSync(cachePath, `${JSON.stringify(this.persisted, null, 2)}\n`);
  }
}

export const versionCatalog = new VersionCatalogService();
