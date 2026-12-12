#!/bin/bash
set -e
cd "$(dirname "$0")"

PROJECT_ID="restau-coffees-shop-tld"
APP_URL="https://restau-coffees-shop-tld.firebaseapp.com"

echo "============================================================"
echo "  Restaurant and SD Coffee TLD - Auto Firebase Hosting & Desktop Icon"
echo "  Project       : $PROJECT_ID"
echo "  Permanent URL : $APP_URL"
echo "============================================================"
echo

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "[ERROR] Node.js / npm is not installed. Install Node.js 22 LTS from https://nodejs.org"
  exit 1
fi

if ! node -e "const p=process.versions.node.split('.').map(Number); if(p[0]<20 || (p[0]===20 && p[1]<19) || p[0]===21 || (p[0]===22 && p[1]<12)) process.exit(1);" >/dev/null 2>&1; then
  echo "[ERROR] Node.js $(node -v) is too old. Please install Node.js 20.19+ or 22 LTS from https://nodejs.org"
  exit 1
fi

echo "[1/5] Running npm install..."
npm install --legacy-peer-deps --no-audit --no-fund

echo "[2/5] Running npm run build..."
npm run build

echo "[3/5] Preparing Firebase CLI & signing in..."
if command -v firebase >/dev/null 2>&1; then
  FB_CMD="firebase"
else
  npm install -g firebase-tools --no-audit --no-fund --loglevel=error || true
  if command -v firebase >/dev/null 2>&1; then
    FB_CMD="firebase"
  else
    FB_CMD="npx --yes firebase-tools"
  fi
fi

if ! $FB_CMD projects:list 2>/dev/null | grep -q "$PROJECT_ID"; then
  echo "[INFO] Signing in with the Google account that owns $PROJECT_ID (msstoulidarestaucoffeeshop@gmail.com)..."
  $FB_CMD logout >/dev/null 2>&1 || true
  $FB_CMD login
fi

echo "[4/5] Deploying to Firebase Hosting ($PROJECT_ID)..."
$FB_CMD use "$PROJECT_ID" >/dev/null 2>&1 || true
$FB_CMD deploy --only hosting --project "$PROJECT_ID"

echo "[5/5] Creating Desktop Shortcut (Restaurant and SD Coffee TLD.webloc)..."
cat > "$HOME/Desktop/Restaurant and SD Coffee TLD.webloc" << 'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>URL</key>
  <string>https://restau-coffees-shop-tld.firebaseapp.com</string>
</dict>
</plist>
EOF

echo
echo "COMPLETE! Permanent URL: $APP_URL"
open "$APP_URL"
