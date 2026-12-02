// Envoi réel des e-mails par SMTP (bibliothèque « nodemailer »).
// Activé seulement si SMTP_HOST est renseigné dans .env ; sinon les e-mails restent simulés
// (affichés dans la console et dans le menu « E-mails (dév.) »).
// Hostinger : smtp.hostinger.com, port 465 (SSL) ; en cas de souci de chiffrement, port 587 (STARTTLS).
import { createRequire } from 'node:module';

export interface Mailer {
  from: string;
  port: number;
  verify(): Promise<unknown>;
  send(mail: { to: string; subject: string; text: string }): Promise<unknown>;
}

// Partie de nodemailer utilisée ici (évite une dépendance de types supplémentaire).
interface Nodemailer {
  createTransport(options: { host: string; port: number; secure: boolean; auth: { user: string; pass: string }; connectionTimeout?: number; greetingTimeout?: number; socketTimeout?: number }): {
    verify(): Promise<unknown>;
    sendMail(mail: { from: string; to: string; subject: string; text: string }): Promise<unknown>;
  };
}

const require = createRequire(import.meta.url);

// Pourquoi l'envoi réel n'est pas actif (null = il est actif).
export function mailerDisabledReason(env: NodeJS.ProcessEnv = process.env): string | null {
  if (!env.SMTP_HOST) return 'SMTP_HOST est vide dans .env : les e-mails sont seulement simulés.';
  if (!env.SMTP_USER) return 'SMTP_USER est vide dans .env.';
  if (!env.SMTP_PASS) return 'SMTP_PASS est vide dans .env : indiquez le mot de passe de la boîte mail.';
  try { require.resolve('nodemailer'); } catch { return 'La bibliothèque nodemailer est absente : lancez « npm install ».'; }
  return null;
}

// Traduit une erreur SMTP en explication utile (codes de nodemailer et réponses du serveur).
export function explainSmtpError(e: unknown, port: number): string {
  const err = e as { code?: string; responseCode?: number; response?: string; message?: string };
  const raw = `${err.code ?? ''} ${err.responseCode ?? ''} ${err.response ?? err.message ?? ''}`.trim();
  if (err.code === 'EAUTH' || err.responseCode === 535) return `Identifiant ou mot de passe refusé par le serveur SMTP. Vérifiez SMTP_USER et SMTP_PASS (le mot de passe de la boîte mail). [${raw}]`;
  if (['ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'ECONNREFUSED', 'ECONNRESET'].includes(err.code ?? '')) {
    return `Connexion impossible au serveur SMTP sur le port ${port} (pare-feu, antivirus ou fournisseur d'accès qui bloque ce port). Essayez SMTP_PORT=${port === 465 ? 587 : 465}. [${raw}]`;
  }
  if (err.code === 'EDNS') return `Nom du serveur SMTP introuvable : vérifiez SMTP_HOST et la connexion internet. [${raw}]`;
  if (err.code === 'EENVELOPE' || (err.responseCode && err.responseCode >= 550)) return `Le serveur a refusé l'expéditeur ou le destinataire. MAIL_FROM doit être l'adresse de SMTP_USER. [${raw}]`;
  return raw || 'Erreur inconnue.';
}

export function createMailer(env: NodeJS.ProcessEnv = process.env): Mailer | null {
  if (!env.SMTP_HOST) return null;
  if (!env.SMTP_USER || !env.SMTP_PASS) {
    console.warn(`⚠️  SMTP_HOST est défini mais ${!env.SMTP_USER ? 'SMTP_USER' : 'SMTP_PASS'} est vide dans .env : e-mails non envoyés.`);
    return null;
  }
  let nodemailer: Nodemailer;
  try { nodemailer = require('nodemailer') as Nodemailer; } catch {
    console.warn('⚠️  nodemailer absent : lancez « npm install ». E-mails non envoyés.');
    return null;
  }

  const port = Number(env.SMTP_PORT || 465);
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: port === 465, // 465 = SSL direct ; 587 = STARTTLS
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000, // une erreur claire plutôt qu'une attente sans fin
  });
  const from = env.MAIL_FROM || `CapJ <${env.SMTP_USER}>`;

  return {
    from, port,
    verify: () => transport.verify(),
    send: ({ to, subject, text }) => transport.sendMail({ from, to, subject, text }),
  };
}
