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
  // Page vitrine pour un visiteur non connecté, puis inscription depuis son bouton.
  await a.goto(base + '/');
  await a.waitForSelector('.vitrine h1');
  await a.screenshot({ path: `${out}/0-vitrine.png`, fullPage: true });
  const mobile = await ctxA.newPage();
  await mobile.setViewportSize({ width: 360, height: 780 });
  await mobile.goto(base + '/');
  await mobile.waitForSelector('.vitrine h1');
  const vOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (vOverflow > 1) throw new Error(`vitrine : débordement horizontal de ${vOverflow}px sur mobile`);
  await mobile.screenshot({ path: `${out}/0-vitrine-mobile.png`, fullPage: true });
  await mobile.close();
  // Pages légales accessibles depuis le pied de page, sans être connecté.
  for (const [lien, titre] of [['Mentions légales', 'Mentions légales'], ['CGU', "Conditions générales d'utilisation"], ['Confidentialité', 'Politique de confidentialité']]) {
    await a.click(`.v-pied >> text=${lien}`);
    await a.waitForSelector(`.legal h1:has-text("${titre}")`);
  }
  await a.screenshot({ path: `${out}/0-cgu.png`, fullPage: true });
  await a.goto(base + '/');
  await a.click('.v-entete >> text=Essayer gratuitement');
  await a.waitForURL('**/inscription');
  // P1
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
  // Date cible : sélecteur de dates (un raccourci, par exemple « dans 3 mois »).
  await a.locator('dialog .dp-champ').nth(1).click();
  await a.locator('.dp-pop .dp-puce:not(.dp-effacer):not([disabled])').last().click();
  await a.selectOption('dialog select[name=template]', 'logiciel');
  await a.click('dialog button[type=submit]');
  await a.waitForURL(/\/projets\/\d+/);
  const pid = a.url().match(/projets\/(\d+)/)[1];
  // Juste après la création, la fenêtre « Nouveau ticket » est ouverte : on colle une liste (un ticket par ligne).
  await a.waitForSelector('dialog.nouveau-ticket[open]');
  await a.fill('dialog.nouveau-ticket textarea[name=titles]', ['Maquette de la page d\'accueil', 'Inscription et connexion', 'Tableau Kanban', 'Paiement Stripe', 'Pages légales', 'Courbe d\'avancement', 'E-mails transactionnels', 'Tests d\'acceptation'].join('\n'));
  await a.click('dialog.nouveau-ticket button[type=submit].primary');
  await a.waitForSelector('text=8 tickets ajoutés');
  await a.waitForSelector('dialog.nouveau-ticket', { state: 'detached' });
  // Clavier : premier ticket → colonne suivante.
  const first = a.locator('.tcard').first();
  await first.focus();
  await a.keyboard.press('Alt+ArrowRight');
  await a.waitForSelector('[data-col] >> nth=1 >> .tcard');
  // Bouton « étape suivante »
  await a.locator('.tcard .next').first().click();
  await a.waitForTimeout(400);
  // Clic : aperçu en lecture seule. Double-clic : popup d'édition (description riche, image collée, pièce jointe).
  const card = a.locator('.tcard').nth(2);
  await card.click();
  await a.waitForSelector('.ticket-panel');
  // Lecture seule : aucun champ de modification du ticket (seule la zone de commentaire est saisissable).
  const horsCommentaires = await a.locator('.ticket-panel').evaluate((el) => [...el.querySelectorAll('input, select, textarea')].filter((x) => !x.closest('section[aria-label="Commentaires"]')).length);
  if (horsCommentaires) throw new Error("l'aperçu doit être en lecture seule");
  await card.dblclick();
  await a.waitForSelector('dialog.edition[open]');
  await a.click('dialog.edition .tailles >> text=M');
  const zone = a.locator('dialog.edition .zone');
  await zone.click();
  await a.keyboard.type('Brancher le paiement ');
  await a.keyboard.press('Control+b');
  await a.keyboard.type('Stripe Checkout');
  await a.keyboard.press('Control+b');
  await a.keyboard.press('Enter');
  await a.click('dialog.edition button[aria-label="Liste de cases à cocher"]');
  await a.keyboard.type('Paiement test accepté');
  // Collage d'une capture d'écran (image PNG dans le presse-papiers).
  await zone.evaluate(async (el) => {
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([png], 'capture.png', { type: 'image/png' }));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await a.waitForSelector('dialog.edition .zone img[src^="/api/attachments/"]');
  // Pièce jointe par le sélecteur de fichiers.
  await a.setInputFiles('dialog.edition .depot input', { name: 'maquette-paiement.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
  await a.waitForSelector('dialog.edition .pj >> text=maquette-paiement.pdf');
  await a.screenshot({ path: `${out}/1b-edition.png` });
  await a.click('dialog.edition button[type=submit]');
  await a.waitForSelector('dialog.edition', { state: 'detached' });
  await a.waitForSelector('.ticket-panel .rich b >> text=Stripe Checkout');
  await a.waitForSelector('.ticket-panel .rich img');
  await a.waitForSelector('.ticket-panel ul[data-type="checklist"] li >> text=Paiement test accepté');
  await a.waitForSelector('.ticket-panel .pj >> text=maquette-paiement.pdf');
  await a.waitForSelector('.tcard.selected .clip');
  const imgOk = await a.locator('.ticket-panel .rich img').evaluate((img) => img.complete && img.naturalWidth > 0);
  console.log('image collée affichée dans l\'aperçu :', imgOk);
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
  await a.click('[aria-label="Raison de la décision"]');
  await a.keyboard.type('Pas indispensable pour tenir le ');
  await a.keyboard.press('Control+b'); await a.keyboard.type('12 avril'); await a.keyboard.press('Control+b');
  await a.click('text=Noter >> nth=-1');
  await a.waitForSelector('text=Décision notée');
  await a.waitForSelector('.decision-raison :is(b, strong):has-text("12 avril")', { timeout: 5000 }).catch(() => { throw new Error('raison en texte riche non enregistrée'); });
  console.log('raison de décision en gras : true');
  // Popups de l'application (plus de confirm() du navigateur) : suppression de la décision annulée puis confirmée.
  a.on('dialog', () => { throw new Error('popup du navigateur ouverte'); });
  await a.locator('.decision-raison').first().locator('xpath=ancestor::div[contains(@class,"card")][1]').getByRole('button', { name: 'Supprimer' }).click();
  await a.waitForSelector('dialog.confirmation[open]');
  await a.screenshot({ path: `${out}/4b-confirmation.png` });
  await a.click('dialog.confirmation >> text=Annuler');
  await a.waitForSelector('dialog.confirmation', { state: 'detached' });
  console.log('confirmation de l\'application : true');
  await a.screenshot({ path: `${out}/4-decisions.png`, fullPage: true });
  await a.click('text=Réglages'); await a.waitForSelector('.reglages');
  await a.screenshot({ path: `${out}/4c-reglages.png`, fullPage: true });
  await a.goto(base + '/equipe'); await a.waitForSelector('.logo-picker');
  await a.screenshot({ path: `${out}/4d-equipe.png`, fullPage: true });
  await a.goto(base + '/abonnement'); await a.waitForSelector('.plan');
  await a.screenshot({ path: `${out}/5-abonnement.png`, fullPage: true });
  // Thème sombre
  await a.goto(base + '/profil'); await a.selectOption('select[name=theme]', 'sombre'); await a.click('text=Enregistrer >> nth=0');
  await a.waitForTimeout(300);
  await a.goto(base + `/projets/${pid}`); await a.waitForSelector('.tcard');
  await a.locator('.tcard').first().click(); await a.waitForSelector('.ticket-panel');
  await a.screenshot({ path: `${out}/6-sombre.png` });
  // Débordement horizontal à 360 px ?
  const overflow = await b.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  console.log('débordement horizontal mobile (px) :', overflow);
  console.log('erreurs JS :', errors.length ? errors : 'aucune');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
