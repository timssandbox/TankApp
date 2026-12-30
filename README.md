# Tankbuch

Web-App für Tankbelege: Foto aufnehmen, Kilometer eintragen, Verbrauch und Kosten ansehen.

- Die Texterkennung läuft auf dem Gerät. Einträge und Fotos liegen nur in der Datenbank des Browsers.
- Ins Internet gehen nur Kartenausschnitte und die Adressen von Tankstellen (Suche der Position bei OpenStreetMap).
- **Nie persönliche Daten hier ablegen:** keine Belege, keine Backups, keine `Tankbuch-*.json`.
- Kein Build nötig. Lokal starten: `python3 -m http.server`, dann `http://localhost:8000`.
- Nach jeder Änderung `VERSION` in `sw.js` erhöhen, sonst bekommen installierte Apps das Update nicht.
