#!/bin/sh
# Linux / Steam Deck launch option (docs/tech/STEAM.md §2.1). The Steam Linux Runtime container cannot host Chromium's
# setuid sandbox, and native Wayland inside the runtime crashes Electron; gamescope and desktop sessions provide X11.
here="$(dirname "$(readlink -f "$0")")"
exec "$here/sunscar" --no-sandbox --ozone-platform=x11 "$@"
