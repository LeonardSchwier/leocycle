# Hardware-Abnahme (manuell, echte Geräte)

Diese Prüfungen lassen sich nicht in CI ausführen. Stand: **noch keine durchgeführt.**
Ergebnisse mit Datum, Plattform und Firmware in `docs/hardware-poc.md` eintragen.

| # | Prüfung (Spec 18.3) | Fedora | macOS |
|---|---|---|---|
| H1 | `uv run leocycle probe` listet Services aller drei Geräte | offen | offen |
| H2 | KICKR SNAP verbindet sich über FTMS | offen | offen |
| H3 | SRAM-Powermeter liefert Leistung | offen | offen |
| H4 | Garmin HRM liefert Herzfrequenz | offen | offen |
| H5 | Alle drei Geräte gleichzeitig, 10 Minuten stabil | offen | offen |
| H6 | Kadenz wird plausibel angezeigt | offen | offen |
| H7 | `probe --control`: Widerstand ändert sich bei 0/3/6 % spürbar | offen | offen |
| H8 | Free Ride: Steigungswechsel fühlen sich ruhig und plausibel an | offen | offen |
| H9 | Workout „Hardware-Check 5" im ERG-Modus: Ziel ±5 %, kein Pendeln | offen | offen |
| H10 | Jedes Gerät einzeln trennen (Batterie/Strom) und Wiederverbindung | offen | offen |
| H11 | Fahrten von 30, 60 und 90 Minuten | offen | offen |
| H12 | Exportierte FIT-Datei in Garmin Connect hochladen und prüfen | offen | offen |
