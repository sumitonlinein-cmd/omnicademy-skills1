// Sends the verification and password-reset emails.
// First choice: our own function /api/auth-email, which sends through Brevo (set up in README, "Emails with Brevo").
// If that function is not set up or is down, we fall back to Firebase's built-in emails, so nobody gets stuck.
// No SMTP key is ever in this file or in any file of the website.

import { auth, sendEmailVerification, sendPasswordResetEmail } from './firebase.js';
import { withTimeout } from './lib.js';

async function call(body, token) {
  const r = await withTimeout(fetch('/api/auth-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  }), 15000);
  if (r.status === 429) { const e = new Error('throttled'); e.code = 'throttled'; throw e; }
  if (!r.ok) throw new Error('mail ' + r.status);
}

export async function sendVerifyMail() {
  try { await call({ type: 'verify' }, await auth.currentUser.getIdToken()); return 'brevo'; }
  catch (e) { if (e && e.code === 'throttled') throw e; }
  await sendEmailVerification(auth.currentUser);
  return 'firebase';
}

export async function sendResetMail(email) {
  try { await call({ type: 'reset', email }); return 'brevo'; }
  catch (e) { if (e && e.code === 'throttled') throw e; }
  await sendPasswordResetEmail(auth, email);
  return 'firebase';
}
