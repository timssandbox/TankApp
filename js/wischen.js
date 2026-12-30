import { el, symbol } from './hilfen.js';

const BREITE = 152;
let offen; // schließt die gerade geöffnete Zeile

export const schliesseZeile = () => offen?.();
document.addEventListener('pointerdown', e => { if (!e.target.closest('.wisch.offen')) schliesseZeile(); });
document.addEventListener('scroll', () => schliesseZeile(), { passive: true });

/** Zeile, die beim Wischen nach links „Bearbeiten“ und „Löschen“ freigibt. */
export function wischzeile(zeile, bearbeiten, loeschen) {
  const aktion = (name, bild, klasse, tun) => el('button', { class: klasse, tabindex: -1, onclick: () => { setze(false); tun(); } }, symbol(bild), name);
  const aktionen = el('div', { class: 'aktionen', 'aria-hidden': 'true' }, aktion('Bearbeiten', 'stift', 'aendern', bearbeiten), aktion('Löschen', 'papierkorb', 'entfernen', loeschen));
  const huelle = el('div', { class: 'wisch' }, aktionen, zeile);
  let start = null, x = 0, basis = 0, gezogen = false;

  const schiebe = w => { x = w; zeile.style.transform = w ? `translateX(${w}px)` : ''; };
  function setze(auf) {
    huelle.classList.remove('zieht');
    huelle.classList.toggle('offen', auf);
    aktionen.setAttribute('aria-hidden', String(!auf));
    aktionen.querySelectorAll('button').forEach(b => { b.tabIndex = auf ? 0 : -1; });
    schiebe(auf ? -BREITE : 0);
    if (auf) offen = () => setze(false); else offen = undefined;
  }

  zeile.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button) return;
    start = { x: e.clientX, y: e.clientY };
    basis = x;
    gezogen = false;
  });
  zeile.addEventListener('pointermove', e => {
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!gezogen) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) || (dx > 0 && !basis)) return;
      gezogen = true;
      if (!basis) schliesseZeile();
      huelle.classList.add('zieht');
      zeile.setPointerCapture(e.pointerId);
    }
    const w = Math.min(0, basis + dx);
    schiebe(w < -BREITE ? -BREITE + (w + BREITE) / 4 : w); // hinter dem Anschlag schwergängig
  });
  const ende = e => {
    if (!start) return;
    start = null;
    if (gezogen) setze(e.type === 'pointerup' ? (basis ? x < -BREITE * 0.75 : x < -BREITE * 0.3) : !!basis);
  };
  zeile.addEventListener('pointerup', ende);
  zeile.addEventListener('pointercancel', ende);
  // Nach dem Wischen, oder solange die Zeile offen ist, darf ein Tipp nicht den Eintrag öffnen.
  zeile.addEventListener('click', e => {
    if (!gezogen && !x) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!gezogen) setze(false);
    gezogen = false;
  }, true);
  return huelle;
}
