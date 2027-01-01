#!/usr/bin/env bash
# Steam package (ST-0 minimal: the current system only, unsigned, unpacked directory under release/).
# ST-D extends it to win-unpacked + mac-universal + linux-unpacked, SDK redistributables, signing and notarization
# (docs/tech/STEAM.md §7).
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build:steam
npm run desktop:build
npx electron-builder --dir --config electron-builder.yml --publish never
