#!/usr/bin/env bash
# =============================================================================
# Crée le rôle « capj » et la base « capj » dans le conteneur PostgreSQL du VPS (une seule fois).
# Usage :  ./deploy/init-db.sh NOM_DU_CONTENEUR_POSTGRES
# Affiche la ligne DATABASE_URL à copier dans ~/capj/.env.
# Attention : relancer le script change le mot de passe de « capj » (il faut alors mettre à jour .env).
# =============================================================================
set -euo pipefail
PG_CONTAINER="${1:?Usage : ./deploy/init-db.sh NOM_DU_CONTENEUR_POSTGRES (liste : docker ps --format '{{.Names}}')}"
PG_SUPERUSER="${PG_SUPERUSER:-postgres}"
# Mot de passe en hexadécimal : aucun caractère à échapper dans l'adresse de connexion.
PASS="$(openssl rand -hex 24)"

docker exec -i "$PG_CONTAINER" psql -v ON_ERROR_STOP=1 -U "$PG_SUPERUSER" -v pw="$PASS" <<'SQL'
SELECT 'CREATE ROLE capj LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'capj')\gexec
ALTER ROLE capj WITH LOGIN PASSWORD :'pw';
SELECT 'CREATE DATABASE capj OWNER capj ENCODING ''UTF8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'capj')\gexec
SQL

echo
echo "✅ Rôle et base « capj » prêts. Lignes à mettre dans ~/capj/.env :"
echo "DATABASE_URL=postgres://capj:${PASS}@${PG_CONTAINER}:5432/capj"
echo "PG_CONTAINER=${PG_CONTAINER}"
