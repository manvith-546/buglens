/*
 * Demo mode: an in-browser stand-in for the backend so the UI can be explored with no servers.
 * The sample projects, scores and findings were produced by BugLens's real static analyzer;
 * files marked "Sample AI output" show what a connected language model returns.
 */
import raw from './demo-data.json';
import { ApiError } from './client';

const NOW = Date.now();
const iso = (minutesAgo) => new Date(NOW - minutesAgo * 60_000).toISOString();

function hydrate(value) {
  if (typeof value === 'string' && value.startsWith('@ago:')) return iso(Number(value.slice(5)));
  if (Array.isArray(value)) return value.map(hydrate);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, hydrate(v)]));
  }
  return value;
}

const data = hydrate(raw);
const clone = (v) => JSON.parse(JSON.stringify(v));
const SAMPLE_AI = 'Sample AI output (demo mode)';

// ------------------------------------------------------------------ state
// Every account has its own workspace, so one person never sees another's projects or history.
// The variables below always point at the signed-in account's workspace (set per request in demoRequest).
let user;
let projects;
let details;
let backups; // "projectId::path" -> { content, issues } before the last applied fix
let activity;
let hist; // newest first
let repos;
let nextId = 10;
const HERO = 'src/main/java/com/northwind/payments/service/PaymentService.java';

const SAMPLE_ACTIVITY = [
  { type: 'BUGS', message: 'Scanned PaymentService.java for bugs: 6 finding(s)', projectId: 1, minutes: 70 },
  { type: 'ANALYSIS', message: 'Analyzed payments-api: 61/100 (D), 19 findings', projectId: 1, minutes: 95 },
  { type: 'REPO_SYNCED', message: 'Synced northwind/payments-api', minutes: 180 },
  { type: 'TESTS', message: 'Generated 7 test case(s) for PaymentService.java', projectId: 1, minutes: 60 * 20 },
  { type: 'ANALYSIS', message: 'Analyzed storefront-web: 85/100 (B), 7 findings', projectId: 2, minutes: 60 * 26 },
  { type: 'ERROR_EXPLAINED', message: 'Explained KeyError: Dictionary key missing', minutes: 60 * 30 },
  { type: 'DOCS', message: 'Generated a README for payments-api', projectId: 1, minutes: 60 * 50 },
  { type: 'ANALYSIS', message: 'Analyzed ml-pipeline: 78/100 (C), 9 findings', projectId: 3, minutes: 60 * 72 },
  { type: 'REPO_TRACKED', message: 'Started tracking northwind/storefront-web', minutes: 60 * 24 * 6 },
].map((a, i) => ({ id: 100 - i, projectId: null, repoId: null, ...a, createdAt: iso(a.minutes) }));

function log(type, message, projectId = null) {
  activity.unshift({ id: nextId++, type, message, projectId, repoId: null, createdAt: new Date().toISOString() });
}

// ------------------------------------------------------------------ private history (mirrors the backend's HistoryText)

const firstSentence = (t = '') => (t.match(/^[\s\S]*?[.!?](\s|$)/)?.[0] || t).trim().slice(0, 300);
const base = (path) => (path ? path.slice(path.lastIndexOf('/') + 1) : null);

function describe(type, path, projectName, p) {
  const file = base(path);
  switch (type) {
    case 'ANALYSIS':
      return [`Analyzed ${projectName}`, `Score ${Math.round(p.qualityScore)}/100, grade ${p.grade}, ${p.issueCount} findings`];
    case 'BUGS': {
      const crit = p.issues.filter((i) => i.severity === 'critical').length;
      const high = p.issues.filter((i) => i.severity === 'high').length;
      return [`Bug scan: ${file}`, `${p.issues.length} finding(s): ${crit} critical, ${high} high`];
    }
    case 'REVIEW':
      return [`Code review: ${file}`, `Score ${p.score}/100. ${firstSentence(p.summary)}`];
    case 'TESTS':
      return [`Unit tests: ${file}`, `${p.cases} test cases with ${p.framework}`];
    case 'DOCS':
      return [file ? `Docs: ${file}` : `README: ${projectName}`, (p.markdown || '').split('\n')[0].replace(/^#+\s*/, '')];
    case 'FIX':
      return [`Fix: ${file}`, `${p.changes.length} change(s). ${firstSentence(p.summary)}`];
    case 'CHAT':
      return [p.question.slice(0, 290), firstSentence(p.reply)];
    case 'EXPLAIN_ERROR':
      return [`${p.errorType}: ${p.title}`, p.summary];
    default:
      return [type, ''];
  }
}

function record(type, p, path, threadId, payload, createdAt = new Date().toISOString()) {
  const [title, summary] = describe(type, path, p?.name, payload);
  const entry = {
    id: nextId++, type, projectId: p?.id ?? null, projectName: p?.name ?? null, path: path || null, threadId: threadId || null,
    title, summary, provider: payload.provider || null, payload: clone(payload), createdAt,
  };
  hist.unshift(entry);
  hist.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt) || b.id - a.id);
  return entry;
}

const itemOf = ({ payload, ...item }) => item;
const legacyDto = (h) => ({ id: h.id, type: h.type, projectId: h.projectId, path: h.path, provider: h.provider, payload: h.payload, createdAt: h.createdAt });

// ------------------------------------------------------------------ GitHub fixtures
function weeks(seed, base) {
  return Array.from({ length: 12 }, (_, i) => Math.max(0, Math.round(base + Math.sin(i * 1.3 + seed) * base * 0.6 + (i % 3))));
}

function commit(sha, message, author, minutes) {
  return { sha, message, author, login: author.toLowerCase().replace(/\s+/g, ''), avatarUrl: null, date: iso(minutes), url: null };
}

const SAMPLE_REPOS = [
  {
    repo: {
      id: 1, fullName: 'northwind/payments-api', htmlUrl: 'https://github.com/northwind/payments-api',
      description: 'Card payments and refunds for the Northwind storefront.', defaultBranch: 'main', stars: 48,
      forks: 9, watchers: 6, openIssues: 7, openPulls: 3, language: 'Java', topics: ['spring-boot', 'stripe', 'payments'],
      pushedAt: iso(140), lastSyncedAt: iso(180), weeklyCommits: weeks(1, 9),
    },
    commits: [
      commit('a41f9c2', 'Add partial refunds to RefundService', 'Asha Rao', 140),
      commit('9e07d1b', 'Retry Stripe charges on rate limit', 'Dev Malhotra', 60 * 9),
      commit('3c88e40', 'Validate payment amount bounds', 'Asha Rao', 60 * 26),
      commit('f12aa07', 'Expose customer payment history endpoint', 'Lena Ortiz', 60 * 49),
      commit('77b3d58', 'Bump Spring Boot to 3.3.5', 'renovate[bot]', 60 * 73),
      commit('c0de1f3', 'Move webhook secret loading into StripeGateway', 'Dev Malhotra', 60 * 98),
    ],
    pulls: [
      { number: 42, title: 'Use idempotency keys for Stripe charges', author: 'dev-malhotra', createdAt: iso(60 * 5), draft: false, url: null },
      { number: 41, title: 'Parameterise customer payment query', author: 'lena-ortiz', createdAt: iso(60 * 30), draft: false, url: null },
      { number: 39, title: 'WIP: outbox for refund events', author: 'asha-rao', createdAt: iso(60 * 24 * 4), draft: true, url: null },
    ],
    issues: [
      { number: 44, title: 'Customer charged twice after gateway timeout', author: 'support-bot', createdAt: iso(60 * 3), comments: 6, url: null, labels: [{ name: 'bug', color: 'd73a4a' }, { name: 'p1', color: 'b60205' }] },
      { number: 40, title: 'Rotate Stripe key and load it from Vault', author: 'sec-team', createdAt: iso(60 * 28), comments: 2, url: null, labels: [{ name: 'security', color: 'e99695' }] },
      { number: 37, title: 'Add tests for RefundService', author: 'asha-rao', createdAt: iso(60 * 24 * 5), comments: 0, url: null, labels: [{ name: 'good first issue', color: '7057ff' }] },
    ],
    languages: { Java: 41230, HTML: 2210, Dockerfile: 640 },
    contributors: [
      { login: 'asha-rao', avatarUrl: null, contributions: 214, url: null },
      { login: 'dev-malhotra', avatarUrl: null, contributions: 167, url: null },
      { login: 'lena-ortiz', avatarUrl: null, contributions: 58, url: null },
      { login: 'renovate[bot]', avatarUrl: null, contributions: 31, url: null },
    ],
  },
  {
    repo: {
      id: 2, fullName: 'northwind/storefront-web', htmlUrl: 'https://github.com/northwind/storefront-web',
      description: 'React storefront: catalogue, cart and checkout.', defaultBranch: 'main', stars: 31, forks: 4,
      watchers: 5, openIssues: 4, openPulls: 2, language: 'JavaScript', topics: ['react', 'vite'],
      pushedAt: iso(60 * 6), lastSyncedAt: iso(60 * 7), weeklyCommits: weeks(2.4, 6),
    },
    commits: [
      commit('5d1e0aa', 'Cart: persist items in session storage', 'Lena Ortiz', 60 * 6),
      commit('b9c2f17', 'Show price per unit in product list', 'Maya Chen', 60 * 31),
      commit('0aa71de', 'Upgrade to React 19', 'Lena Ortiz', 60 * 80),
    ],
    pulls: [
      { number: 18, title: 'Sanitise product descriptions before rendering', author: 'maya-chen', createdAt: iso(60 * 12), draft: false, url: null },
      { number: 17, title: 'Parallel product loading with Promise.all', author: 'lena-ortiz', createdAt: iso(60 * 50), draft: false, url: null },
    ],
    issues: [
      { number: 21, title: 'Checkout clears cart before orders are saved', author: 'qa-team', createdAt: iso(60 * 20), comments: 3, url: null, labels: [{ name: 'bug', color: 'd73a4a' }] },
    ],
    languages: { JavaScript: 18450, CSS: 4120, HTML: 610 },
    contributors: [
      { login: 'lena-ortiz', avatarUrl: null, contributions: 122, url: null },
      { login: 'maya-chen', avatarUrl: null, contributions: 76, url: null },
    ],
  },
  {
    repo: {
      id: 3, fullName: 'northwind/design-tokens', htmlUrl: 'https://github.com/northwind/design-tokens',
      description: 'Colour, type and spacing tokens shared by every Northwind app.', defaultBranch: 'main', stars: 12,
      forks: 2, watchers: 3, openIssues: 1, openPulls: 0, language: 'TypeScript', topics: ['design-system'],
      pushedAt: iso(60 * 24 * 9), lastSyncedAt: iso(60 * 24), weeklyCommits: [0, 1, 0, 2, 0, 0, 3, 1, 0, 0, 1, 0],
    },
    commits: [commit('12ab34c', 'Add focus ring token', 'Maya Chen', 60 * 24 * 9)],
    pulls: [],
    issues: [{ number: 5, title: 'Publish tokens as CSS variables', author: 'maya-chen', createdAt: iso(60 * 24 * 12), comments: 1, url: null, labels: [{ name: 'enhancement', color: 'a2eeef' }] }],
    languages: { TypeScript: 6120, JavaScript: 880 },
    contributors: [{ login: 'maya-chen', avatarUrl: null, contributions: 44, url: null }],
  },
];

// ------------------------------------------------------------------ helpers
function project(id) {
  const p = projects.find((x) => x.id === Number(id));
  if (!p) throw new ApiError('Project was not found.', 404);
  return p;
}

function buildTree(p) {
  const d = details[p.id];
  const counts = {};
  (d.issues || []).forEach((i) => {
    counts[i.path] = (counts[i.path] || 0) + 1;
  });
  const root = { name: p.name, path: '', type: 'dir', children: {} };
  Object.entries(d.files).forEach(([path, f]) => {
    const parts = path.split('/');
    let node = root;
    parts.slice(0, -1).forEach((part, i) => {
      const dirPath = parts.slice(0, i + 1).join('/');
      node.children[part] = node.children[part] || { name: part, path: dirPath, type: 'dir', children: {} };
      node = node.children[part];
    });
    node.children[parts.at(-1)] = {
      name: parts.at(-1), path, type: 'file', language: f.language, lines: f.lines,
      issues: d.analyzed === false ? 0 : counts[path] || 0, children: null,
    };
  });
  const freeze = (n) => {
    if (n.type === 'file') return n;
    const kids = Object.values(n.children)
      .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) : a.type === 'dir' ? -1 : 1))
      .map(freeze);
    return {
      ...n, children: kids,
      issues: kids.reduce((s, k) => s + (k.issues || 0), 0),
      lines: kids.reduce((s, k) => s + (k.lines || 0), 0),
    };
  };
  return freeze(root);
}

function issuesFor(p) {
  const d = details[p.id];
  return d.analyzed === false ? [] : d.issues;
}

const RANK = { critical: 0, high: 1, medium: 2, low: 3 };

function dashboard() {
  const analyzed = projects.filter((p) => p.qualityScore != null);
  const severity = { critical: 0, high: 0, medium: 0, low: 0 };
  projects.forEach((p) => issuesFor(p).forEach((i) => (severity[i.severity] += 1)));
  const count = (type) => hist.filter((h) => h.type === type).length;
  return {
    stats: {
      projects: projects.length,
      files: projects.reduce((s, p) => s + p.fileCount, 0),
      linesOfCode: projects.reduce((s, p) => s + p.totalLines, 0),
      openIssues: Object.values(severity).reduce((a, b) => a + b, 0),
      avgQuality: analyzed.length
        ? Math.round((analyzed.reduce((s, p) => s + p.qualityScore, 0) / analyzed.length) * 10) / 10
        : null,
      reviews: count('REVIEW'),
      testsGenerated: count('TESTS'),
      docsGenerated: count('DOCS'),
      errorsExplained: count('EXPLAIN_ERROR'),
      fixes: count('FIX'),
      chats: count('CHAT'),
      trackedRepos: repos.length,
    },
    severity,
    recentProjects: [...projects].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 6),
    repos: repos.slice(0, 4).map((r) => r.repo),
    activity: activity.slice(0, 15),
  };
}

function chat(p, body) {
  const messages = body?.messages || [];
  const res = demoChat(p, messages);
  const threadId = body?.threadId || `thread-${nextId++}`;
  record('CHAT', p, body?.activePath, threadId, { ...res, question: messages.at(-1)?.content || '' });
  return { ...res, threadId };
}

function threads(p) {
  const groups = new Map();
  hist.filter((h) => h.type === 'CHAT' && h.projectId === p.id).forEach((h) => {
    if (!groups.has(h.threadId)) groups.set(h.threadId, []);
    groups.get(h.threadId).push(h);
  });
  return [...groups.entries()].map(([threadId, turns]) => ({
    threadId, title: turns.at(-1).title, messages: turns.length * 2, lastAt: turns[0].createdAt,
  }));
}

function demoChat(p, messages) {
  const question = (messages.at(-1)?.content || '').toLowerCase();
  if (p.id === 1) {
    const canned = data.chat.find((c) => c.match.some((k) => question.includes(k)));
    if (canned) return { reply: canned.reply, sources: canned.sources, provider: SAMPLE_AI };
  }
  const words = [...new Set(question.match(/[a-z_][\w.]{2,}/g) || [])].filter(
    (w) => !['the', 'and', 'how', 'what', 'where', 'does', 'this', 'that', 'with', 'for', 'are', 'can', 'you'].includes(w),
  );
  const hits = [];
  Object.entries(details[p.id].files).forEach(([path, f]) => {
    f.content.split('\n').forEach((line, i) => {
      if (hits.length < 8 && words.some((w) => line.toLowerCase().includes(w))) hits.push(`- \`${path}:${i + 1}\` — \`${line.trim().slice(0, 100)}\``);
    });
  });
  const reply = hits.length
    ? `Here is where that appears in **${p.name}**:\n\n${hits.join('\n')}\n\nIn demo mode only a few questions have full answers — try asking about retries, refunds or SQL in payments-api.`
    : `I couldn't find ${words.map((w) => `\`${w}\``).join(', ') || 'that'} in ${p.name}. In demo mode, try asking payments-api about retries, refunds or SQL.`;
  return { reply, sources: [], provider: 'Demo code search' };
}

function explain(body) {
  const text = body?.error || '';
  const sample =
    data.errorSamples.find((s) => s.error.trim() === text.trim()) ||
    data.errorSamples.find((s) => text.includes(s.result.errorType) && s.result.errorType.length > 4) ||
    (text.includes('Cannot read properties') ? data.errorSamples[2] : null) ||
    (text.includes('required a bean') ? data.errorSamples[3] : null);
  const result = sample
    ? clone(sample.result)
    : {
        title: 'Try a sample error', summary: 'Demo mode explains the four sample errors. Connect the backend to diagnose your own.',
        errorType: text.split(/[:\n]/)[0].slice(0, 60) || 'Error', language: body?.language || 'general', location: null,
        rootCause: 'Not available in demo mode.', explanation: 'Start the backend and AI service to analyze any error message.',
        fixSteps: ['Run `docker compose up` from the project root.', 'Sign in and paste the error again.'],
        fixedCode: null, confidence: 'low', provider: 'Demo mode',
      };
  record('EXPLAIN_ERROR', null, null, null, result);
  log('ERROR_EXPLAINED', `Explained ${result.errorType}: ${result.title}`);
  return result;
}

function newProject(name, description, source, templateId, repoUrl) {
  const id = nextId++;
  // Demo mode cannot read an uploaded zip, so a new project is a fresh copy of one of the sample projects.
  const base = data.projects.find((p) => p.id === templateId);
  const d = clone(data.details[templateId]);
  d.analyzed = false;
  details[id] = d;
  const p = {
    ...clone(base), id, name, source, repoUrl: repoUrl || null,
    description: description || (source === 'GITHUB'
      ? `Demo mode cannot download ${repoUrl.replace('https://github.com/', '')}, so this is a copy of a sample project.`
      : 'Demo mode cannot read zip files, so this is a copy of a sample project.'),
    qualityScore: null, grade: null, issueCount: 0, lastAnalyzedAt: null,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  projects.unshift(p);
  log('PROJECT_CREATED', source === 'GITHUB' ? `Imported ${repoUrl}` : `Uploaded ${name} (${p.fileCount} files)`, id);
  return p;
}

function fileContent(p, path) {
  const f = details[p.id].files[path];
  if (!f) throw new ApiError(`File ${path} was not found.`, 404);
  const issues = issuesFor(p).filter((i) => i.path === path).sort((a, b) => a.line - b.line);
  return {
    path, language: f.language, content: f.content, lines: f.lines, size: f.size, issues,
    canUndo: Boolean(backups[`${p.id}::${path}`]), notebook: /\.ipynb$/i.test(path),
  };
}

function fix(p, body) {
  const d = details[p.id];
  const path = body?.path;
  const f = d.files[path];
  if (!f) throw new ApiError(`File ${path} was not found.`, 404);
  const pre = d.fixes?.[path];
  // A precomputed fix only matches the file as it was shipped; after Apply, the current text has nothing left to fix offline.
  let result;
  if (pre && pre.changed && f.content !== pre.fixedCode && !backups[`${p.id}::${path}`]) {
    const { issuesAfter, ...rest } = pre;
    result = clone(rest);
  } else {
    const remaining = issuesFor(p).filter((i) => i.path === path).map((i) => `Line ${i.line}: ${i.title}`);
    result = {
      path, language: f.language, fixedCode: f.content, changes: [], remaining, changed: false, provider: 'Offline engine (safe auto-fixes)',
      summary: remaining.length
        ? 'No safe automatic fixes apply to these findings. Connect a language model to get a full rewrite, or follow the suggestions in the findings list.'
        : 'This file has no findings to fix.',
      warning: null,
    };
  }
  if (body?.instruction) {
    result.warning = 'Demo mode replays a prepared fix, so your instruction was not used. With a connected model the fix follows it.';
  }
  record('FIX', p, path, null, result);
  log('FIX', `Prepared ${result.changes.length} fix(es) for ${base(path)}`, p.id);
  return result;
}

function setFileIssues(p, path, list) {
  const d = details[p.id];
  d.issues = [...d.issues.filter((i) => i.path !== path), ...list];
  p.issueCount = issuesFor(p).length;
}

function apply(p, body) {
  const d = details[p.id];
  const { path, content } = body || {};
  const f = d.files[path];
  if (!f) throw new ApiError(`File ${path} was not found.`, 404);
  const before = issuesFor(p).filter((i) => i.path === path);
  backups[`${p.id}::${path}`] = { content: f.content, lines: f.lines, issues: clone(before) };
  const pre = d.fixes?.[path];
  f.content = content;
  f.lines = content.split('\n').length - (content.endsWith('\n') ? 1 : 0);
  p.totalLines += f.lines - backups[`${p.id}::${path}`].lines;
  // Same as the backend: model findings for the file are dropped and the static ones recomputed.
  const after = pre && content === pre.fixedCode ? clone(pre.issuesAfter || []) : before.filter((i) => i.source === 'static');
  setFileIssues(p, path, after);
  log('FIX', `Applied a fix to ${base(path)}`, p.id);
  return { file: fileContent(p, path), canUndo: true, findingsBefore: before.length, findingsAfter: after.length };
}

function undo(p, body) {
  const path = body?.path;
  const key = `${p.id}::${path}`;
  const saved = backups[key];
  if (!saved) throw new ApiError(`There is no earlier version of ${base(path)} to restore.`, 400);
  const f = details[p.id].files[path];
  const before = issuesFor(p).filter((i) => i.path === path).length;
  p.totalLines += saved.lines - f.lines;
  f.content = saved.content;
  f.lines = saved.lines;
  setFileIssues(p, path, saved.issues);
  delete backups[key];
  log('FIX', `Undid the last change to ${base(path)}`, p.id);
  return { file: fileContent(p, path), canUndo: false, findingsBefore: before, findingsAfter: saved.issues.length };
}

function historyPage(q) {
  const type = q.get('type');
  const projectId = q.get('projectId') ? Number(q.get('projectId')) : null;
  const text = (q.get('q') || '').toLowerCase();
  const page = Number(q.get('page') || 0);
  const size = Math.max(1, Math.min(100, Number(q.get('size') || 25)));
  const list = hist.filter(
    (h) =>
      (!type || h.type === type) &&
      (!projectId || h.projectId === projectId) &&
      (!text || `${h.title} ${h.summary} ${h.path || ''} ${h.projectName || ''}`.toLowerCase().includes(text)),
  );
  const counts = Object.fromEntries(['ANALYSIS', 'BUGS', 'REVIEW', 'TESTS', 'DOCS', 'FIX', 'CHAT', 'EXPLAIN_ERROR'].map((t) => [t, 0]));
  hist.forEach((h) => (counts[h.type] += 1));
  return {
    items: list.slice(page * size, page * size + size).map(itemOf), page, size, total: list.length,
    hasMore: (page + 1) * size < list.length, counts,
  };
}

function historyEntry(id) {
  const h = hist.find((x) => x.id === Number(id));
  if (!h) throw new ApiError('History entry was not found.', 404);
  return h;
}

// ------------------------------------------------------------------ accounts
const accounts = []; // { user, password, token, ws }
const SAMPLE_EMAIL = 'asha@northwind.dev';
export const SAMPLE_LOGIN = { email: SAMPLE_EMAIL, password: 'demo1234' };

function use(acct) {
  user = acct.user;
  ({ projects, details, backups, activity, hist, repos } = acct.ws);
}

const newToken = (id) => `demo-${id}-${Math.random().toString(36).slice(2, 10)}`;

function createAccount(name, email, password, seeded = false) {
  const id = seeded ? 1 : nextId++;
  const acct = {
    user: { id, name, email, createdAt: seeded ? iso(60 * 24 * 40) : new Date().toISOString() },
    password,
    token: null,
    ws: seeded
      ? { projects: clone(data.projects), details: clone(data.details), backups: {}, activity: clone(SAMPLE_ACTIVITY), hist: [], repos: clone(SAMPLE_REPOS) }
      : { projects: [], details: {}, backups: {}, activity: [], hist: [], repos: [] },
  };
  accounts.push(acct);
  if (seeded) {
    use(acct);
    seedHistory();
  }
  return acct;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function signIn(body) {
  const email = (body?.email || '').trim().toLowerCase();
  if (!email) throw new ApiError('Enter your email', 400);
  if (!EMAIL.test(email)) throw new ApiError('Enter a valid email address', 400);
  if (!body?.password) throw new ApiError('Enter your password', 400);
  const acct = accounts.find((a) => a.user.email.toLowerCase() === email);
  if (!acct || acct.password !== body.password) throw new ApiError('Email or password is incorrect.', 401);
  acct.token = newToken(acct.user.id);
  return { token: acct.token, user: clone(acct.user) };
}

function register(body) {
  const name = (body?.name || '').trim();
  const email = (body?.email || '').trim().toLowerCase();
  if (!name) throw new ApiError('Enter your name', 400);
  if (!email) throw new ApiError('Enter your email', 400);
  if (!EMAIL.test(email)) throw new ApiError('Enter a valid email address', 400);
  if ((body?.password || '').length < 8) throw new ApiError('Use at least 8 characters for the password', 400);
  if (accounts.some((a) => a.user.email.toLowerCase() === email)) {
    throw new ApiError('An account with this email already exists. Sign in instead.', 409);
  }
  const acct = createAccount(name, email, body.password);
  acct.token = newToken(acct.user.id);
  return { token: acct.token, user: clone(acct.user) };
}

// ------------------------------------------------------------------ seed history: what the sample user did before today
function seedHistory() {
  const [p1, p2, p3] = projects;
  const analysis = (p) => {
    const r = details[p.id].report;
    return { reportId: r.id, qualityScore: r.qualityScore, grade: r.grade, issueCount: r.issueCount, summary: r.summary, provider: r.provider, severityCounts: r.severityCounts, metrics: r.metrics };
  };
  const at = (m) => iso(m);
  record('ANALYSIS', p1, null, null, analysis(p1), at(95));
  record('BUGS', p1, HERO, null, details[1].ai[HERO].bugs, at(70));
  const tour = data.chat[2];
  record('CHAT', p1, HERO, 'thread-retries', { reply: tour.reply, sources: tour.sources, provider: SAMPLE_AI, question: 'Can a retry charge a customer twice?' }, at(52));
  const sql = data.chat[4];
  record('CHAT', p1, HERO, 'thread-retries', { reply: sql.reply, sources: sql.sources, provider: SAMPLE_AI, question: 'Where else could user input reach SQL?' }, at(49));
  record('TESTS', p1, HERO, null, details[1].ai[HERO].tests, at(60 * 20));
  record('ANALYSIS', p2, null, null, analysis(p2), at(60 * 26));
  record('REVIEW', p2, 'src/components/Cart.jsx', null, details[2].ai['src/components/Cart.jsx'].review, at(60 * 27));
  record('EXPLAIN_ERROR', null, null, null, data.errorSamples[1].result, at(60 * 30));
  record('DOCS', p1, null, null, details[1].readme, at(60 * 50));
  record('ANALYSIS', p3, null, null, analysis(p3), at(60 * 72));
}

createAccount('Asha Rao', SAMPLE_EMAIL, SAMPLE_LOGIN.password, true);

// ------------------------------------------------------------------ router
const routes = [
  ['GET', /^\/auth\/me$/, () => user],
  ['PUT', /^\/auth\/me$/, (m, q, body) => {
    const name = (body?.name || '').trim();
    if (!name) throw new ApiError('Enter your name', 400);
    user.name = name;
    return user;
  }],
  ['PUT', /^\/auth\/password$/, (m, q, body) => {
    if (!body?.currentPassword) throw new ApiError('Enter your current password', 400);
    if ((body?.newPassword || '').length < 8) throw new ApiError('Use at least 8 characters for the new password', 400);
    const acct = accounts.find((a) => a.user.id === user.id);
    if (acct.password !== body.currentPassword) throw new ApiError('Your current password is incorrect.', 400);
    acct.password = body.newPassword;
    return null;
  }],
  ['GET', /^\/history$/, (m, q) => historyPage(q)],
  ['GET', /^\/history\/(\d+)$/, ([, id]) => {
    const h = historyEntry(id);
    return { item: itemOf(h), payload: h.payload };
  }],
  ['DELETE', /^\/history\/(\d+)$/, ([, id]) => {
    hist.splice(hist.indexOf(historyEntry(id)), 1);
    return null;
  }],
  ['DELETE', /^\/history$/, (m, q) => {
    const type = q.get('type');
    for (let i = hist.length - 1; i >= 0; i -= 1) if (!type || hist[i].type === type) hist.splice(i, 1);
    return null;
  }],
  ['GET', /^\/dashboard$/, dashboard],
  ['GET', /^\/projects$/, () => projects],
  ['POST', /^\/projects\/upload$/, (m, q, form) => {
    const file = form?.get?.('file');
    const name = form?.get?.('name') || (file?.name || 'uploaded-project').replace(/\.zip$/i, '');
    return newProject(name, form?.get?.('description'), 'UPLOAD', 2);
  }],
  ['POST', /^\/projects\/import$/, (m, q, body) => {
    const repo = (body?.repo || '').replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new ApiError('Use the form owner/name or https://github.com/owner/name', 400);
    return newProject(body?.name || repo.split('/')[1], null, 'GITHUB', 1, `https://github.com/${repo}`);
  }],
  ['GET', /^\/projects\/(\d+)$/, ([, id]) => {
    const p = project(id);
    const d = details[p.id];
    return { project: p, latestReport: d.analyzed === false ? null : d.report, history: d.analyzed === false ? [] : d.history };
  }],
  ['DELETE', /^\/projects\/(\d+)$/, ([, id]) => {
    const p = project(id);
    projects.splice(projects.indexOf(p), 1);
    hist.forEach((h) => {
      if (h.projectId === p.id) h.projectId = null; // history outlives the project, like the backend
    });
    log('PROJECT_DELETED', `Deleted ${p.name}`);
    return null;
  }],
  ['GET', /^\/projects\/(\d+)\/tree$/, ([, id]) => buildTree(project(id))],
  ['GET', /^\/projects\/(\d+)\/file$/, ([, id], q) => fileContent(project(id), q.get('path'))],
  ['POST', /^\/projects\/(\d+)\/ai\/fix$/, ([, id], q, body) => fix(project(id), body)],
  ['POST', /^\/projects\/(\d+)\/files\/apply$/, ([, id], q, body) => apply(project(id), body)],
  ['POST', /^\/projects\/(\d+)\/files\/undo$/, ([, id], q, body) => undo(project(id), body)],
  ['GET', /^\/projects\/(\d+)\/issues$/, ([, id], q) => {
    const sev = q.get('severity');
    const cat = q.get('category');
    const text = (q.get('q') || '').toLowerCase();
    return issuesFor(project(id))
      .filter((i) => (!sev || i.severity === sev) && (!cat || i.category === cat))
      .filter((i) => !text || `${i.title} ${i.path} ${i.message}`.toLowerCase().includes(text))
      .sort((a, b) => RANK[a.severity] - RANK[b.severity] || a.path.localeCompare(b.path) || a.line - b.line);
  }],
  ['POST', /^\/projects\/(\d+)\/analyze$/, ([, id]) => {
    const p = project(id);
    const d = details[p.id];
    d.analyzed = true;
    const now = new Date().toISOString();
    d.report = { ...d.report, id: nextId++, createdAt: now };
    d.history = [...d.history.slice(-11), { id: d.report.id, qualityScore: d.report.qualityScore, grade: d.report.grade, issueCount: d.report.issueCount, createdAt: now }];
    Object.assign(p, { qualityScore: d.report.qualityScore, grade: d.report.grade, issueCount: d.issues.length, lastAnalyzedAt: now, updatedAt: now });
    log('ANALYSIS', `Analyzed ${p.name}: ${Math.round(p.qualityScore)}/100 (${p.grade}), ${d.issues.length} findings`, p.id);
    record('ANALYSIS', p, null, null, {
      reportId: d.report.id, qualityScore: d.report.qualityScore, grade: d.report.grade, issueCount: d.issues.length,
      summary: d.report.summary, provider: d.report.provider, severityCounts: d.report.severityCounts, metrics: d.report.metrics,
    });
    return d.report;
  }],
  ['GET', /^\/projects\/(\d+)\/report$/, ([, id]) => details[project(id).id].report],
  ['POST', /^\/projects\/(\d+)\/ai\/(bugs|review|tests|docs)$/, ([, id, action], q, body) => {
    const p = project(id);
    const d = details[p.id];
    let result;
    if (action === 'docs' && body?.scope === 'project') {
      result = d.readme;
    } else {
      const ai = d.ai[body?.path];
      if (!ai) throw new ApiError('AI actions run on source code files. Choose a .java, .py, .js or .ts file.', 400);
      result = ai[action];
    }
    const label = { bugs: 'Scanned', review: 'Reviewed', tests: 'Generated tests for', docs: 'Documented' }[action];
    const type = { bugs: 'BUGS', review: 'REVIEW', tests: 'TESTS', docs: 'DOCS' }[action];
    record(type, p, body?.scope === 'project' ? null : body?.path, null, result);
    log(type, `${label} ${body?.scope === 'project' ? p.name : (body?.path || '').split('/').pop()}`, p.id);
    return clone(result);
  }],
  ['POST', /^\/projects\/(\d+)\/ai\/chat$/, ([, id], q, body) => chat(project(id), body)],
  ['GET', /^\/projects\/(\d+)\/ai\/chat\/threads$/, ([, id]) => threads(project(id))],
  ['GET', /^\/ai\/chat\/threads\/([^/]+)$/, ([, threadId]) => {
    const turns = hist.filter((h) => h.type === 'CHAT' && h.threadId === decodeURIComponent(threadId)).reverse();
    if (!turns.length) throw new ApiError('Conversation was not found.', 404);
    return turns.map((h) => ({ id: h.id, question: h.payload.question, answer: h.payload, createdAt: h.createdAt }));
  }],
  ['DELETE', /^\/ai\/chat\/threads\/([^/]+)$/, ([, threadId]) => {
    for (let i = hist.length - 1; i >= 0; i -= 1) if (hist[i].type === 'CHAT' && hist[i].threadId === decodeURIComponent(threadId)) hist.splice(i, 1);
    return null;
  }],
  ['GET', /^\/projects\/(\d+)\/ai\/history$/, ([, id], q) => {
    const type = q.get('type');
    return hist.filter((h) => h.projectId === project(id).id && (!type || h.type === type)).map(legacyDto);
  }],
  ['POST', /^\/ai\/explain-error$/, (m, q, body) => explain(body)],
  ['GET', /^\/ai\/explain-error\/history$/, () => hist.filter((h) => h.type === 'EXPLAIN_ERROR').map(legacyDto)],
  ['GET', /^\/github\/repos$/, () => repos.map((r) => r.repo)],
  ['POST', /^\/github\/repos$/, (m, q, body) => {
    const full = (body?.repo || '').replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
    if (!/^[\w.-]+\/[\w.-]+$/.test(full)) throw new ApiError('Use the form owner/name or https://github.com/owner/name', 400);
    if (repos.some((r) => r.repo.fullName.toLowerCase() === full.toLowerCase())) throw new ApiError(`${full} is already on your list.`, 409);
    const id = nextId++;
    const entry = {
      repo: { id, fullName: full, htmlUrl: `https://github.com/${full}`, description: 'Tracked in demo mode with sample statistics.', defaultBranch: 'main', stars: 0, forks: 0, watchers: 1, openIssues: 0, openPulls: 0, language: null, topics: [], pushedAt: new Date().toISOString(), lastSyncedAt: new Date().toISOString(), weeklyCommits: weeks(id, 2) },
      commits: [commit('0000000', 'Initial commit', 'demo', 5)], pulls: [], issues: [], languages: {}, contributors: [],
    };
    repos.unshift(entry);
    log('REPO_TRACKED', `Started tracking ${full}`);
    return entry;
  }],
  ['GET', /^\/github\/repos\/(\d+)$/, ([, id]) => {
    const r = repos.find((x) => x.repo.id === Number(id));
    if (!r) throw new ApiError('Repository was not found.', 404);
    return r;
  }],
  ['POST', /^\/github\/repos\/(\d+)\/sync$/, ([, id]) => {
    const r = repos.find((x) => x.repo.id === Number(id));
    if (!r) throw new ApiError('Repository was not found.', 404);
    r.repo.lastSyncedAt = new Date().toISOString();
    log('REPO_SYNCED', `Synced ${r.repo.fullName}`);
    return r;
  }],
  ['DELETE', /^\/github\/repos\/(\d+)$/, ([, id]) => {
    const i = repos.findIndex((x) => x.repo.id === Number(id));
    if (i >= 0) {
      log('REPO_REMOVED', `Stopped tracking ${repos[i].repo.fullName}`);
      repos.splice(i, 1);
    }
    return null;
  }],
  ['GET', /^\/system\/status$/, () => ({
    backend: { status: 'ok', version: '1.1.0 (demo)' },
    ai: { status: 'ok', url: 'in-browser', llmEnabled: true, provider: 'demo', model: '', label: 'Demo mode (sample output)' },
    github: { tokenConfigured: false, rateLimit: 60, rateRemaining: 57 },
  })],
];

const SLOW = /\/(ai\/(?!chat\/threads)|analyze|explain-error$|import$|upload$|sync$|files\/)/;

export async function demoRequest(method, url, body, token) {
  const [path, query = ''] = url.split('?');
  const params = new URLSearchParams(query);
  const delay = method !== 'GET' && SLOW.test(path) ? 900 + Math.random() * 700 : 120 + Math.random() * 180;
  await new Promise((r) => setTimeout(r, delay));
  if (method === 'POST' && path === '/auth/login') return signIn(body);
  if (method === 'POST' && path === '/auth/register') return register(body);
  if (path !== '/system/status') {
    const acct = token && accounts.find((a) => a.token === token);
    if (!acct) throw new ApiError('Sign in to continue.', 401);
    use(acct);
  }
  for (const [m, pattern, handler] of routes) {
    const match = m === method && path.match(pattern);
    if (match) return clone(handler(match, params, body) ?? null);
  }
  throw new ApiError(`Demo mode has no handler for ${method} ${path}.`, 404);
}
