// Abonnement (réservé aux admins) : offres, rythme mensuel / annuel, paiement (démonstration ou Stripe), factures.
// Règles : mensuel sans engagement (résiliable à tout moment, effet à l'échéance), annuel payé d'avance (2 mois offerts),
// renouvellement automatique avec un e-mail de rappel avant l'échéance d'un abonnement annuel.
import { useEffect, useState } from 'react';
import { api } from '../api';
import { ApiErrorPage, Layout } from '../Layout';
import type { Billing, BillingPlan } from '../types';
import { useDialogs, Button, Field, Form, Loading, Modal, Pastille, useLoad, useToast, val } from '../ui';
import { fmtDate, fmtTs } from '../util';

export function BillingPage() {
  const { toast, showError } = useToast();
  const { confirm } = useDialogs();
  const { data: b, error, reload } = useLoad(() => api<Billing>('GET', '/api/org/billing'), []);
  const [cycle, setCycle] = useState<'mensuel' | 'annuel' | null>(null);
  const [paying, setPaying] = useState<BillingPlan | null>(null);
  const [busy, setBusy] = useState(false);
  // Retour de la page de paiement Stripe (?paiement=ok&session_id=… ou ?paiement=annule).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const result = q.get('paiement');
    if (!result) return;
    window.history.replaceState(null, '', '/abonnement');
    if (result === 'annule') { toast('Paiement annulé : rien n\'a été prélevé.'); return; }
    const sessionId = q.get('session_id');
    if (result === 'ok' && sessionId) {
      api<{ ok: boolean }>('POST', '/api/org/billing/confirm', { session_id: sessionId })
        .then((r) => { toast(r.ok ? 'Abonnement activé. Merci !' : 'Paiement en cours de validation : la page se mettra à jour sous peu.'); reload(); })
        .catch(showError);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <ApiErrorPage error={error} />;
  if (!b) return <Layout active="abonnement"><Loading /></Layout>;
  const c = cycle ?? b.billing_cycle ?? 'mensuel';
  const currentLabel = b.plans.find((p) => p.key === b.plan)?.label;
  const stripeMode = b.paiement === 'stripe';
  // Stripe : nouvel abonnement → page de paiement Stripe ; abonnement en cours → changement d'offre immédiat, au prorata.
  async function choose(p: BillingPlan) {
    if (!stripeMode) { setPaying(p); return; }
    if (b!.sub_status === 'active' && !(await confirm({ title: `Passer à l'offre ${p.label} (${c}) ?`, message: 'Le changement est immédiat ; la différence est facturée ou créditée au prorata sur votre moyen de paiement.', confirmLabel: "Changer d'offre" }))) return;
    setBusy(true);
    try {
      const r = await api<{ ok?: boolean; url?: string }>('POST', '/api/org/billing/subscribe', { plan: p.key, cycle: c });
      if (r.url) { window.location.href = r.url; return; }
      toast('Offre modifiée.');
      reload();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }
  async function openPortal() {
    setBusy(true);
    try { window.location.href = (await api<{ url: string }>('POST', '/api/org/billing/portal')).url; } catch (e) { showError(e); setBusy(false); }
  }

  return (
    <Layout active="abonnement">
      <div className="stack">
        <div><Pastille>Votre offre</Pastille><h1>Abonnement</h1></div>
        {b.paiement === 'beta' && <div className="notice"><b>Accès gratuit.</b> Le paiement en ligne arrive bientôt. En attendant, votre organisation profite gratuitement des limites de l'offre Équipe (15 membres, 10 projets actifs).</div>}
        {b.payment_issue && <div className="banner-warn">Le dernier paiement n'est pas passé. Nous réessayons automatiquement ; mettez à jour votre moyen de paiement pour éviter l'interruption du service.{' '}
          <Button small onClick={openPortal} disabled={busy}>Mettre à jour</Button></div>}
        {b.paiement === 'beta' ? null : b.read_only ? (
          <div className="banner-warn">{b.sub_status === 'ended' ? 'Abonnement terminé' : 'Essai terminé'} : lecture seule. Données conservées jusqu'au {fmtTs(b.purge_at ?? Date.now())}.</div>
        ) : b.sub_status === 'trial' ? <div className="notice">Essai gratuit jusqu'au {fmtTs(b.trial_ends_at)} (5 membres, 1 projet).</div>
          : b.sub_status === 'free' ? <div className="notice">Offre actuelle : <b>Démarrage, gratuite</b> et sans limite de durée (5 membres, 3 projets actifs). Passez à une offre payante pour aller au-delà.</div>
          : (
            <div className="notice stack" style={{ gap: 8 }}>
              <span>Offre active : <b>{currentLabel}</b> ({b.billing_cycle}).{' '}
                {b.period_end && (b.cancel_at_period_end
                  ? <>Résiliation prise en compte : accès complet jusqu'au <b>{fmtTs(b.period_end)}</b>, puis retour à l'offre gratuite Démarrage.</>
                  : <>Prochain renouvellement automatique le <b>{fmtTs(b.period_end)}</b>.</>)}
              </span>
              {b.can_manage_payment && <span className="row"><Button small ghost onClick={openPortal} disabled={busy}>Moyen de paiement et factures</Button></span>}
            </div>
          )}
        <p className="small muted">Mensuel : sans engagement, résiliable à tout moment, effet à la fin du mois payé. Annuel : payé d'avance avec 2 mois offerts, non remboursable en cours d'année ; renouvelé automatiquement, avec un e-mail de rappel 45 jours avant l'échéance. Changement d'offre immédiat.</p>
        <p className="small muted">Utilisation : {b.usage.members} membres, {b.usage.pending} invitation(s) en attente, {b.usage.projects} projet(s) actif(s). Un projet archivé ne compte pas.</p>
        <div className="row" role="group" aria-label="Rythme de paiement">
          {(['mensuel', 'annuel'] as const).map((k) => (
            <Button key={k} primary={k === c} noArrow aria-pressed={k === c} onClick={() => setCycle(k)}>{k === 'mensuel' ? 'Mensuel' : 'Annuel (2 mois offerts)'}</Button>
          ))}
        </div>
        <div className="grid">{b.plans.map((p) => {
          const free = p.price === 0; // Démarrage : gratuit, sans abonnement
          const onFree = b.sub_status !== 'active';
          const isCurrent = free ? onFree : b.sub_status === 'active' && b.plan === p.key && b.billing_cycle === c;
          return (
            <div key={p.key} className={`card plan ${(free ? onFree : b.plan === p.key && b.sub_status === 'active') ? 'current' : ''}${p.recommended ? ' recommande' : ''}`}>
              <h2>{p.label}{p.recommended && <> <span className="pill accent">Recommandé</span></>}</h2>
              <div className="price">{free ? 'Gratuit' : c === 'annuel' ? `${p.annual} € HT/an` : `${p.price} € HT/mois`}</div>
              {free ? <div className="small muted">Sans limite de durée</div> : c === 'annuel' && <div className="small muted">2 mois offerts</div>}
              <ul className="small"><li>{p.members ? `${p.members} membres` : 'Membres illimités'}</li><li>{p.projects ? `${p.projects} projets actifs` : 'Projets illimités'}</li></ul>
              {b.paiement === 'beta' ? null : isCurrent ? <span className="pill accent">Offre actuelle</span>
                : free ? <span className="small muted">Pour y revenir, résiliez votre abonnement ci-dessous.</span>
                : <Button primary disabled={busy} onClick={() => choose(p)}>{b.sub_status === 'active' ? 'Changer pour cette offre' : 'Choisir'}</Button>}
            </div>
          );
        })}</div>
        <div className="card">
          <h2>Factures</h2>
          {b.invoices.length ? (
            <table className="list"><tbody>{b.invoices.map((i) => (
              <tr key={i.id}><td>{i.number}</td><td>{fmtDate(i.created_at)}</td><td>{i.amount_ht.toFixed(2)} € HT</td>
                <td><a href={i.pdf_url ?? `/api/org/invoices/${i.id}`} target="_blank" rel="noopener">Télécharger</a></td></tr>
            ))}</tbody></table>
          ) : <p className="muted">Aucune facture pour l'instant.</p>}
        </div>
        {b.paiement !== 'beta' && b.sub_status === 'active' && !b.read_only && (
          <div className="card stack" style={{ gap: 10 }}>
            <h2>Résilier l'abonnement</h2>
            {b.cancel_at_period_end ? (
              <>
                <p style={{ margin: 0 }}>Résiliation prise en compte : accès complet jusqu'au <b>{b.period_end ? fmtTs(b.period_end) : 'terme de la période payée'}</b>,
                  puis retour à l'offre gratuite Démarrage. Toutes vos données sont conservées.</p>
                <div><Button onClick={async () => { try { await api('POST', '/api/org/billing/resume'); toast('Résiliation annulée : votre abonnement continue.'); reload(); } catch (e) { showError(e); } }}>Annuler la résiliation</Button></div>
              </>
            ) : (
              <>
                <p className="muted" style={{ margin: 0 }}>Sans engagement : la résiliation prend effet à la fin de la période payée{b.period_end ? `, le ${fmtTs(b.period_end)}` : ''}.
                  Vous gardez un accès complet jusque-là, puis l'organisation revient sur l'offre gratuite Démarrage (5 membres, 3 projets actifs), sans perdre de données.</p>
                <div><Button danger onClick={async () => {
                  const ok = await confirm({
                    title: "Résilier l'abonnement ?",
                    message: <>Votre offre {currentLabel} reste active jusqu'au <b>{b.period_end ? fmtTs(b.period_end) : 'terme de la période payée'}</b>, sans frais
                      ni remboursement de la période en cours. Ensuite, l'organisation revient sur l'offre gratuite Démarrage : toutes les données sont conservées, mais au-delà de 5 membres et 3 projets actifs, vous ne pourrez plus en ajouter.
                      Vous pourrez annuler la résiliation jusqu'à cette date.</>,
                    confirmLabel: 'Résilier', cancelLabel: 'Garder mon abonnement', danger: true,
                  });
                  if (!ok) return;
                  try { await api('POST', '/api/org/billing/cancel'); toast('Résiliation enregistrée.'); reload(); } catch (e) { showError(e); }
                }}>Résilier l'abonnement</Button></div>
              </>
            )}
          </div>
        )}
      </div>
      {paying && (
        <Modal title="Paiement" onClose={() => setPaying(null)}>
          <Form onSubmit={async (f) => {
            await api('POST', '/api/org/billing/subscribe', { plan: paying.key, cycle: c, card: val(f, 'card') });
            setPaying(null);
            toast('Abonnement activé. Merci !');
            reload();
          }}>
            <p>Offre {paying.label} – {c === 'annuel' ? `${paying.annual} € HT par an` : `${paying.price} € HT par mois`}.</p>
            <div className="notice small">Mode démonstration : aucun paiement réel. Carte acceptée : 4242 4242 4242 4242 ; carte refusée : 4000 0000 0000 0002.</div>
            <Field label="Numéro de carte"><input name="card" inputMode="numeric" autoComplete="off" placeholder="4242 4242 4242 4242" /></Field>
            <Button type="submit" primary>Payer</Button>
          </Form>
        </Modal>
      )}
    </Layout>
  );
}
