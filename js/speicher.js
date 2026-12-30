// Alles liegt nur in der Datenbank dieses Geräts (IndexedDB).
let db;

const oeffne = () => db ??= new Promise((ok, nein) => {
  const r = indexedDB.open('tankbuch', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('eintraege', { keyPath: 'id' });
    r.result.createObjectStore('fotos');
  };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { db = undefined; nein(r.error); };
});

async function vorgang(modus, tun) {
  const d = await oeffne();
  return new Promise((ok, nein) => {
    const t = d.transaction(['eintraege', 'fotos'], modus);
    const r = tun(t.objectStore('eintraege'), t.objectStore('fotos'));
    t.oncomplete = () => ok(r?.result);
    t.onerror = t.onabort = () => nein(t.error);
  });
}

export const alleEintraege = () => vorgang('readonly', e => e.getAll());
export const loesche = id => vorgang('readwrite', (e, f) => { e.delete(id); f.delete(id); });

// Fotos als ArrayBuffer: Safari hatte wiederholt Fehler mit Blobs in IndexedDB.
export async function ladeFoto(id) {
  const b = await vorgang('readonly', (_, f) => f.get(id));
  return b ? new Blob([b], { type: 'image/jpeg' }) : null;
}

export async function sichere(eintrag, foto) {
  const b = foto ? await foto.arrayBuffer() : null;
  await vorgang('readwrite', (e, f) => { e.put(eintrag); if (b) f.put(b, eintrag.id); });
}

const zuBase64 = b => new Promise((ok, nein) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1));
  r.onerror = () => nein(r.error);
  r.readAsDataURL(b);
});

/** Ein Eintrag je Zeile, damit auch große Backups wenig Speicher brauchen. */
export async function backup() {
  const teile = ['{"format":"tankbuch","version":1,"eintraege":[\n'];
  const alle = await alleEintraege();
  for (let i = 0; i < alle.length; i++) {
    const foto = alle[i].foto ? await ladeFoto(alle[i].id) : null;
    teile.push(JSON.stringify({ ...alle[i], bild: foto ? await zuBase64(foto) : undefined }), i < alle.length - 1 ? ',\n' : '\n');
  }
  teile.push(']}');
  return new Blob(teile, { type: 'application/json' });
}

export async function leseBackup(datei) {
  let inhalt;
  try { inhalt = JSON.parse(await datei.text()); } catch { throw new Error('Die Datei ist kein lesbares Tankbuch-Backup.'); }
  if (inhalt?.format !== 'tankbuch' || !Array.isArray(inhalt.eintraege)) throw new Error('Die Datei ist kein Tankbuch-Backup.');
  for (const e of inhalt.eintraege)
    if (typeof e.id !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(e.zeitpunkt)) throw new Error('Das Backup enthält einen beschädigten Eintrag.');
  // Alles in einem Vorgang: entweder kommt das ganze Backup an oder nichts.
  const fertig = inhalt.eintraege.map(({ bild, ...e }) => [e, bild ? Uint8Array.from(atob(bild), c => c.charCodeAt(0)).buffer : null]);
  await vorgang('readwrite', (es, fs) => { for (const [e, b] of fertig) { es.put(e); if (b) fs.put(b, e.id); } });
  return fertig.length;
}
