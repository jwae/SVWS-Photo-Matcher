import fs from 'node:fs';

export function loadConfig(configPath) {
  try {
    const text = fs.readFileSync(configPath, 'utf8');
    let section = '';
    let serverName = '';
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith(';') || line.startsWith('#')) continue;
      if (/^\[.*\]$/.test(line)) {
        section = line.slice(1, -1).trim().toLowerCase();
        continue;
      }
      const separator = line.indexOf('=');
      if (section === 'svws' && separator >= 0 && line.slice(0, separator).trim().toLowerCase() === 'server') {
        serverName = line.slice(separator + 1).trim();
      }
    }
    if (serverName) {
      const url = new URL(/^https?:\/\//i.test(serverName) ? serverName : `https://${serverName}`);
      if (!url.hostname || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Invalid server');
      serverName = url.origin;
    }
    return { serverName };
  } catch (error) {
    if (error.code === 'ENOENT') return { serverName: '' };
    return { serverName: '', warning: 'config.ini konnte nicht gelesen werden oder enthält eine ungültige Serveradresse. Bitte [svws] und server prüfen.' };
  }
}
