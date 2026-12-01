-- Crée le rôle applicatif « capj » et les bases capj (travail) et capj_test (tests automatisés).
-- À lancer avec le super-utilisateur postgres ; le mot de passe du rôle est passé par la variable psql :pw
--   psql -U postgres -h localhost -v pw=MOT_DE_PASSE -f db/create-db.sql
-- Le script peut être relancé sans risque : il ne recrée que ce qui manque.
\set ON_ERROR_STOP on

SELECT 'CREATE ROLE capj LOGIN'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'capj')\gexec

ALTER ROLE capj WITH LOGIN PASSWORD :'pw';

SELECT 'CREATE DATABASE capj OWNER capj ENCODING ''UTF8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'capj')\gexec

SELECT 'CREATE DATABASE capj_test OWNER capj ENCODING ''UTF8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'capj_test')\gexec

\echo 'Rôle capj et bases capj + capj_test prêts.'
