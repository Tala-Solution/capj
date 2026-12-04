// Pièces jointes d'un ticket : liste (téléchargement), et en édition ajout par dépôt ou sélection, avec progression.
// Les fichiers sont enregistrés dès qu'ils sont ajoutés (pas besoin de cliquer sur « Enregistrer »).
import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { api, uploadFile } from '../../api';
import type { Attachment } from '../../types';
import { useDialogs, useLoad, useToast } from '../../ui';
import { fmtDate, fmtSize } from '../../util';

export interface AttachmentsHandle { addFiles(files: File[]): void; pick(): void }

const FileIcon = ({ image }: { image: boolean }) => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {image
      ? <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="M21 15l-5-5L5 21" /></>
      : <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6" /></>}
  </svg>
);
const DownloadIcon = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12" /><path d="M7 10l5 5 5-5" /><path d="M5 21h14" /></svg>
);
const TrashIcon = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /></svg>
);

interface Props {
  ticketId: number;
  editable: boolean;
  canRemove: (a: Attachment) => boolean;
  version?: number;            // rechargement quand le projet change (temps réel)
  onChanged?: () => void;
  ref?: Ref<AttachmentsHandle>;
}
interface Pending { key: number; name: string; pct: number }

export function Attachments({ ticketId, editable, canRemove, version, onChanged, ref }: Props) {
  const { toast, showError } = useToast();
  const { confirm } = useDialogs();
  const { data, reload } = useLoad(() => api<{ attachments: Attachment[]; max_bytes: number }>('GET', `/api/tickets/${ticketId}/attachments`), [ticketId, version]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const maxBytes = data?.max_bytes ?? 10 * 1024 * 1024;

  const addFiles = async (files: File[]) => {
    for (const f of files) {
      if (f.size > maxBytes) { toast(`« ${f.name} » dépasse ${fmtSize(maxBytes)}.`, { kind: 'warn' }); continue; }
      const key = Date.now() + Math.random();
      setPending((l) => [...l, { key, name: f.name, pct: 0 }]);
      try {
        await uploadFile(`/api/tickets/${ticketId}/attachments`, f, (pct) => setPending((l) => l.map((p) => (p.key === key ? { ...p, pct } : p))));
        reload();
        onChanged?.();
      } catch (e) { showError(e); } finally { setPending((l) => l.filter((p) => p.key !== key)); }
    }
  };
  useImperativeHandle(ref, () => ({ addFiles: (f) => { void addFiles(f); }, pick: () => input.current?.click() }));

  const remove = async (a: Attachment) => {
    if (!(await confirm({ title: 'Retirer la pièce jointe ?', message: `« ${a.name} » sera supprimée.`, confirmLabel: 'Retirer', danger: true }))) return;
    try { await api('DELETE', `/api/attachments/${a.id}`); reload(); onChanged?.(); toast('Pièce jointe retirée.'); } catch (e) { showError(e); }
  };

  const list = data?.attachments ?? [];
  if (!editable && !list.length) return <p className="rich-vide">Aucune pièce jointe.</p>;

  return (
    <div>
      {(list.length > 0 || pending.length > 0) && (
        <ul className="pj-list">
          {list.map((a) => (
            <li key={a.id} className="pj">
              <span className="ic"><FileIcon image={a.is_image} /></span>
              <span className="nom"><b title={a.name}>{a.name}</b><span>{fmtSize(a.size)} · {a.author_name ?? 'Utilisateur supprimé'}, {fmtDate(a.created_at)}</span></span>
              <a className="icon" href={`${a.url}?download=1`} download={a.name} aria-label={`Télécharger ${a.name}`} title="Télécharger"><DownloadIcon /></a>
              {editable && canRemove(a) && (
                <button type="button" className="icon suppr supprimer" aria-label={`Retirer ${a.name}`} title="Retirer" onClick={() => { void remove(a); }}><TrashIcon /></button>
              )}
            </li>
          ))}
          {pending.map((p) => (
            <li key={p.key} className="pj" aria-live="polite">
              <span className="ic"><FileIcon image={false} /></span>
              <span className="nom"><b>{p.name}</b><span>Envoi {p.pct} %</span><span className="barre"><span style={{ width: `${p.pct}%` }} /></span></span>
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <label className={`depot${over ? ' over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void addFiles([...e.dataTransfer.files]); }}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 19V5" /><path d="M5 12l7-7 7 7" /></svg>
          <span>Glissez des fichiers ici ou <u>parcourir</u> · {fmtSize(maxBytes)} max par fichier</span>
          <input ref={input} type="file" multiple aria-label="Ajouter des pièces jointes"
            onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void addFiles(f); }} />
        </label>
      )}
    </div>
  );
}
