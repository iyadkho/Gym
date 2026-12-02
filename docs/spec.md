# Spec: Tracking-App für Gym, Habits und Ziele 2027–2030

1. Dez. 2026 · @iyad

Eine Web-App für den iPhone-Homescreen, die Krafttraining, Habits und die Ziele 2027–2030 trackt. Alle Daten bleiben lokal auf dem Gerät: kein Server, kein Konto, kein Apple-Entwicklerabo.

## Entscheid und Technik

Die App wird eine installierbare Web-App (PWA), keine native iOS-App. Eine native App läuft ohne bezahltes Apple Developer Program nur 7 Tage pro Installation (Apple). Eine Web-App auf dem Homescreen hat diese Grenze nicht.

- **Stack:** React, TypeScript, Vite, Tailwind. Speicherung in IndexedDB über Dexie. PWA-Funktionen über vite-plugin-pwa. Diagramme mit Recharts. Tests mit Vitest. Jeweils aktuelle stabile Versionen.
- **Kein Backend:** Die App besteht nur aus statischen Dateien. Gehostet wird der Code kostenlos auf GitHub Pages in einem öffentlichen Repo. Eine GitHub Action baut und veröffentlicht die App bei jedem Push automatisch. Im Repo liegt nur Code, keine persönlichen Daten. Trainings-, Habit- und Zieldaten verlassen das iPhone nie.
- **Offline:** Ein Service Worker cached die App vollständig. Sie muss im Flugmodus starten und speichern.
- **Datensicherheit:** Im Manifest `display: standalone` setzen und beim Start `navigator.storage.persist()` aufrufen. Homescreen-Web-Apps sind von Safaris 7-Tage-Löschung ausgenommen (WebKit). Zusätzlich gibt es einen Export als JSON-Datei.
- **Rahmen:** Oberfläche auf Deutsch, Woche beginnt am Montag, Zeitzone Europe/Zurich, Gewichte in kg, Beträge in CHF, für iPhone-Hochformat gebaut.
- **Nicht in Version 1:** Garmin- oder Apple-Health-Anbindung, Cloud-Sync, Push-Mitteilungen, mehrere Benutzer.

## Architektur

Vier Schichten mit klarer Richtung. Neue Module wie Lauftraining oder Finanzen kommen später dazu, ohne dass Bestehendes umgebaut wird.

- `domain/`: reine Logik und Typen, ohne React und ohne Datenbank. Hier liegen alle Regeln aus dem Abschnitt Logik.
- `data/`: Datenbankschema, Migrationen und Repositories. Nur diese Schicht spricht mit Dexie.
- `features/`: ein Ordner pro Bereich (today, training, habits, goals, dashboard, settings) mit Screens und Hooks.
- `ui/`: wiederverwendbare Bausteine wie Buttons, Karten und Diagramme.
- **Regel:** Features greifen nie direkt auf die Datenbank zu, nur über Repositories. Ein neues Modul ist ein neuer Ordner in `features/` plus eine Tabelle in `data/`.
- **Bedienung:** grosse Tippflächen, höchstens zwei Taps bis zum geloggten Satz. Übungen, Habits und Ziele werden in der App angelegt und geändert, nie in Dateien.

## Datenmodell

Übungen, Habits und Ziele sind Daten, kein Code. Ein neuer Habit oder eine neue Übung braucht keine Code-Änderung.

| Tabelle | Felder | Zweck |
|---|---|---|
| exercises | id, name, muscleGroup, repMin, repMax, restSeconds, active | Übungskatalog |
| planDays | id, name, weekday, focus | Trainingstage des Plans |
| planItems | id, planDayId, exerciseId, order, sets, supersetGroup | Übungen pro Trainingstag |
| workouts | id, date, planDayId, startedAt, finishedAt, note | Eine absolvierte Einheit |
| setLogs | id, workoutId, exerciseId, setNumber, weightKg, reps, rir | Ein geloggter Satz |
| habits | id, name, period (week oder month), targetCount, unit, source (manual oder workouts), active | Habit-Definition |
| habitLogs | id, habitId, date, value, note | Ein erledigter Habit |
| goals | id, title, area, type (number, boolean, milestone), unit, startValue, targetValue, stretchValue, deadline, status | Ziel-Definition |
| goalMeasurements | id, goalId, date, value | Ist-Wert zu einem Datum |
| settings | key, value | Einstellungen, letztes Backup |

Jede Tabelle bekommt zusätzlich `createdAt` und `updatedAt`. Das Schema ist versioniert, damit spätere Erweiterungen bestehende Daten migrieren.

## Screens

Sechs Screens, erreichbar über eine Navigationsleiste am unteren Rand.

- **Heute:** Wochentag und Datum, das Training des Tages mit Start-Button, die fälligen Habits zum Abhaken, Wochenstand (z. B. 2 von 4 Einheiten).
- **Training:** Die Übungen des Tages in Planreihenfolge. Pro Satz Gewicht und Wiederholungen, vorbelegt mit den Werten vom letzten Mal und anpassbar über Tasten für +2,5 kg und −2,5 kg. Nach dem Speichern startet der Pausentimer. Supersätze sind als Paar markiert.
- **Habits:** Liste aller Habits mit Wochenquote und Streak. Anlegen, bearbeiten, pausieren.
- **Ziele:** Ziele nach Jahr (2027 bis 2030) mit Fortschrittsbalken, Ist-Wert eintragen, Verlauf der Messungen. Neue Ziele anlegen, bestehende bearbeiten oder archivieren. Quartals-Review mit den fünf Fragen aus dem Masterplan.
- **Dashboard:** Progression pro Übung, Wochenvolumen pro Muskelgruppe gegen Soll, Einheiten pro Woche, Habit-Quote über die letzten 12 Wochen, neue Bestleistungen.
- **Einstellungen:** Trainingsplan bearbeiten, Export und Import als JSON, Datum des letzten Backups.

## Logik

Diese Regeln liegen als reine Funktionen vor und sind mit Tests abgedeckt.

- **Steigerungshinweis:** Wurde bei einer Übung in der letzten Einheit in allen Sätzen repMax erreicht, zeigt die App beim nächsten Mal "Gewicht erhöhen".
- **Pausentimer:** Startet nach jedem gespeicherten Satz mit restSeconds der Übung. In Supersätzen 75 Sekunden.
- **Bestleistung:** Geschätztes Maximum = Gewicht × (1 + Wiederholungen / 30). Ein neuer Höchstwert pro Übung wird markiert.
- **Wochenvolumen:** Anzahl geloggter Sätze pro Muskelgruppe und Kalenderwoche, verglichen mit den geplanten Sätzen.
- **Habit-Quote:** Einträge in der Periode geteilt durch targetCount, maximal 100 %. Streak = aufeinanderfolgende Perioden mit erreichtem Ziel. Der Habit Krafttraining zählt abgeschlossene Workouts automatisch.
- **Zielfortschritt:** (Ist − Start) / (Soll − Start), begrenzt auf 0 bis 100 %. Die Formel gilt auch für sinkende Ziele wie Körperfett und Marathonzeit. Fehlt Startwert oder Messung, steht dort "noch keine Messung" und nicht 0 %.
- **Backup-Erinnerung:** Liegt der letzte Export mehr als 30 Tage zurück, erscheint auf dem Heute-Screen ein Hinweis.

## Gamification

Punkte gibt es nur für erledigte Arbeit, nie für das Öffnen der App.

- **XP und Level:** 10 XP pro geloggtem Arbeitssatz, 20 XP pro erledigtem Habit, 50 XP pro abgeschlossenem Workout, 100 XP pro neuer Bestleistung, 250 XP pro erreichtem Ziel. Die Level-Schwellen wachsen mit jedem Level. XP werden aus den Logs berechnet und nicht separat gespeichert.
- **Streaks:** Wochen in Folge mit 4 Einheiten, und Wochen in Folge mit erfüllten Habits. Pro Quartal lassen sich zwei Wochen als Pause markieren (Krankheit, Ferien, Marathonwoche), ohne dass der Streak reisst.
- **Abzeichen:** erste Einheit, 10, 50 und 100 Einheiten, erste Bestleistung, 4 perfekte Wochen, erstes erreichtes Ziel. Freigeschaltete Abzeichen liegen in einer Tabelle achievements (id, key, unlockedAt).
- **Wochenwertung:** eine Zahl von 0 bis 100 aus Trainingseinheiten, Habit-Quote und Check-in, mit Vergleich zur Vorwoche.
- **Rückmeldung im Moment:** Eine neue Bestleistung und ein abgeschlossenes Workout lösen eine kurze Animation aus.

## Startdaten: Trainingsplan

Torso/Limbs-Split mit 4 Einheiten und 72 Arbeitssätzen pro Woche. Die Daten liegen als `seed/plan.json` vor und werden beim ersten Start importiert. Gleiche Buchstaben in der Spalte Nr. bilden einen Supersatz.

| Tag | Nr. | Übung | Muskelgruppe | Sätze | Wdh. | Pause |
|---|---|---|---|---|---|---|
| Mo – Torso A | 1 | Klimmzüge unterstützt | Rücken | 2 | 6–10 | 3 Min. |
| Mo – Torso A | 2 | Brustgestütztes Rudern | Rücken | 2 | 6–10 | 3 Min. |
| Mo – Torso A | 3 | Schrägbank-Brustpresse | Brust | 2 | 6–10 | 3 Min. |
| Mo – Torso A | 4 | Einarmiges Lat-Rudern | Rücken | 2 | 6–10 | 2 Min. |
| Mo – Torso A | 5 | Schulterdrücken Maschine | Vordere Schulter | 2 | 6–10 | 3 Min. |
| Mo – Torso A | 6 | Butterfly | Brust | 2 | 6–10 | 2 Min. |
| Mo – Torso A | 7 | Seitheben am Kabel | Seitliche Schulter | 3 | 8–12 | 2 Min. |
| Mo – Torso A | 8 | Reverse Butterfly | Hintere Schulter | 2 | 8–12 | 2 Min. |
| Di – Limbs A | 1A | Preacher Curls | Bizeps | 2 | 6–10 | Supersatz |
| Di – Limbs A | 1B | Overhead Triceps Extension | Trizeps | 2 | 6–10 | Supersatz |
| Di – Limbs A | 2 | Beinpresse | Quadrizeps | 2 | 6–10 | 3 Min. |
| Di – Limbs A | 3A | Hammercurls am Kabel | Bizeps | 2 | 6–10 | Supersatz |
| Di – Limbs A | 3B | Triceps Pushdown | Trizeps | 2 | 6–10 | Supersatz |
| Di – Limbs A | 4 | Beinbeuger sitzend | Beinbeuger | 3 | 6–10 | 2 Min. |
| Di – Limbs A | 5 | Beinstrecker | Quadrizeps | 2 | 8–12 | 2 Min. |
| Di – Limbs A | 6A | Wrist Curls | Unterarme | 2 | 8–12 | Supersatz |
| Di – Limbs A | 6B | Reverse Wrist Curls | Unterarme | 2 | 8–12 | Supersatz |
| Di – Limbs A | 7 | Cable Crunches | Bauch | 2 | 8–10 | 2 Min. |
| Do – Torso B | 1 | Brustgestütztes Rudern | Rücken | 2 | 6–10 | 3 Min. |
| Do – Torso B | 2 | Latzug Neutralgriff | Rücken | 2 | 6–10 | 3 Min. |
| Do – Torso B | 3 | Schrägbank-Brustpresse | Brust | 2 | 6–10 | 3 Min. |
| Do – Torso B | 4 | Kabelrudern | Rücken | 2 | 6–10 | 3 Min. |
| Do – Torso B | 5 | Butterfly | Brust | 2 | 6–10 | 2 Min. |
| Do – Torso B | 6 | Seitheben Maschine | Seitliche Schulter | 3 | 8–12 | 2 Min. |
| Do – Torso B | 7 | Reverse Butterfly | Hintere Schulter | 2 | 8–12 | 2 Min. |
| Do – Torso B | 8 | Shrugs | Trapez | 2 | 8–10 | 2 Min. |
| Fr – Limbs B | 1 | Dips unterstützt | Trizeps | 2 | 6–10 | 3 Min. |
| Fr – Limbs B | 2 | Bayesian Cable Curls | Bizeps | 2 | 6–10 | 2 Min. |
| Fr – Limbs B | 3 | Beinpresse | Quadrizeps | 2 | 6–10 | 3 Min. |
| Fr – Limbs B | 4 | Overhead Triceps Extension | Trizeps | 2 | 6–10 | 2 Min. |
| Fr – Limbs B | 5 | Hammercurls am Kabel | Bizeps | 2 | 6–10 | 2 Min. |
| Fr – Limbs B | 6 | Beinbeuger sitzend | Beinbeuger | 3 | 6–10 | 2 Min. |
| Fr – Limbs B | 7 | Beinstrecker | Quadrizeps | 2 | 8–12 | 2 Min. |
| Fr – Limbs B | 8 | Cable Crunches | Bauch | 2 | 8–10 | 2 Min. |

## Startdaten: Habits und Ziele

Habits und Ziele stammen aus einem persönlichen Masterplan. Sie liegen in `personal.json` und kommen nicht ins Repo, weil das Repo öffentlich ist und die Datei Einkommen und persönliche Ziele enthält. Die Datei wird einmalig auf dem iPhone über Einstellungen und Import in die App geladen. Danach lassen sich Habits und Ziele direkt in der App anlegen und ändern.

Die Tabellen dazu stehen in `docs/spec.private.md`, die nur lokal liegt (siehe `.gitignore`).

## Phasen

Jede Phase endet mit Tests für die Logik und einem Test auf dem iPhone. Die nächste Phase startet erst nach der Abnahme.

1. **Grundgerüst und Logging.** Repo und automatisches Deployment auf GitHub Pages, PWA mit Manifest und Service Worker, Datenbank mit Schema, Import der Startdaten, Screens Heute und Training, Pausentimer, Export und Import.
   - Abnahme: Eine komplette Montag-Einheit lässt sich im Flugmodus loggen. Die Daten sind nach einem Neustart noch da. Ein Export lässt sich in einer leeren App wieder einspielen.
2. **Dashboard Training.** Progression pro Übung, Wochenvolumen pro Muskelgruppe gegen Soll, Einheiten pro Woche, Bestleistungen, Steigerungshinweis.
   - Abnahme: Nach zwei geloggten Wochen stimmen alle Zahlen mit einer Handrechnung überein.
3. **Habits.** Anlegen und bearbeiten, Abhaken auf dem Heute-Screen, Wochenquote, Streaks, Wochen-Check-in.
   - Abnahme: Ein neuer Habit lässt sich ohne Code-Änderung anlegen und erscheint am richtigen Tag.
4. **Routinen, Journal und 1%-Methode** (ergänzt am 2.12.2026). Morgen- und Abendroutine mit Phasen und Einführungsstufen, Daily Habit Score, Morning- und Evening-Journal mit Tagesbewertung, Personal Code, Daily Courage Challenge, Adhkar mit Zählern, Kalenderdatei (.ics). Habits nach der 1%-Methode (James Clear): Identität und Stimmen, Auslöser und Tageszeit, Zwei-Minuten-Version, "nie zweimal aussetzen", Goldlöckchen-Vorschläge, Monatskalender, sofortiges Feedback. Persönliche Inhalte kommen wie bisher über personal.json, nie ins Repo.
   - Abnahme: Eine Morgen- und eine Abendroutine lassen sich im Flugmodus komplett abhaken, der Score stimmt mit der Handrechnung. Ein Journal vom Morgen erscheint abends zum Abhaken. Ein neuer Routinepunkt lässt sich ohne Code-Änderung anlegen.
5. **Ziele.** Ziele mit Messungen, Fortschrittsformel, Jahresansicht 2027 bis 2030, Quartals-Review.
   - Abnahme: Ein sinkendes Ziel (Körperfett) zeigt den Fortschritt korrekt. Ein Ziel ohne Messung zeigt "noch keine Messung".
6. **Wissen & Coach** (ergänzt am 3.12.2026). Prinzipien aus ausgewählten Büchern (Lebensziele, Produktivität, Karriere, Finanzen, Charakter und Islam) als Funktionen: Coach-Hinweise aus den eigenen Daten (regelbasiert, offline, ohne KI-Kosten), Impuls des Tages, Reviews und Vorlagen. Auswertungen und Inhalte bleiben privat (personal.json), nie Buchtexte im Repo.
7. **Motivation und Feinschliff.** Gamification mit XP, Level, Streaks und Abzeichen, Wochenrückblick am Sonntag, Backup-Erinnerung, einheitliches dunkles Design.
8. **Optional: Cloud-Sync prüfen.** Vergleich kostenloser Sync-Lösungen (automatische Sicherung, mehrere Geräte) mit ihren Nachteilen (Konto, Gratis-Grenzen, Daten auf fremden Servern). Entscheidung erst nach dem Vergleich; bis dahin bleiben alle Daten lokal.

## Übergabe an Claude Code

Diese Spec als Markdown exportieren und als `docs/spec.md` in einen neuen, leeren Ordner legen. Dann Claude Code in diesem Ordner starten und mit dem Prompt unten beginnen. Nötig ist nur ein kostenloses GitHub-Konto. Projekt, Repo, Konfiguration und Deployment übernimmt Claude Code.

```
Lies docs/spec.md vollständig.

1. Stelle mir zuerst alle Rückfragen zu Unklarheiten. Schreibe noch keinen Code.
2. Erstelle danach einen Umsetzungsplan nur für Phase 1 und warte auf meine Freigabe.
3. Übernimm das gesamte Setup selbst: Projekt anlegen, Abhängigkeiten installieren, öffentliches GitHub-Repo erstellen, GitHub Action für das Deployment auf GitHub Pages einrichten. Sag mir genau, wenn ich etwas selbst tun muss (z. B. bei GitHub anmelden).
4. Baue Phase 1. Schreibe Tests für alle Regeln aus dem Abschnitt "Logik", die Phase 1 betreffen.
5. Lege seed/plan.json aus der Tabelle "Startdaten: Trainingsplan" an. Erzeuge personal.json aus "Startdaten: Habits und Ziele" nur lokal, trage die Datei in .gitignore ein und committe sie nie. Ich importiere sie auf dem iPhone über die Import-Funktion.
6. Gib mir am Ende die URL der App und eine kurze Anleitung: zum Homescreen hinzufügen und personal.json importieren.

Baue nichts aus späteren Phasen. Halte dich an Stack, Architektur und Datenmodell der Spec. Wenn du davon abweichen willst, frag mich vorher.
```

Für jede weitere Phase genügt: "Phase 1 ist abgenommen. Plane Phase 2 laut docs/spec.md und warte auf meine Freigabe."
