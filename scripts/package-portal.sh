#!/usr/bin/env bash
# Build, zip and check the portal uploads: package-portal.sh [crazygames] [poki] (default: both).
# Output: dist-<portal>/ and dist-<portal>.zip with index.html at the zip root.
set -euo pipefail
cd "$(dirname "$0")/.."

portals=("$@")
[ ${#portals[@]} -gt 0 ] || portals=(crazygames poki)

for p in "${portals[@]}"; do
  npm run "build:$p"
  # portals host the files themselves: no service worker (Vite copies all of public/)
  rm -f "dist-$p/sw.js" "dist-$p/sw-kill.json" "dist-$p.zip"
  (cd "dist-$p" && zip -qr -X "../dist-$p.zip" .)
  node scripts/portal-checklist.mjs "$p" "dist-$p" "dist-$p.zip"
done
