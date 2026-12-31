# Shelly i4 Gen3 · Webversion für 200 Brennerläufe

Für den ersten Test ist ein frisch eingerichteter Shelly mit freien Script-IDs 1 und 2 vorgesehen. Die Installation benötigt kein Internet und keine Handy-App. Die Firmware muss Script.storage, Script.addRpcHandler und HTTPServer.registerEndpoint unterstützen. Am echten i4 Gen3 noch nicht bestätigt.

1. Versorgung und Brennersignal von einer Elektrofachkraft prüfen und anschließen lassen. Modell und Firmwareversion notieren. Geschütztes Geräte-WLAN und Geräteanmeldung aktivieren. Den ersten Eingang als Schalter mit lesbarem Zustand konfigurieren.
2. In der Shelly-Verwaltung unter Scripts ein Script mit ID **1** erstellen. Den vollständigen Text aus `burner_logger.js` einfügen, speichern und starten. In der Konsole auf Fehlermeldungen prüfen. Keine bestehenden Scripte überschreiben. Bei inkompatiblen alten Messblöcken pausiert der Logger. Alte Daten vorher erhalten und für den Test einen leeren Speicher verwenden.
3. Ein zweites Script mit ID **2** anlegen. Den Text aus `anzeige.js` einfügen, speichern und starten. Beide Scripte auf automatischen Start stellen. Die Programme sind absichtlich kompakt geschrieben. Die Anzeige liest ausschließlich Logger 1. Bei anderer Anzeige-ID die 2 im Link anpassen.
4. Handy mit dem Geräte-WLAN verbinden. Auch ohne Internet verbunden bleiben. Den QR-Code `heizung-qr.png` scannen oder http://192.168.33.1/script/2/heizung öffnen. Bei anderer IP diese im Link ersetzen. Der QR-Code enthält nur die Standardadresse.
5. **Vom Shelly abrufen** antippen und die Geräteanmeldung im Browser bestätigen. Prüfen, ob die Anzeige „Handyzeit übernommen“ meldet. Bei Anmeldeproblemen zuerst im selben Browser an der Geräteverwaltung anmelden. Geräteschutz aktiviert lassen. Eine WLAN-Verbindung allein überträgt keine Zeit.
6. Durchsatz und Ölpreis eintragen und **Rechenwerte speichern** wählen. Nur diese beiden Werte speichert die Anwendung im jeweiligen Browser unter der Geräteadresse. Ein anderes Handy oder eine andere IP hat eigene Einstellungen. **Zusammenfassung als PDF** öffnet den Druckdialog. Ohne Messwerte kann unter **Test ohne Gerät** ein deutlich gekennzeichnetes Beispiel geladen werden.
7. Einen echten Lauf mit der Stoppuhr vergleichen. Danach erneut abrufen, die Scripte im Stillstand neu starten und das Ergebnis prüfen. Kontrollieren, dass die Aufzeichnung auch ohne geöffneten Browser weiterläuft. Freies RAM und Scriptfehler bei wiederholten Abrufen mit vollem Speicher prüfen.

## Grenzen

Die Auswertung umfasst die jüngsten 200 abgeschlossenen Läufe. Ab dem 201. Lauf entfällt der jeweils älteste. Bei 24 Starts pro Tag sind das etwa 8 Tage und 8 Stunden. Ältere undatierte Läufe behalten nach Neustart nur ihre Dauer. Die Handyzeit muss korrekt sein.

HTTP ist unverschlüsselt. Nur im geschützten lokalen Netz betreiben. Keine Portfreigaben. Der QR-Code ist kein Zugangsschlüssel. Die Firmware-Anmeldung gewährt Administratorrechte. Vor Nutzung mit weiteren Personen prüfen, dass unangemeldete Clients weder Messdaten abrufen noch die Zeit setzen können. Keine persönlichen Leseschlüssel oder Sperren für andere Firmware-Endpunkte.
