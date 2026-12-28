#!/bin/sh
# Copy the prepared Lokarta app out of the built Docker image into browser/app.
set -eu
cd "$(dirname "$0")/.."
docker create --name lokarta-extract locahost-game >/dev/null
trap 'docker rm -f lokarta-extract >/dev/null 2>&1 || true' EXIT
rm -rf browser/app
docker cp lokarta-extract:/app browser/app
echo "browser/app refreshed from locahost-game"
