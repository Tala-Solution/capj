-- CapJ – schéma PostgreSQL.
-- Chaque table métier porte org_id : toutes les requêtes filtrent dessus (isolation des clients).
-- Horodatages « techniques » (expirations, corbeille) en millisecondes (BIGINT) ; dates métier en DATE / TIMESTAMPTZ.

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 0,
  verify_token TEXT,
  theme TEXT NOT NULL DEFAULT 'clair',         -- clair / sombre / auto (clair par défaut)
  notif_assign INTEGER NOT NULL DEFAULT 1,
  notif_daily INTEGER NOT NULL DEFAULT 0,
  current_org_id INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_seen BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS login_attempts (
  email TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  locked_until BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS reset_tokens (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orgs (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  logo TEXT,
  plan TEXT NOT NULL DEFAULT 'demarrage',           -- demarrage | equipe | illimite (anciennes : essai, structure)
  billing_cycle TEXT NOT NULL DEFAULT 'mensuel',
  sub_status TEXT NOT NULL DEFAULT 'free',      -- free (offre Gratuit) | active ; trial et ended : anciens statuts
  trial_ends_at BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS members (
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin','collaborateur')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_access TIMESTAMPTZ,
  PRIMARY KEY (org_id, user_id)
);

CREATE TABLE IF NOT EXISTS invitations (
  id SERIAL PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  expires_at BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',       -- pending | accepted | cancelled
  created_by INTEGER
);

CREATE TABLE IF NOT EXISTS projects (
  id SERIAL PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  start_date DATE NOT NULL,
  target_date DATE NOT NULL,
  workdays TEXT NOT NULL DEFAULT '1,2,3,4,5',   -- 1 = lundi … 7 = dimanche
  exclude_holidays INTEGER NOT NULL DEFAULT 1,
  wip_per_person INTEGER NOT NULL DEFAULT 2,
  rules TEXT NOT NULL DEFAULT '',
  archived INTEGER NOT NULL DEFAULT 0,
  deleted_at BIGINT,                            -- corbeille 30 jours
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS columns (
  id SERIAL PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL,
  wip_limit INTEGER,
  in_scope INTEGER NOT NULL DEFAULT 1,
  is_done INTEGER NOT NULL DEFAULT 0,
  is_wip INTEGER NOT NULL DEFAULT 0,
  folded INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS domains (
  id SERIAL PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  decider_id INTEGER
);

CREATE TABLE IF NOT EXISTS ticket_types (
  id SERIAL PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tickets (
  id SERIAL PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  column_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  domain_id INTEGER,
  type_id INTEGER,
  size TEXT CHECK (size IN ('S','M','L')),
  assignee_id INTEGER,
  author_id INTEGER NOT NULL,                   -- ne change jamais
  description TEXT NOT NULL DEFAULT '',          -- HTML (éditeur riche), nettoyé à l'affichage
  position DOUBLE PRECISION NOT NULL,
  done_at TIMESTAMPTZ,
  deleted_at BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS history (
  id SERIAL PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  ticket_id INTEGER NOT NULL,
  user_id INTEGER,
  field TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS decisions (
  id SERIAL PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  decider_id INTEGER,
  author_id INTEGER NOT NULL,
  decided_at DATE NOT NULL,
  deleted_at BIGINT
);

CREATE TABLE IF NOT EXISTS user_filters (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  PRIMARY KEY (user_id, project_id)
);

CREATE TABLE IF NOT EXISTS invoices (
  id SERIAL PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  number TEXT NOT NULL,
  plan TEXT NOT NULL,
  cycle TEXT NOT NULL,
  amount_ht NUMERIC(10,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mails (
  id SERIAL PRIMARY KEY,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tickets_project ON tickets(project_id, org_id);
CREATE INDEX IF NOT EXISTS idx_tickets_column ON tickets(column_id);
CREATE INDEX IF NOT EXISTS idx_history_ticket ON history(ticket_id, org_id);
CREATE INDEX IF NOT EXISTS idx_projects_org ON projects(org_id);
CREATE INDEX IF NOT EXISTS idx_members_user ON members(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- Retours des utilisateurs sur l'application (bugs, suggestions, questions).
CREATE TABLE IF NOT EXISTS feedback (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  org_id INTEGER REFERENCES orgs(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('suggestion','bug','question','autre')),
  rating INTEGER CHECK (rating BETWEEN 1 AND 5),           -- note de satisfaction facultative
  message TEXT NOT NULL,
  page TEXT NOT NULL DEFAULT '',                            -- écran concerné
  contact_ok INTEGER NOT NULL DEFAULT 1,                    -- accepte d'être recontacté
  status TEXT NOT NULL DEFAULT 'nouveau' CHECK (status IN ('nouveau','en_cours','traite')),
  internal_note TEXT NOT NULL DEFAULT '',                   -- visible seulement par l'équipe produit
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_feedback_user ON feedback(user_id);

-- Pièces jointes d'un ticket (fichiers joints et images collées dans la description).
-- Le contenu est à part (attachment_data) pour que les listes ne chargent jamais les fichiers ;
-- il passe par server/storage.ts, qu'on pourra brancher plus tard sur un bucket S3.
CREATE TABLE IF NOT EXISTS attachments (
  id SERIAL PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL,
  ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  is_image INTEGER NOT NULL DEFAULT 0,          -- image vérifiée (PNG, JPEG, GIF, WebP) : affichable dans la page
  inline INTEGER NOT NULL DEFAULT 0,            -- 1 = image collée dans la description (pas dans la liste des pièces jointes)
  author_id INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS attachments_ticket ON attachments (ticket_id);

CREATE TABLE IF NOT EXISTS attachment_data (
  attachment_id INTEGER PRIMARY KEY REFERENCES attachments(id) ON DELETE CASCADE,
  data BYTEA NOT NULL
);

-- Caps : les étapes datées d'un projet. Le cap « en cours » est le premier non clôturé (ordre des dates).
-- Un ticket sans cap (cap_id NULL) est dans le backlog : il n'a pas de date.
CREATE TABLE IF NOT EXISTS caps (
  id SERIAL PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  target_date DATE NOT NULL,
  closed_at TIMESTAMPTZ,                         -- date de clôture ; NULL = en cours ou à venir
  left_count INTEGER,                            -- bilan : tickets non faits au moment de la clôture
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_caps_project ON caps(project_id, org_id);
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS cap_id INTEGER;   -- NULL = backlog
-- Suivi de l'envoi réel de chaque e-mail (développement) : simulé, en cours, envoyé ou échec, avec la raison.
ALTER TABLE mails ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'simulé';
ALTER TABLE mails ADD COLUMN IF NOT EXISTS error TEXT;
ALTER TABLE caps ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';  -- ce que le cap doit livrer (facultatif)

-- Tâches planifiées déjà faites (une ligne par tâche et par jour) : le résumé quotidien ne part qu'une fois.
CREATE TABLE IF NOT EXISTS job_runs (
  name TEXT NOT NULL,
  day DATE NOT NULL,
  ran_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (name, day)
);

-- Commentaires sur un ticket : texte simple, auteur, date. L'auteur modifie les siens ; l'auteur ou un admin les supprime.
CREATE TABLE IF NOT EXISTS comments (
  id SERIAL PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL,
  ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  author_id INTEGER,                             -- vide si l'auteur a quitté l'organisation et a été supprimé
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_comments_ticket ON comments(ticket_id, org_id);

-- Abonnement (règles du 3 décembre 2026) : mensuel sans engagement, annuel payé d'avance.
-- period_end : fin de la période payée (ms). cancel_at_period_end : résiliation demandée, effective à l'échéance.
-- renewal_notice_for : échéance pour laquelle le rappel avant renouvellement annuel a été envoyé.
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS period_end BIGINT;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS cancel_at_period_end INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS renewal_notice_for BIGINT;

-- Paiement en ligne par Stripe (PAIEMENT=stripe) : client, abonnement et état tels que Stripe les connaît.
-- stripe_status : active | trialing | past_due | unpaid | canceled… (affiche un avertissement en cas d'échec de paiement).
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT;
ALTER TABLE orgs ADD COLUMN IF NOT EXISTS stripe_status TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_orgs_stripe_customer ON orgs(stripe_customer_id);
-- Factures émises par Stripe : numéro et PDF officiels de Stripe.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS stripe_invoice_id TEXT;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS pdf_url TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_stripe ON invoices(stripe_invoice_id);
-- Événements Stripe déjà traités (Stripe peut renvoyer le même webhook plusieurs fois).
CREATE TABLE IF NOT EXISTS stripe_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Clôture d'un cap : ce qu'il faut défaire si un admin le rouvre (tickets reportés, date du cap suivant avancée).
ALTER TABLE caps ADD COLUMN IF NOT EXISTS carried_ticket_ids TEXT;      -- JSON : tickets non faits déplacés à la clôture
ALTER TABLE caps ADD COLUMN IF NOT EXISTS carried_to_cap_id INTEGER;    -- où ils sont allés (NULL = réserve)
ALTER TABLE caps ADD COLUMN IF NOT EXISTS next_shift_days INTEGER;      -- jours d'avance donnés au cap suivant
ALTER TABLE caps ADD COLUMN IF NOT EXISTS next_shift_cap_id INTEGER;
-- Clôture anticipée : la date du cap devient le jour de clôture ; la date cible prévue est gardée pour le bilan.
ALTER TABLE caps ADD COLUMN IF NOT EXISTS planned_target_date DATE;

-- Connecteur MCP (voir server/oauth.ts) : autorisations données par un utilisateur à Claude ou à ChatGPT.
-- Codes et jetons ne sont gardés que sous forme d'empreinte SHA-256. Horodatages en millisecondes.
CREATE TABLE IF NOT EXISTS oauth_codes (
  code_hash TEXT PRIMARY KEY,                    -- code à usage unique, échangé contre des jetons
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  code_challenge TEXT NOT NULL,
  expires_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS oauth_grants (
  id SERIAL PRIMARY KEY,                         -- une ligne par connexion ; la supprimer coupe l'accès
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL,
  client_name TEXT NOT NULL,
  access_hash TEXT NOT NULL UNIQUE,
  access_expires_at BIGINT NOT NULL,
  refresh_hash TEXT NOT NULL UNIQUE,
  refresh_expires_at BIGINT NOT NULL,
  previous_refresh_hash TEXT,                    -- jeton remplacé : s'il resservait, la connexion serait coupée
  created_at BIGINT NOT NULL,
  last_used_at BIGINT
);
CREATE INDEX IF NOT EXISTS idx_oauth_grants_user ON oauth_grants(user_id);
CREATE INDEX IF NOT EXISTS idx_oauth_grants_previous ON oauth_grants(previous_refresh_hash);

-- Supervision interne (server/supervision.ts). Totaux par jour, sans lien avec un compte ni un visiteur.
ALTER TABLE users ADD COLUMN IF NOT EXISTS derniere_activite BIGINT;    -- seule donnée d'activité par compte
CREATE TABLE IF NOT EXISTS usage_ecrans (
  jour DATE NOT NULL,
  ecran TEXT NOT NULL,                           -- adresse généralisée : /projets/:id/pilotage
  connecte INTEGER NOT NULL,
  appareil TEXT NOT NULL,                        -- ordinateur | mobile | tablette
  vues INTEGER NOT NULL DEFAULT 0,
  secondes BIGINT NOT NULL DEFAULT 0,            -- temps passé, estimé
  PRIMARY KEY (jour, ecran, connecte, appareil)
);
CREATE TABLE IF NOT EXISTS usage_visites (
  jour DATE NOT NULL,
  source TEXT NOT NULL,                          -- site d'où vient le visiteur, campagne (utm_source) ou « direct »
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (jour, source)
);
-- Parcours : passages d'un écran au suivant, par rang dans la visite. Des paires isolées : une visite n'est jamais reliée.
CREATE TABLE IF NOT EXISTS usage_passages (
  jour DATE NOT NULL,
  etape INTEGER NOT NULL,                        -- rang de l'écran « vers » : 1 = arrivée ; 0 = rang inconnu (page rechargée)
  de TEXT NOT NULL,                              -- '' à l'arrivée ; 'autre' : adresse inconnue
  vers TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (jour, etape, de, vers)
);
CREATE TABLE IF NOT EXISTS usage_actions (
  jour DATE NOT NULL,
  action TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (jour, action)
);
-- Comptes revenus, par semaine d'inscription (lundis).
CREATE TABLE IF NOT EXISTS usage_retour (
  cohorte DATE NOT NULL,
  semaine DATE NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (cohorte, semaine)
);
-- Erreurs regroupées : une ligne par erreur différente. Horodatages en millisecondes.
CREATE TABLE IF NOT EXISTS erreurs (
  id SERIAL PRIMARY KEY,
  empreinte TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL CHECK (source IN ('serveur','navigateur')),
  type TEXT NOT NULL,
  message TEXT NOT NULL,                         -- valeurs saisies et adresses masquées
  pile TEXT NOT NULL DEFAULT '',
  origine TEXT NOT NULL,                         -- route, tâche ou écran
  n INTEGER NOT NULL DEFAULT 1,
  premiere BIGINT NOT NULL,
  derniere BIGINT NOT NULL,
  alerte_le BIGINT,
  resolue_le BIGINT                              -- réglée ; remise à NULL si elle revient
);

-- Réglages modifiés depuis la console propriétaire (server/console.ts). Absent : valeur par défaut.
CREATE TABLE IF NOT EXISTS reglages_console (
  cle TEXT PRIMARY KEY,
  valeur TEXT NOT NULL,                          -- JSON
  modifie_le BIGINT NOT NULL,
  modifie_par INTEGER REFERENCES users(id) ON DELETE SET NULL
);
