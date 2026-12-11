// POST /api/auth-email   body: { type: "verify" } with the student's sign-in token, or { type: "reset", email }
// Sends the email through Brevo SMTP. All secrets come from Vercel > Settings > Environment Variables.
//   FIREBASE_SERVICE_ACCOUNT  the service-account JSON (one value, the whole file)
//   BREVO_SMTP_USER           the SMTP login shown in Brevo > SMTP & API
//   BREVO_SMTP_KEY            the SMTP key (password) from the same page
//   MAIL_FROM                 for example: Omnicademy Skills <hello@yourdomain.com>  (a sender verified in Brevo)
//   SITE_URL                  for example: https://omnicademy-skills.us.ci
//   ALLOWED_ORIGINS           optional, comma separated, if the site has more than one address

import nodemailer from 'nodemailer';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { makeHandler } from './_lib.js';

function app() {
  if (!getApps().length) initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
}

let transport;
function mailer() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: process.env.BREVO_SMTP_HOST || 'smtp-relay.brevo.com',
      port: Number(process.env.BREVO_SMTP_PORT || 587),
      secure: false,
      requireTLS: true,
      auth: { user: process.env.BREVO_SMTP_USER, pass: process.env.BREVO_SMTP_KEY },
    });
  }
  return transport;
}

export default makeHandler({
  env: process.env,
  getAuth: () => { app(); return getAuth(); },
  getDb: () => { app(); return getFirestore(); },
  send: async ({ to, subject, text, html }) => {
    if (!process.env.MAIL_FROM || !process.env.BREVO_SMTP_USER || !process.env.BREVO_SMTP_KEY) throw new Error('mail not configured');
    await mailer().sendMail({ from: process.env.MAIL_FROM, to, subject, text, html });
  },
});
