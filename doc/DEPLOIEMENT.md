# Déployer CapJ en production (VPS Hostinger)

CapJ tourne sur le même VPS qu'IzyInbox, avec la même organisation :

- une **image Docker** construite par GitHub Actions et publiée sur `ghcr.io/sofianekali/capj` ;
- **Traefik**, déjà installé sur le VPS, publie `https://capj.fr` avec un certificat Let's Encrypt ;
- la base **PostgreSQL** du VPS (projet Docker `postgresql-iuel`) accueille une base `capj` séparée, avec son propre utilisateur ;
- les secrets (mot de passe de la base, de la boîte mail) restent dans `~/capj/.env` sur le VPS, jamais dans Git ni dans GitHub.

Pendant la bêta, `PAIEMENT=beta` : CapJ est gratuit, sans paiement simulé, sans lecture seule en fin d'essai, avec les limites de l'offre Équipe.

---

## Mise en place (une seule fois)

### 1. Domaine
Faire pointer le domaine vers le VPS : chez le registraire de `capj.fr`, un enregistrement **A** `capj.fr` → adresse IP du VPS (la même qu'IzyInbox). Attendre que `ping capj.fr` réponde avec cette adresse : Let's Encrypt en a besoin pour créer le certificat.

### 2. Secrets GitHub
Dans `Tala-Solution/capj` › Settings › Secrets and variables › Actions, créer les mêmes secrets que pour IzyInbox :

| Secret | Contenu |
|---|---|
| `GHCR_TOKEN` | jeton personnel du compte **sofianekali** (voir ci-dessous) |
| `VPS_HOST` | adresse IP du VPS |
| `VPS_USERNAME` | utilisateur SSH |
| `VPS_SSH_KEY` | clé SSH privée (ou `VPS_PASSWORD` si connexion par mot de passe) |
| `VPS_SSH_PASSPHRASE` | facultatif |
| `VPS_SSH_PORT` | facultatif (22 par défaut) |

**Jeton `GHCR_TOKEN`.** L'image est publiée sous `ghcr.io/sofianekali/capj`, alors que le code est dans `Tala-Solution/capj` : le jeton automatique de GitHub Actions ne peut pas écrire chez `sofianekali`. Connecté en **sofianekali** sur GitHub : Settings › Developer settings › Personal access tokens › **Tokens (classic)** › Generate new token, cocher `write:packages` (qui inclut `read:packages`), choisir une date d'expiration et noter le rappel pour le renouveler. Coller le jeton dans le secret `GHCR_TOKEN` du dépôt `Tala-Solution/capj`.

Le même jeton sert au VPS pour télécharger l'image (le paquet reste privé) : il n'est pas enregistré sur le VPS, la session Docker est fermée après chaque déploiement.

### 3. Sur le VPS : base de données et fichier `.env`
Lancer un premier déploiement (étape suivante) : il copie les fichiers dans `~/capj` puis s'arrête, car `.env` n'existe pas encore. Ensuite, en SSH sur le VPS :

```bash
cd ~/capj
# Nom du conteneur PostgreSQL (celui du réseau postgresql-iuel_default)
docker ps --filter network=postgresql-iuel_default --format '{{.Names}}'

# Crée l'utilisateur et la base « capj », et affiche DATABASE_URL et PG_CONTAINER
./deploy/init-db.sh NOM_DU_CONTENEUR

# Fichier de réglages : partir du modèle et le compléter (DATABASE_URL, PG_CONTAINER, SMTP_PASS…)
cp .env.production.example .env
nano .env
chmod 600 .env
```

### 4. Vérifier que Traefik voit CapJ
IzyInbox utilise les réseaux `default` et `postgresql-iuel_default` ; CapJ fait pareil. Vérifier à quels réseaux Traefik est branché :

```bash
docker inspect $(docker ps --filter name=traefik -q) --format '{{json .NetworkSettings.Networks}}'
```

Si Traefik n'est pas sur `postgresql-iuel_default`, ajouter son réseau à `docker-compose.yml` (section `networks`) comme pour IzyInbox.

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

1. Travailler sur `main` : à chaque push, GitHub vérifie les types, lance les tests et compile l'interface.
2. Pour mettre en ligne : pousser `main` sur la branche `production`
   ```powershell
   git push origin main:production
   ```
   ou, dans GitHub › Actions › « Tests et déploiement », cliquer sur **Run workflow**.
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
DOCKER_IMAGE=ghcr.io/sofianekali/capj:NUMERO_DU_COMMIT docker compose up -d
```
Si Docker demande une connexion : `docker login ghcr.io -u sofianekali` (mot de passe = le jeton `GHCR_TOKEN`), puis `docker logout ghcr.io` après.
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
