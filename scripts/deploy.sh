#!/usr/bin/env bash
# Publish site changes to every place at once:
#   1. rebuild the single-document bundle
#   2. commit and push this repo (exyvt/site on GitHub)
#   3. copy public/ to exyvt/exyvt.github.io and push (GitHub Pages: exyvt.hu.eu.org)
# After this script, deploy the Freebuff preview site (see AGENTS.md).
set -euo pipefail
cd "$(dirname "$0")/.."

MSG="${1:-Update site}"

"$FREEBUFF_BUN" scripts/build-single.js

# Repo files only. Keep local notes and the fallback zip out of commits.
git add -A -- public src scripts README.md AGENTS.md freebuff-site.json SITE_ID.txt
if git diff --cached --quiet; then
  echo "no changes to commit"
else
  git commit -m "$MSG"
fi
git push origin main

# GitHub Pages site (exyvt.hu.eu.org). Keep CNAME.
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
git clone -q --depth 1 https://github.com/exyvt/exyvt.github.io.git "$TMP/pages"
cp -R public/. "$TMP/pages/"
git -C "$TMP/pages" add -A
if git -C "$TMP/pages" diff --cached --quiet; then
  echo "pages: no changes"
else
  git -C "$TMP/pages" commit -q -m "$MSG"
  git -C "$TMP/pages" push -q origin main
  echo "pages: pushed"
fi
