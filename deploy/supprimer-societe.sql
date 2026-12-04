-- =============================================================================
-- CapJ – Suppression définitive de toutes les données d'une société, à partir de l'e-mail d'un de ses admins.
--
-- Supprime : la ou les organisations dont cette personne est admin, avec leurs projets, caps, tickets,
-- commentaires, pièces jointes, historiques, décisions, filtres, invitations, factures et retours ;
-- puis les comptes des personnes qui n'appartiennent à aucune autre organisation (sessions, jetons,
-- tentatives de connexion et journal des e-mails envoyés compris).
-- Ne touche pas : les autres organisations, ni les comptes des membres qui y appartiennent aussi
-- (ils perdent seulement leur accès à la société supprimée).
--
-- AVANT : si la société a un abonnement Stripe en cours, le résilier dans Stripe (l'aperçu affiche son
-- identifiant) ; sinon Stripe continuera de prélever.
--
-- Sur le VPS, en deux temps :
--   PG=$(grep ^PG_CONTAINER= ~/capj/.env | cut -d= -f2)
--   1) Aperçu seulement (rien n'est supprimé) :
--      docker exec -i "$PG" psql -U postgres -d capj -v email='client@exemple.fr' < ~/capj/deploy/supprimer-societe.sql
--   2) Suppression, après avoir vérifié l'aperçu :
--      docker exec -i "$PG" psql -U postgres -d capj -v email='client@exemple.fr' -v confirmer=oui < ~/capj/deploy/supprimer-societe.sql
-- Tout se passe dans une transaction : en cas d'erreur, rien n'est supprimé.
-- =============================================================================
\set ON_ERROR_STOP on
\if :{?email}
\else
  \echo 'Indiquez l''e-mail : psql … -v email=''client@exemple.fr'''
  \quit
\endif

BEGIN;

-- Sociétés visées : celles dont la personne est admin.
CREATE TEMP TABLE cible_orgs ON COMMIT DROP AS
  SELECT DISTINCT o.id FROM orgs o
  JOIN members m ON m.org_id = o.id AND m.role = 'admin'
  JOIN users u ON u.id = m.user_id
  WHERE lower(u.email) = lower(:'email');

-- Comptes à supprimer : les membres de ces sociétés qui n'appartiennent à aucune autre organisation.
CREATE TEMP TABLE cible_users ON COMMIT DROP AS
  SELECT DISTINCT m.user_id AS id FROM members m
  WHERE m.org_id IN (SELECT id FROM cible_orgs)
    AND NOT EXISTS (SELECT 1 FROM members m2 WHERE m2.user_id = m.user_id AND m2.org_id NOT IN (SELECT id FROM cible_orgs));

-- Adresses concernées (comptes supprimés et invitations en attente) : pour le journal des e-mails.
CREATE TEMP TABLE cible_emails ON COMMIT DROP AS
  SELECT lower(email) AS email FROM users WHERE id IN (SELECT id FROM cible_users)
  UNION SELECT lower(email) FROM invitations WHERE org_id IN (SELECT id FROM cible_orgs);

-- ---------- Aperçu ----------
\echo ''
\echo '=== Sociétés qui vont être supprimées ==='
SELECT o.id, o.name AS societe, o.plan, o.sub_status AS statut, o.stripe_subscription_id AS abonnement_stripe,
  (SELECT count(*) FROM members m WHERE m.org_id = o.id) AS membres,
  (SELECT count(*) FROM projects p WHERE p.org_id = o.id) AS projets,
  (SELECT count(*) FROM tickets t WHERE t.org_id = o.id) AS tickets,
  (SELECT count(*) FROM attachments a WHERE a.org_id = o.id) AS pieces_jointes
FROM orgs o WHERE o.id IN (SELECT id FROM cible_orgs);
\echo '=== Comptes qui vont être supprimés (membres d''aucune autre organisation) ==='
SELECT id, name AS nom, email FROM users WHERE id IN (SELECT id FROM cible_users) ORDER BY email;

-- Aucune société trouvée : on s'arrête.
SELECT (count(*) = 0) AS rien_a_supprimer FROM cible_orgs \gset
\if :rien_a_supprimer
  \echo 'Aucune société dont cette adresse est admin. Rien n''a été supprimé.'
  ROLLBACK;
  \quit
\endif

-- ---------- Suppression (même ordre que l'application) ----------
DELETE FROM attachment_data WHERE attachment_id IN (SELECT id FROM attachments WHERE org_id IN (SELECT id FROM cible_orgs));
DELETE FROM attachments  WHERE org_id IN (SELECT id FROM cible_orgs);
DELETE FROM comments     WHERE org_id IN (SELECT id FROM cible_orgs);
DELETE FROM tickets      WHERE org_id IN (SELECT id FROM cible_orgs);
DELETE FROM history      WHERE org_id IN (SELECT id FROM cible_orgs);
DELETE FROM decisions    WHERE org_id IN (SELECT id FROM cible_orgs);
DELETE FROM domains      WHERE org_id IN (SELECT id FROM cible_orgs);
DELETE FROM ticket_types WHERE org_id IN (SELECT id FROM cible_orgs);
DELETE FROM columns      WHERE org_id IN (SELECT id FROM cible_orgs);
DELETE FROM caps         WHERE org_id IN (SELECT id FROM cible_orgs);
DELETE FROM invoices     WHERE org_id IN (SELECT id FROM cible_orgs);
DELETE FROM user_filters WHERE project_id IN (SELECT id FROM projects WHERE org_id IN (SELECT id FROM cible_orgs));
DELETE FROM projects     WHERE org_id IN (SELECT id FROM cible_orgs);
DELETE FROM invitations  WHERE org_id IN (SELECT id FROM cible_orgs);
DELETE FROM feedback     WHERE org_id IN (SELECT id FROM cible_orgs) OR user_id IN (SELECT id FROM cible_users);
UPDATE users SET current_org_id = NULL WHERE current_org_id IN (SELECT id FROM cible_orgs);
DELETE FROM members      WHERE org_id IN (SELECT id FROM cible_orgs);
DELETE FROM orgs         WHERE id IN (SELECT id FROM cible_orgs);
-- Comptes : les sessions, jetons de réinitialisation et filtres partent en cascade avec l'utilisateur.
DELETE FROM mails          WHERE lower(to_email) IN (SELECT email FROM cible_emails);
DELETE FROM login_attempts WHERE lower(email) IN (SELECT email FROM cible_emails);
DELETE FROM users          WHERE id IN (SELECT id FROM cible_users);

\if :{?confirmer}
  COMMIT;
  \echo ''
  \echo 'Suppression effectuée.'
\else
  ROLLBACK;
  \echo ''
  \echo 'APERÇU SEULEMENT : rien n''a été supprimé. Pour supprimer, relancez avec -v confirmer=oui'
\endif
