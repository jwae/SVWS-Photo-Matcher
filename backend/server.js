import express from 'express';
import { randomBytes } from 'node:crypto';
import { loadConfig } from './config.js';
import { getPermissionResult } from './permissions.js';
import axios from 'axios';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadKlassenUndSchueler } from '../lib/loadKlassenUndSchueler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const distDir = path.join(projectRoot, 'dist');
export function createBackend({ accessToken, createHttpsAgent, configPath = path.join(projectRoot, 'config.ini') } = {}) {
const app = express();
const startupConfig = loadConfig(configPath);
const bound = ['school', 'multi'].includes(startupConfig.mode);
// Per backend, per browser session; never persisted or shared between users.
const sessions = new Map();
function removeSession(token) {
  const session = sessions.get(token);
  if (!session) return;
  session.controller.abort();
  clearTimeout(session.timer);
  sessions.delete(token);
}
function getSession(req) {
  return sessions.get(req.headers['x-svws-session']);
}

if (accessToken) {
  app.use((req, res, next) => {
    if (req.headers['x-sfm-desktop-token'] !== accessToken) return res.sendStatus(403);
    next();
  });
}

app.use(express.json({ limit: '15mb' }));

app.get('/api/svws/meta/config', (_req, res) => {
  res.set('Cache-Control', 'no-store').json(startupConfig);
});

app.use('/api/svws', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (startupConfig.mode === 'invalid') return res.status(503).json({ title: 'Ungültige Konfiguration', details: startupConfig.warning });
  next();
});

app.post('/api/svws/meta/logout', (req, res) => {
  removeSession(req.headers['x-svws-session']);
  res.sendStatus(204);
});

function normalizeServerBase(input) {
  let value = String(input ?? '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  return new URL(value).origin;
}

function isIpAddress(hostname) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname);
}

function analyzeServerUrl(url) {
  try {
    const parsed = new URL(url.trim());
    return {
      isHttps: parsed.protocol === 'https:',
      hostname: parsed.hostname,
      isIp: isIpAddress(parsed.hostname),
    };
  } catch {
    return null;
  }
}

function buildHttpsAgent(serverBase, allowTestIp) {
  const info = analyzeServerUrl(serverBase);
  if (allowTestIp === true && info?.isHttps) {
    return new https.Agent({ rejectUnauthorized: false });
  }
  return undefined;
}

function createSvwsClient({ serverBase, dbName = '', credentials, allowTestIp = false, authorizationHeader, signal, timeout = 15000 }) {
  const normalizedBase = normalizeServerBase(serverBase);
  const baseURL = dbName ? `${normalizedBase}/db/${dbName}` : normalizedBase;
  const headers = {};

  if (authorizationHeader) headers.Authorization = authorizationHeader;

  return axios.create({
    baseURL,
    signal,
    maxRedirects: bound ? 0 : 21,
    timeout,
    auth: credentials,
    headers,
    httpsAgent: (createHttpsAgent ?? buildHttpsAgent)(normalizedBase, allowTestIp),
  });
}

function describeTarget(err) {
  const url = err?.config?.baseURL || err?.config?.url || '';

  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ''}`;
  } catch {
    return url || 'unbekanntes Ziel';
  }
}

function buildDiagnosticSuffix(err) {
  const parts = [];
  if (err?.code) parts.push(`Code=${err.code}`);
  if (err?.errno) parts.push(`Errno=${err.errno}`);
  if (err?.syscall) parts.push(`Syscall=${err.syscall}`);
  if (err?.hostname) parts.push(`Host=${err.hostname}`);
  if (err?.address) parts.push(`Adresse=${err.address}`);
  if (err?.port) parts.push(`Port=${err.port}`);
  return parts.length > 0 ? `\nDiagnose: ${parts.join(', ')}` : '';
}

function buildResponseSnippet(data) {
  if (data == null) return '';
  if (typeof data === 'string') {
    const compact = data.replace(/\s+/g, ' ').trim();
    return compact ? `\nAntwortauszug: ${compact.slice(0, 220)}` : '';
  }

  try {
    return `\nAntwortauszug: ${JSON.stringify(data).slice(0, 220)}`;
  } catch {
    return '';
  }
}

function formatAxiosError(err) {
  const target = describeTarget(err);
  const diagnosticSuffix = buildDiagnosticSuffix(err);

  if (err?.response) {
    const status = err.response.status;
    return {
      status,
      body: {
        title: `Server antwortet, aber mit Fehler (${status})`,
        details:
          status === 401 || status === 403
            ? `Der Server ${target} ist erreichbar, aber Login/Authentifizierung ist fehlgeschlagen (Benutzer/Passwort pruefen).${buildResponseSnippet(err.response?.data)}`
            : `Der Server ${target} ist erreichbar, aber der angefragte Endpunkt liefert einen Fehler.${buildResponseSnippet(err.response?.data)}`,
      },
    };
  }

  if (err?.code === 'ECONNABORTED') {
    return {
      status: 504,
      body: {
        title: 'Zeitueberschreitung',
        details: `Der Server ${target} antwortet nicht rechtzeitig.${diagnosticSuffix}`,
      },
    };
  }

  if (
    err?.code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    err?.code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
    err?.code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    err?.code === 'CERT_HAS_EXPIRED' ||
    err?.code === 'ERR_TLS_CERT_ALTNAME_INVALID'
  ) {
    return {
      status: 502,
      body: {
        title: 'Zertifikatsfehler',
        details: `Die HTTPS-Verbindung zu ${target} scheitert am Zertifikat oder Hostnamen. Aktiviere testweise den Modus fuer lokale Hosts/IPs.${diagnosticSuffix}`,
      },
    };
  }

  if (err?.code === 'ENOTFOUND' || err?.code === 'EAI_AGAIN') {
    return {
      status: 502,
      body: {
        title: 'DNS-/Namensaufloesung fehlgeschlagen',
        details: `Der Host von ${target} konnte vom Backend nicht aufgeloest werden.${diagnosticSuffix}`,
      },
    };
  }

  if (err?.code === 'ECONNREFUSED') {
    return {
      status: 502,
      body: {
        title: 'Verbindung abgelehnt',
        details: `Zu ${target} konnte eine TCP-Verbindung aufgebaut werden, aber der Zielport lehnt die Verbindung ab.${diagnosticSuffix}`,
      },
    };
  }

  if (err?.code === 'ETIMEDOUT') {
    return {
      status: 504,
      body: {
        title: 'Netzwerk-Timeout',
        details: `Die Verbindung zu ${target} ist in ein Timeout gelaufen.${diagnosticSuffix}`,
      },
    };
  }

  if (err?.code === 'ECONNRESET') {
    return {
      status: 502,
      body: {
        title: 'Verbindung wurde zurueckgesetzt',
        details: `Die Verbindung zu ${target} wurde waehrend des Aufbaus oder der Antwort vom Ziel geschlossen.${diagnosticSuffix}`,
      },
    };
  }

  return {
    status: 502,
    body: {
      title: 'Keine Antwort vom Server',
      details: `Der Server ${target} ist nicht erreichbar oder die Verbindung wird blockiert (Netzwerk, Firewall, DNS oder Zertifikat).${diagnosticSuffix}`,
    },
  };
}

function sendAxiosError(res, err) {
  const { status, body } = formatAxiosError(err);
  res.status(status).json(body);
}

function getProxyConfigFromHeaders(req) {
  return {
    serverBase: req.headers['x-svws-server-base'],
    dbName: req.headers['x-svws-db-name'],
    allowTestIp: req.headers['x-svws-allow-test-ip'] === '1',
    authorizationHeader: req.headers.authorization,
  };
}

app.post('/api/svws/meta/schemata', async (req, res) => {
  if (bound) return res.status(403).json({ title: 'Feste Schulkonfiguration', details: 'Die Schemaabfrage ist in dieser Betriebsart gesperrt.' });
  const { serverName, credentials, allowTestIp = false } = req.body ?? {};

  if (!serverName) {
    res.status(400).json({ title: 'Fehlende Server-Adresse', details: 'Bitte eine Server-Adresse angeben.' });
    return;
  }

  try {
    const client = createSvwsClient({
      serverBase: serverName,
      credentials,
      allowTestIp,
      timeout: 6000,
    });
    const response = await client.get('/config/db/schemata');
    res.json(response.data);
  } catch (err) {
    sendAxiosError(res, err);
  }
});

app.post('/api/svws/meta/login', async (req, res) => {
  if (getSession(req)) return res.status(409).json({ title: 'Bitte zuerst abmelden.' });
  const { credentials, allowTestIp = false, schoolId } = req.body ?? {};
  const school = bound ? (startupConfig.schools.length === 1 && !schoolId
    ? startupConfig.schools[0] : startupConfig.schools.find(entry => entry.id === schoolId)) : null;
  if (bound && !school) return res.status(400).json({ title: 'Bitte wählen Sie Ihre Schule.' });
  const { serverName, dbName } = school ?? req.body ?? {};

  const hasUsername = typeof credentials?.username === 'string' && credentials.username.length > 0;
  const hasPassword = typeof credentials?.password === 'string';

  if (!serverName || !dbName || !hasUsername || !hasPassword) {
    res.status(400).json({ title: 'Fehlende Login-Daten', details: 'Server, Schema und Zugangsdaten sind erforderlich.' });
    return;
  }

  try {
    const client = createSvwsClient({
      serverBase: serverName,
      dbName,
      credentials,
      allowTestIp,
    });

    const permissionResponse = await client.get('/benutzer/angemeldet/daten');
    const permissionResult = getPermissionResult(permissionResponse.data);

    if (!permissionResult.canViewSchueler) {
      res.json({
        canViewSchueler: false,
        canEditSchueler: false,
        klassenListe: [],
      });
      return;
    }

    const { klassenListe, schulSchueler } = await loadKlassenUndSchueler(client, { mitSchulliste: true });
    let sessionToken;
    if (bound) {
      sessionToken = randomBytes(32).toString('hex');
      const timer = setTimeout(() => removeSession(sessionToken), 12 * 60 * 60 * 1000);
      timer.unref();
      sessions.set(sessionToken, {
        serverBase: school.serverName, dbName: school.dbName,
        credentials: { username: credentials.username, password: credentials.password },
        allowTestIp, controller: new AbortController(), timer,
      });
    }
    res.json({
      sessionToken,
      canViewSchueler: true,
      canEditSchueler: permissionResult.canEditSchueler,
      klassenListe,
      schulSchueler,
    });
  } catch (err) {
    sendAxiosError(res, err);
  }
});

app.all(/^\/api\/svws\/db(?:\/.*)?$/, async (req, res) => {
  const session = getSession(req);
  if (bound && !session) return res.status(401).json({ message: 'Sitzung abgelaufen. Bitte erneut anmelden.' });
  const { serverBase, dbName, allowTestIp, authorizationHeader, credentials } = bound ? session : getProxyConfigFromHeaders(req);

  if (!serverBase || !dbName) {
    res.status(400).json({ message: 'Missing x-svws-server-base or x-svws-db-name header.' });
    return;
  }

  const requestUrl = new URL(req.originalUrl, 'http://localhost');
  const targetPath = requestUrl.pathname.replace(/^\/api\/svws\/db/, '') || '/';

  // Constrain the proxy to the existing student-photo route. In particular,
  // encoded slashes/dot segments must never escape the bound database schema.
  if (bound && (!/^\/schueler\/\d+\/stammdaten$/.test(targetPath) || !['GET', 'PATCH'].includes(req.method))) {
    return res.status(403).json({ message: 'Dieser Zugriff ist nicht freigegeben.' });
  }
  try {
    const client = createSvwsClient({
      credentials,
      signal: session?.controller.signal,
      serverBase,
      dbName,
      allowTestIp,
      authorizationHeader,
      timeout: 30000,
    });

    const response = await client.request({
      method: req.method,
      url: `${targetPath}${requestUrl.search}`,
      data: req.body,
      headers: {
        'content-type': req.headers['content-type'],
      },
      validateStatus: () => true,
    });

    if (session?.controller.signal.aborted) return res.sendStatus(401);
    res.status(response.status).set('Content-Type', response.headers['content-type'] || 'application/json').send(response.data);
  } catch (err) {
    sendAxiosError(res, err);
  }
});

if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

return app;
}

export function startBackend({ port = 0, host = '127.0.0.1', ...options } = {}) {
  return new Promise((resolve, reject) => {
    const server = createBackend(options).listen(port, host, () => resolve(server));
    server.once('error', reject);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const host = process.env.HOST || '127.0.0.1';
  startBackend({ port: Number(process.env.PORT || 3100), host }).then((server) => {
    console.log(`SVWS backend listening on ${server.address().address}:${server.address().port}`);
  }).catch((error) => {
    console.error('Backend konnte nicht gestartet werden:', error.message);
    process.exitCode = 1;
  });
}
