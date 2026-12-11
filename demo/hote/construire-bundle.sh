#!/bin/sh
# Construit le bundle navigateur (IIFE) du moteur EFX 0.2.0-fidele pour demo/hote-borne.html.
# Aucun accès réseau : esbuild local (node_modules).
set -eu
cd "$(dirname "$0")/../.."
./node_modules/.bin/esbuild demo/hote/entree-navigateur.ts --bundle --format=iife --global-name=EfxFidele \
  --target=es2019 --platform=browser --legal-comments=inline --outfile=demo/hote/efx-fidele.iife.js
shasum -a 256 demo/hote/efx-fidele.iife.js | tee demo/hote/efx-fidele.iife.js.sha256
