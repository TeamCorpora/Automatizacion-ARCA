' Conector ARCA launcher for Windows: starts the local server hidden and opens the app window.
Option Explicit
Dim sh, fso, dir, http, i, ok, edge, chrome, url, profile
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
url = "http://localhost:3010"
profile = dir & "\.app-profile"
sh.CurrentDirectory = dir
sh.Environment("PROCESS")("CONECTOR_ARCA_AUTOCLOSE") = "1"

If Not fso.FolderExists(dir & "\node_modules\playwright-core") Then
  sh.Run "cmd /c npm install --omit=dev --no-audit --no-fund", 0, True
End If

' Stop a previous Conector ARCA server (node.exe on port 3010) so the latest version always runs
sh.Run "powershell -NoProfile -WindowStyle Hidden -Command ""Get-NetTCPConnection -LocalPort 3010 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'node' } | Stop-Process -Force -ErrorAction SilentlyContinue }""", 0, True
WScript.Sleep 700

' Start the server hidden
sh.Run "cmd /c node server.js", 0, False

ok = False
For i = 1 To 40
  On Error Resume Next
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.Open "GET", url & "/api/ping", False
  http.Send
  If Err.Number = 0 Then
    If http.Status = 200 Then ok = True
  End If
  Err.Clear
  On Error GoTo 0
  If ok Then Exit For
  WScript.Sleep 500
Next

If Not ok Then
  MsgBox "No se pudo iniciar Conector ARCA. Verifica que Node.js este instalado (nodejs.org, version LTS) y volve a ejecutar install-windows.bat.", 16, "Conector ARCA"
  WScript.Quit 1
End If

chrome = sh.ExpandEnvironmentStrings("%ProgramFiles%") & "\Google\Chrome\Application\chrome.exe"
If Not fso.FileExists(chrome) Then chrome = sh.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\Google\Chrome\Application\chrome.exe"
If Not fso.FileExists(chrome) Then chrome = sh.ExpandEnvironmentStrings("%LocalAppData%") & "\Google\Chrome\Application\chrome.exe"
edge = sh.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\Microsoft\Edge\Application\msedge.exe"
If Not fso.FileExists(edge) Then edge = sh.ExpandEnvironmentStrings("%ProgramFiles%") & "\Microsoft\Edge\Application\msedge.exe"

If fso.FileExists(chrome) Then
  sh.Run """" & chrome & """ --app=" & url & " --window-size=1360,880 --lang=es-AR --accept-lang=es-AR --user-data-dir=""" & profile & """", 1, False
ElseIf fso.FileExists(edge) Then
  sh.Run """" & edge & """ --app=" & url & " --window-size=1360,880 --lang=es-AR --accept-lang=es-AR --user-data-dir=""" & profile & """", 1, False
Else
  sh.Run url, 1, False
End If
