// Helpers shared by the site and the admin panel.
// Nothing here talks to Firebase, and nothing touches the page until a function is called,
// so the pure functions can be tested in Node (see tests/lib.test.mjs).

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

// Build an element. Text is always set with textContent, never as HTML.
export function E(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// Gives up on a promise after ms milliseconds, so a screen never waits forever.
export const withTimeout = (p, ms) => Promise.race([Promise.resolve(p), new Promise((_, rej) => setTimeout(() => rej({ code: 'timeout' }), ms))]);

export const ok = (u) => /^https:\/\//i.test(String(u || ''));
export const clip = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
export const emailOk = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || ''));
export const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 11-character YouTube video id from the usual link shapes, or ''.
export function ytId(u) {
  const m = String(u || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/);
  return m ? m[1] : '';
}

// CSV with protection against spreadsheet formula injection.
export function csvCell(v) {
  let s = String(v == null ? '' : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
export const toCsv = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');

// ---------- course data ----------
// A course lives in three Firestore documents:
//   courses/{id}  public overview (no lesson text, no questions)
//   lessons/{id}  lesson text and questions without answers (signed-in, verified students only)
//   keys/{id}     the right answers (admins only; the security rules compare attempts against it)

// Builder questions look like {q, opts:[...], a:index}. Returns public questions and the answer key.
export function cleanQs(list) {
  const qs = [], keys = [];
  let skip = 0;
  (list || []).forEach((q) => {
    const text = clip(q && q.q, 200);
    const kept = [];
    let a = -1;
    ((q && q.opts) || []).forEach((t, k) => {
      const s = clip(t, 120);
      if (s) { kept.push(s); if (k === q.a) a = kept.length - 1; }
    });
    if (text && kept.length >= 2 && kept.length <= 5 && a > -1) { qs.push({ q: text, opts: kept }); keys.push(a); }
    else if (text || kept.length) skip++;
  });
  return { qs: qs.slice(0, 40), keys: keys.slice(0, 40), skip };
}

export function splitCourse(f) {
  let skip = 0;
  const levels = [], detail = [], answerSets = {};
  (f.lv || []).forEach((l) => {
    const title = clip(l.title, 100);
    if (!title) { skip++; return; }
    const q = cleanQs(l.mcq);
    skip += q.skip;
    const i = levels.length;
    levels.push({ title, task: clip(l.task, 200), tool: clip(l.tool, 80), time: clip(l.time, 30) });
    detail.push({
      desc: clip(l.desc, 3000),
      steps: (l.steps || []).map((s) => clip(s, 200)).filter(Boolean).slice(0, 12),
      video: ok(l.video) ? clip(l.video, 300) : '',
      qs: q.qs,
    });
    if (q.qs.length) answerSets['L' + i] = q.keys;
  });
  const fin = cleanQs(f.fq);
  skip += fin.skip;
  if (fin.qs.length) answerSets.F = fin.keys;
  const course = {
    title: clip(f.title, 100),
    desc: clip(f.desc, 700),
    tags: (f.tags || []).map((t) => clip(t, 30)).filter(Boolean).slice(0, 8),
    status: f.status === 'soon' ? 'soon' : 'open',
    batch: clip(f.batch, 80),
    learn: (f.learn || []).map((t) => clip(t, 160)).filter(Boolean).slice(0, 8),
    order: Number(f.order) || 0,
    published: !!f.published,
    levels: levels.slice(0, 60),
    finalCount: fin.qs.length,
  };
  return { course, lessons: { levels: detail.slice(0, 60), final: fin.qs }, keys: { answerSets }, skip };
}

export function joinCourse(course, lessons, keys) {
  const sets = (keys && keys.answerSets) || {};
  const dl = (lessons && lessons.levels) || [];
  const mk = (qs, ans) => (qs || []).map((q, k) => ({ q: q.q, opts: q.opts.slice(), a: ans && ans[k] != null ? ans[k] : 0 }));
  return {
    title: course.title || '', desc: course.desc || '', tags: (course.tags || []).slice(), status: course.status || 'open',
    batch: course.batch || '', learn: (course.learn || []).slice(), order: course.order || 0, published: !!course.published,
    lv: (course.levels || []).map((l, i) => {
      const d = dl[i] || {};
      return { title: l.title, task: l.task || '', tool: l.tool || '', time: l.time || '', desc: d.desc || '', steps: (d.steps || []).slice(), video: d.video || '', mcq: mk(d.qs, sets['L' + i]) };
    }),
    fq: mk(lessons && lessons.final, sets.F),
  };
}

// Resize a picture in the browser and return a small JPEG data URL (for team and project photos).
export function shrinkImage(file, max = 640, maxChars = 200000) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = () => rej(new Error('read'));
    fr.onload = () => {
      const im = new Image();
      im.onerror = () => rej(new Error('image'));
      im.onload = () => {
        const r = Math.min(1, max / Math.max(im.width, im.height));
        const c = document.createElement('canvas');
        c.width = Math.round(im.width * r); c.height = Math.round(im.height * r);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        let q = 0.82, out = c.toDataURL('image/jpeg', q);
        while (out.length > maxChars && q > 0.4) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
        out.length > maxChars ? rej(new Error('big')) : res(out);
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

// Only data URLs made by shrinkImage are accepted as photos.
export const photoOk = (u) => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(String(u || '')) && String(u).length < 260000;
