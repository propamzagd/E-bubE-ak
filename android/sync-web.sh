#!/usr/bin/env bash
# Web oyununu derleyip Android assets klasörüne kopyalar.
set -e
cd "$(dirname "$0")/../web"
npm install
npm run build
mkdir -p ../android/app/src/main/assets
cp dist/index.html dist/game.js ../android/app/src/main/assets/
echo "Web dosyaları Android projesine kopyalandı."
