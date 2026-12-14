#!/bin/sh
# One-time setup from source on Linux, x64 or arm64 (a Raspberry Pi 5 included).
# See docs/RASPBERRY-PI.md. Run it from a terminal: ./setup-linux.sh
cd "$(dirname -- "$0")" || exit 1
if ! command -v npm >/dev/null 2>&1; then
  echo "Install Node.js 24 first, then run this again. See docs/RASPBERRY-PI.md." >&2
  exit 1
fi
major=$(node -p 'process.versions.node.split(".")[0]')
if [ "$major" -lt 24 ]; then
  echo "Node.js $major is installed; the tests need Node.js 24 or newer. See docs/RASPBERRY-PI.md." >&2
  exit 1
fi
command -v git >/dev/null 2>&1 || echo "WARN git is not installed. The tests and the Outbox check need it: sudo apt install git" >&2
npm ci || { echo "Setup failed. Check your internet connection and see docs/RASPBERRY-PI.md." >&2; exit 1; }
node node_modules/electron/install.js || { echo "The pinned Electron runtime could not be downloaded or verified." >&2; exit 1; }
npm test || { echo "Tests failed. See the messages above." >&2; exit 1; }
echo "Setup complete. Start the app with ./start-liminal.sh"
