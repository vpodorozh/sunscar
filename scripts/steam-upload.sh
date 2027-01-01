#!/usr/bin/env bash
# SteamPipe upload (docs/tech/STEAM.md §7, docs/STEAM_RELEASE.md). Run on macOS or Linux only: uploading from Windows
# would lose the executable bits and the symlinks inside SUNSCAR.app.
#
#   STEAM_BUILDER=<builder account> npm run steam:upload -- [--desc "text"] [--setlive beta] [--dry-run]
#
# The password is never passed here: log in once by hand (`steamcmd +login <account>`) so the Steam Guard token is
# cached. STEAMCMD overrides the steamcmd path.
set -euo pipefail
cd "$(dirname "$0")/.."

dry=0
vdf_args=()
for a in "$@"; do
  if [[ "$a" == "--dry-run" ]]; then dry=1; else vdf_args+=("$a"); fi
done

: "${STEAM_BUILDER:?set STEAM_BUILDER to the builder account name}"
steamcmd="${STEAMCMD:-steamcmd}"

node scripts/steam-checklist.mjs --release win mac linux
app_vdf="$(node scripts/steam-vdf.mjs ${vdf_args[@]+"${vdf_args[@]}"} | tail -n 1)"

if (( dry )); then
  echo "dry run: $steamcmd +login $STEAM_BUILDER +run_app_build $app_vdf +quit"
  exit 0
fi
command -v "$steamcmd" >/dev/null || { echo "steam-upload: steamcmd not found (set STEAMCMD)" >&2; exit 1; }
"$steamcmd" +login "$STEAM_BUILDER" +run_app_build "$app_vdf" +quit
