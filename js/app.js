import * as db from './speicher.js';
import { KRAFTSTOFFE, bekannteTankstelle } from './belegleser.js';
import { liesFoto, ladeErkennung } from './ocr.js';
import { intervalle, durchschnitt, euro, preisEuro, literpreisSchnitt, kostenJe100 } from './verbrauch.js';
import { linien, balken, miniVerlauf } from './diagramm.js';
import { kilometerstaende, geschaetzt, widerspruch, liesStand } from './kilometerstand.js';
import { wischzeile, schliesseZeile } from './wischen.js';
import { el, symbol, zahl, geld, tag, lies, meldung } from './hilfen.js';

const FARBE = { 'Super E5': 'var(--e5)', 'Super E10': 'var(--e10)', 'Super Plus': 'var(--plus)', 'Diesel': 'var(--diesel)' };
const inhalt = document.getElementById('inhalt'), leiste = document.getElementById('leiste');
let eintraege = [], bereich = 'uebersicht';
const wahl = { jahr: '', statistikJahr: '', kraftstoff: '', seite: 'diagramme', suche: '', filter: '' };

const summe = (liste, f) => liste.reduce((s, e) => s + (f(e) ?? 0), 0);
const jahr = e => e.zeitpunkt.slice(0, 4);
const jahre = () => [...new Set(eintraege.map(jahr))].sort().reverse();
const fehltBeleg = e => e.quelle === 'kmNotiz';
const ortKurz = e => e.ort.replace(/^\d+\s*/, '');
const titel = e => fehltBeleg(e) ? 'Beleg fehlt' : e.marke ? [e.marke, ortKurz(e)].filter(Boolean).join(', ') : e.quelle === 'excel' ? 'Aus Excel-Liste' : 'Tankstelle';
const zeit = e => +new Date(e.zeitpunkt);
const jetzt = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const fehler = e => { console.error(e); meldung(e?.message ? `Das hat nicht geklappt: ${e.message}` : 'Das hat nicht geklappt.'); };

async function neuLaden() {
  eintraege = (await db.alleEintraege()).sort((a, b) => b.zeitpunkt.localeCompare(a.zeitpunkt) || (a.id < b.id ? 1 : -1));
}

// ---------- Navigation ----------

const BEREICHE = [['uebersicht', 'Übersicht'], ['statistik', 'Statistik'], ['eintraege', 'Einträge'], ['neu', 'Neu']];

// Jede Unterseite ist ein Schritt im Browserverlauf. Dadurch funktioniert auf dem iPhone
// das normale Wischen vom linken Rand, um zurückzugehen.
history.scrollRestoration = 'manual';
const ort = () => history.state ?? { bereich: 'uebersicht' };

function zeige(o = ort()) {
  bereich = o.bereich;
  leiste.replaceChildren(...BEREICHE.map(([id, name]) => el('button', { 'aria-current': id === bereich ? 'page' : null, onclick: () => gehe(id) }, symbol(id), name)));
  const e = o.id && eintraege.find(x => x.id === o.id);
  if (e && o.bearbeiten) formular(e, o.schritte);
  else if (e) detail(e);
  else ({ uebersicht, statistik, eintraege: liste, neu: () => formular() })[bereich]();
  scrollTo(0, o.y ?? 0);
}

/** Wechselt den Bereich, ohne einen Schritt zum Zurückwischen anzulegen. */
function gehe(ziel) {
  history.replaceState({ bereich: ziel }, '');
  zeige();
}

/** Öffnet eine Unterseite und merkt sich die Stelle, an die „Zurück“ führt. */
function oeffne(ziel) {
  history.replaceState({ ...ort(), y: scrollY }, '');
  history.pushState({ bereich, ...ziel }, '');
  zeige();
}

const zurueck = (schritte = 1) => history.go(-schritte);
addEventListener('popstate', () => {
  const foto = document.querySelector('dialog.voll');
  if (foto) return foto.close(); // die Seite darunter samt Eingaben bleibt stehen
  document.querySelectorAll('dialog').forEach(d => d.close());
  zeige();
});

/** Zeichnet die aktuelle Seite mit neuen Daten und bleibt an derselben Stelle. */
const frisch = () => zeige({ ...ort(), y: scrollY });

async function entferne(e, danach) {
  if (!confirm(`Eintrag vom ${tag(e.zeitpunkt)} endgültig löschen?${e.foto ? ' Das Belegfoto wird mit gelöscht.' : ''}`)) return;
  try { await db.loesche(e.id); await neuLaden(); danach(); meldung('Eintrag gelöscht.'); } catch (x) { fehler(x); }
}

const zeichne = (...k) => { raeumeAuf(); inhalt.replaceChildren(...k.flat(2).filter(Boolean)); };
const kopf = (text, ...rechts) => el('header', { class: 'kopf' }, el('h1', {}, text), el('div', {}, rechts));
const auswahl = (name, wert, optionen, beiWechsel, klasse) => {
  const s = el('select', { 'aria-label': name, class: klasse, onchange: e => beiWechsel(e.target.value) }, optionen.map(([v, t]) => el('option', { value: v }, t)));
  s.value = wert;
  return s;
};

// Vorschaubilder erst laden, wenn sie ins Bild kommen; Speicher beim Seitenwechsel freigeben.
let adressen = [], landkarte;
const bildAdresse = blob => { const u = URL.createObjectURL(blob); adressen.push(u); return u; };
const waechter = new IntersectionObserver(sichtbar => {
  for (const { isIntersecting, target } of sichtbar) if (isIntersecting) {
    waechter.unobserve(target);
    db.ladeFoto(target.dataset.id).then(f => f && target.isConnected && target.replaceChildren(el('img', { src: bildAdresse(f), alt: '' }))).catch(console.error);
  }
}, { rootMargin: '300px' });
function raeumeAuf() {
  schliesseZeile();
  adressen.forEach(URL.revokeObjectURL);
  adressen = [];
  waechter.disconnect();
  landkarte?.remove();
  landkarte = undefined;
}

function zeile(e) {
  const mini = el('div', { class: 'mini', 'data-id': e.id }, symbol(fehltBeleg(e) ? 'frage' : 'zapf'));
  if (e.foto) waechter.observe(mini);
  const inhalt = el('button', { class: 'zeile', onclick: () => oeffne({ id: e.id }) }, mini, el('div', {},
    el('div', { class: 'oben' }, el('span', {}, tag(e.zeitpunkt)), el('span', {}, geld(e.betrag, 2, e.waehrung))),
    el('div', { class: 'kurz' }, titel(e)),
    el('div', { class: 'details' }, el('i', { class: 'farbe', style: `background:${FARBE[e.kraftstoff]}` }), e.kraftstoff,
      e.liter != null && el('span', {}, `${zahl(e.liter)} l`), e.preis != null && el('span', {}, `${geld(e.preis, 3, e.waehrung)}/l`), e.km != null && el('span', {}, `${zahl(e.km, 0)} km`))));
  return wischzeile(inhalt, () => oeffne({ id: e.id, bearbeiten: true, schritte: 1 }), () => entferne(e, frisch));
}

// ---------- Übersicht ----------

const istIOS = /iPhone|iPad/.test(navigator.userAgent);
const installiert = navigator.standalone || matchMedia('(display-mode: standalone)').matches;

function uebersicht() {
  const mehr = el('button', { class: 'glas rund', 'aria-label': 'Backup und Daten', onclick: datenBlatt }, symbol('mehr'));
  const installHinweis = istIOS && !installiert && el('section', { class: 'karte hinweis' },
    el('h2', {}, 'Erst auf den Homescreen legen'),
    el('p', {}, 'Tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Öffne Tankbuch danach nur noch über das Symbol. Im Browser gespeicherte Einträge erscheinen dort nicht.'));
  if (!eintraege.length) return zeichne(kopf('Tankbuch', mehr), installHinweis, el('section', { class: 'karte hinweis' },
    el('h2', {}, 'Noch keine Einträge'),
    el('p', { class: 'leise' }, 'Lies deine Datendatei ein oder lege den ersten Eintrag an. Alles bleibt auf diesem Gerät.'),
    einleseKnopf(), el('button', { class: 'knopf zweit', onclick: () => gehe('neu') }, symbol('kamera'), 'Neuer Eintrag')));

  const imJahr = e => !wahl.jahr || jahr(e) === wahl.jahr;
  const teil = eintraege.filter(imJahr), toyota = teil.filter(e => e.toyota);
  // Intervalle immer über alle Daten bilden, erst danach auf das Jahr eingrenzen.
  const iv = intervalle(eintraege).filter(imJahr), v = durchschnitt(iv), p = literpreisSchnitt(toyota), letztes = iv.at(-1);
  const zurStatistik = ziel => () => { Object.assign(wahl, { seite: 'diagramme', kraftstoff: '', statistikJahr: wahl.jahr }); oeffne({ bereich: 'statistik' }); document.getElementById(ziel)?.scrollIntoView(); };
  const kennzahl = (name, wert, bild, ziel, zusatz) => el('button', { class: 'karte kachel', onclick: zurStatistik(ziel) }, bild, el('p', { class: 'leise' }, name), el('p', { class: 'wert' }, wert), zusatz && el('p', { class: 'leise' }, zusatz));
  const blau = FARBE['Super E5'], verlauf = iv.map(i => ({ t: +new Date(i.zeitpunkt), y: i.wert }));
  zeichne(
    kopf('Tankbuch', auswahl('Zeitraum', wahl.jahr, [['', 'Gesamt'], ...jahre().map(j => [j, j])], w => { wahl.jahr = w; uebersicht(); }, 'glas pille'), mehr),
    installHinweis, backupHinweis(),
    el('section', { class: 'karte' }, el('button', { class: 'kachel', onclick: zurStatistik('st-verbrauch') }, el('p', { class: 'leise' }, 'Verbrauch Toyota'),
      el('p', { class: 'gross' }, zahl(v, 1), ' ', el('small', {}, 'l/100 km')),
      miniVerlauf(verlauf, blau, { breite: 340, hoehe: 58, glatt: 4, punkteZeigen: true, jahre: true }),
      letztes && el('p', { class: 'leise' }, `Zuletzt ${zahl(letztes.wert, 1)} l/100 km am ${tag(letztes.zeitpunkt)}`)),
      el('button', { class: 'knopf', onclick: () => oeffne({ bereich: 'neu' }) }, symbol('kamera'), 'Neuer Eintrag')),
    el('div', { class: 'raster2' },
      kennzahl('Kosten je 100 km', v && p ? geld(v * p) : '–', miniVerlauf(kostenJe100(iv, eintraege).map(i => ({ t: +new Date(i.zeitpunkt), y: i.kosten })), blau, { glatt: 3 }), 'st-kosten100', 'Verbrauch × Ø-Preis'),
      kennzahl('Ø Literpreis', geld(p, 3), miniVerlauf(toyota.filter(e => e.preis != null).map(e => ({ t: zeit(e), y: preisEuro(e) })), blau), 'st-preis'),
      kennzahl('Tankkosten', geld(summe(toyota, euro), 0), null, 'st-kosten', 'nur Toyota'),
      el('section', { class: 'karte' }, el('button', { class: 'kachel', onclick: zurStatistik('st-strecke') }, el('p', { class: 'leise' }, 'Strecke'), el('p', { class: 'wert' }, `${zahl(summe(toyota, e => e.km), 0)} km`)),
        el('button', { class: 'tacho', onclick: standBlatt }, standText()))),
    el('section', { class: 'karte' }, el('h2', {}, 'Nach Kraftstoff'), KRAFTSTOFFE.map(k => {
      const l = teil.filter(e => e.kraftstoff === k && !fehltBeleg(e));
      return l.length > 0 && el('div', { class: 'reihe' }, el('i', { class: 'farbe', style: `background:${FARBE[k]}` }),
        el('div', {}, k, el('p', { class: 'leise' }, `${l.length} ${l.length === 1 ? 'Eintrag' : 'Einträge'}, ${zahl(summe(l, e => e.liter), 0)} l`)), el('span', {}, geld(summe(l, euro))));
    })),
    el('section', { class: 'karte' }, el('h2', {}, 'Zuletzt getankt'), teil.slice(0, 3).map(zeile)));
}

// ---------- Kilometerstand ----------

const standAnzeige = s => `${s.genau ? '' : 'ca. '}${zahl(s.wert, 0)} km`;

function standText() {
  const { staende, letzter } = kilometerstaende(eintraege), s = letzter && staende.get(letzter.id);
  return s ? ['Kilometerstand', el('br'), standAnzeige(s)] : 'Kilometerstand eintragen';
}

/** Tacho minus Tageszähler ergibt den Stand beim letzten Tanken. Dort wird er gespeichert. */
function standBlatt() {
  const { letzter } = kilometerstaende(eintraege);
  if (!letzter) return meldung('Lege zuerst einen Eintrag für den Toyota an.');
  const vorschau = el('p', { class: 'status', 'aria-live': 'polite' });
  const feld = (name, platz) => { const i = el('input', { inputmode: 'numeric', placeholder: platz, autocomplete: 'off', oninput: pruefe }); return [i, el('label', { class: 'feld' }, el('span', {}, name), i, el('span', { class: 'einheit' }, 'km'))]; };
  const [tacho, tachoZeile] = feld('Tacho', 'Gesamtstand'), [tages, tagesZeile] = feld('Tageszähler', 'seit dem Tanken');
  const sichern = el('button', { class: 'knopf', disabled: true, onclick: async () => {
    const neu = { ...letzter, stand: wert(), geaendert: Date.now() };
    if (!standOk(neu)) return;
    sichern.disabled = true;
    try { await db.sichere(neu); await neuLaden(); d.close(); frisch(); meldung(`Kilometerstand gespeichert.${lueckeText(neu.id)}`); } catch (x) { fehler(x); sichern.disabled = false; }
  } }, 'Speichern');
  const wert = () => { const a = liesStand(tacho.value), b = liesStand(tages.value); return a == null || b == null || b > a ? null : a - b; };
  function pruefe() {
    const w = wert();
    sichern.disabled = w == null;
    vorschau.textContent = w == null ? '' : `Stand beim letzten Tanken am ${tag(letzter.zeitpunkt)}: ${zahl(w, 0)} km`;
  }
  const d = blatt(el('h2', {}, 'Kilometerstand'), el('p', { class: 'leise' }, 'Lies beide Werte jetzt am Auto ab. Danach zählt die App mit deinen gefahrenen Kilometern weiter.'), tachoZeile, tagesZeile, vorschau, sichern);
}

function standOk(e) {
  const w = widerspruch(e, eintraege);
  return !w || confirm(`Das passt nicht zum Eintrag vom ${tag(w.zeitpunkt)} mit ${zahl(w.stand, 0)} km. Trotzdem speichern?`);
}

function lueckeText(id) {
  const l = kilometerstaende(eintraege).luecken.get(id);
  return !l ? '' : l.km > 0 ? ` ${zahl(l.km, 0)} km sind ohne Eintrag.` : ` Seit dem letzten abgelesenen Stand sind ${zahl(-l.km, 0)} km zu viel eingetragen.`;
}

const lueckenzeile = (l, bis) => el('div', { class: 'luecke' }, el('b', {}, l.km > 0 ? `${zahl(l.km, 0)} km ohne Eintrag` : `${zahl(-l.km, 0)} km zu viel eingetragen`),
  el('p', {}, `Zwischen ${tag(l.seit)} und ${tag(bis.zeitpunkt)}, zählt nicht für den Verbrauch`));

// ---------- Backup ----------

const MERKER = 'letztesBackup';
function backupHinweis() {
  const seit = +localStorage.getItem(MERKER) || 0, neu = eintraege.filter(e => e.geaendert > seit).length;
  if (neu < 3) return null;
  return el('section', { class: 'karte hinweis' }, el('p', {}, `${neu} Einträge sind noch nicht gesichert. Ein Backup schützt dich, falls das iPhone verloren geht.`),
    el('button', { class: 'knopf zweit', onclick: datenBlatt }, 'Backup sichern'));
}

function blatt(...kinder) {
  const d = el('dialog', { class: 'blatt', onclick: e => e.target === d && d.close(), onclose: () => d.remove() }, kinder);
  document.body.append(d);
  d.showModal();
  return d;
}

function einleseKnopf(danach) {
  const feld = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    if (!feld.files[0]) return;
    knopf.disabled = true;
    try {
      const n = await db.leseBackup(feld.files[0]);
      localStorage.setItem(MERKER, Date.now());
      await neuLaden();
      danach?.();
      gehe('uebersicht');
      meldung(`${n} Einträge eingelesen.`);
      positionenVerfeinern();
    } catch (e) { fehler(e); } finally { knopf.disabled = false; feld.value = ''; }
  } });
  const knopf = el('button', { class: 'knopf', onclick: () => feld.click() }, 'Daten einlesen');
  return el('div', {}, feld, knopf);
}

function datenBlatt() {
  const status = el('p', { class: 'leise' }, 'Ein Backup enthält alle Einträge und Belegfotos. Bewahre es zum Beispiel in iCloud Drive auf.');
  const knopf = el('button', { class: 'knopf', onclick: async () => {
    knopf.disabled = true;
    status.textContent = 'Backup wird vorbereitet …';
    const stand = Date.now();
    try {
      const datei = new File([await db.backup()], `Tankbuch-Backup-${jetzt().slice(0, 10)}.json`, { type: 'application/json' });
      status.textContent = `Backup ist bereit (${zahl(datei.size / 1e6, 1)} MB).`;
      // Teilen braucht auf dem iPhone einen frischen Fingertipp, deshalb ein zweiter Knopf.
      knopf.replaceWith(el('button', { class: 'knopf', onclick: async () => {
        try {
          if (navigator.canShare?.({ files: [datei] })) await navigator.share({ files: [datei] });
          else { const u = URL.createObjectURL(datei); el('a', { href: u, download: datei.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
          localStorage.setItem(MERKER, stand);
          d.close();
          if (bereich === 'uebersicht') uebersicht();
        } catch (e) { if (e.name !== 'AbortError') fehler(e); }
      } }, 'Jetzt speichern'));
    } catch (e) { fehler(e); knopf.disabled = false; }
  } }, 'Backup sichern');
  const d = blatt(el('h2', {}, 'Backup und Daten'), status, eintraege.length > 0 && knopf);
  const ein = einleseKnopf(() => d.close());
  ein.querySelector('button').classList.add('zweit');
  d.append(ein);
}

// ---------- Statistik ----------

/** Monate des gewählten Jahres, sonst alle vorkommenden Jahre. */
const zeitabschnitte = (j, liste) => j ? [...Array(12).keys()].map(m => `${j}-${String(m + 1).padStart(2, '0')}`) : [...new Set(liste.map(jahr))].sort();

function statistik() {
  const teil = eintraege.filter(e => !fehltBeleg(e) && (!wahl.statistikJahr || jahr(e) === wahl.statistikJahr) && (!wahl.kraftstoff || e.kraftstoff === wahl.kraftstoff)).reverse();
  const arten = KRAFTSTOFFE.filter(k => teil.some(e => e.kraftstoff === k));
  const umschalter = el('div', { class: 'umschalter' }, [['diagramme', 'Diagramme'], ['karte', 'Karte']].map(([id, name]) =>
    el('button', { 'aria-pressed': String(wahl.seite === id), onclick: () => { wahl.seite = id; statistik(); } }, name)));
  const filter = el('div', { class: 'filter' },
    auswahl('Kraftstoff', wahl.kraftstoff, [['', 'Alle Kraftstoffe'], ...KRAFTSTOFFE.map(k => [k, k])], w => { wahl.kraftstoff = w; statistik(); }),
    auswahl('Zeitraum', wahl.statistikJahr, [['', 'Alle Jahre'], ...jahre().map(j => [j, j])], w => { wahl.statistikJahr = w; statistik(); }));
  const oben = [kopf('Statistik'), umschalter, filter];
  if (!teil.length) return zeichne(oben, el('p', { class: 'karte leise' }, 'Für diese Auswahl gibt es keine Einträge.'));
  if (wahl.seite === 'karte') return stationskarte(oben, teil);

  const mitPreis = teil.filter(e => e.preis != null), preise = mitPreis.map(preisEuro);
  const iv = intervalle(eintraege).filter(i => !wahl.statistikJahr || i.zeitpunkt.startsWith(wahl.statistikJahr)), mittel = durchschnitt(iv);
  const karte = (id, name, ...k) => el('section', { class: 'karte', id }, el('h2', {}, name), k);
  const jeMonat = !!wahl.statistikJahr, zeigeToyota = !wahl.kraftstoff || wahl.kraftstoff === 'Super E5', kosten100 = kostenJe100(iv, eintraege);
  const strecken = eintraege.filter(e => e.toyota && e.km && (!wahl.statistikJahr || jahr(e) === wahl.statistikJahr));
  const jeZeit = (liste, reihen, titelText, id, ruhetext, einheit) => {
    const gruppen = zeitabschnitte(wahl.statistikJahr, liste).map(s => {
      const d = new Date(+s.slice(0, 4), jeMonat ? +s.slice(5) - 1 : 0, 1);
      return { name: jeMonat ? d.toLocaleDateString('de-DE', { month: 'narrow' }) : s, lang: jeMonat ? d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) : s,
        teile: reihen.map(r => ({ name: r.name, farbe: r.farbe, wert: summe(liste.filter(e => r.passt(e) && e.zeitpunkt.startsWith(s)), r.wert) })) };
    });
    return karte(id, `${titelText} je ${jeMonat ? 'Monat' : 'Jahr'}`, balken({ gruppen, serien: reihen, ruhetext, einheit }));
  };
  const marken = Object.entries(Object.groupBy?.(teil.filter(e => e.marke), e => e.marke) ?? gruppiere(teil.filter(e => e.marke), e => e.marke)).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  zeichne(oben,
    mitPreis.length > 0 && karte('st-preis', 'Literpreis', linien({
      serien: arten.map(k => ({ name: k, farbe: FARBE[k], punkte: mitPreis.filter(e => e.kraftstoff === k).map(e => ({ t: zeit(e), y: preisEuro(e), text: `${tag(e.zeitpunkt)}: ${geld(preisEuro(e), 3)}, ${e.kraftstoff}, ${titel(e)}` })) })).filter(s => s.punkte.length),
      ruhetext: `Von ${geld(Math.min(...preise), 3)} bis ${geld(Math.max(...preise), 3)}. Tippe ins Diagramm zum Ablesen.` })),
    zeigeToyota && iv.length > 0 && karte('st-verbrauch', 'Verbrauch Toyota', linien({
      serien: [{ name: 'Verbrauch', farbe: FARBE['Super E5'], punkte: iv.map(i => ({ t: +new Date(i.zeitpunkt), y: i.wert, text: `${tag(i.zeitpunkt)}: ${zahl(i.wert, 1)} l/100 km auf ${zahl(i.km, 0)} km` })) }],
      stellen: 1, linie: mittel, ruhetext: `Durchschnitt ${zahl(mittel, 1)} l/100 km aus ${iv.length} Tankfüllungen` })),
    jeZeit(teil, arten.map(k => ({ name: k, farbe: FARBE[k], passt: e => e.kraftstoff === k, wert: euro })), 'Kosten', 'st-kosten', `Zusammen ${geld(summe(teil, euro), 0)}. Tippe auf einen Balken.`, '€'),
    zeigeToyota && kosten100.length > 0 && karte('st-kosten100', 'Kosten je 100 km', linien({
      serien: [{ name: 'Kosten', farbe: FARBE['Super E5'], punkte: kosten100.map(i => ({ t: +new Date(i.zeitpunkt), y: i.kosten, text: `${tag(i.zeitpunkt)}: ${geld(i.kosten)} je 100 km` })) }],
      stellen: 1, ruhetext: `Toyota, von ${geld(Math.min(...kosten100.map(i => i.kosten)))} bis ${geld(Math.max(...kosten100.map(i => i.kosten)))} je 100 km` })),
    zeigeToyota && strecken.length > 0 && jeZeit(strecken, [{ name: 'Strecke', farbe: FARBE['Super E5'], passt: () => true, wert: e => e.km }], 'Strecke', 'st-strecke', `Zusammen ${zahl(summe(strecken, e => e.km), 0)} km. Tippe auf einen Balken.`, 'km'),
    marken.length > 0 && karte('st-marken', 'Tankstellen', el('table', { class: 'tabelle' }, el('thead', {}, el('tr', {}, ['Marke', 'Anzahl', 'Ø €/l'].map(t => el('th', {}, t)))),
      el('tbody', {}, marken.map(([m, l]) => el('tr', {}, el('td', {}, m), el('td', {}, l.length), el('td', {}, zahl(literpreisSchnitt(l), 3))))))));
}

function gruppiere(liste, f) {
  const g = {};
  for (const e of liste) (g[f(e)] ??= []).push(e);
  return g;
}

function stationskarte(oben, teil) {
  const feld = el('div', { id: 'karte' });
  zeichne(oben, feld, el('p', { class: 'leise', style: 'margin-top:10px' }, 'Die Zahl zeigt, wie oft du dort getankt hast. Die Karte braucht Internet.'));
  const stationen = Object.values(gruppiere(teil.filter(e => e.lat != null), e => `${e.marke}|${e.strasse}|${e.ort}`));
  landkarte = L.map(feld, { attributionControl: true });
  landkarte.attributionControl.setPrefix('');
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap-Mitwirkende' }).addTo(landkarte);
  const punkte = [];
  for (const s of stationen) {
    const e = s.at(-1), arten = Object.entries(gruppiere(s, x => x.kraftstoff)).sort((a, b) => b[1].length - a[1].length);
    punkte.push([e.lat, e.lon]);
    L.marker([e.lat, e.lon], { title: titel(e), icon: L.divIcon({ className: '', iconSize: [26, 26], html: el('div', { class: 'stift', style: `background:${FARBE[arten[0][0]]}` }, s.length) }) })
      .bindPopup(el('div', {}, el('b', {}, titel(e)), el('div', {}, [e.strasse, e.ort].filter(Boolean).join(', ')),
        el('div', {}, `${s.length}× getankt, zuletzt am ${tag(e.zeitpunkt)} für ${geld(preisEuro(e), 3)} je Liter`), e.ungefaehr && el('div', { class: 'leise' }, 'Position ungefähr'))).addTo(landkarte);
  }
  if (punkte.length) landkarte.fitBounds(punkte, { padding: [30, 30], maxZoom: 13 }); else landkarte.setView([48.7, 9.2], 8);
}

let verfeinert = false;
/** Fragt genaue Koordinaten bei OpenStreetMap ab, höchstens eine Adresse alle 1,2 Sekunden. */
async function positionenVerfeinern() {
  if (verfeinert || !navigator.onLine) return;
  verfeinert = true;
  try {
    for (const g of Object.values(gruppiere(eintraege.filter(e => e.ungefaehr && !e.gesucht && e.strasse && e.ort), e => `${e.strasse}|${e.ort}|${e.land}`))) {
      const e = g[0], url = new URL('https://nominatim.openstreetmap.org/search');
      url.search = new URLSearchParams({ format: 'jsonv2', limit: 1, street: e.strasse.replace(/^(.*?)\s+(\d.*)$/, '$2 $1'), postalcode: e.ort.match(/^\d+/)?.[0] ?? '', city: ortKurz(e), countrycodes: e.land.toLowerCase() });
      const a = await fetch(url);
      if (!a.ok) return;
      const [t] = await a.json();
      for (const x of g) {
        const aktuell = eintraege.find(y => y.id === x.id);
        if (!aktuell || aktuell.strasse !== e.strasse) continue;
        Object.assign(aktuell, t ? { lat: +t.lat, lon: +t.lon, ungefaehr: false } : { gesucht: true });
        await db.sichere(aktuell);
      }
      await new Promise(r => setTimeout(r, 1200));
    }
  } catch (e) { console.warn('Positionen später erneut suchen', e); } finally { verfeinert = false; }
}

// ---------- Einträge ----------

function liste() {
  const feld = el('div');
  const FILTER = { toyota: e => e.toyota, andere: e => !e.toyota, fehlt: fehltBeleg };
  const fuelle = () => {
    const s = wahl.suche.trim().toLowerCase(), f = FILTER[wahl.filter] ?? (e => !wahl.filter || e.kraftstoff === wahl.filter);
    const treffer = eintraege.filter(e => f(e) && (!s || `${titel(e)} ${e.strasse} ${e.ort} ${e.kraftstoff} ${tag(e.zeitpunkt)} ${e.notiz}`.toLowerCase().includes(s)));
    const luecken = !s && ['', 'toyota'].includes(wahl.filter) ? kilometerstaende(eintraege).luecken : new Map();
    waechter.disconnect();
    feld.replaceChildren(...(treffer.length ? Object.entries(gruppiere(treffer, jahr)).sort((a, b) => b[0] - a[0]).flatMap(([j, l]) =>
      [el('h3', {}, `${j}, ${l.length} Einträge`), el('section', { class: 'karte' }, l.map(e => [zeile(e), luecken.has(e.id) && lueckenzeile(luecken.get(e.id), e)]))]) : [el('p', { class: 'karte leise' }, 'Nichts gefunden.')]));
  };
  zeichne(kopf('Einträge'), el('input', { class: 'suche', type: 'search', placeholder: 'Tankstelle, Ort oder Datum', 'aria-label': 'Suche', value: wahl.suche, oninput: e => { wahl.suche = e.target.value; fuelle(); } }),
    el('div', { class: 'filter' }, auswahl('Filter', wahl.filter, [['', 'Alle Einträge'], ['toyota', 'Nur Toyota'], ['andere', 'Andere Fahrzeuge'], ['fehlt', 'Beleg fehlt'], ...KRAFTSTOFFE.map(k => [k, k])], w => { wahl.filter = w; fuelle(); })), feld);
  fuelle();
}

const zurueckKnopf = () => el('button', { class: 'glas rund', 'aria-label': 'Zurück', onclick: () => zurueck() }, symbol('zurueck'));

async function detail(e) {
  const id = e.id;
  const v = intervalle(eintraege).find(i => i.id === id)?.wert, stand = kilometerstaende(eintraege).staende.get(id);
  const reihe = (n, w) => w && el('div', { class: 'reihe' }, el('span', {}, n), el('span', {}, w));
  const fotoplatz = el('div');
  zeichne(el('header', { class: 'kopf' }, zurueckKnopf(), el('button', { class: 'glas pille', onclick: () => oeffne({ id, bearbeiten: true, schritte: 2 }) }, fehltBeleg(e) ? 'Beleg nachtragen' : 'Bearbeiten')),
    el('h1', { style: 'margin-bottom:14px' }, titel(e)), fotoplatz,
    el('section', { class: 'karte' }, reihe('Datum', tag(e.zeitpunkt) + (e.uhrzeit ? `, ${e.zeitpunkt.slice(11)} Uhr` : '')), reihe('Kraftstoff', e.kraftstoff), reihe('Menge', e.liter == null ? '–' : `${zahl(e.liter)} l`),
      reihe('Literpreis', geld(e.preis, 3, e.waehrung)), reihe('Betrag', geld(e.betrag, 2, e.waehrung)), e.waehrung !== 'EUR' && reihe('In Euro (ca.)', geld(euro(e)))),
    el('section', { class: 'karte' }, reihe('Fahrzeug', e.toyota ? 'Toyota' : 'Anderes Fahrzeug'), reihe('Gefahren', e.km == null ? '–' : `${zahl(e.km, 0)} km`), stand && reihe('Kilometerstand', standAnzeige(stand)), reihe('Verbrauch', v ? `${zahl(v, 1)} l/100 km` : 'nicht berechnet')),
    (e.marke || e.ort) && el('section', { class: 'karte' }, reihe('Tankstelle', e.marke), reihe('Straße', e.strasse), reihe('Ort', e.ort)),
    e.notiz && el('section', { class: 'karte' }, el('p', {}, e.notiz)));
  if (!e.foto) return;
  try {
    const f = await db.ladeFoto(id);
    if (f && fotoplatz.isConnected) { const u = bildAdresse(f); fotoplatz.append(el('section', { class: 'karte' }, el('button', { class: 'foto', 'aria-label': 'Beleg vergrößern', onclick: () => vollbild(u) }, el('img', { src: u, alt: 'Foto des Belegs' })))); }
  } catch (x) { fehler(x); }
}

function vollbild(u) {
  const zu = () => history.back();
  const d = el('dialog', { class: 'voll', oncancel: e => { e.preventDefault(); zu(); }, onclose: () => d.remove() }, el('img', { src: u, alt: 'Beleg', onclick: e => e.target.classList.toggle('zoom') }), el('button', { class: 'rund', 'aria-label': 'Schließen', onclick: zu }, symbol('zu')));
  history.replaceState({ ...ort(), y: scrollY }, '');
  history.pushState(ort(), ''); // damit Zurückwischen nur das Foto schließt
  document.body.append(d);
  d.showModal();
}

// ---------- Formular ----------

let entwurf; // angefangener neuer Eintrag, falls man versehentlich zurückwischt

function formular(alt, schritte) {
  if (!alt && entwurf && !entwurf.foto && entwurf.e.km == null && entwurf.e.betrag == null) entwurf = undefined;
  const e = alt ? { ...alt } : entwurf ? entwurf.e : { id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, zeitpunkt: jetzt(), uhrzeit: true, kraftstoff: 'Super E5', liter: null, preis: null, betrag: null, waehrung: 'EUR', kurs: 1, km: null, voll: true, toyota: true, verbrauchZaehlt: true, marke: '', strasse: '', ort: '', land: 'DE', lat: null, lon: null, ungefaehr: true, foto: false, notiz: '', quelle: 'app' };
  let foto = null, lauf = 0;
  const fortgesetzt = !alt && !!entwurf;
  if (!alt) { entwurf ??= { e, foto: null }; foto = entwurf.foto; }
  const felder = {}, status = el('p', { class: 'status', 'aria-live': 'polite', hidden: true }), warnung = el('p', { class: 'status warn', 'aria-live': 'polite', hidden: true });
  const bildplatz = el('div');

  const zahlfeld = (name, k, n, einheit, klasse = '') => {
    const i = el('input', { inputmode: 'decimal', placeholder: k === 'km' ? '0' : '–', autocomplete: 'off', oninput: () => { e[k] = lies(i.value); pruefe(); } });
    felder[k] = () => { i.value = e[k] == null ? '' : e[k].toLocaleString('de-DE', { maximumFractionDigits: n, minimumFractionDigits: k === 'km' ? 0 : n, useGrouping: false }); };
    return el('label', { class: `feld ${klasse}` }, el('span', {}, name), i, el('span', { class: 'einheit' }, einheit));
  };
  const textfeld = (name, k, platz) => {
    const i = el('input', { placeholder: platz, autocomplete: 'off', oninput: () => { e[k] = i.value.trim(); } });
    felder[k] = () => { i.value = e[k]; };
    return el('label', { class: 'feld' }, el('span', {}, name), i);
  };
  const wahlfeld = (name, k, optionen, danach) => {
    const s = auswahl(name, String(e[k]), optionen, w => { e[k] = w === 'true' ? true : w === 'false' ? false : w; danach?.(); });
    felder[k] = () => { s.value = String(e[k]); };
    return el('label', { class: 'feld' }, el('span', {}, name), s);
  };
  const schalter = (name, k) => {
    const i = el('input', { type: 'checkbox', role: 'switch', onchange: () => { e[k] = i.checked; } });
    felder[k] = () => { i.checked = e[k]; };
    return el('label', { class: 'feld' }, el('span', {}, name), i);
  };
  const stand = el('input', { inputmode: 'numeric', autocomplete: 'off', oninput: () => { e.stand = liesStand(stand.value); } });
  const standzeile = el('label', { class: 'feld' }, el('span', {}, 'Tacho'), stand, el('span', { class: 'einheit' }, 'km'));
  const standHinweis = el('p', { class: 'leise' }, 'Tacho ist freiwillig. Leer lassen, dann rechnet die App.');
  const schaetze = () => { const g = geschaetzt(e, eintraege); stand.placeholder = g == null ? 'freiwillig' : `ca. ${zahl(g, 0)}`; };
  felder.stand = () => { stand.value = e.stand == null ? '' : zahl(e.stand, 0); standzeile.style.display = standHinweis.style.display = e.toyota ? '' : 'none'; };
  const datum = el('input', { type: 'date', max: jetzt().slice(0, 10), oninput: () => { if (datum.value) e.zeitpunkt = datum.value + e.zeitpunkt.slice(10); schaetze(); } });
  const uhr = el('input', { type: 'time', oninput: () => { e.uhrzeit = !!uhr.value; e.zeitpunkt = e.zeitpunkt.slice(0, 11) + (uhr.value || '12:00'); } });
  felder.zeitpunkt = () => { datum.value = e.zeitpunkt.slice(0, 10); uhr.value = e.uhrzeit ? e.zeitpunkt.slice(11) : ''; };
  const kurs = zahlfeld('1 CHF in Euro', 'kurs', 4, '€');
  const zeigeAlles = () => { Object.values(felder).forEach(f => f()); kurs.hidden = e.waehrung === 'EUR'; kurs.style.display = kurs.hidden ? 'none' : ''; pruefe(); };
  const sichern = el('button', { class: 'knopf', onclick: speichern }, 'Speichern');

  function pruefe() {
    const passt = e.liter == null || e.preis == null || e.betrag == null || Math.abs(e.liter * e.preis - e.betrag) <= 0.03;
    warnung.hidden = passt;
    warnung.textContent = passt ? '' : 'Menge mal Literpreis ergibt nicht den Betrag. Bitte prüfe die drei Werte.';
    sichern.disabled = e.betrag == null;
    schaetze();
  }

  const zeigeFoto = f => { const u = bildAdresse(f); bildplatz.replaceChildren(el('button', { class: 'foto', 'aria-label': 'Beleg vergrößern', onclick: () => vollbild(u) }, el('img', { src: u, alt: 'Foto des Belegs' }))); };

  async function lesen(datei) {
    if (!datei) return;
    const meiner = ++lauf;
    status.hidden = false;
    status.className = 'status laeuft';
    status.textContent = localStorage.getItem('erkennungGeladen') ? 'Beleg wird gelesen …' : 'Texterkennung wird einmalig geladen (rund 47 MB) …';
    try {
      const r = await liesFoto(datei);
      localStorage.setItem('erkennungGeladen', '1');
      if (meiner !== lauf || !status.isConnected) return;
      foto = r.foto;
      if (!alt) entwurf.foto = foto;
      zeigeFoto(foto);
      const b = bekannteTankstelle(r.daten, eintraege), fehlt = [];
      if (b.tag) { e.zeitpunkt = `${b.tag}T${b.zeit ?? '12:00'}`; e.uhrzeit = !!b.zeit; } else fehlt.push('Datum');
      if (b.kraftstoff) { e.kraftstoff = b.kraftstoff; if (!alt) e.toyota = e.verbrauchZaehlt = b.kraftstoff.startsWith('Super E'); } else fehlt.push('Kraftstoff');
      Object.assign(e, { liter: b.liter, preis: b.preis, betrag: b.betrag });
      if (b.waehrung !== e.waehrung) { e.waehrung = b.waehrung; e.kurs = b.waehrung === 'CHF' ? 1.07 : 1; }
      Object.assign(e, { marke: b.marke || e.marke, strasse: b.strasse || e.strasse, ort: b.ort || e.ort, land: b.ort ? b.land : e.land });
      if (b.liter == null) fehlt.push('Menge');
      if (b.betrag == null) fehlt.push('Betrag');
      if (!b.ort) fehlt.push('Ort');
      status.className = `status${fehlt.length || !b.geprueft ? ' warn' : ''}`;
      status.textContent = fehlt.length ? `Nicht erkannt: ${fehlt.join(', ')}. Bitte ergänzen.` : b.geprueft ? 'Alles erkannt. Menge, Literpreis und Betrag passen zusammen.' : 'Bitte vergleiche Menge, Literpreis und Betrag mit dem Beleg.';
      zeigeAlles();
    } catch (x) {
      console.error(x);
      if (meiner !== lauf) return;
      foto = await verkleinere(datei).catch(() => null);
      if (foto) { zeigeFoto(foto); if (!alt && entwurf) entwurf.foto = foto; }
      status.className = 'status warn';
      status.textContent = `Der Beleg konnte nicht gelesen werden${navigator.onLine ? '' : ', weil die Texterkennung noch nicht geladen ist und du offline bist'}. Du kannst die Werte von Hand eintragen.`;
    }
  }

  async function speichern() {
    if (e.betrag == null) return;
    if (eintraege.some(x => x.id !== e.id && x.betrag === e.betrag && x.zeitpunkt.slice(0, 10) === e.zeitpunkt.slice(0, 10)) && !confirm('An diesem Tag gibt es schon einen Eintrag mit demselben Betrag. Trotzdem speichern?')) return;
    if (e.toyota && e.km == null && !alt && !confirm('Es fehlen die gefahrenen Kilometer. Ohne sie gibt es keinen Verbrauch. Trotzdem speichern?')) return;
    if (!e.toyota) e.stand = null;
    if (e.stand != null && !standOk(e)) return;
    sichern.disabled = true;
    if (e.quelle === 'kmNotiz') { e.quelle = 'app'; e.notiz = e.notiz.startsWith('Es gibt nur') ? '' : e.notiz; }
    if (!alt || alt.strasse !== e.strasse || alt.ort !== e.ort) {
      const gleich = eintraege.find(x => x.lat != null && x.strasse && x.strasse === e.strasse && x.ort === e.ort), nah = gleich ?? eintraege.find(x => x.lat != null && e.ort && x.ort === e.ort);
      Object.assign(e, { lat: nah?.lat ?? null, lon: nah?.lon ?? null, ungefaehr: gleich ? gleich.ungefaehr : true, gesucht: false });
    }
    if (foto) e.foto = true;
    e.geaendert = Date.now();
    try {
      await db.sichere(e, foto);
      if (!alt) entwurf = undefined;
      await neuLaden();
      navigator.storage?.persist?.();
      const v = intervalle(eintraege).find(i => i.id === e.id)?.wert;
      if (alt) zurueck(); else gehe('eintraege');
      meldung(`Gespeichert.${v ? ` Verbrauch: ${zahl(v, 1)} l/100 km.` : ''}${e.stand != null ? lueckeText(e.id) : ''}`);
      positionenVerfeinern();
    } catch (x) { fehler(x); sichern.disabled = false; }
  }

  const fotoKnopf = (name, kamera, klasse) => {
    const i = el('input', { type: 'file', accept: 'image/*', capture: kamera && 'environment', hidden: true, onchange: () => { lesen(i.files[0]); i.value = ''; } });
    return el('div', {}, i, el('button', { class: `knopf ${klasse}`, onclick: () => i.click() }, kamera && symbol('kamera'), name));
  };
  const bekannte = [...new Map(eintraege.filter(x => x.strasse && x.ort).map(x => [`${x.marke}, ${x.strasse}, ${ortKurz(x)}`, x]))].slice(0, 15);

  zeichne(alt ? el('header', { class: 'kopf' }, zurueckKnopf(), el('h1', { style: 'font-size:22px' }, fehltBeleg(alt) ? 'Beleg nachtragen' : 'Bearbeiten')) : kopf('Neuer Eintrag'),
    el('section', { class: 'karte' }, bildplatz, el('div', { class: 'wahl' }, fotoKnopf('Fotografieren', true, ''), fotoKnopf('Foto wählen', false, 'zweit')), status),
    el('section', { class: 'karte km-karte' }, zahlfeld('Gefahrene Kilometer', 'km', 1, 'km', 'km'), el('p', { class: 'leise' }, 'Seit dem letzten Tanken. Danach den Tageszähler auf null stellen.'), standzeile, standHinweis),
    el('section', { class: 'karte' }, el('h2', {}, 'Vom Beleg'),
      el('label', { class: 'feld' }, el('span', {}, 'Datum'), datum), el('label', { class: 'feld' }, el('span', {}, 'Uhrzeit'), uhr),
      wahlfeld('Kraftstoff', 'kraftstoff', KRAFTSTOFFE.map(k => [k, k])), zahlfeld('Menge', 'liter', 2, 'l'), zahlfeld('Literpreis', 'preis', 3, 'je l'), zahlfeld('Betrag', 'betrag', 2, ''),
      wahlfeld('Währung', 'waehrung', [['EUR', 'Euro'], ['CHF', 'Franken']], () => { e.kurs = e.waehrung === 'CHF' ? 1.07 : 1; zeigeAlles(); }), kurs, warnung),
    el('section', { class: 'karte' }, el('h2', {}, 'Tankstelle'),
      bekannte.length > 0 && el('label', { class: 'feld' }, el('span', {}, 'Bekannte'), auswahl('Bekannte Tankstelle', '', [['', 'Auswählen'], ...bekannte.map(([n], i) => [i, n])], i => { if (i === '') return; const { marke, strasse, ort, land } = bekannte[i][1]; Object.assign(e, { marke, strasse, ort, land }); zeigeAlles(); })),
      textfeld('Marke', 'marke', 'z. B. Aral'), textfeld('Straße', 'strasse', 'Straße und Nummer'), textfeld('Ort', 'ort', 'PLZ und Ort'), wahlfeld('Land', 'land', ['DE', 'AT', 'CH', 'LU', 'FR', 'IT', 'NL', 'BE'].map(l => [l, l]))),
    el('section', { class: 'karte' }, wahlfeld('Fahrzeug', 'toyota', [['true', 'Toyota'], ['false', 'Anderes']], () => { e.verbrauchZaehlt = e.toyota; zeigeAlles(); }), schalter('Vollgetankt', 'voll'), schalter('Zählt für den Verbrauch', 'verbrauchZaehlt'), textfeld('Notiz', 'notiz', 'Optional')),
    sichern,
    fortgesetzt && el('button', { class: 'knopf weg', onclick: () => { entwurf = undefined; frisch(); } }, 'Eingaben verwerfen'),
    alt && el('button', { class: 'knopf weg', onclick: () => entferne(alt, () => zurueck(schritte)) }, 'Eintrag löschen'));
  zeigeAlles();
  if (fortgesetzt && foto) zeigeFoto(foto);
  if (alt?.foto) db.ladeFoto(alt.id).then(f => f && !foto && bildplatz.isConnected && zeigeFoto(f)).catch(console.error);
  if (!alt) ladeErkennung().then(() => localStorage.setItem('erkennungGeladen', '1')).catch(() => {}); // schon laden, während du fotografierst
}

async function verkleinere(datei) {
  const b = await createImageBitmap(datei), s = Math.min(1, 1800 / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = b.width * s; c.height = b.height * s;
  c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.75));
}

// ---------- Start ----------

async function dienst() {
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.register('sw.js');
  let laedt = false;
  const hatte = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hatte && !laedt) { laedt = true; location.reload(); } });
  const biete = w => blatt(el('h2', {}, 'Neue Version verfügbar'), el('p', { class: 'leise' }, 'Deine Einträge bleiben erhalten.'), el('button', { class: 'knopf', onclick: () => w.postMessage('aktivieren') }, 'Jetzt aktualisieren'));
  if (reg.waiting && hatte) biete(reg.waiting);
  reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) biete(w); }); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
}

try {
  await neuLaden();
  zeige();
} catch (e) {
  fehler(e);
  inhalt.append(el('p', { class: 'karte' }, 'Der Speicher dieses Browsers ist nicht verfügbar. Öffne Tankbuch nicht im privaten Modus.'));
}
dienst().catch(console.error);
navigator.storage?.persist?.().catch(() => {});
positionenVerfeinern();
