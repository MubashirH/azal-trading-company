import { InjectionToken } from '@angular/core';
import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';
import { environment } from '../../environments/environment';

/**
 * Enables live Firebase Auth + Firestore in the browser app (provided as `true` in app.config.ts).
 * Defaults to `false` so isolated unit tests run offline without network calls.
 */
export const FIREBASE_RUNTIME_ENABLED = new InjectionToken<boolean>('FIREBASE_RUNTIME_ENABLED', {
  providedIn: 'root',
  factory: () => false,
});

export function getFirebaseApp(): FirebaseApp {
  return getApps().length > 0 ? getApp() : initializeApp(environment.firebase);
}

export function getFirebaseAuth(): Auth {
  return getAuth(getFirebaseApp());
}

export function getFirebaseDb(): Firestore {
  return getFirestore(getFirebaseApp());
}
