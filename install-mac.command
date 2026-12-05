#!/bin/bash
# Conector ARCA installer for macOS: installs dependencies and creates "Conector ARCA.app" in ~/Applications.
set -e
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$APP_DIR"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

echo ""
echo " Conector ARCA - Instalacion para Mac"
echo " ====================================="
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo " No se encontro Node.js. Se abre la pagina de descarga: instala la version LTS y volve a ejecutar este archivo."
  open "https://nodejs.org"
  exit 1
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo " Tu version de Node.js es muy vieja. Instala la version LTS desde https://nodejs.org"
  exit 1
fi

echo " Instalando componentes..."
npm install --omit=dev --no-audit --no-fund

NODE_BIN="$(command -v node)"
BUNDLE="$HOME/Applications/Conector ARCA.app"
mkdir -p "$BUNDLE/Contents/MacOS" "$BUNDLE/Contents/Resources"
cp "$APP_DIR/assets/conector-arca.icns" "$BUNDLE/Contents/Resources/conector-arca.icns"

cat > "$BUNDLE/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Conector ARCA</string>
  <key>CFBundleDisplayName</key><string>Conector ARCA</string>
  <key>CFBundleIdentifier</key><string>local.conector-arca</string>
  <key>CFBundleVersion</key><string>2.1.0</string>
  <key>CFBundleExecutable</key><string>conector-arca</string>
  <key>CFBundleIconFile</key><string>conector-arca</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
</dict></plist>
PLIST

cat > "$BUNDLE/Contents/MacOS/conector-arca" <<LAUNCH
#!/bin/bash
# Starts the Conector ARCA server and opens it in an app window.
APP_DIR="$APP_DIR"
NODE_BIN="$NODE_BIN"
URL="http://localhost:3010"
cd "\$APP_DIR" || exit 1
# Stop a previous Conector ARCA server so the latest version always runs
for pid in \$(lsof -ti tcp:3010 -sTCP:LISTEN 2>/dev/null); do
  if ps -p "\$pid" -o comm= | grep -q node; then kill "\$pid" 2>/dev/null; fi
done
sleep 0.5
if [ ! -d "\$APP_DIR/node_modules/playwright-core" ]; then PATH="\$(dirname "\$NODE_BIN"):\$PATH" npm install --omit=dev --no-audit --no-fund >> "\$APP_DIR/data-server.log" 2>&1; fi
CONECTOR_ARCA_AUTOCLOSE=1 nohup "\$NODE_BIN" server.js >> "\$APP_DIR/data-server.log" 2>&1 &
for i in \$(seq 1 40); do
  curl -s -o /dev/null "\$URL/api/ping" && break
  sleep 0.5
done
if [ -d "/Applications/Google Chrome.app" ]; then
  open -na "Google Chrome" --args --app="\$URL" --window-size=1360,880 --lang=es-AR --accept-lang=es-AR --user-data-dir="\$APP_DIR/.app-profile"
elif [ -d "/Applications/Microsoft Edge.app" ]; then
  open -na "Microsoft Edge" --args --app="\$URL" --window-size=1360,880 --lang=es-AR --accept-lang=es-AR --user-data-dir="\$APP_DIR/.app-profile"
else
  open "\$URL"
fi
LAUNCH
chmod +x "$BUNDLE/Contents/MacOS/conector-arca"
touch "$BUNDLE"

echo ""
echo " Listo. La app \"Conector ARCA\" quedo en tu carpeta Aplicaciones personal ($HOME/Applications)."
echo " Abriendola..."
open "$BUNDLE"
