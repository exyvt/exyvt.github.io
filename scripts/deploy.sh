#!/usr/bin/env bash
# Publish site changes to every place at once:
#   1. commit and push this repo (exyvt/site on GitHub)
#   2. copy public/ to exyvt/exyvt.github.io and push (GitHub Pages: exyvt.hu.eu.org)
# After this script, deploy the Freebuff preview site (see AGENTS.md).
set -euo pipefail
cd "$(dirname "$0")/.."

MSG="${1:-Update site}"

# Repo files only. Keep local notes and the fallback zip out of commits.
git add -A -- public src scripts README.md AGENTS.md freebuff-site.json SITE_ID.txt
if git diff --cached --quiet; then
  echo "no changes to commit"
else
  git commit -m "$MSG"
fi
git push origin main

# GitHub Pages site. Custom domain exyvt.hu.eu.org is off until eu.org approves it.
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
git clone -q --depth 1 https://github.com/exyvt/exyvt.github.io.git "$TMP/pages"
cp -R public/. "$TMP/pages/"
mkdir -p "$TMP/pages/.well-known"
cp src/discord-well-known.txt "$TMP/pages/.well-known/discord"
# Keep dot files (.well-known) from being dropped by the Pages build.
touch "$TMP/pages/.nojekyll"
git -C "$TMP/pages" add -A
if git -C "$TMP/pages" diff --cached --quiet; then
  echo "pages: no changes"
else
  git -C "$TMP/pages" commit -q -m "$MSG"
  git -C "$TMP/pages" push -q origin main
  echo "pages: pushed"
fi
