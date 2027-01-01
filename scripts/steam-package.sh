#!/usr/bin/env bash
# Steam packages (docs/tech/STEAM.md §7): unpacked directories under release/.
#
#   npm run package:steam                 # win mac linux (mac only when run on macOS)
#   npm run package:steam -- mac linux    # a subset
#
# Reads, when present: steam/sdk/redistributable_bin/{win64,osx,linux64}/ (Steamworks SDK, copied into resources/),
# steam/steam.local.json (appId → resources/steam.json).
# macOS signing: a "Developer ID Application" certificate in the keychain is used automatically; notarization also
# needs APPLE_KEYCHAIN_PROFILE=<notarytool profile>. Without a certificate the app is ad-hoc signed (local use only).
set -euo pipefail
cd "$(dirname "$0")/.."

targets=("$@")
if (( ${#targets[@]} == 0 )); then
  targets=(win linux)
  [[ "$(uname -s)" == "Darwin" ]] && targets=(mac win linux)
fi
for t in "${targets[@]}"; do
  case "$t" in
    win|linux) ;;
    mac) [[ "$(uname -s)" == "Darwin" ]] || { echo "steam-package: the macOS build must run on macOS" >&2; exit 1; } ;;
    *) echo "steam-package: unknown target '$t' (win, mac, linux)" >&2; exit 1 ;;
  esac
done

# Koffi ships one npm package per system and npm installs only this machine's. Fetch the others at the locked version,
# check them against package-lock.json, and unpack them without touching package.json or the lockfile.
need_koffi() {
  local name="@koromix/koffi-$1" dir="node_modules/@koromix/koffi-$1"
  [[ -f "$dir/package.json" ]] && return 0
  local tmp version want got file
  tmp="$(mktemp -d)"
  version="$(node -p "require('./package-lock.json').packages['node_modules/koffi'].version")"
  want="$(node -p "require('./package-lock.json').packages['$dir']?.integrity ?? ''")"
  npm pack "$name@$version" --pack-destination "$tmp" --silent >/dev/null
  file="$(ls "$tmp"/*.tgz)"
  got="sha512-$(openssl dgst -sha512 -binary "$file" | openssl base64 -A)"
  [[ -n "$want" && "$got" == "$want" ]] || { echo "steam-package: integrity mismatch for $name@$version" >&2; exit 1; }
  mkdir -p "$dir"
  tar -xzf "$file" -C "$dir" --strip-components=1
  rm -rf "$tmp"
  echo "  fetched $name@$version"
}
for t in "${targets[@]}"; do
  case "$t" in
    win) need_koffi win32-x64 ;;
    linux) need_koffi linux-x64 ;;
    mac) need_koffi darwin-arm64; need_koffi darwin-x64 ;;
  esac
done

npm run build:steam
npm run desktop:build

# generated files that ride along into resources/ (release/ is untracked)
rm -rf release/.gen
mkdir -p release/.gen
node -e '
  const fs = require("fs");
  let id;
  try { id = JSON.parse(fs.readFileSync("steam/steam.local.json", "utf8")).appId; } catch { process.exit(0); }
  if (Number.isSafeInteger(id) && id > 0) fs.writeFileSync("release/.gen/steam.json", JSON.stringify({ appId: id }));
'
[[ -f release/.gen/steam.json ]] || echo "steam-package: no steam/steam.local.json appId; the build uses the test AppID 480"
[[ -d steam/sdk/redistributable_bin ]] || echo "steam-package: no steam/sdk/redistributable_bin; the build runs without Steam"

builder=(npx electron-builder --dir --config electron-builder.yml --publish never)
for t in "${targets[@]}"; do
  rm -rf "release/$t-unpacked"
  case "$t" in
    win) "${builder[@]}" --win --x64 ;;
    linux) "${builder[@]}" --linux --x64 ;;
    mac)
      rm -rf release/mac-universal
      identity="$(security find-identity -v -p codesigning | sed -n 's/.*"Developer ID Application: \(.*\)"$/\1/p' | head -n 1)"
      if [[ -n "$identity" && -n "${APPLE_KEYCHAIN_PROFILE:-}" ]]; then
        "${builder[@]}" --mac --universal "-c.mac.identity=$identity" -c.mac.notarize=true
      elif [[ -n "$identity" ]]; then
        echo "steam-package: APPLE_KEYCHAIN_PROFILE not set; signing without notarization"
        "${builder[@]}" --mac --universal "-c.mac.identity=$identity"
      else
        echo "steam-package: no Developer ID certificate; ad-hoc signature (not for release)"
        CSC_IDENTITY_AUTO_DISCOVERY=false "${builder[@]}" --mac --universal -c.mac.identity=-
      fi
      ;;
  esac
done

node scripts/steam-checklist.mjs "${targets[@]}"
