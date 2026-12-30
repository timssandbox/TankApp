import { liesBeleg, kombiniere } from './belegleser.js';

let arbeiter, zaehler = 0;
const offen = new Map();

function sende(daten, transfer = []) {
  if (!arbeiter) {
    arbeiter = new Worker(new URL('./ocr-worker.js', import.meta.url), { type: 'module' });
    arbeiter.onmessage = ({ data }) => {
      const p = offen.get(data.id);
      offen.delete(data.id);
      data.fehler ? p?.reject(new Error(data.fehler)) : p?.resolve(data);
    };
    arbeiter.onerror = e => {
      for (const p of offen.values()) p.reject(new Error(e.message || 'Texterkennung abgestürzt'));
      offen.clear(); arbeiter = undefined;
    };
  }
  return new Promise((resolve, reject) => {
    const id = ++zaehler;
    offen.set(id, { resolve, reject });
    arbeiter.postMessage({ ...daten, id }, transfer);
  });
}

export const ladeErkennung = () => sende({ art: 'laden' });

/** Liest ein Foto. Gibt Belegdaten und ein zugeschnittenes JPEG zurück. */
export async function liesFoto(datei) {
  const voll = await createImageBitmap(datei);
  const s = Math.min(1, 3000 / Math.max(voll.width, voll.height));
  const bild = s < 1 ? await createImageBitmap(voll, { resizeWidth: Math.round(voll.width * s), resizeHeight: Math.round(voll.height * s), resizeQuality: 'high' }) : voll;
  const erster = await sende({ bild });
  let daten = liesBeleg(erster.stuecke);
  const fertig = d => d.geprueft && d.tag && d.kraftstoff && d.ort;
  let zweiter;
  if (!fertig(daten)) {
    zweiter = await sende({ bild, kontrast: true });
    daten = kombiniere(daten, liesBeleg(zweiter.stuecke));
  }
  return { daten, foto: await zuschneiden(bild, erster.feld), stuecke: [erster.stuecke, zweiter?.stuecke] };
}

async function zuschneiden(bild, f) {
  const s = Math.min(1, 1800 / f.h, 1100 / f.b);
  const c = document.createElement('canvas');
  c.width = Math.round(f.b * s); c.height = Math.round(f.h * s);
  c.getContext('2d').drawImage(bild, f.x, f.y, f.b, f.h, 0, 0, c.width, c.height);
  return new Promise((ok, nein) => c.toBlob(b => b ? ok(b) : nein(new Error('Foto konnte nicht gespeichert werden')), 'image/jpeg', 0.75));
}
