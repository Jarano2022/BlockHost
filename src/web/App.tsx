import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { api, JavaServerTemplate, MarketplaceMod, MinecraftServer, MinecraftVersionCatalog, User } from './lib/api';

const templates: { id: JavaServerTemplate; name: string; detail: string; mark: string }[] = [
  { id: 'VANILLA', name: 'Vanilla', detail: 'Minecraft original', mark: 'V' },
  { id: 'FORGE', name: 'Forge', detail: 'Mods y modpacks', mark: 'F' },
  { id: 'NEOFORGE', name: 'NeoForge', detail: 'Mods modernos', mark: 'N' },
  { id: 'FABRIC', name: 'Fabric', detail: 'Ligero y modular', mark: 'F' }
];

const templateNames: Record<string, string> = {
  VANILLA: 'Vanilla', FORGE: 'Forge', FABRIC: 'Fabric', NEOFORGE: 'NeoForge', BEDROCK: 'Bedrock', PAPER: 'Paper'
};

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(Boolean(localStorage.getItem('blockhost_token')));
  const [servers, setServers] = useState<MinecraftServer[]>([]);
  const [pendingServerActions, setPendingServerActions] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState('Overview');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All servers');
  const [showCreate, setShowCreate] = useState(false);
  const [terminalServer, setTerminalServer] = useState<MinecraftServer | null>(null);
  const [eulaServer, setEulaServer] = useState<MinecraftServer | null>(null);
  const [notice, setNotice] = useState('');

  const loadServers = useCallback(async () => {
    setLoading(true);
    try { setServers(await api.servers()); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudieron cargar los servidores.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (!localStorage.getItem('blockhost_token')) { setAuthLoading(false); return; }
    api.profile().then(setUser).catch(() => localStorage.removeItem('blockhost_token')).finally(() => setAuthLoading(false));
  }, []);

  useEffect(() => { if (user) void loadServers(); }, [user, loadServers]);

  const visibleServers = useMemo(() => servers.filter((server) => {
    const matchesQuery = server.name.toLowerCase().includes(query.toLowerCase());
    const matchesFilter = filter === 'All servers' || (filter === 'Online' ? server.status === 'RUNNING' : server.status !== 'RUNNING');
    return matchesQuery && matchesFilter;
  }), [servers, query, filter]);

  const signOut = () => {
    localStorage.removeItem('blockhost_token');
    setUser(null); setServers([]);
  };

  const handleAction = async (server: MinecraftServer, action: 'start' | 'stop' | 'delete', acceptEula = false) => {
    if (pendingServerActions.has(server.id)) return;
    if (action === 'start' && !server.eulaAccepted && !acceptEula) {
      setEulaServer(server);
      return;
    }
    if (action === 'delete' && !window.confirm(`¿Eliminar ${server.name}? Esta acción no se puede deshacer.`)) return;
    setPendingServerActions((current) => new Set(current).add(server.id));
    try {
      await api.serverAction(server.id, action, { eulaAccepted: acceptEula });
      setNotice(action === 'delete' ? 'Servidor eliminado.' : `${server.name}: ${action === 'start' ? 'iniciando' : 'detenido'}.`);
      await loadServers();
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo completar la acción.'); }
    finally { setPendingServerActions((current) => { const next = new Set(current); next.delete(server.id); return next; }); }
  };

  if (authLoading) return <div className="boot-screen"><Brand /><span className="loader" /></div>;
  if (!user) return <AuthScreen onAuthenticated={(nextUser, token) => {
    localStorage.setItem('blockhost_token', token); setUser(nextUser);
  }} />;

  const running = servers.filter((server) => server.status === 'RUNNING').length;
  const totalRam = servers.reduce((sum, server) => sum + server.ramLimit, 0);

  return <div className="app-shell">
    <aside className="sidebar">
      <Brand />
      <div className="workspace-switch"><span className="workspace-avatar">{user.email.slice(0, 1).toUpperCase()}</span><span className="workspace-copy"><b>Mi espacio</b><small>Plan self-hosted</small></span><span className="chevron">⌄</span></div>
      <div className="nav-label">WORKSPACE</div>
      <nav className="main-nav">
        <button className={page === 'Overview' ? 'nav-item active' : 'nav-item'} onClick={() => setPage('Overview')}><span className="nav-icon">◫</span>Overview</button>
        <button className={page === 'Servers' ? 'nav-item active' : 'nav-item'} onClick={() => setPage('Servers')}><span className="nav-icon">▦</span>Servers <span className="nav-count">{servers.length}</span></button>
        <button className={page === 'Mods' ? 'nav-item active' : 'nav-item'} onClick={() => setPage('Mods')}><span className="nav-icon">◇</span>Mods & plugins</button>
      </nav>
      <div className="nav-label tools-label">TOOLS</div>
      <nav className="main-nav">
        <button className="nav-item" onClick={() => servers.length ? setTerminalServer(servers[0]) : setNotice('Crea un servidor para abrir su terminal.')}><span className="nav-icon">⌘</span>Web terminal</button>
        <button className="nav-item" onClick={() => setNotice('Las copias de seguridad estarán disponibles próximamente.')}><span className="nav-icon">◷</span>Backups</button>
      </nav>
      <div className="sidebar-bottom">
        <div className="host-card"><div className="host-card-top"><span className="pulse-dot" />HOST STATUS<span className="host-live">ONLINE</span></div><div className="host-card-title">Tu infraestructura</div><div className="host-meter"><span style={{ width: `${Math.min(servers.length * 8 + 8, 82)}%` }} /></div><div className="host-card-foot"><span>{servers.length} servidores</span><span>{servers.length ? `${totalRam} MB RAM` : 'Sin uso'}</span></div></div>
        <button className="profile-row" onClick={signOut}><span className="profile-avatar">{user.email.slice(0, 1).toUpperCase()}</span><span className="profile-copy"><b>{user.email.split('@')[0]}</b><small>{user.email}</small></span><span className="profile-menu">⋯</span></button>
      </div>
    </aside>

    <main className="main-content">
      <header className="topbar"><div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><b>{page}</b></div><div className="topbar-actions"><div className="api-indicator"><span className="pulse-dot" />API connected</div><button className="icon-button" aria-label="Notificaciones" onClick={() => setNotice('No tienes notificaciones nuevas.')}>♧<i /></button><div className="top-divider" /><button className="help-link" onClick={() => setNotice('Blockhost · panel de servidores Minecraft open source.')}>? <span>Help center</span></button></div></header>
      <div className="page-wrap">
        <section className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-line" />SERVER CONTROL PANEL</div><h1>{page === 'Overview' ? 'Good to see you, ' : ''}<span>{page === 'Overview' ? user.email.split('@')[0] : page}</span><span className="title-period">.</span></h1><p className="page-subtitle">{page === 'Mods' ? 'Gestiona los mods y plugins de tus mundos.' : 'Aquí tienes todo lo que pasa en tus mundos.'}</p></div><button className="primary-button" onClick={() => setShowCreate(true)}><span>＋</span> Create server</button></section>

        <section className="stats-grid">
          <StatCard label="TOTAL SERVERS" value={String(servers.length).padStart(2, '0')} note="En tu workspace" icon="▦" accent="green" />
          <StatCard label="ONLINE NOW" value={String(running).padStart(2, '0')} note={servers.length ? `${Math.round((running / servers.length) * 100)}% de tus servidores` : 'Listos para empezar'} icon="↗" accent="lime" />
          <StatCard label="TOTAL MEMORY" value={servers.length ? `${(totalRam / 1024).toFixed(1)}` : '0'} unit="GB" note="Asignada a tus mundos" icon="▤" accent="blue" />
          <StatCard label="PLATFORM STATUS" value="Healthy" note="Todos los sistemas operativos" icon="⌁" accent="green" healthy />
        </section>

        {page === 'Mods' ? <ModsPage servers={servers} onNotice={setNotice} /> : <section className="servers-section">
          <div className="section-heading"><div><div className="section-title-line"><h2>{page === 'Servers' ? 'All servers' : 'Your servers'}</h2><span className="server-count">{servers.length}</span></div><p>Gestiona tus mundos de Minecraft.</p></div><button className="text-button" onClick={() => setPage('Servers')}>View all <span>↗</span></button></div>
          <div className="server-toolbar"><div className="filter-tabs"><button className={filter === 'All servers' ? 'filter-tab selected' : 'filter-tab'} onClick={() => setFilter('All servers')}>All servers <span>{servers.length}</span></button><button className={filter === 'Online' ? 'filter-tab selected' : 'filter-tab'} onClick={() => setFilter('Online')}>Online <span>{running}</span></button><button className={filter === 'Offline' ? 'filter-tab selected' : 'filter-tab'} onClick={() => setFilter('Offline')}>Offline</button></div><label className="search-box"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search servers..." /><kbd>⌘ K</kbd></label><button className="sort-button" onClick={() => setNotice('Ordenados por fecha de creación.')}>⇅ <span>Recent</span></button></div>
          {loading ? <div className="loading-row"><span className="loader" /> Loading your servers...</div> : visibleServers.length ? <div className="server-list">{visibleServers.map((server) => <ServerCard key={server.id} server={server} pendingAction={pendingServerActions.has(server.id)} onAction={handleAction} onNotice={setNotice} onOpenTerminal={setTerminalServer} />)}</div> : servers.length ? <div className="no-results"><span>⌕</span><b>No servers found</b><small>Try another name or filter.</small></div> : <div className="empty-panel"><div className="empty-art"><div className="block-stack"><i /><i /><i /></div><span className="spark spark-one">✳</span><span className="spark spark-two">✦</span></div><div className="eyebrow">A WORLD OF YOUR OWN</div><h2>Your first world starts here.</h2><p>You haven’t created a server yet. Pick a template and<br className="desktop-break" /> we’ll get your world ready to play.</p><button className="primary-button empty-cta" onClick={() => setShowCreate(true)}>＋ <span>Create your first server</span></button><div className="empty-footnote"><span>◈</span> Free, open source & self-hosted <span className="foot-divider">·</span> No limits, ever</div></div>}
        </section>}
        <footer className="page-footer"><span>© 2025 BLOCKHOST</span><span>BUILT FOR YOUR NEXT WORLD <i>✳</i></span><span>v0.1.0 <b>·</b> OPEN SOURCE</span></footer>
      </div>
    </main>
    {showCreate && <CreateServerModal onClose={() => setShowCreate(false)} onCreate={async (payload) => {
      const created = await api.createServer(payload);
      setShowCreate(false); setNotice(`${created.name} se está iniciando.`); await loadServers();
    }} />}
    {eulaServer && <EulaModal server={eulaServer} onClose={() => setEulaServer(null)} onAccept={() => {
      const server = eulaServer; setEulaServer(null); void handleAction(server, 'start', true);
    }} />}
    {terminalServer && <ServerManagePanel server={terminalServer} onClose={() => setTerminalServer(null)} onUpdated={(updated) => setServers((current) => current.map((item) => item.id === updated.id ? updated : item))} onNotice={setNotice} />}
    {notice && <div className="toast" role="status"><span>✳</span>{notice}<button onClick={() => setNotice('')}>×</button></div>}
  </div>;
}

function Brand() {
  return <div className="brand"><div className="brand-mark"><span /><span /><span /><span /></div><span>block<span className="brand-light">host</span></span><span className="brand-beta">BETA</span></div>;
}

function StatCard({ label, value, unit, note, icon, accent, healthy }: { label: string; value: string; unit?: string; note: string; icon: string; accent: string; healthy?: boolean }) {
  return <article className="stat-card"><div className="stat-top"><span>{label}</span><span className={`stat-icon ${accent}`}>{icon}</span></div><div className="stat-value">{value}{unit && <small>{unit}</small>}{healthy && <span className="healthy-dot" />}</div><div className="stat-note">{note}</div><div className={`stat-bottom ${accent}`} /></article>;
}

function ServerCard({ server, pendingAction = false, onAction, onNotice, onOpenTerminal }: { server: MinecraftServer; pendingAction?: boolean; onAction: (server: MinecraftServer, action: 'start' | 'stop' | 'delete') => void; onNotice: (message: string) => void; onOpenTerminal: (server: MinecraftServer) => void }) {
  const online = server.status === 'RUNNING';
  const busy = pendingAction || ['STARTING', 'PENDING'].includes(server.status);
  const shortId = server.id.slice(0, 8).toUpperCase();
  const dataPath = `servers/${server.dataDirectory || server.id}`;
  return <article className="server-card">
    <div className={'server-icon ' + server.template.toLowerCase()}><span>{templateNames[server.template]?.charAt(0) || 'M'}</span><i /></div>
    <div className="server-name-group"><div className="server-name-line"><h3>{server.name}</h3><span className={'status-pill ' + (online ? 'is-online' : busy ? 'is-pending' : 'is-offline')}><i />{online ? 'Online' : busy ? 'Starting' : server.status === 'ERROR' ? 'Error' : 'Offline'}</span></div>
      <div className="server-meta"><span>{templateNames[server.template] || server.template}</span><i /> <span>Minecraft {server.minecraftVersion || '1.21.4'}</span>{server.loaderVersion && <><i /> <span>{server.loaderVersion}</span></>}<i /> <span className="mono">ID {shortId}</span></div>
    </div>
    <div className="server-connection"><span>ADDRESS · LOCAL</span><button className="address-value" onClick={() => { navigator.clipboard?.writeText(server.tunnelUrl || `localhost:${server.port || 25565}`); onNotice('Dirección copiada al portapapeles.'); }}><b>{server.tunnelUrl || `localhost:${server.port || 25565}`}</b><span>▢</span></button><span>FILES · HOST</span><button className="address-value" onClick={() => { navigator.clipboard?.writeText(dataPath); onNotice(`Ruta copiada: ${dataPath}`); }}><b>{dataPath}</b><span>▢</span></button></div>
    <div className="server-memory"><span>MEMORY</span><b>{server.ramLimit ? `${(server.ramLimit / 1024).toFixed(1)} GB` : '—'}</b></div>
    <div className="server-actions">{online ? <button className="action-button stop" disabled={busy} onClick={() => onAction(server, 'stop')} aria-label="Stop server">Ⅱ</button> : <button className="action-button play" disabled={busy} onClick={() => onAction(server, 'start')} aria-label="Start server">▶</button>}<button className="action-button" disabled={busy} onClick={() => onOpenTerminal(server)} aria-label="Open terminal">⌘</button><button className="action-button more" disabled={busy} onClick={() => onAction(server, 'delete')} aria-label="Delete server">⋯</button></div>
  </article>;
}

function CreateServerModal({ onClose, onCreate }: { onClose: () => void; onCreate: (payload: { name: string; template: JavaServerTemplate; minecraftVersion: string; loaderVersion: string | null; port: number; eulaAccepted: boolean }) => Promise<void> }) {
  const [name, setName] = useState('');
  const [template, setTemplate] = useState<JavaServerTemplate>('VANILLA');
  const [catalog, setCatalog] = useState<MinecraftVersionCatalog | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [minecraftVersion, setMinecraftVersion] = useState('');
  const [port, setPort] = useState('');
  const [loaderVersion, setLoaderVersion] = useState('');
  const [loaderVersions, setLoaderVersions] = useState<string[]>([]);
  const [loaderBusy, setLoaderBusy] = useState(false);
  const [eulaAccepted, setEulaAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.versionCatalog().then((result) => {
      if (!active) return;
      setCatalog(result);
      setMinecraftVersion(result.latestVersions.VANILLA || result.versions.VANILLA[0] || '');
    }).catch((reason) => {
      if (active) setCatalogError(reason instanceof Error ? reason.message : 'No se pudo cargar el catálogo de versiones.');
    });
    api.availablePort().then((availablePort) => {
      if (active) setPort(String(availablePort));
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'No se pudo encontrar un puerto libre.');
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!catalog) return;
    const available = catalog.versions[template];
    if (!available.includes(minecraftVersion)) {
      setMinecraftVersion(catalog.latestVersions[template] || available[0] || '');
    }
  }, [catalog, template, minecraftVersion]);

  useEffect(() => {
    if (!minecraftVersion || template === 'VANILLA') {
      setLoaderVersions([]); setLoaderVersion(''); setLoaderBusy(false); return;
    }
    let active = true;
    setLoaderBusy(true);
    setLoaderVersion('');
    api.loaderVersions(template, minecraftVersion).then((result) => {
      if (!active) return;
      setLoaderVersions(result.versions);
      setLoaderVersion(result.latestVersion || result.versions[0] || '');
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las versiones del loader.');
    }).finally(() => { if (active) setLoaderBusy(false); });
    return () => { active = false; };
  }, [template, minecraftVersion]);

  const availableVersions = catalog?.versions[template] || [];
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await onCreate({ name, template, minecraftVersion, loaderVersion: template === 'VANILLA' ? null : loaderVersion, port: Number(port), eulaAccepted }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo crear el servidor.'); }
    finally { setBusy(false); }
  };

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><form className="create-modal" onSubmit={submit}>
    <div className="modal-top"><div><div className="eyebrow">NEW WORLD</div><h2>Create a server</h2></div><button type="button" className="close-button" onClick={onClose}>×</button></div>
    <p className="modal-subtitle">Choose a loader and any game version it supports.</p>
    <label className="field-label" htmlFor="server-name">SERVER NAME</label><input id="server-name" className="text-input" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. The Cozy Realm" maxLength={40} required autoFocus />
    <div className="field-label template-label">SERVER LOADER</div><div className="template-grid">{templates.map((item) => <button type="button" key={item.id} className={'template-option ' + (template === item.id ? 'chosen' : '')} onClick={() => { setTemplate(item.id); setError(''); }}><span className={'template-mark ' + item.id.toLowerCase()}>{item.mark}</span><span><b>{item.name}</b><small>{item.detail}</small></span>{template === item.id && <i>✓</i>}</button>)}</div>
    <label className="field-label" htmlFor="minecraft-version">MINECRAFT JAVA VERSION</label><select id="minecraft-version" className="text-input select-input" value={minecraftVersion} onChange={(event) => setMinecraftVersion(event.target.value)} required disabled={!catalog || !availableVersions.length}><option value="" disabled>{catalog ? 'No compatible versions' : 'Loading versions…'}</option>{availableVersions.map((version) => <option key={version} value={version}>{version}{version === catalog?.latestVersions[template] ? ' · Latest' : ''}</option>)}</select>
    {catalog && <small className="field-hint">{availableVersions.length} compatible releases. Latest is selected by default; checked {new Date(catalog.checkedAt).toLocaleString()}.</small>}
    {template !== 'VANILLA' && <><label className="field-label" htmlFor="loader-version">{template} VERSION</label><select id="loader-version" className="text-input select-input" value={loaderVersion} onChange={(event) => setLoaderVersion(event.target.value)} required disabled={loaderBusy || !loaderVersions.length}><option value="">{loaderBusy ? 'Loading loader versions…' : 'No compatible loader versions'}</option>{loaderVersions.map((version, index) => <option key={version} value={version}>{version}{index === 0 ? ' · Latest' : ''}</option>)}</select><small className="field-hint">Only the selected loader and Minecraft version are downloaded.</small></>}
    <label className="field-label" htmlFor="server-port">PUERTO DEL SERVIDOR</label><input id="server-port" className="text-input" type="number" min="25565" max="65535" step="1" value={port} onChange={(event) => setPort(event.target.value)} required /><small className="field-hint">Puerto TCP/UDP directo en el host. Puedes elegir otro entre 25565 y 65535.</small>
    {catalogError && <div className="form-error">{catalogError}</div>}
    <label className="eula-check"><input type="checkbox" checked={eulaAccepted} onChange={(event) => setEulaAccepted(event.target.checked)} required /><span>I accept the <a href="https://www.minecraft.net/en-us/eula" target="_blank" rel="noreferrer">Minecraft EULA</a> for this server.</span></label>
    {error && <div className="form-error">{error}</div>}
    <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy || !catalog || !minecraftVersion || !port || (template !== 'VANILLA' && (!loaderVersion || loaderBusy))}>{busy ? <><span className="loader small" /> Creating...</> : <>Create server <span>→</span></>}</button></div>
  </form></div>;
}

function EulaModal({ server, onClose, onAccept }: { server: MinecraftServer; onClose: () => void; onAccept: () => void }) {
  const [accepted, setAccepted] = useState(false);
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="create-modal compact-modal" role="dialog" aria-modal="true" aria-labelledby="eula-title"><div className="modal-top"><div><div className="eyebrow">ONE LAST STEP</div><h2 id="eula-title">Accept Minecraft EULA</h2></div><button className="close-button" onClick={onClose}>×</button></div><p className="modal-subtitle">To start <b>{server.name}</b>, confirm that you accept Mojang's Minecraft EULA.</p><label className="eula-check"><input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} /><span>I accept the <a href="https://www.minecraft.net/en-us/eula" target="_blank" rel="noreferrer">Minecraft EULA</a>.</span></label><div className="modal-actions"><button className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={!accepted} onClick={onAccept}>Accept and start <span>→</span></button></div></section></div>;
}

function ServerManagePanel({ server, onClose, onUpdated, onNotice }: { server: MinecraftServer; onClose: () => void; onUpdated: (server: MinecraftServer) => void; onNotice: (notice: string) => void }) {
  const [tab, setTab] = useState<'console' | 'files' | 'properties' | 'settings'>('console');
  const [status, setStatus] = useState('Conectando…');
  const [output, setOutput] = useState('');
  const [command, setCommand] = useState('');
  const [ready, setReady] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const outputRef = useRef<HTMLPreElement | null>(null);

  const [folder, setFolder] = useState('');
  const [entries, setEntries] = useState<{ name: string; type: 'file' | 'directory' }[]>([]);
  const [filePath, setFilePath] = useState('');
  const [fileContent, setFileContent] = useState('');
  const [filesBusy, setFilesBusy] = useState(false);
  const [panelError, setPanelError] = useState('');
  const [properties, setProperties] = useState<Record<string, string>>({});
  const [name, setName] = useState(server.name);
  const [port, setPort] = useState(String(server.port || 25565));
  const [ram, setRam] = useState(String(server.ramLimit));
  const [cpu, setCpu] = useState(String(server.cpuLimit || 1));
  const [saving, setSaving] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; path: string; type: 'file' | 'directory'; name: string } | null>(null);
  const [uploadFolder, setUploadFolder] = useState('');
  const fileUploadRef = useRef<HTMLInputElement | null>(null);

  const refreshFiles = useCallback(async (nextFolder = folder) => {
    setFilesBusy(true); setPanelError('');
    try { setEntries((await api.listServerFiles(server.id, nextFolder)).entries); }
    catch (error) { setPanelError(error instanceof Error ? error.message : 'No se pudieron cargar los archivos.'); }
    finally { setFilesBusy(false); }
  }, [folder, server.id]);

  const openFile = useCallback(async (path: string) => {
    setFilesBusy(true); setPanelError('');
    try {
      const file = await api.readServerFile(server.id, path);
      setFilePath(file.path); setFileContent(file.content);
      const parsed = Object.fromEntries(file.content.split(/\r?\n/).flatMap((line) => {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) return [];
        const index = line.indexOf('='); return [[line.slice(0, index).trim(), line.slice(index + 1).trim()]];
      }));
      setProperties(parsed);
    } catch (error) { setPanelError(error instanceof Error ? error.message : 'No se pudo abrir el archivo.'); }
    finally { setFilesBusy(false); }
  }, [server.id]);

  useEffect(() => { if (tab === 'files') void refreshFiles(folder); }, [tab, folder, refreshFiles]);
  useEffect(() => { if (tab === 'properties') void openFile('server.properties'); }, [tab, openFile]);

  useEffect(() => {
    if (tab !== 'console') return;
    const socket = io({ auth: { token: localStorage.getItem('blockhost_token') } });
    socketRef.current = socket;
    socket.on('connect', () => socket.emit('terminal:connect', { serverId: server.id }));
    socket.on('terminal:ready', () => { setReady(true); setStatus('Conectado'); });
    socket.on('terminal:output', (chunk: string) => setOutput((current) => `${current}${chunk}`.slice(-80000)));
    socket.on('terminal:error', (error: { message?: string }) => { setReady(false); setStatus(error?.message || 'No se pudo conectar.'); });
    socket.on('connect_error', (error: Error) => { setReady(false); setStatus(error.message || 'Error de conexión.'); });
    return () => { socket.disconnect(); socketRef.current = null; };
  }, [server.id, tab]);

  useEffect(() => { if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight; }, [output]);

  const sendCommand = (event: FormEvent) => {
    event.preventDefault();
    if (!ready || !command.trim()) return;
    socketRef.current?.emit('terminal:exec', { command: command.trim() });
    setCommand('');
  };

  const saveFile = async (path = filePath, content = fileContent) => {
    setSaving(true); setPanelError('');
    try { await api.writeServerFile(server.id, path, content); setFilePath(path); setFileContent(content); onNotice('Archivo guardado.'); }
    catch (error) { setPanelError(error instanceof Error ? error.message : 'No se pudo guardar el archivo.'); }
    finally { setSaving(false); }
  };

  const saveProperties = async () => {
    const updatedContent = Object.entries(properties).map(([key, value]) => `${key}=${value}`).join('\n') + '\n';
    const selectedPort = Number(properties['server-port'] || server.port);
    if (selectedPort !== server.port) {
      try {
        const updated = await api.updateServer(server.id, { port: selectedPort });
        onUpdated(updated); setPort(String(updated.port));
      } catch (error) { setPanelError(error instanceof Error ? error.message : 'No se pudo actualizar el puerto.'); return; }
    }
    setFileContent(updatedContent); await saveFile('server.properties', updatedContent);
  };

  const saveSettings = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true); setPanelError('');
    try { const updated = await api.updateServer(server.id, { name, port: Number(port), ramLimit: Number(ram), cpuLimit: Number(cpu) }); onUpdated(updated); onNotice('Ajustes del servidor guardados.'); }
    catch (error) { setPanelError(error instanceof Error ? error.message : 'No se pudieron guardar los ajustes.'); }
    finally { setSaving(false); }
  };

  const chooseFileUpload = (targetFolder: string) => {
    setUploadFolder(targetFolder); setContextMenu(null); fileUploadRef.current?.click();
  };
  const uploadFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    setFilesBusy(true); setPanelError('');
    try { await api.uploadServerFile(server.id, uploadFolder, file); onNotice(`${file.name} subido.`); await refreshFiles(folder); }
    catch (error) { setPanelError(error instanceof Error ? error.message : 'No se pudo subir el archivo.'); }
    finally { setFilesBusy(false); }
  };
  const downloadSelected = async () => {
    if (!contextMenu) return;
    const item = contextMenu; setContextMenu(null);
    try {
      const blob = await api.downloadServerFile(server.id, item.path);
      const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
      anchor.href = url; anchor.download = item.type === 'directory' ? `${item.name}.tar.gz` : item.name;
      anchor.click(); URL.revokeObjectURL(url);
    } catch (error) { setPanelError(error instanceof Error ? error.message : 'No se pudo descargar.'); }
  };
  const deleteSelected = async () => {
    if (!contextMenu) return;
    const item = contextMenu;
    if (!window.confirm(`¿Borrar ${item.type === 'directory' ? 'la carpeta' : 'el archivo'} «${item.name}»${item.type === 'directory' ? ' y todo su contenido' : ''}?`)) return;
    setContextMenu(null); setFilesBusy(true); setPanelError('');
    try { await api.deleteServerFile(server.id, item.path); if (filePath === item.path || filePath.startsWith(`${item.path}/`)) { setFilePath(''); setFileContent(''); } await refreshFiles(folder); }
    catch (error) { setPanelError(error instanceof Error ? error.message : 'No se pudo borrar.'); }
    finally { setFilesBusy(false); }
  };

  const propertyFields: { key: string; label: string; type: 'text' | 'number' | 'boolean' | 'select'; options?: string[] }[] = [
    { key: 'motd', label: 'Mensaje del servidor', type: 'text' }, { key: 'server-port', label: 'Puerto del juego', type: 'number' },
    { key: 'max-players', label: 'Jugadores máximos', type: 'number' }, { key: 'difficulty', label: 'Dificultad', type: 'select', options: ['peaceful', 'easy', 'normal', 'hard'] },
    { key: 'gamemode', label: 'Modo de juego', type: 'select', options: ['survival', 'creative', 'adventure', 'spectator'] },
    ...['online-mode', 'pvp', 'white-list', 'allow-flight', 'hardcore'].map((key) => ({ key, label: ({ 'online-mode': 'Autenticación online', pvp: 'Combate entre jugadores', 'white-list': 'Lista blanca', 'allow-flight': 'Permitir vuelo', hardcore: 'Modo hardcore' } as Record<string, string>)[key], type: 'boolean' as const })),
    { key: 'spawn-protection', label: 'Protección del spawn', type: 'number' }, { key: 'view-distance', label: 'Distancia de visión', type: 'number' }, { key: 'simulation-distance', label: 'Distancia de simulación', type: 'number' }
  ];
  const parentFolder = folder.split('/').slice(0, -1).join('/');
  return <div className="modal-backdrop terminal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="manage-modal" role="dialog" aria-modal="true" aria-labelledby="terminal-title"><div className="terminal-header"><div><div className="eyebrow">SERVER CONTROL · {server.minecraftVersion}</div><h2 id="terminal-title">{server.name}</h2></div><span className={`terminal-status ${server.status === 'RUNNING' ? 'connected' : ''}`}><i />{server.status === 'RUNNING' ? 'En línea' : 'Detenido'}</span><button className="close-button" onClick={onClose} aria-label="Cerrar gestión">×</button></div>
    <nav className="manage-tabs">{([['console', '⌘', 'Consola'], ['files', '▤', 'Archivos'], ['properties', '⚙', 'server.properties'], ['settings', '☷', 'Ajustes']] as const).map(([id, icon, title]) => <button key={id} className={tab === id ? 'selected' : ''} onClick={() => setTab(id)}><span>{icon}</span>{title}</button>)}</nav>
    {panelError && <div className="form-error manage-error">{panelError}</div>}
    {tab === 'console' && <><pre className="terminal-output" ref={outputRef}>{output || 'La salida de consola aparecerá aquí.\n'}<span className="terminal-cursor">▌</span></pre><form className="terminal-command" onSubmit={sendCommand}><span>&gt;</span><input value={command} onChange={(event) => setCommand(event.target.value)} placeholder={ready ? 'Escribe un comando…' : status} disabled={!ready} autoComplete="off" /><button className="primary-button" disabled={!ready || !command.trim()}>Enviar</button></form></>}
    {tab === 'files' && <div className="file-browser" onClick={() => contextMenu && setContextMenu(null)}><div className="file-toolbar"><button className="secondary-button" disabled={!folder} onClick={() => setFolder(parentFolder)}>← Subir</button><code>servers/{server.dataDirectory || server.id}/{folder}</code><button className="secondary-button" onClick={() => chooseFileUpload(folder)}>＋ Archivo</button><button className="secondary-button" onClick={() => void refreshFiles(folder)}>↻</button><input ref={fileUploadRef} type="file" hidden onChange={uploadFile} /></div><div className="file-browser-body"><div className="file-list">{filesBusy ? <small>Cargando…</small> : entries.map((entry) => { const entryPath = [folder, entry.name].filter(Boolean).join('/'); return <button key={entry.name} className={filePath === entryPath ? 'active' : ''} onClick={(event) => { event.stopPropagation(); entry.type === 'directory' ? setFolder(entryPath) : void openFile(entryPath); }} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); setContextMenu({ x: Math.min(event.clientX, window.innerWidth - 205), y: Math.min(event.clientY, window.innerHeight - (entry.type === 'directory' ? 170 : 115)), path: entryPath, type: entry.type, name: entry.name }); }}><span>{entry.type === 'directory' ? '▸' : '▤'}</span>{entry.name}</button>; })}</div><div className="file-editor">{filePath ? <><div className="file-toolbar"><b>{filePath}</b><button className="primary-button" onClick={() => void saveFile()} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button></div><textarea spellCheck={false} value={fileContent} onChange={(event) => setFileContent(event.target.value)} /></> : <div className="file-placeholder">Selecciona un archivo para verlo o editarlo.</div>}</div></div>{contextMenu && <div className="file-context-menu" style={{ left: contextMenu.x, top: contextMenu.y }} onClick={(event) => event.stopPropagation()}>{contextMenu.type === 'directory' && <button onClick={() => { setFolder(contextMenu.path); setContextMenu(null); }}>▸ Abrir carpeta</button>}{contextMenu.type === 'directory' && <button onClick={() => chooseFileUpload(contextMenu.path)}>↑ Subir archivo aquí</button>}<button onClick={() => void downloadSelected()}>↓ Descargar {contextMenu.type === 'directory' ? '(.tar.gz)' : ''}</button><button className="danger" onClick={() => void deleteSelected()}>× Borrar {contextMenu.type === 'directory' ? 'carpeta y contenido' : 'archivo'}</button></div>}</div>}
    {tab === 'properties' && <div className="properties-panel"><div className="properties-intro"><div><h3>Configuración del mundo</h3><p>Los cambios se escriben en server.properties. Algunos se aplican al reiniciar.</p></div><button className="primary-button" onClick={() => void saveProperties()} disabled={saving || !filePath}>{saving ? 'Guardando…' : 'Guardar cambios'}</button></div>{filesBusy ? <div className="file-placeholder">Cargando configuración…</div> : <div className="property-grid">{propertyFields.map((field) => <label key={field.key} className="property-field"><span>{field.label}</span>{field.type === 'boolean' ? <select className="text-input" value={properties[field.key] || 'true'} onChange={(event) => setProperties((current) => ({ ...current, [field.key]: event.target.value }))}><option value="true">Sí</option><option value="false">No</option></select> : field.type === 'select' ? <select className="text-input" value={properties[field.key] || field.options![0]} onChange={(event) => setProperties((current) => ({ ...current, [field.key]: event.target.value }))}>{field.options!.map((option) => <option key={option}>{option}</option>)}</select> : <input className="text-input" type={field.type} value={properties[field.key] ?? (field.key === 'motd' ? 'A Minecraft Server' : '')} onChange={(event) => setProperties((current) => ({ ...current, [field.key]: event.target.value }))} />}</label>)}</div>}</div>}
    {tab === 'settings' && <form className="server-settings" onSubmit={saveSettings}><div className="properties-intro"><div><h3>Servidor y contenedor</h3><p>Los cambios de puerto o recursos recrean el contenedor automáticamente si está en ejecución.</p></div></div><label className="property-field"><span>Nombre en el panel</span><input className="text-input" value={name} onChange={(event) => setName(event.target.value)} maxLength={40} required /></label><div className="property-grid"><label className="property-field"><span>Puerto TCP/UDP</span><input className="text-input" type="number" min="25565" max="65535" value={port} onChange={(event) => setPort(event.target.value)} required /></label><label className="property-field"><span>Límite de memoria (MB)</span><input className="text-input" type="number" min="512" max="131072" step="256" value={ram} onChange={(event) => setRam(event.target.value)} required /></label><label className="property-field"><span>Límite de CPU (cores)</span><input className="text-input" type="number" min="0.5" max="64" step="0.5" value={cpu} onChange={(event) => setCpu(event.target.value)} required /></label></div><div className="storage-info"><span>DATOS DEL CONTENEDOR DOCKER</span><code>Carpeta del host: servers/{server.dataDirectory || server.id}</code><code>Montaje: /data · Contenedor: mc-{server.id}</code><code>Red: host · Reinicio: unless-stopped</code><small>Los archivos son persistentes y editables desde el host. La ruta de almacenamiento se mantiene fija para conservar los datos existentes.</small></div><div className="modal-actions"><button className="primary-button" disabled={saving}>{saving ? 'Aplicando…' : 'Guardar ajustes'}</button></div></form>}
    </section></div>;
}

function ModsPage({ servers, onNotice }: { servers: MinecraftServer[]; onNotice: (notice: string) => void }) {
  const compatibleServers = servers.filter((server) => ['FORGE', 'FABRIC', 'NEOFORGE'].includes(server.template));
  const [serverId, setServerId] = useState(compatibleServers[0]?.id || '');
  const [provider, setProvider] = useState<'modrinth' | 'curseforge'>('modrinth');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MarketplaceMod[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadingId, setLoadingId] = useState('');
  const [error, setError] = useState('');
  const uploadRef = useRef<HTMLInputElement | null>(null);
  const selectedServer = compatibleServers.find((server) => server.id === serverId);
  const search = async (event: FormEvent) => {
    event.preventDefault(); if (!serverId || !query.trim()) return;
    setBusy(true); setError('');
    try { setResults(await api.searchMods(serverId, provider, query.trim())); }
    catch (reason) { setResults([]); setError(reason instanceof Error ? reason.message : 'No se pudo buscar mods.'); }
    finally { setBusy(false); }
  };
  const install = async (mod: MarketplaceMod) => {
    if (!selectedServer) return;
    setLoadingId(mod.projectId); setError('');
    try { const result = await api.installMarketplaceMod({ serverId, provider, projectId: mod.projectId, fileId: mod.fileId }); onNotice(`${result.filename} instalado en mods/. Reinicia el servidor para cargarlo.`); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo instalar el mod.'); }
    finally { setLoadingId(''); }
  };
  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file || !serverId) return;
    try { await api.uploadMod(serverId, file); onNotice(`${file.name} subido a mods/. Reinicia el servidor para cargarlo.`); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo subir el mod.'); }
  };

  return <section className="mods-workspace"><div className="mods-heading"><div><div className="eyebrow"><span className="eyebrow-line" />MOD LIBRARY</div><h2>Mods para tu servidor</h2><p>Busca versiones compatibles en Modrinth o CurseForge, o sube un archivo .jar.</p></div><label className="mods-server-select"><span>SERVIDOR</span><select className="text-input" value={serverId} onChange={(event) => { setServerId(event.target.value); setResults([]); }}><option value="">Elige un servidor con loader</option>{compatibleServers.map((server) => <option key={server.id} value={server.id}>{server.name} · {server.template} · {server.minecraftVersion}</option>)}</select></label></div>
    {!compatibleServers.length ? <div className="mods-empty"><div className="empty-art mod-art"><span>✳</span></div><h3>Necesitas un servidor con loader</h3><p>La gestión de mods está disponible en servidores Forge, NeoForge y Fabric.</p></div> : <>
      <div className="mods-toolbar"><div className="provider-tabs"><button className={provider === 'modrinth' ? 'selected' : ''} onClick={() => { setProvider('modrinth'); setResults([]); }}>Modrinth</button><button className={provider === 'curseforge' ? 'selected' : ''} onClick={() => { setProvider('curseforge'); setResults([]); }}>CurseForge</button></div><button className="secondary-button mods-upload" onClick={() => uploadRef.current?.click()} disabled={!serverId}>＋ Subir .jar</button><input ref={uploadRef} type="file" accept=".jar,application/java-archive" hidden onChange={upload} /></div>
      <form className="mods-search" onSubmit={search}><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Busca mods por nombre…" /><button className="primary-button" disabled={busy || !serverId || !query.trim()}>{busy ? 'Buscando…' : 'Buscar'}</button></form>
      {selectedServer && <div className="mods-filter-note">Filtrando para Minecraft {selectedServer.minecraftVersion} · {selectedServer.template.toLowerCase()}</div>}
      {error && <div className="form-error">{error}</div>}
      {busy ? <div className="loading-row"><span className="loader" /> Buscando mods compatibles…</div> : results.length ? <div className="mods-results">{results.map((mod) => <article className="mod-result" key={`${mod.provider}-${mod.projectId}`}>{mod.icon ? <img src={mod.icon} alt="" /> : <div className="mod-placeholder">✳</div>}<div className="mod-result-info"><div className="mod-result-title"><h3>{mod.title}</h3><span>{provider === 'modrinth' ? 'MODRINTH' : 'CURSEFORGE'}</span></div><p>{mod.description}</p><small>{mod.downloads.toLocaleString()} descargas · compatible con {selectedServer?.minecraftVersion}</small></div><div className="mod-result-actions">{mod.projectUrl && <a href={mod.projectUrl} target="_blank" rel="noreferrer" className="secondary-button">Detalles ↗</a>}<button className="primary-button" onClick={() => void install(mod)} disabled={loadingId === mod.projectId || !mod.fileId}>{loadingId === mod.projectId ? 'Instalando…' : 'Instalar'}</button></div></article>)}</div> : query && !error ? <div className="mods-empty small-empty"><h3>No hay resultados todavía</h3><p>Prueba con otro nombre o comprueba que el servidor tenga el loader y versión elegidos.</p></div> : <div className="mods-empty small-empty"><h3>Encuentra tu próximo mod</h3><p>Los resultados se filtran automáticamente por el loader y la versión de Minecraft del servidor.</p></div>}
    </>}</section>;
}

function AuthScreen({ onAuthenticated }: { onAuthenticated: (user: User, token: string) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result = mode === 'login' ? await api.login(email, password) : await api.register(email, password);
      onAuthenticated(result.user, result.token);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo conectar con la API.'); }
    finally { setBusy(false); }
  };
  return <div className="auth-screen"><div className="auth-left"><Brand /><div className="auth-message"><div className="eyebrow"><span className="eyebrow-line" />YOUR WORLD, YOUR RULES</div><h1>Make room<br />for <em>adventure.</em></h1><p>Your Minecraft worlds, one beautifully simple control panel. Self-hosted, open source, always yours.</p><div className="auth-points"><span><b>✳</b> No subscriptions. No limits.</span><span><b>✳</b> Your hardware, your rules.</span></div></div><div className="auth-footer">© 2025 BLOCKHOST <span>BUILT FOR YOUR NEXT WORLD ✳</span></div><div className="auth-orbit orbit-a"/><div className="auth-orbit orbit-b"/><div className="auth-cube">▦</div></div><div className="auth-right"><div className="auth-card"><div className="auth-small-mark">✳ &nbsp; BLOCKHOST PANEL</div><h2>{mode === 'login' ? 'Welcome back.' : 'Start your world.'}</h2><p>{mode === 'login' ? 'Sign in to pick up where you left off.' : 'Create your account and build something great.'}</p><div className="auth-tabs"><button className={mode === 'login' ? 'chosen' : ''} onClick={() => { setMode('login'); setError(''); }}>Sign in</button><button className={mode === 'register' ? 'chosen' : ''} onClick={() => { setMode('register'); setError(''); }}>Create account</button></div><form onSubmit={submit}><label htmlFor="email">EMAIL ADDRESS</label><input id="email" className="text-input" type="email" placeholder="you@example.com" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /><div className="password-label"><label htmlFor="password">PASSWORD</label>{mode === 'login' && <button type="button" onClick={() => setError('Password reset is not configured yet.')}>Forgot password?</button>}</div><input id="password" className="text-input" type="password" placeholder="At least 8 characters" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required />{error && <div className="form-error">{error}</div>}<button className="primary-button auth-submit" disabled={busy}>{busy ? 'Please wait...' : mode === 'login' ? <>Sign in <span>→</span></> : <>Create account <span>→</span></>}</button></form><div className="auth-secure"><span>◈</span> Your credentials stay on your own server.</div></div><div className="auth-right-footer">OPEN SOURCE · SELF-HOSTED <span>PRIVACY FIRST</span></div></div></div>;
}

export default App;
