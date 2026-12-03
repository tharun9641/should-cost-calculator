#!/usr/bin/env bash
# macOS / Linux / Windows (Git Bash or WSL). Plain Windows: use dev.cmd
set -e
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Node.js 18+ is required: https://nodejs.org"; exit 1; }
[ -d node_modules ] || npm install
npm run dev
