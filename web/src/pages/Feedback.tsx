// « Donner mon avis » : formulaire de retour, suivi de ses retours, vue de l'équipe produit.
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Layout } from '../Layout';
import { useSession } from '../session';
import type { Feedback, FeedbackStatus, FeedbackType } from '../types';
import { Button, checked, Field, Form, Loading, Pastille, useToast, val } from '../ui';
import { fmtDate, fmtDateTime } from '../util';

const TYPES: [FeedbackType, string][] = [['suggestion', 'Suggestion'], ['bug', 'Problème / bug'], ['question', 'Question'], ['autre', 'Autre']];
const STATUS: Record<FeedbackStatus, string> = { nouveau: 'Nouveau', en_cours: 'En cours', traite: 'Traité' };
const PAGES = ['Général', 'Tableau', 'Tickets', 'Pilotage', 'Décisions', 'Règles du jeu', 'Réglages du projet', 'Équipe', 'Abonnement', 'Profil', 'Inscription / connexion'];
const typeLabel = (t: string) => TYPES.find(([k]) => k === t)?.[1] ?? t;
const stars = (n: number | null) => (n ? '★'.repeat(n) + '☆'.repeat(5 - n) : '—');

export function FeedbackPage() {
  const { productAdmin } = useSession();
  const [mine, setMine] = useState<Feedback[] | null>(null);
  const [sent, setSent] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [adminVersion, setAdminVersion] = useState(0);

  const loadMine = () => api<{ feedback: Feedback[] }>('GET', '/api/feedback/mine').then((r) => setMine(r.feedback));
  useEffect(() => { void loadMine(); }, []);

  return (
    <Layout active="retours">
      <div className="stack">
        <div className="narrow stack">
          <div>
            <Pastille>Votre avis compte</Pastille>
            <h1>Donner mon avis</h1>
            <p className="muted">Une idée, un problème, une question ? Chaque retour est lu par l'équipe et nous aide à améliorer CapJ.</p>
          </div>
          {sent && <div className="notice" role="status">Merci ! Votre retour a bien été envoyé à l'équipe CapJ.</div>}
          <div className="card">
            <Form onSubmit={async (f) => {
              const type = (f.querySelector('input[name=type]:checked') as HTMLInputElement).value;
              await api('POST', '/api/feedback', { type, rating, page: val(f, 'page'), message: val(f, 'message'), contact_ok: checked(f, 'contact_ok') });
              f.reset();
              setRating(null);
              setSent(true);
              await loadMine();
              setAdminVersion((v) => v + 1); // la vue équipe se met aussi à jour
            }}>
              <fieldset className="field" style={{ border: 0, padding: 0, margin: '0 0 12px' }}>
                <legend className="legende">Type de retour</legend>
                <div className="choix" role="radiogroup" aria-label="Type de retour">
                  {TYPES.map(([v, l], i) => (
                    <label key={v} className="choix-pilule"><input type="radio" name="type" value={v} defaultChecked={i === 0} /><span>{l}</span></label>
                  ))}
                </div>
              </fieldset>
              <div className="field">
                <div className="legende">Votre satisfaction (facultatif)</div>
                <div className="etoiles" role="radiogroup" aria-label="Note de satisfaction, de 1 à 5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button"
                      className={`etoile ${rating && n <= rating ? 'on' : ''}`} role="radio" aria-checked={rating === n} aria-label={`${n} sur 5`}
                      onClick={() => setRating(rating === n ? null : n)}>★</button>
                  ))}
                </div>
              </div>
              <Field label="Écran concerné"><select name="page">{PAGES.map((p) => <option key={p} value={p}>{p}</option>)}</select></Field>
              <Field label="Votre message" hint="Pour un problème : ce que vous faisiez, ce qui s'est passé, ce que vous attendiez.">
                <textarea name="message" rows={6} maxLength={5000} placeholder="Ce qui vous plaît, ce qui vous gêne, ce qui vous manque…" />
              </Field>
              <label className="check field"><input type="checkbox" name="contact_ok" defaultChecked />J'accepte que l'équipe CapJ me recontacte par e-mail à ce sujet</label>
              <p className="small muted">Votre nom et le nom de votre organisation sont joints au retour ; votre e-mail seulement si vous acceptez d'être recontacté(e).</p>
              <Button type="submit" primary>Envoyer mon retour</Button>
            </Form>
          </div>
          <div className="card">
            <h2>Mes retours</h2>
            {mine === null ? <Loading /> : mine.length ? (
              <table className="list">
                <thead><tr><th>Date</th><th>Type</th><th>Message</th><th>Statut</th></tr></thead>
                <tbody>{mine.map((x) => (
                  <tr key={x.id}>
                    <td className="small">{fmtDate(x.created_at)}</td>
                    <td className="small">{typeLabel(x.type)}</td>
                    <td className="small">{x.message.length > 140 ? `${x.message.slice(0, 140)}…` : x.message}</td>
                    <td><span className={`pill statut-${x.status}`}>{STATUS[x.status]}</span></td>
                  </tr>
                ))}</tbody>
              </table>
            ) : <p className="muted">Vous n'avez encore envoyé aucun retour.</p>}
          </div>
        </div>
        {productAdmin && <AdminFeedback version={adminVersion} />}
      </div>
    </Layout>
  );
}

// Vue de l'équipe produit : tous les retours, filtres, statut et note interne.
interface AdminData { feedback: Feedback[]; stats: { total: number; nouveaux: number; moyenne: number | null; notes: number } }
function AdminFeedback({ version }: { version: number }) {
  const { toast, showError } = useToast();
  const [filters, setFilters] = useState({ status: '', type: '' });
  const [data, setData] = useState<AdminData | null>(null);
  useEffect(() => {
    api<AdminData>('GET', `/api/feedback?${new URLSearchParams(filters).toString()}`).then(setData, showError);
  }, [filters, version, showError]);
  const patch = async (id: number, body: object, msg: string) => {
    try { await api('PATCH', `/api/feedback/${id}`, body); toast(msg); } catch (e) { showError(e); }
  };
  const select = (key: 'status' | 'type', label: string, opts: [string, string][]) => (
    <select aria-label={label} style={{ width: 'auto' }} value={filters[key]} onChange={(e) => setFilters((f) => ({ ...f, [key]: e.target.value }))}>
      <option value="">{label}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
  return (
    <div className="card">
      <div className="row">
        <div><Pastille>Équipe produit</Pastille><h2 style={{ margin: 0 }}>Tous les retours</h2></div>
        <span className="spacer" />
        {data && <span className="small muted">{data.stats.total} retour(s) · {data.stats.nouveaux} nouveau(x) · satisfaction moyenne {data.stats.moyenne ?? '—'}/5 ({data.stats.notes} note(s))</span>}
      </div>
      <div className="filters" style={{ marginTop: 12 }}>
        {select('status', 'Tous les statuts', Object.entries(STATUS))}
        {select('type', 'Tous les types', TYPES)}
      </div>
      {!data ? <Loading /> : data.feedback.length ? (
        <div style={{ overflowX: 'auto' }}>
          <table className="list">
            <thead><tr>{['Date', 'De', 'Type', 'Note', 'Écran', 'Message', 'Statut', 'Note interne'].map((t) => <th key={t}>{t}</th>)}</tr></thead>
            <tbody>{data.feedback.map((x) => (
              <tr key={x.id}>
                <td className="small" style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(x.created_at)}</td>
                <td className="small">
                  <div>{x.user_name || 'Utilisateur supprimé'}</div>
                  {x.user_email ? <a href={`mailto:${x.user_email}`}>{x.user_email}</a> : <span className="muted">pas de recontact</span>}
                  <div className="muted">{x.org_name || ''}</div>
                </td>
                <td className="small">{typeLabel(x.type)}</td>
                <td className="small" style={{ whiteSpace: 'nowrap' }} aria-label={x.rating ? `${x.rating} sur 5` : 'pas de note'}>{stars(x.rating)}</td>
                <td className="small">{x.page || '—'}</td>
                <td className="small" style={{ minWidth: 260, whiteSpace: 'pre-wrap' }}>{x.message}</td>
                <td>
                  <select aria-label="Statut du retour" style={{ width: 'auto' }} defaultValue={x.status} onChange={(e) => patch(x.id, { status: e.target.value }, 'Statut mis à jour.')}>
                    {Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </td>
                <td>
                  <textarea rows={2} style={{ minWidth: 180, minHeight: 44 }} aria-label="Note interne" placeholder="Visible par l'équipe seulement" defaultValue={x.internal_note}
                    onBlur={(e) => { if (e.target.value !== (x.internal_note ?? '')) void patch(x.id, { internal_note: e.target.value }, 'Note enregistrée.'); }} />
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="muted">Aucun retour pour ces filtres.</p>}
    </div>
  );
}
