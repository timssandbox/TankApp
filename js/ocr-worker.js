// Texterkennung im Browser: PP-OCRv6 über ONNX Runtime. Kein Foto verlässt das Gerät.
import * as ort from '../vendor/ort.wasm.min.mjs';
ort.env.wasm.wasmPaths = new URL('../vendor/', import.meta.url).href;
ort.env.wasm.numThreads = 1;

let bereit;
const laden = () => bereit ??= (async () => {
  const url = n => new URL(`../modelle/${n}`, import.meta.url).href;
  const optionen = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  const det = await ort.InferenceSession.create(url('det.onnx'), optionen);
  const rec = await ort.InferenceSession.create(url('rec.onnx'), optionen);
  const antwort = await fetch(url('zeichen.txt'));
  if (!antwort.ok) throw new Error('Zeichentabelle fehlt');
  const zeichen = (await antwort.text()).split('\n');
  return { det, rec, zeichen: ['', ...zeichen, ' '] };
})().catch(e => { bereit = undefined; throw e; });

self.onmessage = async ({ data }) => {
  try {
    if (data.art === 'laden') { await laden(); return self.postMessage({ id: data.id }); }
    self.postMessage({ id: data.id, ...await lies(data.bild, data.kontrast) });
  } catch (e) {
    self.postMessage({ id: data.id, fehler: String(e?.message ?? e) });
  }
};

function leinwand(b, h) {
  const c = new OffscreenCanvas(b, h);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  return [c, ctx];
}

/** RGBA nach BGR-Tensor, Werte -1…1. */
function tensor(ctx, b, h) {
  const px = ctx.getImageData(0, 0, b, h).data, n = b * h, t = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    t[i] = px[4 * i + 2] / 127.5 - 1;
    t[n + i] = px[4 * i + 1] / 127.5 - 1;
    t[2 * n + i] = px[4 * i] / 127.5 - 1;
  }
  return new ort.Tensor('float32', t, [1, 3, h, b]);
}

async function lies(bild, kontrast) {
  const { det, rec, zeichen } = await laden();
  // Grob suchen, wo Text steht, dann nur diesen Ausschnitt fein lesen.
  const grob = await finde(det, bild, { x: 0, y: 0, b: bild.width, h: bild.height }, 640);
  let feld = { x: 0, y: 0, b: bild.width, h: bild.height };
  if (grob.length > 3) {
    const xs = grob.flatMap(r => r.ecken.map(e => e[0])), ys = grob.flatMap(r => r.ecken.map(e => e[1]));
    const rand = bild.width * 0.025;
    const x = Math.max(0, Math.min(...xs) - rand), y = Math.max(0, Math.min(...ys) - rand);
    feld = { x, y, b: Math.min(bild.width, Math.max(...xs) + rand) - x, h: Math.min(bild.height, Math.max(...ys) + rand) - y };
  }
  const quelle = kontrast ? ohneRueckseite(bild, feld) : bild;
  const f = kontrast ? { x: 0, y: 0, b: quelle.width, h: quelle.height } : feld;
  const rechtecke = await finde(det, quelle, f, 1280);
  const stuecke = [];
  for (const r of rechtecke) {
    const { text, sicher } = await erkenne(rec, zeichen, quelle, r);
    if (!text || sicher < 0.5) continue;
    const xs = r.ecken.map(e => e[0] - f.x), ys = r.ecken.map(e => e[1] - f.y);
    const x = Math.min(...xs), y = Math.min(...ys);
    stuecke.push({ t: text, x: x / f.b, y: y / f.h, w: (Math.max(...xs) - x) / f.b, h: (Math.max(...ys) - y) / f.h });
  }
  return { stuecke, feld };
}

/** Hellt alles auf, was heller als echter Thermodruck ist, etwa durchscheinenden Rückseitentext. */
function ohneRueckseite(bild, f) {
  const s = Math.min(1, 2200 / f.h), b = Math.round(f.b * s), h = Math.round(f.h * s);
  const [c, ctx] = leinwand(b, h);
  ctx.drawImage(bild, f.x, f.y, f.b, f.h, 0, 0, b, h);
  // Hintergrundhelligkeit über eine stark verkleinerte Kopie schätzen.
  const kb = Math.max(1, Math.round(b / 40)), kh = Math.max(1, Math.round(h / 40));
  const [k, kctx] = leinwand(kb, kh);
  kctx.drawImage(c, 0, 0, kb, kh);
  const [g, gctx] = leinwand(b, h);
  gctx.drawImage(k, 0, 0, b, h);
  const px = ctx.getImageData(0, 0, b, h), hg = gctx.getImageData(0, 0, b, h).data;
  for (let i = 0; i < px.data.length; i += 4) {
    const v = (px.data[i] + px.data[i + 1] + px.data[i + 2]) / Math.max(1, hg[i] + hg[i + 1] + hg[i + 2]);
    const w = Math.max(0, Math.min(255, (v - 0.4) / 0.42 * 255));
    px.data[i] = px.data[i + 1] = px.data[i + 2] = w;
  }
  ctx.putImageData(px, 0, 0);
  return c;
}

async function finde(det, bild, f, seite) {
  const s = Math.min(seite / Math.max(f.b, f.h), 1);
  const b = Math.max(32, Math.round(f.b * s / 32) * 32), h = Math.max(32, Math.round(f.h * s / 32) * 32);
  const [, ctx] = leinwand(b, h);
  ctx.drawImage(bild, f.x, f.y, f.b, f.h, 0, 0, b, h);
  const karte = Object.values(await det.run({ [det.inputNames[0]]: tensor(ctx, b, h) }))[0].data;
  const sx = f.b / b, sy = f.h / h;
  return flaechen(karte, b, h).map(r => rechteck(r)).filter(Boolean).map(r => ({
    ...r, ecken: r.ecken.map(([x, y]) => [f.x + x * sx, f.y + y * sy]),
  }));
}

/** Zusammenhängende Flächen über der Schwelle, je Zeile nur Randpunkte. */
function flaechen(karte, b, h) {
  const besucht = new Uint8Array(b * h), stapel = new Int32Array(b * h), liste = [];
  for (let start = 0; start < b * h; start++) {
    if (besucht[start] || karte[start] < 0.3) continue;
    let n = 0, zahl = 0, summe = 0;
    const links = new Map(), rechts = new Map();
    stapel[n++] = start; besucht[start] = 1;
    while (n) {
      const i = stapel[--n], x = i % b, y = (i / b) | 0;
      zahl++; summe += karte[i];
      if (!(links.get(y) <= x)) links.set(y, x);
      if (!(rechts.get(y) >= x)) rechts.set(y, x);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, j = ny * b + nx;
        if (nx < 0 || ny < 0 || nx >= b || ny >= h || besucht[j] || karte[j] < 0.3) continue;
        besucht[j] = 1; stapel[n++] = j;
      }
    }
    if (zahl < 12 || summe / zahl < 0.5) continue;
    const punkte = [];
    for (const [y, x] of links) punkte.push([x, y], [rechts.get(y) + 1, y], [x, y + 1], [rechts.get(y) + 1, y + 1]);
    liste.push(punkte);
  }
  return liste;
}

/** Kleinstes umschließendes Rechteck, etwas erweitert. */
function rechteck(punkte) {
  punkte.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const kreuz = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const halb = ps => {
    const r = [];
    for (const p of ps) { while (r.length > 1 && kreuz(r.at(-2), r.at(-1), p) <= 0) r.pop(); r.push(p); }
    r.pop(); return r;
  };
  const huelle = [...halb(punkte), ...halb([...punkte].reverse())];
  let best = null;
  for (let i = 0; i < huelle.length; i++) {
    const a = huelle[i], c = huelle[(i + 1) % huelle.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (!l) continue;
    let ux = (c[0] - a[0]) / l, uy = (c[1] - a[1]) / l;
    // Leserichtung immer nach rechts
    if (Math.abs(ux) < Math.abs(uy)) [ux, uy] = [uy, -ux];
    if (ux < 0) { ux = -ux; uy = -uy; }
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of huelle) {
      const u = x * ux + y * uy, v = -x * uy + y * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const f = (u1 - u0) * (v1 - v0);
    if (!best || f < best.f) best = { f, ux, uy, u0, u1, v0, v1 };
  }
  if (!best) return null;
  let { ux, uy, u0, u1, v0, v1 } = best;
  if (Math.min(u1 - u0, v1 - v0) < 3) return null;
  const d = (u1 - u0) * (v1 - v0) * 1.6 / (2 * (u1 - u0 + v1 - v0));
  u0 -= d; u1 += d; v0 -= d; v1 += d;
  const p = (u, v) => [u * ux - v * uy, u * uy + v * ux];
  return { ecken: [p(u0, v0), p(u1, v0), p(u1, v1), p(u0, v1)] };
}

async function erkenne(rec, zeichen, bild, { ecken: [ol, or, , ul] }) {
  const breite = Math.hypot(or[0] - ol[0], or[1] - ol[1]), hoehe = Math.hypot(ul[0] - ol[0], ul[1] - ol[1]);
  if (hoehe > breite * 1.5) return { text: '', sicher: 0 };
  const b = Math.min(1600, Math.max(24, Math.ceil(48 * breite / hoehe)));
  const rand = Math.max(b, 160);
  const [, ctx] = leinwand(rand, 48);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, rand, 48);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, b, 48); ctx.clip();
  const sx = b / breite, sy = 48 / hoehe, w = Math.atan2(or[1] - ol[1], or[0] - ol[0]);
  ctx.scale(sx, sy); ctx.rotate(-w); ctx.translate(-ol[0], -ol[1]);
  // Nur den nötigen Ausschnitt zeichnen, das spart bei großen Fotos viel Zeit.
  const x0 = Math.max(0, Math.floor(Math.min(ol[0], ul[0]) - 4)), y0 = Math.max(0, Math.floor(Math.min(ol[1], or[1]) - 4));
  const x1 = Math.min(bild.width, Math.ceil(Math.max(or[0], or[0] + ul[0] - ol[0]) + 4)), y1 = Math.min(bild.height, Math.ceil(Math.max(ul[1], ul[1] + or[1] - ol[1]) + 4));
  if (x1 > x0 && y1 > y0) ctx.drawImage(bild, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
  ctx.restore();
  const aus = Object.values(await rec.run({ [rec.inputNames[0]]: tensor(ctx, rand, 48) }))[0];
  const [, T, K] = aus.dims, d = aus.data;
  let text = '', letztes = 0, summe = 0, n = 0;
  for (let t = 0; t < T; t++) {
    let k = 0, m = -Infinity;
    for (let j = t * K, e = j + K, c = 0; j < e; j++, c++) if (d[j] > m) { m = d[j]; k = c; }
    if (k && k !== letztes) { text += zeichen[k] ?? ''; summe += m; n++; }
    letztes = k;
  }
  return { text: text.trim(), sicher: n ? summe / n : 0 };
}
