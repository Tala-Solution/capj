# Déployer CapJ en production (VPS Hostinger)

CapJ tourne sur le même VPS qu'IzyInbox, avec la même organisation :

- une **image Docker** construite par GitHub Actions et publiée sur `ghcr.io/tala-solution/capj` ;
- **Traefik**, déjà installé sur le VPS, publie `https://capj.fr` avec un certificat Let's Encrypt ;
- la base **PostgreSQL** du VPS (projet Docker `postgresql-iuel`) accueille une base `capj` séparée, avec son propre utilisateur ;
- les secrets (mot de passe de la base, de la boîte mail) restent dans `~/capj/.env` sur le VPS, jamais dans Git ni dans GitHub.

Pendant la bêta, `PAIEMENT=beta` : CapJ est gratuit, sans paiement simulé, sans lecture seule en fin d'essai, avec les limites de l'offre Équipe.

---

## Mise en place (une seule fois)

### 1. Domaines
Adresse principale : **capj.fr**. `capjapp.fr`, `capjapp.com`, les versions `www` et l'adresse provisoire `capj.srv1646635.hstgr.cloud` redirigent vers elle (redirection permanente, chemin conservé). Chaque domaine a son propre certificat Let's Encrypt : un domaine pas encore prêt ne bloque pas les autres.

1. Dans la zone DNS de **chaque** domaine (hPanel du compte qui possède les domaines › Domaines › DNS / serveurs de noms), supprimer les enregistrements du parking (`A`, `AAAA`, `CNAME` sur `@` et `www`), puis créer :

   | Type | Nom | Valeur | TTL |
   |---|---|---|---|
   | A | `@` | `187.77.171.192` | 3600 |
   | A | `www` | `187.77.171.192` | 3600 |

2. Vérifier que `capj.fr` répond avec `187.77.171.192` (`nslookup capj.fr`).
3. Dans GitHub, environnement `prod`, créer la variable **`CAPJ_DOMAIN` = `capj.fr`**, puis relancer un déploiement : l'adresse principale est mise à jour dans `~/capj/.env` et les certificats sont demandés.

Tant que `CAPJ_DOMAIN` n'est pas défini, l'application reste sur `capj.srv1646635.hstgr.cloud`.

### 2. Secrets GitHub
Dans `Tala-Solution/capj` › Settings › **Environments › prod** › Environment secrets (le déploiement utilise l'environnement `prod`) :

| Secret | Contenu |
|---|---|
| `VPS_HOST` | `187.77.171.192` |
| `VPS_USERNAME` | `root` |
| `VPS_SSH_KEY` | la clé privée de déploiement (fichier `.cles/capj_deploy` du dossier local, lignes `BEGIN` et `END` comprises) ; sa clé publique est déjà installée sur le VPS |
| `SMTP_PASS` | mot de passe de la boîte mail d'envoi (`contact@tala-solution.com`) |
| `STRIPE_SECRET_KEY` | clé secrète Stripe : `sk_test_…` pendant les essais, puis `sk_live_…` (voir `doc/STRIPE.md`) |
| `STRIPE_WEBHOOK_SECRET` | secret de signature du webhook Stripe correspondant (`whsec_…`) |

Variables de l'environnement `prod` :
- `CAPJ_DOMAIN` = `capj.fr` (voir étape 1) ;
- `PAIEMENT` = `beta` (accès gratuit) ou `stripe` (paiement en ligne). Vide : la valeur du `.env` du VPS ne change pas ;
- `SUPERVISION_EMAILS` = adresses des comptes propriétaires, qui voient la console (`/console`) et reçoivent les alertes par défaut, séparées par des virgules. Vide : `zahir@tala-solution.com` (valeur par défaut dans `deploy.yml`).

Le domaine, le mode de paiement et les deux secrets Stripe sont réécrits dans `~/capj/.env` à chaque déploiement. Pour en changer, modifier le secret ou la variable sur GitHub, puis relancer le déploiement (Actions › Tests et déploiement › **Run workflow**). Avec `PAIEMENT=stripe`, le déploiement s'arrête avant de toucher au site si un secret Stripe manque ou si la clé n'a pas la forme d'une clé Stripe.

L'image est publiée sous l'organisation **Tala-Solution** avec le jeton automatique de GitHub Actions : aucun jeton personnel à créer. Le paquet `capj` reste privé.

### 3. Base de données et `.env` : automatiques
Au premier déploiement, le VPS crée l'utilisateur et la base `capj` dans le conteneur `postgresql-iuel-postgresql-1` (mot de passe tiré au hasard), puis `~/capj/.env` à partir de `.env.production.example`. Ce fichier n'est ensuite plus jamais réécrit, sauf les réglages venus de GitHub (domaine, paiement, clés Stripe) : pour changer un autre réglage, le modifier sur le VPS (`nano ~/capj/.env`) puis `docker compose up -d`.

### 4. Traefik
Traefik tourne en réseau `host` sur le VPS et redirige déjà tout le HTTP vers HTTPS. CapJ lui indique son réseau (`traefik.docker.network=capj_default`) : rien à régler.

### 5. Sauvegarde quotidienne
```bash
mkdir -p ~/capj/backups
crontab -e
# ajouter la ligne :
30 3 * * * $HOME/capj/deploy/backup.sh >> $HOME/capj/backups/sauvegardes.log 2>&1
```
Tester tout de suite : `~/capj/deploy/backup.sh`. Les sauvegardes sont gardées 30 jours. Pour une vraie sécurité, les copier aussi hors du VPS (par exemple une fois par semaine sur un PC ou un espace de stockage).

---

## Déployer une nouvelle version

1. **Tout push sur `main` part en production automatiquement** : GitHub vérifie les types, lance les tests et compile l'interface ; si tout passe, il déploie. Des tests en échec bloquent le déploiement et la production reste sur la version précédente.
2. Pour redéployer sans nouveau commit (par exemple après avoir changé un secret) : GitHub › Actions › « Tests et déploiement » › **Run workflow**. Une pull request lance seulement les tests.
3. GitHub construit l'image, la publie, met à jour le conteneur sur le VPS et vérifie que `/api/health` répond. En cas d'échec, les derniers journaux s'affichent dans GitHub Actions ; pour remettre la version précédente, voir « Revenir en arrière ».

Les tables sont créées ou mises à jour automatiquement au démarrage du conteneur.

## Au quotidien

```bash
cd ~/capj
docker compose ps                 # état du conteneur (healthy = tout va bien)
docker compose logs -f --tail=100 # journaux en direct
docker compose restart            # redémarrer
```

- Le **résumé quotidien** part chaque jour à partir de 7 h (heure de Paris), une seule fois même si le serveur redémarre.
- La **corbeille** des projets est purgée automatiquement (30 jours).

## Revenir en arrière
Chaque image est publiée avec le numéro du commit. Pour remettre une version précédente :
```bash
cd ~/capj
DOCKER_IMAGE=ghcr.io/tala-solution/capj:NUMERO_DU_COMMIT docker compose up -d
```
Si Docker demande une connexion : `docker login ghcr.io` avec votre compte GitHub et un jeton personnel ayant le droit `read:packages` sur Tala-Solution, puis `docker logout ghcr.io` après.
(L'image en service est notée dans `~/capj/.image-deployee`, la précédente dans `~/capj/.image-precedente` : `DOCKER_IMAGE=$(cat .image-precedente) docker compose up -d`.) Si une migration de base a été faite entre-temps, restaurer aussi la sauvegarde.

## Restaurer une sauvegarde
```bash
cd ~/capj
docker compose stop capj
PG=$(grep -E '^PG_CONTAINER=' .env | cut -d= -f2)
docker exec -i $PG pg_restore -U postgres -d capj --clean --if-exists < backups/capj-AAAA-MM-JJ_HHMM.dump
docker compose start capj
```

## Avant d'ouvrir au public
- **E-mails** : `SMTP_PASS` renseigné, puis SPF, DKIM et DMARC configurés pour le domaine d'envoi (hPanel › DNS), sinon Gmail et Yahoo classent les invitations en indésirables.
- **Pages légales** (mentions légales, CGU, confidentialité, contrat de sous-traitance) : à faire relire par un juriste.
- **Surveillance** : brancher une alerte de disponibilité sur `https://capj.fr/api/health` (par exemple UptimeRobot ou Better Stack, offres gratuites).
