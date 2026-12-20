# Leistungsgruppe Strafrecht

Eine React-Lernapp für öffentlich per Link freigegebene Google-Tabellen. Die erste Zeile des gewählten Tabellenblatts muss die Spalten **Frage** und **Antwort** enthalten; **Kapitel** und **Anmerkung** sind optional. Die Reihenfolge und Groß- und Kleinschreibung der Spaltennamen spielen keine Rolle. Leere Kapitelwerte werden als **Sonstiges** gruppiert. Jede verwendete Zeile benötigt eine Frage und eine Antwort. Öffne das gewünschte Tabellenblatt in Google Sheets und kopiere dessen URL einschließlich `gid`.

## Start

Voraussetzung: Node.js und npm. Installiere die Abhängigkeiten mit `npm install` und starte den Entwicklungsserver mit `npm run dev`. Die im Terminal angezeigte Adresse im Browser öffnen. Mit `npm run build` wird der Produktionsbuild erstellt.

## GitHub Pages

Das Repository `huda0816/lgstraf` wird als Projektseite unter `https://huda0816.github.io/lgstraf/` veröffentlicht. In den Repository-Einstellungen unter **Settings → Pages → Build and deployment → Source** die Option **GitHub Actions** wählen. Änderungen auf dem Branch `main` werden anschließend automatisch gebaut und veröffentlicht; der Workflow lässt sich auch im Tab **Actions** manuell starten. Der Basispfad wird beim Deployment automatisch anhand der GitHub-Pages-Konfiguration gesetzt. Falls der Hauptbranch anders heißt, muss der Branch im Workflow entsprechend angepasst werden.

Mehrere Google-Sheets können mit jeweils eigenem Label hinterlegt werden. Beim nächsten Öffnen wird ein gespeichertes Sheet ausgewählt; über „Neues Sheet“ kann ein weiteres hinzugefügt werden. Sheet-Liste und Fragensets samt SHA-256-Inhaltshash werden lokal im Browser gespeichert. Die Markierungen gemerkter Fragen werden anhand von Tabellen-ID und `gid` getrennt pro Sheet gespeichert.

Fragen eines Sheets werden ebenfalls lokal zwischengespeichert und beim Auswählen sofort angezeigt. Beim Öffnen der Übersicht und beim Wechsel des Sheets wird es im Hintergrund erneut geladen und der Inhalt mit einem SHA-256-Hash verglichen. Bei Änderungen kannst du die lokale Kopie aktualisieren oder später entscheiden; bis dahin bleibt der bisherige Stand ausgewählt. Nicht mehr zuordenbare Markierungen werden beim Aktualisieren entfernt. Eine vorhandene gespeicherte Lernsitzung wird zuerst zur Fortsetzen-Auswahl angeboten; bis zu dieser Entscheidung erfolgt kein Sync. Ohne Netzwerkverbindung kann mit vorhandenem Cache weitergelernt werden.

Die Daten im Local Storage von `localhost` werden nicht auf die GitHub-Pages-Adresse übertragen. Google-Sheets-Zugriff und Gemini-AI-Feedback nach der Veröffentlichung mit einer freigegebenen Tabelle und einem eigenen API-Key prüfen.

Die Tabelle muss unter „Allgemeiner Zugriff“ für alle mit dem Link lesbar sein. Es findet keine Anmeldung statt. Google erhält beim Laden eine Anfrage des Browsers. Einstellungen, Fragen und Lernfortschritt werden im Local Storage des Browsers gespeichert; sie sind nicht geräteübergreifend und können beim Löschen der Browserdaten verloren gehen. Die App speichert keine Antworten in Google Sheets.

## Markierte Fragen

Während einer Lerneinheit lassen sich Fragen mit „Markieren“ markieren und wieder entmarkieren. Unter „Markierte Fragen“ kann anschließend ein Lernset aus allen aktuell markierten Fragen des Tabellenblatts gestartet werden. Die Markierungen werden unabhängig vom Sitzungsfortschritt pro Tabellenblatt im Local Storage gespeichert. Zum Erstellen des Sets muss das Tabellenblatt erneut geladen werden. Die Zuordnung erfolgt anhand von Fragetext und Kapitel; werden diese in der Tabelle geändert, muss die Frage erneut markiert werden. Gleiche Fragetexte im selben Kapitel teilen sich eine Markierung.

## Optionales Gemini-AI-Feedback

Gemini-AI-Feedback kann in den Einstellungen aktiviert werden. Ein eigener Gemini-API-Key wird benötigt; er wird unverschlüsselt im Local Storage dieses Browsers gespeichert und kann in den Gemini-Einstellungen gelöscht werden. Nach einem Neuladen muss das Feedback erneut aktiviert werden. Beim Aufdecken einer nicht leeren schriftlichen Antwort werden die eigene Antwort, die Musterantwort und die Anmerkung direkt an Googles Gemini API gesendet. Je nach Google-Tarif können Kosten entstehen. Feedback wird zusammen mit dem Lernfortschritt lokal gespeichert und bei Änderungen der Antwort entfernt. KI-Feedback kann Fehler enthalten und sollte besonders bei rechtlichen Aussagen überprüft werden.

Da die App ohne eigenen Server arbeitet, wird der Key im Browser verwendet und kann dort von Seitenskripten oder Browser-Erweiterungen ausgelesen werden. Verwende nur einen entsprechend eingeschränkten Key und keine vertraulichen Inhalte; Google empfiehlt für den produktiven Einsatz einen abgesicherten Backend-Proxy.