// Tests for api/_lib.js with fake Firebase and a fake mail sender. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeHandler, verifyMail, resetMail, esc, emailOk } from '../api/_lib.js';

const SITE = 'https://omnicademy-skills.us.ci';

function setup({ now = () => 1000000, extraEnv = {} } = {}) {
  const store = new Map(), sent = [];
  const db = { collection: (c) => ({ doc: (id) => ({
    get: async () => ({ exists: store.has(c + '/' + id), data: () => store.get(c + '/' + id) }),
    set: async (v) => { store.set(c + '/' + id, v); },
  }) }) };
  const tokens = { good: { uid: 'u1', email: 'kid@example.com', email_verified: false }, done: { uid: 'u2', email: 'old@example.com', email_verified: true }, noemail: { uid: 'u3' } };
  const auth = {
    verifyIdToken: async (t) => { if (!tokens[t]) throw new Error('bad token'); return tokens[t]; },
    generateEmailVerificationLink: async (email) => 'https://fb.example/verify?e=' + encodeURIComponent(email) + '&x="><b>',
    generatePasswordResetLink: async (email) => { if (email === 'nobody@example.com') { const e = new Error('no'); e.code = 'auth/user-not-found'; throw e; } return 'https://fb.example/reset?e=' + encodeURIComponent(email); },
  };
  const handler = makeHandler({ getAuth: () => auth, getDb: () => db, send: async (m) => { sent.push(m); }, env: { SITE_URL: SITE, ...extraEnv }, now });
  const call = async (over = {}) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
    await handler({ method: 'POST', headers: { origin: SITE, ...(over.headers || {}) }, body: over.body }, res);
    return res;
  };
  return { call, sent, store };
}

test('only POST from the website itself is accepted', async () => {
  const t = setup();
  const get = { headers: {}, setHeader() {}, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
  await makeHandler({ getAuth() {}, getDb() {}, send() {}, env: { SITE_URL: SITE } })({ method: 'GET', headers: {} }, get);
  assert.equal(get.code, 405);
  assert.equal((await t.call({ headers: { origin: 'https://evil.example' }, body: { type: 'reset', email: 'a@b.co' } })).code, 403);
  assert.equal((await t.call({ headers: { origin: '' }, body: { type: 'reset', email: 'a@b.co' } })).code, 403);
  assert.equal(t.sent.length, 0);
});

test('bad requests are refused', async () => {
  const t = setup();
  assert.equal((await t.call({ body: { type: 'something' } })).code, 400);
  assert.equal((await t.call({ body: 'not json' })).code, 400);
  assert.equal((await t.call({ body: { type: 'reset', email: 'nope' } })).code, 400);
  assert.equal(t.sent.length, 0);
});

test('verify mail needs a real sign-in token and goes to the address in the token, not the request', async () => {
  const t = setup();
  assert.equal((await t.call({ body: { type: 'verify' } })).code, 401);
  assert.equal((await t.call({ headers: { authorization: 'Bearer wrong' }, body: { type: 'verify' } })).code, 401);
  const r = await t.call({ headers: { authorization: 'Bearer good' }, body: { type: 'verify', email: 'attacker@example.com' } });
  assert.equal(r.code, 200);
  assert.equal(t.sent.length, 1);
  assert.equal(t.sent[0].to, 'kid@example.com');
  assert.match(t.sent[0].subject, /Verify/);
  assert.ok(!t.sent[0].html.includes('"><b>'), 'the link is escaped in the HTML');
});

test('already verified students get no email', async () => {
  const t = setup();
  const r = await t.call({ headers: { authorization: 'Bearer done' }, body: { type: 'verify' } });
  assert.equal(r.body.already, true);
  assert.equal(t.sent.length, 0);
});

test('verify mail is limited to one a minute per student', async () => {
  let clock = 1000000;
  const t = setup({ now: () => clock });
  const go = () => t.call({ headers: { authorization: 'Bearer good' }, body: { type: 'verify' } });
  assert.equal((await go()).code, 200);
  assert.equal((await go()).code, 429);
  clock += 61000;
  assert.equal((await go()).code, 200);
  assert.equal(t.sent.length, 2);
});

test('password reset answers the same for unknown and known emails, and sends only for real accounts', async () => {
  const t = setup();
  const a = await t.call({ body: { type: 'reset', email: 'nobody@example.com' } });
  const b = await t.call({ body: { type: 'reset', email: 'kid@example.com' } });
  assert.equal(a.code, 200); assert.equal(b.code, 200);
  assert.deepEqual(a.body, b.body);
  assert.equal(t.sent.length, 1);
  assert.equal(t.sent[0].to, 'kid@example.com');
  assert.match(t.sent[0].subject, /Reset/);
});

test('a second reset request within a minute does not send again but looks the same', async () => {
  const t = setup();
  await t.call({ body: { type: 'reset', email: 'kid@example.com' } });
  const r = await t.call({ body: { type: 'reset', email: 'KID@example.com' } });
  assert.equal(r.code, 200);
  assert.equal(t.sent.length, 1);
});

test('one address cannot ask more than 20 times an hour', async () => {
  const t = setup();
  let last;
  for (let i = 0; i < 22; i++) last = await t.call({ headers: { 'x-forwarded-for': '1.2.3.4' }, body: { type: 'reset', email: `n${i}@example.com` } });
  assert.equal(last.code, 429);
});

test('missing configuration answers 503 so the website can fall back to Firebase emails', async () => {
  const handler = makeHandler({ getAuth() { throw new Error('no key'); }, getDb() {}, send() {}, env: { SITE_URL: SITE } });
  const res = { headers: {}, setHeader() {}, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
  await handler({ method: 'POST', headers: { origin: SITE }, body: { type: 'reset', email: 'a@b.co' } }, res);
  assert.equal(res.code, 503);
});

test('a failing mail server gives a plain 500 without details', async () => {
  const handler = makeHandler({
    getAuth: () => ({ generatePasswordResetLink: async () => 'https://x.example/r' }), getDb: () => ({ collection: () => ({ doc: () => ({ get: async () => ({ exists: false }), set: async () => {} }) }) }),
    send: async () => { throw new Error('smtp password wrong: secret'); }, env: { SITE_URL: SITE },
  });
  const res = { headers: {}, setHeader() {}, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
  await handler({ method: 'POST', headers: { origin: SITE }, body: { type: 'reset', email: 'a@b.co' } }, res);
  assert.equal(res.code, 500);
  assert.deepEqual(res.body, { ok: false });
});

test('email texts escape HTML and contain the link', () => {
  assert.equal(esc('<a href="x">&\''), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  const m = verifyMail('https://x.example/?a=1&b="2"');
  assert.ok(m.html.includes('&amp;b=&quot;2&quot;'));
  assert.ok(m.text.includes('https://x.example/?a=1&b="2"'));
  assert.match(resetMail('https://y.example').subject, /Reset your password/);
  assert.equal(emailOk('a@b.co'), true); assert.equal(emailOk('a b@c.co'), false);
});
