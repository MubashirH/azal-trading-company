import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import {
  browserLocalPersistence,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { environment } from '../../environments/environment';
import { FIREBASE_RUNTIME_ENABLED, getFirebaseAuth } from './firebase.client';

export const SESSION_EXPIRES_AT_KEY = 'mudabbir-auth-session-expires-at';
export const SESSION_DURATION_MS = 72 * 60 * 60 * 1000; // 72 hours

export type AuthStatus = 'checking' | 'authenticated' | 'unauthenticated';

export interface AuthActionResult {
  ok: boolean;
  error?: string;
}

@Injectable({
  providedIn: 'root',
})
export class FirebaseAuthService {
  private readonly firebaseEnabled = inject(FIREBASE_RUNTIME_ENABLED);
  private readonly destroyRef = inject(DestroyRef);

  readonly status = signal<AuthStatus>(this.firebaseEnabled ? 'checking' : 'authenticated');
  readonly userEmail = signal<string | null>(null);
  readonly userUid = signal<string | null>(this.firebaseEnabled ? null : environment.ownerUid);
  readonly authError = signal<string | null>(null);
  readonly sessionExpiresAt = signal<number | null>(this.readSessionExpiresAt());

  readonly isEnabled = computed(() => this.firebaseEnabled);
  readonly isAuthenticated = computed(() => this.status() === 'authenticated');

  constructor() {
    if (!this.firebaseEnabled) {
      return;
    }

    const auth = getFirebaseAuth();
    void setPersistence(auth, browserLocalPersistence).catch(() => {
      // Fall back to default persistence if local persistence is unavailable
    });

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!user) {
        this.clearSessionMarker();
        this.userEmail.set(null);
        this.userUid.set(null);
        this.status.set('unauthenticated');
        return;
      }

      if (user.uid !== environment.ownerUid) {
        this.clearSessionMarker();
        this.userEmail.set(null);
        this.userUid.set(null);
        this.authError.set('Access denied: this account is not authorized for this ledger.');
        this.status.set('unauthenticated');
        void firebaseSignOut(auth).catch(() => {});
        return;
      }

      if (!this.isSessionValid()) {
        this.clearSessionMarker();
        this.userEmail.set(null);
        this.userUid.set(null);
        this.authError.set('Your 72-hour session has expired. Please sign in again.');
        this.status.set('unauthenticated');
        void firebaseSignOut(auth).catch(() => {});
        return;
      }

      this.authError.set(null);
      this.userEmail.set(user.email);
      this.userUid.set(user.uid);
      this.status.set('authenticated');
    });

    const timerId = setInterval(() => {
      if (this.status() === 'authenticated' && !this.isSessionValid()) {
        void this.expireSession();
      }
    }, 60_000);

    this.destroyRef.onDestroy(() => {
      unsubscribe();
      clearInterval(timerId);
    });
  }

  isSessionValid(nowMs = Date.now()): boolean {
    const expiresAt = this.readSessionExpiresAt();
    return expiresAt !== null && expiresAt > nowMs;
  }

  async signIn(email: string, password: string): Promise<AuthActionResult> {
    this.authError.set(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      return { ok: false, error: 'Please enter both email and password.' };
    }

    if (!this.firebaseEnabled) {
      this.writeNewSessionMarker();
      this.userEmail.set(trimmedEmail);
      this.userUid.set(environment.ownerUid);
      this.status.set('authenticated');
      return { ok: true };
    }

    try {
      const auth = getFirebaseAuth();
      await setPersistence(auth, browserLocalPersistence).catch(() => {});
      // Write fresh 72-hour session timestamp before auth state listener resolves
      this.writeNewSessionMarker();
      const credential = await signInWithEmailAndPassword(auth, trimmedEmail, password);

      if (credential.user.uid !== environment.ownerUid) {
        this.clearSessionMarker();
        await firebaseSignOut(auth).catch(() => {});
        const msg = 'Access denied: this account is not authorized for this ledger.';
        this.authError.set(msg);
        this.status.set('unauthenticated');
        return { ok: false, error: msg };
      }

      this.userEmail.set(credential.user.email);
      this.userUid.set(credential.user.uid);
      this.status.set('authenticated');
      return { ok: true };
    } catch (err: unknown) {
      this.clearSessionMarker();
      const message = this.mapAuthError(err);
      this.authError.set(message);
      return { ok: false, error: message };
    }
  }

  async sendPasswordReset(email: string): Promise<AuthActionResult> {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      return { ok: false, error: 'Enter your account email to receive a password reset link.' };
    }

    if (!this.firebaseEnabled) {
      return { ok: true };
    }

    try {
      const auth = getFirebaseAuth();
      await sendPasswordResetEmail(auth, trimmedEmail);
      return { ok: true };
    } catch (err: unknown) {
      return { ok: false, error: this.mapAuthError(err) };
    }
  }

  async signOut(): Promise<void> {
    this.clearSessionMarker();
    this.userEmail.set(null);
    this.userUid.set(null);
    this.authError.set(null);
    this.status.set('unauthenticated');

    if (this.firebaseEnabled) {
      try {
        await firebaseSignOut(getFirebaseAuth());
      } catch {
        // Ignore network errors during local sign-out
      }
    }
  }

  private async expireSession(): Promise<void> {
    this.clearSessionMarker();
    this.userEmail.set(null);
    this.userUid.set(null);
    this.authError.set('Your 72-hour session has expired. Please sign in again.');
    this.status.set('unauthenticated');

    if (this.firebaseEnabled) {
      try {
        await firebaseSignOut(getFirebaseAuth());
      } catch {
        // Ignore
      }
    }
  }

  private writeNewSessionMarker(nowMs = Date.now()): void {
    const expiresAt = nowMs + SESSION_DURATION_MS;
    this.sessionExpiresAt.set(expiresAt);
    try {
      globalThis.localStorage?.setItem(SESSION_EXPIRES_AT_KEY, String(expiresAt));
    } catch {
      // Ignore storage errors
    }
  }

  private readSessionExpiresAt(): number | null {
    try {
      const raw = globalThis.localStorage?.getItem(SESSION_EXPIRES_AT_KEY);
      if (!raw) return null;
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  }

  private clearSessionMarker(): void {
    this.sessionExpiresAt.set(null);
    try {
      globalThis.localStorage?.removeItem(SESSION_EXPIRES_AT_KEY);
    } catch {
      // Ignore
    }
  }

  private mapAuthError(err: unknown): string {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';

    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Invalid email or password.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/too-many-requests':
        return 'Too many failed attempts. Please wait a few minutes and try again.';
      case 'auth/network-request-failed':
        return 'Network error. Check your internet connection and try again.';
      case 'auth/user-disabled':
        return 'This account has been disabled.';
      default:
        return 'Authentication failed. Please check your credentials and try again.';
    }
  }
}
