# Paiement en ligne avec Stripe

CapJ encaisse les abonnements avec Stripe :

- **Stripe Checkout** : la page de paiement est hébergée par Stripe, donc CapJ ne voit jamais les cartes.
- **Stripe Billing** : prélèvements, relances et factures.
- **Portail client Stripe** : carte bancaire, adresse de facturation, historique des factures.

Le code ne dépend d'aucune bibliothèque Stripe : `server/stripe.ts` appelle l'API REST et vérifie la signature des webhooks.

## Modes de paiement (`PAIEMENT` dans `.env`)

| Valeur | Effet |
|---|---|
| `demo` | Paiement simulé avec la carte 4242. C'est le mode par défaut en développement. |
| `beta` | Accès gratuit, sans paiement. C'est le mode par défaut en production, et celui en ligne aujourd'hui. |
| `stripe` | Paiement réel par Stripe. Demande `STRIPE_SECRET_KEY` et `STRIPE_WEBHOOK_SECRET`. |

## Ce que fait CapJ tout seul

- **Produits, prix et TVA.** Au premier paiement, CapJ crée dans Stripe :
  - un produit par offre payante : `capj_equipe`, `capj_structure`, `capj_illimite` (Démarrage est gratuit, sans Stripe) ;
  - un prix mensuel et un prix annuel par offre : 19, 29 et 59 € HT par mois (grille du 6 décembre 2026), ou 10 mois pour un an ;
  - un taux de TVA à 20 % ajouté aux prix HT.

  Il retrouve ensuite ces éléments tout seul : il n'y a rien à créer à la main.
- **Plus d'essai** : toute organisation démarre sur Démarrage gratuit ; le premier prélèvement a lieu dès la souscription.
- **Fin d'un abonnement payant** : l'organisation revient sur Démarrage gratuit (ni lecture seule ni suppression).
- **Les abonnés existants gardent leur prix** : un changement de prix crée de nouveaux prix Stripe (clé `capj_<offre>_<rythme>_<montant>`).
- **Changement d'offre** : il est immédiat, et la différence est facturée ou créditée au prorata.
- **Résiliation** : depuis la page Abonnement de CapJ ou depuis le portail Stripe. Elle prend effet à l'échéance.
- **Webhooks**, reçus sur `/api/stripe/webhook` :
  - les renouvellements et les fins d'abonnement ;
  - les factures payées, gardées avec le numéro et le PDF de Stripe ;
  - les échecs de paiement, qui déclenchent un e-mail aux admins.

  Chaque événement n'est traité qu'une fois. Un événement dont la signature est invalide est refusé.
- **Suppression d'une organisation** : son abonnement Stripe est arrêté d'abord, pour qu'aucun prélèvement ne suive.

## Tester en local (mode test de Stripe)

1. Dans `.env`, renseigner :
   - `PAIEMENT=stripe` ;
   - `STRIPE_SECRET_KEY=sk_test_…`, copiée depuis Stripe › Développeurs › Clés API.
2. Installer la [Stripe CLI](https://docs.stripe.com/stripe-cli), puis :
   ```
   stripe login
   stripe listen --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,invoice.paid,invoice.payment_failed --forward-to localhost:3000/api/stripe/webhook
   ```
   La commande affiche un secret `whsec_…`. Le copier dans `STRIPE_WEBHOOK_SECRET`, puis relancer `npm run dev`.
3. Dans Stripe › Paramètres › Facturation › Portail client, cliquer une fois sur **Enregistrer**. Le bouton « Moyen de paiement et factures » en a besoin.
4. Page Abonnement › Choisir. Cartes de test :
   - `4242 4242 4242 4242` : paiement accepté ;
   - `4000 0000 0000 0341` : la carte est acceptée, puis le prélèvement échoue.

   Pour ces deux cartes, saisir n'importe quelle date future et n'importe quel code.

## Passer en production (le moment venu)

1. Dans Stripe, en mode live :
   - compléter l'activation du compte (société, IBAN) ;
   - renseigner les informations des factures (raison sociale, SIREN, n° de TVA) ;
   - enregistrer le portail client.
2. Créer un webhook vers `https://capj.fr/api/stripe/webhook` avec ces événements :
   - `checkout.session.completed`
   - `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`
   - `invoice.paid`
   - `invoice.payment_failed`
3. Dans GitHub, `Tala-Solution/capj` › Settings › Environments › **prod** :
   - secrets `STRIPE_SECRET_KEY` (`sk_live_…`) et `STRIPE_WEBHOOK_SECRET` (le `whsec_…` du webhook live) ;
   - variable `PAIEMENT` = `stripe`.

   Puis relancer le déploiement (Actions › Tests et déploiement › Run workflow, branche `production`) : le workflow
   écrit ces valeurs dans `~/capj/.env` sur le VPS et recrée le conteneur. Rien à taper sur le serveur.
   Phase de test sur le site en ligne : mêmes étapes avec `sk_test_…` et le webhook du bac à sable.
4. Les organisations qui profitaient de l'accès gratuit (limites d'Équipe) passent alors sur Démarrage gratuit (5 membres, 3 projets actifs) : celles qui dépassent gardent tout mais ne peuvent plus ajouter de membre ni de projet. Prévenir les utilisateurs avant.

## À valider par l'expert-comptable

Le taux de TVA est fixe : 20 % pour tous les clients.

- **Client professionnel d'un autre pays de l'UE** avec un numéro de TVA : en principe, il faut facturer en autoliquidation, sans TVA.
- **Client hors UE** : pas de TVA française.

Si ces clients arrivent, deux solutions : activer Stripe Tax (payant), ou ajouter cette règle dans CapJ.
