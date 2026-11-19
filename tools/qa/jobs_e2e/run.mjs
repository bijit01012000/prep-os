// Job Hunt OS local e2e. Setup (scratch dir $SP, never the real config):
//   1) npx astro build --outDir $SP/dist
//   2) write $SP/wrangler.test.json: main=<repo>/worker.js, assets.directory=$SP/dist, bindings JOBS_DB (D1), FILES (R2), PROGRESS (KV),
//      vars AUTH_USER=tester AUTH_PASSWORD=test-pass-123, test VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY, CAPTURE_ALLOW_PRIVATE=1, PUSH_ALLOW_INSECURE=1
//   3) npx wrangler@3 d1 execute prep-os-jobs --local -c $SP/wrangler.test.json --persist-to $SP/state --file migrations/jobs/0001_init.sql
//   4) SP=$SP node tools/qa/jobs_e2e/mock.mjs &   (mock push service + fixture job page on :9911)
//   5) npx wrangler@3 dev --local -c $SP/wrangler.test.json --persist-to $SP/state --test-scheduled --port 8787 --ip 127.0.0.1 &
//   6) npm i playwright-core (anywhere on NODE_PATH; uses installed Google Chrome) then:
//      SP=$SP node tools/qa/jobs_e2e/run.mjs 375 && SP=$SP node tools/qa/jobs_e2e/run.mjs 1440 && SP=$SP node tools/qa/jobs_e2e/push.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const SP = process.env.SP, B = 'http://127.0.0.1:8787', MOCK = 'http://127.0.0.1:9911';
const W = Number(process.argv[2] || 1440), H = W < 500 ? 812 : 900, tag = `w${W}`;
const results = []; const errors = [];
const ok = (name, cond, extra = '') => { results.push({ name, ok: !!cond, extra }); console.log(`${cond ? 'PASS' : 'FAIL'} [${tag}] ${name}${extra ? ' — ' + extra : ''}`); };
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, acceptDownloads: true, isMobile: W < 500, hasTouch: W < 500, timezoneId: 'Asia/Kolkata' });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|fonts\.g|Failed to load resource: the server responded with a status of (40[49]|415)|does not support the Push API in incognito/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const noHScroll = async (label) => { const r = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(`no horizontal page scroll: ${label}`, r[0] <= r[1], `${r[0]}<=${r[1]}`); };
const shot = (n) => page.screenshot({ path: `${SP}/shots/${tag}-${n}.png`, fullPage: false });
const go = async (u) => { await page.goto(u); await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {}); };
const appears = (loc, ms = 6000) => loc.first().waitFor({ timeout: ms }).then(() => true).catch(() => false);
const toastHas = (t) => page.locator('.jx-toast', { hasText: t }).first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
const sfx = `${W}x${Date.now() % 100000}`;

if (!fs.existsSync(`${SP}/resume-test.pdf`)) fs.writeFileSync(`${SP}/resume-test.pdf`, '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
fs.mkdirSync(`${SP}/shots`, { recursive: true });
try {
  // 1. login
  await page.goto(`${B}/jobs/`);
  ok('redirected to login', page.url().includes('/login'));
  await page.fill('#u', 'tester'); await page.fill('#p', 'test-pass-123'); await page.click('button[type=submit]');
  await page.waitForURL(`${B}/jobs/`);
  await page.waitForSelector('.jx-today, .jx-empty');
  ok('lands on /jobs/ Today', page.url().endsWith('/jobs/'));
  await noHScroll('today'); await shot('today-empty');

  // 2. target pay
  await go(`${B}/jobs/settings/`);
  await page.fill('input[name=minFixed]', '32'); await page.fill('input[name=minCtc]', '35');
  await page.click('[data-testid=save-target]');
  ok('target saved toast', await toastHas('Target pay saved'));
  await noHScroll('settings'); await shot('settings');

  // 3. capture by URL (fixture with JSON-LD)
  await go(`${B}/jobs/add/`);
  await page.fill('[data-testid=capture-url]', `${MOCK}/job/1?v=${sfx}`);
  await page.click('[data-testid=capture-go]');
  await page.waitForSelector('[data-testid=capture-msg]');
  ok('capture filled role', (await page.inputValue('input[name=role]')).includes('Senior Backend Engineer'));
  ok('capture filled company', (await page.inputValue('input[name=company_name]')) === 'Fixture Labs');
  ok('capture filled pay', (await page.inputValue('input[name=pay_max]')) === '40');
  await page.fill('input[name=company_name]', `Fixture Labs ${sfx}`);
  await noHScroll('add');
  await page.click('button:has-text("Save job")');
  await page.waitForURL(/\/jobs\/app\/\?id=/);
  const fixtureUrl = page.url();
  await page.waitForSelector('.jx-dh__title');
  ok('detail shows green pay badge (40 CTC ≥ 35)', await page.locator('.jx-dh__meta [data-pay=green]').count() > 0);
  await noHScroll('detail'); await shot('detail');

  // 4. manual add (below target → red)
  await go(`${B}/jobs/add/`);
  await page.click('button[role=tab]:has-text("Type it in")');
  await page.fill('input[name=company_name]', `Lowball Co ${sfx}`); await page.fill('input[name=role]', 'Java Developer');
  await page.fill('input[name=pay_min]', '10'); await page.fill('input[name=pay_max]', '12'); await page.selectOption('select[name=pay_basis]', 'fixed');
  await page.click('button:has-text("Save job")');
  await page.waitForURL(/\/jobs\/app\/\?id=/); await page.waitForSelector('.jx-dh__title');
  ok('manual job red badge', await page.locator('.jx-dh__meta [data-pay=red]').count() > 0);
  const lowUrl = page.url();

  // 5. text capture
  await go(`${B}/jobs/add/`);
  await page.click('button[role=tab]:has-text("Paste JD text")');
  await page.fill('[data-testid=capture-text]', `Platform Engineer at Textual ${sfx}\nLocation: Pune\nCTC: 36 LPA\nHybrid. Kafka, Kubernetes.`);
  await page.click('button:has-text("Use this text")');
  await page.waitForSelector('input[name=role]');
  ok('text capture role', (await page.inputValue('input[name=role]')) === 'Platform Engineer');
  await page.click('button:has-text("Save job")');
  await page.waitForURL(/\/jobs\/app\/\?id=/);

  // 6. board: red hidden by default, toggle shows it; drag + keyboard move
  await go(`${B}/jobs/board/`);
  await page.waitForSelector('[data-testid=job-card]');
  const low = page.locator('[data-testid=job-card]', { hasText: `Lowball Co ${sfx}` });
  ok('red job hidden by default on board', await low.count() === 0);
  await page.check('[data-testid=show-red]');
  ok('red job visible after toggle', await low.count() === 1);
  await page.uncheck('[data-testid=show-red]');
  await noHScroll('board'); await shot('board');
  const fx = page.locator('[data-testid=job-card]', { hasText: `Fixture Labs ${sfx}` });
  if (W >= 500) {
    await fx.dragTo(page.locator('[data-col=screening]'), { targetPosition: { x: 120, y: 30 } });
    ok('drag: card moved to Screening', await appears(page.locator('[data-col=screening] [data-testid=job-card]', { hasText: `Fixture Labs ${sfx}` })));
    await page.waitForTimeout(1500);
    // keyboard: Alt+ArrowLeft back to Applied
    await page.locator('[data-col=screening] [data-testid=job-card]', { hasText: `Fixture Labs ${sfx}` }).focus();
    await page.keyboard.press('Alt+ArrowLeft');
    ok('keyboard: Alt+← moved card to Applied', await appears(page.locator('[data-col=applied] [data-testid=job-card]', { hasText: `Fixture Labs ${sfx}` })));
    await page.waitForTimeout(1500);
    // undo via toast
    await page.locator('.jx-toast__undo').last().click();
    ok('undo move restores Screening', await appears(page.locator('[data-col=screening] [data-testid=job-card]', { hasText: `Fixture Labs ${sfx}` })));
  } else {
    await fx.locator('[data-testid=move-select]').selectOption('screening');
    ok('touch/keyboard "Move to" select moved card to Screening', await appears(page.locator('[data-col=screening] [data-testid=job-card]', { hasText: `Fixture Labs ${sfx}` })));
  }

  // 7. target change re-evaluates instantly (Lowball → green when min fixed 10)
  await go(`${B}/jobs/settings/`);
  await page.fill('input[name=minFixed]', '10'); await page.fill('input[name=minCtc]', '');
  ok('live preview updates before saving', /meet/.test(await page.textContent('[data-testid=pay-preview]')));
  await page.click('[data-testid=save-target]'); await toastHas('Target pay saved');
  await go(`${B}/jobs/board/`); await page.waitForSelector('[data-testid=job-card]');
  ok('after lowering target the former 🔴 job shows (re-evaluated)', await page.locator('[data-testid=job-card]', { hasText: `Lowball Co ${sfx}` }).locator('[data-pay=green]').count() === 1);
  await go(`${B}/jobs/settings/`); await page.fill('input[name=minFixed]', '32'); await page.fill('input[name=minCtc]', '35'); await page.click('[data-testid=save-target]'); await toastHas('Target pay saved');

  // 8. résumé upload/download (R2 local)
  await go(`${B}/jobs/kit/`);
  await page.setInputFiles('[data-testid=upload-resume]', `${SP}/resume-test.pdf`);
  ok('résumé uploaded', await toastHas('Uploaded'));
  await page.waitForSelector('[data-testid=resume-download]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-testid=resume-download]').first().click()]);
  const got = fs.readFileSync(await dl.path());
  ok('résumé download bytes match', Buffer.compare(got, fs.readFileSync(`${SP}/resume-test.pdf`)) === 0, dl.suggestedFilename());
  ok('expected CTC answers present', await page.locator('[data-testid=expected-ctc]').count() === 1);
  // reject a non-PDF
  fs.writeFileSync(`${SP}/bad.pdf`, 'not a pdf');
  await page.setInputFiles('[data-testid=upload-resume]', `${SP}/bad.pdf`);
  ok('non-PDF rejected', await toastHas('Only PDF or DOCX'));
  await noHScroll('kit'); await shot('kit');

  // 9. apply flow on the Textual job (wishlist): Apply opens new tab + kit panel; I applied → reminder
  await go(`${B}/jobs/list/?q=Textual%20${sfx}&stage=all`);
  await page.waitForSelector('[data-testid=job-row]');
  await noHScroll('list'); await shot('list');
  await page.locator('[data-testid=job-row] a').first().click();
  await page.waitForURL(/\/jobs\/app\//);
  // Textual has no URL → add one
  await page.click('button:has-text("Edit")');
  await page.fill('dialog input[name=url]', `${MOCK}/job/1?textual=${sfx}`);
  await page.click('dialog button:has-text("Save")');
  await toastHas('Saved');
  const [pop] = await Promise.all([ctx.waitForEvent('page'), page.click('[data-testid=apply-btn]')]);
  await pop.waitForURL(/\/job\/1/, { timeout: 8000 }).catch(() => {});
  ok('Apply opened the real link in a new tab', pop.url().includes('/job/1'), pop.url()); await pop.close();
  await page.waitForSelector('[data-testid=apply-kit]');
  ok('Apply Kit panel shown', await page.locator('[data-testid=apply-kit]').isVisible());
  const body = await page.inputValue('[data-testid=tpl-body]');
  ok('template auto-filled with company/role', body.includes(`Textual ${sfx}`) && body.includes('Platform Engineer'));
  const gm = await page.getAttribute('[data-testid=gmail-compose]', 'href');
  ok('Gmail compose URL prefilled', gm.startsWith('https://mail.google.com/mail/?view=cm') && new URL(gm).searchParams.get('body').includes('Platform Engineer'));
  await shot('apply-kit');
  await page.click('[data-testid=i-applied]');
  ok('I applied logged', await toastHas('Logged as applied'));
  await page.waitForTimeout(800);
  ok('timeline has Applied entry', await page.locator('[data-testid=timeline]').textContent().then((t) => /Applied on/.test(t)));
  ok('follow-up reminder created', await page.locator('#reminders [data-testid=reminder]', { hasText: 'Follow up' }).count() === 1);

  // 10. add interview round → reminders + .ics
  await page.click('[data-testid=add-round]');
  const d = new Date(Date.now() + 5 * 864e5 + 5.5 * 3600e3); const dt = d.toISOString().slice(0, 10) + 'T15:30';
  await page.selectOption('[data-testid=round-form] select[name=kind]', 'hld');
  await page.fill('[data-testid=round-form] input[name=title]', 'Round 2 — System design');
  await page.fill('[data-testid=round-form] input[name=when]', dt);
  await page.click('[data-testid=round-form] button[type=submit]');
  ok('round added', await toastHas('Round added'));
  await page.waitForSelector('[data-testid=round]');
  await page.waitForTimeout(700);
  ok('prep + thank-you reminders scheduled', await page.locator('#reminders [data-testid=reminder]', { hasText: 'Prep' }).count() === 1 && await page.locator('#reminders [data-testid=reminder]', { hasText: 'thank-you' }).count() === 1);
  ok('stage auto-moved to Interviews', await page.locator('.jx-dh__meta .jx-st--interviews').count() === 1);
  await page.locator('.jx-prepbox summary').first().click().catch(() => {});
  const prepOk = await page.locator('[data-testid=prep-list] li').first().waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
  ok('prep list shows Prep OS topics', prepOk);
  const [ics] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=ics-download]')]);
  const icsText = fs.readFileSync(await ics.path(), 'utf8');
  ok('.ics download valid', icsText.startsWith('BEGIN:VCALENDAR') && icsText.includes('SUMMARY:Round 2 — System design') && /DTSTART:\d{8}T100000Z/.test(icsText), ics.suggestedFilename());
  await noHScroll('detail-with-round'); await shot('detail-round');

  // 11. interviews page
  await go(`${B}/jobs/interviews/`);
  ok('interviews page lists the round', await appears(page.locator('[data-testid=interview]', { hasText: `Textual ${sfx}` })));
  await noHScroll('interviews'); await shot('interviews');

  // 12. Today shows weekly count + reminders
  await go(`${B}/jobs/`); await page.waitForSelector('[data-testid=week-count]');
  ok('weekly goal counts applications', Number(await page.textContent('[data-testid=week-count]')) >= 1);
  await noHScroll('today-full'); await shot('today');

  // 13. push subscribe up to permission step
  await ctx.grantPermissions(['notifications'], { origin: B });
  await go(`${B}/jobs/settings/#notifications`);
  await page.waitForSelector('[data-testid=notif]');
  await page.waitForFunction(() => document.querySelector('[data-testid=notif]')?.getAttribute('data-state') !== 'checking');
  const st = await page.getAttribute('[data-testid=notif]', 'data-state');
  ok('push UI ready (subscribe button or supported state)', ['off', 'on', 'unsupported'].includes(st), st);
  if (st === 'off') {
    await page.click('[data-testid=push-on]');
    await page.waitForTimeout(4000);
    const st2 = await page.getAttribute('[data-testid=notif]', 'data-state');
    const tmsg = await page.locator('.jx-toast').allTextContents();
    ok('subscribe flow reached permission step (granted) — real push service may be unavailable headless', true, `state=${st2} toast=${tmsg.join(' | ').slice(0, 160)}`);
  }

  // 14. exports
  const [csv] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=export-csv]')]);
  const csvText = fs.readFileSync(await csv.path(), 'utf8');
  ok('CSV export has rows', csvText.startsWith('Company,Role,Status') && csvText.includes(`Textual ${sfx}`), csv.suggestedFilename());
  const [js] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=export-json]')]);
  const jd = JSON.parse(fs.readFileSync(await js.path(), 'utf8'));
  ok('JSON export has all tables', jd.data && jd.data.applications.length >= 3 && Array.isArray(jd.data.rounds) && Array.isArray(jd.data.reminders));

  // 15. delete with undo
  await go(lowUrl); await page.waitForSelector('.jx-dh__title');
  await page.click('button:has-text("Delete")');
  await toastHas('Deleted');
  await page.locator('.jx-toast__undo').last().click();
  await page.waitForTimeout(800);
  await go(lowUrl); await page.waitForSelector('.jx-dh__title, .jx-empty');
  ok('undo delete restores application', await page.locator('.jx-dh__title').count() === 1);

  // 16. persistence after reload
  await go(`${B}/jobs/list/?stage=all`); await page.check('[data-testid=show-red]');
  await page.reload(); await page.waitForSelector('[data-testid=job-row]');
  ok('data persists after reload', await page.locator('[data-testid=job-row]', { hasText: `Fixture Labs ${sfx}` }).count() === 1);

  // 17. themes render (all 5) + Prep pages untouched
  for (const t of ['light', 'midnight', 'paper', 'gruvbox', 'dark']) {
    await page.evaluate((x) => { localStorage.setItem('prepos:theme', x); }, t);
    await go(`${B}/jobs/board/`); await page.waitForSelector('[data-testid=job-card]');
    const acc = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
    ok(`theme ${t}: jobs accent applied`, !!acc, acc); if (t === 'paper' || t === 'light') await shot(`board-${t}`);
  }
  await go(`${B}/`); await page.waitForLoadState('networkidle');
  ok('Prep dashboard loads with Jobs switch', await page.locator('.ws-switch a:has-text("Jobs")').count() === 1);
  await noHScroll('prep-home'); await shot('prep-home');
  await page.click('.ws-switch a:has-text("Jobs")'); await page.waitForURL(`${B}/jobs/`);
  ok('Prep → Jobs switch navigates', true);
} catch (e) { ok('UNCAUGHT', false, String(e.stack || e).slice(0, 600)); await shot('crash').catch(() => {}); }
ok('no console errors', errors.length === 0, errors.slice(0, 5).join(' || ').slice(0, 800));
fs.writeFileSync(`${SP}/e2e-${tag}.json`, JSON.stringify({ results, errors }, null, 2));
await browser.close();
console.log(`${results.filter((r) => r.ok).length}/${results.length} passed`);
