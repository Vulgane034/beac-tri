# Certificats TLS — SORTEX

Nginx attend ici deux fichiers (montés en lecture seule dans le conteneur) :

- `sortex.crt` — certificat (chaîne complète)
- `sortex.key` — clé privée

> ⚠️ **La clé privée ne doit JAMAIS être versionnée** (voir `.gitignore`).

## Production (BEAC)
Placer le **certificat officiel** délivré par l'autorité de certification de la BEAC :
```
certs/sortex.crt   # certificat + chaîne intermédiaire
certs/sortex.key   # clé privée (droits 600)
```
Puis : `docker compose up -d` (Nginx sert en HTTPS, redirige 80 → 443, active HSTS).

## Test / recette (certificat auto-signé)
```bash
cd certs
bash generate-selfsigned.sh
```
Le navigateur affichera un avertissement (certificat non signé par une AC) — normal en test.
