/** Verbrauchsintervalle von voll bis voll. Teilbetankungen zählen zur nächsten vollen Tankfüllung. */
export function intervalle(eintraege) {
  const erg = [];
  let liter = 0, km = 0;
  for (const e of [...eintraege].filter(e => e.toyota).sort((a, b) => a.zeitpunkt.localeCompare(b.zeitpunkt))) {
    if (!e.verbrauchZaehlt) { liter = km = 0; continue; }
    if (!e.voll) { liter += e.liter ?? 0; km += e.km ?? 0; continue; }
    if (e.liter > 0 && e.km > 0) erg.push({ id: e.id, zeitpunkt: e.zeitpunkt, liter: e.liter + liter, km: e.km + km, wert: (e.liter + liter) / (e.km + km) * 100 });
    liter = km = 0;
  }
  return erg;
}

/** Kraftstoffkosten je 100 km für jedes Intervall, zum Literpreis der abschließenden Tankfüllung. */
export function kostenJe100(liste, eintraege) {
  const nach = new Map(eintraege.map(e => [e.id, e]));
  return liste.map(i => ({ ...i, kosten: i.wert * preisEuro(nach.get(i.id)) })).filter(i => i.kosten > 0);
}

/** Nach Strecke gewichteter Durchschnitt. */
export function durchschnitt(liste) {
  const km = liste.reduce((s, i) => s + i.km, 0);
  return km ? liste.reduce((s, i) => s + i.liter, 0) / km * 100 : null;
}

export const euro = e => e.betrag == null ? null : e.betrag * (e.kurs ?? 1);
export const preisEuro = e => e.preis == null ? null : e.preis * (e.kurs ?? 1);
export const literpreisSchnitt = liste => {
  const m = liste.filter(e => e.liter && e.betrag != null), l = m.reduce((s, e) => s + e.liter, 0);
  return l ? m.reduce((s, e) => s + euro(e), 0) / l : null;
};
