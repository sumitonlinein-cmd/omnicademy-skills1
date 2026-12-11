# Omnicademy Skills

Free digital-skills courses for students in grades 8 to 12 in Haryana, India.

This is a plain website (HTML, CSS and JavaScript, no build step) with a Firebase backend:

- **Students** register with email and password, verify their email, then learn level by level.
  Courses do not open until a student has registered and verified their email.
- **Quizzes are checked on the server.** The right answers are stored where students cannot read them
  and `firestore.rules` compares each attempt with them. A pass cannot be faked from the browser.
- **Certificates** are created by the student after the final quiz, show as "pending", and become
  "verified" when an admin checks the quiz passes. Anyone can check a certificate at `/verify/?id=...`.
- **Admin panel** at `/admin/` (installable as an app) for courses, lessons, questions, site text,
  team, projects, students, certificates, feedback and backups.

Read **SECURITY.md** as well. It explains what is protected and what is not.

## What is in this folder

```
index.html              The public website (written out in HTML so search engines can read it)
privacy/index.html      Privacy page (fill in the contact email)
verify/index.html       Certificate check page
admin/index.html        Admin panel, plus manifest.webmanifest and sw.js (installable app)
404.html
assets/css/             site.css, admin.css
assets/js/              site.js (website), admin.js, firebase.js (your config), mail.js, lib.js, defaults.js, verify.js
api/auth-email.js       Server function that sends the verify and reset emails through Brevo (see "Emails with Brevo")
assets/img/             logo and icons
firestore.rules         Security rules for the database  <-- the most important file
firestore.indexes.json  (empty: no special indexes are needed)
firebase.json, .firebaserc   Firebase CLI settings
vercel.json             Security headers (CSP, HSTS and more) for Vercel
robots.txt, sitemap.xml Search engines
tests/                  Tests for the helper code (npm test)
```

## What you need

- A Google account (you already made the Firebase project `omni-academy-skills`)
- A GitHub account and a Vercel account
- A separate email address for the academy (do not use a personal one on the privacy page)

## Step 1: Firebase

Open https://console.firebase.google.com and choose the project `omni-academy-skills`.

1. **Authentication > Sign-in method:** switch on **Email/Password**. Leave "Email link" off.
2. **Authentication > Settings:** switch on **Email enumeration protection** if it is shown. In
   **Password policy** require at least 8 characters.
3. **Firestore Database > Create database** if you have not yet. Choose **production mode**.
   If you can choose a region, **Mumbai (asia-south1)** is the closest. It cannot be changed later.
4. **Firestore Database > Rules:** delete everything in the box, paste the full text of
   `firestore.rules`, and press **Publish**.
   (Or with the Firebase CLI: `npm i -g firebase-tools`, `firebase login`, `firebase deploy --only firestore`.)
5. **Do not turn on Storage.** It needs a paid plan and this project does not use it.
6. Leave **Google Analytics** off for the website. The code does not use it, on purpose, because the
   students are children.

## Step 2: GitHub

1. Create a new repository, for example `omnicademy-skills`. A **private** repository is fine.
2. Upload all files from this folder (on GitHub: Add file > Upload files, drag the folder contents in,
   including the hidden files such as `.gitignore`). Commit.

Never upload a service-account file, a password or a private key. The Firebase web config in
`assets/js/firebase.js` is public by design and is safe.

## Step 3: Vercel

1. In Vercel choose **Add New > Project**, pick the repository.
2. **Framework Preset: Other.** Leave Build Command and Output Directory empty. Press **Deploy**.
3. Open the address Vercel gives you, for example `https://omnicademy-skills.vercel.app`.
4. Note: Vercel's free "Hobby" plan is for personal, non-commercial use. Check Vercel's terms for your
   case. Firebase Hosting, Cloudflare Pages and Netlify also work; `firebase.json` already has Firebase
   Hosting headers if you prefer it.

## Step 4: Tell the site its own address

Find and replace `https://YOUR-SITE.vercel.app` with your real address in these four files:
`index.html`, `privacy/index.html`, `robots.txt`, `sitemap.xml`. Commit. Vercel redeploys on its own.

In `privacy/index.html` also replace the yellow text `[add the academy contact email here]`.

## Step 5: Allow your website to use sign-in

**Firebase > Authentication > Settings > Authorized domains > Add domain**: add your Vercel address
(just the host name, for example `omnicademy-skills.vercel.app`) and your own domain if you have one.
Without this, sign-in can fail or hang. Add **every** address you open the site on: the `.vercel.app` one and your own domain
(for example `omnicademy-skills.us.ci`).

Also lock the API key to your website (recommended): in https://console.cloud.google.com open the
project > **APIs & Services > Credentials > the Browser key**. Under **Application restrictions** choose
**Websites** and add your Vercel address with `/*` at the end, and `omni-academy-skills.firebaseapp.com/*`.
Under **API restrictions** allow only Identity Toolkit API, Token Service API and Cloud Firestore API.

## Step 6: Make yourself the admin

Nobody can become admin from the website. You do it once in the Firebase console:

1. Create your own account: either register on the website, or **Authentication > Users > Add user**.
2. In **Authentication > Users** copy the **User UID** of your account.
3. **Firestore Database > Start collection** (or Add document) with collection id `admins`,
   **Document ID = your UID**, and one field `role` (string) with the value `admin`.
4. Go to `https://YOUR-SITE/admin/` and sign in. To add another admin later, repeat steps 2 and 3
   for their UID. To remove an admin, delete their document in `admins`.

## Step 7: Fill the site

In the admin panel:

1. **Backup > Load starter content** (once). This adds your courses, FAQ, team names and a sample
   project. Photos are not included: add them again in Team and Projects.
2. **Site:** WhatsApp link, "Join our team" form link (the section shows only when this is set),
   privacy note, announcement bar, footer links, events, and the **Welcome screen**: a title and message
   that are typed out on the green-lines background when someone opens the website, with an optional
   button link and an optional YouTube video. Press Save, then **Preview on the website**.
3. **Courses > Edit:** for every level write the lesson, add a YouTube link, and add 1 or 2 questions.
   Add a final quiz. Every level should have at least one question; a level without a question can be
   skipped by pressing Continue.
4. Press **Publish** on a course when it is ready. Courses that are hidden do not show.

## Step 8: Test before you tell students

Do this once with a fresh test account (use a second email address):

1. Open the site. Press a course, then **Continue**. It must ask you to register first.
2. Register, open the verification email, press the link, then **I have verified** on the site.
3. Open level 1. The lesson and video must show. Answer the question wrongly: it must say "Not quite".
   Answer correctly: it must pass, and the next level must unlock.
4. Finish every level and the final quiz. Press **Claim certificate**, type a name, create it.
5. Open the verify link printed on the certificate. It must say "Not verified yet".
6. In the admin panel go to **Certificates**, press **Evidence**, then **Verify**. Reload the verify link.
7. In the admin panel check **Students** shows your test account. Press **Delete data** on it.
8. Sign out, then open `/admin/` with a normal student account. It must say it is not an admin.
9. Open the site in a private window. Open the browser console (F12). There must be no red
   "Content Security Policy" or "permission-denied" errors on the home page.
10. On a phone: install the admin app (admin page > Install admin app).

## Emails with Brevo (recommended)

By default Firebase sends the "verify your email" and "reset your password" emails from its own address, and
they often land in spam. This project can send them through your Brevo account instead, so they come from
your own address.

**Do not put the Brevo SMTP key in the website files.** Everything in `assets/` is public: anyone could open it,
copy the key and send spam in your name, and Brevo would suspend the account. So the key lives only in
Vercel's *Environment Variables*, and a small server function (`api/auth-email.js`) uses it. If the function is
not set up, the website quietly falls back to Firebase's own emails, so nothing breaks while you set this up.

1. **Brevo.** In Brevo go to *Senders, Domains & Dedicated IPs*. Add your own domain and add the DNS records Brevo
   shows (the Brevo code, DKIM, SPF; also add a DMARC record). Add and verify the sender address you will use,
   for example `hello@yourdomain.com`. Without this the emails go to spam. Then open *SMTP & API > SMTP* and press
   **Generate a new SMTP key**. Copy it now, it is shown only once. Also note the **Login** on that page.
   (Brevo's free plan has a daily sending limit. Check its current number on Brevo's pricing page.)
2. **Firebase service account.** In https://console.cloud.google.com choose the project, then
   *IAM & Admin > Service accounts > Create service account* (name it `mailer`). Give it only two roles:
   **Firebase Authentication Admin** and **Cloud Datastore User**. Open it, *Keys > Add key > Create new key > JSON*.
   A file downloads. Open it in a text editor and copy **all** of its text. Never upload this file to GitHub.
3. **Vercel.** Project > *Settings > Environment Variables*. Add these (tick Production, Preview and Development):

   | Name | Value |
   | --- | --- |
   | `BREVO_SMTP_USER` | the Login from Brevo's SMTP page |
   | `BREVO_SMTP_KEY` | the SMTP key from step 1 |
   | `MAIL_FROM` | `Omnicademy Skills <hello@yourdomain.com>` (an address verified in Brevo) |
   | `SITE_URL` | your site address with https, no slash at the end, for example `https://omnicademy-skills.us.ci` |
   | `FIREBASE_SERVICE_ACCOUNT` | the full text of the JSON file from step 2 |
   | `ALLOWED_ORIGINS` | optional, only if the site has more than one address, separated by commas |

   Then **Deployments > Redeploy**, because variables are read only when a deployment starts.
4. **Test.** Register a new account. The email should arrive from your own address. In Brevo
   *Transactional > Logs* you will see it. If the email still comes from Firebase, open Vercel
   *Logs* and look at `/api/auth-email` for the reason (a missing variable gives a 503).
5. Optional tidy-up: in Firestore > *TTL* add a policy for collection `mailLimits`, field `expireAt`, so the
   small rate-limit records delete themselves.

If a key is ever leaked: in Brevo delete the SMTP key, and in Google Cloud delete the service-account key, then
make new ones and update Vercel.

## If something does not work

| What you see | What to do |
| --- | --- |
| Sign-in says "not switched on" | Step 1.1: Email/Password is not enabled |
| The Sign in button goes grey and nothing happens | Wait 20 seconds. The page now shows what went wrong and a code in brackets, for example `(auth/unauthorized-domain)` or `(timeout)`. Send that code. If it says timeout: open the site in a normal window with ad blockers and Brave Shields switched off for this site, and check the console (F12) for red lines |
| Admin says "not an admin yet" and shows `admins/...` | Create that exact document in Firestore (step 6). The text after `admins/` is your UID |
| Admin says "Firestore did not answer" (after a correct password) | The message now says why. Most often the browser blocks the live Firestore connection: in Brave click the lion icon and switch Shields off for the site, or turn off the ad blocker, or use Chrome or Edge. The other causes it can name are an API key limited to other site addresses, and a Firestore database that was not created |
| Admin says `permission-denied` | The rules are not published. Paste `firestore.rules` into Firestore > Rules and press Publish |
| `auth/unauthorized-domain` | Step 5: add your domain in Authorized domains |
| Courses never appear | Open Courses in admin and press Publish; check the rules were published |
| Quiz always says "Not quite" for right answers | Open the course in admin, check each question has its right answer ticked, and save again. Check the student's email is verified |
| "Missing or insufficient permissions" in the console | The rules were not published, or the student is not verified |
| Blank page and red CSP errors in the console | `vercel.json` blocks something the page needs. Note the blocked address and add it only to the matching directive. Do not remove the whole policy |
| The admin says "not an admin" | The document in `admins` must have your exact UID as its document id |

## Limits you should know

- I could not run this against your live Firebase from where I built it. It was checked for syntax and
  its helper logic has tests, but the rules and the sign-in flow have **not** been tested on a live
  project. Step 8 is your test. Please do it before real students use the site.
- A student can try quiz answers again and again, so a patient student could guess a quiz by trial.
  Certificates are therefore verified by an admin. Keep final quizzes at 5 questions or fewer.
- Team and project photos are stored inside the database as small pictures (about 150 KB each), to avoid
  the paid Storage product. Keep the number of photos modest.
- Video uploads are not supported. Use YouTube links (unlisted videos are fine).
- Quiz explanations are not shown, because showing them would give the answers away.

## Running the tests

`npm test` (needs Node 18 or newer, nothing to install). It tests the helper code in `assets/js/lib.js`.
