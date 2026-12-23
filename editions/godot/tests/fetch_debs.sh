#!/usr/bin/env bash
# Download Ubuntu packages and unpack them into FOLDER/root, without installing anything.
# A download that stalls is stopped after a minute and started again from nothing, three times at most.
# Usage: fetch_debs.sh FOLDER PACKAGE...
set -euo pipefail
into="$1"
shift
for try in 1 2 3; do
  rm -rf -- "$into/debs"
  mkdir -p -- "$into/debs"
  if (cd "$into/debs" && timeout "${FETCH_SECONDS:-60}" apt-get download "$@"); then
    for package in "$into"/debs/*.deb; do dpkg-deb -x "$package" "$into/root"; done
    rm -rf -- "$into/debs"
    exit 0
  fi
  echo "Attempt $try of 3 did not finish downloading: $*" >&2
done
exit 1
