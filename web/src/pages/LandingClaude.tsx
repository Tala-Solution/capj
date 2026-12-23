// Section « Claude et ChatGPT » de la page vitrine : la connexion MCP montrée en trois scènes animées.
// Le visiteur choisit son assistant : la conversation et les étapes de connexion s'adaptent.
// À gauche une conversation, à droite le tableau qui réagit, entre les deux le lien MCP.
// Projet de démonstration de la vitrine (« Lancement du site »), sans aucune donnée réelle.
// L'animation suit une horloge (t, en ms) : tout l'affichage se déduit de la scène et de t.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useToast } from '../ui';

const ADRESSE = 'https://capj.fr/mcp';

interface Carte { id: string; titre: string; domaine: 'Produit' | 'Back' | 'Front' | 'Design' | 'Infra'; qui?: string; col: number; rang: number }
interface Scene {
  titre: string; texte: string; resume: string;
  demande: string; outil: string; reponse: string;
  // Colonne la plus à gauche visible sur mobile, où le tableau n'en montre que deux.
  vue: number;
  // Changements du tableau une fois l'outil appelé.
  ajouts?: Carte[]; change?: Partial<Carte> & { id: string }; compteurs: number[]; releve?: boolean;
}

const COLONNES = ['À faire', 'En cours', 'À tester', 'Fait'];
const COMPTEURS = [8, 2, 1, 18];
const CARTES: Carte[] = [
  { id: 'cgv', titre: 'Mentions légales et CGV', domaine: 'Produit', qui: 'ZK', col: 0, rang: 0 },
  { id: 'mails', titre: 'E-mails de commande', domaine: 'Back', qui: 'MD', col: 0, rang: 1 },
  { id: 'livraisons', titre: 'Suivi des livraisons', domaine: 'Back', qui: 'MD', col: 0, rang: 2 },
  { id: 'paiement', titre: 'Paiement en ligne', domaine: 'Back', qui: 'MD', col: 1, rang: 0 },
  { id: 'contact', titre: 'Formulaire de contact', domaine: 'Front', qui: 'SB', col: 1, rang: 1 },
  { id: 'tarifs', titre: 'Page tarifs', domaine: 'Front', qui: 'SB', col: 2, rang: 0 },
  { id: 'maquettes', titre: 'Maquettes validées', domaine: 'Design', qui: 'ZK', col: 3, rang: 0 },
  { id: 'domaine', titre: 'Nom de domaine et e-mails', domaine: 'Infra', qui: 'MD', col: 3, rang: 1 },
  { id: 'charte', titre: 'Charte graphique', domaine: 'Design', qui: 'IM', col: 3, rang: 2 },
  { id: 'hebergement', titre: 'Hébergement et certificat', domaine: 'Infra', qui: 'MD', col: 3, rang: 3 },
];
const SCENES: Scene[] = [
  {
    titre: 'Une liste devient des tickets', texte: 'Collez vos notes de réunion. Les cartes se créent, jusqu\'à 50 à la fois.',
    resume: 'On demande à l\'assistant d\'ajouter une bannière cookies, une page 404 et un plan d\'accès : trois cartes apparaissent dans la colonne À faire.',
    demande: 'Ajoute au site : bannière cookies, page 404 et plan d\'accès.', outil: 'Créer des tickets',
    reponse: 'C\'est fait. Les trois tickets sont dans «\u00a0À\u00a0faire\u00a0».', vue: 0,
    ajouts: [
      { id: 'cookies', titre: 'Bannière cookies', domaine: 'Front', col: 0, rang: 0 },
      { id: '404', titre: 'Page 404', domaine: 'Front', col: 0, rang: 1 },
      { id: 'plan', titre: 'Plan d\'accès', domaine: 'Front', col: 0, rang: 2 },
    ],
    compteurs: [11, 2, 1, 18],
  },
  {
    titre: 'Une phrase fait avancer une carte', texte: 'Colonne, responsable, cap, commentaire : vous le dites, le tableau suit.',
    resume: 'On dit à l\'assistant que le formulaire de contact est prêt : la carte passe de En cours à À tester et change de responsable.',
    demande: 'Le formulaire de contact est prêt. Passe-le à tester et confie-le à Inès.', outil: 'Modifier un ticket',
    reponse: '«\u00a0Formulaire de contact\u00a0» est dans «\u00a0À\u00a0tester\u00a0», confié à Inès.', vue: 1,
    change: { id: 'contact', col: 2, rang: 1, qui: 'IM' }, compteurs: [8, 1, 2, 18],
  },
  {
    titre: 'Une question suffit pour faire le point', texte: 'L\'assistant lit le projet et répond avec les chiffres du moment.',
    resume: 'On demande à l\'assistant où en est le site : il répond qu\'il reste 11 tickets et 42 jours.',
    demande: 'Où en est le site ?', outil: 'Consulter un projet',
    reponse: '18 tickets sur 29 sont faits, à 42 jours de la date. Il en reste 11 : 8 à faire, 2 en cours et 1 à tester.', vue: 0,
    compteurs: COMPTEURS, releve: true,
  },
];

// Les deux assistants : seuls changent le nom affiché et la marche à suivre pour connecter CapJ.
const ASSISTANTS = [
  {
    nom: 'Claude',
    ajouter: <>Ouvrez <a href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer" className="v-souligne">vos connecteurs</a>, puis ajoutez un connecteur personnalisé.</>,
    autoriser: 'Connectez-vous avec votre compte CapJ, puis cliquez sur « Autoriser ».',
    offres: null,
  },
  {
    nom: 'ChatGPT',
    ajouter: <>Sur <a href="https://chatgpt.com" target="_blank" rel="noreferrer" className="v-souligne">chatgpt.com</a>, ouvrez Plugins, cliquez sur « + », puis ajoutez un serveur MCP personnalisé, avec OAuth.</>,
    autoriser: 'Installez le plugin créé, connectez-vous avec votre compte CapJ, puis cliquez sur « Autoriser ».',
    offres: 'Pour modifier des tickets, il faut une offre ChatGPT Business, Enterprise ou Edu. Avec ChatGPT Pro, OpenAI limite les serveurs personnalisés à la lecture. Par défaut, ChatGPT vous demande de confirmer chaque modification.',
  },
];

// Repères de temps d'une scène : frappe, envoi, appel de l'outil, effet sur le tableau, réponse, fin.
const DEBUT = 500, LETTRE = 32, MOT = 70;
function reperes(s: Scene) {
  const envoi = DEBUT + s.demande.length * LETTRE + 350;
  const appel = envoi + 500, effet = appel + 850;
  const reponse = effet + (s.ajouts ? 1400 : 1000);
  return { envoi, appel, effet, reponse, fin: reponse + s.reponse.split(' ').length * MOT + 3800 };
}

const mouvementReduit = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function SectionClaude() {
  const { toast } = useToast();
  // Sans animation demandée par le système : chaque scène s'affiche terminée, et rien ne démarre seul.
  // (Réglé après le premier affichage : le HTML préparé à la compilation est le même pour tous.)
  const [ia, setIa] = useState(ASSISTANTS[0]);
  const [lecture, setLecture] = useState(true);
  const [{ n, t }, setHorloge] = useState({ n: 0, t: 0 });
  const [visible, setVisible] = useState(false);
  const plateau = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mouvementReduit()) return;
    setLecture(false);
    setHorloge({ n: 0, t: reperes(SCENES[0]).fin });
  }, []);

  useEffect(() => {
    const o = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.3 });
    if (plateau.current) o.observe(plateau.current);
    return () => o.disconnect();
  }, []);

  useEffect(() => {
    if (!lecture || !visible) return;
    let avant = performance.now();
    const h = setInterval(() => {
      const maintenant = performance.now(), ecart = Math.min(maintenant - avant, 200);
      avant = maintenant;
      setHorloge((c) => (c.t + ecart >= reperes(SCENES[c.n]).fin ? { n: (c.n + 1) % SCENES.length, t: 0 } : { n: c.n, t: c.t + ecart }));
    }, 40);
    return () => clearInterval(h);
  }, [lecture, visible]);

  const choisir = (i: number) => {
    const fige = mouvementReduit();
    setHorloge({ n: i, t: fige ? reperes(SCENES[i]).fin : 0 });
    setLecture(!fige);
  };
  const copier = async () => {
    try { await navigator.clipboard.writeText(ADRESSE); toast('Adresse copiée.'); } catch { toast('Copie impossible : sélectionnez l\'adresse.', { kind: 'err' }); }
  };

  const s = SCENES[n], r = reperes(s);
  const envoye = t >= r.envoi, fait = t >= r.effet;
  const frappe = envoye ? '' : s.demande.slice(0, Math.max(0, Math.floor((t - DEBUT) / LETTRE)));
  const reponse = s.reponse.split(' ').slice(0, Math.max(0, Math.ceil((t - r.reponse) / MOT))).join(' ');
  const flux = t >= r.appel && t < r.effet ? ' aller' : fait && t < r.reponse ? ' retour' : '';
  const compteurs = fait ? s.compteurs : COMPTEURS;
  const total = compteurs.reduce((a, b) => a + b, 0);
  // Les nouveaux tickets entrent en bas de « À faire » : la colonne défile pour les montrer (rang négatif = sorti par le haut).
  const defile = fait && s.ajouts ? s.ajouts.length : 0;
  const cartes = [
    ...CARTES.map((c) => (fait && s.change?.id === c.id ? { ...c, ...s.change } : c.col === 0 ? { ...c, rang: c.rang - defile } : c)),
    ...(s.ajouts ?? []).filter((_, i) => t >= r.effet + i * 350),
  ];

  return (
    <section id="claude" className="v-large v-section">
      <div className="v-texte v-centre">
        <h2 className="v-h2">Dites-le à Claude ou à ChatGPT, c'est sur le tableau.</h2>
        <p>CapJ se connecte à votre assistant par un connecteur MCP. Vos tickets se créent, avancent et se retrouvent depuis une simple conversation.</p>
      </div>

      <div className="c-demo">
        <div className="c-choix" role="group" aria-label="Votre assistant">
          {ASSISTANTS.map((a) => <button key={a.nom} type="button" aria-pressed={a === ia} onClick={() => setIa(a)}>{a.nom}</button>)}
        </div>
        <div className="c-plateau" ref={plateau} aria-hidden="true">
          <div className="c-fenetre c-chat">
            <div className="c-titre">Conversation avec {ia.nom}</div>
            <div className="c-fil" key={n}>
              {envoye && <p className="c-demande">{s.demande}</p>}
              {t >= r.appel && <p className={`c-outil${fait ? ' fait' : ''}`}><i />CapJ : {s.outil}</p>}
              {reponse && <p className="c-reponse">{reponse}</p>}
            </div>
            <div className="c-saisie">
              <span className={frappe ? 'c-frappe' : undefined}>{frappe || `Écrire à ${ia.nom}…`}</span>
              <b className={frappe.length === s.demande.length ? 'pret' : undefined}><svg viewBox="0 0 24 24" width="16" height="16"><path d="M12 19V5M6 11l6-6 6 6" /></svg></b>
            </div>
          </div>

          <div className={`c-lien${flux}`}><em>MCP</em><i /></div>

          <div className="c-fenetre c-tableau">
            <div className={`c-projet${s.releve && fait ? ' releve' : ''}`}>
              <span className="c-nom">Lancement du site</span>
              <span className="c-jours">J-42</span>
              <span className="c-avance"><b>{compteurs[3]} / {total} faits</b><i><i style={{ width: `${(compteurs[3] / total) * 100}%` }} /></i></span>
            </div>
            <div className="c-vue">
              <div className="c-colonnes" key={n} style={{ '--vue': s.vue } as CSSProperties}>
                {COLONNES.map((c, i) => (
                  <span key={c} className={`c-colonne c-st${i}`} style={{ '--col': i } as CSSProperties}>
                    {c} <b key={compteurs[i]} className={fait && (s.releve || compteurs[i] !== COMPTEURS[i]) ? 'change' : undefined}>{compteurs[i]}</b>
                  </span>
                ))}
                {cartes.map((c) => (
                  <div key={c.id} className={`c-place${c.rang < 0 ? ' sortie' : ''}`} style={{ '--col': c.col, '--rang': c.rang } as CSSProperties}>
                    <div className={`c-carte${c.col === 3 ? ' finie' : ''}${s.ajouts?.some((a) => a.id === c.id) ? ' neuve' : ''}${fait && s.change?.id === c.id ? ' bouge' : ''}`}>
                      <span>{c.titre}</span>
                      <div><em className={`c-dom c-dom-${c.domaine}`}>{c.domaine}</em>{c.qui && <b key={c.qui} className={`c-qui c-qui-${c.qui}`}>{c.qui}</b>}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="c-scenes">
          {SCENES.map((x, i) => (
            <button key={x.titre} type="button" className="c-scene" aria-pressed={i === n} onClick={() => choisir(i)}>
              <i aria-hidden="true"><i style={{ transform: `scaleX(${i === n ? Math.min(1, t / r.fin) : 0})` }} /></i>
              <b>{x.titre}</b><span>{x.texte}</span><span className="sr-only">{x.resume}</span>
            </button>
          ))}
        </div>
        <button type="button" className="c-pause" onClick={() => setLecture(!lecture)}>
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d={lecture ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z'} /></svg>
          {lecture ? 'Mettre l\'animation en pause' : 'Lire l\'animation'}
        </button>
      </div>

      <div className="c-brancher">
        <h3>Trois étapes pour connecter {ia.nom}</h3>
        <ol>
          <li><b>Copiez l'adresse du connecteur.</b>
            <span className="c-adresse"><code>{ADRESSE}</code><button type="button" onClick={copier} aria-label="Copier l'adresse du connecteur">Copier</button></span>
          </li>
          <li><b>Ajoutez-la dans {ia.nom}.</b>
            <span>{ia.ajouter}</span>
          </li>
          <li><b>Autorisez l'accès.</b>
            <span>{ia.autoriser}</span>
          </li>
        </ol>
        {ia.offres && <p>{ia.offres}</p>}
        <p>{ia.nom} agit avec votre compte et vos droits, rien de plus. Vous coupez l'accès quand vous voulez, dans « Mon profil ».</p>
      </div>
    </section>
  );
}
