// Onglets Pilotage (courbe d'avancement), Décisions et Règles du jeu.
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import type { Decision } from '../../types';
import { Button, Field, Form, useDialogs, useToast, val } from '../../ui';
import { RichEditor, RichView, type RichEditorHandle } from './RichText';
import { DatePicker } from '../../DatePicker';
import { fmtDate, plural, todayIso } from '../../util';
import { closingGap } from './Caps';
import type { TabProps } from './ProjectPage';

// ---------- Pilotage ----------
// Porte sur le cap sélectionné dans la frise (par défaut : le cap en cours).
export function PilotageTab({ board, viewCapId }: TabProps & { viewCapId: number | null }) {
  const cap = board.caps.find((c) => c.id === viewCapId);
  const burndown = cap && board.burndowns[cap.id];
  if (!cap || !burndown) return <div className="card">Aucun cap à piloter : ajoutez-en un.</div>;
  const pts = burndown.points;
  if (!pts.length) return <div className="card">{cap.name} : aucun jour ouvré entre la date de début et la date cible.</div>;
  const W = 760, H = 320, L = 40, R = 16, T = 16, B = 40;
  const max = Math.max(1, burndown.total, ...pts.map((p) => p.actual || 0));
  const x = (i: number) => L + (pts.length === 1 ? 0 : (i * (W - L - R)) / (pts.length - 1));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const line = (key: 'ideal' | 'actual') => pts.map((p, i) => (p[key] === null ? null : `${x(i)},${y(p[key] as number)}`)).filter(Boolean).join(' ');
  const step = Math.ceil(pts.length / 8);
  const yTicks = [...new Set([0, Math.round(max / 2), max])];
  const last = pts.filter((p) => p.actual !== null).slice(-1)[0];
  const outOfScope = board.columns.filter((c) => !c.in_scope).map((c) => `${c.name} : ${board.tickets.filter((t) => t.column_id === c.id && t.cap_id === cap.id).length}`).join(' · ');

  return (
    <div className="stack">
      <div className="card chart">
        <h2>Courbe d'avancement · {cap.name}</h2>
        <p className="small muted">Tickets restants du cap, chaque jour ouvré. <span style={{ color: 'var(--accent)', fontWeight: 700 }}>━ Réel</span>   <span>┄ Rythme idéal</span></p>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Courbe d'avancement de ${cap.name} : ${last?.actual ?? burndown.total} tickets restants sur ${burndown.total}`}>
          <g className="grid">{yTicks.map((v) => <line key={v} x1={L} x2={W - R} y1={y(v)} y2={y(v)} />)}</g>
          {yTicks.map((v) => <text key={`t${v}`} x={L - 8} y={y(v) + 4} textAnchor="end">{v}</text>)}
          {pts.map((p, i) => (i % step === 0 || i === pts.length - 1
            ? <text key={p.day} x={x(i)} y={H - 14} textAnchor="middle">{`${p.day.slice(8)}/${p.day.slice(5, 7)}`}</text> : null))}
          <polyline className="ideal" points={line('ideal')} />
          <polyline className="actual" points={line('actual')} />
          {pts.map((p, i) => (p.actual === null ? null : (
            <circle key={`c${p.day}`} cx={x(i)} cy={y(p.actual)} r={4} fill="var(--accent)"><title>{`${p.day} : ${p.actual} restants`}</title></circle>
          )))}
        </svg>
      </div>
      <div className="grid">
        {cap.closed_at ? (
          <div className="card"><h3>Bilan</h3><p>Clôturé le {fmtDate(cap.closed_at)}, {closingGap(cap)} : {plural(cap.done, 'ticket')} fait{cap.done > 1 ? 's' : ''}{cap.left_count ? `, ${cap.left_count} non fait${cap.left_count > 1 ? 's' : ''}` : ''}.</p></div>
        ) : (
          <div className="card"><h3>Aujourd'hui</h3>{last ? <p>{last.actual} tickets restants pour un idéal de {Math.round(last.ideal)}.</p> : <p>Ce cap n'a pas encore commencé : il démarre le {fmtDate(pts[0].day)}, avec {plural(burndown.total, 'ticket')} prévu{burndown.total > 1 ? 's' : ''}.</p>}</div>
        )}
        <div className="card"><h3>Charge en cours, tout le projet</h3>
          <ul className="small">{board.members.map((m) => {
            const n = board.wip.per_person[m.id] || 0;
            return <li key={m.id}>{m.name} : {n} en cours{n > board.wip.limit && <span className="pill warn" style={{ marginLeft: 6 }}>limite {board.wip.limit}</span>}</li>;
          })}</ul>
        </div>
        <div className="card"><h3>Hors périmètre</h3><p className="small">Réserve : {board.tickets.filter((t) => t.cap_id === null).length}{outOfScope ? ` · ${outOfScope}` : ''}</p></div>
      </div>
    </div>
  );
}

// ---------- Décisions ----------
export function DecisionsTab({ board, can, version }: TabProps) {
  const { toast, showError } = useToast();
  const { confirm } = useDialogs();
  const raison = useRef<RichEditorHandle>(null);
  const [q, setQ] = useState('');
  const [list, setList] = useState<Decision[] | null>(null);
  const [tick, setTick] = useState(0);
  const pid = board.project.id;

  // Recharge à chaque recherche, à chaque ajout et à chaque changement venu d'un autre membre.
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      api<{ decisions: Decision[] }>('GET', `/api/projects/${pid}/decisions?q=${encodeURIComponent(q)}`)
        .then((r) => alive && setList(r.decisions), showError);
    }, q ? 250 : 0);
    return () => { alive = false; clearTimeout(t); };
  }, [pid, q, version, tick, showError]);

  return (
    <div className="narrow stack">
      <p className="muted">Ce qui est tranché ne se rediscute pas.</p>
      {can.write && (
        <div className="card">
          <h2>Noter une décision</h2>
          <Form onSubmit={async (f) => {
            await api('POST', `/api/projects/${pid}/decisions`, { text: val(f, 'text'), reason: raison.current?.getHTML() ?? '', decider_id: Number(val(f, 'decider_id')), decided_at: val(f, 'decided_at') });
            toast('Décision notée.');
            f.reset();
            raison.current?.clear();
            setTick((n) => n + 1);
          }}>
            <Field label="Décision"><input name="text" placeholder="Ex. : Le paiement en plusieurs fois passe en V2" /></Field>
            <div className="field">
              <span className="field-label"><span className="legende" style={{ margin: 0 }}>Raison</span></span>
              <RichEditor ref={raison} initial="" label="Raison de la décision" minimal
                placeholder="Pourquoi ce choix : contexte, options écartées, conséquences…" />
            </div>
            <div className="two">
              <Field label="Qui tranche"><select name="decider_id" defaultValue={board.me}>{board.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
              <Field label="Date"><DatePicker name="decided_at" defaultValue={todayIso()} required /></Field>
            </div>
            <Button type="submit" primary>Noter</Button>
          </Form>
        </div>
      )}
      <input type="search" placeholder="Rechercher une décision…" aria-label="Rechercher une décision" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="stack">
        {list === null ? <p className="muted">Chargement…</p> : list.length === 0 ? <p className="muted">{q ? 'Aucune décision ne correspond.' : "Aucune décision notée pour l'instant."}</p>
          : list.map((d) => (
            <div key={d.id} className="card">
              <div className="row"><b>{d.text}</b><span className="spacer" /><span className="small muted">{fmtDate(d.decided_at)}</span></div>
              {d.reason && <div className="decision-raison"><span className="small muted">Raison</span><RichView html={d.reason} empty="" /></div>}
              <div className="row small muted">
                Tranché par {d.decider_name || '—'} · noté par {d.author_name || 'utilisateur supprimé'}
                <span className="spacer" />
                {can.write && d.can_delete && (
                  <Button ghost small className="lien-danger" onClick={async () => {
                    if (!(await confirm({ title: 'Supprimer cette décision ?', message: `« ${d.text} »`, confirmLabel: 'Supprimer', danger: true }))) return;
                    await api('DELETE', `/api/decisions/${d.id}`).catch(showError);
                    setTick((n) => n + 1);
                  }}>Supprimer</Button>
                )}
              </div>
            </div>
          ))}
      </div>
    </div>
  );
}

// ---------- Règles du jeu et décideurs par domaine ----------
export function RulesTab({ board, can, reload }: TabProps) {
  const { toast, showError } = useToast();
  const memberName = (uid: number | null) => board.members.find((m) => m.id === uid)?.name || '—';
  return (
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))' }}>
      <div className="card">
        <h2>Règles du jeu</h2>
        {can.write ? (
          <Form onSubmit={async (f) => { await api('PATCH', `/api/projects/${board.project.id}`, { rules: val(f, 'rules') }); toast('Règles enregistrées.'); await reload(); }}>
            <textarea name="rules" rows={16} aria-label="Règles du jeu" defaultValue={board.project.rules} />
            <Button type="submit" primary>Enregistrer les règles</Button>
          </Form>
        ) : <pre style={{ whiteSpace: 'pre-wrap', font: 'inherit' }}>{board.project.rules}</pre>}
      </div>
      <div className="card">
        <h2>Domaines et décideurs</h2>
        <p className="small muted">Une question bloquante se tranche en 15 minutes par le décideur du domaine.</p>
        <table className="list">
          <thead><tr><th>Domaine</th><th>Qui tranche</th></tr></thead>
          <tbody>
            {board.domains.length ? board.domains.map((d) => (
              <tr key={d.id}>
                <td>{d.name}</td>
                <td>{can.write ? (
                  <select aria-label={`Décideur pour ${d.name}`} value={d.decider_id ?? ''} onChange={async (e) => {
                    await api('PATCH', `/api/domains/${d.id}`, { decider_id: e.target.value ? Number(e.target.value) : null }).catch(showError);
                    await reload();
                  }}>
                    <option value="">— à désigner —</option>
                    {board.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                ) : memberName(d.decider_id)}</td>
              </tr>
            )) : <tr><td colSpan={2} className="muted">Aucun domaine : ajoutez-en dans Réglages.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
