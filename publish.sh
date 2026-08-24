#!/usr/bin/env bash
# Publish Keepsake under the keepsakecubby GitHub account (not personal git).
set -euo pipefail

REPO="keepsakecubbydownloader/keepsake-photo-downloader"
EMAIL="keepsakecubby.downloader@gmail.com"
NAME="KeepsakeCubby"

cd "$(dirname "$0")"

if ! gh auth status --hostname github.com 2>/dev/null | grep -q "Logged in"; then
  echo "Sign in to GitHub as keepsakecubby first:"
  echo "  gh auth login"
  exit 1
fi

LOGIN="$(gh api user --jq .login)"
if [ "$LOGIN" != "keepsakecubbydownloader" ]; then
  echo "GitHub CLI is logged in as '$LOGIN', not keepsakecubbydownloader."
  echo "Run: gh auth logout && gh auth login"
  echo "Then sign in with the keepsakecubby GitHub account."
  exit 1
fi

git init -b main 2>/dev/null || true
git config user.email "$EMAIL"
git config user.name "$NAME"

if ! gh repo view "$REPO" >/dev/null 2>&1; then
  gh repo create "$REPO" --public --source=. --remote=origin --description "Keepsake: Photo Downloader for Daycare Apps (Chrome extension)"
else
  git remote remove origin 2>/dev/null || true
  git remote add origin "https://github.com/${REPO}.git"
fi

git add -A
git commit -m "$(cat <<'EOF'
Initial publish: Keepsake photo downloader extension

- Lillio, Kidizz, and Bitcare support
- Limited Use privacy policy, support email, Buy Me a Coffee link
EOF
)" || echo "Nothing new to commit."

git push -u origin main

echo ""
echo "Done. Enable GitHub Pages: repo Settings → Pages → Deploy from branch main / root"
echo "Privacy policy URL: https://keepsakecubbydownloader.github.io/keepsake-photo-downloader/privacy-policy.html"
