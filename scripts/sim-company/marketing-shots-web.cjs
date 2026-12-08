// Marketing shot: payroll screen as the QA Sim owner. Never logs credentials.
// Usage: PORTAL_URL=http://localhost:3100 node scripts/sim-company/marketing-shots-web.cjs out.png
// Needs: `npm run sim:seed -- --history` (completed jobs), a running admin-portal, ~/.cadenza-sim/qa-sim.env,
// and `playwright` resolvable from admin-portal/node_modules.
const { chromium } = require(require('path').resolve(__dirname, '../../admin-portal/node_modules/playwright'));
const fs = require('fs');
const env = Object.fromEntries(fs.readFileSync(process.env.HOME + '/.cadenza-sim/qa-sim.env', 'utf8')
  .split('\n').filter(l => l.includes('=') && !l.startsWith('#'))
  .map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const BASE = process.env.PORTAL_URL || 'http://localhost:3100';
const OUT = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await p.goto(BASE + '/en/login', { waitUntil: 'networkidle', timeout: 120000 });
  await p.getByLabel(/email/i).fill(env.QA_SIM_OWNER_EMAIL);
  await p.getByLabel(/password/i).fill(env.QA_SIM_OWNER_PASSWORD);
  await p.getByRole('button', { name: /sign in|log in|iniciar/i }).first().click();
  await p.waitForURL(u => !u.pathname.includes('/login'), { timeout: 90000 }).catch(async e => { console.error('login stuck; page text:', (await p.evaluate(() => document.body.innerText)).slice(0,400).replace(/\n+/g,' | ')); await p.screenshot({path: '/tmp/qa-sim-web-debug.png'}); throw e; });
  await p.goto(BASE + '/en/payroll?' + (process.env.QS || 'date_from=' + (process.env.DATE_FROM || '2026-11-30') + '&date_to=' + (process.env.DATE_TO || '2026-12-06') + ''), { waitUntil: 'networkidle', timeout: 120000 });
  await p.waitForTimeout(4000);
  const email = env.QA_SIM_OWNER_EMAIL;
  console.log('email visible in DOM text:', (await p.evaluate(() => document.body.innerText)).includes(email));
  await p.screenshot({ path: OUT, fullPage: false });
  await b.close();
})().catch(e => { console.error(String(e.message || e).replace(env.QA_SIM_OWNER_PASSWORD, '<redacted>')); process.exit(1); });
