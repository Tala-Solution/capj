// Description des tickets en texte riche : nettoyage du HTML, affichage (aperçu) et éditeur (popup d'édition).
// L'éditeur s'appuie sur contentEditable et les commandes d'édition du navigateur : aucune dépendance lourde.
// Tout HTML est nettoyé par DOMPurify avant d'être affiché ou enregistré (liste blanche de balises et d'attributs).
import DOMPurify from 'dompurify';
import { useEffect, useImperativeHandle, useRef, useState, type ClipboardEvent, type DragEvent, type MouseEvent, type ReactNode, type Ref } from 'react';
import { useDialogs, useToast } from '../../ui';

// ---------- Nettoyage ----------
const ALLOWED_TAGS = ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code',
  'a', 'img', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'div', 'span', 'hr'];
const ALLOWED_ATTR = ['href', 'src', 'alt', 'title', 'data-type', 'data-checked', 'colspan', 'rowspan'];
// Seules les images stockées dans CapJ sont gardées (pas de chargement d'images d'autres sites).
const isOwnImage = (src: string) => /^\/api\/attachments\/\d+$/.test(src);

let hooked = false;
function setupHooks() {
  if (hooked) return;
  hooked = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'IMG' && !isOwnImage(node.getAttribute('src') || '')) node.remove();
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') || '';
      if (!/^(https?:|mailto:)/i.test(href)) node.removeAttribute('href');
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
  });
}
export function sanitize(html: string): string {
  setupHooks();
  return DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR: [...ALLOWED_ATTR, 'target', 'rel'], ALLOW_DATA_ATTR: false });
}
export const isEmptyHtml = (html: string) => !html || sanitize(html).replace(/<p>(\s|<br\s*\/?>|&nbsp;)*<\/p>/gi, '').trim() === '';

// ---------- Affichage (lecture seule) ----------
export function RichView({ html, empty = 'Aucune description.' }: { html: string; empty?: string }) {
  if (isEmptyHtml(html)) return <p className="rich-vide">{empty}</p>;
  return <div className="rich" dangerouslySetInnerHTML={{ __html: sanitize(html) }} />;
}

// ---------- Icônes de la barre d'outils (traits simples) ----------
const P = (d: string) => <path d={d} />;
const ICONS: Record<string, ReactNode> = {
  undo: <>{P('M9 14L4 9l5-5')}{P('M4 9h11a5 5 0 0 1 0 10h-3')}</>,
  redo: <>{P('M15 14l5-5-5-5')}{P('M20 9H9a5 5 0 0 0 0 10h3')}</>,
  ul: <>{P('M9 6h11M9 12h11M9 18h11')}<circle cx="4" cy="6" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="18" r="1" /></>,
  ol: <>{P('M10 6h11M10 12h11M10 18h11')}{P('M4 6h1v4M4 10h2')}{P('M4 14h2l-2 4h2')}</>,
  check: <><rect x="3" y="4" width="6" height="6" rx="1" />{P('M4.5 7l1 1 2-2')}{P('M13 7h8')}<rect x="3" y="14" width="6" height="6" rx="1" />{P('M13 17h8')}</>,
  quote: <>{P('M6 17h4l2-4V7H6v6h3z')}{P('M14 17h4l2-4V7h-6v6h3z')}</>,
  code: <>{P('M16 18l6-6-6-6')}{P('M8 6l-6 6 6 6')}</>,
  link: <>{P('M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7')}{P('M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7')}</>,
  table: <><rect x="3" y="4" width="18" height="16" rx="2" />{P('M3 10h18M3 15h18M9 4v16')}</>,
  img: <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" />{P('M21 15l-5-5L5 21')}</>,
  clip: P('M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9'),
};
export const Icon = ({ name, size = 16 }: { name: keyof typeof ICONS | string; size?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ICONS[name]}</svg>
);

// ---------- Éditeur ----------
export interface RichEditorHandle { getHTML(): string; isDirty(): boolean; focus(): void; clear(): void }
interface EditorProps {
  initial: string;
  label: string;
  uploadImage?: (file: File) => Promise<string>; // renvoie l'adresse de l'image enregistrée (absent : pas d'images)
  placeholder?: string;
  minimal?: boolean;                            // barre d'outils réduite (pas de titres, tableau, code)
  onAttachFiles?: (files: File[]) => void;      // fichiers non-images déposés, ou bouton « Joindre un fichier »
  onPickAttachment?: () => void;
  onSubmitShortcut?: () => void;                // Ctrl + Entrée
  ref?: Ref<RichEditorHandle>;
}

type FormatState = { bold: boolean; italic: boolean; underline: boolean; strike: boolean; block: string };
const NO_FORMAT: FormatState = { bold: false, italic: false, underline: false, strike: false, block: 'p' };

export function RichEditor({ initial, label, uploadImage, placeholder = "Contexte, critères de fin, captures d'écran…", minimal = false, onAttachFiles, onPickAttachment, onSubmitShortcut, ref }: EditorProps) {
  const zone = useRef<HTMLDivElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const savedRange = useRef<Range | null>(null);
  const initialClean = useRef(sanitize(initial));
  const [fmt, setFmt] = useState<FormatState>(NO_FORMAT);
  const { toast, showError } = useToast();
  const { ask } = useDialogs();

  // Contenu posé une seule fois : React ne gère pas l'intérieur de la zone éditable.
  useEffect(() => {
    if (zone.current) zone.current.innerHTML = initialClean.current;
    document.execCommand('defaultParagraphSeparator', false, 'p');
  }, []);

  useImperativeHandle(ref, () => ({
    getHTML: () => {
      const html = sanitize(zone.current?.innerHTML ?? '');
      return isEmptyHtml(html) ? '' : html;
    },
    isDirty: () => sanitize(zone.current?.innerHTML ?? '') !== initialClean.current,
    focus: () => zone.current?.focus(),
    clear: () => { if (zone.current) zone.current.innerHTML = ''; initialClean.current = ''; },
  }), []);

  // État des boutons (gras actif, titre…) selon la position du curseur.
  useEffect(() => {
    const update = () => {
      const sel = document.getSelection();
      if (!zone.current || !sel || !sel.anchorNode || !zone.current.contains(sel.anchorNode)) return;
      savedRange.current = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
      setFmt({
        bold: document.queryCommandState('bold'), italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'), strike: document.queryCommandState('strikeThrough'),
        block: String(document.queryCommandValue('formatBlock') || 'p').toLowerCase().replace(/[<>]/g, ''),
      });
    };
    document.addEventListener('selectionchange', update);
    return () => document.removeEventListener('selectionchange', update);
  }, []);

  const restoreSelection = () => {
    zone.current?.focus();
    const sel = document.getSelection();
    if (savedRange.current && sel) { sel.removeAllRanges(); sel.addRange(savedRange.current); }
  };
  const exec = (cmd: string, value?: string) => { restoreSelection(); document.execCommand(cmd, false, value); };

  // Liste de cases à cocher : une liste à puces marquée data-type="checklist".
  const toggleChecklist = () => {
    restoreSelection();
    const sel = document.getSelection();
    const inList = sel?.anchorNode && (sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode.parentElement)?.closest('ul');
    if (inList && inList.getAttribute('data-type') === 'checklist') { document.execCommand('insertUnorderedList'); return; }
    if (!inList) document.execCommand('insertUnorderedList');
    const node = document.getSelection()?.anchorNode;
    const ul = node && (node instanceof Element ? node : node.parentElement)?.closest('ul');
    if (ul && zone.current?.contains(ul)) {
      ul.setAttribute('data-type', 'checklist');
      ul.querySelectorAll(':scope > li').forEach((li) => { if (!li.hasAttribute('data-checked')) li.setAttribute('data-checked', 'false'); });
    }
  };

  const addLink = async () => {
    const url = await ask({ title: 'Ajouter un lien', label: 'Adresse du lien', placeholder: 'https://…', type: 'url', confirmLabel: 'Ajouter' });
    if (!url) return;
    if (!/^(https?:\/\/|mailto:)/i.test(url.trim())) { toast('Le lien doit commencer par https:// ou mailto:', { kind: 'warn' }); return; }
    exec('createLink', url.trim());
  };

  const insertTable = () => {
    const cell = '<td><br></td>';
    const row = `<tr>${cell.repeat(3)}</tr>`;
    exec('insertHTML', `<table><tbody>${row.repeat(3)}</tbody></table><p><br></p>`);
  };

  // Images : envoyées au serveur (pièce jointe « collée »), puis insérées à l'endroit du curseur.
  const insertImages = async (files: File[]) => {
    if (!uploadImage) { toast('Les images ne sont pas acceptées ici.', { kind: 'warn' }); return; }
    const range = savedRange.current?.cloneRange() ?? null;
    for (const f of files) {
      try {
        toast(`Envoi de l'image ${f.name || ''}…`);
        const url = await uploadImage(f);
        savedRange.current = range;
        exec('insertImage', url);
        const sel = document.getSelection();
        savedRange.current = sel?.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
      } catch (e) { showError(e); }
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const files = [...e.clipboardData.files];
    const images = files.filter((f) => f.type.startsWith('image/'));
    if (images.length) { e.preventDefault(); void insertImages(images); return; }
    const html = e.clipboardData.getData('text/html');
    if (html) { e.preventDefault(); document.execCommand('insertHTML', false, sanitize(html)); }
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    const files = [...e.dataTransfer.files];
    if (!files.length) return;
    e.preventDefault();
    // Curseur placé à l'endroit du dépôt quand le navigateur le permet.
    const caret = (document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null }).caretRangeFromPoint?.(e.clientX, e.clientY);
    if (caret) savedRange.current = caret;
    const images = files.filter((f) => f.type.startsWith('image/'));
    const others = files.filter((f) => !f.type.startsWith('image/'));
    if (images.length) void insertImages(images);
    if (others.length) onAttachFiles?.(others);
  };
  // Clic sur la case d'un élément de liste à cocher : coche / décoche.
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const li = (e.target as HTMLElement).closest('li');
    if (!li || li.parentElement?.getAttribute('data-type') !== 'checklist') return;
    if (e.clientX - li.getBoundingClientRect().left > 22) return;
    li.setAttribute('data-checked', li.getAttribute('data-checked') === 'true' ? 'false' : 'true');
  };

  // Bouton de barre d'outils : onMouseDown empêche de perdre la sélection dans le texte.
  const tool = (label2: string, action: () => void, content: ReactNode, pressed?: boolean) => (
    <button type="button" aria-label={label2} title={label2} aria-pressed={pressed === undefined ? undefined : pressed}
      onMouseDown={(e) => e.preventDefault()} onClick={action}>{content}</button>
  );
  const sep = <span className="sep" aria-hidden="true" />;
  const blockValue = ['h2', 'h3', 'blockquote', 'pre'].includes(fmt.block) ? fmt.block : 'p';

  return (
    <div className={`editeur${minimal ? " editeur-compact" : ""}`}>
      <div className="outils" role="toolbar" aria-label={`Mise en forme : ${label}`}>
        {tool('Annuler', () => exec('undo'), <Icon name="undo" />)}
        {tool('Rétablir', () => exec('redo'), <Icon name="redo" />)}
        {sep}
        {!minimal && <select aria-label="Style de paragraphe" value={blockValue} onChange={(e) => exec('formatBlock', `<${e.target.value}>`)}>
          <option value="p">Paragraphe</option>
          <option value="h2">Titre</option>
          <option value="h3">Sous-titre</option>
          <option value="blockquote">Citation</option>
          <option value="pre">Code</option>
        </select>}
        {!minimal && sep}
        {tool('Gras (Ctrl+B)', () => exec('bold'), <b>B</b>, fmt.bold)}
        {tool('Italique (Ctrl+I)', () => exec('italic'), <i>I</i>, fmt.italic)}
        {tool('Souligné (Ctrl+U)', () => exec('underline'), <u>U</u>, fmt.underline)}
        {tool('Barré', () => exec('strikeThrough'), <s>S</s>, fmt.strike)}
        {sep}
        {tool('Liste à puces', () => exec('insertUnorderedList'), <Icon name="ul" />)}
        {tool('Liste numérotée', () => exec('insertOrderedList'), <Icon name="ol" />)}
        {tool('Liste de cases à cocher', toggleChecklist, <Icon name="check" />)}
        {sep}
        {tool('Citation', () => exec('formatBlock', '<blockquote>'), <Icon name="quote" />)}
        {!minimal && tool('Bloc de code', () => exec('formatBlock', '<pre>'), <Icon name="code" />)}
        {tool('Lien', () => { void addLink(); }, <Icon name="link" />)}
        {!minimal && tool('Tableau', insertTable, <Icon name="table" />)}
        {(uploadImage || onPickAttachment) && sep}
        {uploadImage && tool('Insérer une image', () => imageInput.current?.click(), <Icon name="img" />)}
        {onPickAttachment && tool('Joindre un fichier', onPickAttachment, <Icon name="clip" />)}
        <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden multiple
          onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void insertImages(f); }} />
      </div>
      <div ref={zone} className="zone rich" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={label}
        data-placeholder={placeholder} spellCheck
        onPaste={onPaste} onDrop={onDrop} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
        onClick={onClick}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onSubmitShortcut?.(); } }} />
      {uploadImage && <p className="pied"><Icon name="img" size={14} />Collez une capture d'écran (Ctrl+V) ou glissez une image directement dans le texte.</p>}
    </div>
  );
}
