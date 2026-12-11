// Certificate check page: shows who a certificate was issued to, using the id in the link.
import { db, doc, getDoc } from './firebase.js';
import { $, E } from './lib.js';

const id = new URLSearchParams(location.search).get('id') || '';
const title = $('#vTitle'), body = $('#vBody');

function row(k, v) { const r = E('p', 'vrow'); r.append(E('small', null, k), E('b', null, v)); return r; }

(async () => {
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) { title.textContent = 'No certificate id'; body.append(E('p', 'lgoal', 'Open the full link that is printed on the certificate.')); return; }
  try {
    const s = await getDoc(doc(db, 'certificates', id));
    if (!s.exists()) { title.textContent = 'Not found'; body.append(E('p', 'lgoal', 'We could not find this certificate. Please check the link.')); return; }
    const d = s.data();
    const date = d.createdAt && d.createdAt.toDate ? d.createdAt.toDate().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    title.textContent = d.status === 'verified' ? 'Verified certificate' : d.status === 'revoked' ? 'Certificate withdrawn' : 'Not verified yet';
    body.append(row('Name', d.name), row('Course', d.courseTitle), row('Levels', String(d.levels)), row('Issued', date));
    body.append(E('p', 'lgoal', d.status === 'verified' ? 'The academy has checked this certificate.' : d.status === 'revoked' ? 'The academy has withdrawn this certificate.' : 'The academy has not checked this certificate yet.'));
  } catch (e) { title.textContent = 'Could not check'; body.append(E('p', 'lgoal', 'Please check your internet and try again.')); }
})();
