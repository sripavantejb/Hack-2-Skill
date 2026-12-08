import { applicationDefault, cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import type { App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Auth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import type { Storage } from 'firebase-admin/storage';

export interface FirebaseServices {
  readonly app: App;
  readonly auth: Auth;
  readonly firestore: Firestore;
  readonly storage: Storage;
}

/** Initializes the singleton Firebase Admin SDK using env credentials or ADC on Cloud Run. */
export function initFirebaseAdmin(options: {
  projectId?: string;
  storageBucket?: string;
  serviceAccountJson?: string;
} = {}): FirebaseServices {
  const existing = getApps()[0];
  if (existing) {
    return {
      app: existing,
      auth: getAuth(existing),
      firestore: getFirestore(existing),
      storage: getStorage(existing),
    };
  }
  const projectId = options.projectId ?? process.env.FIREBASE_PROJECT_ID ?? process.env.GOOGLE_CLOUD_PROJECT;
  const storageBucket = options.storageBucket ?? process.env.FIREBASE_STORAGE_BUCKET
    ?? (projectId ? `${projectId}.firebasestorage.app` : undefined);
  const credential = options.serviceAccountJson
    ? cert(JSON.parse(options.serviceAccountJson) as Record<string, string>)
    : applicationDefault();
  const app = initializeApp({
    credential,
    ...(projectId ? { projectId } : {}),
    ...(storageBucket ? { storageBucket } : {}),
  });
  return {
    app,
    auth: getAuth(app),
    firestore: getFirestore(app),
    storage: getStorage(app),
  };
}

