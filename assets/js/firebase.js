// Firebase setup.
// The values below are the public "web app config" from the Firebase console. They are meant to be
// visible in the browser. What protects your data is firestore.rules, not secrecy of this config.
// NEVER put a service-account file, a password or a private key anywhere in this repository.

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { initializeFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyA69-opKrl0Md7jC3b8D8tEOnccShLPk_Y",
  authDomain: "omni-academy-skills.firebaseapp.com",
  projectId: "omni-academy-skills",
  storageBucket: "omni-academy-skills.firebasestorage.app",
  messagingSenderId: "751722488422",
  appId: "1:751722488422:web:cd896841796df2d515c3a7",
  measurementId: "G-JVSZRD8XE3",
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
// Auto-detect: if the normal streaming connection is blocked by a network or proxy, switch to long polling.
export const db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });

// Google Analytics is OFF on purpose: this site is used by children, so it does not track visitors.
// If you ever turn it on, also add https://*.google-analytics.com and https://*.analytics.google.com
// to connect-src in vercel.json, and update the privacy page.
export const ENABLE_ANALYTICS = false;
if (ENABLE_ANALYTICS) {
  import("https://www.gstatic.com/firebasejs/13.4.0/firebase-analytics.js").then((m) => m.getAnalytics(app));
}

export {
  onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
  sendEmailVerification, sendPasswordResetEmail, deleteUser, reload,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

export {
  doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, collection, query, where, orderBy, limit,
  serverTimestamp, arrayUnion, writeBatch, getCountFromServer,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
