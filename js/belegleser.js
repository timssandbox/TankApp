// Macht aus erkannten Textstücken {t, x, y, w, h} (0…1, Ursprung oben links) strukturierte Belegdaten.
export const KRAFTSTOFFE = ['Super E5', 'Super E10', 'Super Plus', 'Diesel'];

export function liesBeleg(stuecke, heute = new Date()) {
  const zeilen = zuZeilen(stuecke);
  const text = zeilen.join('\n');
  const { tag, zeit } = datum(text, heute);
  const m = mengen(zeilen);
  const waehrung = /\bCHF\b/.test(text) ? 'CHF' : 'EUR';
  const a = adresse(zeilen);
  return {
    tag, zeit, kraftstoff: kraftstoff(zeilen), ...m, waehrung,
    marke: marke(zeilen), strasse: a.strasse, ort: a.ort, land: waehrung === 'CHF' ? 'CH' : a.land,
  };
}

const mitteY = s => s.y + s.h / 2;

export function zuZeilen(stuecke) {
  const zeilen = [];
  const ueberlappt = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.3 * Math.min(a.w, b.w);
  for (const s of [...stuecke].sort((a, b) => mitteY(a) - mitteY(b))) {
    const z = zeilen.slice(-4).reverse().find(z =>
      z.some(o => Math.abs(mitteY(o) - mitteY(s)) < 0.55 * Math.min(o.h, s.h)) && !z.some(o => ueberlappt(o, s)));
    if (z) z.push(s); else zeilen.push([s]);
  }
  return zeilen.map(z => z.sort((a, b) => a.x - b.x).map(s => s.t).join('  ')
    .replace(/，/g, ',').replace(/：/g, ':').replace(/（/g, '(').replace(/）/g, ')'));
}

const zwei = n => String(n).padStart(2, '0');

export function datum(text, heute) {
  const treffer = new Map();
  const grenze = heute.getTime() + 864e5;
  const merke = (j, m, t, h, min) => {
    j = +j < 100 ? 2000 + +j : +j;
    const d = new Date(j, m - 1, t);
    if (j < 2015 || d.getMonth() !== m - 1 || d.getDate() !== +t || d.getTime() > grenze) return;
    const tag = `${j}-${zwei(m)}-${zwei(t)}`;
    const e = treffer.get(tag) ?? { n: 0, zeit: null };
    e.n++;
    if (h !== undefined && +h < 24) e.zeit ??= `${zwei(h)}:${min}`;
    treffer.set(tag, e);
  };
  for (const g of text.matchAll(/(?<!\d)([0-3]?\d)\s?[./]\s?([01]?\d)\s?[./]\s?(20\d{2}|\d{2})(?=\D|$|[0-2]\d\s?:)(?:[^\d\n]{0,12}([0-2]?\d)\s?[:.]\s?([0-5]\d))?/g))
    merke(g[3], +g[2], g[1], g[4], g[5]);
  for (const g of text.matchAll(/(?<!\d)(20\d{2})[.-](\d{2})[.-](\d{2})(?:\D{1,3}(\d{2}):(\d{2}))?/g))
    merke(g[1], +g[2], g[3], g[4], g[5]);
  // Mehrfach gedrucktes Datum gewinnt gegen einen einzelnen Lesefehler.
  const [tag, e] = [...treffer].sort((a, b) => b[1].n - a[1].n || (a[0] < b[0] ? 1 : -1))[0] ?? [null, null];
  if (!tag) return { tag: null, zeit: null };
  const einzeln = text.match(/(?<![\d.,:])([01]?\d|2[0-3])\s?:\s?([0-5]\d)(?![\d,])/);
  return { tag, zeit: e.zeit ?? (einzeln ? `${zwei(einzeln[1])}:${einzeln[2]}` : null) };
}

export function kraftstoff(zeilen) {
  for (const zeile of zeilen) {
    const z = zeile.toLowerCase().replace(/\s/g, '');
    if (/vertr|www|verkauf/.test(z)) continue; // Werbetexte wie „Ob Ihr Auto E10 verträgt“
    if (z.includes('diesel')) return 'Diesel';
    if (/superplus|super98|ultimate102|bleifrei98/.test(z)) return 'Super Plus';
    if (/supere10|e10super|super95e10/.test(z)) return 'Super E10';
    if (/super|bleifrei95|euro95/.test(z)) return 'Super E5';
  }
  // Leicht verlesene Zeilen wie „Suser E5“ oder „Bleifre1 95“
  for (const zeile of zeilen) {
    const z = zeile.toLowerCase().replace(/\s/g, '');
    if (/vertr|www|verkauf/.test(z) || !/su[psnb]e[rmn]|^\W*\d{4,6}\W?u[psnb]e[rmn]|blei?fre[i1l]/.test(z)) continue;
    return /p[il1]us|98/.test(z) ? 'Super Plus' : /e[1il][0o]/.test(z) ? 'Super E10' : 'Super E5';
  }
  return null;
}

const runde = (w, n) => Math.round(w * 10 ** n) / 10 ** n;

export function mengen(roh) {
  // Datum und Uhrzeit sehen sonst aus wie Beträge („16.08“).
  const zeilen = roh.map(z => z.replace(/\d{1,2}\s?[./]\s?\d{1,2}\s?[./,]\s?(20)?\d{2}(?!\d)|\d{1,2}:\d{2}(:\d{2})?/g, ' '));
  const drei = [], zweier = [];
  for (const z of zeilen) {
    for (const g of z.matchAll(/(?<![\d.,])(\d{1,3})\s?[.,]\s?(\d{2,3})(?!\d)(?!\s?[.,/]\s?\d)/g))
      (g[2].length === 3 ? drei : zweier).push(+`${g[1]}.${g[2]}`);
    // Komma verloren: „1819 EUR/l“
    for (const g of z.matchAll(/(?<![\d.,])([12])[\s.,]*(\d{3})\s*(?:EUR|€|CHF)\s*\/\s*[lL1I]/g)) drei.push(+`${g[1]}.${g[2]}`);
    if (/su[psnb]e[rmn]/i.test(z)) for (const g of z.matchAll(/(?<![\d.,])([12])(\d{2}9)(?![\d.,])/g)) drei.push(+`${g[1]}.${g[2]}`);
  }
  const preise = [...new Set(drei.filter(p => p >= 0.8 && p <= 3.5))];
  // Drittes Zeichen ist oft ein als „1“ gelesenes „l“, deshalb auf zwei Stellen kürzen.
  const liter = [...new Set([...zweier, ...drei.map(l => Math.floor(l * 100 + 1e-6) / 100)].filter(l => l >= 2 && l <= 150))];
  const haeufig = new Map();
  for (const w of zweier) haeufig.set(w, (haeufig.get(w) ?? 0) + 1);

  let bester = null;
  for (const p of preise) for (const l of liter) for (const [b, n] of haeufig)
    if (b !== l && Math.abs(l * p - b) <= 0.0051 + p * 0.005 && (!bester || n > bester.n)) bester = { l, p, b, n };
  const summe = gesamtbetrag(zeilen);
  if (bester && (summe === bester.b || bester.n > 1))
    return { liter: bester.l, preis: bester.p, betrag: bester.b, geprueft: true };

  const mehrfach = [...haeufig].filter(([w, n]) => w >= 5 && n > 1).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0];
  const betrag = summe ?? mehrfach ?? null;
  const l = literMitEinheit(zeilen);
  if (betrag !== null) {
    if (l && betrag / l >= 0.8 && betrag / l <= 3.5) return { liter: l, preis: runde(betrag / l, 3), betrag, geprueft: false };
    if (preise.length) return { liter: runde(betrag / preise[0], 2), preis: preise[0], betrag, geprueft: false };
  }
  return { liter: l, preis: preise[0] ?? null, betrag, geprueft: false };
}

function gesamtbetrag(zeilen) {
  for (const z of zeilen) {
    if (!/gesamtbetrag|^\W*summe\b(?!.*netto)|endsumme|montant total|^\W*total\b|endbetrag/i.test(z)) continue;
    const g = [...z.matchAll(/(\d{1,3})\s?[.,]\s?(\d{2})(?!\d)/g)].pop();
    if (g) return +`${g[1]}.${g[2]}`;
  }
  return null;
}

function literMitEinheit(zeilen) {
  for (const z of zeilen) {
    const g = z.match(/(\d{1,3})\s?[.,]\s?(\d{2,3})\s*(?:[lL]\b|[lL]iter)/);
    if (g) return +`${g[1]}.${g[2].slice(0, 2)}`;
  }
  return null;
}

const MARKEN = [
  [/\baral/i, 'Aral'], [/\bshell/i, 'Shell'], [/\besso/i, 'Esso'], [/\bjet\b|\bjet[ -]?tank/i, 'JET'],
  [/total\s?energies|total\s?tankstelle/i, 'TotalEnergies'], [/\bagip|\beni\b|enilive/i, 'Agip'], [/\bomv/i, 'OMV'],
  [/\bhem\b|\bhem[ -]?tank/i, 'HEM'], [/\bstar\b/i, 'Star'], [/\bavia\b/i, 'Avia'], [/\bbft\b/i, 'bft'],
  [/\bran\b/i, 'RAN'], [/\bsocar/i, 'Socar'], [/\bq8/i, 'Q8'], [/tankpoint/i, 'Tankpoint'], [/timobile/i, 'TiMoBile'],
  [/\baccess/i, 'Access'], [/\bbp\b|\bbp\s?tank/i, 'BP'], [/\bwestfalen/i, 'Westfalen'], [/raiffeisen/i, 'Raiffeisen'],
];

export function marke(zeilen) {
  for (const text of [zeilen.slice(0, 8).join('\n'), zeilen.join('\n')]) {
    const t = MARKEN.map(([m, name]) => [text.search(m), name]).filter(([p]) => p >= 0).sort((a, b) => a[0] - b[0])[0];
    if (t) return t[1];
  }
  return '';
}

export function adresse(zeilen) {
  let strasse = '', ort = '', land = 'DE';
  for (const z of zeilen.slice(0, 18)) {
    if (!strasse) {
      const g = z.match(/((?:route de \p{L}+)|(?:\p{Lu}[\p{L}.-]*(?:[ -]+[\p{L}.-]+)*?\s?(?:str\b\.?|stra(?:ss|ß|B)e|allee|weg|platz|ring|landstra(?:ss|ß|B)e)))\s*[.,]?\s*(\d+\s?[a-z]?(?:\s?-\s?\d+)?)(?![\d])/iu);
      if (g) strasse = `${g[1]} ${g[2]}`.replace(/straBe/, 'straße').replace(/\s+/g, ' ').trim();
    }
    if (!ort) {
      const g = z.match(/(?<![\d/.,-])(0[1-9]\d{3}|[1-9]\d{4}|[1-9]\d{3})\s*(\p{L}[\p{L}.]{3,}(?:(?: ?- ?| )[\p{L}.]+){0,3})/u);
      if (g && !/^(EUR?|CHF|Lite[rn]|MWST)/i.test(g[2])) {
        ort = `${g[1]} ${g[2]}`.trim();
        if (g[1].length === 4) land = 'AT';
      }
    }
  }
  if (/\+352|luxembourg/i.test(zeilen.join(' '))) land = 'LU';
  return { strasse, ort, land };
}

/** Führt zwei Leseversuche zusammen. Ungeprüfte Zahlen werden nie gemischt. */
export function kombiniere(a, b) {
  const [e, f] = b.geprueft && !a.geprueft ? [{ ...b }, a] : [{ ...a }, b];
  if (!e.tag) { e.tag = f.tag; e.zeit = f.zeit; } else if (!e.zeit && e.tag === f.tag) e.zeit = f.zeit;
  if (!e.geprueft && e.liter == null && f.liter != null) Object.assign(e, { liter: f.liter, preis: f.preis, betrag: f.betrag ?? e.betrag });
  e.betrag ??= f.betrag;
  for (const k of ['kraftstoff', 'marke', 'strasse']) e[k] ||= f[k];
  if (!e.ort) { e.ort = f.ort; e.land = f.land; }
  return e;
}

const nurText = s => s.toLowerCase().replace(/ß/g, 'ss').replace(/stra(ss|b)e|str\b\.?/g, 'str').replace(/[^a-z0-9äöü]/g, '');

function abstand(a, b) {
  let v = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const n = [i];
    for (let j = 1; j <= b.length; j++) n[j] = Math.min(v[j] + 1, n[j - 1] + 1, v[j - 1] + (a[i - 1] !== b[j - 1]));
    v = n;
  }
  return v[b.length];
}

/** Ersetzt eine unvollständig gelesene Adresse durch eine schon bekannte Tankstelle, wenn es eindeutig passt. */
export function bekannteTankstelle(b, bekannte) {
  const punkte = k => {
    if (b.marke && k.marke !== b.marke) return 0;
    let p = b.marke ? 1 : 0;
    const plz = b.ort.split(' ')[0];
    if (plz && k.ort.split(' ')[0] === plz) p += 2;
    else if (plz && plz.length === 5 && abstand(nurText(b.ort), nurText(k.ort)) <= 2) p += 1.5;
    if (b.strasse && k.strasse) {
      const x = nurText(b.strasse), y = nurText(k.strasse), d = abstand(x, y);
      if (d <= Math.max(1, y.length * 0.2)) p += 2; else if (plz) p -= 1;
    }
    return p;
  };
  const einmal = [...new Map(bekannte.filter(k => k.ort && k.strasse).map(k => [`${k.marke}|${k.strasse}|${k.ort}`, k])).values()];
  const [a, zweiter] = einmal.map(k => [punkte(k), k]).sort((x, y) => y[0] - x[0]);
  if (!a || a[0] < 2.5 || (zweiter && zweiter[0] === a[0])) return b;
  const { marke, strasse, ort, land } = a[1];
  return { ...b, marke, strasse, ort, land };
}
