// Envoi réel des e-mails par SMTP (bibliothèque « nodemailer »).
// Activé seulement si SMTP_HOST est renseigné dans .env ; sinon les e-mails restent simulés
// (affichés dans la console et dans le menu « E-mails (dév.) »).
// Hostinger : smtp.hostinger.com, port 465 (SSL) ; en cas de souci de chiffrement, port 587 (STARTTLS).
import { createRequire } from 'node:module';

export interface Mailer {
  from: string;
  verify(): Promise<unknown>;
  send(mail: { to: string; subject: string; text: string }): Promise<unknown>;
}

// Partie de nodemailer utilisée ici (évite une dépendance de types supplémentaire).
interface Nodemailer {
  createTransport(options: { host: string; port: number; secure: boolean; auth: { user: string; pass: string } }): {
    verify(): Promise<unknown>;
    sendMail(mail: { from: string; to: string; subject: string; text: string }): Promise<unknown>;
  };
}

const require = createRequire(import.meta.url);

export function createMailer(env: NodeJS.ProcessEnv = process.env): Mailer | null {
  if (!env.SMTP_HOST) return null;
  if (!env.SMTP_USER || !env.SMTP_PASS) {
    console.warn('⚠️  SMTP_HOST est défini mais SMTP_USER ou SMTP_PASS est vide : e-mails non envoyés.');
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
  });
  const from = env.MAIL_FROM || `CapJ <${env.SMTP_USER}>`;

  return {
    from,
    verify: () => transport.verify(),
    send: ({ to, subject, text }) => transport.sendMail({ from, to, subject, text }),
  };
}
