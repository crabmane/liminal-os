#!/bin/sh
# Start LIMINAL OS from this checkout on Linux. Arguments are passed to Electron.
# LIMINAL_GPU=off ./start-liminal.sh draws without the graphics card. See docs/RASPBERRY-PI.md.
# Follow a symlink to this script, so the checkout is found and not the link's folder.
self=$(readlink -f "$0" 2>/dev/null) || self=$0
cd "$(dirname -- "${self:-$0}")" || exit 1
if [ ! -x node_modules/electron/dist/electron ]; then
  echo "Run ./setup-linux.sh first." >&2
  exit 1
fi
page=$(getconf PAGESIZE 2>/dev/null)
if [ -n "$page" ] && [ "$page" != 4096 ]; then
  echo "INFO this kernel uses $((page / 1024)) KB memory pages. If the window stays blank or the app closes by itself, see Troubleshooting in docs/RASPBERRY-PI.md." >&2
fi
exec node_modules/electron/dist/electron . "$@"
