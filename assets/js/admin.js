// Omnicademy Skills: admin panel.
// Only people who have a document in Firestore at /admins/{their uid} can use it. The rules enforce this on the
// server. This page only hides things; it is never the thing that protects the data.

import {
  auth, db, firebaseConfig, onAuthStateChanged, signInWithEmailAndPassword, signOut,
  doc, getDoc, getDocs, setDoc, deleteDoc, updateDoc, collection, query, where, orderBy, limit,
  serverTimestamp, writeBatch, getCountFromServer,
} from './firebase.js';
import DEFAULTS from './defaults.js';
import { sendResetMail } from './mail.js';
import { $, $$, E, ok, clip, emailOk, slug, splitCourse, joinCourse, shrinkImage, photoOk, toCsv, withTimeout } from './lib.js';

let tab = 'overview', adminUser = null, dip = null;
const TEXT_KEYS = [['hero1', 'Home heading, line 1'], ['hero2', 'Home heading, line 2'], ['heroP', 'Home paragraph'], ['aboutH', 'About heading'], ['aboutP1', 'About paragraph 1'], ['aboutP2', 'About paragraph 2']];

/* ---------- small helpers ---------- */
const say = (t) => { $('#ast').textContent = t; };
const lab = (t) => E('label', 'lab', t);
const btn = (label, fn, cls) => { const b = E('button', 'abtn' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.onclick = fn; return b; };
function inp(v, max, fn) { const i = E('input'); i.value = v || ''; i.maxLength = max; i.oninput = () => fn(i.value); return i; }
function area(v, max, rows, fn) { const t = E('textarea'); t.maxLength = max; t.rows = rows; t.value = v || ''; t.oninput = () => fn(t.value); return t; }
function check(text, on, fn) {
  const c = E('input'), l = E('label', 'lab'); c.type = 'checkbox'; c.checked = !!on; c.onchange = () => fn(c.checked);
  l.append(c, document.createTextNode(text)); return l;
}
function confirmBtn(label, fn, cls) {
  const b = btn(label, () => {
    if (b.dataset.s) { delete b.dataset.s; b.textContent = label; fn(); return; }
    b.dataset.s = '1'; b.textContent = 'Tap again to confirm';
    setTimeout(() => { if (b.dataset.s) { delete b.dataset.s; b.textContent = label; } }, 3000);
  }, cls);
  return b;
}
const blocks = (t) => t.split(/\n\s*\n/).map((b) => b.split('\n').map((l) => l.trim()).filter(Boolean)).filter((b) => b.length);
const when = (ts) => (ts && ts.toDate ? ts.toDate().toLocaleString() : '');
const byOrder = (a, b) => (a.order || 0) - (b.order || 0);
const rows = async (name, ...c) => (await getDocs(query(collection(db, name), ...c))).docs.map((d) => ({ id: d.id, ...d.data() }));

function download(name, text, type) {
  const a = E('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* ---------- sign in ---------- */
// When Firestore does not answer, find out which part is blocked, so the message can say what to do.
async function diagnose() {
  const host = 'https://firestore.googleapis.com', proj = firebaseConfig.projectId, key = firebaseConfig.apiKey;
  const reach = async (url, method) => {
    try { await withTimeout(fetch(url, { mode: 'no-cors', cache: 'no-store', method }), 8000); return 'ok'; }
    catch (e) { return e && e.code === 'timeout' ? 'slow' : 'blocked'; }
  };
  const restUrl = `${host}/v1/projects/${proj}/databases/(default)/documents/site/config?key=${key}`;
  const chanUrl = `${host}/google.firestore.v1.Firestore/Listen/channel?VER=8&database=${encodeURIComponent(`projects/${proj}/databases/(default)`)}&RID=rpc&CVER=22&zx=${Date.now()}&t=1`;
  const [rest, chan] = await Promise.all([reach(restUrl, 'GET'), reach(chanUrl, 'POST')]);
  if (rest === 'blocked') return 'Your browser cannot reach Google (firestore.googleapis.com). Check your internet, then switch off ad blockers and the Brave Shields for this site.';
  if (rest === 'slow') return 'The connection to Google is very slow right now. Try again in a minute.';
  if (chan === 'blocked') return 'The browser is blocking the live Firestore connection. This is usually Brave Shields or an ad blocker. Switch Shields or the ad blocker OFF for this site and reload, or open the admin in Chrome or Edge.';
  let status = 0, text = '';
  try { const r = await withTimeout(fetch(restUrl, { cache: 'no-store' }), 8000); status = r.status; text = (await r.text()).slice(0, 400); } catch (e) { /* status stays 0 */ }
  if (status === 403) return 'Google refused the request (403). In Google Cloud > Credentials, the browser API key may be limited to other website addresses or other APIs. Add this site address and Cloud Firestore API. Also check App Check is not enforcing.';
  if (status === 404 && /database/i.test(text)) return 'The Firestore database (default) was not found. In Firebase > Firestore Database, create the database first.';
  return 'Firestore is reachable but did not answer in time. Reload and try again. If it keeps happening, send the red lines from the browser console (F12).';
}

const gGo = $('#gGo');
function gMsg(t, kind) { const e = $('#gErr'); e.textContent = t; e.className = 'aerr' + (kind ? ' ' + kind : ''); }
function authText(x) {
  const c = (x && x.code) || 'unknown';
  const m = {
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/wrong-password': 'Wrong email or password.',
    'auth/user-not-found': 'Wrong email or password.',
    'auth/invalid-email': 'Wrong email or password.',
    'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
    'auth/network-request-failed': 'No internet connection, or the browser blocked the request.',
    'auth/operation-not-allowed': 'Email/Password sign-in is switched off. Switch it on in Firebase > Authentication > Sign-in method.',
    'auth/unauthorized-domain': 'This website address is not in Firebase > Authentication > Settings > Authorized domains.',
    'auth/user-disabled': 'This account is disabled in Firebase.',
    timeout: 'No answer from Firebase after 20 seconds. Check your internet, switch off ad or shield blockers for this site, and look for red messages in the browser console (F12).',
  }[c] || 'Could not sign in.';
  return `${m} (${c})`;
}
gGo.onclick = async () => {
  const e = $('#gEmail').value.trim(), p = $('#gPw').value;
  if (!emailOk(e) || !p) { gMsg('Enter your email and password.'); return; }
  gGo.disabled = true; gGo.classList.add('busy'); gGo.textContent = 'Signing in…'; gMsg('Signing in…', 'info');
  const slow = setTimeout(() => gMsg('Still working… this is slower than usual.', 'info'), 7000);
  try { await withTimeout(signInWithEmailAndPassword(auth, e, p), 20000); gMsg('Signed in. Checking admin access…', 'info'); }
  catch (x) { gMsg(authText(x)); }
  clearTimeout(slow); gGo.disabled = false; gGo.classList.remove('busy'); gGo.textContent = 'Sign in';
};
$('#gForgot').onclick = async (ev) => {
  ev.preventDefault(); const e = $('#gEmail').value.trim();
  if (!emailOk(e)) { gMsg('Type your email above first.'); return; }
  gMsg('Sending…', 'info');
  try { await withTimeout(sendResetMail(e), 25000); gMsg('If this email has an account, a reset link is on its way. Look in spam too.', 'info'); }
  catch (x) { const c = x && x.code; gMsg(c === 'timeout' || c === 'auth/network-request-failed' ? 'Could not send. Check your internet and try again.' : 'If this email has an account, a reset link is on its way. Look in spam too.', c === 'timeout' || c === 'auth/network-request-failed' ? '' : 'info'); }
};

onAuthStateChanged(auth, async (u) => {
  adminUser = null;
  if (u) {
    gMsg('Checking admin access…', 'info');
    try { const s = await withTimeout(getDoc(doc(db, 'admins', u.uid)), 15000); if (s.exists()) adminUser = u; }
    catch (e) {
      const c = (e && e.code) || 'unknown';
      gMsg(c === 'permission-denied' ? 'Firestore rules blocked reading /admins. Publish firestore.rules in Firebase > Firestore > Rules. (permission-denied)'
        : c === 'timeout' || c === 'unavailable' ? 'Firestore did not answer. Checking why… (' + c + ')'
        : `Could not check admin access. (${c})`, c === 'timeout' || c === 'unavailable' ? 'info' : '');
      if (c === 'timeout' || c === 'unavailable') { const why = await diagnose(); gMsg(why + ' (' + c + ')'); }
      await signOut(auth); return;
    }
    if (!adminUser) { gMsg('Signed in, but this account is not an admin yet. In Firestore create the document admins/' + u.uid + ' (README step 6).'); await signOut(auth); return; }
  }
  $('#gate').hidden = !!adminUser; $('#app').hidden = !adminUser;
  if (adminUser) { $('#who').textContent = adminUser.email; pane(); }
});

$('#out').onclick = () => signOut(auth);
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); dip = e; });
$('#inst').onclick = () => {
  if (dip) { dip.prompt(); dip.userChoice.catch(() => {}); dip = null; return; }
  say('To install: in Chrome open the menu and choose Install app (or Add to Home screen). On iPhone: Share, then Add to Home Screen.');
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/admin/sw.js', { scope: '/admin/' }).catch(() => {});

/* ---------- tabs ---------- */
const TABS = [['overview', 'Overview'], ['courses', 'Courses'], ['site', 'Site'], ['team', 'Team'], ['projects', 'Projects'], ['students', 'Students'], ['certs', 'Certificates'], ['feedback', 'Feedback'], ['backup', 'Backup']];
const T = $('#tabs');
TABS.forEach(([k, name]) => { const b = btn(name, () => { tab = k; pane(); }); b.dataset.t = k; T.append(b); });

function pane() {
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
  const P = $('#pane'); P.textContent = ''; say('');
  const fn = { overview: pOverview, courses: pCourses, site: pSite, team: () => pPeople(P, 'team'), projects: () => pPeople(P, 'projects'), students: pStudents, certs: pCerts, feedback: pFeedback, backup: pBackup }[tab];
  Promise.resolve(fn(P)).catch(() => say('Something went wrong loading this tab. Check your internet and try again.'));
}

/* ---------- overview ---------- */
async function pOverview(P) {
  const count = async (name, ...c) => { try { return (await getCountFromServer(query(collection(db, name), ...c))).data().count; } catch (e) { return '?'; } };
  const [users, pend, fb, cs, live] = await Promise.all([
    count('users'), count('certificates', where('status', '==', 'pending')), count('feedback'), count('courses'), count('courses', where('published', '==', true)),
  ]);
  const g = E('div', 'stats');
  [['Students', users], ['Certificates to verify', pend], ['Feedback', fb], ['Courses', `${live} live / ${cs}`]].forEach(([n, v]) => { const c = E('div', 'stat2'); c.append(E('b', null, String(v)), E('small', null, n)); g.append(c); });
  P.append(g);
  let conf = DEFAULTS.config, teamN = 0;
  try { const s = await getDoc(doc(db, 'site', 'config')); if (s.exists()) conf = s.data(); } catch (e) { /* defaults */ }
  try { teamN = (await getDocs(collection(db, 'team'))).size; } catch (e) { /* 0 */ }
  const s = conf.settings || {};
  const list = [[cs > 0, 'Starter content loaded (Backup tab)'], [live > 0, 'At least one course is published'], [ok(s.wa) && s.wa !== 'https://chat.whatsapp.com/', 'WhatsApp group link set'],
    [!!s.privacy, 'Privacy note written'], [teamN > 0, 'Team added'], [ok(s.teamForm), '"Join our team" form link set']];
  const box = E('div', 'row blk'), n = list.filter((x) => x[0]).length;
  box.append(E('b', null, 'Setup checklist'));
  list.forEach(([done, t]) => { const l = E('div', 'chk' + (done ? ' ok' : '')); l.append(E('span', 'dot'), E('span', null, t)); box.append(l); });
  box.append(E('small', 'fbs', `${n} of ${list.length} done`)); P.append(box);
}

/* ---------- courses ---------- */
let rcnt = 0;
function qList(list) {
  const wrap = E('div', 'mcqb');
  function draw() {
    wrap.textContent = '';
    list.forEach((q, qi) => {
      const box = E('div', 'qed'), g = 'r' + (++rcnt);
      box.append(E('b', null, 'Question ' + (qi + 1)), inp(q.q, 200, (v) => { q.q = v; }));
      while (q.opts.length < 2) q.opts.push('');
      q.opts.forEach((o, k) => {
        const r = E('div', 'orow'), rd = E('input');
        rd.type = 'radio'; rd.name = g; rd.checked = q.a === k; rd.title = 'Right answer'; rd.onchange = () => { q.a = k; };
        r.append(rd, inp(o, 120, (v) => { q.opts[k] = v; }));
        if (q.opts.length > 2) r.append(btn('×', () => { q.opts.splice(k, 1); q.a = q.a === k ? -1 : (q.a > k ? q.a - 1 : q.a); draw(); }, 'sm'));
        box.append(r);
      });
      const tl = E('div', 'acts'); tl.style.marginTop = '10px';
      if (q.opts.length < 5) tl.append(btn('Add answer', () => { q.opts.push(''); draw(); }, 'sm'));
      tl.append(btn('Remove question', () => { list.splice(qi, 1); draw(); }, 'sm dng'));
      box.append(E('small', 'fbs', 'Tick the circle next to the right answer.'), tl); wrap.append(box);
    });
    wrap.append(btn('Add question', () => { list.push({ q: '', opts: ['', ''], a: 0 }); draw(); }, 'sm'));
  }
  draw(); return wrap;
}

function lvList(levels) {
  const wrap = E('div'); let open = -1;
  function draw() {
    wrap.textContent = '';
    levels.forEach((l, i) => {
      const card = E('div', 'lvl'), head = E('div', 'lvh'), a = E('div', 'acts'), ttl = E('b', null, (i + 1) + '. ' + (l.title || 'New level'));
      head.append(ttl);
      a.append(btn(open === i ? 'Close' : 'Edit', () => { open = open === i ? -1 : i; draw(); }, 'sm'));
      if (i > 0) a.append(btn('Up', () => { levels.splice(i - 1, 2, levels[i], levels[i - 1]); open = i - 1; draw(); }, 'sm'));
      if (i < levels.length - 1) a.append(btn('Down', () => { levels.splice(i, 2, levels[i + 1], levels[i]); open = i + 1; draw(); }, 'sm'));
      a.append(confirmBtn('Remove', () => { levels.splice(i, 1); open = -1; draw(); }, 'sm dng'));
      head.append(a); card.append(head);
      if (open === i) {
        const b = E('div', 'lvb');
        b.append(lab('Level title'), inp(l.title, 100, (v) => { l.title = v; ttl.textContent = (i + 1) + '. ' + (v || 'New level'); }),
          lab('Goal (one short line, shown on the course page)'), inp(l.task, 200, (v) => { l.task = v; }),
          lab('Lesson description (leave a blank line between paragraphs)'), area(l.desc, 3000, 6, (v) => { l.desc = v; }),
          lab('What to do: one step per line'), area(l.steps.join('\n'), 1200, 4, (v) => { l.steps = v.split('\n'); }),
          lab('Free tool'), inp(l.tool, 80, (v) => { l.tool = v; }), lab('Time (for example 15 min)'), inp(l.time, 30, (v) => { l.time = v; }),
          lab('Video link (YouTube or another https:// link)'), inp(l.video, 300, (v) => { l.video = v; }),
          lab('Questions after the lesson (1 or 2 are enough)'), qList(l.mcq));
        card.append(b);
      }
      wrap.append(card);
    });
    wrap.append(btn('Add level', () => { levels.push({ title: '', task: '', desc: '', tool: '', time: '', steps: [], video: '', mcq: [] }); open = levels.length - 1; draw(); }, 'sm'));
  }
  draw(); return wrap;
}

async function pCourses(P) {
  const list = (await rows('courses')).sort(byOrder);
  async function edit(id) {
    let f;
    if (id) {
      const [c, l, k] = await Promise.all([getDoc(doc(db, 'courses', id)), getDoc(doc(db, 'lessons', id)), getDoc(doc(db, 'keys', id))]);
      f = joinCourse(c.data() || {}, l.exists() ? l.data() : {}, k.exists() ? k.data() : {});
    } else f = joinCourse({ title: '', desc: '', tags: [], levels: [], learn: [], published: false, order: list.length + 1 }, {}, {});
    P.textContent = ''; form(id, f);
  }
  function form(id, f) {
    const box = E('div', 'row blk'), sel = E('select');
    [['open', 'Open'], ['soon', 'Coming soon']].forEach(([v, t]) => { const o = E('option', null, t); o.value = v; sel.append(o); });
    sel.value = f.status; sel.onchange = () => { f.status = sel.value; };
    box.append(E('b', null, id ? 'Edit course' : 'Add a course'), lab('Course title'), inp(f.title, 100, (v) => { f.title = v; }),
      lab('Description'), area(f.desc, 700, 4, (v) => { f.desc = v; }), lab('Topics (comma separated)'), inp(f.tags.join(', '), 200, (v) => { f.tags = v.split(','); }),
      lab('Status'), sel, lab('Batch or start date (optional)'), inp(f.batch, 80, (v) => { f.batch = v; }),
      lab('What students will learn (one point per line)'), area(f.learn.join('\n'), 600, 4, (v) => { f.learn = v.split('\n'); }),
      check('Published (visible on the website)', f.published, (v) => { f.published = v; }),
      lab('Levels and lessons'), lvList(f.lv),
      lab('Final quiz (optional). Students must pass it before they can claim the certificate.'), qList(f.fq));
    const bar = E('div', 'bar2');
    bar.append(btn('Save course', async () => {
      if (!f.title.trim()) { say('Course title is required.'); return; }
      if (f.lv.some((l) => (l.video || '').trim() && !ok(l.video.trim()))) { say('A video link must start with https://'); return; }
      const cid = id || (slug(f.title) || 'course') + '-' + Math.random().toString(36).slice(2, 6);
      const r = splitCourse({ ...f, order: f.order || list.length + 1 });
      try {
        const b = writeBatch(db);
        b.set(doc(db, 'courses', cid), r.course); b.set(doc(db, 'lessons', cid), r.lessons); b.set(doc(db, 'keys', cid), r.keys);
        await b.commit();
        tab = 'courses'; pane(); say(r.skip > 0 ? `Saved, but ${r.skip} unfinished item(s) were skipped. A question needs its text, two answers and a ticked right answer. A level needs a title.` : 'Saved. It is live now.');
      } catch (e) { say('Could not save. Check that you are signed in as an admin.'); }
    }, 'pri'), btn('Cancel', () => pane()));
    box.append(bar); P.append(box);
  }
  P.append(btn('Add a course', () => edit(null)));
  list.forEach((c, i) => {
    const r = E('div', 'row'), t = E('div'), a = E('div', 'acts');
    t.append(E('b', null, c.title + (c.published ? '' : '  (hidden)')), E('br'), E('small', null, `${(c.levels || []).length} levels · ${c.finalCount || 0} final questions · ${c.status === 'soon' ? 'Coming soon' : 'Open'}`));
    a.append(btn('Edit', () => edit(c.id), 'sm'),
      btn(c.published ? 'Hide' : 'Publish', async () => { await updateDoc(doc(db, 'courses', c.id), { published: !c.published }); pane(); }, 'sm'));
    const swap = async (o) => { const b = writeBatch(db); b.update(doc(db, 'courses', c.id), { order: o.order || 0 }); b.update(doc(db, 'courses', o.id), { order: c.order || 0 }); await b.commit(); pane(); };
    if (i > 0) a.append(btn('Up', () => swap(list[i - 1]), 'sm'));
    if (i < list.length - 1) a.append(btn('Down', () => swap(list[i + 1]), 'sm'));
    a.append(confirmBtn('Remove', async () => { const b = writeBatch(db); ['courses', 'lessons', 'keys'].forEach((n) => b.delete(doc(db, n, c.id))); await b.commit(); pane(); }, 'sm dng'));
    r.append(t, a); P.append(r);
  });
  if (!list.length) P.append(E('p', 'lead', 'No courses yet. Open the Backup tab and load the starter content, or add your first course.'));
}

/* ---------- site content ---------- */
async function pSite(P) {
  let conf = DEFAULTS.config;
  try { const s = await getDoc(doc(db, 'site', 'config')); if (s.exists()) conf = s.data(); } catch (e) { /* defaults */ }
  const wl = { on: false, title: '', message: '', linkLabel: '', linkUrl: '', video: '', always: false, ...(conf.welcome || {}) };
  const c = { settings: { ...DEFAULTS.config.settings, ...(conf.settings || {}) }, text: { ...(conf.text || {}) }, faq: (conf.faq || []).map((x) => ({ ...x })), events: (conf.events || []).map((x) => ({ ...x })), quotes: (conf.quotes || []).map((x) => ({ ...x })), social: (conf.social || []).map((x) => ({ ...x })) };
  const s = c.settings, box = E('div', 'row blk');
  const set = (k) => (v) => { s[k] = v.trim(); };
  box.append(E('b', null, 'Settings'),
    lab('WhatsApp group link (https://)'), inp(s.wa, 300, set('wa')),
    lab('"Join our team" form link, for example a Google Form (https://). The section shows only when this is set.'), inp(s.teamForm, 400, set('teamForm')),
    lab('Privacy note shown above the feedback form (clear it to hide)'), area(s.privacy, 500, 3, set('privacy')),
    lab('Announcement bar text'), area(s.banner, 200, 2, set('banner')),
    check('Show the announcement bar', s.bannerOn, (v) => { s.bannerOn = v; }),
    check('Registration is open', s.regOpen !== false, (v) => { s.regOpen = v; }));
  P.append(box);

  const wb = E('div', 'row blk'), pv = E('a', 'abtn sm', 'Preview on the website');
  pv.href = '/?welcome=preview'; pv.target = '_blank'; pv.rel = 'noopener';
  wb.append(E('b', null, 'Welcome screen'),
    E('p', 'fbs', 'Shown when someone opens the website: your message is typed out on the green-lines background. Save first, then press Preview.'),
    check('Show the welcome screen', wl.on, (v) => { wl.on = v; }),
    lab('Title (typed first)'), inp(wl.title, 80, (v) => { wl.title = v; }),
    lab('Message'), area(wl.message, 400, 4, (v) => { wl.message = v; }),
    lab('Button text (optional), for example Join the WhatsApp group'), inp(wl.linkLabel, 40, (v) => { wl.linkLabel = v; }),
    lab('Button link (https://, optional)'), inp(wl.linkUrl, 300, (v) => { wl.linkUrl = v; }),
    lab('Video link (YouTube, optional)'), inp(wl.video, 300, (v) => { wl.video = v; }),
    check('Show it on every visit (otherwise each visitor sees it once, until you change it)', wl.always, (v) => { wl.always = v; }), pv);
  P.append(wb);

  const tb = E('div', 'row blk'); tb.append(E('b', null, 'Home and About text'), E('p', 'fbs', 'Clear a box to go back to the original text.'));
  TEXT_KEYS.forEach(([k, name]) => tb.append(lab(name), area(c.text[k] || '', 900, 3, (v) => { v = v.trim(); if (v) c.text[k] = v; else delete c.text[k]; })));
  P.append(tb);

  const blockBox = (title, hint, arr, toT, fromB) => {
    let v = arr.map(toT).join('\n\n'); const b = E('div', 'row blk');
    b.append(E('b', null, title), E('p', 'fbs', hint), area(v, 12000, 10, (x) => { v = x; arr.length = 0; blocks(v).map(fromB).forEach((y) => arr.push(y)); }));
    return b;
  };
  P.append(blockBox('FAQ', 'First line of a block is the question, the next lines are the answer. Leave a blank line between questions.', c.faq,
    (x) => x.q + '\n' + x.a, (b) => ({ q: clip(b[0], 200), a: clip(b.slice(1).join(' '), 800) })));
  P.append(blockBox('Footer links', 'First line the name (Instagram, YouTube), second line the https:// link. Leave a blank line between links.', c.social,
    (x) => x.label + '\n' + x.url, (b) => ({ label: clip(b[0], 40), url: clip(b[1], 300) })));
  P.append(blockBox('Events and batches', 'Line 1 title, line 2 date as YYYY-MM-DD, line 3 a short note, line 4 an https:// link (optional). Past events hide on their own.', c.events,
    (x) => [x.title, x.date, x.note, x.link].filter(Boolean).join('\n'), (b) => ({ title: clip(b[0], 100), date: /^\d{4}-\d{2}-\d{2}$/.test(b[1] || '') ? b[1] : '', note: clip(/^\d{4}-/.test(b[1] || '') ? b[2] : b[1], 200), link: ok(b[b.length - 1]) ? b[b.length - 1] : '' })));
  P.append(blockBox('Student voices', 'Line 1 what the student said, line 2 first name only, line 3 class (optional). Add only with a parent or guardian\'s consent. Leave a blank line between voices.', c.quotes,
    (x) => [x.text, x.by, x.cls].filter(Boolean).join('\n'), (b) => ({ text: clip(b[0], 300), by: clip(b[1] || 'Student', 40), cls: clip(b[2], 3) })));

  P.append(btn('Save site content', async () => {
    if (s.wa && !ok(s.wa)) { say('The WhatsApp link must start with https://'); return; }
    if (s.teamForm && !ok(s.teamForm)) { say('The "Join our team" link must start with https://'); return; }
    if ((wl.linkUrl || '').trim() && !ok(wl.linkUrl.trim())) { say('The welcome button link must start with https://'); return; }
    if ((wl.video || '').trim() && !ok(wl.video.trim())) { say('The welcome video link must start with https://'); return; }
    const clean = {
      settings: { wa: s.wa || '', teamForm: s.teamForm || '', privacy: clip(s.privacy, 500), banner: clip(s.banner, 200), bannerOn: !!s.bannerOn, regOpen: s.regOpen !== false },
      welcome: { on: !!wl.on, title: clip(wl.title, 80), message: clip(wl.message, 400), linkLabel: clip(wl.linkLabel, 40), linkUrl: (wl.linkUrl || '').trim(), video: (wl.video || '').trim(), always: !!wl.always },
      text: c.text, faq: c.faq.filter((x) => x.q).slice(0, 40), events: c.events.filter((x) => x.title).slice(0, 40),
      quotes: c.quotes.filter((x) => x.text).slice(0, 40), social: c.social.filter((x) => x.label && ok(x.url)).slice(0, 10),
    };
    try { await setDoc(doc(db, 'site', 'config'), clean); say('Saved. The website shows it now.'); } catch (e) { say('Could not save. Check that you are signed in as an admin.'); }
  }, 'pri'));
}

/* ---------- team and projects (with photos) ---------- */
const PEOPLE = {
  team: { title: 'team member', fields: [['name', 'Name', 60], ['role', 'Role', 80], ['bio', 'Short bio', 400, 'area']], label: (x) => x.name, sub: (x) => x.role, consent: false },
  projects: { title: 'student project', fields: [['title', 'Project title', 100], ['by', 'Student first name only', 40], ['course', 'Course (optional)', 60], ['desc', 'Short description', 300, 'area'], ['link', 'Project link (optional, https://)', 300]], label: (x) => x.title, sub: (x) => 'By ' + x.by, consent: true },
};
async function pPeople(P, col) {
  const cfg = PEOPLE[col], list = (await rows(col)).sort(byOrder);
  function form(item) {
    P.textContent = '';
    const f = item ? { ...item } : { img: '' }, box = E('div', 'row blk'), st = E('p', 'fbs'), pv = E('img', 'tph');
    let okc = !cfg.consent;
    const show = () => { pv.hidden = !photoOk(f.img); if (photoOk(f.img)) pv.src = f.img; };
    show();
    box.append(E('b', null, (item ? 'Edit ' : 'Add a ') + cfg.title));
    cfg.fields.forEach(([k, name, max, kind]) => { f[k] = f[k] || ''; box.append(lab(name), kind === 'area' ? area(f[k], max, 3, (v) => { f[k] = v; }) : inp(f[k], max, (v) => { f[k] = v; })); });
    const fi = E('input'); fi.type = 'file'; fi.accept = 'image/*';
    fi.onchange = async () => {
      const x = fi.files[0]; if (!x) return; st.textContent = 'Preparing the photo...';
      try { f.img = await shrinkImage(x); show(); st.textContent = 'Photo added.'; } catch (e) { st.textContent = 'Could not use that photo. Try a smaller one.'; }
    };
    box.append(lab(col === 'team' ? 'Photo (only with the person\'s permission)' : 'Photo of the work, not of the student'), pv, fi, btn('Remove photo', () => { f.img = ''; fi.value = ''; show(); }, 'sm'), st);
    if (cfg.consent && !item) box.append(check('A parent or guardian agreed to this being shown', false, (v) => { okc = v; }));
    box.append(btn('Save', async () => {
      const first = cfg.fields[0][0];
      if (!clip(f[first], 100)) { say('The first field is required.'); return; }
      if (!okc) { say('Please confirm the parent or guardian\'s consent.'); return; }
      if (f.link && !ok(f.link)) { say('The link must start with https://'); return; }
      const out = { order: item ? item.order : list.length + 1, img: f.img || '' };
      cfg.fields.forEach(([k, , max]) => { out[k] = clip(f[k], max); });
      try { await setDoc(doc(db, col, item ? item.id : col[0] + Date.now().toString(36)), out); pane(); say('Saved.'); } catch (e) { say('Could not save. Check that you are signed in as an admin.'); }
    }, 'pri'), btn('Cancel', () => pane()));
    P.append(box);
  }
  P.append(btn('Add a ' + cfg.title, () => form(null)));
  list.forEach((x, i) => {
    const r = E('div', 'row'), t = E('div'), a = E('div', 'acts');
    t.append(E('b', null, cfg.label(x)), E('br'), E('small', null, cfg.sub(x) + (photoOk(x.img) ? ' · photo' : '')));
    a.append(btn('Edit', () => form(x), 'sm'));
    const swap = async (o) => { const b = writeBatch(db); b.update(doc(db, col, x.id), { order: o.order || 0 }); b.update(doc(db, col, o.id), { order: x.order || 0 }); await b.commit(); pane(); };
    if (i > 0) a.append(btn('Up', () => swap(list[i - 1]), 'sm'));
    if (i < list.length - 1) a.append(btn('Down', () => swap(list[i + 1]), 'sm'));
    a.append(confirmBtn('Remove', async () => { await deleteDoc(doc(db, col, x.id)); pane(); }, 'sm dng'));
    r.append(t, a); P.append(r);
  });
  if (!list.length) P.append(E('p', 'lead', 'Nothing here yet.'));
}

/* ---------- students ---------- */
async function pStudents(P) {
  const list = await rows('users', orderBy('createdAt', 'desc'), limit(500));
  const head = E('div', 'row'); head.append(E('b', null, `${list.length} students (latest 500)`),
    btn('Download list (CSV)', () => download('students.csv', toCsv([['Name', 'Class', 'City', 'Joined']].concat(list.map((x) => [x.name, x.cls, x.city, when(x.createdAt)]))), 'text/csv'), 'sm'));
  P.append(head);
  const courses = await rows('courses');
  list.forEach((x) => {
    const r = E('div', 'row'), t = E('div'), a = E('div', 'acts');
    t.append(E('b', null, x.name), E('br'), E('small', null, `Class ${x.cls} · ${x.city} · ${when(x.createdAt)}`));
    a.append(btn('Progress', async () => {
      const at = await rows('attempts', where('uid', '==', x.id));
      const lines = courses.map((c) => `${c.title}: ${at.filter((y) => y.courseId === c.id && /^L/.test(y.key)).length} of ${(c.levels || []).length} quizzes passed${c.finalCount ? (at.some((y) => y.courseId === c.id && y.key === 'F') ? ', final quiz passed' : ', final quiz not passed') : ''}`);
      say(lines.join('  |  ') || 'No courses yet.');
    }, 'sm'),
    confirmBtn('Reset progress', async () => {
      const [a1, p1] = await Promise.all([rows('attempts', where('uid', '==', x.id)), rows('progress', where('uid', '==', x.id))]);
      const b = writeBatch(db); a1.forEach((y) => b.delete(doc(db, 'attempts', y.id))); p1.forEach((y) => b.delete(doc(db, 'progress', y.id))); await b.commit(); say('Progress reset for ' + x.name + '.');
    }, 'sm dng'),
    confirmBtn('Delete data', async () => {
      const [a1, p1] = await Promise.all([rows('attempts', where('uid', '==', x.id)), rows('progress', where('uid', '==', x.id))]);
      const b = writeBatch(db); a1.forEach((y) => b.delete(doc(db, 'attempts', y.id))); p1.forEach((y) => b.delete(doc(db, 'progress', y.id))); b.delete(doc(db, 'users', x.id)); await b.commit();
      pane(); say('Data deleted. To remove the login too, delete the user in Firebase console > Authentication.');
    }, 'sm dng'));
    r.append(t, a); P.append(r);
  });
  if (!list.length) P.append(E('p', 'lead', 'No students yet.'));
}

/* ---------- certificates ---------- */
async function pCerts(P) {
  const list = await rows('certificates', orderBy('createdAt', 'desc'), limit(200));
  P.append(E('p', 'fbs', 'A student can only create a certificate after passing the final quiz. Press Evidence to see their quiz passes before you verify.'));
  list.forEach((x) => {
    const r = E('div', 'row'), t = E('div'), a = E('div', 'acts');
    t.append(E('b', null, x.name), E('br'), E('small', null, `${x.courseTitle} · ${x.status} · ${when(x.createdAt)}`));
    a.append(btn('Evidence', async () => {
      const at = await rows('attempts', where('uid', '==', x.uid));
      const mine = at.filter((y) => y.courseId === x.courseId).map((y) => y.key).sort();
      say(`${x.name}: passed quizzes ${mine.join(', ') || 'none'} (L = level quiz, F = final quiz).`);
    }, 'sm'));
    if (x.status !== 'verified') a.append(btn('Verify', async () => { await updateDoc(doc(db, 'certificates', x.id), { status: 'verified', verifiedAt: serverTimestamp() }); pane(); }, 'sm'));
    if (x.status !== 'revoked') a.append(confirmBtn('Withdraw', async () => { await updateDoc(doc(db, 'certificates', x.id), { status: 'revoked' }); pane(); }, 'sm dng'));
    a.append(confirmBtn('Delete', async () => { await deleteDoc(doc(db, 'certificates', x.id)); pane(); }, 'sm dng'));
    r.append(t, a); P.append(r);
  });
  if (!list.length) P.append(E('p', 'lead', 'No certificates yet.'));
}

/* ---------- feedback ---------- */
async function pFeedback(P) {
  const list = await rows('feedback', orderBy('at', 'desc'), limit(200));
  list.forEach((x) => {
    const r = E('div', 'row'), t = E('div'), m = E('p', null, x.message);
    m.style.margin = '6px 0 0';
    t.append(E('b', null, x.name || 'Student'), E('br'), E('small', null, when(x.at)), m);
    r.append(t, confirmBtn('Delete', async () => { await deleteDoc(doc(db, 'feedback', x.id)); pane(); }, 'sm dng')); P.append(r);
  });
  if (!list.length) P.append(E('p', 'lead', 'No feedback yet.'));
}

/* ---------- backup, restore, starter content ---------- */
const ALL = ['courses', 'lessons', 'keys', 'team', 'projects'];
async function pBackup(P) {
  const box = E('div', 'row blk');
  box.append(E('b', null, 'Download a backup'), E('p', 'fbs', 'Saves the website content, courses, lessons and answer keys as one file. It does not include student data. Keep the file private: it contains the quiz answers.'));
  box.append(btn('Download backup', async () => {
    const out = { version: 1, savedAt: new Date().toISOString() };
    try { const s = await getDoc(doc(db, 'site', 'config')); out.site = s.exists() ? s.data() : null; } catch (e) { out.site = null; }
    for (const n of ALL) out[n] = await rows(n);
    download('omnicademy-backup-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(out), 'application/json'); say('Backup downloaded.');
  }, 'pri'));
  P.append(box);

  const rb = E('div', 'row blk'), fi = E('input'); fi.type = 'file'; fi.accept = 'application/json,.json';
  rb.append(E('b', null, 'Restore a backup'), E('p', 'fbs', 'This replaces the website content, courses, lessons and answer keys with the ones in the file.'), fi);
  rb.append(confirmBtn('Restore now', async () => {
    const f = fi.files[0]; if (!f) { say('Choose a backup file first.'); return; }
    try {
      const d = JSON.parse(await f.text());
      if (!d || d.version !== 1) throw new Error('bad');
      const ops = [];
      if (d.site) ops.push([doc(db, 'site', 'config'), d.site]);
      ALL.forEach((n) => (d[n] || []).forEach((x) => { const { id, ...rest } = x; ops.push([doc(db, n, id), rest]); }));
      for (let i = 0; i < ops.length; i += 400) { const b = writeBatch(db); ops.slice(i, i + 400).forEach(([r, v]) => b.set(r, v)); await b.commit(); }
      say('Restored ' + ops.length + ' items.');
    } catch (e) { say('That file could not be restored.'); }
  }, 'dng'));
  P.append(rb);

  const sb = E('div', 'row blk');
  sb.append(E('b', null, 'Load starter content'), E('p', 'fbs', 'Puts the first courses, FAQ, team names and a sample project into the website. Do this once, on a new site. It overwrites items with the same names.'));
  sb.append(confirmBtn('Load starter content', async () => {
    try {
      const b = writeBatch(db);
      b.set(doc(db, 'site', 'config'), DEFAULTS.config);
      DEFAULTS.courses.forEach((c) => { b.set(doc(db, 'courses', c.id), c.course); b.set(doc(db, 'lessons', c.id), c.lessons); b.set(doc(db, 'keys', c.id), c.keys); });
      DEFAULTS.team.forEach((t) => { const { id, ...r } = t; b.set(doc(db, 'team', id), r); });
      DEFAULTS.projects.forEach((p) => { const { id, ...r } = p; b.set(doc(db, 'projects', id), r); });
      await b.commit(); say('Starter content loaded. Add photos in the Team and Projects tabs.');
    } catch (e) { say('Could not load it. Check that you are signed in as an admin.'); }
  }, 'pri'));
  P.append(sb);
}
