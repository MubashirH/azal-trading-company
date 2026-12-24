import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LoginComponent } from '../components/auth/login.component';
import {
  FirebaseAuthService,
  SESSION_DURATION_MS,
  SESSION_EXPIRES_AT_KEY,
} from './firebase-auth.service';

describe('FirebaseAuthService & LoginComponent', () => {
  beforeEach(() => {
    localStorage.removeItem(SESSION_EXPIRES_AT_KEY);
  });

  afterEach(() => {
    localStorage.removeItem(SESSION_EXPIRES_AT_KEY);
  });

  it('tracks and enforces the 72-hour login session timestamp and clears it on signOut', async () => {
    await TestBed.configureTestingModule({}).compileComponents();
    const auth = TestBed.inject(FirebaseAuthService);

    expect(auth.isSessionValid()).toBe(false);

    const beforeSignIn = Date.now();
    const res = await auth.signIn('owner@mudabbir.com', 'secret123');
    expect(res.ok).toBe(true);
    expect(auth.isAuthenticated()).toBe(true);

    const expiresAt = auth.sessionExpiresAt();
    expect(expiresAt).not.toBeNull();
    expect(expiresAt!).toBeGreaterThanOrEqual(beforeSignIn + SESSION_DURATION_MS);
    expect(auth.isSessionValid(beforeSignIn + SESSION_DURATION_MS - 1000)).toBe(true);
    expect(auth.isSessionValid(beforeSignIn + SESSION_DURATION_MS + 60_000)).toBe(false);

    await auth.signOut();
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.sessionExpiresAt()).toBeNull();
    expect(localStorage.getItem(SESSION_EXPIRES_AT_KEY)).toBeNull();
  });

  it('renders owner-only LoginComponent with password reset toggle and no sign-up flow', async () => {
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.textContent).toContain('Mudabbir Ledger');
    expect(el.textContent).toContain('72-hour session');
    expect(el.textContent).toContain('Sign In');
    expect(el.textContent).not.toContain('Sign Up');
    expect(el.textContent).not.toContain('Create Account');

    fixture.componentInstance.toggleResetMode(true);
    fixture.detectChanges();
    expect(el.textContent).toContain('Reset Password');
    expect(el.textContent).toContain('Send Reset Link');
  });
});
