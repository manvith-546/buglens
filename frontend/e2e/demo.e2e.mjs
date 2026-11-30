// End-to-end click test: signs in, creates accounts, and presses every main button on every page of the demo build.
//
//   cd frontend
//   npm install --no-save playwright && npx playwright install chromium
//   npm run dev:demo                      # in one terminal
//   node e2e/demo.e2e.mjs [width] [height] # in another (BASE_URL defaults to http://localhost:5173)
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const W = Number(process.argv[2] || 1366);
const H = Number(process.argv[3] || 820);
const MOBILE = W < 860;
const BASE_URL = process.env.BASE_URL || 'http://localhost:5173';
const SHOTS = fileURLToPath(new URL('./shots/', import.meta.url));
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
const problems = [];
const consoleErrors = [];
page.on('console', (m) => {
  if (m.type() === 'error' && !/fonts\.g|ERR_FAILED|Failed to load resource/.test(m.text())) consoleErrors.push(m.text());
});
page.on('pageerror', (e) => consoleErrors.push(`PAGEERROR ${e.message}`));
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());

await page.goto(BASE_URL);
const f = page;
const T = 5000;
let passed = 0;

async function step(name, fn) {
  const before = consoleErrors.length;
  try {
    await fn();
    if (consoleErrors.length > before) throw new Error(`console: ${consoleErrors.slice(before).join(' | ')}`);
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (e) {
    problems.push(`${name}: ${e.message.split('\n')[0]}`);
    console.log(`  FAIL ${name}: ${e.message.split('\n')[0]}`);
    await page.screenshot({ path: `${SHOTS}fail-${problems.length}.png` }).catch(() => {});
    // Leave no dialog open, so one failure does not cascade into the next steps.
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('Escape').catch(() => {});
    await wait(300);
  }
}
const see = (text, opts = {}) => f.getByText(text, opts).first().waitFor({ timeout: T });
const heading = (text) => f.getByRole('heading', { name: text }).first().waitFor({ timeout: T });
const btn = (name, opts = {}) => f.getByRole('button', { name, ...opts }).first();
function wait(ms) {
  return page.waitForTimeout(ms);
}
async function nav(label) {
  if (MOBILE) {
    await btn('Open navigation').click({ timeout: T });
    await wait(300);
  }
  await f.locator('.sidebar').getByRole('link', { name: label, exact: false }).first().click({ timeout: T });
  await wait(500);
}

console.log(`\n=== ${W}x${H} ===`);
const inApp = () => f.locator('.sidebar .nav').first().waitFor({ timeout: T });
async function signOut() {
  if (MOBILE) {
    await btn('Open navigation').click({ timeout: T });
    await wait(300);
  }
  await btn('Sign out').click({ timeout: T });
  await f.locator('#email').waitFor({ timeout: T });
}

await step('app opens on the sign-in page', async () => {
  await f.locator('#email').waitFor({ timeout: 10000 });
  await see('Open the sample workspace');
});
await step('wrong password is refused with a clear message', async () => {
  await f.locator('#email').fill('asha@northwind.dev');
  await f.locator('#password').fill('wrongpass');
  await f.locator('form .btn--primary').click({ timeout: T });
  await see('Email or password is incorrect.');
});
await step('sample account signs in with its password', async () => {
  await f.locator('#password').fill('demo1234');
  await f.locator('form .btn--primary').click({ timeout: T });
  await f.locator('.cluster').first().waitFor({ timeout: T });
});
await step('dashboard: getting-started checklist and recent work', async () => {
  await see('Get to know BugLens');
  await see('Recent work');
  await f.locator('.list__item').first().waitFor({ timeout: T });
});

// ---------------------------------------------------------------- navigation
for (const [label, h] of [
  ['Projects', 'Projects'],
  ['History', 'History'],
  ['Error explainer', 'Error explainer'],
  ['GitHub', 'GitHub repositories'],
  ['Settings', 'Settings'],
  ['Dashboard', /Good (morning|afternoon|evening)|Working late|Dashboard|Welcome/],
]) {
  await step(`sidebar → ${label}`, async () => {
    await nav(label);
    await heading(h);
  });
}

// ---------------------------------------------------------------- command palette
await step('command palette opens with Ctrl+K and goes to History', async () => {
  await f.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await f.locator('body').press('Control+k');
  await f.getByRole('dialog').first().waitFor({ timeout: T });
  await f.locator('.palette input, [role="dialog"] input').first().fill('History');
  await wait(200);
  await f.locator('.palette input, [role="dialog"] input').first().press('Enter');
  await heading('History');
});

// ---------------------------------------------------------------- accounts and privacy
await step('sign out shows the sign-in page', async () => {
  await signOut();
});
await step('show/hide password toggle', async () => {
  await f.locator('#password').fill('secret123');
  await btn('Show password').click({ timeout: T });
  if ((await f.locator('#password').getAttribute('type')) !== 'text') throw new Error('password not shown');
  await btn('Hide password').click({ timeout: T });
});
await step('unknown email is refused', async () => {
  await f.locator('#email').fill('nobody@example.com');
  await f.locator('#password').fill('secret123');
  await f.locator('form .btn--primary').click({ timeout: T });
  await see('Email or password is incorrect.');
});
await step('create an account: short password is refused', async () => {
  await f.getByRole('link', { name: 'Create an account' }).click({ timeout: T });
  await f.locator('#name').fill('Manvith');
  await f.locator('#email').fill('manvith@example.com');
  await f.locator('#password').fill('short');
  await f.locator('form .btn--primary').click({ timeout: T });
  await see('Use at least 8 characters for the password');
});
await step('create an account: new workspace is empty and private', async () => {
  await f.locator('#password').fill('secret1234');
  await f.locator('form .btn--primary').click({ timeout: T });
  await inApp();
  await see('Add your first project');
  await nav('History');
  await see('Your history is empty');
  await see('Private to Manvith');
});
await step('new account: explain an error, it appears in my history', async () => {
  await nav('Error explainer');
  await f.locator('.sample-btn').first().click({ timeout: T });
  await f.locator('.diagnosis, .md').first().waitFor({ timeout: 10000 });
  await nav('History');
  await f.locator('.h-item').first().waitFor({ timeout: T });
  if ((await f.locator('.h-item').count()) !== 1) throw new Error('expected exactly one history entry');
});
await step('new account: add a project', async () => {
  await nav('Projects');
  await btn('Import from GitHub').click({ timeout: T });
  await f.locator('[role="dialog"] input').first().fill('manvith-546/buglens');
  await f.locator('[role="dialog"] .btn--primary').click({ timeout: T });
  await f.locator('.tabs').first().waitFor({ timeout: 12000 });
  await f.locator('.ws-head .btn--ap').first().click({ timeout: T });
  await see(/Analysis complete|analy[sz]ed/i);
});
await step('switch back to the sample account: its history, not mine', async () => {
  await signOut();
  await f.locator('#email').fill('asha@northwind.dev');
  await f.locator('#password').fill('demo1234');
  await f.locator('#password').press('Enter');
  await f.locator('.cluster').first().waitFor({ timeout: T });
  await nav('History');
  await f.locator('.h-item').first().waitFor({ timeout: T });
  if (await f.getByText('manvith-546/buglens').count()) throw new Error('sample account can see the other account');
  await nav('Projects');
  if (await f.getByText('buglens', { exact: true }).count()) throw new Error('project leaked between accounts');
});
await step('sign back in as the new account keeps its work', async () => {
  await signOut();
  await f.locator('#email').fill('manvith@example.com');
  await f.locator('#password').fill('secret1234');
  await f.locator('#password').press('Enter');
  await inApp();
  await nav('History');
  await f.locator('.h-item').nth(1).waitFor({ timeout: T });
});
await step('duplicate account is refused', async () => {
  await signOut();
  await f.getByRole('link', { name: 'Create an account' }).click({ timeout: T });
  await f.locator('#name').fill('Someone');
  await f.locator('#email').fill('MANVITH@example.com');
  await f.locator('#password').fill('anything12');
  await f.locator('form .btn--primary').click({ timeout: T });
  await see('An account with this email already exists');
  await f.getByRole('link', { name: 'Sign in' }).click({ timeout: T });
});
await step('Open the sample workspace button', async () => {
  await btn('Open the sample workspace').click({ timeout: T });
  await f.locator('.cluster').first().waitFor({ timeout: T });
});

// ---------------------------------------------------------------- projects
await step('projects: filter and sort', async () => {
  await nav('Projects');
  await f.getByLabel('Filter projects').fill('pay');
  await wait(300);
  await see('payments-api');
  await f.getByLabel('Filter projects').fill('');
  await f.getByLabel('Sort projects').selectOption({ index: 1 });
});
await step('new project: GitHub import creates a project', async () => {
  await btn('Import from GitHub').click({ timeout: T });
  await f.getByRole('dialog').waitFor({ timeout: T });
  await f.locator('[role="dialog"] input').first().fill('vercel/swr');
  await f.locator('[role="dialog"] .btn--primary').click({ timeout: T });
  await f.locator('.ws-head, .tabs').first().waitFor({ timeout: 12000 });
});
await step('new project: zip upload creates a project', async () => {
  await nav('Projects');
  await btn('New project').click({ timeout: T });
  await f.locator('[role="dialog"] input[type="file"]').setInputFiles({ name: 'my-app.zip', mimeType: 'application/zip', buffer: Buffer.from('PK\x03\x04demo') });
  await f.locator('[role="dialog"] .btn--primary').click({ timeout: T });
  await f.locator('.ws-head, .tabs').first().waitFor({ timeout: 12000 });
});

// ---------------------------------------------------------------- workspace
await step('open payments-api overview', async () => {
  await nav('Projects');
  await f.locator('.project-card', { hasText: 'payments-api' }).first().click({ timeout: T });
  await f.locator('.tabs').waitFor({ timeout: T });
});
await step('re-run analysis', async () => {
  await f.locator('.ws-head .btn--ap').first().click({ timeout: T });
  await see(/Analysis complete|analy[sz]ed/i);
});
for (const tab of ['Code', 'Findings', 'Docs', 'Ask BugLens', 'Overview']) {
  await step(`workspace tab → ${tab}`, async () => {
    await f.getByRole('tab', { name: new RegExp(tab) }).first().click({ timeout: T });
    await wait(600);
  });
}
await step('code: open a file from the tree', async () => {
  await f.getByRole('tab', { name: /Code/ }).first().click({ timeout: T });
  await f.locator('.code-head').first().waitFor({ timeout: T });
});
for (const action of ['Find bugs', 'Review', 'Write tests', 'Write docs']) {
  await step(`copilot: ${action}`, async () => {
    await f.locator('.copilot__action', { hasText: action }).first().click({ timeout: T });
    await f.locator('.copilot .fade-in').first().waitFor({ timeout: 10000 });
  });
}
await step('copy button gives feedback', async () => {
  await f.locator('.copilot').getByRole('button', { name: /Copy/ }).first().click({ timeout: T });
  await f.getByText(/Copied|Select the text/).first().waitFor({ timeout: T });
});
await step('Fix it → apply → undo', async () => {
  await f.locator('.btn--glow', { hasText: 'Fix it' }).first().click({ timeout: T });
  await f.locator('.diff').first().waitFor({ timeout: 10000 });
  await btn('Unified').click({ timeout: T });
  await btn('Side by side').click({ timeout: T });
  await f.locator('.change').first().click({ timeout: T });
  await btn('Apply to project').click({ timeout: T });
  await see('Saved to the project');
  await f.locator('.applied-banner').getByRole('button', { name: 'Undo' }).click({ timeout: T });
  await see('Restored the previous version');
  await btn('Close').click({ timeout: T });
});
await step('Fix it: download button responds', async () => {
  await f.locator('.btn--glow', { hasText: 'Fix it' }).first().click({ timeout: T });
  await f.locator('.diff').first().waitFor({ timeout: 10000 });
  await btn('Download').click({ timeout: T });
  await wait(600);
  await f.locator('.sheet').getByRole('button', { name: /Copy/ }).click({ timeout: T });
  await f.getByText(/Copied|Select the text/).first().waitFor({ timeout: T });
  await f.locator('.sheet__head').getByRole('button', { name: 'Close' }).click({ timeout: T });
});
await step('Fix it: Escape closes the sheet', async () => {
  await f.locator('.btn--glow', { hasText: 'Fix it' }).first().click({ timeout: T });
  await f.locator('.sheet').waitFor({ timeout: T });
  await page.keyboard.press('Escape');
  await f.locator('.sheet').waitFor({ state: 'detached', timeout: T });
});
await step('inline finding: Fix this', async () => {
  await f.locator('.ann .btn--ap, .ann button', { hasText: 'Fix this' }).first().click({ timeout: T });
  await f.locator('.sheet').waitFor({ timeout: T });
  await page.keyboard.press('Escape');
});
await step('findings: severity filter, search, Fix', async () => {
  await f.getByRole('tab', { name: /Findings/ }).first().click({ timeout: T });
  await f.locator('table').first().waitFor({ timeout: T });
  await f.locator('.ws-body input').first().fill('secret');
  await wait(300);
  await f.locator('table tbody tr').first().getByRole('button', { name: /Fix/ }).click({ timeout: T });
  await f.locator('.sheet').waitFor({ timeout: 8000 });
  await page.keyboard.press('Escape');
});
await step('findings: click row opens the code', async () => {
  await f.getByRole('tab', { name: /Findings/ }).first().click({ timeout: T });
  await f.locator('table tbody tr').first().click({ timeout: T });
  await f.locator('.code-head').first().waitFor({ timeout: T });
});
await step('docs: generate README', async () => {
  await f.getByRole('tab', { name: /Docs/ }).first().click({ timeout: T });
  await f.locator('.ws-body .btn--ap').first().click({ timeout: T });
  await wait(2500);
  await f.locator('.md h1, .md h2').first().waitFor({ timeout: T });
});
await step('ask: send a question and get an answer', async () => {
  await f.getByRole('tab', { name: /Ask/ }).first().click({ timeout: T });
  await btn('New chat').click({ timeout: T }).catch(() => {});
  await f.locator('.chat textarea').fill('Can a retry charge a customer twice?');
  const before = MOBILE ? 0 : await f.locator('.thread').count();
  await f.locator('.chat textarea').press('Enter');
  await f.locator('.msg.fade-in.msg--ai').first().waitFor({ timeout: 10000 });
  if (!MOBILE) {
    // The new conversation shows up in the saved list.
    for (let i = 0; i < 25 && (await f.locator('.thread').count()) <= before; i += 1) await wait(200);
    if ((await f.locator('.thread').count()) <= before) throw new Error('new conversation not listed');
  }
});
await step('ask: reopen and delete a saved conversation', async () => {
  if (MOBILE) return; // the thread list is hidden on narrow screens
  await wait(800); // let the thread list refresh after the last answer
  await btn('New chat').click({ timeout: T });
  await f.locator('.thread').first().click({ timeout: T });
  await f.locator('.msg.fade-in.msg--ai').first().waitFor({ timeout: T });
  const n = await f.locator('.thread').count();
  await f.locator('.thread').first().hover();
  const title = await f.locator('.thread__title').first().textContent();
  await f.locator('.thread__del').first().click({ timeout: T });
  await see('Conversation deleted.');
  const left = await f.locator('.thread__title').allTextContents();
  if (left.length !== n - 1) throw new Error(`thread not deleted: had ${n} (${title}), now ${left.length}: ${left.join(' | ')}`);
});
await step('delete project: cancel keeps it', async () => {
  await btn('Delete project').click({ timeout: T });
  await f.getByRole('dialog').waitFor({ timeout: T });
  await f.getByRole('dialog').getByRole('button').first().click({ timeout: T });
});

// ---------------------------------------------------------------- explain
await step('error explainer: sample error', async () => {
  await nav('Error explainer');
  await f.locator('.sample-btn').first().click({ timeout: T });
  await f.locator('.diagnosis, .md').first().waitFor({ timeout: 10000 });
});
await step('error explainer: pasted error', async () => {
  await f.locator('textarea').first().fill('TypeError: Cannot read properties of undefined (reading \'map\')\n    at UserList (src/UserList.jsx:14:22)');
  await f.getByRole('button', { name: /Explain error/ }).click({ timeout: T });
  await see(/UserList/);
});

// ---------------------------------------------------------------- history
await step('history: entries, filters, search', async () => {
  await nav('History');
  await f.locator('.h-item').first().waitFor({ timeout: T });
  await f.locator('.type-filter', { hasText: 'Fixes' }).click({ timeout: T });
  await wait(400);
  await f.locator('.type-filter', { hasText: 'All' }).click({ timeout: T });
  await f.getByLabel('Search history').fill('PaymentService');
  await wait(600);
  await f.locator('.h-item').first().waitFor({ timeout: T });
  await f.getByLabel('Search history').fill('');
  await wait(500);
  await f.getByLabel('Project').selectOption({ index: 1 });
  await wait(400);
  await f.getByLabel('Project').selectOption({ index: 0 });
});
await step('history: open entry, open in project', async () => {
  await f.locator('.h-item').first().click({ timeout: T });
  await f.locator('.drawer').waitFor({ timeout: T });
  await f.locator('.drawer__body > *').first().waitFor({ timeout: T });
  const open = f.locator('.drawer').getByRole('button', { name: 'Open in project' });
  if (await open.count()) {
    await open.click({ timeout: T });
    await f.locator('.tabs').waitFor({ timeout: T });
  } else {
    await page.keyboard.press('Escape');
  }
});
await step('history: remove one entry', async () => {
  await nav('History');
  await f.locator('.h-item').first().waitFor({ timeout: T });
  const n = await f.locator('.h-item').count();
  await f.locator('.h-item').first().click({ timeout: T });
  await btn('Remove from history').click({ timeout: T });
  await wait(500);
  if ((await f.locator('.h-item').count()) !== n - 1) throw new Error('entry not removed');
});
await step('history: clear asks first (cancel)', async () => {
  await btn(/Clear history/).click({ timeout: T });
  await f.getByRole('dialog').waitFor({ timeout: T });
  await btn('Keep history').click({ timeout: T });
});

// ---------------------------------------------------------------- github
await step('github: track a repository', async () => {
  await nav('GitHub');
  await f.getByLabel('Repository').fill('facebook/react');
  await f.locator('.track-bar .btn--primary').click({ timeout: T });
  await wait(1500);
});
await step('github: open a repository and sync', async () => {
  await nav('GitHub');
  await f.locator('.repo-card, .project-card, a[href^="/github/"]').first().click({ timeout: T });
  await f.locator('h1').first().waitFor({ timeout: T });
  await btn(/Sync/).click({ timeout: T });
  await wait(1500);
});

// ---------------------------------------------------------------- settings
await step('settings: save name', async () => {
  await nav('Settings');
  await f.locator('#set-name').fill('Manvith K');
  await btn('Save name').click({ timeout: T });
  await see('Name saved');
});
await step('settings: wrong current password is refused', async () => {
  await f.locator('#pw-current').fill('not-it-123');
  await f.locator('#pw-new').fill('newsecret99');
  await f.locator('#pw-confirm').fill('newsecret99');
  await btn('Change password').click({ timeout: T });
  await see('Your current password is incorrect.');
});
await step('settings: change password', async () => {
  await f.locator('#pw-current').fill('demo1234');
  await f.locator('#pw-new').fill('newsecret99');
  await f.locator('#pw-confirm').fill('newsecret99');
  await btn('Change password').click({ timeout: T });
  await see('Password changed');
});
await step('settings: open history link', async () => {
  await f.getByRole('link', { name: 'Open history' }).click({ timeout: T });
  await heading('History');
});
await step('new password works after sign-out', async () => {
  await signOut();
  await f.locator('#email').fill('asha@northwind.dev');
  await f.locator('#password').fill('newsecret99');
  await f.locator('#password').press('Enter');
  await inApp();
});
await step('dashboard: hide getting-started', async () => {
  await nav('Dashboard');
  const hide = btn('Hide getting started');
  if (await hide.count()) await hide.click({ timeout: T });
});

await page.screenshot({ path: `${SHOTS}end-${W}.png` });
await browser.close();
console.log(`\n${passed} passed, ${problems.length} failed at ${W}x${H}`);
if (problems.length) console.log(problems.map((p) => ` - ${p}`).join('\n'));
process.exitCode = problems.length ? 1 : 0;
