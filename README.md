# CapJ – MVP

SaaS de gestion de projet agile qui met la date de livraison au premier plan : **« Une date, un tableau, des décisions notées. »**
Implémentation du « Cahier des charges – SaaS de gestion de projet agile » (1er décembre 2026).

## Démarrer (Windows, PostgreSQL local)

Prérequis : Node.js 22.18 ou plus récent (Node exécute directement le TypeScript du serveur), PostgreSQL (16 ou 17) installé.

```powershell
npm install              # dépendances : React, Vite, TypeScript, pilote PostgreSQL, envoi d'e-mails
npm run db:setup         # crée le rôle capj, les bases capj et capj_test, et le fichier .env
                         # (psql demande le mot de passe du super-utilisateur postgres)
npm run db:migrate       # crée les tables
npm test                 # tests d'acceptation de l'API, sur la base capj_test (vidée à chaque lancement)
npm run dev              # développement : http://localhost:3000 (interface recompilée à chaque modification)
```

| Commande | Rôle |
|---|---|
| `npm run dev` | Recompile l'interface à chaque modification et relance le serveur si son code change |
| `npm run dev:web` | Facultatif : serveur Vite sur http://localhost:5173 avec rechargement instantané (garder `npm start` lancé à côté) |
| `npm run build` | Compile l'interface React dans `dist/` et prépare les pages publiques en HTML (à faire avant `npm start` en production) |
| `npm start` | Lance le serveur seul (sert `dist/` et l'API) |
| `npm run typecheck` | Vérifie les types TypeScript de l'interface puis du serveur, des scripts et des tests |

Le fichier `.env` contient le mot de passe de la base : il reste sur votre PC et n'est jamais envoyé sur GitHub (`.gitignore`).
Sur un autre système, copiez `.env.example` en `.env` et lancez `db/create-db.sql` avec `psql -U postgres -v pw=... -f db/create-db.sql`.

**E-mails** : pour les envoyer réellement, renseignez dans `.env` les lignes `SMTP_*` (voir `.env.example`, configuré pour Hostinger : `smtp.hostinger.com`, port 465). Au démarrage, `npm start` affiche « Envoi d'e-mails actif » si la connexion SMTP fonctionne.
Sans configuration SMTP, les e-mails ne partent pas :
ils s'affichent dans la console et dans le menu **E-mails (dév.)**. C'est là que vous trouverez le lien de confirmation de l'adresse et les invitations.
Cette page permet aussi de simuler la fin de l'essai et d'envoyer le résumé quotidien.

**Retours utilisateurs** : la page « Donner mon avis » (`/retours`) permet à chaque utilisateur d'envoyer une suggestion, un bug ou une question, avec une note de 1 à 5, et de suivre le statut de ses retours. Les adresses de `ADMIN_PRODUIT_EMAILS` voient tous les retours (filtres, statut, note interne) ; `RETOURS_EMAIL` reçoit un e-mail à chaque nouveau retour.

Paiement de démonstration : carte `4242 4242 4242 4242` (acceptée), `4000 0000 0000 0002` (refusée).

## Ce qui est couvert (périmètre MVP, section 3)

| Fonction | État |
|---|---|
| Inscription, connexion, mot de passe oublié (lien 1 h, usage unique), vérification de l'e-mail | ✅ |
| Organisations, plusieurs projets, changement d'organisation | ✅ |
| Rôles admin / collaborateur, invitations par e-mail (7 jours, renvoi, annulation) | ✅ |
| Kanban : glisser-déposer, bouton « étape suivante », clavier, défilement par colonne (plus de colonnes Plus tard ni Parking : backlog) | ✅ |
| Caps (étapes datées), backlog sans date, clôture et bilan de cap, alerte si un cap dépasse la date cible | ✅ |
| Limite « en cours » par personne et par colonne : alerte, jamais de blocage | ✅ |
| Tickets : titre (160 car.), domaine, type, taille, responsable, description riche ; création au bas des colonnes ou par « + Nouveau ticket » (touche N) | ✅ |
| Date « Fait » automatique (effacée si retour arrière), historique complet du ticket | ✅ |
| Compte à rebours, jours ouvrés (jours fériés français exclus), courbe d'avancement + bandeau d'alerte | ✅ |
| Journal des décisions (recherche), règles du jeu modifiables, décideur par domaine | ✅ |
| Modèles (Vierge, Logiciel, Lancement, Événement, Marketing), duplication de structure, archivage | ✅ |
| Temps réel (< 2 s) et indicateur de présence | ✅ (SSE) |
| E-mails : invitation, ticket assigné, résumé quotidien, préférences par utilisateur | ✅ (SMTP Hostinger, sinon simulés) |
| Abonnement : Gratuit, Équipe 29 €, Illimité 79 € ; annuel = 2 mois offerts, factures | ✅ (paiement simulé ou Stripe) |
| Connecteur MCP : gérer les tickets depuis Claude ou ChatGPT, connexion et révocation par utilisateur | ✅ |
| Filtres mémorisés, annulation 5 s (déplacement, suppression), thèmes clair (par défaut) / sombre / auto | ✅ |
| Retours utilisateurs (« Donner mon avis ») avec vue équipe produit | ✅ |
| RGPD : export JSON de l'organisation, suppression définitive, corbeille projets 30 jours | ✅ |

Les règles RG-01 à RG-07 sont appliquées **côté serveur** et couvertes par les tests (`test/api.test.js`).
L'abonnement et la facturation sont réservés aux admins, consultation comprise (validé le 1er décembre 2026).

## Production

Déploiement sur le VPS Hostinger (Docker, Traefik, PostgreSQL du VPS, GitHub Actions) : **[doc/DEPLOIEMENT.md](doc/DEPLOIEMENT.md)**.
Mise en ligne : automatique à chaque `git push` sur `main` (si les tests passent). Réglages de production : modèle `.env.production.example`.

Pendant la bêta, `PAIEMENT=beta` : pas de paiement (ni simulé) ; l'offre gratuite profite des limites de l'offre Équipe.

Reste à faire avant la vente : paiement Stripe (Checkout, webhooks, TVA, factures), connexion Google (reportée), pages légales relues par un juriste, SPF/DKIM/DMARC pour les e-mails, isolation au niveau de la base (row-level security).

## Choix faits sur les questions ouvertes (section 12)

- Un utilisateur **peut appartenir à plusieurs organisations** (sélecteur dans la barre du haut).
- **Pas de rôle « lecteur »** au MVP.
- Le **collaborateur peut créer des projets**, conformément au tableau des droits.
- Mots de passe hachés en **scrypt** (intégré à Node, équivalent à bcrypt/Argon2) : pas de dépendance supplémentaire.

## Connecteur MCP (Claude, ChatGPT)

CapJ expose un serveur MCP sur `APP_URL/mcp` (en production : `https://capj.fr/mcp`). Dans Claude : **Paramètres › Connecteurs › Ajouter un connecteur personnalisé**, coller cette adresse, puis se connecter avec son compte CapJ et autoriser l'accès.
Avec Claude Code : `claude mcp add --transport http capj https://capj.fr/mcp`.
Dans ChatGPT (sur le web) : **Plugins › + › Add custom MCP server**, coller la même adresse, choisir OAuth, créer puis installer le plugin. OpenAI réserve les outils d'écriture aux offres Business, Enterprise et Edu ; Pro est limité à la lecture ([aide OpenAI](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)).

| Outil | Rôle |
|---|---|
| `lister_projets`, `consulter_projet` | Projets, colonnes, caps, membres, types, domaines, avancement |
| `chercher_tickets`, `lire_ticket` | Recherche filtrée ; détail, commentaires, historique |
| `creer_tickets`, `modifier_ticket` | Création (jusqu'à 50) ; modification, déplacement, assignation |
| `commenter_ticket`, `supprimer_ticket` | Commentaire ; suppression |

- L'assistant agit au nom de l'utilisateur : les outils passent par les routes de l'API, donc mêmes droits, historique, e-mails et temps réel.
- Chaque utilisateur voit et coupe ses connexions dans **Mon profil**. Jeton d'accès : 1 heure ; renouvellement : 60 jours sans utilisation. Réinitialiser son mot de passe coupe toutes les connexions.
- Seuls Claude (claude.ai et Claude Code) et ChatGPT (chatgpt.com) peuvent se connecter : voir `HOSTED_CALLBACKS` et `CHATGPT_CALLBACK` dans `server/oauth.ts`.
- `APP_URL` doit être l'adresse publique exacte : elle sert à la découverte OAuth. claude.ai et ChatGPT exigent une adresse HTTPS publique ; en local, tester avec Claude Code.

## Référencement

Les pages publiques (accueil, produit, tarifs, guides et outils gratuits, pages légales) sont écrites en HTML complet à la compilation, pour être lues sans JavaScript. Le reste de l'application est marqué `noindex`, et une adresse inconnue renvoie un statut 404.

- **Liste des pages, titres, descriptions, dates** : `web/src/seo.ts`. C'est la source du plan du site (`/sitemap.xml`), de `/llms.txt`, des données structurées et du pied de page.
- **Ajouter une page** : écrire son composant dans `web/src/pages/contenu/`, l'ajouter à `CONTENU` dans `web/src/App.tsx` et à `PAGES` dans `seo.ts`. Pour qu'elle figure dans la barre de menus, l'ajouter aussi à `MENUS` dans `web/src/pages/Menu.tsx`.
- **Modifier un texte** : changer aussi la date `maj` de la page dans `seo.ts`.
- **Nouvel écran de l'application** : l'ajouter à `ECRANS` dans `server/http.ts`, sinon son adresse répond 404.
- **Modèles Excel** (`web/public/modeles`) : générés par `scripts/modeles-excel.py`.
- `npm run dev` ne prépare pas ces pages : le navigateur les affiche quand même. Pour voir le HTML servi, lancer `npm run build` puis `npm start`.

## Console propriétaire

Espace **Console** (`/console`), réservé aux comptes propriétaires de CapJ (`SUPERVISION_EMAILS`, adresse confirmée), à ne pas confondre avec les admins des organisations clientes. Un compte propriétaire n'ouvre que la console et son profil : ni projets, ni menus de l'application cliente. S'il est membre d'une organisation, rien n'est supprimé, un bandeau le signale. Pour utiliser CapJ, prendre un autre compte.

- **Onglets** : Vue d'ensemble (accueil, `server/vue.ts` : croissance, activité, revenu, points à suivre), Organisations (offre, membres, volumes), Comptes, Supervision, Réglages. Les noms et contenus des projets n'y figurent pas.

- **Modifiables dans la console**, appliqués tout de suite (table `reglages_console`, `server/console.ts`) : destinataires des alertes, taille maximale des pièces jointes (`MAX_UPLOAD_MB` donne la valeur par défaut), mesure des écrans.
- **En lecture seule** : accès à la console, mode de paiement, clés, e-mails et offres. Ils se changent dans l'environnement GitHub `prod` ou dans le code. Les clés et mots de passe ne sont jamais renvoyés, seulement leur présence.

## Supervision

Onglet **Supervision** de la console (`/console/supervision`), développé dans CapJ, sans service externe : usage, entonnoir de l'inscription à l'offre payante, retour des utilisateurs, erreurs regroupées et alertes par e-mail.

- **Accès et alertes** : comptes CapJ listés dans `SUPERVISION_EMAILS` (séparés par des virgules), avec une adresse confirmée. En production, c'est une variable de l'environnement GitHub `prod`. Vide : personne ne voit la console et aucune alerte ne part. Les destinataires des alertes se changent dans la console.
- **Écrans consultés** : `web/src/mesure.ts` envoie un signal à chaque écran ouvert et `server/supervision.ts` incrémente un total du jour, sans cookie, identifiant ni adresse IP. Le parcours (`usage_passages`) compte des paires « écran précédent → écran » par rang dans la visite ; les arrêts s'en déduisent (entrées moins suites), sans jamais relier une visite de bout en bout. Activée ; se coupe depuis la console, ou avec `MESURE_ECRANS` dans `server/reglages.ts`, que les pages légales suivent.
- **Actions clés** : comptées par le serveur (liste `ACTIONS`), y compris depuis Claude et ChatGPT.
- **Erreurs** : erreurs 500, tâches planifiées, connecteur, arrêts imprévus et erreurs du navigateur, sans lien avec un compte. Conservées 90 jours ; statistiques : 25 mois.
- **Limite** : si le serveur est arrêté, aucune alerte ne part. Un contrôle externe de `/api/health` reste nécessaire.
- **Nouvelle donnée mesurée** : vérifier que la page Confidentialité (`Legal.tsx`) la décrit.

## Structure

Tout le projet est en **TypeScript**. Le serveur n'a pas d'étape de compilation : Node exécute les fichiers `.ts` directement ; `npm run typecheck` vérifie les types.

```
server/app.ts      API REST, droits, temps réel (SSE) ; sert l'interface compilée
server/db.ts       accès PostgreSQL (requêtes, transactions, migrations)
server/domain.ts   offres, modèles, jours ouvrés et fériés, courbe d'avancement
server/mcp.ts      connecteur MCP (Claude, ChatGPT) : outils de gestion des tickets, sur /mcp
server/oauth.ts    autorisation OAuth du connecteur (jetons, connexions)
server/supervision.ts  usage, activité, erreurs et alertes ; reglages.ts : réglages partagés avec l'interface
server/console.ts  réglages de la console propriétaire et état de la configuration
server/vue.ts      vue d'ensemble de la console propriétaire
server/http.ts     routeur, cookies, en-têtes de sécurité, fichiers statiques
server/mailer.ts   envoi des e-mails (SMTP)
server/types.ts    types des tables et du contexte d'une requête
db/schema.sql      schéma des tables ; db/create-db.sql : rôle et bases
scripts/           dev.ts (npm run dev), migrate.ts, setup-db.ps1 (Windows)
web/               interface React + TypeScript (Vite)
  src/main.tsx     point d'entrée ; App.tsx : session et pages
  src/pages/       écrans (projets, tableau, équipe, abonnement, retours…)
  src/ui.tsx       composants communs (boutons, formulaires, fenêtres, notifications)
  public/          logo et police Plus Jakarta Sans
test/api.test.ts   tests d'acceptation de l'API
test/e2e-ui.cjs    parcours navigateur (Playwright, facultatif)
tsconfig.json      types de l'interface ; tsconfig.server.json : serveur, scripts et tests
dist/              interface compilée (générée, non versionnée)
```
