import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
  signOut,
  Auth,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { logger, monitoredFetch } from './logger';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/contacts',
  'https://www.googleapis.com/auth/youtube',
];

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;

// Strictly in-memory OAuth access token (never stored in localStorage or sessionStorage)
let cachedGoogleAccessToken: string | null = null;
let tokenExpiresAt: number | null = null;
let isSigningIn = false;

// Strictly in-memory app-managed account session token
let cachedAppUserToken: string | null = null;

function ensureFirebaseAuth(): Auth {
  if (!appInstance) {
    appInstance = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  }
  if (!authInstance) {
    authInstance = getAuth(appInstance);
  }
  return authInstance;
}

function buildGoogleProvider(forceAccountSelect = true): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  if (forceAccountSelect) {
    provider.setCustomParameters({ prompt: 'select_account' });
  }
  return provider;
}

export interface GoogleSessionState {
  user: User | null;
  accessToken: string | null;
  expiresAt: number | null;
  isTokenExpired: boolean;
}

export interface AppManagedUser {
  id: string;
  email: string;
  displayName: string;
  type: 'app_managed';
}

export function initGoogleAuthListener(
  onChange: (state: GoogleSessionState) => void
): () => void {
  const auth = ensureFirebaseAuth();
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedGoogleAccessToken = null;
      tokenExpiresAt = null;
      onChange({ user: null, accessToken: null, expiresAt: null, isTokenExpired: false });
      return;
    }
    if (isSigningIn) return;
    const expired = tokenExpiresAt ? Date.now() >= tokenExpiresAt : false;
    onChange({
      user,
      accessToken: expired ? null : cachedGoogleAccessToken,
      expiresAt: tokenExpiresAt,
      isTokenExpired: !cachedGoogleAccessToken || expired,
    });
  });
}

export async function signInWithGoogleOAuth(switchAccount = true): Promise<GoogleSessionState> {
  if (isSigningIn) {
    throw new Error('Authentication request is already in progress.');
  }
  const auth = ensureFirebaseAuth();
  const provider = buildGoogleProvider(switchAccount);
  isSigningIn = true;
  logger.log({
    level: 'info',
    category: 'auth',
    component: 'GoogleOAuth',
    message: 'Initiating Google OAuth 2.0 popup sign-in...',
  });

  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Sign-In completed, but no OAuth access token was returned.');
    }
    cachedGoogleAccessToken = credential.accessToken;
    // Standard Google OAuth access token TTL is 3600s; refresh buffer 3500s
    tokenExpiresAt = Date.now() + 3500 * 1000;

    logger.log({
      level: 'info',
      category: 'auth',
      component: 'GoogleOAuth',
      message: `Authenticated as ${result.user.email || result.user.uid}`,
    });

    return {
      user: result.user,
      accessToken: cachedGoogleAccessToken,
      expiresAt: tokenExpiresAt,
      isTokenExpired: false,
    };
  } catch (err: any) {
    const code = err?.code || '';
    const msg = err?.message || 'Google OAuth sign-in failed.';
    let cause = msg;
    let recovery = 'Try signing in again and ensure popups are allowed for this site.';
    if (code === 'auth/popup-blocked') {
      cause = 'Browser blocked the Google OAuth popup window.';
      recovery = 'Allow popups for this origin in your browser settings and retry.';
    } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      cause = 'Sign-in popup was closed before authorization finished.';
      recovery = 'Complete the Google consent screen inside the popup window.';
    } else if (code === 'auth/unauthorized-domain') {
      cause = 'Current preview domain is not yet authorized in Firebase Auth.';
      recovery = 'Verify OAuth configuration or test from the authorized app URL.';
    }
    logger.log({
      level: 'error',
      category: 'auth',
      component: 'GoogleOAuth',
      message: `Google OAuth error (${code || 'unknown'}): ${msg}`,
      cause,
      recovery,
    });
    throw new Error(cause);
  } finally {
    isSigningIn = false;
  }
}

export async function disconnectGoogleAccount(): Promise<void> {
  const auth = ensureFirebaseAuth();
  await signOut(auth);
  cachedGoogleAccessToken = null;
  tokenExpiresAt = null;
  logger.log({
    level: 'info',
    category: 'auth',
    component: 'GoogleOAuth',
    message: 'Disconnected Google account and cleared in-memory OAuth token.',
  });
}

export function getGoogleAccessToken(): string | null {
  if (!cachedGoogleAccessToken) return null;
  if (tokenExpiresAt && Date.now() >= tokenExpiresAt) {
    cachedGoogleAccessToken = null;
    return null;
  }
  return cachedGoogleAccessToken;
}

export function getTokenExpiryTime(): number | null {
  return tokenExpiresAt;
}

export function getCurrentFirebaseUser(): User | null {
  return ensureFirebaseAuth().currentUser;
}

export async function googleApiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = getGoogleAccessToken();
  if (!token) {
    throw new Error('Google OAuth access token is missing or expired. Reconnect your Google account.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await monitoredFetch(url, { ...init, headers });
  if (res.status === 401) {
    cachedGoogleAccessToken = null;
    tokenExpiresAt = null;
    logger.log({
      level: 'warn',
      category: 'auth',
      component: 'GoogleOAuth',
      message: 'Google API returned 401 Unauthorized; cleared expired access token.',
      cause: 'Access token expired or revoked',
      recovery: 'Click Reconnect Google Account to obtain a fresh OAuth token.',
    });
  }
  return res;
}

// Independent App-Managed Account Methods (Stored on backend, token strictly in memory)
export function getAppUserToken(): string | null {
  return cachedAppUserToken;
}

export function clearAppUserToken(): void {
  cachedAppUserToken = null;
}

export async function registerAppAccount(username: string, displayName: string, password: string): Promise<AppManagedUser> {
  const res = await monitoredFetch('/api/app-auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, displayName, password }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Registration failed');
  }
  cachedAppUserToken = data.token;
  return data.user;
}

export async function loginAppAccount(email: string, password: string): Promise<AppManagedUser> {
  const res = await monitoredFetch('/api/app-auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Login failed');
  }
  cachedAppUserToken = data.token;
  return data.user;
}
