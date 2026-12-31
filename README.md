# Shelly i4 Gen3 zum Ausprobieren

## Handytest und Inbetriebnahme

**Aufteilung** Nur `device/burner_logger.js` läuft auf dem i4 Gen3. Es gibt keine eigene Geräte-Webseite. Der Logger puffert Schaltzeiten im Ringspeicher. `npm run build` kopiert das Script und das separate Handyprogramm nach `dist/`. Die Handydatei enthält weder den Logger noch Schaltbefehle.

**Handytest ohne Gerät** Öffne `handy.html` in einem Browser mit JavaScript. Wähle **Test ohne Gerät → Beispieldaten ansehen**. Zwei zehnminütige Läufe ergeben bei 2 l/h und 1,10 €/l eine Schätzung von 0,67 l und 0,73 €. Mit **Auswertung verwerfen** leeren.

**Gemeinsamer Simulatortest** Mit `npm start` am PC den Prüfstand unter / öffnen. Nur dort Schaltvorgänge erzeugen. Unter /auswertung auf **Vom Simulator abrufen** tippen. Der Debugserver bleibt auf localhost.

**Flüchtige Auswertung** Nur der Shelly speichert Messungen dauerhaft. Bei jedem Abruf lädt die Handyseite den aktuellen Ringspeicher vollständig in Seiten zu 15 Läufen. Das Handy rechnet im Arbeitsspeicher. Verwerfen, Neuladen und Verlassen der Seite (pagehide) leeren die Ansicht. Beim bloßen Wechsel zwischen Apps kann die Seite geöffnet bleiben. Es gibt keine Messdatenbank und keinen Rohdatenimport oder -export. Daten aus früheren App-Versionen werden weder gelesen noch gelöscht.

**Rechenwerte** Liter pro Brennerstunde und Euro pro Liter einstellen und **Rechenwerte speichern** wählen. Nur diese beiden Zahlen speichert die Seite im lokalen Browserspeicher. Sie gelten für alle Läufe der aktuellen Ansicht. Auf jedem Handy einmal separat einstellen. Derselbe Browser und dieselbe Adresse bzw. Datei sind erforderlich. Private Sitzungen, das Löschen von Browserdaten oder Einschränkungen bei lokalen Dateien können die Einstellungen verwerfen. Nach dem Speichern durch Neuladen prüfen. Bei einem Speicherfehler zeigt die Seite eine Meldung an.

**PDF** Nach dem Abruf und Eingabe gültiger Werte **Zusammenfassung als PDF** wählen. Auf Android im Druckdialog „Als PDF speichern“ wählen. Auf dem iPhone die Druckvorschau mit zwei Fingern aufziehen und über Teilen in Dateien sichern. Die selbst gespeicherte PDF bleibt erhalten. Der Bericht enthält die Summe aller abgerufenen vollständigen Läufe, die verwendeten Werte, Zeitbezug und Warnungen. Undatierte Läufe werden gesondert gezählt.

**Zeit und Plausibilität** Jeder Abruf sendet die Handyzeit vor dem Lesen. Die Ansicht zeigt die Rückmeldung und die Loggerzeit. Der Logger prüft Blockprüfsummen, Reihenfolge und Sequenzgrenzen. Das Handy prüft zusätzlich Anzahl, Sequenzfolge, überlappende Intervalle und Veränderungen des Rings während der Übertragung. Fehler verhindern eine neue Zusammenfassung. Nullsekundenläufe, auffällige Uhrzeiten und unvollständige Läufe erscheinen als Hinweise. Eine nie erfasste Schaltflanke oder eine falsch gestellte Handyuhr lassen sich damit nicht zuverlässig erkennen. Die Prüfsumme ist kein Manipulationsschutz.

**Reichweite** In der Simulation hält ein frisch eingerichteter Offline-Logger 810 abgeschlossene Läufe. Bei 24 Starts täglich sind das 33,75 Tage, bei 30 Starts 27 Tage und bei 48 Starts knapp 17 Tage. Für 31 Tage dürfen in diesem Zeitraum insgesamt höchstens 810 Starts abgeschlossen werden. Ausschlaggebend ist die Anzahl der Schaltzyklen. Geräte-Firmware, Speicherlimits und Startfrequenz vor Ort prüfen.

**Rechnung** für einen einstufigen Ölbrenner mit konstantem Durchsatz. Summe der abgeschlossenen Sekunden im ausgelesenen Ringspeicher geteilt durch 3600, multipliziert mit Litern pro Stunde und anschließend mit Euro pro Liter. Beispiel für zehn Minuten bei 2 l/h und 1,10 €/l ergibt gerundet 0,33 l und 0,37 €. Gerechnet wird vor dem Runden. Den tatsächlichen Durchsatz vom Fachbetrieb bestätigen lassen. Vorlaufzeiten, modulierender Betrieb und fehlende Intervalle verfälschen das Ergebnis. Keine geeichte Abrechnung oder dauerhafte Archivierung.

**Erster Gerätetest** (noch offen)

1. Typenschild i4 Gen3 AC prüfen. Versorgung und Eignung des Brennersignals samt Potentialen durch eine Elektrofachkraft prüfen und anschließen lassen. Keine improvisierte 230-V-Testschaltung. Ohne Versorgung gibt es kein Geräte-WLAN.
2. Firmwareversion notieren. Geschützten Access Point und Geräteanmeldung einrichten. Ersten Eingang als Schalter konfigurieren. Zuerst nur `burner_logger.js` als Script **1** starten. Bei Fehlern zu Script.storage oder Script.addRpcHandler die Firmwareunterstützung klären. Die Beispiele unter device/examples werden nicht benötigt.
3. Nur Script 1 auf Autostart stellen. Eine alte Anzeige aus Script 2 deaktivieren, falls installiert. Der bisherige QR-Code zur Anzeige entfällt.
4. Handy mit dem geschützten Geräte-WLAN verbinden. Lokale Handydatei öffnen, **Vom Shelly abrufen** wählen, lokale IPv4-Adresse und Gerätepasswort eingeben und erneut abrufen. Der direkte Zugriff über ws://IP/rpc ist ein Prototyp. Er benötigt Web Crypto, WebSockets und die Freigabe für lokale Netzwerkzugriffe. iOS-Dateivorschau, Android-Dateimanager oder Browser können diese Funktionen blockieren. HTTPS-Seiten dürfen typischerweise kein unverschlüsseltes ws:// öffnen. Beide Plattformen und die Firmware sind noch am Gerät zu testen.
5. Der Client fragt Shelly.GetDeviceInfo ab und setzt aktivierte Geräteauthentifizierung voraus. Danach verwendet er ausschließlich Script.SyncBurnerClock, Script.GetBurnerStatus und Script.GetBurnerLog. Die Zeitübertragung ist ein Schreibzugriff auf den Zeitbezug des Loggers. Das Gerätepasswort wird von der Anwendung nicht gespeichert. Digest verschlüsselt den Datenverkehr nicht. Keine Portfreigaben, ungenutzte Dienste wie Cloud und MQTT deaktivieren, getrenntes vertrauenswürdiges Netz verwenden.

   **Sicherheitsgrenze** Diese Auswahl im Client sperrt keine anderen Firmware-Methoden. Vor dem Einsatz testen, dass alle drei Script-Methoden ohne Anmeldung verweigert werden. Die Geräteanmeldung gewährt administrative Rechte. Nur der Eigentümer sollte direkt abrufen. Für strikte Zugriffsbeschränkung ist zusätzlich eine auf Methoden beschränkte Vermittlung mit Netztrennung oder eine entsprechende Firmware-Funktion erforderlich. Keine individuellen Leseschlüssel implementiert.
6. Im Stillstand Uhr prüfen, dann einen vollständigen echten Zyklus mit unabhängiger Zeitmessung vergleichen. Anzeige neu laden, Script neu starten und gespeicherten Lauf prüfen. Erst danach Dauerbetrieb bewerten.

**Offline-Zeit** Beim ausdrücklich gestarteten Abruf sendet das Handy Unixsekunden an `Script.SyncBurnerClock`. WLAN allein genügt nicht. Der Logger ignoriert standardmäßig auch eine numerische Gerätezeit. Er verwendet Handyzeit plus verstrichene Uptime und verändert die Systemuhr nicht. Die Handyuhr muss korrekt sein. Eine falsche Uhr kann Messungen falsch datieren.

Ohne Handy speichert der Logger zunächst die Betriebssekunden beider Flanken. Der erste Abgleich datiert abgeschlossene und gerade laufende Messungen seit dem Scriptstart rückwirkend. Spätere Korrekturen erfolgen nur im Stillstand und ändern keine datierten Läufe. Überschneidungen mit der bekannten Historie werden abgewiesen. Bei `accepted:false` nach Laufende erneut auslesen und die Handyuhr prüfen.

Nach jedem Script- oder Gerätestart beginnt ein neuer Zeitabschnitt. Ältere undatierte Läufe behalten ihre Dauer und zählen zur Schätzung. Die API liefert für sie `start:null`, `end:null` und `duration` in Sekunden. Zeitfilter lassen sie aus. Das Kompaktformat unterscheidet relative und absolute Zeiten über das höchste Bit des Startwerts. Bei unterbrochener Umrechnung bleiben noch nicht aktualisierte Blöcke undatiert. Die optionale Einstellung `useSystemClock = true` ist für separat synchronisierte Anlagen mit dem bisherigen Zeitverhalten vorgesehen.

## Beispiele


Mit Node.js ab Version 20 kannst du im Projektverzeichnis eine einzelne JavaScript-Datei auf dem virtuellen Shelly starten. Das erste Beispiel besteht aus einer Zeile: `console.log("Hallo Shelly!");`.

```sh
npm start -- test-support/examples/01_hello.js
```

Im Terminal erscheint `[SCRIPT] Hallo Shelly!`. Öffne `http://localhost:8080`, um dieselbe Ausgabe in der Script-Console zu sehen. Dort kannst du den Eingang schalten, die virtuelle Uhr vorspulen und das geladene Script neu starten. Die Ansicht zeigt die letzten 200 Console-Meldungen mit ihrer Stufe (log, warn oder error).

**Dein eigenes Script:** Erstelle `device/hello.js` in einem Texteditor. Schon eine leere Datei lässt sich starten. Füge dann `console.log("Hallo Shelly!");` ein und speichere. Beende den bisherigen Server mit Strg+C und starte `npm start -- device/hello.js`. Der Pfad hinter `--` wählt das Script. Nach Dateiänderungen den Startbefehl erneut ausführen. Der Neustart-Knopf im Browser startet die bereits geladene Version in einem frischen Script-Kontext.

| Nächster Versuch | Startbefehl | Was du beobachten kannst |
| --- | --- | --- |
| Gerätestatus lesen | `npm start -- test-support/examples/02_device_status.js` | Eingang und Systemzeit erscheinen beim Start. Schalte EIN und starte das Script im Browser neu, um den neuen Wert zu lesen. |
| Änderungen beobachten | `npm start -- test-support/examples/03_input_watch.js` | Klicke abwechselnd auf EIN und AUS. Jede Flanke erzeugt eine Ausgabe. |

Alle Scripts erhalten dieselben simulierten Globals `Shelly`, `Script`, `Timer` und `console`. Eingang und Uhr gehören zum virtuellen Gerät. Der persistente Script-Speicher gehört zur jeweiligen Scriptdatei. Eigene Scripts bekommen unter `.sim/scripts/` je Dateipfad einen eigenen Speicher.

## Anwendung: Brennerlabor

Ohne Pfadangabe lädt `npm start` wie bisher `device/burner_logger.js` und öffnet auf der Startseite das Brennerlabor. Die allgemeine Script-Console ist auch dort über den Link **Script-Console** erreichbar.


Das Brennerlabor macht aus zwei Schaltflanken einen Messwert. Auf dem späteren Gerät bedeutet `input:0.state === true`, dass das B4-Betriebssignal anliegt und der Brenner läuft. Das Gerätescript hält den Startzeitpunkt fest. Beim Ausschalten speichert es Sequenznummer, Start und Ende. Eine Handy- oder Web-App kann diese Rohdaten über HTTP abrufen und daraus ihre eigenen Verbrauchs- und Kostenrechnungen ableiten.

## Starten und einen Lauf messen

Voraussetzung ist Node.js ab Version 20 mit npm. Im Projektverzeichnis ausführen:

```sh
npm test
npm start
```

Der Server meldet `Simulator running at http://localhost:8080`. Diese Adresse im lokalen Browser öffnen. Das Projekt nutzt Node-Bordmittel und braucht weder zusätzliche npm-Pakete noch Zugangsdaten. Für eine andere Portnummer lässt sich beispielsweise unter Linux oder macOS `PORT=3000 npm start` verwenden. `HOST` steuert die Bind-Adresse (Vorgabe `127.0.0.1`), `SIM_DIR` das Datenverzeichnis (Vorgabe `.sim`). Der Server läuft ohne Authentifizierung.

1. In einer frischen Simulation **Brenner EIN** drücken. Der Lauf ist aktiv, sein Datum noch unbekannt.
2. **+10 min**, dann **Brenner AUS** drücken. Die Tabelle enthält jetzt den ersten Lauf mit 600 Sekunden Dauer. Unter **Zeit manuell einstellen** lassen sich Sekunden frei vorspulen oder Datum und Uhrzeit setzen.
3. **Shelly neu starten** drücken. Die Uptime beginnt bei null, der Lauf bleibt in der Tabelle. Dasselbe lässt sich mit einem Prozessneustart prüfen: Server mit Strg+C beenden und aus demselben Verzeichnis erneut `npm start` ausführen.
4. Vor einem Neustart in der Auswertung die Daten abrufen, um gespeicherte Läufe zu datieren. Ein Neustart mitten im Lauf markiert ihn als unvollständig, weil die Kontinuität unbekannt ist.

## Messdaten per HTTP lesen

Die Client-App braucht die Basisadresse und die Script-ID. Der Simulator verwendet Slot 1. Auf dem Gerät die IP-Adresse und die tatsächliche Slotnummer einsetzen. Direkte Methodenaufrufe geben das Ergebnis als JSON zurück.

```sh
curl -sS -X POST http://localhost:8080/rpc/Script.GetBurnerStatus \
  -H 'Content-Type: application/json' -d '{"id":1}'

curl -sS -X POST http://localhost:8080/rpc/Script.GetBurnerLog \
  -H 'Content-Type: application/json' -d '{"id":1,"cursor":0,"limit":50}'
```

Nach dem ersten zehnminütigen Beispiel ohne Handyabgleich liefert der zweite Aufruf bei frischem Speicher folgendes Ergebnis.

```json
{"runs":[{"seq":1,"start":null,"end":null,"duration":600}],"next_cursor":null}
```

`from` und `to` sind optionale UTC-Unixsekunden. Ein Lauf wird geliefert, wenn `end >= from` und `start <= to`. Die Antwort enthält das **ganze** Intervall. Beispielsweise liefert ein Fenster mitten in dem zehnminütigen Lauf trotzdem beide gemessenen Flanken. `cursor` ist die letzte bereits gelesene Sequenz, die nächste Seite beginnt danach. `limit` hat den Standardwert 50 und ein Maximum von 100. Solange `next_cursor` einen Wert enthält, diesen als neuen `cursor` mit denselben Zeitfiltern senden.

`GetBurnerStatus` meldet Eingang, Uhrensynchronisation, offenen Start sowie Umfang und Zustand der gespeicherten Historie. `oldest_seq` und `newest_seq` nennen die Grenzen der lesbaren Daten. Beim Abruf auch `history_truncated`, `storage_ok` und `recovery_warning` auswerten. Während der Abfrage kann die Blockrotation weitere alte Intervalle entfernen.

Als zweite Aufrufform versteht der Simulator einen Shelly-RPC-Frame. Die äußere `id` ordnet die Antwort ihrer Anfrage zu. Die `id` in `params` bezeichnet den Script-Slot.

```sh
curl -sS -X POST http://localhost:8080/rpc \
  -H 'Content-Type: application/json' \
  -d '{"id":7,"method":"Script.GetBurnerStatus","params":{"id":1}}'
```

## Speicher und Kapazität

`Script.storage` stellt `getItem`, `setItem`, `removeItem`, `clear`, `key(index)` und `length` bereit. Fehlende Schlüssel liefern `null`. Pro Script sind maximal **12 Schlüssel** erlaubt. Ein Schlüssel darf bis zu **16 UTF-8-Byte**, ein Stringwert bis zu **1.024 UTF-8-Byte** belegen. Ein Umlaut belegt entsprechend mehr als ein Byte. Jeder geänderte Wert wird sofort über eine temporäre Datei und atomare Umbenennung in `.sim/script-storage.json` gespeichert. Jedes Datenverzeichnis gehört genau einer laufenden Instanz. `.sim/hardware.json` merkt sich den simulierten Eingang, die virtuelle Uhr und den Synchronisationsstatus für den nächsten Prozessstart.

Zwei Schlüssel sind für die Metadaten `metaA` und `metaB` reserviert. Der Logger prüft beide und bevorzugt die gültige Kopie mit der höchsten Revision. Jedes Metadatenupdate erhöht die Revision und schreibt beide Kopien. Beim Abschluss steht der neue Datensatz vor den Metadaten auf dem Speicher. Trifft der Neustart dieses Zwischenstadium, gleicht der Logger das letzte abgeschlossene Intervall mit dem zuvor offenen Start ab. Die übrigen zehn Schlüssel `b0` bis `b9` bilden den Ringspeicher. Neue Offline-Blöcke beginnen mit @, erster Sequenz und Doppelpunkt. Jeder Lauf belegt elf ASCII-Zeichen mit sechs Bit je Zeichen, sechs für Start und Zeitart und fünf für die Dauer. Sequenzen ergeben sich aus der Position. Alte CSV-Blöcke bleiben lesbar und können die Kapazität während der Umstellung vermindern. Vor dem Inhalt steht seine dezimale Adler-32-Prüfsumme, gefolgt von `|`. Beim Start prüft der Logger die Blöcke und gleicht sie mit den Metadaten ab. Sequenzgrenzen, Intervallreihenfolge und Zeitstempel helfen, auch inhaltlich unplausible Daten zu erkennen. Über den jüngsten offenen Start geben nur die Metadaten Auskunft.

Pro Block passen 90 Läufe in das simulierte Limit. Neun Blöcke ergeben das sichtbare Fenster von 810 Läufen. Der zehnte dient als Schreibpuffer. Ab Lauf 811 fällt mit jedem neuen Lauf der älteste aus der Abfrage. Physisch wird erst ein ganzer nicht mehr benötigter Block überschrieben. Das vermeidet einen zusätzlichen Schreibvorgang pro Lauf. Der optionale Systemzeitmodus verwendet weiter die bisherige CSV-Blockrotation.

`npm run benchmark` vergleicht dieselben synthetischen Intervalle in vier Formaten, jeweils einschließlich Prüfsumme. Die Reihe beginnt mit Sequenz 42, zehnstelligen Unixsekunden und wechselnden Lauf- und Pausenzeiten.

| Format | Intervalle im ersten 1.024-Byte-Block | Belegte Byte |
| --- | ---: | ---: |
| JSON-Objekte | 21 | 999 |
| JSON-Arrays | 37 | 1.011 |
| CSV | 40 | 1.009 |
| Delta | 93 | 1.020 |

CSV hält jeden Start und jedes Ende direkt lesbar. Die Delta-Variante des Benchmarks speichert nach dem ersten Eintrag nur noch Sequenzdifferenz, Pause und Dauer. Die Anzahl pro Block hängt von den Ziffernlängen der Messwerte ab.

## Fehler und Neustarts nachstellen

Die Bedienelemente der Weboberfläche verwenden die lokalen Debug-Routen in der Tabelle. Für `POST` gilt `Content-Type: application/json`.

| Aufruf | JSON-Beispiel | Wirkung |
| --- | --- | --- |
| `GET /sim/state` | – | Eingang, Uhr, Laufzeit, Historie, Storage-Rohwerte und Benchmark lesen |
| `POST /sim/input` | `{"state":true}` | B4 anlegen. Ein wiederholter gleichbleibender Pegel löst kein Flankenereignis aus. |
| `POST /sim/advance` | `{"seconds":3720}` | Uptime und virtuelle Uhr um 62 Minuten erhöhen und fällige Timer ausführen |
| `POST /sim/time` | `{"epoch":1797008400}` | UTC-Uhr stellen, auch rückwärts zum Testen einer Zeitkorrektur |
| `POST /sim/sync` | `{"synced":false}` | `sys.unixtime` liefert `null`. Mit `true` ist die virtuelle Uhr wieder sichtbar. |
| `POST /sim/restart` | `{"input":true,"synced":false}` | VM mit vorgegebenem Pegel und Uhrstatus neu starten. `{}` übernimmt beides. |
| `POST /sim/corrupt` | `{"key":"b0"}` | Einen belegten Block oder eine Metakopie beschädigen und die Runtime sofort neu starten |
| `POST /sim/crash` | `{"after":1}` | Script nach dem nächsten erfolgreichen Storage-Schreibvorgang unterbrechen |
| `POST /sim/clear` | `{}` | Gesamten Script-Speicher löschen und den Logger neu initialisieren |

**Zeitverlust testen.** Einen Lauf ohne Handy abschließen und neu starten. Einen zweiten Lauf abschließen und in /auswertung die Daten abrufen. Nur der zweite Lauf erhält ein Datum, beide Dauern zählen.

**Rückwärtskorrektur testen.** Nach einem datierten Lauf Script.SyncBurnerClock mit einem Zeitpunkt vor dessen Ende aufrufen. Der Logger antwortet mit accepted:false.

**Unterbrochenes Schreiben testen.** Einen Lauf starten, vorspulen, einen Ausfall nach einem Schreibvorgang vormerken und den Brenner ausschalten. Beim Ausfall stoppt die Script-Laufzeit. **Shelly neu starten** initialisiert sie aus den bis dahin dauerhaft geschriebenen Werten. Danach Historie, Sequenzgrenzen und Recovery-Warnung prüfen. Das modelliert einen Ausfall zwischen einzelnen Storage-Operationen.

**Beschädigung eingrenzen.** Nach mindestens einem abgeschlossenen Lauf unter **Speicherdiagnose** einen belegten Block beschädigen. Bei erkannten Blockfehlern pausiert der Logger neue Aufzeichnungen (`recording_paused`). Die Rohwerte sind in der Diagnose sichtbar, gültige Daten bleiben per RPC abrufbar. Nach der Untersuchung lässt sich eine gesicherte Version wiederherstellen oder mit **Gesamten Storage löschen** eine neue Messreihe beginnen. Für wiederholbare Versuche den Server anhalten und das gesamte Datenverzeichnis kopieren. Ist die äußere JSON-Datei selbst unlesbar, bricht das Laden mit Angabe des Dateipfads ab. Ein gesondertes `SIM_DIR` erlaubt weitere Versuche, während das Original zur Untersuchung erhalten bleibt.

## Gerätescript und Firmware

Der Server lädt `device/burner_logger.js` als Text in einen eigenen Node-VM-Kontext. Zum Übertragen auf den i4 Gen3 den ersten Eingang als Schalter mit ablesbarem Zustand konfigurieren, im Shelly-Script-Editor einen Slot anlegen, den Inhalt dieser einen Datei einfügen, speichern, starten und den automatischen Start aktivieren. Dann die Statusmethode mit der tatsächlichen Slotnummer abrufen und einen beobachteten Schaltzyklus prüfen. Voraussetzung ist Firmware mit `Script.storage` und `Script.addRpcHandler`. Das unten verlinkte Hardwarebeispiel verwendet eigene RPC-Handler ab Firmware 2.0.0 und wurde auf einem Pro 1 getestet. Die Verifikation auf einem i4 Gen3 steht aus.

| Eigenschaft | Modell im Brennerlabor |
| --- | --- |
| Eingang | Der Logger wertet `input:0` aus. Die Komponenten `input:1` bis `input:3` sind als AUS abfragbar. Ein Zustandswechsel löst einen Statuscallback mit Komponentenschlüssel und Zustandsdelta aus. Elektrische Verzögerungen und Kontaktprellen können als Folge manueller Schaltaktionen nachgestellt werden. |
| Ressourcenlimits | Pro Script jeweils fünf Timer, fünf Statushandler und fünf eigene RPC-Handler. Beim Überschreiten liefert der Simulator einen Fehler. |
| Uhr und Timer | Die Uhr läuft nur beim Vorspulen. Zeitstempel haben Sekundenauflösung. Timer verwenden Millisekunden und monotone Uptime. Die Simulation bearbeitet gleiche Fälligkeiten in Registrierungsreihenfolge. Nach 100.000 Timeraufrufen in einem einzelnen Zeitsprung meldet sie eine Unterbrechung an der zuletzt erreichten virtuellen Zeit. |
| Neustart | Frischer Script-Kontext und neue Registrierung aller Handler und Timer. Die Uptime beginnt bei null. |
| JavaScript | Der Node-Interpreter führt das Gerätescript aus. `npm run check` sucht typische Inkompatibilitäten. Syntaxumfang, Heap, Laufzeit und Garbage Collection des echten Geräts müssen auf der Zielhardware geprüft werden. |
| RPC | Ein synchroner Callback beantwortet jede Anfrage. Der Simulator bietet einen aktiven Script-Slot. Asynchrone Antworten und gleichzeitige Script-Slots liegen außerhalb dieses Modells. |
| Hardware und Firmware | Der Umfang deckt das Schaltsignal, Script-Storage und lokales HTTP/RPC ab. Flash-Verschleiß, die elektrische Eingangsstufe, reale Netzwerk-/SNTP-Latenzen, Digest-Authentifizierung und Funkprotokolle liegen außerhalb des Modells. |

Für Status- und Timer-Signaturen dienen die Typdeklarationen aus Shellys VS-Code-Erweiterung als Referenz. Herstellerbeispiele zeigen den Zugriff auf Script-Storage. Für die neuere Custom-RPC-Schnittstelle belegt ein auf Hardware erprobtes Community-Projekt die Registrierung mit kurzem Methodennamen, den Callback mit Request und Parametern sowie `request.result(...)` und `request.error(code, message)`. Die aktuelle Herstellerseite war beim Aufbau dieser Cloud-Umgebung nicht direkt abrufbar. Die Simulatorgrenzen und die im Projekt gewählten Wiederanlaufregeln sind deshalb hier explizit beschrieben.

- [Shelly-Scripting und Sprachumfang](https://shelly-api-docs.shelly.cloud/gen2/Scripts/ShellyScriptLanguageFeatures)
- [Hersteller-Typdeklarationen für Statushandler und Timer](https://github.com/ALLTERCO/shelly-vscode-extension/blob/262e749937307f60e1f1f66f81d08ff83f711f4b/shelly-script.d.ts)
- [Script.storage in Shellys Beispielsammlung](https://github.com/ALLTERCO/shelly-script-examples/blob/49d86cfe224165e39dac6b49289f8c03d8b05441/modbus/LG/lg-kchh020ldgc-pro-rs485-vc.shelly.js)
- [Custom-RPC-Aufrufe auf Firmware 2.0.x](https://github.com/Izikd/shelly-shabbat-controller/blob/b9eb712d1ef0b052c7a69fe651d55e30a0d0ed37/src/main.js#L845)

## Weiterentwickeln

`device/` enthält den übertragbaren Logger. In `src/runtime/` liegen simulierte Komponenten und Script-Laufzeit. `src/simulator.js` verbindet sie mit persistenter Gerätezeit und Debug-Funktionen. `src/server.js` verarbeitet HTTP-Anfragen, `public/` enthält die statische Oberfläche. Die automatisierten Tests unter `test/` verwenden Nodes Testrunner und eigene temporäre Datenverzeichnisse.

```sh
npm test
npm run check
npm run benchmark
```
