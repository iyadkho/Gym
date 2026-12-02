# Entscheidungen

Ergänzungen und Präzisierungen zur Spec (`docs/spec.md`), abgestimmt vor Phase 1.
Persönliche Werte (Einkommen, Ziele) stehen bewusst nicht hier.

## Repo und Deployment
- Die Spec liegt öffentlich im Repo, aber ohne den Abschnitt mit den persönlichen Habits und Zielen. Dieser bleibt lokal (`docs/spec.private.md`, in `.gitignore`).
- `personal.json` wird nie committet. Sie wird ausserhalb von GitHub auf das iPhone übertragen und dort über Einstellungen → Import geladen.
- Deployment: Die GitHub Action veröffentlicht bei jedem Push auf `main`. Claude darf in diesem Projekt direkt auf `main` pushen.
- App-Name auf dem Homescreen: **VisionGym**. URL: https://iyadkho.github.io/Gym/

## Training
- Übungen, die an mehreren Tagen vorkommen (z. B. Beinpresse Di und Fr), sind **eine** Übung im Katalog. Verlauf und „Werte vom letzten Mal“ gelten über alle Tage.
- Jede Einheit des Plans lässt sich an jedem Tag starten. „Heute“ schlägt vor: die Einheit des Wochentags, sonst die nächste offene, sonst eine verpasste.
- Pausentimer im Supersatz: nach Satz A keine Pause (direkt weiter zu B), nach B 75 Sekunden.
- Unterstützte Übungen (Klimmzüge, Dips): Eingetragen wird das Gegengewicht. **Abweichung vom Datenmodell:** `exercises.assisted` (boolean), damit Phase 2 „weniger ist besser“ richtig rechnet.
- Übungen, die im Plan nur im Supersatz vorkommen, haben `restSeconds = 120` als Platzhalter (wird im Supersatz nicht verwendet).
- RIR ist optional. Speichern geht ohne RIR mit einem Tap.
- Timer-Ende: farbige Anzeige plus kurzer Ton (im Stumm-Modus des iPhones ohne Ton). Vibration gibt es in iOS-Web-Apps nicht.
- „Trainingsplan bearbeiten“ kommt in **Phase 2**. In Phase 1 kommt der Plan aus `seed/plan.json`.

## Ziele
- **Abweichung vom Datenmodell:** `goals.milestones` (Liste aus `{ year, value }`) für Zwischenziele am selben Ziel, z. B. die Einkommens-Meilensteine 2028 und 2029 am Ziel 2030.
- Fristen: jeweils der 31.12. des Jahres, beim ersten Marathon der 31.05.2027 (in der App änderbar).
- Marathonzeit wird in Minuten gespeichert.

## Import
- Ein vollständiges Backup ersetzt alle Daten (nach Bestätigung).
- `personal.json` fügt nur Habits und Ziele hinzu. Einträge mit gleicher `id` werden aktualisiert, es entstehen also keine Duplikate.

## Oberfläche
- Navigation in Phase 1: Heute, Training, Einstellungen. Die übrigen Tabs kommen mit ihrer Phase.
- Farben aus dem THRIVIN-Design: Hintergrund `#232826`, Flächen `#2B312E`, Linien `#3D4642`, Text `#F2FDFF`, gedämpft `#A9BCBF`, Akzent `#8BE8CB`.
- Schrift: „Neue Montreal“, falls auf dem Gerät vorhanden, sonst die Systemschrift (SF Pro). Die Schriftdatei liegt nicht im Repo (Kaufschrift, öffentliches Repo).
- Kein Router-Paket: Die drei Tabs laufen über den URL-Hash (`#/heute`, `#/training`, `#/einstellungen`).

## Phase 2 (abgestimmt vor Beginn)

### Datenmodell (Schema v2, mit Migration)
- **Neue Tabelle `bodyWeights`** (id, date, weightKg): Körpergewicht wöchentlich tracken. Das ist ein Wunsch über die Spec hinaus.
- **`workouts.exerciseSwaps`**: Variante pro Planposition und Einheit, z. B. „Dips unterstützt“ → „Dips Maschine“.
- **`planDays.active`**: Entfernte Trainingstage mit Verlauf werden nur ausgeblendet. Tage ohne Verlauf werden gelöscht.
- **Neue Übung „Dips Maschine“** (Trizeps, 6–10, 3 Min.). Die Migration fügt sie bestehenden Daten hinzu.
- Backups aus Phase 1 lassen sich weiter einspielen und werden beim Import auf v2 angehoben.

### Regeln
- **Bestleistung:** Das erste Mal einer Übung ist der Basiswert, danach zählt jeder neue Höchstwert. Pro Einheit zählt der beste Satz.
- **Unterstützte Übungen:** Weniger Unterstützung ist besser, mit mindestens repMin Wiederholungen. Bei gleicher Unterstützung zählen mehr Wiederholungen. Die Formel für das geschätzte Maximum gilt hier nicht.
- **Steigerungshinweis:** Alle *geplanten* Sätze der letzten Einheit müssen geloggt sein und jeder mindestens repMax haben. Text: „Gewicht erhöhen“ bzw. „Unterstützung reduzieren“. Die Vorbelegung bleibt unverändert.
- **Gesamtentwicklung:** Durchschnitt der Veränderung über alle Übungen mit mindestens 2 Einheiten im Zeitraum, vom ersten zum letzten Wert. Dazu kommt das Trainingsvolumen in kg (Gewicht × Wdh.) pro Woche, ohne unterstützte Übungen.
- **Ø Einheiten pro Woche:** Gezählt wird erst ab der ersten Woche mit Daten. Leere Wochen vor dem Start drücken den Wert nicht.
- **Wochenvolumen:** Auch Sätze einer laufenden Einheit zählen („geloggte Sätze“ laut Spec). Bei „Einheiten pro Woche“ zählen nur abgeschlossene Einheiten.

### Oberfläche
- **Dashboard:** Zeitraum wählbar (4 W, 8 W, 12 W, 6 M, 1 J, Gesamt). Unter jedem Diagramm gibt es „Zahlen anzeigen“ für die Handrechnung.
- **Variante wechseln:** nur, solange für die Position noch kein Satz geloggt ist.
- **Plan-Editor:** Übungen anlegen, ändern und deaktivieren (nie löschen). Trainingstage anlegen, ändern und entfernen. Pro Tag: Übungen hinzufügen und entfernen, Reihenfolge, Satzzahl, Supersätze. Während eine Einheit läuft, ist der Editor gesperrt.
- Supersatz-Bezeichnungen (1A, 1B …) ergeben sich aus der Position im Plan.

## Phase 3 (abgestimmt vor Beginn)

### Datenmodell (Schema v3, mit Migration)
- **`habits.weekdays`:** optionale Wochentage. Leer bedeutet: jeden Tag fällig, bis das Ziel der Periode erreicht ist.
- **`habits.inputType`:**
  - `check`: nur abhaken
  - `number`: Wert mit Einheit eingeben
  - `checkin`: Wohlbefinden 1–10 plus „Wichtigste Erkenntnis“ als Notiz
- **`habits.measure`:** `count` zählt Einträge (wie in der Spec), `sum` summiert Werte, z. B. 20 km pro Woche oder 1'500 CHF pro Monat.
- **Migration und Import:** ohne Einheit → `check`, Wochen-Check-in → `checkin`, sonst `number`. Messgrösse jeweils `count`.

### Regeln
- **Fällig heute** (geändert am 2.12.2026): aktiv, manuell, **heute eingeplant** (Wochentag gewählt), heute noch nicht erledigt und Ziel der Periode offen. Verpasste Tage erscheinen nicht. Habits ohne Wochentage stehen nur im Habits-Tab, dort mit dem Hinweis „keine Tage“.
- **Höchstens ein Eintrag pro Habit und Tag.** Ein erneuter Tipp macht ihn rückgängig, nach Bestätigung.
- **Quote:** Menge geteilt durch Ziel, höchstens 100 % (Spec). Krafttraining zählt abgeschlossene Workouts.
- **Streak:**
  - Die laufende Periode zählt, sobald ihr Ziel erreicht ist. Solange sie läuft, bricht sie den Streak nicht.
  - Perioden vor dem Beginn eines Habits zählen nicht.
  - Pausen-Wochen, die den Streak schützen, kommen in Phase 5.
- **Bilanz (Wunsch über die Spec hinaus):**
  - Gerechnet wird ab dem 1.1., bei einem neuen Habit ab seinem Beginn.
  - Ist-Menge gegen das anteilige Soll bis heute (pro Tag: Ziel ÷ Länge der Periode). Gute und schwache Perioden gleichen sich aus.
  - Anzeige: „+x voraus“, „im Plan“ oder „−x im Rückstand“. Toleranz: ±0,5 Einträge bei Anzahl, ±5 % des Periodenziels bei Summe.
  - Das Jahresziel ergibt sich automatisch, z. B. 3× pro Woche ≈ 156.
- **Gesamtquote im Dashboard:** Durchschnitt der aktiven Wochen-Habits, die es in der Woche schon gab. Pausierte Habits zählen nicht.
- **Umbenennen** behält den Verlauf. Für einen echten Wechsel (z. B. andere Sprache) den alten Habit pausieren und einen neuen anlegen.

### Oberfläche
- **Navigation:** Heute · Training · Habits · Dashboard. Die Einstellungen liegen hinter dem Zahnrad auf „Heute“, so ist in Phase 4 Platz für „Ziele“.
- **Heute:** Abschnitt „Habits heute“ mit den fälligen und den heute erledigten Habits. Monats-Habits stehen kompakt unter „Diesen Monat“. Krafttraining erscheint nicht, es zählt automatisch.
- **Habits:** Quote, Serie, Bilanz und die letzten 8 Perioden als Punkte. Habits lassen sich bearbeiten, pausieren und fortsetzen. Einträge kann man für vergangene Tage nachtragen, ändern und löschen.

### Update-Datei (2.12.2026)
- Neues Importformat `visiongym-update`: Es ändert nur die enthaltenen Felder bestehender Habits (name, period, targetCount, unit, measure, inputType, weekdays, active). Einträge und alle übrigen Einstellungen bleiben unverändert. Unbekannte ids werden übersprungen und gemeldet.
- Die Datei ist persönlich und wird nie committet (`.gitignore`: `personal-update*.json`).
