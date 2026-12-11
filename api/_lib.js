// Logic for /api/auth-email. The files in /api whose name starts with "_" are not web addresses on Vercel;
// this one is only imported by auth-email.js and by the tests.
//
// What the endpoint does: it sends the "verify your email" and "reset your password" emails through Brevo,
// so they come from your own address instead of Firebase's. The SMTP key and the Firebase service account
// live only in Vercel environment variables. They are never in the website files.

import { createHash } from 'node:crypto';

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const emailOk = (s) => typeof s === 'string' && s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

const BRAND = 'Omnicademy Skills';

function layout(title, lead, button, link, foot) {
  const text = `${title}\n\n${lead}\n\n${button}: ${link}\n\n${foot}\n\n${BRAND}`;
  const html = `<!doctype html><html><body style="margin:0;background:#f7f5f0;font-family:Arial,Helvetica,sans-serif;color:#04140F">
<div style="max-width:520px;margin:0 auto;padding:28px 20px">
<p style="font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#4f6258;margin:0 0 14px">${esc(BRAND)}</p>
<h1 style="font-size:24px;line-height:1.2;margin:0 0 14px">${esc(title)}</h1>
<p style="font-size:16px;line-height:1.6;margin:0 0 22px">${esc(lead)}</p>
<p style="margin:0 0 22px"><a href="${esc(link)}" style="display:inline-block;background:#04140F;color:#ffffff;text-decoration:none;padding:13px 24px;border-radius:99px;font-weight:bold">${esc(button)}</a></p>
<p style="font-size:13px;line-height:1.5;color:#4f6258;margin:0 0 8px">If the button does not work, copy this link into your browser:</p>
<p style="font-size:12px;line-height:1.5;word-break:break-all;color:#4f6258;margin:0 0 22px">${esc(link)}</p>
<p style="font-size:13px;line-height:1.5;color:#4f6258;margin:0">${esc(foot)}</p>
</div></body></html>`;
  return { text, html };
}

export function verifyMail(link) {
  const m = layout('Verify your email', 'Welcome! Tap the button to confirm that this email address is yours. Then go back to the website and press "I have verified".', 'Verify my email', link,
    'If you did not create an account, you can ignore this email.');
  return { subject: `Verify your email for ${BRAND}`, ...m };
}

export function resetMail(link) {
  const m = layout('Reset your password', 'We got a request to reset the password of your account. Tap the button to choose a new one.', 'Choose a new password', link,
    'If you did not ask for this, you can ignore this email. Your password stays the same.');
  return { subject: `Reset your password for ${BRAND}`, ...m };
}

// deps: { getAuth(), getDb(), send({to,subject,text,html}), env, now() }
export function makeHandler(deps) {
  const env = deps.env || {};
  const now = deps.now || (() => Date.now());
  const site = String(env.SITE_URL || '').replace(/\/+$/, '');
  const origins = String(env.ALLOWED_ORIGINS || site).split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);

  // Counts requests per key in a time window. Returns true while the key is still under its limit.
  async function hit(db, key, limit, windowMs) {
    const ref = db.collection('mailLimits').doc(createHash('sha256').update(key).digest('hex').slice(0, 40));
    const snap = await ref.get(), t = now();
    let n = 1, start = t;
    if (snap.exists) { const d = snap.data(); if (t - d.start < windowMs) { n = d.n + 1; start = d.start; } }
    await ref.set({ n, start, expireAt: new Date(start + windowMs * 2) });
    return n <= limit;
  }

  async function link(make) {
    try { return await make(site ? { url: site + '/' } : undefined); }
    catch (e) { if (site && /continue-uri|unauthorized-domain/.test(String((e && e.code) || ''))) return make(undefined); throw e; }
  }

  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ ok: false });
    const origin = String(req.headers.origin || '').replace(/\/+$/, '');
    if (!origin || !origins.includes(origin)) return res.status(403).json({ ok: false });
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
    if (!body || typeof body !== 'object' || (body.type !== 'verify' && body.type !== 'reset')) return res.status(400).json({ ok: false });
    if (body.type === 'reset' && !emailOk(body.email)) return res.status(400).json({ ok: false });

    let auth, db;
    try { auth = deps.getAuth(); db = deps.getDb(); } catch (e) { return res.status(503).json({ ok: false, error: 'not-configured' }); }

    try {
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
      if (!(await hit(db, 'ip:' + ip, 20, 3600000))) return res.status(429).json({ ok: false });

      if (body.type === 'verify') {
        const m = String(req.headers.authorization || '').match(/^Bearer (.+)$/);
        if (!m) return res.status(401).json({ ok: false });
        let who;
        try { who = await auth.verifyIdToken(m[1]); } catch (e) { return res.status(401).json({ ok: false }); }
        if (!who.email) return res.status(400).json({ ok: false });
        if (who.email_verified) return res.status(200).json({ ok: true, already: true });
        if (!(await hit(db, 'verify:' + who.uid, 1, 60000))) return res.status(429).json({ ok: false });
        const url = await link((s) => auth.generateEmailVerificationLink(who.email, s));
        await deps.send({ to: who.email, ...verifyMail(url) });
        return res.status(200).json({ ok: true });
      }

      // reset: the answer is always the same, so nobody can use this to find out who has an account
      const email = body.email.trim().toLowerCase();
      if (!(await hit(db, 'reset:' + email, 1, 60000))) return res.status(200).json({ ok: true });
      let url;
      try { url = await link((s) => auth.generatePasswordResetLink(email, s)); }
      catch (e) { if (/not-found/.test(String((e && e.code) || ''))) return res.status(200).json({ ok: true }); throw e; }
      await deps.send({ to: email, ...resetMail(url) });
      return res.status(200).json({ ok: true });
    } catch (e) {
      console.error('auth-email failed:', (e && (e.code || e.message)) || 'unknown');
      return res.status(500).json({ ok: false });
    }
  };
}
