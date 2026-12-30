/**
 * Kilometerstand des Toyota beim jeweiligen Tanken.
 * Abgelesene Stände (`stand`) gelten genau. Dazwischen und danach wird mit den gefahrenen
 * Kilometern weitergezählt, vor dem ersten abgelesenen Stand wird zurückgerechnet.
 *
 * Liefert `staende`: id → { wert, genau } und `luecken`: id des abgelesenen Eintrags → { km, seit }.
 * Eine positive Lücke sind gefahrene Kilometer ohne Eintrag, eine negative zu viel eingetragene.
 */
export function kilometerstaende(eintraege) {
  const liste = eintraege.filter(e => e.toyota).sort((a, b) => a.zeitpunkt.localeCompare(b.zeitpunkt) || (a.id < b.id ? -1 : 1));
  const staende = new Map(), luecken = new Map(), erster = liste.findIndex(e => e.stand != null);
  if (erster < 0) return { staende, luecken, letzter: liste.at(-1) };

  let wert = liste[erster].stand;
  for (let i = erster; i > 0; i--) {
    wert -= liste[i].km ?? 0;
    if (wert < 0) break;
    staende.set(liste[i - 1].id, { wert, genau: false });
  }

  let anker = erster;
  wert = liste[erster].stand;
  staende.set(liste[erster].id, { wert, genau: true });
  for (let i = erster + 1; i < liste.length; i++) {
    const e = liste[i];
    wert += e.km ?? 0;
    if (e.stand != null) {
      // Gerundete Tageszähler weichen je Eintrag bis zu einem Kilometer ab, das ist keine Lücke.
      const km = Math.round(e.stand - wert);
      if (Math.abs(km) > Math.max(5, i - anker)) luecken.set(e.id, { km, seit: liste[anker].zeitpunkt });
      wert = e.stand;
      anker = i;
    }
    staende.set(e.id, { wert, genau: e.stand != null });
  }
  return { staende, luecken, letzter: liste.at(-1) };
}

/** Voraussichtlicher Stand für einen Eintrag, wenn man seinen eigenen abgelesenen Stand weglässt. */
export function geschaetzt(eintrag, eintraege) {
  return kilometerstaende([...eintraege.filter(e => e.id !== eintrag.id), { ...eintrag, stand: null }]).staende.get(eintrag.id)?.wert ?? null;
}

/** Abgelesene Stände dürfen mit der Zeit nur steigen. Liefert den Eintrag, der dem widerspricht. */
export function widerspruch(eintrag, eintraege) {
  return eintraege.find(e => e.toyota && e.stand != null && e.id !== eintrag.id && (e.zeitpunkt < eintrag.zeitpunkt ? e.stand > eintrag.stand : e.stand < eintrag.stand));
}

/** Liest „123.456“, „123 456“ und „123456,7“. */
export function liesStand(text) {
  const s = text.replace(/[.\s'’]/g, '').replace(',', '.');
  return s && Number.isFinite(+s) && +s >= 0 ? Math.round(+s) : null;
}
