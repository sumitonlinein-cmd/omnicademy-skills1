# Security

This site is used by children, so it collects as little as possible and locks the rest down.
This file says what protects what, and what is still your job.

## What the design does

| Risk | What stops it |
| --- | --- |
| Someone makes themselves an admin | Admin = a document in `/admins/{uid}`. The rules forbid writing it from the site. Only the Firebase console can. |
| A student reads another student's data | Every rule checks `uid == request.auth.uid`. Only admins can list students. |
| A student fakes a quiz pass | Answers are in `/keys` (admins only). An attempt document can only be created when its answers equal the key, and the rule checks that on the server. |
| Lessons read by people who did not register | `/lessons` needs a signed-in student with a verified email. The public course document has titles only. |
| Fake accounts and spam | Email verification is required before any write that matters (quiz, progress, certificate, feedback). |
| Fake certificates | A certificate is created as "pending" and cannot be changed by the student. Only an admin can mark it verified. It needs the final-quiz attempt to exist when the course has a final quiz. |
| Script injection (XSS) | All text from users and from the database is put on the page with `textContent`. The only `innerHTML` uses are fixed icons. Links are only used when they start with `https://`. |
| Clickjacking, content sniffing, mixed content | `vercel.json` sends CSP, `X-Frame-Options`, `nosniff`, HSTS, a strict referrer policy and a permissions policy. |
| A leaked config | The Firebase web config is public by design. Rules protect the data. The API key can also be restricted to your website (README step 5). |
| Passwords | Handled by Firebase Authentication. They are hashed. Neither this code nor the admins can read them. |
| Tracking of children | No analytics, no ads, no third-party scripts except Firebase and Google Fonts. YouTube uses the privacy-enhanced domain. |
| The Brevo SMTP key or Firebase service account leaks | They exist only in Vercel environment variables, never in the website files. The function `api/auth-email.js` checks that the request comes from your own site, needs the student's sign-in token to send a verification mail, sends only to the address inside that token, limits each student and each address to one mail a minute and each internet address to 20 an hour, and answers a password-reset request the same way whether or not the account exists. |
| Bad CSV exports | Cells that start with `=`, `+`, `-` or `@` are neutralised in the student export. |

## What is still your job

1. **Publish the rules** (`firestore.rules`) and re-publish after any change. Test them (README step 8).
2. **Restrict the API key** to your website and to the three APIs the site uses (README step 5).
3. **Turn on 2-step verification** on the Google account that owns the Firebase project, and on the
   GitHub and Vercel accounts. Whoever controls those accounts controls the site.
4. **Keep the admin list short.** Each admin can read every student's name, class and city.
5. **Consider App Check** (Firebase console > App Check, with reCAPTCHA v3). It makes it much harder for
   scripts to hammer sign-up and the database. Switch it on only after the site works, because
   enforcing it blocks anything that is not your website.
6. **Set a budget alert** in Google Cloud if you ever move to a paid plan, so a flood of traffic cannot
   surprise you.
7. **Take backups.** Admin > Backup > Download backup after big changes. Keep the file private: it
   contains the quiz answers.
8. **Fill in the privacy page** and get it read by someone who knows the law. India's data protection
   law treats everyone under 18 as a child and asks for a parent's or guardian's verified consent. This
   site records a tick box and the date. Whether that is enough for your situation is a question for a
   legal adviser. I am not a lawyer.
9. **Answer data requests.** A student can delete their data from the account menu. For a parent's
   request, use Admin > Students > Delete data, then delete the login in Firebase console >
   Authentication > Users.

## Keys you must protect

- **The Firebase service-account key** (Vercel variable `FIREBASE_SERVICE_ACCOUNT`) can act as the site's server.
  Give that account only the two roles in the README, never upload the file, and delete the key in Google Cloud if
  you think it was seen.
- **The Brevo SMTP key** can send email as you. Delete it in Brevo and make a new one if it leaks.

## Known limits

- **Trial and error.** Quizzes cannot count wrong attempts (rules cannot). A student can try answers
  repeatedly. This is why an admin verifies certificates, and why final quizzes should be short.
- **The email endpoint can be called by scripts.** The Origin check stops other websites, but a script can fake it. The one-a-minute and 20-an-hour limits keep abuse small, and Brevo's own daily limit is the last stop.
- **Rate limits.** Firestore rules cannot rate-limit. App Check and Firebase's built-in limits are the
  protection. Firebase Authentication already slows down repeated wrong passwords.
- **Public certificate pages.** Anyone with a certificate's link can see the name, course and date on it.
  The link contains a long random part, so it cannot be guessed.
- **Photos live in the database.** They are small JPEGs. Only admins can add them.
- **Email delivery.** Verification and reset emails are sent by Firebase from its own address and can
  land in spam. Tell students to check spam.

## If something goes wrong

- **A student's account is abused:** Firebase console > Authentication > Users > Disable the user.
- **An admin account may be stolen:** delete its document in `/admins`, disable the user, change the
  Google, GitHub and Vercel passwords.
- **Bad content on the site:** Admin > Site or Courses > fix and save. It is live at once.
- **You need to go back:** Admin > Backup > Restore a backup file.
- **A security problem in this code:** fix it in GitHub. Vercel redeploys automatically.
