// Choix du logo de l'organisation : zone de dépôt (glisser-déposer ou parcourir), recherche sur le site
// de la société, aperçu et retrait. Le logo choisi est rendu en data URL (PNG, JPEG, SVG ou WebP, 200 Ko max.).
import { useRef, useState, type DragEvent } from 'react';
import { api } from './api';
import { Button, useToast } from './ui';

const TYPES = ['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp'];
const MAX = 200_000;

const readAsDataUrl = (file: File) => new Promise<string>((res, rej) => {
  const rd = new FileReader();
  rd.onload = () => res(String(rd.result));
  rd.onerror = () => rej(new Error('Lecture du fichier impossible.'));
  rd.readAsDataURL(file);
});

export function LogoPicker({ value, onChange, disabled }: { value: string | null; onChange: (logo: string | null) => void; disabled?: boolean }) {
  const { showError } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [site, setSite] = useState('');
  const [searching, setSearching] = useState(false);
  const [found, setFound] = useState<{ logo: string; source: string }[] | null>(null);

  const takeFile = async (file?: File) => {
    if (!file) return;
    if (!TYPES.includes(file.type)) { showError(new Error('Format non accepté : PNG, JPEG, SVG ou WebP.')); return; }
    if (file.size > MAX) { showError(new Error(`Image trop lourde (${Math.round(file.size / 1000)} Ko) : 200 Ko maximum.`)); return; }
    try { onChange(await readAsDataUrl(file)); setFound(null); } catch (e) { showError(e); }
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); if (!disabled) void takeFile(e.dataTransfer.files[0]); };

  const search = async () => {
    if (!site.trim()) return;
    setSearching(true);
    setFound(null);
    try { setFound((await api<{ logos: { logo: string; source: string }[] }>('POST', '/api/org/logo/lookup', { url: site })).logos); }
    catch (e) { showError(e); } finally { setSearching(false); }
  };

  return (
    <div className="logo-picker">
      <div className="logo-haut">
        <div className="logo-apercu" aria-live="polite">
          {value ? <img src={value} alt="Logo choisi" /> : <span className="small muted">Aucun logo</span>}
        </div>
        <div
          className={`logo-depot${over ? ' survol' : ''}${disabled ? ' inactif' : ''}`}
          onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}>
          <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4" /><path d="M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
          <p><b>Glissez votre logo ici</b> ou{' '}
            <button type="button" className="lien" disabled={disabled} onClick={() => input.current?.click()}>parcourez vos fichiers</button></p>
          <p className="small muted">PNG, JPEG, SVG ou WebP · 200 Ko maximum</p>
          <input ref={input} type="file" accept={TYPES.join(',')} hidden onChange={(e) => { void takeFile(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      </div>

      <div className="logo-site">
        <label htmlFor="logo-site">Ou trouvez-le sur le site de votre société</label>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <input id="logo-site" type="url" inputMode="url" placeholder="https://votre-societe.fr" value={site} disabled={disabled}
            onChange={(e) => setSite(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void search(); } }} />
          <Button disabled={disabled || searching || !site.trim()} onClick={() => { void search(); }}>{searching ? 'Recherche…' : 'Chercher'}</Button>
        </div>
        {found && (
          <div className="logo-trouves" role="group" aria-label="Logos trouvés sur le site">
            {found.map((f, i) => (
              <button key={i} type="button" className={`logo-choix${value === f.logo ? ' choisi' : ''}`} aria-pressed={value === f.logo}
                title={f.source} onClick={() => onChange(f.logo)}>
                <img src={f.logo} alt={`${f.source} (proposition ${i + 1})`} />
                <span className="small muted">{f.source}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {value && !disabled && <button type="button" className="lien-danger small" onClick={() => onChange(null)}>Retirer le logo</button>}
    </div>
  );
}
