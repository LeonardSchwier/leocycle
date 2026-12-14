# 1. Produktvision und Zielsetzung

## 1.1 Vision

Entwicklung einer lokal ausführbaren, browserbasierten Indoor-Cycling-Anwendung, die eine virtuelle 3D-Fahrradwelt mit realer Smart-Trainer-Hardware verbindet.

Der Nutzer fährt mit seinem eigenen Rennrad auf einem Smart Trainer durch eine virtuelle Landschaft. Die tatsächliche Fahrerleistung bestimmt die virtuelle Geschwindigkeit. Das Höhenprofil der Straße beeinflusst den Widerstand des Smart Trainers.

Die Anwendung soll die grundlegenden Funktionen eines modernen Indoor-Cycling-Simulators bieten, dabei aber bewusst auf Multiplayer, soziale Funktionen und Cloud-Zwang verzichten. Gamification ist nur als abschaltbare Ergänzung vorgesehen (siehe 3.2a) und standardmäßig aus.

Die Anwendung soll eine eigenständige, private Alternative zu kommerziellen Indoor-Cycling-Plattformen sein.

## 1.2 Produktprinzipien

1. **Privacy first:** Trainingsdaten bleiben standardmäßig lokal.
2. **Offline first:** Alle Kernfunktionen müssen ohne Internet funktionieren.
3. **Hardware first:** Die zuverlässige Kommunikation mit den Sensoren hat höchste technische Priorität.
4. **Performance first:** Flüssige Darstellung ist wichtiger als maximale Grafikqualität.
5. **Modularität:** Fahrphysik, Hardware, Grafik, Workouts und Datenaufzeichnung müssen voneinander unabhängig sein.
6. **Keine Cloud-Abhängigkeit:** Ein Benutzerkonto ist nicht erforderlich.
7. **Offene Daten:** Aktivitäten müssen lokal als FIT-Dateien exportierbar sein.
8. **Erweiterbarkeit:** Neue Regionen, Sensoren und Trainingsfunktionen sollen später ergänzt werden können.

## 1.3 Nicht-Ziele

Folgende Funktionen sind ausdrücklich nicht Bestandteil des MVP:

- Multiplayer
- Andere virtuelle Fahrer
- Rennen gegen andere Nutzer
- Online-Leaderboards
- Soziale Netzwerke
- Gamification als Standardverhalten (nur als optionale, standardmäßig ausgeschaltete Ergänzung, siehe 3.2a)
- Erfahrungspunkte und Level als Standardverhalten (siehe 3.2a)
- Freischaltbare Gegenstände
- Integrierter Zahlungsverkehr
- Zwangsregistrierung
- Cloud-Speicherung
- GPS-Tracking
- Mobile iPad-Anwendung

Diese Funktionen dürfen nicht unnötig die Architektur oder den Entwicklungsumfang verkomplizieren.

# 2. Zielplattformen und Betriebsarten

## 2.1 Unterstützte Plattformen

| Plattform | Priorität | Anforderungen |
|---|---|---|
| Fedora Linux | Primär | Vollständiger Funktionsumfang |
| macOS | Primär | Vollständiger Funktionsumfang |
| iPadOS | Nicht unterstützt | Kein MVP |
| Windows | Nicht unterstützt | Eventuell später |

Referenzhardware:

**Framework Laptop 12**
- Intel Core i5-1334U
- 8 GB RAM
- Fedora Linux 43
- 2 TB Speicher

**MacBook**
- Apple M3
- 24 GB RAM

Die Software muss auf beiden Plattformen mit einer gemeinsamen Codebasis funktionieren.

## 2.2 Betriebsarten

Die Anwendung muss drei Betriebsarten unterstützen:

### A. Lokaler Browserbetrieb

Start über einen lokalen Server.

Beispiel:

`http://localhost:3000`

Das Frontend wird im Browser ausgeführt. Ein lokaler Backend-Prozess übernimmt Bluetooth, Dateiverarbeitung und optionale Garmin-Funktionen.

### B. Desktopbetrieb

Optionales eigenständiges Anwendungsfenster über Tauri.

Die Desktop-Anwendung verwendet dieselbe Web-Oberfläche und dieselben Backend-Komponenten wie der Browserbetrieb.

### C. Offlinebetrieb

Die Anwendung funktioniert ohne Internetverbindung.

Voraussetzung ist, dass die Anwendung zuvor installiert und ihre benötigten Assets lokal bereitgestellt wurden.

Alle Kernfunktionen müssen offline verfügbar sein:

- Free Ride
- 3D-Welt
- Workouts
- Sensorverbindungen
- Trainersteuerung
- Aktivitätsaufzeichnung
- Lokale Aktivitätshistorie
- FIT-Import und FIT-Export
- Einstellungen

Garmin Connect ist die einzige vorgesehene Funktion, die eine Internetverbindung benötigt.

## 2.3 Keine Single-HTML-Anwendung als Zielarchitektur

Eine einzelne HTML-Datei ist nicht die Zielarchitektur.

Gründe:

- Lokaler Bluetooth-Dienst
- Backend-Kommunikation
- Service Worker
- Asset-Verwaltung
- Datenbank
- FIT-Dateiverarbeitung
- Garmin-Integration
- Wartbarkeit

Die Anwendung wird als modulare Webanwendung entwickelt.

# 3. Funktionale Anforderungen

## 3.1 Hauptnavigation

Die Anwendung benötigt folgende Hauptbereiche:

1. Dashboard
2. Free Ride
3. Workouts
4. Aktivitäten
5. Welt / Streckenauswahl
6. Geräte
7. Einstellungen

Die Oberfläche soll aufgeräumt, modern und funktional sein.

Die eigentliche Trainingsansicht muss möglichst viel Bildschirmfläche für die 3D-Welt und die Live-Messwerte reservieren.

## 3.2 Dashboard

Das Dashboard zeigt:

- Letzte Aktivitäten
- Trainingsdauer
- Zurückgelegte Distanz
- Durchschnittsleistung
- Durchschnittliche Herzfrequenz
- Gesamtzahl der Aktivitäten
- Verbundene Sensoren
- Verbindungsstatus des Trainers
- Zuletzt verwendete Workouts

Standardmäßig gibt es keine Gamification und keine künstlichen Belohnungssysteme. Eine optionale Gamification lässt sich in den Einstellungen einschalten (3.2a).

## 3.2a Optionale Gamification (Ergänzung, nicht Teil der ursprünglichen Spezifikation)

Diese Ergänzung ist standardmäßig ausgeschaltet. Solange sie aus ist, zeigt die Anwendung nichts davon an und verhält sich wie ohne sie. Sie bleibt vollständig lokal: kein Konto, kein Netzwerk, kein Multiplayer, keine Ranglisten.

Der Schalter steht im Profil (Einstellungen) und gilt für alle folgenden Punkte. Beim Einschalten werden Punkte, Erfolge und Bestzeiten aus den bereits gespeicherten Aktivitäten berechnet.

- Erfahrungspunkte: 10 XP je gefahrenem Kilometer, 0,5 XP je Höhenmeter Anstieg, 50 XP für ein vollständig absolviertes Workout. Fahrten unter 500 m zählen nicht.
- Level: Level 1 beginnt bei 0 XP. Der Weg von Level L zu Level L+1 kostet 100 + 50 × (L − 1) XP. Das Dashboard zeigt Level und Fortschritt zum nächsten Level.
- Erfolge: erste Fahrt, 100 km und 500 km insgesamt, 1000 Höhenmeter in einer Fahrt, eine Fahrt von mindestens einer Stunde, ein absolviertes Workout, jede echte Strecke einmal vom Start bis ins Ziel gefahren (bei Strecken in einer Richtung zählt nur eine Fahrt, die am Start beginnt), Level 5. Zu jedem Erfolg wird gespeichert, wann er erreicht wurde. Wird eine Aktivität gelöscht, verschwinden ihre Punkte, Erfolge und Bestzeiten.
- Bestzeiten an Anstiegen: Auf den echten Strecken sind Anstiege als Fenster in Bruchteilen der Streckenlänge festgelegt; Start (tiefster Punkt) und Ende (höchster Punkt danach) ergeben sich aus dem Höhenprofil (zum Beispiel der Hauptanstieg von Sa Calobra). Die beste Zeit je Anstieg wird aus den aufgezeichneten Sekundenwerten bestimmt und in der Streckenansicht der Welt gezeigt. Ein Anstieg zählt nur, wenn er vom Anfang bis zum Ende mit durchgehend gemessener Leistung gefahren wurde.
- Hinweise: Während der Fahrt erscheinen kurze Hinweise für ein neues Level, einen Erfolg oder eine Bestzeit, am Ende der Fahrt die noch nicht gezeigten.
- Fahrten mit simulierten Sensoren bringen keine Punkte, Erfolge oder Bestzeiten. Simulierte oder geschätzte Werte werden nie als gemessen gewertet.

## 3.3 Free Ride

Der Free-Ride-Modus ist eine zentrale Funktion.

Der Nutzer kann eine Region auswählen und ohne festgelegtes Trainingsziel durch die virtuelle Welt fahren.

Anforderungen:

- Auswahl einer Region.
- Auswahl einer Strecke oder eines Startpunkts.
- Automatisches Folgen der Straße.
- Keine manuelle Lenkung.
- Wechsel zwischen First Person und Third Person.
- Automatische Widerstandsanpassung.
- Live-Anzeige aller Trainingsdaten.
- Pause und Fortsetzen.
- Training beenden.
- Aktivität lokal speichern.
- FIT-Datei exportieren.

Der Nutzer fährt kontinuierlich. Es gibt keine künstliche Begrenzung auf eine bestimmte Fahrtdauer.

## 3.4 Automatische Straßenführung

Das Fahrrad folgt automatisch dem Straßenverlauf.

Die Position und Ausrichtung des Fahrrads ergeben sich aus der Streckengeometrie und der berechneten virtuellen Geschwindigkeit.

Kurven werden automatisch durchfahren.

Es gibt keine manuelle Lenkung über Tastatur, Maus oder Controller.

Die Kamera darf unabhängig von der Position des Fahrrads bewegt bzw. gewechselt werden, ohne die Fahrphysik zu beeinflussen.

## 3.5 Kameraperspektiven

Zwei Kameraperspektiven müssen unterstützt werden.

**First Person**
- Blick aus der Fahrerperspektive.
- Lenker und Cockpit sichtbar.
- Straße und Landschaft im Vordergrund.

**Third Person**
- Fahrer und Fahrrad sichtbar.
- Kamera hinter dem Fahrrad.
- Dynamische Verfolgung der Position.
- Weiche Kamerabewegungen.

Die Perspektive wird in den Einstellungen festgelegt und soll während der Fahrt ebenfalls umschaltbar sein.

Die gewählte Perspektive wird lokal gespeichert.

## 3.6 Pausenfunktion

Während einer Fahrt muss jederzeit pausiert werden können.

Bei Pause:

- Die virtuelle Simulation stoppt.
- Der Timer wird angehalten.
- Die zurückgelegte Distanz wird nicht weiter erhöht.
- Der Trainer erhält eine sichere, definierte Steuerung.
- Die Aktivität bleibt gespeichert und kann fortgesetzt werden.

Beim Beenden wird die Aktivität finalisiert und lokal gespeichert.

Ein versehentliches Schließen des Browsers darf nicht zum Verlust der gesamten bisherigen Aktivität führen.

# 4. Live-Dashboard und Trainingsansicht

## 4.1 Verbindliche Anforderungen

Während jeder Fahrt müssen die Trainingswerte dauerhaft sichtbar sein.

Das Dashboard ist eine Muss-Anforderung.

Folgende Werte müssen angezeigt werden:

| Messwert | Einheit | Priorität |
|---|---|---|
| Aktuelle Leistung | Watt | Pflicht |
| 3-Sekunden-Leistung | Watt | Pflicht |
| Durchschnittsleistung | Watt | Pflicht |
| Herzfrequenz | BPM | Pflicht |
| Geschwindigkeit | km/h | Pflicht |
| Durchschnittsgeschwindigkeit | km/h | Pflicht |
| Distanz | km | Pflicht |
| Verstrichene Zeit | hh:mm:ss | Pflicht |
| Kadenz | RPM | Optional bei fehlendem Sensor |
| Aktuelle Steigung | % | Pflicht |
| Höhenmeter | m | Pflicht |
| Kalorien | kcal | Optional (mechanische Arbeit in kJ geteilt durch 4,184 und durch den Brutto-Wirkungsgrad 0,24, also etwa 0,996 kcal je kJ) |

Zusätzlich sollen folgende Werte später unterstützt werden:

- 10-Sekunden-Leistung
- 30-Sekunden-Leistung
- Normalized Power (NP)
- Variability Index
- Trainingszonen
- Herzfrequenzzonen

## 4.2 Workout-HUD

Im Workout-Modus wird das Live-Dashboard erweitert.

Zusätzliche Anzeigen:

- Aktueller Workout-Schritt
- Nächster Workout-Schritt
- Aktuelles Watt-Ziel
- Tatsächliche Leistung
- Verbleibende Intervallzeit
- Fortschritt des gesamten Workouts
- Zielbereich und Abweichung
- Aktuelle Trainingszone

Die Darstellung muss auch bei hoher Belastung schnell erfassbar sein.

## 4.3 Aktualisierungsraten

Empfohlene technische Aktualisierungsraten:

| Komponente | Ziel |
|---|---|
| Leistungssensor | Originale Sensorfrequenz |
| Herzfrequenz | Originale Sensorfrequenz |
| HUD | 5–10 Aktualisierungen/Sekunde |
| Fahrphysik | 30–60 Berechnungen/Sekunde |
| Trainersteuerung | Adaptiv, geräteabhängig |
| 3D-Rendering | Monitor-/Systemabhängig |

Die ursprünglichen Sensordaten müssen gespeichert werden. Die HUD-Glättung darf die aufgezeichneten Rohdaten nicht überschreiben.

## 4.4 Bedienbarkeit

Die Trainingsansicht muss große, gut lesbare Werte verwenden.

Das Dashboard darf nicht durch unnötige Animationen oder visuelle Effekte beeinträchtigt werden.

Die Oberfläche soll eine dunkle, kontrastreiche Trainingsansicht unterstützen.

# 5. Hardwareintegration

## 5.1 Unterstützte Hardware

Die erste Version muss folgende Hardware unterstützen:

| Gerät | Funktion |
|---|---|
| Wahoo KICKR SNAP | Smart-Trainer und Widerstandssteuerung |
| SRAM Powermeter | Primäre Leistungsmessung |
| Garmin Herzfrequenzsensor | Herzfrequenzmessung |

Die Hardware wird unabhängig voneinander verwaltet.

## 5.2 Verbindungsmanagement

Die Anwendung muss:

- Bluetooth-Geräte suchen.
- Geräte identifizieren.
- Geräte manuell auswählen.
- Zuletzt verwendete Geräte speichern.
- Automatisch erneut verbinden.
- Verbindungsstatus anzeigen.
- Verbindungsabbrüche erkennen.
- Sensoren einzeln trennen.
- Sensoren einzeln neu verbinden.

Standardverhalten ist die automatische Verbindung mit den zuletzt verwendeten Geräten.

Eine manuelle Geräteauswahl muss jederzeit möglich sein.

## 5.3 Technische Bluetooth-Schnittstellen

Für die Implementierung sind folgende BLE-Profile zu berücksichtigen:

| Bluetooth-Profil | Zweck |
|---|---|
| Fitness Machine Service (FTMS) | Smart-Trainer |
| Cycling Power Service | SRAM Powermeter |
| Heart Rate Service | Garmin HRM |

Bekannte Standard-UUIDs:

- FTMS: `0x1826`
- Cycling Power: `0x1818`
- Heart Rate: `0x180D`

Die zugehörigen Characteristics müssen entsprechend den Bluetooth-Spezifikationen implementiert werden.

Für den KICKR SNAP müssen insbesondere folgende Funktionen validiert werden:

- Device Discovery
- Service Discovery
- Trainer Control Point
- Simulation Parameters
- Target Power
- Target Resistance, sofern unterstützt
- Aktuelle Leistung
- Gerätestatus

Nicht jede Trainerfunktion darf ohne Prüfung als vorhanden vorausgesetzt werden.

## 5.4 Plattformübergreifende Bluetooth-Implementierung

Die Hardwarekommunikation erfolgt ausschließlich über den lokalen Backend-Dienst.

Empfohlene Bibliothek: Python Bleak.

Bleak unterstützt:
- Linux über BlueZ.
- macOS über CoreBluetooth.

Damit kann die gleiche Hardware-Abstraktion auf beiden Plattformen eingesetzt werden.

Die Anwendung darf nicht von der Web Bluetooth API des Browsers abhängig sein.

## 5.5 Hardware-Abstraktion

Die Cycling Engine darf keine direkten Bluetooth-Befehle enthalten.

Es wird eine eigenständige Hardware-Abstraktionsschicht implementiert.

Vorgesehene Schnittstellen:

```python
class TrainerAdapter:
    async def scan(self): ...
    async def connect(self, device_id): ...
    async def disconnect(self): ...
    async def set_simulation_grade(self, grade): ...
    async def set_target_power(self, watts): ...
    async def set_resistance(self, level): ...
    async def get_status(self): ...

class PowerMeterAdapter:
    async def scan(self): ...
    async def connect(self, device_id): ...
    async def disconnect(self): ...
    async def get_power(self): ...
    async def get_cadence(self): ...

class HeartRateAdapter:
    async def scan(self): ...
    async def connect(self, device_id): ...
    async def disconnect(self): ...
    async def get_heart_rate(self): ...
```

Die konkreten Rückgabewerte und Fehlerobjekte müssen über gemeinsame typisierte Datenmodelle standardisiert werden.

## 5.6 Priorität der Messwerte

Der SRAM Powermeter ist die maßgebliche Leistungsquelle.

Der KICKR SNAP wird zur Widerstandssteuerung verwendet.

Die Trainerleistung darf nicht zur SRAM-Leistung addiert werden.

Falls der Trainer ebenfalls Leistung meldet, wird diese als zusätzliche Diagnoseinformation gespeichert, nicht als zweite Fahrerleistung.

Der Garmin-Herzfrequenzsensor liefert die maßgebliche Herzfrequenz.

Falls Kadenz vom Powermeter bereitgestellt wird, wird diese verwendet.

Falls keine Kadenz verfügbar ist, wird der Wert als nicht verfügbar angezeigt. Es darf keine erfundene Kadenz angezeigt werden.

## 5.7 Verbindungsabbrüche

Bei einem Verbindungsabbruch muss die Anwendung unterscheiden zwischen:

- Trainer verloren.
- Powermeter verloren.
- Herzfrequenzsensor verloren.

Ein Ausfall des Herzfrequenzsensors darf die Fahrt nicht beenden.

Ein Ausfall des Powermeters muss zu einem sichtbaren Warnhinweis führen. Die Anwendung darf nicht stillschweigend Trainerleistung als SRAM-Leistung ausgeben.

Bei einem Trainer-Ausfall wird die virtuelle Simulation nicht unkontrolliert fortgesetzt. Die Widerstandssteuerung wird in einen sicheren Zustand überführt.

Nach Wiederherstellung der Verbindung muss die Anwendung die Messwerte wieder aufnehmen können.

# 6. Cycling Engine und Fahrphysik

## 6.1 Grundprinzip

Die Cycling Engine ist das zentrale technische Modul.

Sie ist unabhängig von:

- React
- Three.js
- Bluetooth
- Garmin
- FIT-Dateien

Die Engine berechnet die virtuelle Fahrt ausschließlich anhand der Streckendaten, der Fahrerleistung und der konfigurierten physikalischen Parameter.

Die Grafikengine erhält die berechneten Positions- und Bewegungsdaten.

## 6.2 Physikalisches Modell

Die erste Version verwendet ein vereinfachtes, aber konsistentes Fahrradmodell.

Berücksichtigte Faktoren:

- Fahrergewicht
- Fahrradgewicht
- Fahrerleistung
- Streckensteigung
- Rollwiderstand
- Luftwiderstand
- Schwerkraft

Die virtuelle Geschwindigkeit wird aus der verfügbaren Leistung berechnet.

Grundmodell:

\[
P = (F_\text{roll}+F_\text{aero}+F_\text{gravity}) \cdot v
\]

Mit:

\[
F_\text{roll}=C_{rr}\cdot m\cdot g\cdot\cos(\theta)
\]

\[
F_\text{aero}=\frac{1}{2}\rho C_dA v^2
\]

\[
F_\text{gravity}=m g\sin(\theta)
\]

Dabei:

- \(P\): verfügbare Fahrerleistung in Watt
- \(m\): Gesamtgewicht von Fahrer und Fahrrad
- \(g\): Erdbeschleunigung
- \(\theta\): Steigungswinkel
- \(C_{rr}\): Rollwiderstandskoeffizient
- \(\rho\): Luftdichte
- \(C_dA\): aerodynamischer Widerstandsparameter
- \(v\): virtuelle Geschwindigkeit

Die Geschwindigkeit muss numerisch stabil berechnet werden.

Es darf keine negative Geschwindigkeit oder unkontrollierte Beschleunigung entstehen.

Bei sehr niedriger oder fehlender Leistung muss die Geschwindigkeit entsprechend abnehmen.

## 6.3 Konfigurierbare Parameter

Der Nutzer muss mindestens folgende Parameter einstellen können:

- Körpergewicht
- Fahrradgewicht
- FTP
- Optional Rollwiderstandsprofil
- Optional aerodynamisches Profil

Standardwerte für physikalische Konstanten werden in der Anwendung hinterlegt.

Nicht bekannte persönliche Werte dürfen nicht als Tatsachen angenommen werden. Beim ersten Setup werden notwendige Werte abgefragt.

## 6.4 Streckensteigung

Die Steigung wird aus dem Höhenprofil der Straße berechnet.

\[
grade=\frac{\Delta h}{\Delta s}\cdot100
\]

Die Cycling Engine verwendet die aktuelle Streckenposition und ermittelt daraus die lokale Steigung.

Für die Widerstandssteuerung ist eine geglättete Steigung erforderlich, damit kurze Höhenprofil-Schwankungen nicht zu unruhigen Trainerbefehlen führen.

## 6.5 Widerstandssteuerung im Free Ride

Der KICKR SNAP erhält die simulierte Steigung.

Grundverhalten:

| Steigung | Verhalten |
|---|---|
| Stark bergab | Widerstand reduzieren |
| 0 % | Grundwiderstand |
| 3 % | Erhöhter Widerstand |
| 5 % | Deutlich erhöhter Widerstand |
| 8 % | Hoher Widerstand |
| 10 % | Sehr hoher Widerstand |

Die Tabelle dient als konzeptionelle Orientierung, nicht als feste Widerstandskalibrierung.

Die tatsächliche Trainerreaktion muss anhand des realen KICKR SNAP validiert werden.

Die Steuerung muss:

- Begrenzte Steigungswerte verwenden.
- Änderungen glätten.
- Übermäßig häufige Befehle vermeiden.
- Herstellergrenzen berücksichtigen.
- Verbindungsfehler erkennen.

## 6.6 Gefälle

Bei negativem Gefälle soll der Widerstand reduziert werden.

Die virtuelle Geschwindigkeit ergibt sich weiterhin aus dem physikalischen Modell.

Ein Gefälle darf nicht zu unbegrenzter Beschleunigung führen.

Für die erste Version wird eine definierte maximale virtuelle Geschwindigkeit verwendet. Diese muss konfigurierbar sein.

## 6.7 ERG-Modus

Im Workout-Modus muss ein ERG-Modus verfügbar sein.

Die Anwendung soll eine Ziel-Leistung an den Trainer übermitteln.

Da der SRAM Powermeter die maßgebliche Leistungsquelle ist, muss ein externer Leistungsregelkreis möglich sein.

Die konkrete Implementierung hängt von den tatsächlich verfügbaren Steuerungsfunktionen des KICKR SNAP ab.

Vorzugsweise:

1. Workout liefert das aktuelle Watt-Ziel.
2. SRAM Powermeter liefert die tatsächliche Leistung.
3. Regler berechnet die Leistungsabweichung.
4. Trainer erhält eine angepasste Widerstandsvorgabe.
5. Der Vorgang wird mit begrenzter Frequenz wiederholt.

Ein PID-Regler kann als Ausgangspunkt dienen.

Es müssen Anti-Windup, Begrenzungen und eine sichere Reaktion auf Sensor-Ausfälle vorgesehen werden.

Es darf kein instabiler Regelkreis entstehen, der ständig zwischen hohen und niedrigen Widerständen wechselt.

Die tatsächliche Regelqualität ist Teil des Hardware-Proof-of-Concepts.

## 6.8 Entkopplung von Fahrphysik und Trainer

Die virtuelle Geschwindigkeit wird aus dem SRAM Powermeter und dem physikalischen Modell berechnet.

Der Trainerwiderstand bildet die virtuelle Strecke ab.

Der Trainer darf nicht die alleinige Quelle für die virtuelle Geschwindigkeit sein.

Damit bleiben Simulation und Trainingsaufzeichnung konsistent.

# 7. FTP und Trainingszonen

## 7.1 FTP-Konfiguration

FTP ist ein Pflichtbestandteil der Anwendung.

Der Nutzer kann seine FTP manuell einstellen.

Die FTP wird lokal gespeichert.

Änderungen an der FTP dürfen keine bereits abgeschlossenen Aktivitäten rückwirkend verändern.

## 7.2 FTP-Verwendung

Die FTP dient zur:

- Berechnung von Leistungszonen.
- Darstellung der Trainingsintensität.
- Konfiguration von Workouts.
- Berechnung von Prozent-FTP-Zielen.
- Trainingsübersicht.

Die Anwendung muss absolute Watt-Ziele und relative FTP-Ziele unterstützen.

Beispiel:

```text
FTP: 250 W

50 % FTP = 125 W
75 % FTP = 187.5 W
90 % FTP = 225 W
100 % FTP = 250 W
120 % FTP = 300 W
```

## 7.3 Automatische FTP-Schätzung

Eine automatische FTP-Schätzung ist nicht Teil des MVP.

Die Architektur soll eine spätere Erweiterung ermöglichen.

# 8. Workout Engine

## 8.1 Anforderungen

Die Anwendung muss drei Quellen für Workouts unterstützen:

1. Eigene Workouts.
2. Importierte Workouts.
3. Vorgefertigte Workouts.

Die Workout Engine ist unabhängig von der 3D-Welt.

Workouts müssen auch auf einer einfachen Teststrecke ausgeführt werden können.

## 8.2 Workout-Editor

Der Nutzer kann Workouts selbst erstellen.

Unterstützte Workout-Schritte:

- Warm-up
- Cool-down
- Konstante Leistung
- Leistungsintervall
- Erholung
- Wiederholte Intervalle
- Zeitbasierte Schritte
- Optional distanzbasierte Schritte

Jeder Schritt kann ein Watt-Ziel oder ein FTP-Prozentziel erhalten.

## 8.3 Importformate

Folgende Formate sind Pflicht:

| Format | Funktion |
|---|---|
| ZWO | Zwift Workout Import |
| ERG | Leistungsbasiertes Workout |
| FIT Workout | Garmin Workout Import |

Wichtig: Ein FIT-Aktivitätsfile ist nicht dasselbe wie ein FIT-Workoutfile.

Der FIT-Workout-Importer muss FIT-Dateien vom Typ Workout verarbeiten.

FIT-Aktivitätsdateien werden nicht automatisch als strukturierte Workouts interpretiert.

## 8.4 ZWO-Import

Der ZWO-Importer muss:

- XML einlesen.
- Workout-Metadaten auslesen.
- Intervalle verarbeiten.
- Leistungsziele interpretieren.
- Wiederholungen berücksichtigen.
- Ungültige Workouts ablehnen.
- Fehler verständlich anzeigen.

## 8.5 ERG-Import

Der ERG-Importer muss die Struktur und Watt-Ziele der Datei verarbeiten.

Nicht unterstützte Funktionen müssen mit einer klaren Fehlermeldung angezeigt werden.

## 8.6 FIT-Workout-Import

Der FIT-Workout-Importer muss:

- FIT-Header validieren.
- Dateityp prüfen.
- Workout-Nachricht lesen.
- Workout-Schritte auslesen.
- Zeit- und Leistungsziele interpretieren.
- Ungültige Dateien ablehnen.

## 8.7 Workout-Ausführung

Während eines Workouts:

- Aktuelles Ziel anzeigen.
- Tatsächliche Leistung anzeigen.
- Intervallzeit anzeigen.
- Nächstes Intervall anzeigen.
- Fortschritt anzeigen.
- Pausieren und fortsetzen.
- Workout abbrechen.

Das Workout darf nicht automatisch beendet werden, wenn ein Herzfrequenzsensor ausfällt.

# 9. 3D-Welt und Open World

## 9.1 Zielsetzung

Die Anwendung erhält eine zusammenhängende virtuelle Welt mit mehreren Regionen.

Die erste Region ist eine ländliche Landschaft mit Wäldern, Feldern und Straßen.

Die Welt soll langfristig erweitert werden können.

## 9.2 Weltkonzept

Die Welt besteht aus:

- Zentralem Startbereich.
- Ländlichen Regionen.
- Waldgebieten.
- Offenen Landschaften.
- Straßen mit unterschiedlichen Höhenprofilen.
- Flachen Abschnitten.
- Hügeln.
- Längeren Anstiegen.
- Gefällen.

Es gibt keine anderen Fahrer oder Multiplayer-Objekte.

## 9.3 Streckenaufbau

Die Welt wird hybrid aufgebaut:

**Handgebaute Bereiche**
- Definierte Straßen.
- Kurven.
- Höhenprofile.
- Landschaftselemente.
- Visuell gestaltete Regionen.

**Prozedural generierte Bereiche**
- Straßenabschnitte.
- Verbindungsstraßen.
- Variationen von Höhenprofilen.
- Wiederverwendbare Landschaftsbausteine.

Die prozedurale Generierung muss reproduzierbar sein.

Eine Strecke muss anhand einer gespeicherten Kennung bzw. eines Seeds erneut erzeugt werden können.

## 9.4 Streckendaten

Eine Strecke muss mindestens folgende Daten besitzen:

- Strecken-ID.
- Name.
- Region.
- Startposition.
- Streckenlänge.
- Höhenprofil.
- Straßenverlauf.
- Lokale Steigung.
- Streckengeometrie.
- Kamera- und Navigationsdaten.

Die Streckengeometrie und das Höhenprofil müssen voneinander unabhängig bearbeitbar sein.

## 9.5 Straßenführung

Die virtuelle Straße definiert den Verlauf des Fahrrads.

Das Fahrrad bewegt sich anhand einer Position entlang der Streckengeometrie.

Die Orientierung wird aus der Tangente der Straße abgeleitet.

Die Kamera folgt der Fahrradposition.

Das System muss sanfte Kurvenübergänge und stabile Bewegungen gewährleisten.

## 9.6 Grafikengine

Empfehlung: Three.js.

Die Grafikengine muss folgende Funktionen unterstützen:

- 3D-Landschaft.
- Straßen.
- Vegetation.
- Beleuchtung.
- Schatten.
- Skybox bzw. Himmel.
- Texturen.
- Level of Detail.
- Instancing.
- Frustum Culling.
- Asset Streaming.

Die Implementierung soll WebGL als verbindliche Rendering-Basis verwenden.

WebGPU kann später als optionale Erweiterung untersucht werden.

## 9.7 Grafikstil

Ziel ist eine realistische, aber performante Darstellung.

Priorität:

1. Flüssige Bewegung.
2. Gute Lesbarkeit der Umgebung.
3. Glaubwürdige Landschaft.
4. Realistische Beleuchtung.
5. Detailreichtum.

Keine maximale Fotorealismus-Anforderung.

## 9.8 Weltgröße

Die Weltgröße wird nicht vorab künstlich festgelegt.

Sie muss anhand der verfügbaren Hardware und der gemessenen Performance wachsen können.

Die erste Version soll eine kleine, vollständige und hochwertige Region enthalten.

Die Welt darf nicht von Anfang an mit einer riesigen Menge an Assets geladen werden.

## 9.9 Asset Streaming

Nur die aktuell benötigten Weltbereiche werden geladen.

Benachbarte Bereiche können vorab geladen werden.

Nicht benötigte Bereiche müssen wieder aus dem Speicher entfernt werden.

Texturen, Vegetation und Geometrie müssen nach Möglichkeit wiederverwendet werden.

# 10. Activity Recorder und FIT

## 10.1 Grundanforderung

Jede Trainingseinheit wird lokal aufgezeichnet.

Der Activity Recorder arbeitet unabhängig von Garmin.

Alle Daten werden zunächst lokal gespeichert.

Die Aufzeichnung darf nicht von einer Internetverbindung abhängen.

## 10.2 Aufzuzeichnende Werte

- Zeitstempel
- Leistung
- Herzfrequenz
- Kadenz, falls verfügbar
- Virtuelle Geschwindigkeit
- Virtuelle Distanz
- Steigung
- Höhenmeter
- Workout-Status
- Workout-Schritte
- Pausenereignisse

GPS-Koordinaten dürfen nicht aufgezeichnet werden.

Es wird kein künstlicher GPS-Track erzeugt.

## 10.3 Datenqualität

Der Activity Recorder muss zwischen folgenden Zuständen unterscheiden:

- Messwert vorhanden.
- Messwert nicht verfügbar.
- Sensorverbindung verloren.
- Messwert ungültig.
- Messwert geschätzt.

Geschätzte Werte dürfen nicht als echte Sensorwerte ausgegeben werden.

Fehlende Herzfrequenz darf nicht mit einem künstlichen Wert ersetzt werden.

## 10.4 FIT Activity Export

Die Anwendung muss standardkonforme FIT-Aktivitätsdateien erzeugen.

Die FIT-Datei muss mindestens folgende Informationen enthalten, soweit vorhanden:

- File ID
- Activity
- Session
- Lap
- Record
- Device Info
- Event

Record-Daten enthalten insbesondere:

- Zeitstempel
- Herzfrequenz
- Leistung
- Kadenz
- Geschwindigkeit
- Distanz
- Optional Höhe

Es dürfen keine GPS-Koordinaten erzeugt oder eingetragen werden.

Die Datei muss mit dem offiziellen Garmin FIT SDK validiert werden.

## 10.5 FIT-Export

Nach jeder abgeschlossenen Aktivität:

- FIT-Datei erzeugen.
- Lokal speichern.
- Download ermöglichen.
- Aktivität in der Historie anzeigen.

Der Nutzer muss FIT-Dateien auch nachträglich exportieren können.

## 10.6 FIT-Import

FIT-Workoutdateien werden vom Workout-System importiert.

FIT-Aktivitätsdateien können später optional in einer Aktivitätshistorie importiert werden.

Diese Funktionen sind technisch voneinander getrennt zu implementieren.

## 10.7 Datenaufbewahrung

Aktivitäten werden lokal gespeichert, bis der Nutzer sie löscht.

Das Löschen einer Aktivität muss ausdrücklich bestätigt werden.

Ein automatisches Löschen darf nicht stattfinden.

# 11. Garmin Connect Integration

## 11.1 Grundprinzip

Garmin Connect ist optional.

Die Anwendung funktioniert vollständig ohne Garmin-Konto.

Es gibt keine verpflichtende Anmeldung.

## 11.2 Integration

Die Garmin-Integration soll nach dem Vorbild von Endurain umgesetzt werden.

Als technische Referenz kann `python-garminconnect` dienen.

Es handelt sich um eine inoffizielle Integration, nicht um eine offiziell garantierte Garmin-API.

Die Anwendung muss daher mit Änderungen oder Ausfällen der Schnittstelle umgehen können.

## 11.3 Verbindungsprozess

1. Nutzer öffnet Garmin-Einstellungen.
2. Nutzer aktiviert die Garmin-Integration.
3. Anmeldung wird durchgeführt.
4. Session wird lokal geschützt gespeichert.
5. Verbindung wird überprüft.
6. Synchronisation kann aktiviert werden.

## 11.4 Upload

Nach einer abgeschlossenen Aktivität:

1. Aktivität lokal speichern.
2. FIT-Datei erzeugen.
3. Upload-Warteschlange aktualisieren.
4. Internetverbindung prüfen.
5. Garmin-Verbindung prüfen.
6. Upload durchführen.
7. Upload-Ergebnis speichern.

Bei Fehlern wird die Aktivität nicht gelöscht.

Ein erneuter Upload darf keine unbeabsichtigten Duplikate erzeugen. Soweit die Schnittstelle keine zuverlässige Idempotenz bietet, muss die Anwendung eine lokale Upload-ID und den Synchronisationsstatus führen.

## 11.5 Offline-Verhalten

Wenn keine Internetverbindung besteht:

- Aktivität lokal speichern.
- FIT-Datei erzeugen.
- Synchronisation als ausstehend markieren.
- Später erneut versuchen.

Garmin darf niemals die lokale Trainingsaufzeichnung blockieren.

## 11.6 Datenschutz

Garmin-Zugangsdaten und Session-Tokens dürfen nicht unverschlüsselt in IndexedDB oder im Browser-Cache gespeichert werden.

Bevorzugte Speicherung:

- macOS: Keychain.
- Fedora: Secret Service / System-Keyring.

Die lokale Garmin-Komponente muss separat deaktivierbar sein.

Bei Deaktivierung werden die geschützten Zugangsdaten und Sessions gelöscht.

Die lokal gespeicherten Aktivitäten bleiben erhalten.

## 11.7 Fehlerbehandlung

Folgende Fehler müssen behandelt werden:

- Ungültige Zugangsdaten.
- Abgelaufene Session.
- Garmin nicht erreichbar.
- Upload fehlgeschlagen.
- Upload-Limit oder Serverfehler.
- Ungültige FIT-Datei.
- Doppelte Aktivität.
- Temporäre Internetunterbrechung.

Die Integration muss modular bleiben, damit sie bei Änderungen an Garmin ersetzt werden kann.

# 12. Datenschutz und Offline-Architektur

## 12.1 Standardzustand

Die Anwendung ist standardmäßig vollständig lokal.

Keine externen Verbindungen außer solchen, die der Nutzer ausdrücklich aktiviert.

Es gibt keine Telemetrie und keine verpflichtende Analyse.

## 12.2 Lokale Daten

Folgende Daten bleiben lokal:

- Benutzerprofil.
- Körpergewicht.
- Fahrradgewicht.
- FTP.
- Geräteinformationen.
- Sensor-Konfiguration.
- Workouts.
- Aktivitäten.
- FIT-Dateien.
- Einstellungen.
- Streckenfortschritt.
- Garmin-Session, falls aktiviert.

## 12.3 Offline-Speicherung

Empfohlene Aufteilung:

**IndexedDB**
- Frontend-Einstellungen.
- Workout-Metadaten.
- UI-Zustände.
- Offline-Asset-Metadaten.

**SQLite**
- Aktivitäten.
- Sensor-Konfiguration.
- Benutzerprofil.
- Workout-Daten.
- Garmin-Synchronisationsstatus.
- Historie.

Große 3D-Assets werden als lokale Dateien bzw. versionierte Asset-Pakete verwaltet.

## 12.4 Offline-Assets

Beim ersten Download werden die erforderlichen Assets lokal bereitgestellt.

Dazu gehören:

- Frontend.
- JavaScript.
- CSS.
- 3D-Modelle.
- Texturen.
- Sounds, falls verwendet.
- Streckendaten.
- Workout-Beispiele.

Die Anwendung muss anschließend ohne externe CDN-Abhängigkeiten starten können.

## 12.5 Lokaler Netzwerkzugriff

Der Backend-Dienst darf standardmäßig ausschließlich an `127.0.0.1` gebunden sein.

Kein unnötiger Zugriff aus dem lokalen Netzwerk.

CORS muss auf die eigenen lokalen Origins beschränkt werden.

Die lokale API darf nicht ohne Authentisierung von anderen Webseiten angesprochen werden können.

# 13. Technische Gesamtarchitektur

## 13.1 Architekturprinzip

Die Anwendung besteht aus einem Frontend, einem lokalen Backend und einer unabhängigen Cycling Engine.

```text
+--------------------------------------+
|          Frontend Application        |
|                                      |
| React + TypeScript                   |
| Three.js                             |
| Live Dashboard                       |
| Workout UI                           |
| Activity History                     |
+------------------+-------------------+
                   |
            REST + WebSocket
                   |
+------------------v-------------------+
|            Local Backend             |
|                                      |
| FastAPI                              |
| Device Manager                       |
| Bluetooth Service                    |
| FIT Service                          |
| Garmin Service                       |
| Local Database                       |
+------------------+-------------------+
                   |
+------------------v-------------------+
|           Cycling Engine             |
|                                      |
| Physics                              |
| Speed Calculation                    |
| Grade Calculation                    |
| Workout Control                      |
| Activity Recording                   |
+------------------+-------------------+
                   |
+------------------v-------------------+
|             Hardware                 |
|                                      |
| Wahoo KICKR SNAP                     |
| SRAM Power Meter                     |
| Garmin HRM                           |
+--------------------------------------+
```

Die Darstellung ist logisch. Die Cycling Engine kann als eigenständiges Modul im Backend implementiert werden.

## 13.2 Empfohlener Technologie-Stack

| Bereich | Technologie |
|---|---|
| Programmiersprache Frontend | TypeScript |
| UI | React |
| 3D | Three.js |
| Rendering | WebGL |
| Backend | Python |
| API | FastAPI |
| Bluetooth | Bleak |
| Linux BLE | BlueZ |
| macOS BLE | CoreBluetooth |
| Kommunikation | WebSocket |
| REST | HTTP |
| Datenbank | SQLite |
| Frontend Storage | IndexedDB |
| FIT | Garmin FIT SDK / geeignete Bibliothek |
| Garmin | python-garminconnect |
| Desktop | Tauri |
| Offline | PWA / Service Worker |

## 13.3 Monorepository

Empfohlene Projektstruktur:

```text
cycling-simulator/
│
├── apps/
│   ├── web/
│   │   ├── src/
│   │   │   ├── components/
│   │   │   ├── pages/
│   │   │   ├── dashboard/
│   │   │   ├── settings/
│   │   │   ├── workouts/
│   │   │   └── world/
│   │   └── public/
│   │
│   └── desktop/
│       └── src-tauri/
│
├── backend/
│   ├── api/
│   ├── bluetooth/
│   ├── devices/
│   ├── trainer/
│   ├── power_meter/
│   ├── heart_rate/
│   ├── cycling_engine/
│   ├── workouts/
│   ├── activities/
│   ├── fit/
│   ├── garmin/
│   ├── database/
│   └── security/
│
├── packages/
│   ├── shared-types/
│   ├── physics/
│   ├── workout-formats/
│   └── world-data/
│
├── assets/
│   ├── models/
│   ├── textures/
│   ├── environments/
│   └── routes/
│
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── hardware/
│   └── performance/
│
├── docs/
│
└── README.md
```

Die tatsächliche Verzeichnisstruktur kann während der Implementierung angepasst werden, sofern die Modultrennung erhalten bleibt.

# 14. Backend-API

## 14.1 REST-Endpunkte

Vorgesehene API-Struktur:

| Methode | Endpoint | Funktion |
|---|---|---|
| GET | `/api/health` | Backend-Status |
| GET | `/api/devices` | Bekannte Geräte |
| POST | `/api/devices/scan` | Bluetooth-Suche |
| POST | `/api/devices/connect` | Gerät verbinden |
| POST | `/api/devices/disconnect` | Gerät trennen |
| GET | `/api/devices/status` | Verbindungsstatus |
| GET | `/api/profile` | Benutzerprofil |
| PUT | `/api/profile` | Profil speichern |
| GET | `/api/workouts` | Workouts auflisten |
| POST | `/api/workouts/import` | Workout importieren |
| POST | `/api/workouts` | Workout erstellen |
| GET | `/api/activities` | Aktivitäten auflisten |
| GET | `/api/activities/{id}` | Aktivität anzeigen |
| POST | `/api/activities/{id}/export` | FIT erzeugen |
| DELETE | `/api/activities/{id}` | Aktivität löschen |
| GET | `/api/garmin/status` | Garmin-Status |
| POST | `/api/garmin/connect` | Garmin verbinden |
| POST | `/api/garmin/sync` | Synchronisation starten |

## 14.2 WebSocket

Live-Daten werden über WebSocket übertragen.

Beispielhafte Nachricht:

```json
{
  "type": "telemetry",
  "timestamp": 1790000000,
  "power": 185,
  "heart_rate": 142,
  "cadence": 88,
  "speed": 31.4,
  "distance": 24800,
  "elapsed_time": 2912,
  "grade": 5.2,
  "elevation": 1850
}
```

Weitere Nachrichtentypen:

- `device_status`
- `trainer_status`
- `workout_state`
- `activity_state`
- `connection_lost`
- `connection_restored`
- `warning`
- `error`

Das Backend muss Datenübertragungen mit Zeitstempeln versehen.

Die Frontend-Anzeige darf nicht durch blockierende Datenbank- oder Grafikoperationen verzögert werden.

# 15. Datenmodelle

## 15.1 UserProfile

```text
UserProfile
- id
- weight_kg
- bike_weight_kg
- ftp_watts
- preferred_camera
- units
- created_at
- updated_at
```

Es wird zunächst nur ein lokales Benutzerprofil unterstützt.

## 15.2 Device

```text
Device
- id
- name
- manufacturer
- model
- device_type
- bluetooth_identifier
- service_uuids
- last_connected_at
- auto_connect
- enabled
```

Bluetooth-Identifikatoren dürfen nicht als universell portable MAC-Adressen behandelt werden. macOS kann beispielsweise plattformspezifische Geräte-IDs verwenden.

## 15.3 Activity

```text
Activity
- id
- name
- activity_type
- started_at
- ended_at
- duration_seconds
- distance_meters
- elevation_gain_meters
- average_power
- maximum_power
- average_heart_rate
- maximum_heart_rate
- average_speed
- average_cadence
- ftp_at_activity
- workout_id
- world_region_id
- sync_status
- fit_file_path
```

## 15.4 ActivityRecord

```text
ActivityRecord
- id
- activity_id
- timestamp
- power
- heart_rate
- cadence
- virtual_speed
- virtual_distance
- grade
- elevation
- data_quality
```

## 15.5 Workout

```text
Workout
- id
- name
- description
- source_format
- total_duration
- total_steps
- created_at
- updated_at
```

## 15.6 WorkoutStep

```text
WorkoutStep
- id
- workout_id
- step_index
- step_type
- duration_seconds
- target_type
- target_value
- target_value_end
- repeat_count
```

## 15.7 GarminSync

```text
GarminSync
- id
- activity_id
- status
- attempts
- last_attempt_at
- uploaded_at
- remote_activity_id
- last_error
```

Passwörter und Session-Tokens gehören ausdrücklich nicht in diese Datenmodelle.

# 16. Performance-Anforderungen

## 16.1 Priorität

Die Anwendung muss auf dem Framework Laptop mit 8 GB RAM vernünftig nutzbar sein.

Das MacBook M3 mit 24 GB RAM ist die leistungsstärkere Referenzplattform.

Grafikdetails dürfen dynamisch reduziert werden.

## 16.2 Performance-Ziele

Die folgenden Werte sind Entwicklungsziele, keine bereits garantierten Hardwaremessungen:

| Kennzahl | Framework | MacBook M3 |
|---|---:|---:|
| Ziel-Framerate | 30 FPS | 60 FPS |
| Mindest-Framerate bei normaler Fahrt | 25 FPS | 45 FPS |
| Renderauflösung | Dynamisch | Dynamisch |
| Grafikdetails | Low–Medium | Medium–High |
| Texturqualität | Reduziert | Höher |
| Schatten | Optional reduziert | Höher |

Das System soll bei normalen Fahrbedingungen keine dauerhaften Ruckler zeigen.

## 16.3 Speicherverwaltung

Die Anwendung muss auf 8 GB RAM Rücksicht nehmen.

Anforderungen:

- Keine unnötigen großen Speicherobjekte.
- Texturgrößen begrenzen.
- Wiederverwendung von Geometrie.
- Instancing für Vegetation.
- Nicht benötigte Assets entladen.
- Speicherlecks vermeiden.
- Langzeitfahrten testen.
- 3D-Assets nicht vollständig auf einmal laden.

## 16.4 Dynamische Grafikqualität

Mindestens drei Profile:

**Low**
- Reduzierte Schatten.
- Geringere Texturauflösung.
- Weniger Vegetation.
- Reduzierte Sichtweite.

**Balanced**
- Ausgewogene Details.
- Moderate Schatten.
- Mittlere Sichtweite.
- Standardprofil.

**High**
- Höhere Texturqualität.
- Mehr Vegetation.
- Höhere Sichtweite.
- Verbesserte Schatten.

Standard ist Balanced.

Eine automatische Qualitätsanpassung soll später anhand der Framerate möglich sein.

# 17. Fehlerbehandlung und Wiederherstellung

Die Anwendung muss folgende Fehler kontrolliert behandeln:

- Bluetooth-Verbindung fehlgeschlagen.
- Sensor nicht gefunden.
- Trainer nicht erreichbar.
- Powermeter ausgefallen.
- Herzfrequenzsensor ausgefallen.
- WebSocket getrennt.
- Backend beendet.
- Browser geschlossen.
- Datenbankfehler.
- FIT-Datei ungültig.
- Speicherplatz knapp.
- Garmin-Upload fehlgeschlagen.
- Grafikengine verloren oder WebGL-Kontext zurückgesetzt.

## 17.1 Crash Recovery

Während einer Aktivität müssen die Daten regelmäßig lokal persistiert werden.

Bei einem Absturz muss eine unvollständige Aktivität erkannt werden.

Beim nächsten Start soll der Nutzer die Möglichkeit erhalten:

- Aktivität wiederherstellen, sofern der Zustand sicher rekonstruiert werden kann.
- Aktivität als unvollständig speichern.
- Aktivität verwerfen.

Ein unvollständiger Datensatz darf nicht als vollständig abgeschlossene Aktivität ausgegeben werden.

## 17.2 Trainer-Sicherheitsverhalten

Bei Backend-Absturz oder Kommunikationsverlust muss der Trainer in einen definierten sicheren Zustand überführt werden, soweit die Verbindung dies noch zulässt.

Es dürfen keine unbegrenzt wiederholten oder veralteten Widerstandsbefehle gesendet werden.

Nach Wiederverbindung muss die Steuerung kontrolliert neu initialisiert werden.

# 18. Teststrategie

## 18.1 Unit Tests

Pflicht:

- Geschwindigkeitsberechnung.
- Steigungsberechnung.
- Höhenmeterberechnung.
- Widerstandsmodell.
- FTP-Prozentberechnung.
- Workout-Schrittverarbeitung.
- Zeitberechnung.
- Distanzintegration.
- FIT-Datenaufbereitung.

## 18.2 Integration Tests

Pflicht:

- Frontend/Backend-Kommunikation.
- WebSocket-Telemetrie.
- Datenbank.
- Workout-Import.
- FIT-Export.
- Aktivitätswiederherstellung.
- Gerätestatus.

## 18.3 Hardware Tests

Mit echter Hardware:

- Wahoo KICKR SNAP verbinden.
- SRAM Powermeter verbinden.
- Garmin HRM verbinden.
- Alle drei Geräte gleichzeitig betreiben.
- Leistung auslesen.
- Herzfrequenz auslesen.
- Kadenz auslesen, falls verfügbar.
- Trainerwiderstand verändern.
- Steigungsänderungen simulieren.
- Verbindungsabbrüche testen.
- Erneute Verbindung testen.
- Längere Fahrten durchführen.

## 18.4 FIT Tests

FIT-Dateien müssen:

- Mit dem Garmin FIT SDK validiert werden.
- Ohne GPS-Koordinaten erzeugt werden.
- Leistung enthalten.
- Herzfrequenz enthalten, falls vorhanden.
- Geschwindigkeit und Distanz enthalten.
- Session- und Lap-Daten korrekt enthalten.
- In Garmin Connect praktisch getestet werden.

## 18.5 Performance Tests

Mindestens:

- 30 Minuten Free Ride.
- 60 Minuten Free Ride.
- 90 Minuten Workout.
- Kamerawechsel während der Fahrt.
- Regionale Asset-Nachladung.
- Browserneustart nach Aktivität.
- Langzeitbeobachtung des RAM-Verbrauchs.

Beide Referenzgeräte müssen getestet werden.

# 19. MVP und Entwicklungsphasen

Die Entwicklung erfolgt in aufeinander aufbauenden Phasen.

## Phase 0 – Technischer Proof of Concept

Höchste Priorität.

Ziel: Nachweisen, dass die Hardware zuverlässig funktioniert.

Implementierung:

- Python-Projekt.
- FastAPI.
- Bleak.
- Bluetooth-Scan.
- Wahoo-Verbindung.
- SRAM-Verbindung.
- Garmin-HRM-Verbindung.
- Live-Telemetrie.
- Wahoo-Steuerung.
- Externe Leistung als primäre Datenquelle.

Abnahmekriterium:

Alle drei Geräte können gleichzeitig verbunden werden. Die Leistung und Herzfrequenz werden zuverlässig ausgelesen. Der Trainer lässt sich kontrolliert steuern.

Die Tests müssen auf Fedora und macOS stattfinden.

## Phase 1 – Cycling Engine

Implementierung:

- Physikalisches Modell.
- Virtuelle Geschwindigkeit.
- Distanzberechnung.
- Höhenmeter.
- Steigungsberechnung.
- Widerstandssteuerung.
- FTP.
- ERG-Regelung.
- Simulation ohne 3D.

Abnahmekriterium:

Eine virtuelle Fahrt kann anhand realer Leistung und eines simulierten Höhenprofils durchgeführt werden.

## Phase 2 – Live Dashboard

Implementierung:

- React.
- TypeScript.
- WebSocket.
- Live-Dashboard.
- Geräteverwaltung.
- Einstellungen.
- Free-Ride-Steuerung.
- Pausenfunktion.

Abnahmekriterium:

Alle Messwerte werden während einer Fahrt zuverlässig und gut lesbar angezeigt.

## Phase 3 – Erste 3D-Welt

Implementierung:

- Three.js.
- Straßenmodell.
- Erste ländliche Region.
- Höhenprofil.
- Automatische Straßenführung.
- First Person.
- Third Person.
- Fahrradmodell.
- Landschaftselemente.

Abnahmekriterium:

Der Nutzer kann mit dem realen Trainer eine virtuelle Strecke durchfahren.

## Phase 4 – Workout Engine

Implementierung:

- Workout-Editor.
- ZWO-Import.
- ERG-Import.
- FIT-Workout-Import.
- FTP-Ziele.
- Intervallsteuerung.
- ERG-Modus.
- Workout-HUD.

Abnahmekriterium:

Ein vollständiges strukturiertes Workout kann erstellt, importiert und ausgeführt werden.

## Phase 5 – Activity Recording und FIT

Implementierung:

- Lokale Aktivitätsdatenbank.
- Live-Aufzeichnung.
- FIT Activity Export.
- FIT-Validierung.
- Aktivitätshistorie.
- Wiederherstellung.
- Download.

Abnahmekriterium:

Eine abgeschlossene Aktivität kann vollständig offline aufgezeichnet, gespeichert und als gültige FIT-Datei exportiert werden.

## Phase 6 – Offline und Desktop

Implementierung:

- Service Worker.
- Lokale Assets.
- Offline-Start.
- Lokale Backend-Verwaltung.
- Tauri-Verpackung.
- Fedora- und macOS-Builds.

Abnahmekriterium:

Nach der Installation und dem initialen Download funktioniert die Anwendung ohne Internet.

## Phase 7 – Garmin Integration

Implementierung:

- python-garminconnect.
- Freiwillige Anmeldung.
- Session-Speicherung.
- Keychain / Secret Service.
- FIT-Upload.
- Warteschlange.
- Wiederholungslogik.
- Synchronisationsstatus.

Abnahmekriterium:

Eine lokale FIT-Aktivität kann bei verfügbarer Internetverbindung optional an Garmin Connect übertragen werden.

## Phase 8 – Ausbau der Welt

Implementierung:

- Weitere Regionen.
- Prozedurale Straßenabschnitte.
- Erweiterte Landschaft.
- Asset Streaming.
- Grafikoptimierung.
- Erweiterte Streckenbibliothek.

Abnahmekriterium:

Neue Regionen können ergänzt werden, ohne die Performance bestehender Regionen zu beeinträchtigen.

# 20. Definition of Done

Ein Feature gilt nur dann als fertig, wenn:

1. Die Funktion implementiert ist.
2. Die Funktion in die bestehende Architektur integriert ist.
3. Fehlerfälle behandelt werden.
4. Unit Tests vorhanden sind, wo sinnvoll.
5. Integrationstests vorhanden sind, wo sinnvoll.
6. Die Funktion dokumentiert ist.
7. Keine unnötigen Cloud-Abhängigkeiten entstanden sind.
8. Offline-Anforderungen eingehalten werden.
9. Die Anwendung auf den Zielplattformen getestet wurde.

Ein visueller Prototyp ohne funktionierende Hardwareintegration gilt nicht als abgeschlossenes MVP.

# 21. Verbindliche Entwicklungsregeln für Coding Agents

Diese Regeln gelten für Codex, Claude Code und andere automatisierte Entwicklungswerkzeuge.

## 21.1 Architektur

- Keine monolithische Implementierung.
- Keine Vermischung von Grafik und Fahrphysik.
- Keine direkten Bluetooth-Aufrufe aus React-Komponenten.
- Keine Garmin-Abhängigkeit der Cycling Engine.
- Keine Speicherung sensibler Zugangsdaten im Browser.
- Keine externen CDN-Abhängigkeiten für den Offline-Kern.

## 21.2 Entwicklungsprozess

Vor jeder größeren Implementierungsphase:

1. Bestehende Architektur prüfen.
2. Anforderungen der Phase lesen.
3. Abhängigkeiten identifizieren.
4. Implementierungsplan erstellen.
5. Tests definieren.
6. Funktion implementieren.
7. Tests ausführen.
8. Dokumentation aktualisieren.

Keine großen Features gleichzeitig implementieren, wenn sie voneinander abhängige Grundlagen benötigen.

## 21.3 Technische Unsicherheiten

Ein Coding Agent darf keine unbekannten Hardwarefunktionen erfinden.

Wenn eine Bluetooth-Characteristic, ein Trainerkommando oder ein Garmin-Endpunkt nicht verifiziert ist:

- Dokumentation prüfen.
- Hardware-Proof-of-Concept durchführen.
- Ergebnis dokumentieren.
- Erst anschließend die produktive Implementierung erstellen.

## 21.4 Qualität

- Typisierte Schnittstellen.
- Klare Fehlerobjekte.
- Logging ohne sensible Daten.
- Verständliche Benutzerfehler.
- Wiederherstellbare Aktivitäten.
- Keine stillschweigende Ersetzung echter Messwerte durch Schätzungen.
- Keine unkontrollierten Hintergrundprozesse.

# 22. MVP-Abnahmekriterien

Das MVP ist abgeschlossen, wenn alle folgenden Anforderungen erfüllt sind:

| ID | Abnahmekriterium | Muss |
|---|---|---|
| MVP-01 | Anwendung startet lokal auf Fedora | Ja |
| MVP-02 | Anwendung startet lokal auf macOS | Ja |
| MVP-03 | Wahoo KICKR SNAP ist verbunden | Ja |
| MVP-04 | SRAM Powermeter liefert Wattwerte | Ja |
| MVP-05 | Garmin HRM liefert Herzfrequenz | Ja |
| MVP-06 | Alle drei Geräte arbeiten gleichzeitig | Ja |
| MVP-07 | Trainerwiderstand wird gesteuert | Ja |
| MVP-08 | Virtuelle Geschwindigkeit wird berechnet | Ja |
| MVP-09 | Free Ride ist verfügbar | Ja |
| MVP-10 | First Person ist verfügbar | Ja |
| MVP-11 | Third Person ist verfügbar | Ja |
| MVP-12 | Live-Dashboard funktioniert | Ja |
| MVP-13 | Aktivitäten werden lokal gespeichert | Ja |
| MVP-14 | FIT-Export funktioniert | Ja |
| MVP-15 | Workout-Editor funktioniert | Ja |
| MVP-16 | ZWO-Import funktioniert | Ja |
| MVP-17 | ERG-Import funktioniert | Ja |
| MVP-18 | FIT-Workout-Import funktioniert | Ja |
| MVP-19 | FTP kann eingestellt werden | Ja |
| MVP-20 | Offlinebetrieb funktioniert | Ja |
| MVP-21 | Kein Benutzerkonto notwendig | Ja |
| MVP-22 | Garmin kann optional aktiviert werden | Ja |
| MVP-23 | Garmin-Synchronisation funktioniert | Ja |
| MVP-24 | FIT-Dateien enthalten keine GPS-Koordinaten | Ja |
| MVP-25 | Framework-Performance ist akzeptabel | Ja |
| MVP-26 | MacBook-Performance ist akzeptabel | Ja |

Garmin-Synchronisation ist als optionale Produktfunktion vorgesehen, aber die Kernabnahme des lokalen Cycling-Simulators darf nicht von Garmin abhängen.

# 23. Technische Referenzen

Die folgenden Dokumentationen dienen als maßgebliche technische Referenzen:

- Garmin FIT SDK: https://developer.garmin.com/fit/
- Garmin FIT Activity Files: https://developer.garmin.com/fit/file-types/activity
- Garmin FIT Workout Files: https://developer.garmin.com/fit/file-types/workout
- Bleak Documentation: https://bleak.readthedocs.io/
- Three.js Documentation: https://threejs.org/docs/
- FastAPI Documentation: https://fastapi.tiangolo.com/
- React Documentation: https://react.dev/
- Tauri Documentation: https://tauri.app/
- Endurain: https://github.com/joaoh82/endurain
- python-garminconnect: https://github.com/cyberjunky/python-garminconnect

---

# 24. Abschließende Produktdefinition

Der Offline Cycling Simulator ist eine lokal ausführbare 3D-Indoor-Cycling-Anwendung für Fedora Linux und macOS.

Er verbindet einen Wahoo KICKR SNAP, einen SRAM Powermeter und einen Garmin-Herzfrequenzsensor.

Die tatsächliche Fahrerleistung wird zur Berechnung der virtuellen Geschwindigkeit verwendet. Das Höhenprofil der virtuellen Welt steuert den Widerstand des Smart Trainers.

Der Nutzer kann ohne Multiplayer und ohne die (optionale, standardmäßig ausgeschaltete) Gamification durch eine virtuelle ländliche Welt fahren oder strukturierte Workouts absolvieren.

Alle Trainingsdaten werden lokal aufgezeichnet. Aktivitäten können jederzeit als FIT-Dateien exportiert werden.

Eine optionale Garmin-Connect-Integration ermöglicht die Synchronisation, ohne dass dafür die lokale Funktionsfähigkeit eingeschränkt wird.

Die Anwendung ist offlinefähig, datenschutzorientiert und modular aufgebaut.

**Oberstes Entwicklungsziel: Ein zuverlässiger, flüssiger und realistischer Indoor-Cycling-Simulator, der vollständig lokal betrieben werden kann.**
