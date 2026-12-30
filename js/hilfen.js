const NS = 'http://www.w3.org/2000/svg';

function baue(knoten, attribute, kinder) {
  for (const [k, v] of Object.entries(attribute ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) knoten.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked') knoten[k] = v;
    else knoten.setAttribute(k, v === true ? '' : v);
  }
  knoten.append(...kinder.flat(3).filter(k => k != null && k !== false));
  return knoten;
}

/** Baut Elemente; Texte landen immer als Text, nie als HTML. */
export const el = (name, attribute, ...kinder) => baue(document.createElement(name), attribute, kinder);
export const svg = (name, attribute, ...kinder) => baue(document.createElementNS(NS, name), attribute, kinder);

const PFADE = {
  uebersicht: 'M4 13a8 8 0 1 1 16 0M12 13l4-4M7 18h10',
  statistik: 'M4 19V5M4 19h16M7 15l4-5 3 3 5-7',
  eintraege: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  neu: 'M12 5v14M5 12h14',
  kamera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  mehr: 'M5 12h.01M12 12h.01M19 12h.01',
  zurueck: 'M15 5l-7 7 7 7',
  zapf: 'M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M4 20h11M7 8h5M14 12h2a1 1 0 0 1 1 1v4a1.5 1.5 0 0 0 3 0V9l-3-3',
  frage: 'M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18h.01',
  stift: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  papierkorb: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  zu: 'M6 6l12 12M18 6L6 18',
};
export const symbol = name => svg('svg', { viewBox: '0 0 24 24', class: 'symbol', 'aria-hidden': 'true' }, svg('path', { d: PFADE[name] }));

export const zahl = (w, n = 2) => w == null || Number.isNaN(w) ? '–' : w.toLocaleString('de-DE', { minimumFractionDigits: n, maximumFractionDigits: n });
export const geld = (w, n = 2, waehrung = 'EUR') => w == null ? '–' : w.toLocaleString('de-DE', { style: 'currency', currency: waehrung, minimumFractionDigits: n, maximumFractionDigits: n });
export const tag = z => `${z.slice(8, 10)}.${z.slice(5, 7)}.${z.slice(0, 4)}`;
export const lies = t => { const s = t.trim().replace(',', '.'); return s && Number.isFinite(+s) ? +s : null; };

let timer;
export function meldung(text) {
  const m = document.getElementById('meldung');
  m.textContent = text;
  m.classList.add('sichtbar');
  clearTimeout(timer);
  timer = setTimeout(() => m.classList.remove('sichtbar'), 4500);
}
