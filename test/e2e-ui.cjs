// Vérification de l'interface (Playwright) : parcours P1, tableau, clavier, temps réel, mobile 360 px.
// Usage : npm run build, puis PORT=3456 npm start, puis node test/e2e-ui.cjs http://localhost:3456 <dossier-captures>
// (nécessite Playwright : npm install -D playwright && npx playwright install chromium)
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:3000';
const out = process.argv[3] || '/tmp';
(async () => {
  const browser = await chromium.launch();
  const ctxA = await browser.newContext({ viewport: { width: 1360, height: 860 }, locale: 'fr-FR' });
  const a = await ctxA.newPage();
  const errors = [];
  a.on('pageerror', (e) => errors.push(e.message));
  a.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const stamp = Date.now();
  const email = `zahir${stamp}@tala.fr`;
  // P1
  await a.goto(base + '/inscription');
  await a.fill('input[name=name]', 'Zahir');
  await a.fill('input[name=email]', email);
  await a.fill('input[name=password]', 'motdepasse1');
  // Confirmation différente : l'inscription doit être refusée côté navigateur.
  await a.fill('input[name=password_confirm]', 'autrechose');
  await a.click('button[type=submit]');
  await a.waitForSelector('text=Les deux mots de passe ne sont pas identiques.');
  console.log('confirmation différente refusée : oui');
  await a.fill('input[name=password_confirm]', 'motdepasse1');
  await a.click('button[type=submit]');
  await a.waitForURL('**/bienvenue');
  await a.waitForSelector('text=Bienvenue'); // attendre l'affichage de la page (l'URL change avant le rendu)
  await a.fill('input[name=name]', 'TALA');
  await a.click('button[type=submit]');
  await a.waitForSelector('text=Aucun projet');
  // Vérifie l'e-mail via la boîte de dév.
  const mails = await (await a.request.get(base + '/api/dev/mails')).json();
  const link = mails.mails.find((m) => m.to_email === email).body.match(/https?:\/\/\S+/)[0];
  await a.goto(base + new URL(link).pathname + new URL(link).search);
  await a.waitForSelector('text=Adresse e-mail confirmée');
  await a.click('text=Créer mon premier projet');
  await a.fill('dialog input[name=name]', 'Lancement CapJ');
  await a.fill('dialog input[name=target_date]', '2027-04-12');
  await a.selectOption('dialog select[name=template]', 'logiciel');
  await a.click('dialog button[type=submit]');
  await a.waitForURL(/\/projets\/\d+/);
  const pid = a.url().match(/projets\/(\d+)/)[1];
  await a.fill('.quickadd textarea', ['Maquette de la page d\'accueil', 'Inscription et connexion', 'Tableau Kanban', 'Paiement Stripe', 'Pages légales', 'Courbe d\'avancement', 'E-mails transactionnels', 'Tests d\'acceptation'].join('\n'));
  await a.keyboard.press('Enter');
  await a.waitForSelector('text=8 tickets ajoutés');
  // Clavier : premier ticket → colonne suivante.
  const first = a.locator('.tcard').first();
  await first.focus();
  await a.keyboard.press('Alt+ArrowRight');
  await a.waitForSelector('[data-col] >> nth=1 >> .tcard');
  // Bouton « étape suivante »
  await a.locator('.tcard .next').first().click();
  await a.waitForTimeout(400);
  // Ouvre une fiche ticket, assigne, enregistre.
  await a.locator('.tcard').nth(2).click();
  await a.waitForSelector('.ticket-panel');
  await a.click('.ticket-panel .tailles >> text=M');
  await a.click('.ticket-panel button[type=submit]');
  await a.waitForSelector('text=Ticket enregistré.');
  if ((await a.locator('.tcard.selected').count()) !== 1) throw new Error('carte sélectionnée absente');
  await a.screenshot({ path: `${out}/1-tableau.png`, fullPage: true });
  await a.keyboard.press('Escape');
  await a.waitForSelector('.ticket-panel', { state: 'detached' });

  // Second membre (temps réel) : invitation acceptée.
  await a.goto(base + '/equipe');
  await a.fill('input[name=email]', `souad${stamp}@tala.fr`);
  await a.click('text=Envoyer l\'invitation');
  await a.waitForSelector('text=Invitation envoyée');
  const m2 = await (await a.request.get(base + '/api/dev/mails')).json();
  const inv = m2.mails.find((m) => m.to_email === `souad${stamp}@tala.fr`).body.match(/https?:\/\/\S+/)[0];
  const ctxB = await browser.newContext({ viewport: { width: 360, height: 780 }, locale: 'fr-FR' });
  const b = await ctxB.newPage();
  b.on('pageerror', (e) => errors.push('B: ' + e.message));
  await b.goto(base + new URL(inv).pathname + new URL(inv).search);
  await b.click('text=Créer mon compte');
  await b.fill('input[name=name]', 'Souad');
  await b.fill('input[name=password]', 'motdepasse1');
  await b.fill('input[name=password_confirm]', 'motdepasse1');
  await b.click('button[type=submit]');
  await b.waitForSelector('text=Rejoindre l\'équipe');
  await b.click('text=Rejoindre l\'équipe');
  await b.waitForURL(/\/projets\/\d+/);
  await b.waitForSelector('.filters');
  await b.selectOption('.filters select >> nth=0', '');
  await b.waitForSelector('.tcard');
  // A ouvre le tableau ; B déplace un ticket ; A doit le voir sans recharger.
  await a.goto(base + `/projets/${pid}`);
  await a.waitForSelector('.tcard');
  const countBefore = await a.locator('[data-col] >> nth=3 >> .tcard').count();
  const tFirst = b.locator('.tcard .next').first();
  await tFirst.click(); await b.waitForTimeout(200);
  await b.locator('.tcard .next').first().click(); await b.waitForTimeout(200);
  const t0 = Date.now();
  let seen = false;
  while (Date.now() - t0 < 3000) { if (await a.locator('.avatar.online').count() >= 2) seen = true; await a.waitForTimeout(100); if (seen) break; }
  await b.screenshot({ path: `${out}/2-mobile-360.png`, fullPage: true });
  console.log('présence 2 membres vue par A :', seen);

  // Pilotage, décisions, abonnement.
  await a.click('text=Pilotage'); await a.waitForSelector('.chart svg');
  await a.screenshot({ path: `${out}/3-pilotage.png`, fullPage: true });
  await a.click('text=Décisions');
  await a.fill('input[name=text]', 'Le paiement en plusieurs fois passe en V2');
  await a.fill('textarea[name=reason]', 'Pas indispensable pour tenir le 12 avril');
  await a.click('text=Noter >> nth=-1');
  await a.waitForSelector('text=Décision notée');
  await a.screenshot({ path: `${out}/4-decisions.png`, fullPage: true });
  await a.goto(base + '/abonnement'); await a.waitForSelector('.plan');
  await a.screenshot({ path: `${out}/5-abonnement.png`, fullPage: true });
  // Thème sombre
  await a.goto(base + '/profil'); await a.selectOption('select[name=theme]', 'sombre'); await a.click('text=Enregistrer >> nth=0');
  await a.waitForTimeout(300);
  await a.goto(base + `/projets/${pid}`); await a.waitForSelector('.tcard');
  await a.screenshot({ path: `${out}/6-sombre.png` });
  // Débordement horizontal à 360 px ?
  const overflow = await b.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  console.log('débordement horizontal mobile (px) :', overflow);
  console.log('erreurs JS :', errors.length ? errors : 'aucune');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
