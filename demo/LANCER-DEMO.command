#!/bin/sh
# Démonstration locale du moteur EFX 0.2.0-fidele — DONNÉES SYNTHÉTIQUES.
# 1) reconstruit le bundle navigateur ; 2) rejoue la démonstration automatisée
# déterministe et affiche son empreinte ; 3) ouvre l'hôte demo/hote-borne.html
# dans le navigateur par défaut (fichier local, aucune ressource réseau).
# Variable EFX_SANS_NAVIGATEUR=1 : ne pas ouvrir le navigateur.
set -eu
cd "$(dirname "$0")/.."
echo "== EFX 0.2.0-fidele — démonstration (données SYNTHÉTIQUES, paramètres NON RATIFIÉS) =="
sh demo/hote/construire-bundle.sh
./node_modules/.bin/vitest run demo
echo
cat demo/sorties/EMPREINTE.txt
if [ "${EFX_SANS_NAVIGATEUR:-0}" != "1" ]; then
  open demo/hote-borne.html
fi
