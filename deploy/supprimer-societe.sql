-- =============================================================================
-- CapJ – Suppression définitive de toutes les données d'une société, à partir de l'e-mail d'un de ses admins.
-- À exécuter dans pgAdmin (outil de requête, base « capj »), en SQL pur : aucune commande psql.
--
-- Supprime : la ou les organisations dont cette personne est admin, avec leurs projets, caps, tickets,
-- commentaires, pièces jointes, historiques, décisions, filtres, invitations, factures et retours ;
-- puis les comptes des membres qui n'appartiennent à aucune autre organisation (sessions, jetons,
-- tentatives de connexion et journal des e-mails envoyés compris).
-- Ne touche pas : les autres organisations, ni les comptes des membres qui y appartiennent aussi.
--
-- MODE D'EMPLOI
--   1. Remplacez l'adresse sur la ligne « v_email » ci-dessous.
--   2. Exécutez (F5) avec v_confirmer := false : APERÇU. L'onglet « Messages » liste les sociétés, les comptes
--      et le nombre de lignes concernées, puis affiche « APERÇU SEULEMENT » : tout a été annulé.
--   3. Si l'aperçu est correct, passez v_confirmer à true et exécutez de nouveau : suppression définitive.
-- Le bloc est une seule transaction : en cas d'erreur, rien n'est supprimé.
--
-- AVANT : si la société a un abonnement Stripe en cours, le résilier dans Stripe (l'aperçu l'indique) ;
-- sinon Stripe continuera de prélever.
-- =============================================================================
DO $$
DECLARE
  v_email     text    := 'client@exemple.fr';  -- ← adresse e-mail d'un admin de la société
  v_confirmer boolean := false;                -- ← false : aperçu seulement ; true : suppression définitive

  v_orgs   int[];
  v_users  int[];
  v_emails text[];
  r        record;
  n        int;
BEGIN
  -- Sociétés visées : celles dont la personne est admin.
  SELECT array_agg(DISTINCT o.id) INTO v_orgs
    FROM orgs o
    JOIN members m ON m.org_id = o.id AND m.role = 'admin'
    JOIN users u ON u.id = m.user_id
   WHERE lower(u.email) = lower(trim(v_email));
  IF v_orgs IS NULL THEN
    RAISE EXCEPTION 'Aucune société dont % est admin. Rien n''a été supprimé.', v_email;
  END IF;

  -- Comptes à supprimer : membres de ces sociétés qui n'appartiennent à aucune autre organisation.
  SELECT coalesce(array_agg(DISTINCT m.user_id), '{}') INTO v_users
    FROM members m
   WHERE m.org_id = ANY (v_orgs)
     AND NOT EXISTS (SELECT 1 FROM members m2 WHERE m2.user_id = m.user_id AND NOT (m2.org_id = ANY (v_orgs)));

  -- Adresses concernées (comptes supprimés et invitations en attente) : pour le journal des e-mails.
  SELECT coalesce(array_agg(DISTINCT e), '{}') INTO v_emails FROM (
    SELECT lower(email) AS e FROM users WHERE id = ANY (v_users)
    UNION SELECT lower(email) FROM invitations WHERE org_id = ANY (v_orgs)
  ) x;

  -- ---------- Aperçu ----------
  FOR r IN
    SELECT o.id, o.name, o.plan, o.sub_status, o.stripe_subscription_id,
      (SELECT count(*) FROM members m WHERE m.org_id = o.id) AS membres,
      (SELECT count(*) FROM projects p WHERE p.org_id = o.id) AS projets,
      (SELECT count(*) FROM tickets t WHERE t.org_id = o.id) AS tickets,
      (SELECT count(*) FROM attachments a WHERE a.org_id = o.id) AS pj
    FROM orgs o WHERE o.id = ANY (v_orgs) ORDER BY o.id
  LOOP
    RAISE NOTICE 'Société n° % « % » : offre %, statut %, % membres, % projets, % tickets, % pièces jointes',
      r.id, r.name, r.plan, r.sub_status, r.membres, r.projets, r.tickets, r.pj;
    IF r.stripe_subscription_id IS NOT NULL AND r.sub_status = 'active' THEN
      RAISE WARNING 'Abonnement Stripe en cours (%) : résiliez-le dans Stripe avant de supprimer.', r.stripe_subscription_id;
    END IF;
  END LOOP;
  FOR r IN SELECT name, email FROM users WHERE id = ANY (v_users) ORDER BY email LOOP
    RAISE NOTICE 'Compte supprimé : % <%>', r.name, r.email;
  END LOOP;
  FOR r IN SELECT u.name, u.email FROM users u JOIN members m ON m.user_id = u.id
            WHERE m.org_id = ANY (v_orgs) AND NOT (u.id = ANY (v_users)) ORDER BY u.email LOOP
    RAISE NOTICE 'Compte conservé (membre d''une autre organisation) : % <%>', r.name, r.email;
  END LOOP;

  -- ---------- Suppression (même ordre que l'application) ----------
  DELETE FROM attachment_data WHERE attachment_id IN (SELECT id FROM attachments WHERE org_id = ANY (v_orgs));
  DELETE FROM attachments  WHERE org_id = ANY (v_orgs); GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'Pièces jointes : %', n;
  DELETE FROM comments     WHERE org_id = ANY (v_orgs); GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'Commentaires : %', n;
  DELETE FROM tickets      WHERE org_id = ANY (v_orgs); GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'Tickets : %', n;
  DELETE FROM history      WHERE org_id = ANY (v_orgs); GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'Lignes d''historique : %', n;
  DELETE FROM decisions    WHERE org_id = ANY (v_orgs); GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'Décisions : %', n;
  DELETE FROM domains      WHERE org_id = ANY (v_orgs);
  DELETE FROM ticket_types WHERE org_id = ANY (v_orgs);
  DELETE FROM columns      WHERE org_id = ANY (v_orgs);
  DELETE FROM caps         WHERE org_id = ANY (v_orgs);
  DELETE FROM invoices     WHERE org_id = ANY (v_orgs); GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'Factures : %', n;
  DELETE FROM user_filters WHERE project_id IN (SELECT id FROM projects WHERE org_id = ANY (v_orgs));
  DELETE FROM projects     WHERE org_id = ANY (v_orgs); GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'Projets : %', n;
  DELETE FROM invitations  WHERE org_id = ANY (v_orgs);
  DELETE FROM feedback     WHERE org_id = ANY (v_orgs) OR user_id = ANY (v_users);
  UPDATE users SET current_org_id = NULL WHERE current_org_id = ANY (v_orgs);
  DELETE FROM members      WHERE org_id = ANY (v_orgs);
  DELETE FROM orgs         WHERE id = ANY (v_orgs);       GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'Sociétés : %', n;
  -- Comptes : les sessions, jetons de réinitialisation et filtres partent en cascade avec l'utilisateur.
  DELETE FROM mails          WHERE lower(to_email) = ANY (v_emails);
  DELETE FROM login_attempts WHERE lower(email) = ANY (v_emails);
  DELETE FROM users          WHERE id = ANY (v_users);   GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'Comptes : %', n;

  IF NOT v_confirmer THEN
    -- L'erreur volontaire annule tout ce qui précède.
    RAISE EXCEPTION 'APERÇU SEULEMENT : rien n''a été supprimé. Pour supprimer, passez v_confirmer à true et exécutez de nouveau.';
  END IF;
  RAISE NOTICE 'Suppression effectuée.';
END $$;
