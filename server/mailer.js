// Envoi réel des e-mails par SMTP (bibliothèque « nodemailer »).
// Activé seulement si SMTP_HOST est renseigné dans .env ; sinon les e-mails restent simulés
// (affichés dans la console et dans le menu « E-mails (dév.) »).
// Hostinger : smtp.hostinger.com, port 465 (SSL) ; en cas de souci de chiffrement, port 587 (STARTTLS).
'use strict';

function createMailer(env = process.env) {
  if (!env.SMTP_HOST) return null;
  if (!env.SMTP_USER || !env.SMTP_PASS) {
    console.warn('⚠️  SMTP_HOST est défini mais SMTP_USER ou SMTP_PASS est vide : e-mails non envoyés.');
    return null;
  }
  let nodemailer;
  try { nodemailer = require('nodemailer'); }
  catch { console.warn('⚠️  nodemailer absent : lancez « npm install ». E-mails non envoyés.'); return null; }

  const port = Number(env.SMTP_PORT || 465);
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: port === 465,          // 465 = SSL direct ; 587 = STARTTLS
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  });
  const from = env.MAIL_FROM || `CapJ <${env.SMTP_USER}>`;

  return {
    from,
    verify: () => transport.verify(),
    send: ({ to, subject, text }) => transport.sendMail({ from, to, subject, text }),
  };
}

module.exports = { createMailer };
