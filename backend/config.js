import fs from 'node:fs';

const freeConfig = () => ({ mode: 'free', serverName: '', schools: [] });

function normalizeServer(value) {
  if (!value) return '';
  const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Ungültige Serveradresse. Bitte server prüfen (nur HTTP(S)-Host und Port, ohne Zugangsdaten oder Pfad).');
  }
  return url.origin;
}

export function loadConfig(configPath) {
  try {
    const text = fs.readFileSync(configPath, 'utf8');
    const sections = new Map();
    let section;
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || /^[;#]/.test(line)) continue;
      if (line.startsWith('[')) {
        if (!/^\[[^\]]+\]$/.test(line)) throw new Error('Ungültiger INI-Abschnitt.');
        const key = line.slice(1, -1).trim().toLowerCase();
        section = undefined;
        if (/^svws/.test(key)) {
          if (!/^svws(?:[1-9]\d*)?$/.test(key)) throw new Error('Erwartet wird [svws] oder ein nummerierter Abschnitt wie [svws1].');
          if (sections.has(key)) throw new Error('SVWS-Abschnitte dürfen nicht mehrfach vorkommen.');
          section = {};
          sections.set(key, section);
        }
        continue;
      }
      if (!section) continue;
      const separator = line.indexOf('=');
      if (separator < 0) throw new Error('Ungültiger Eintrag: erwartet wird Schlüssel=Wert.');
      const key = line.slice(0, separator).trim().toLowerCase();
      if (!['server', 'schema', 'name'].includes(key)) continue;
      if (Object.hasOwn(section, key)) throw new Error('Server, Schema und Name dürfen je Abschnitt nur einmal vorkommen.');
      section[key] = line.slice(separator + 1).trim();
    }
    if (sections.has('svws') && sections.size > 1) throw new Error('[svws] und nummerierte SVWS-Abschnitte dürfen nicht gemischt werden.');
    const numbered = !sections.has('svws');
    const schools = [];
    for (const [id, entry] of sections) {
      if (numbered && (!entry.server || !entry.schema || !entry.name)) throw new Error('In jedem nummerierten SVWS-Abschnitt sind server, schema und name erforderlich.');
      if (entry.schema && !entry.server) throw new Error('Ein Schema ohne Server ist nicht zulässig.');
      if (entry.schema && (/[\s/\\?#%\u0000-\u001f]/.test(entry.schema) || ['.', '..'].includes(entry.schema))) throw new Error('Ungültiges Schema: bitte einen einfachen Datenbankschemanamen angeben.');
      const serverName = normalizeServer(entry.server);
      if (!entry.schema) return { ...freeConfig(), mode: serverName ? 'server' : 'free', serverName };
      schools.push({ id, serverName, dbName: entry.schema, name: entry.name || entry.schema });
    }
    if (!schools.length) return freeConfig();
    return { mode: schools.length === 1 ? 'school' : 'multi', serverName: schools.length === 1 ? schools[0].serverName : '', schools };
  } catch (error) {
    if (error.code === 'ENOENT') return freeConfig();
    // Never expose invalid values, which might contain credentials.
    const detail = error instanceof TypeError || error.code ? 'Datei nicht lesbar oder ungültige Serveradresse.' : error.message;
    return { mode: 'invalid', serverName: '', schools: [], warning: `config.ini: ${detail}` };
  }
}
