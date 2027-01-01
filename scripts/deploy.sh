#!/usr/bin/env bash
# Build and publish dist/ to the gh-pages branch (GitHub Pages serves it).
set -euo pipefail
cd "$(dirname "$0")/.."
REMOTE_URL="$(git remote get-url origin)"
SHA="$(git rev-parse --short HEAD)"
npm run build
touch dist/.nojekyll
TMP="$(mktemp -d)"
cp -R dist/. "$TMP/"
cd "$TMP"
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C "$OLDPWD" config user.name)" -c user.email="$(git -C "$OLDPWD" config user.email)" \
  commit -qm "Deploy $SHA"
git push -qf "$REMOTE_URL" gh-pages
cd - >/dev/null
rm -rf "$TMP"
echo "Deployed $SHA to gh-pages"
