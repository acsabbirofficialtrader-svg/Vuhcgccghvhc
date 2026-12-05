import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { apiFetch } from './api';
import type { PublicUser, UserSettings } from '../types';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/userinfo.email');
googleProvider.addScope('https://www.googleapis.com/auth/userinfo.profile');
googleProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory cache only (never persisted to localStorage/sessionStorage)
let memoryGoogleAccessToken: string | null = null;

export function getGoogleAccessToken(): string | null {
  return memoryGoogleAccessToken;
}

export async function signInWithGoogle(): Promise<{
  user: PublicUser;
  settings: UserSettings;
  sessionId: string;
  token?: string;
}> {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  memoryGoogleAccessToken = credential?.accessToken ?? null;

  const idToken = await result.user.getIdToken(true);
  if (!idToken) {
    throw new Error('Google অ্যাকাউন্ট থেকে যাচাই টোকেন পাওয়া যায়নি।');
  }

  return apiFetch<{
    user: PublicUser;
    settings: UserSettings;
    sessionId: string;
    token?: string;
  }>('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify({ idToken }),
  });
}

export async function signOutGoogle(): Promise<void> {
  memoryGoogleAccessToken = null;
  try {
    await signOut(auth);
  } catch {
    // ignore if not signed into Firebase
  }
}
