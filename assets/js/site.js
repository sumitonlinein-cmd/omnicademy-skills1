// Omnicademy Skills: public site and student app.
// All text from users or from the database is put on the page with textContent, never as HTML.

import {
  auth, db, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
  deleteUser, reload,
  doc, getDoc, getDocs, setDoc, addDoc, collection, query, where, serverTimestamp, arrayUnion, writeBatch,
} from './firebase.js';
import DEFAULTS from './defaults.js';
import { sendVerifyMail, sendResetMail } from './mail.js';
import { $, $$, E, ok, emailOk, shuffle, ytId, clip, photoOk, withTimeout } from './lib.js';

const SITE = 'Omnicademy Skills';
const TEXT_KEYS = ['hero1', 'hero2', 'heroP', 'aboutH', 'aboutP1', 'aboutP2'];
const CHK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const OKSVG = '<svg class="ok" viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l8 8 14-16"/></svg>';

let cfg = DEFAULTS.config;
let courses = [], team = [], projects = [], coursesLoaded = false;
let user = null, profile = null, attempts = new Set(), prog = {};
const lessonCache = {};
let pending = null, prevHash = '#home', curId = null, lastMail = 0;

const btn = (label, fn, cls) => { const b = E('button', 'abtn' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.onclick = fn; return b; };
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- overlays ---------- */
const AU = E('div'); AU.id = 'authRoot'; AU.hidden = true;
const CR = E('div'); CR.id = 'courseRoot'; CR.hidden = true;
const FR = E('div'); FR.id = 'flowRoot'; FR.hidden = true;
const WR = E('div'); WR.id = 'welcomeRoot'; WR.hidden = true;
document.body.append(AU, CR, FR, WR);

function sync() { document.documentElement.style.overflow = (!AU.hidden || !CR.hidden || !FR.hidden || !WR.hidden) ? 'hidden' : ''; }
function toast(t) {
  let x = $('#toast');
  if (!x) { x = E('div'); x.id = 'toast'; x.setAttribute('role', 'status'); document.body.append(x); }
  x.textContent = t; x.classList.remove('on'); void x.offsetWidth; x.classList.add('on');
  clearTimeout(x._t); x._t = setTimeout(() => x.classList.remove('on'), 3400);
}
function shake(el) {
  if (!reduced() && el.animate) el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }], { duration: 380 });
}
function closeFlow() { FR.hidden = true; FR.textContent = ''; sync(); if (CR._paint && !CR.hidden) CR._paint(); }
function flowCard() {
  const card = E('div', 'acard'), x = E('a', 'aclose');
  x.href = '#'; x.setAttribute('aria-label', 'Close'); x.onclick = (e) => { e.preventDefault(); closeFlow(); };
  card.append(x); FR.textContent = ''; FR.append(card); FR.hidden = false; sync(); FR.scrollTop = 0;
  return card;
}

/* ---------- reveal on scroll ---------- */
const io = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { threshold: 0.12 });
function reveal() { $$('.rv:not(.in)').forEach((el, i) => { el.style.transitionDelay = (i % 3) * 90 + 'ms'; io.observe(el); }); }

/* ---------- progress helpers ---------- */
const levelsOf = (c) => c.levels || [];
function doneSet(c) {
  const s = new Set(prog[c.id] || []);
  levelsOf(c).forEach((l, i) => { if (attempts.has(`${c.id}_L${i}`)) s.add(i); });
  return s;
}
const doneCount = (c) => [...doneSet(c)].filter((i) => i < levelsOf(c).length).length;
const complete = (c) => levelsOf(c).length > 0 && doneCount(c) === levelsOf(c).length && (!c.finalCount || attempts.has(`${c.id}_F`));
const statTxt = (c) => (c.status === 'soon' ? 'Coming soon' : 'Open') + (c.batch ? ' · ' + c.batch : '');
const statPub = (c) => { const n = levelsOf(c).length; return statTxt(c) + (n ? ` · ${doneCount(c)} of ${n} levels done` : ''); };
const need = (c) => `Finish all ${levelsOf(c).length} levels${c.finalCount ? ' and the final quiz' : ''} of ${c.title} to claim your certificate.`;
const regOn = () => (cfg.settings || {}).regOpen !== false;
function chips(c) { const d = E('div'); (c.tags || []).forEach((t) => d.append(E('span', 'chip', t))); return d; }

/* ---------- public content ---------- */
function mergeCfg(r) {
  return { settings: { ...DEFAULTS.config.settings, ...(r.settings || {}) }, text: r.text || {}, faq: r.faq || [], events: r.events || [], quotes: r.quotes || [], social: r.social || [], welcome: r.welcome || null };
}

function renderConfig() {
  const s = cfg.settings || {};
  $$('[data-wa]').forEach((a) => { a.href = ok(s.wa) ? s.wa : '#'; });
  const on = !!(s.bannerOn && s.banner), b = $('#banner');
  b.hidden = !on; b.textContent = on ? s.banner : ''; document.body.classList.toggle('hasb', on);
  TEXT_KEYS.forEach((k) => { const v = (cfg.text || {})[k], el = $(`[data-k="${k}"]`); if (el && v) el.textContent = clip(v, 1200); });
  $('#priv').hidden = !s.privacy; $('#privTxt').textContent = s.privacy || '';
  $('#join').hidden = !ok(s.teamForm); $('#joinBtn').href = ok(s.teamForm) ? s.teamForm : '#';

  const today = new Date().toISOString().slice(0, 10);
  const ev = (cfg.events || []).filter((x) => !x.date || x.date >= today).sort((a, b2) => (a.date || '9999').localeCompare(b2.date || '9999'));
  const EL = $('#evList'); EL.textContent = ''; $('#events').hidden = !ev.length;
  ev.forEach((x) => {
    const r = E('div', 'evt rv'), body = E('div'), d = E('div', 'edate', x.date ? new Date(x.date + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Soon');
    body.append(E('h3', null, x.title)); if (x.note) body.append(E('p', null, x.note));
    if (ok(x.link)) { const a = E('a', 'alink', 'Details'); a.href = x.link; a.target = '_blank'; a.rel = 'noopener noreferrer'; body.append(a); }
    r.append(d, body); EL.append(r);
  });
  const QL = $('#quoteList'); QL.textContent = ''; $('#quotes').hidden = !(cfg.quotes || []).length;
  (cfg.quotes || []).forEach((x) => { const q = E('figure', 'quote rv'); q.append(E('blockquote', null, x.text), E('figcaption', null, x.by + (x.cls ? ', Class ' + x.cls : ''))); QL.append(q); });
  const F = $('#faqList'); F.textContent = ''; $('#faq').hidden = !(cfg.faq || []).length;
  (cfg.faq || []).forEach((x) => { const d = E('details'); d.append(E('summary', null, x.q), E('p', null, x.a)); F.append(d); });
  const SC = $('#socials'); SC.textContent = '';
  (cfg.social || []).forEach((x) => { if (!ok(x.url)) return; const a = E('a', 'alink', x.label); a.href = x.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; SC.append(a); });
  renderAccount(); reveal();
}

function renderCourses() {
  const L = $('#courseList'); L.textContent = '';
  courses.forEach((c, i) => {
    const d = E('div', 'course rv'), b = E('div'), a = E('a', 'btn b-dark sm', 'View levels');
    a.href = '#course-' + c.id;
    b.append(E('h3', null, c.title), E('p', null, c.desc), E('p', 'stat', statPub(c)), chips(c), E('div', 'gap'), a);
    d.append(E('small', null, String(i + 1).padStart(2, '0') + ' / ' + String(courses.length).padStart(2, '0')), b);
    L.append(d);
  });
  if (!courses.length) L.append(E('p', 'lead', coursesLoaded ? 'Courses will be announced soon.' : 'Loading courses…'));
  reveal();
}

function renderPeople() {
  const T = $('#teamList'); T.textContent = ''; $('#team').hidden = !team.length;
  team.forEach((x) => {
    const d = E('div', 'route rv');
    if (photoOk(x.img)) { const im = E('img', 'mph'); im.src = x.img; im.alt = x.name; im.loading = 'lazy'; d.append(im); }
    d.append(E('h3', null, x.name), E('span', 'role', x.role), E('p', null, x.bio)); T.append(d);
  });
  const G = $('#projList'); G.textContent = ''; $('#projects').hidden = !projects.length;
  projects.forEach((x) => {
    const d = E('div', 'proj rv'), b = E('div', 'pb');
    if (photoOk(x.img)) { const im = E('img'); im.src = x.img; im.alt = x.title; im.loading = 'lazy'; d.append(im); }
    b.append(E('h3', null, x.title), E('small', null, 'By ' + x.by + (x.course ? ' · ' + x.course : ''))); if (x.desc) b.append(E('p', null, x.desc));
    if (ok(x.link)) { const a = E('a', 'alink', 'View project'); a.href = x.link; a.target = '_blank'; a.rel = 'noopener noreferrer'; b.append(a); }
    d.append(b); G.append(d);
  });
  reveal();
}

async function loadPublic() {
  try { const s = await getDoc(doc(db, 'site', 'config')); if (s.exists()) cfg = mergeCfg(s.data()); } catch (e) { /* keep the starter text */ }
  renderConfig(); showWelcome();
  try {
    const snap = await getDocs(query(collection(db, 'courses'), where('published', '==', true)));
    courses = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order || 0) - (b.order || 0));
  } catch (e) { courses = []; }
  coursesLoaded = true; renderCourses(); route();
  const get = async (name) => { try { return (await getDocs(collection(db, name))).docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order || 0) - (b.order || 0)); } catch (e) { return []; } };
  [team, projects] = await Promise.all([get('team'), get('projects')]);
  renderPeople();
}

/* ---------- account ---------- */
async function hydrate(u) {
  user = u; profile = null; attempts = new Set(); prog = {};
  if (u) {
    try { const s = await withTimeout(getDoc(doc(db, 'users', u.uid)), 12000); profile = s.exists() ? s.data() : null; } catch (e) { profile = null; }
    try {
      const [a, p] = await withTimeout(Promise.all([
        getDocs(query(collection(db, 'attempts'), where('uid', '==', u.uid))),
        getDocs(query(collection(db, 'progress'), where('uid', '==', u.uid))),
      ]), 12000);
      a.forEach((d) => attempts.add(d.id.slice(u.uid.length + 1)));
      p.forEach((d) => { const x = d.data(); prog[x.courseId] = new Set(x.lessons || []); });
    } catch (e) { /* progress will show as empty */ }
  }
  renderAccount(); renderCourses();
  if (/^#course-/.test(location.hash)) route();
}

function renderAccount() {
  const h = $('#hdrSign');
  if (user) {
    h.textContent = profile && profile.name ? profile.name.split(' ')[0] : 'Account'; h.href = '#account';
    h.onclick = (e) => { e.preventDefault(); toggleMenu(); };
  } else { h.textContent = 'Sign in'; h.href = '#signin'; h.onclick = null; }
  const show = regOn() && !user;
  $('#regBtn').hidden = !show; $('#regDone').hidden = !show;
}

function toggleMenu() {
  const old = $('#acctMenu'); if (old) { old.remove(); return; }
  const m = E('div', 'menu'); m.id = 'acctMenu';
  m.append(E('b', null, profile ? profile.name : 'Signed in'), E('small', null, profile ? `Class ${profile.cls} · ${profile.city}` : user.email));
  m.append(btn('Sign out', async () => { m.remove(); await signOut(auth); toast('Signed out.'); }, 'sm'));
  const del = btn('Delete my account', async () => {
    if (!del.dataset.s) { del.dataset.s = '1'; del.textContent = 'Tap again to delete everything'; return; }
    del.disabled = true; del.textContent = 'Deleting…';
    try { await deleteMe(); m.remove(); toast('Your account was deleted.'); }
    catch (e) { del.disabled = false; del.textContent = 'Delete my account'; delete del.dataset.s; toast(e && e.code === 'auth/requires-recent-login' ? 'For safety, sign in again and then delete your account.' : 'Could not delete. Please try again.'); }
  }, 'sm dng');
  m.append(del); document.body.append(m);
  setTimeout(() => document.addEventListener('click', function off(e) { if (!m.contains(e.target) && e.target.id !== 'hdrSign') { m.remove(); document.removeEventListener('click', off); } }), 0);
}

async function deleteMe() {
  const uid = user.uid;
  const [a, p] = await Promise.all([
    getDocs(query(collection(db, 'attempts'), where('uid', '==', uid))),
    getDocs(query(collection(db, 'progress'), where('uid', '==', uid))),
  ]);
  const b = writeBatch(db);
  a.forEach((d) => b.delete(d.ref)); p.forEach((d) => b.delete(d.ref)); b.delete(doc(db, 'users', uid));
  await b.commit();
  await deleteUser(auth.currentUser);
}

// Run something only for a signed-in, verified student with a profile. Otherwise ask them to register first.
function gate(fn) {
  if (!user) { pending = fn; location.hash = '#register'; return; }
  if (!user.emailVerified) { pending = fn; showVerify(); return; }
  if (!profile) { pending = fn; showProfile(); return; }
  fn();
}
function runPending() { const f = pending; pending = null; if (f) setTimeout(() => gate(f), 60); }
function closeAuth(run) {
  AU._screen = null; AU._set = null; AU.hidden = true; AU.textContent = ''; sync();
  if (location.hash === '#register' || location.hash === '#signin') location.hash = prevHash;
  if (run) runPending(); else pending = null;
}

/* ---------- sign up / sign in ---------- */
function af(label, type, auto, max) {
  const w = E('div', 'f'), i = type === 'select' ? E('select') : E('input');
  if (type !== 'select') { i.type = type; i.placeholder = ' '; i.autocomplete = auto; i.maxLength = max; }
  w.append(i, E('label', null, label));
  return { w, i };
}
const ex = () => { const o = E('div', 'ex'), n = E('div'); o.append(n); return { o, n }; };
function authMsg(e, up) {
  const c = (e && e.code) || 'unknown';
  const m = {
    'auth/email-already-in-use': 'This email is already registered. Try signing in.',
    'auth/weak-password': 'Use a stronger password (at least 8 characters).',
    'auth/invalid-email': 'Enter a valid email.',
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/wrong-password': 'Wrong email or password.',
    'auth/user-not-found': 'Wrong email or password.',
    'auth/network-request-failed': 'No internet connection, or the browser blocked the request. Please try again.',
    'auth/too-many-requests': 'Too many tries. Please wait a few minutes.',
    'auth/operation-not-allowed': 'Sign-in is not switched on yet. Please tell the academy.',
    'auth/unauthorized-domain': 'This website address is not allowed yet. Please tell the academy.',
    timeout: 'No answer from the server. Check your internet and try again.',
  }[c];
  return m || `${up ? 'Something went wrong. Please try again.' : 'Could not sign in. Please try again.'} (${c})`;
}

function classSelect(sel) {
  [['', '']].concat([8, 9, 10, 11, 12].map((n) => [String(n), 'Class ' + n])).forEach((o) => { const op = E('option', null, o[1]); op.value = o[0]; sel.append(op); });
}

function showAuth(mode) {
  if (!AU.hidden && AU._set) { AU._set(mode); return; }
  AU.textContent = ''; AU._screen = null; AU.hidden = false;
  const card = E('div', 'acard'), x = E('a', 'aclose');
  x.href = '#home'; x.setAttribute('aria-label', 'Close'); x.onclick = (e) => { e.preventDefault(); closeAuth(false); };
  const seg = E('div', 'seg'), a1 = E('a', null, 'Create account'), a2 = E('a', null, 'Sign in');
  a1.href = '#register'; a2.href = '#signin'; seg.append(E('i'), a1, a2);
  const nm = af('Full name', 'text', 'name', 60), cl = af('Class', 'select'), ct = af('City or town', 'text', 'address-level2', 60);
  const em = af('Email', 'email', 'email', 120), pw = af('Password', 'password', 'new-password', 72);
  classSelect(cl.i);
  const sh = E('button', 'shw', 'Show'); sh.type = 'button';
  sh.onclick = () => { pw.i.type = pw.i.type === 'password' ? 'text' : 'password'; sh.textContent = pw.i.type === 'password' ? 'Show' : 'Hide'; };
  pw.w.append(sh);
  const e1 = ex(), e2 = ex(), cs = E('input'), cw = E('label', 'cons'), err = E('p', 'aerr');
  e1.n.append(nm.w, cl.w, ct.w); cs.type = 'checkbox';
  cw.append(cs, E('span', null, 'My parent or guardian knows I am registering and agrees')); e2.n.append(cw);
  err.setAttribute('role', 'alert');
  let up = mode === 'up';
  const fg = E('a', 'forgot', 'Forgot password?'); fg.href = '#signin';
  fg.onclick = async (e) => {
    e.preventDefault();
    if (!emailOk(em.i.value.trim())) { oops('Type your email above first'); return; }
    info('Sending…');
    try { await withTimeout(sendResetMail(em.i.value.trim()), 25000); info('If this email is registered, a reset link is on its way. Look in spam too.'); }
    catch (x2) { if (x2 && x2.code === 'throttled') oops('Please wait a minute, then try again.'); else if (x2 && (x2.code === 'timeout' || x2.code === 'auth/network-request-failed')) oops('Could not send. Check your internet and try again.'); else info('If this email is registered, a reset link is on its way. Look in spam too.'); }
  };
  function oops(t) { err.className = 'aerr'; err.textContent = t; shake(card); }
  function info(t) { err.className = 'aerr info'; err.textContent = t; }
  const go = btn('Create account', async () => {
    const v = { name: clip(nm.i.value, 60), cls: cl.i.value, city: clip(ct.i.value, 60), email: em.i.value.trim(), pw: pw.i.value };
    if (up) {
      if (!regOn()) return oops('Registration is closed right now');
      if (v.name.length < 2) return oops('Enter your name');
      if (!v.cls) return oops('Choose your class');
      if (v.city.length < 2) return oops('Enter your city or town');
    }
    if (!emailOk(v.email)) return oops('Enter a valid email');
    if (up && v.pw.length < 8) return oops('Use at least 8 characters');
    if (!up && !v.pw) return oops('Enter your password');
    if (up && !cs.checked) return oops('A parent or guardian must agree');
    go.disabled = true; go.classList.add('busy'); go.textContent = up ? 'Creating your account…' : 'Signing in…'; info(up ? 'Creating your account…' : 'Signing in…');
    const slow = setTimeout(() => info('Still working… this is slower than usual.'), 7000);
    try { await withTimeout(up ? doRegister(v) : doSignIn(v), 30000); }
    catch (e) { oops(authMsg(e, up)); }
    clearTimeout(slow); go.disabled = false; go.classList.remove('busy'); go.textContent = up ? 'Create account' : 'Sign in';
  }, 'pri');
  function setMode(m) {
    up = m === 'up'; seg.classList.toggle('in', !up); a1.classList.toggle('on', up); a2.classList.toggle('on', !up);
    e1.o.classList.toggle('off', !up); e2.o.classList.toggle('off', !up); fg.hidden = up; go.textContent = up ? 'Create account' : 'Sign in';
    pw.i.autocomplete = up ? 'new-password' : 'current-password'; err.textContent = (up && !regOn()) ? 'Registration is closed right now.' : '';
  }
  card.append(x, E('span', 'ptag', 'Omnicademy Skills'), seg, e1.o, em.w, pw.w, e2.o, err, go, fg);
  AU._set = setMode; setMode(mode);
  [seg, e1.o, em.w, pw.w, e2.o, go].forEach((el, k) => { el.classList.add('pop'); el.style.animationDelay = (120 + k * 70) + 'ms'; });
  AU.append(card); AU.scrollTop = 0; sync();
}

async function doRegister(v) {
  const cred = await createUserWithEmailAndPassword(auth, v.email, v.pw);
  user = cred.user;
  try {
    await setDoc(doc(db, 'users', user.uid), { name: v.name, cls: v.cls, city: v.city, consent: true, consentAt: serverTimestamp(), createdAt: serverTimestamp() });
    profile = { name: v.name, cls: v.cls, city: v.city };
  } catch (e) { profile = null; /* showProfile() lets them finish later */ }
  try { await sendVerifyMail(); lastMail = Date.now(); } catch (e) { /* they can resend */ }
  renderAccount(); showVerify();
}

async function doSignIn(v) {
  const cred = await signInWithEmailAndPassword(auth, v.email, v.pw);
  await hydrate(cred.user);
  if (!cred.user.emailVerified) { showVerify(); return; }
  closeAuth(true);
}

function screen(name) {
  AU.textContent = ''; AU.hidden = false; AU._set = null; AU._screen = name;
  const card = E('div', 'acard'), x = E('a', 'aclose');
  x.href = '#home'; x.setAttribute('aria-label', 'Close'); x.onclick = (e) => { e.preventDefault(); closeAuth(false); };
  card.append(x); AU.append(card); sync(); return card;
}

function showVerify() {
  const card = screen('verify');
  card.append(E('span', 'ptag', 'One more step'), E('h2', 'lt2', 'Check your email'),
    E('p', 'lgoal', `We sent a link to ${user.email}. Open it, then come back here and tap the button. Look in spam if you cannot see it.`));
  card.append(btn('I have verified', async (ev) => {
    const b = ev.currentTarget; b.disabled = true; b.classList.add('busy'); b.textContent = 'Checking…';
    try {
      await withTimeout((async () => { await reload(auth.currentUser); await auth.currentUser.getIdToken(true); })(), 15000);
      if (auth.currentUser.emailVerified) { await hydrate(auth.currentUser); closeAuth(true); return; }
      toast('Not verified yet. Open the link in your email first.');
    } catch (e) { toast('Could not check. Please try again.'); }
    b.disabled = false; b.classList.remove('busy'); b.textContent = 'I have verified';
  }, 'pri'));
  const again = E('a', 'forgot', 'Send the email again'); again.href = '#';
  again.onclick = async (e) => {
    e.preventDefault();
    if (Date.now() - lastMail < 60000) { toast('Please wait a minute before asking again.'); return; }
    try { await sendVerifyMail(); lastMail = Date.now(); toast('Sent again.'); } catch (x) { toast(x && x.code === 'throttled' ? 'Please wait a minute before asking again.' : 'Could not send. Try again later.'); }
  };
  const out = E('a', 'forgot', 'Use a different account'); out.href = '#';
  out.onclick = async (e) => { e.preventDefault(); await signOut(auth); closeAuth(false); };
  card.append(again, out);
}

function showProfile() {
  const card = screen('profile');
  const nm = af('Full name', 'text', 'name', 60), cl = af('Class', 'select'), ct = af('City or town', 'text', 'address-level2', 60);
  classSelect(cl.i);
  const cs = E('input'), cw = E('label', 'cons'), err = E('p', 'aerr');
  cs.type = 'checkbox'; cw.append(cs, E('span', null, 'My parent or guardian knows I am registering and agrees')); err.setAttribute('role', 'alert');
  card.append(E('span', 'ptag', 'Almost done'), E('h2', 'lt2', 'Finish your profile'), nm.w, cl.w, ct.w, cw, err);
  card.append(btn('Save', async () => {
    const v = { name: clip(nm.i.value, 60), cls: cl.i.value, city: clip(ct.i.value, 60) };
    if (v.name.length < 2 || !v.cls || v.city.length < 2) { err.textContent = 'Fill in your name, class and city.'; return; }
    if (!cs.checked) { err.textContent = 'A parent or guardian must agree.'; return; }
    try {
      await setDoc(doc(db, 'users', user.uid), { ...v, consent: true, consentAt: serverTimestamp(), createdAt: serverTimestamp() });
      profile = v; renderAccount(); closeAuth(true);
    } catch (e) { err.textContent = 'Could not save. Please try again.'; }
  }, 'pri'));
}

/* ---------- course page ---------- */
async function getLessons(c) {
  if (lessonCache[c.id]) return lessonCache[c.id];
  const s = await getDoc(doc(db, 'lessons', c.id));
  if (!s.exists()) throw new Error('missing');
  return (lessonCache[c.id] = s.data());
}

function showCourse(id) {
  const c = courses.find((x) => x.id === id);
  if (!c) { CR.hidden = true; return; }
  curId = c.id; CR.textContent = '';
  const lv = levelsOf(c);
  const w = E('div', 'adm cv'), back = E('a', 'abtn', 'Back to courses'), stat = E('p', 'stat'), items = [], path = E('div', 'lpath');
  back.href = '#courses';
  w.append(back, E('h2', null, c.title), E('p', 'lead', c.desc), stat, chips(c));
  if ((c.learn || []).length) { const lu = E('ul', 'learn'); c.learn.forEach((x) => lu.append(E('li', null, x))); w.append(E('h3', 'lh', 'What you will learn'), lu); }
  w.append(E('h3', 'lh', 'Levels'));
  const mins = lv.reduce((n, l) => n + (parseInt(String(l.time || '').replace(/[^0-9]/g, ''), 10) || 0), 0);
  const go = E('button', 'btn b-dark sm'); go.type = 'button'; go.style.margin = '6px 0 10px';
  if (lv.length) w.append(E('p', 'stat', `${lv.length} levels${mins ? ' · about ' + mins + ' min' : ''} · free tools · one step at a time`), go);
  else w.append(E('p', 'lead', 'Levels will be added soon.'));

  const nextIdx = () => { const d = doneSet(c); for (let i = 0; i < lv.length; i++) if (!d.has(i)) return i; return -1; };
  const locked = (i) => { const d = doneSet(c); for (let j = 0; j < i; j++) if (!d.has(j)) return true; return false; };
  function paint() {
    const d = doneSet(c), q = attempts.has(`${c.id}_F`);
    items.forEach((it) => {
      const dn = it.q ? q : d.has(it.i), lk = !dn && (it.q ? doneCount(c) < lv.length : locked(it.i));
      it.ln.classList.toggle('dn', dn); it.ln.classList.toggle('lk', lk);
      if (dn) it.ln.innerHTML = CHK; else it.ln.textContent = it.q ? 'Q' : String(it.i + 1);
      it.act.classList.toggle('dn', dn); it.act.textContent = it.label(dn);
    });
    stat.textContent = statPub(c);
    const n = nextIdx();
    go.textContent = n < 0 ? (c.finalCount && !q ? 'Start the final quiz' : 'All done. Claim your certificate') : (doneCount(c) ? 'Continue: ' + lv[n].title : 'Start first task');
  }
  CR._paint = paint;
  go.onclick = () => gate(() => { const n = nextIdx(); if (n > -1) openLesson(c, n); else if (c.finalCount && !attempts.has(`${c.id}_F`)) openFinal(c); else claim(c); });
  const row = (title, time, i) => {
    const d = E('details', 'lv'), s = E('summary'), b = E('div', 'lb'), ln = E('span', 'ln'), act = E('button', 'mk');
    act.type = 'button'; d.style.animationDelay = (80 + i * 60) + 'ms'; s.append(ln, E('span', 'lt', title), E('span', 'ltm', time || ''));
    return { d, s, b, ln, act };
  };
  lv.forEach((l, i) => {
    const r = row(l.title, l.time, i);
    if (i === 0) r.d.open = true;
    if (l.task) r.b.append(E('p', null, l.task));
    if (l.tool) r.b.append(E('small', null, 'Free tool: ' + l.tool));
    r.act.onclick = () => gate(() => { if (locked(i)) { toast('Finish ' + lv[nextIdx()].title + ' first.'); return; } openLesson(c, i); });
    r.b.append(r.act); r.d.append(r.s, r.b); path.append(r.d);
    items.push({ d: r.d, ln: r.ln, act: r.act, i, label: (dn) => (dn ? 'Review lesson' : 'Continue') });
  });
  if (c.finalCount) {
    const r = row('Final quiz', c.finalCount + ' questions', lv.length);
    r.b.append(E('p', null, 'Pass the quiz to unlock your certificate.'));
    r.act.onclick = () => gate(() => { if (doneCount(c) < lv.length) { toast('Finish all the levels first.'); return; } openFinal(c); });
    r.b.append(r.act); r.d.append(r.s, r.b); path.append(r.d);
    items.push({ d: r.d, ln: r.ln, act: r.act, q: true, label: (dn) => (dn ? 'Passed' : 'Start quiz') });
  }
  w.append(path);
  const ac = E('div', 'acts'); ac.style.marginTop = '24px';
  if (regOn() && !user) { const g = E('a', 'btn b-dark sm', 'Register'); g.href = '#register'; ac.append(g); }
  const cb = E('button', 'btn line sm', 'Claim certificate'); cb.type = 'button'; cb.onclick = () => claim(c); ac.append(cb);
  w.append(ac); CR.append(w); CR.hidden = false; paint(); CR.scrollTop = 0;
}

/* ---------- lessons and quizzes ---------- */
function videoBox(d) {
  const box = E('div', 'vbox'), id = ytId(d.video);
  if (id) {
    const f = E('div', 'vid'), fr = E('iframe');
    fr.src = 'https://www.youtube-nocookie.com/embed/' + id; fr.title = 'Lesson video'; fr.allowFullscreen = true; fr.loading = 'lazy';
    fr.setAttribute('allow', 'encrypted-media; picture-in-picture'); fr.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    f.append(fr); box.append(f);
    const a = E('a', 'alink', 'Watch on YouTube'); a.href = 'https://www.youtube.com/watch?v=' + id; a.target = '_blank'; a.rel = 'noopener noreferrer'; box.append(a);
  } else if (ok(d.video)) {
    const b = E('a', 'btn b-dark sm', 'Watch the video'); b.href = d.video; b.target = '_blank'; b.rel = 'noopener noreferrer'; box.append(b);
  }
  return box;
}

async function openLesson(c, i) {
  const card = flowCard(), body = E('div'); card.classList.add('lessn'); card.append(body);
  body.append(E('p', 'lgoal', 'Loading…'));
  let L;
  try { L = await getLessons(c); }
  catch (e) { body.textContent = ''; body.append(E('p', 'lgoal', 'Could not load the lesson. Check your internet, and make sure your email is verified.')); return; }
  const d = (L.levels || [])[i] || {}, l = c.levels[i], meta = [], qs = d.qs || [];
  body.textContent = '';
  body.append(E('span', 'ptag', `Level ${i + 1} of ${c.levels.length} · ${c.title}`), E('h2', 'lt2', l.title));
  if (l.task) body.append(E('p', 'lgoal', l.task));
  const vb = videoBox(d); if (vb.children.length) body.append(vb);
  if (d.desc) { const pd = E('div', 'lpara'); d.desc.split(/\n\s*\n/).forEach((t) => { if (t.trim()) pd.append(E('p', null, t.trim())); }); body.append(pd); }
  if ((d.steps || []).length) { const ol = E('ol', 'steps2'); d.steps.forEach((s) => ol.append(E('li', null, s))); body.append(E('b', 'sh', 'What to do'), ol); }
  if (l.tool) meta.push('Free tool: ' + l.tool); if (l.time) meta.push(l.time);
  if (meta.length) body.append(E('small', 'lmeta', meta.join(' · ')));
  body.append(btn('Continue', () => {
    const key = 'L' + i;
    if (qs.length && !attempts.has(`${c.id}_${key}`)) runQuiz(qs, l.title, (a) => submitAttempt(c, key, a), () => finish(c, i, true));
    else finish(c, i, qs.length > 0);
  }, 'pri'));
}

async function submitAttempt(c, key, answers) {
  try {
    await setDoc(doc(db, 'attempts', `${user.uid}_${c.id}_${key}`), { uid: user.uid, courseId: c.id, key, answers, at: serverTimestamp() });
    attempts.add(`${c.id}_${key}`); return 'pass';
  } catch (e) { return e && e.code === 'permission-denied' ? 'fail' : 'error'; }
}

async function markLesson(c, i) {
  await setDoc(doc(db, 'progress', `${user.uid}_${c.id}`), { uid: user.uid, courseId: c.id, lessons: arrayUnion(i), updatedAt: serverTimestamp() }, { merge: true });
  (prog[c.id] = prog[c.id] || new Set()).add(i);
}

// The server checks the answers (see firestore.rules). The page only sends them and shows the result.
function runQuiz(qs, title, check, onPass) {
  const card = flowCard(), stage = E('div'), bar = E('div', 'qbar'), fill = E('i');
  bar.append(fill); card.append(E('span', 'ptag', title), bar, stage);
  let i = 0, picked = [];
  function ask() {
    if (i >= qs.length) { submit(); return; }
    fill.style.width = (i / qs.length * 100) + '%'; stage.textContent = '';
    const q = qs[i], list = E('div', 'qopts'), opts = shuffle(q.opts.map((t, k) => ({ t, k })));
    let sel = -1;
    const next = btn(i + 1 < qs.length ? 'Next' : 'Check answers', () => { picked.push(sel); i++; ask(); }, 'pri');
    next.disabled = true;
    stage.append(E('h3', 'qq', q.q), list, next);
    opts.forEach((o, n) => {
      const b = E('button', 'qo', o.t); b.type = 'button'; b.style.animationDelay = (60 + n * 60) + 'ms';
      b.onclick = () => { $$('.qo', list).forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); sel = o.k; next.disabled = false; };
      list.append(b);
    });
  }
  async function submit() {
    fill.style.width = '100%'; stage.textContent = ''; stage.append(E('p', 'lgoal', 'Checking…'));
    let r; try { r = await check(picked); } catch (e) { r = 'error'; }
    stage.textContent = '';
    const d = E('div', 'done');
    if (r === 'pass') { d.innerHTML = OKSVG; d.append(E('h2', null, 'Correct'), E('p', null, 'All your answers are right.'), btn('Continue', () => onPass(), 'pri')); }
    else if (r === 'fail') { d.append(E('h2', null, 'Not quite'), E('p', null, 'Some answers are wrong. Read the lesson again and try once more.'), btn('Try again', () => { i = 0; picked = []; ask(); }, 'pri'), btn('Close', closeFlow)); }
    else { d.append(E('h2', null, 'No connection'), E('p', null, 'We could not check your answers. Please try again.'), btn('Try again', submit, 'pri'), btn('Close', closeFlow)); }
    stage.append(d);
  }
  ask();
}

async function finish(c, i, hadQuiz) {
  if (!hadQuiz) { try { await markLesson(c, i); } catch (e) { toast('Could not save your progress. Check your internet.'); return; } }
  const nx = c.levels[i + 1];
  if (!nx && (!c.finalCount || attempts.has(`${c.id}_F`))) { finishCourse(c); return; }
  const card = flowCard(), d = E('div', 'done');
  d.innerHTML = OKSVG; d.append(E('h2', null, `Level ${i + 1} complete`));
  if (nx) d.append(E('p', null, 'Next: ' + nx.title), btn('Continue', () => openLesson(c, i + 1), 'pri'));
  else d.append(E('p', null, 'Next: the final quiz'), btn('Continue', () => openFinal(c), 'pri'));
  card.append(d);
}

async function openFinal(c) {
  let L; try { L = await getLessons(c); } catch (e) { toast('Could not load the quiz. Please try again.'); return; }
  runQuiz(L.final || [], 'Final quiz', (a) => submitAttempt(c, 'F', a), () => finishCourse(c));
}

function finishCourse(c) {
  const card = flowCard(), d = E('div', 'done');
  d.innerHTML = OKSVG;
  d.append(E('h2', null, 'You finished ' + c.title), E('p', null, 'Well done. You can claim your certificate now.'),
    btn('Claim certificate', () => openCert(c), 'pri'), btn('Back to course', closeFlow));
  card.append(d);
}

/* ---------- certificate ---------- */
function claim(c) { gate(() => { if (!complete(c)) { toast(need(c)); return; } openCert(c); }); }

async function openCert(c) {
  const card = flowCard(), body = E('div'), id = `${user.uid}_${c.id}`;
  card.append(body); body.append(E('p', 'lgoal', 'Loading…'));
  let data = null;
  try { const s = await getDoc(doc(db, 'certificates', id)); if (s.exists()) data = s.data(); } catch (e) { /* treated as "none yet" */ }
  if (data) { showCert(body, id, data); return; }
  body.textContent = '';
  const nm = af('Name on certificate', 'text', 'name', 60), err = E('p', 'aerr');
  nm.i.value = profile ? profile.name : '';
  body.append(E('span', 'ptag', 'Certificate'), E('h2', 'lt2', 'Your name on the certificate'),
    E('p', 'lgoal', 'Write your name exactly as you want it. It cannot be changed later.'), nm.w, err);
  body.append(btn('Create my certificate', async () => {
    const name = clip(nm.i.value, 60);
    if (name.length < 2) { err.textContent = 'Enter your name.'; return; }
    const rec = { uid: user.uid, name, courseId: c.id, courseTitle: clip(c.title, 120), levels: levelsOf(c).length, status: 'pending', createdAt: serverTimestamp() };
    try { await setDoc(doc(db, 'certificates', id), rec); showCert(body, id, { ...rec, createdAt: null }); }
    catch (e) { err.textContent = 'Could not create it. Finish every level and the final quiz first, then try again.'; }
  }, 'pri'));
}

function showCert(body, id, data) {
  body.textContent = '';
  const cert = E('div', 'cert'), lg = E('img', 'clogo'), who = E('p', 'cwho', data.name);
  lg.src = '/assets/img/logo.png'; lg.alt = '';
  const when = data.createdAt && data.createdAt.toDate ? data.createdAt.toDate() : new Date();
  const link = `${location.origin}/verify/?id=${encodeURIComponent(id)}`;
  cert.append(lg, E('small', null, SITE), E('h3', null, 'Certificate of completion'), who,
    E('p', 'cwhat', `completed ${data.courseTitle} · ${data.levels} levels`),
    E('small', null, when.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })),
    E('small', 'cid', 'Check this certificate: ' + link));
  const status = E('p', 'cstat', data.status === 'verified' ? 'Verified by the academy' : data.status === 'revoked' ? 'This certificate was withdrawn' : 'Waiting for the academy to verify it');
  body.append(cert, status, btn('Print or save as PDF', () => { try { window.print(); } catch (e) { toast('Printing is not available. Take a screenshot instead.'); } }, 'pri'));
}

/* ---------- feedback ---------- */
$('#fbSend').onclick = () => gate(async () => {
  const st = $('#fbStat'), m = clip($('#fbMsg').value, 1000);
  if (!m) { st.textContent = 'Please write a message first.'; return; }
  try {
    await addDoc(collection(db, 'feedback'), { uid: user.uid, name: clip(profile && profile.name, 60), message: m, at: serverTimestamp() });
    $('#fbMsg').value = ''; st.textContent = 'Thank you. Your feedback was sent.';
  } catch (e) { st.textContent = 'Could not send. Please try again.'; }
});

/* ---------- welcome screen (set in Admin > Site > Welcome screen) ---------- */
let welcomeShown = false;
const hashStr = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

function showWelcome() {
  const w = cfg.welcome, preview = new URLSearchParams(location.search).get('welcome') === 'preview';
  if (welcomeShown || !w || !(w.title || w.message)) return;
  if (!preview && !w.on) return;
  if (!preview && location.hash && location.hash !== '#home') return;
  const key = 'oas-welcome-' + hashStr([w.title, w.message, w.linkUrl, w.video].join('|'));
  if (!preview && !w.always) { try { if (localStorage.getItem(key)) return; } catch (e) { /* show it anyway */ } }
  welcomeShown = true;

  const title = clip(w.title, 80), msg = clip(w.message, 400);
  const root = E('div', 'wel'), h = E('h2', 'tw'), p = E('p', 'wmsg tw'), btns = E('div', 'wbtns');
  const sr = E('span', 'sr', [title, msg].filter(Boolean).join('. '));
  h.setAttribute('aria-hidden', 'true'); p.setAttribute('aria-hidden', 'true');
  root.append(E('span', 'ptag', SITE), sr, h, p);
  const skip = E('button', 'wskip', 'Skip'); skip.type = 'button';
  WR.textContent = ''; WR.setAttribute('role', 'dialog'); WR.setAttribute('aria-modal', 'true'); WR.setAttribute('aria-label', 'Welcome');
  WR.append(skip, root); WR.hidden = false; sync();

  let skipped = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function close() {
    if (!preview && !w.always) { try { localStorage.setItem(key, '1'); } catch (e) { /* ignore */ } }
    document.removeEventListener('keydown', onKey);
    WR.hidden = true; WR.textContent = ''; sync();
  }
  function onKey(e) { if (e.key === 'Escape') close(); }
  document.addEventListener('keydown', onKey);
  skip.onclick = close;
  WR.addEventListener('click', (e) => { if (!e.target.closest('a, button, iframe')) skipped = true; });

  // Typewriter: the title first, then the message. Tap anywhere to finish at once.
  async function type(el, text, speed, keepCaret) {
    if (!text) return;
    if (reduced() || skipped) { el.textContent = text; return; }
    el.classList.add('typing');
    for (let i = 1; i <= text.length && !skipped; i++) { el.textContent = text.slice(0, i); await sleep(speed); }
    el.textContent = text;
    if (!keepCaret) el.classList.remove('typing');
  }
  (async () => {
    await type(h, title, 45, false);
    if (!skipped) await sleep(250);
    await type(p, msg, 18, true);
    const vb = videoBox({ video: w.video });
    if (vb.children.length) { vb.classList.add('wvid'); root.append(vb); }
    if (ok(w.linkUrl)) { const a = E('a', 'btn b-light', clip(w.linkLabel, 40) || 'Learn more'); a.href = w.linkUrl; a.target = '_blank'; a.rel = 'noopener noreferrer'; btns.append(a); }
    const go = E('button', 'btn b-ghost', 'Enter the website'); go.type = 'button'; go.onclick = close; btns.append(go);
    root.append(btns); requestAnimationFrame(() => btns.classList.add('in')); go.focus({ preventScroll: true });
  })();
}

/* ---------- routing and page motion ---------- */
function route() {
  const h = location.hash, m = h.match(/^#course-([A-Za-z0-9_-]+)$/), authHash = h === '#register' || h === '#signin';
  if (!authHash) prevHash = h || '#home';
  if (m) { if (coursesLoaded) showCourse(m[1]); } else CR.hidden = true;
  if (authHash) { if (user && user.emailVerified && profile) location.hash = prevHash; else showAuth(h === '#register' ? 'up' : 'in'); }
  else if (!AU.hidden && !AU._screen) { AU.hidden = true; AU.textContent = ''; AU._set = null; }
  sync();
}

const links = $$('#pills a'), ids = ['home', 'about', 'courses', 'contact'], pi = E('i'), hdr = $('header');
$('#pills').prepend(pi);
function nav(k) {
  links.forEach((a, i) => a.classList.toggle('on', i === k));
  const a = links[k]; if (a) { pi.style.width = a.offsetWidth + 'px'; pi.style.transform = `translateX(${a.offsetLeft}px)`; }
}
function onScroll() {
  const y = window.scrollY + 160, mx = document.documentElement.scrollHeight - innerHeight; let k = 0;
  ids.forEach((id, i) => { const el = document.getElementById(id); if (el && el.offsetTop <= y) k = i; });
  nav(k); hdr.classList.toggle('sc', window.scrollY > 10); hdr.style.setProperty('--p', mx > 0 ? Math.min(1, window.scrollY / mx) : 0);
}
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', onScroll);
window.addEventListener('load', onScroll);
window.addEventListener('hashchange', route);

renderConfig(); renderCourses(); renderPeople(); onScroll();
onAuthStateChanged(auth, (u) => { hydrate(u); });
loadPublic();
