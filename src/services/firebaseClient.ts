import { initializeApp, getApps, getApp } from 'firebase/app';
import type { FirebaseApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';

export interface AuthSessionUser {
  readonly uid: string;
  readonly displayName: string;
  readonly email: string;
  readonly isAdmin: boolean;
}

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
};

export const firebaseAuthConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId);

let cachedApp: FirebaseApp | undefined;
function getFirebaseApp(): FirebaseApp | undefined {
  if (!firebaseAuthConfigured) return undefined;
  cachedApp ??= getApps()[0] ?? initializeApp(firebaseConfig);
  return cachedApp ?? getApp();
}

/** Retrieves the current user's Firebase ID token for backend Authorization Bearer headers. */
export async function getCurrentIdToken(): Promise<string | undefined> {
  const app = getFirebaseApp();
  if (!app) return undefined;
  const user = getAuth(app).currentUser;
  if (!user) return undefined;
  return user.getIdToken();
}

/** Triggers Google Sign-In popup when Firebase Auth web config is present. */
export async function signInWithGoogle(): Promise<void> {
  const app = getFirebaseApp();
  if (!app) return;
  await signInWithPopup(getAuth(app), new GoogleAuthProvider());
}

/** Signs the current user out of Firebase Auth. */
export async function signOutGoogle(): Promise<void> {
  const app = getFirebaseApp();
  if (!app) return;
  await signOut(getAuth(app));
}

async function mapUser(user: User | null): Promise<AuthSessionUser | null> {
  if (!user) return null;
  const token = await user.getIdTokenResult();
  return {
    uid: user.uid,
    displayName: user.displayName ?? user.email ?? 'Campus user',
    email: user.email ?? '',
    isAdmin: token.claims.admin === true || token.claims.role === 'admin',
  };
}

/** Subscribes to Firebase Authentication state changes on the client. */
export function subscribeAuthState(listener: (user: AuthSessionUser | null) => void): () => void {
  const app = getFirebaseApp();
  if (!app) {
    listener(null);
    return () => undefined;
  }
  return onAuthStateChanged(getAuth(app), (user) => {
    void mapUser(user).then(listener);
  });
}

