#!/usr/bin/env bash
# Fetch the named Ubuntu packages into a new folder and unpack them under its root/. Nothing is installed.
# Usage: fetch_packages.sh <folder> <package>...
#
# A package mirror sometimes stops answering partway and apt-get then waits for good. Each try has a
# minute, and a stalled one is started again from nothing, twice at most. apt checks every package's hash.
set -euo pipefail
[[ $# -ge 2 && -d "$1" ]] || { echo "Usage: fetch_packages.sh <folder> <package>..." >&2; exit 2; }
cd -- "$1"
shift
for left in 2 1 0; do
  rm -f -- ./*.deb
  if timeout "${LIMINAL_FETCH_SECONDS:-60}" apt-get download "$@"; then break; fi
  if [[ "$left" -eq 0 ]]; then echo "The packages could not be fetched in three tries." >&2; exit 1; fi
  echo "The packages were not fetched in time. Trying again." >&2
done
for package in ./*.deb; do dpkg-deb -x "$package" root; done
