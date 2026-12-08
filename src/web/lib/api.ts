const API_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

export type ServerStatus = 'RUNNING' | 'STOPPED' | 'STARTING' | 'PENDING' | 'ERROR' | string;
export type ServerTemplate = 'VANILLA' | 'FORGE' | 'FABRIC' | 'NEOFORGE' | 'BEDROCK';
export type JavaServerTemplate = Exclude<ServerTemplate, 'BEDROCK'>;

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

export interface MinecraftServer {
  id: string;
  name: string;
  template: ServerTemplate;
  javaVersion: string;
  minecraftVersion: string;
  loaderVersion: string | null;
  eulaAccepted: boolean;
  dataDirectory?: string | null;
  status: ServerStatus;
  port: number | null;
  tunnelUrl: string | null;
  ramLimit: number;
  cpuLimit?: number;
  createdAt: string;
}

export interface User {
  id: string;
  email: string;
  role: string;
}

interface ApiResponse<T> {
  data: T;
  response: Response;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<ApiResponse<T>> {
  const token = localStorage.getItem('blockhost_token');
  const options: RequestInit = {
    ...init,
    headers: {
      ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers
    }
  };
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, options);
  } catch (firstError) {
    // GET requests are safe to retry if the dev API is briefly restarting.
    if ((init.method || 'GET').toUpperCase() !== 'GET') {
      throw new Error('No se pudo conectar con la API. Comprueba que siga activa e inténtalo de nuevo.');
    }
    await new Promise((resolve) => window.setTimeout(resolve, 400));
    try {
      response = await fetch(`${API_URL}${path}`, options);
    } catch {
      throw new Error(firstError instanceof Error ? firstError.message : 'No se pudo conectar con la API.');
    }
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.error || data.errors?.join?.(', ') || `Error ${response.status}`;
    throw new Error(message);
  }
  return { data, response };
}

export const api = {
  async login(email: string, password: string) {
    const { data } = await request<{ token: string; user: User }>('/auth/login', {
      method: 'POST', body: JSON.stringify({ email, password })
    });
    return data;
  },
  async register(email: string, password: string) {
    const { data } = await request<{ token: string; user: User }>('/auth/register', {
      method: 'POST', body: JSON.stringify({ email, password })
    });
    return data;
  },
  async profile() {
    const { data } = await request<{ user: User }>('/auth/profile');
    return data.user;
  },
  async servers() {
    const { data } = await request<{ servers: MinecraftServer[] }>('/servers');
    return data.servers;
  },
  async versionCatalog() {
    const { data } = await request<MinecraftVersionCatalog>('/servers/catalog');
    return data;
  },
  async loaderVersions(template: JavaServerTemplate, minecraftVersion: string) {
    const query = new URLSearchParams({ template, minecraftVersion });
    const { data } = await request<LoaderVersions>(`/servers/loader-versions?${query}`);
    return data;
  },
  async availablePort() {
    const { data } = await request<{ port: number }>('/servers/available-port');
    return data.port;
  },
  async createServer(payload: { name: string; template: JavaServerTemplate; javaVersion?: string; minecraftVersion: string; loaderVersion: string | null; port: number; eulaAccepted: boolean }) {
    const { data } = await request<{ server: MinecraftServer }>('/servers', {
      method: 'POST', body: JSON.stringify(payload)
    });
    return data.server;
  },
  async serverAction(id: string, action: 'start' | 'stop' | 'delete', options: { eulaAccepted?: boolean } = {}) {
    const { data } = await request<{ server?: MinecraftServer }>(`/servers/${id}${action === 'delete' ? '' : `/${action}`}`, {
      method: action === 'delete' ? 'DELETE' : 'POST',
      ...(action === 'delete' ? {} : { body: JSON.stringify(options) })
    });
    return data;
  },
  async updateServer(id: string, settings: { name?: string; port?: number; ramLimit?: number; cpuLimit?: number }) {
    const { data } = await request<{ server: MinecraftServer }>(`/servers/${id}`, { method: 'PATCH', body: JSON.stringify(settings) });
    return data.server;
  },
  async listServerFiles(id: string, path = '') {
    const query = new URLSearchParams({ path });
    const { data } = await request<{ path: string; entries: { name: string; type: 'file' | 'directory' }[] }>(`/servers/${id}/files?${query}`);
    return data;
  },
  async readServerFile(id: string, path: string) {
    const query = new URLSearchParams({ path });
    const { data } = await request<{ path: string; content: string }>(`/servers/${id}/files/content?${query}`);
    return data;
  },
  async writeServerFile(id: string, path: string, content: string) {
    await request<{ saved: boolean }>(`/servers/${id}/files/content`, { method: 'PUT', body: JSON.stringify({ path, content }) });
  },
  async deleteServerFile(id: string, path: string) {
    const query = new URLSearchParams({ path });
    await request<{ deleted: boolean }>(`/servers/${id}/files/content?${query}`, { method: 'DELETE' });
  },
  async uploadServerFile(id: string, path: string, file: File) {
    const form = new FormData(); form.set('path', path); form.set('file', file);
    await request<{ uploaded: boolean }>(`/servers/${id}/files/upload`, { method: 'POST', body: form });
  },
  async downloadServerFile(id: string, path: string) {
    const query = new URLSearchParams({ path });
    const response = await fetch(`${API_URL}/servers/${id}/files/download?${query}`, { headers: { Authorization: `Bearer ${localStorage.getItem('blockhost_token') || ''}` } });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || `Error ${response.status}`);
    }
    return response.blob();
  },
  async searchMods(serverId: string, provider: 'modrinth' | 'curseforge', query: string) {
    const params = new URLSearchParams({ serverId, provider, query });
    const { data } = await request<{ results: MarketplaceMod[] }>(`/mods/search?${params}`);
    return data.results;
  },
  async installMarketplaceMod(payload: { serverId: string; provider: string; projectId: string; fileId?: string }) {
    const { data } = await request<{ installed: boolean; filename: string }>('/mods/marketplace-install', { method: 'POST', body: JSON.stringify(payload) });
    return data;
  },
  async uploadMod(serverId: string, file: File) {
    await api.uploadServerFile(serverId, 'mods', file);
  }
};

export interface MarketplaceMod {
  provider: 'modrinth' | 'curseforge';
  projectId: string;
  fileId: string;
  title: string;
  description: string;
  downloads: number;
  icon?: string;
  projectUrl?: string;
}
