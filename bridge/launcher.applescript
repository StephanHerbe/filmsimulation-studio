-- Filmsimulation Studio: startet die Kamera-Brücke (lokaler Server) und öffnet die App in Chrome.
-- Bauen: siehe bridge/build-app.sh
-- Das Programm muss im Projektordner (neben index.html) liegen.
set appDir to do shell script "dirname " & quoted form of (POSIX path of (path to me))
if (do shell script "test -f " & quoted form of (appDir & "/index.html") & " && echo ja || echo nein") is "nein" then
	display dialog "„Filmsimulation Studio“ muss im Projektordner liegen (neben index.html). Bitte dort starten oder nur ein Dock-Symbol davon anlegen." buttons {"OK"} default button 1 with icon stop
	return
end if
set appURL to "http://localhost:8765"
set bridgeBin to appDir & "/bridge/fujibridge"

-- Alten Python-Server (frühere Version) beenden, Brücke starten falls sie nicht schon läuft
set startCmd to "P=$(lsof -nP -ti tcp:8765 -sTCP:LISTEN | head -1); " & ¬
	"if [ -n \"$P\" ] && ps -o command= -p $P | grep -q 'http.server'; then kill $P; sleep 1; fi; " & ¬
	"if ! lsof -nP -ti tcp:8765 -sTCP:LISTEN >/dev/null; then " & ¬
	"nohup " & quoted form of bridgeBin & " " & quoted form of appDir & " 8765 >> \"$HOME/Library/Logs/FujiBridge.log\" 2>&1 & fi; " & ¬
	"for i in $(seq 1 40); do curl -s -o /dev/null " & appURL & "/api/status && exit 0; sleep 0.25; done; exit 1"
try
	do shell script startCmd
on error
	display dialog "Die Kamera-Brücke konnte nicht gestartet werden. Details: ~/Library/Logs/FujiBridge.log" buttons {"OK"} default button 1 with icon stop
	return
end try

try
	do shell script "test -d '/Applications/Google Chrome.app'"
	do shell script "open -na 'Google Chrome' --args --app=" & appURL & " --window-size=1440,920"
on error
	open location appURL
end try
