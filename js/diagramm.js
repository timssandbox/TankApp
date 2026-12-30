// Kleine SVG-Diagramme mit Antippen und Ziehen zum Ablesen.
import { el, svg, zahl } from './hilfen.js';

const B = 340, LINKS = 38, RECHTS = 8, OBEN = 10, UNTEN = 22;

function stufen(min, max, n = 4) {
  const roh = (max - min) / n || 1, p = 10 ** Math.floor(Math.log10(roh));
  const s = [1, 2, 2.5, 5, 10].map(f => f * p).find(s => s >= roh);
  const a = [];
  for (let v = Math.ceil(min / s - 1e-9) * s; v <= max + s * 1e-6; v += s) a.push(Math.abs(v) < s * 1e-6 ? 0 : v);
  return a;
}

function zeitachse(t0, t1) {
  const j0 = new Date(t0).getFullYear(), j1 = new Date(t1).getFullYear(), marken = [];
  if (j1 - j0 >= 2) for (let j = j0 + 1; j <= j1; j++) marken.push([+new Date(j, 0, 1), String(j)]);
  else {
    const d = new Date(new Date(t0).getFullYear(), new Date(t0).getMonth() + 1, 1), monate = (t1 - t0) / 2.63e9, schritt = Math.max(1, Math.ceil(monate / 5));
    for (; +d <= t1; d.setMonth(d.getMonth() + schritt)) marken.push([+d, d.toLocaleDateString('de-DE', { month: 'short' }).replace('.', '')]);
  }
  return marken;
}

/** serien: [{name, farbe, punkte: [{t, y, text}]}] */
export function linien({ serien, hoehe = 200, stellen = 2, linie, ruhetext }) {
  const alle = serien.flatMap(s => s.punkte.map(p => ({ ...p, farbe: s.farbe }))).sort((a, b) => a.t - b.t);
  const info = el('p', { class: 'ablesen', 'aria-live': 'polite' }, ruhetext);
  if (!alle.length) return el('div', {}, el('p', { class: 'leise' }, 'Keine Daten für diese Auswahl.'));
  let t0 = alle[0].t, t1 = alle.at(-1).t;
  if (t0 === t1) { t0 -= 864e6; t1 += 864e6; }
  const ys = alle.map(p => p.y), sp = (Math.max(...ys) - Math.min(...ys)) || 1;
  const y0 = Math.min(...ys) - sp * 0.08, y1 = Math.max(...ys) + sp * 0.08;
  const X = t => LINKS + (t - t0) / (t1 - t0) * (B - LINKS - RECHTS), Y = y => OBEN + (y1 - y) / (y1 - y0) * (hoehe - OBEN - UNTEN);
  const g = svg('svg', { viewBox: `0 0 ${B} ${hoehe}`, class: 'diagramm', role: 'img', 'aria-label': ruhetext });
  for (const v of stufen(y0, y1)) g.append(svg('line', { x1: LINKS, x2: B - RECHTS, y1: Y(v), y2: Y(v), class: 'raster' }), svg('text', { x: LINKS - 6, y: Y(v) + 3.5, 'text-anchor': 'end' }, zahl(v, stellen)));
  for (const [t, s] of zeitachse(t0, t1)) if (X(t) < B - 14) g.append(svg('text', { x: X(t), y: hoehe - 6, 'text-anchor': 'middle' }, s));
  if (linie != null) g.append(svg('line', { x1: LINKS, x2: B - RECHTS, y1: Y(linie), y2: Y(linie), class: 'mittel' }));
  for (const s of serien) {
    if (s.punkte.length > 1) g.append(svg('polyline', { points: s.punkte.map(p => `${X(p.t).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' '), style: `stroke:${s.farbe}`, class: 'linie' }));
    if (s.punkte.length < 25) for (const p of s.punkte) g.append(svg('circle', { cx: X(p.t), cy: Y(p.y), r: 4, style: `fill:${s.farbe}`, class: 'punkt' }));
  }
  const faden = svg('line', { y1: OBEN, y2: hoehe - UNTEN, class: 'faden', visibility: 'hidden' }), knopf = svg('circle', { r: 5, class: 'punkt', visibility: 'hidden' });
  g.append(faden, knopf);
  const zeige = e => {
    const r = g.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * B, y = (e.clientY - r.top) / r.height * hoehe;
    const p = alle.reduce((a, b) => Math.abs(X(b.t) - x) + Math.abs(Y(b.y) - y) * 0.05 < Math.abs(X(a.t) - x) + Math.abs(Y(a.y) - y) * 0.05 ? b : a);
    faden.setAttribute('x1', X(p.t)); faden.setAttribute('x2', X(p.t));
    knopf.setAttribute('cx', X(p.t)); knopf.setAttribute('cy', Y(p.y)); knopf.style.fill = p.farbe;
    faden.setAttribute('visibility', 'visible'); knopf.setAttribute('visibility', 'visible');
    info.textContent = p.text;
  };
  g.addEventListener('pointerdown', zeige);
  g.addEventListener('pointermove', zeige);
  return el('div', {}, info, g, serien.length > 1 && legende(serien));
}

export const legende = serien => el('div', { class: 'legende' }, serien.map(s => el('span', {}, el('i', { style: `background:${s.farbe}` }), s.name)));

/** gruppen: [{name, lang, teile: [{name, farbe, wert}]}] */
export function balken({ gruppen, serien, hoehe = 190, ruhetext, einheit }) {
  const info = el('p', { class: 'ablesen', 'aria-live': 'polite' }, ruhetext);
  const summe = g => g.teile.reduce((s, t) => s + t.wert, 0);
  const max = Math.max(...gruppen.map(summe), 1), y1 = max * 1.05;
  const Y = v => OBEN + (y1 - v) / y1 * (hoehe - OBEN - UNTEN), feld = (B - LINKS - RECHTS) / gruppen.length, b = Math.min(32, feld * 0.65);
  const g = svg('svg', { viewBox: `0 0 ${B} ${hoehe}`, class: 'diagramm', role: 'img', 'aria-label': ruhetext });
  for (const v of stufen(0, y1)) g.append(svg('line', { x1: LINKS, x2: B - RECHTS, y1: Y(v), y2: Y(v), class: 'raster' }), svg('text', { x: LINKS - 6, y: Y(v) + 3.5, 'text-anchor': 'end' }, zahl(v, 0)));
  gruppen.forEach((gr, i) => {
    const x = LINKS + feld * i + (feld - b) / 2;
    let basis = 0;
    const teile = gr.teile.filter(t => t.wert > 0);
    teile.forEach((t, k) => {
      const oben = Y(basis + t.wert), unten = Y(basis) - (k ? 2 : 0), h = Math.max(0.5, unten - oben), r = k === teile.length - 1 ? Math.min(4, h) : 0;
      g.append(svg('path', { d: `M${x},${unten}v${-(h - r)}q0,${-r} ${r},${-r}h${b - 2 * r}q${r},0 ${r},${r}v${h - r}z`, style: `fill:${t.farbe}` }));
      basis += t.wert;
    });
    g.append(svg('text', { x: x + b / 2, y: hoehe - 6, 'text-anchor': 'middle' }, gr.name));
  });
  const zeige = e => {
    const r = g.getBoundingClientRect(), i = Math.floor(((e.clientX - r.left) / r.width * B - LINKS) / feld), gr = gruppen[Math.max(0, Math.min(gruppen.length - 1, i))];
    const teile = gr.teile.filter(t => t.wert > 0);
    info.textContent = `${gr.lang}: ${zahl(summe(gr), 0)} ${einheit}` + (teile.length > 1 ? ` (${teile.map(t => `${t.name} ${zahl(t.wert, 0)}`).join(', ')})` : '');
  };
  g.addEventListener('pointerdown', zeige);
  g.addEventListener('pointermove', zeige);
  return el('div', {}, info, g, serien.length > 1 && legende(serien));
}

/** Gleitender Mittelwert über benachbarte Werte, an den Rändern mit weniger Nachbarn. */
const geglaettet = (p, r) => p.map((q, i) => { const n = p.slice(Math.max(0, i - r), i + r + 1); return { t: q.t, y: n.reduce((s, a) => s + a.y, 0) / n.length }; });

/** Weiche Kurve durch alle Punkte, ohne über Hoch- und Tiefpunkte hinauszuschießen. */
const kurve = p => p.map(([x, y], i) => {
  if (!i) return `M${x.toFixed(1)},${y.toFixed(1)}`;
  const [a, b] = p[i - 1], m = (a + x) / 2;
  return `C${m.toFixed(1)},${b.toFixed(1)} ${m.toFixed(1)},${y.toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`;
}).join('');

/** Dezenter Verlauf für die Übersicht. Mit `punkteZeigen` steht jeder Wert als Punkt, die Linie zeigt den Trend. */
export function miniVerlauf(punkte, farbe, { breite = 150, hoehe = 20, glatt = 1, punkteZeigen = false, jahre = false } = {}) {
  const unten = jahre ? 14 : 0, g = svg('svg', { viewBox: `0 0 ${breite} ${hoehe + unten}`, class: 'mini-diagramm', 'aria-hidden': 'true' });
  if (punkte.length < 2) return g;
  const p = [...punkte].sort((a, b) => a.t - b.t), trend = geglaettet(p, p.length > 20 ? glatt : Math.min(glatt, 1)), ys = (punkteZeigen ? p : trend).map(q => q.y);
  const t0 = p[0].t, t1 = p.at(-1).t, min = Math.min(...ys), sp = Math.max(...ys) - min || 1;
  const X = t => 3 + (t - t0) / (t1 - t0 || 1) * (breite - 6), Y = y => 3 + (1 - (y - min) / sp) * (hoehe - 6);
  if (punkteZeigen) for (const q of p) g.append(svg('circle', { cx: X(q.t).toFixed(1), cy: Y(q.y).toFixed(1), r: 1.7, style: `fill:${farbe}` }));
  g.append(svg('path', { d: kurve(trend.map(q => [X(q.t), Y(q.y)])), style: `stroke:${farbe}` }));
  if (jahre) for (const [t, s] of zeitachse(t0, t1)) if (X(t) > 12 && X(t) < breite - 14) g.append(svg('text', { x: X(t), y: hoehe + 11, 'text-anchor': 'middle' }, s));
  return g;
}
