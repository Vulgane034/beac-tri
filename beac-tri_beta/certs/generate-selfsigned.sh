#!/usr/bin/env bash
# Génère un certificat auto-signé pour la RECETTE uniquement (pas la production).
set -euo pipefail
cd "$(dirname "$0")"

openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
  -keyout sortex.key -out sortex.crt \
  -subj "/C=CM/ST=Centre/L=Yaounde/O=BEAC/OU=Salle de Tri/CN=sortex.local"

chmod 600 sortex.key
echo "✓ Certificat auto-signé généré : sortex.crt / sortex.key"
echo "  (Recette uniquement — utiliser le certificat officiel BEAC en production.)"
