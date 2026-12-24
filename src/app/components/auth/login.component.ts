import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Lock,
  LogIn,
  LucideAngularModule,
  Mail,
  Package,
} from 'lucide-angular';
import { FirebaseAuthService } from '../../services/firebase-auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, LucideAngularModule],
  template: `
    <div
      class="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10 text-slate-900"
    >
      <div class="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
        <!-- Brand -->
        <div class="flex items-center gap-3">
          <div
            class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs"
          >
            <lucide-icon [img]="PackageIcon" class="h-5 w-5" />
          </div>
          <div>
            <h1 class="text-lg font-bold tracking-tight text-slate-900">Mudabbir Ledger</h1>
            <p class="text-xs text-slate-500">Owner sign-in · 72-hour session</p>
          </div>
        </div>

        @if (resetMode()) {
          <!-- Password Reset Form -->
          <form [formGroup]="resetForm" (ngSubmit)="submitReset()" class="mt-6 space-y-4">
            <div>
              <h2 class="text-sm font-semibold text-slate-900">Reset Password</h2>
              <p class="mt-0.5 text-xs text-slate-500">
                Enter your owner email to receive a Firebase password reset link.
              </p>
            </div>

            <div>
              <label for="reset-email" class="mb-1 block text-xs font-medium text-slate-700">
                Email
              </label>
              <div class="relative">
                <lucide-icon
                  [img]="MailIcon"
                  class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="reset-email"
                  type="email"
                  autocomplete="email"
                  formControlName="email"
                  placeholder="owner@example.com"
                  class="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>
            </div>

            @if (resetSuccess()) {
              <div
                class="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"
              >
                <lucide-icon [img]="CheckCircleIcon" class="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{{ resetSuccess() }}</span>
              </div>
            }

            @if (errorMessage()) {
              <div
                class="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
              >
                <lucide-icon [img]="AlertTriangleIcon" class="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{{ errorMessage() }}</span>
              </div>
            }

            <button
              type="submit"
              [disabled]="submitting() || resetForm.invalid"
              class="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <lucide-icon [img]="KeyRoundIcon" class="h-4 w-4" />
              {{ submitting() ? 'Sending link...' : 'Send Reset Link' }}
            </button>

            <button
              type="button"
              (click)="toggleResetMode(false)"
              class="w-full text-center text-xs font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              Back to Sign In
            </button>
          </form>
        } @else {
          <!-- Email / Password Sign-In Form -->
          <form [formGroup]="loginForm" (ngSubmit)="submitLogin()" class="mt-6 space-y-4">
            <div>
              <label for="login-email" class="mb-1 block text-xs font-medium text-slate-700">
                Email
              </label>
              <div class="relative">
                <lucide-icon
                  [img]="MailIcon"
                  class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="login-email"
                  type="email"
                  autocomplete="email"
                  formControlName="email"
                  placeholder="owner@example.com"
                  class="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div class="mb-1 flex items-center justify-between">
                <label for="login-password" class="block text-xs font-medium text-slate-700">
                  Password
                </label>
                <button
                  type="button"
                  (click)="toggleResetMode(true)"
                  class="text-xs font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div class="relative">
                <lucide-icon
                  [img]="LockIcon"
                  class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="login-password"
                  type="password"
                  autocomplete="current-password"
                  formControlName="password"
                  placeholder="••••••••"
                  class="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>
            </div>

            @if (errorMessage() || auth.authError()) {
              <div
                data-login-error
                class="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
              >
                <lucide-icon [img]="AlertTriangleIcon" class="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{{ errorMessage() || auth.authError() }}</span>
              </div>
            }

            <button
              type="submit"
              [disabled]="submitting() || loginForm.invalid"
              class="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <lucide-icon [img]="LogInIcon" class="h-4 w-4" />
              {{ submitting() ? 'Signing in...' : 'Sign In' }}
            </button>
          </form>
        }
      </div>
    </div>
  `,
})
export class LoginComponent {
  readonly auth = inject(FirebaseAuthService);
  private readonly fb = inject(FormBuilder);

  readonly PackageIcon = Package;
  readonly MailIcon = Mail;
  readonly LockIcon = Lock;
  readonly LogInIcon = LogIn;
  readonly KeyRoundIcon = KeyRound;
  readonly AlertTriangleIcon = AlertTriangle;
  readonly CheckCircleIcon = CheckCircle2;

  readonly resetMode = signal<boolean>(false);
  readonly submitting = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly resetSuccess = signal<string | null>(null);

  readonly loginForm = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  readonly resetForm = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });

  toggleResetMode(enabled: boolean): void {
    this.errorMessage.set(null);
    this.resetSuccess.set(null);
    this.resetMode.set(enabled);
    if (enabled) {
      this.resetForm.controls.email.setValue(this.loginForm.controls.email.value);
    }
  }

  async submitLogin(): Promise<void> {
    if (this.loginForm.invalid || this.submitting()) {
      this.loginForm.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);
    try {
      const { email, password } = this.loginForm.getRawValue();
      const res = await this.auth.signIn(email, password);
      if (!res.ok) {
        this.errorMessage.set(res.error ?? 'Sign-in failed.');
      }
    } finally {
      this.submitting.set(false);
    }
  }

  async submitReset(): Promise<void> {
    if (this.resetForm.invalid || this.submitting()) {
      this.resetForm.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);
    this.resetSuccess.set(null);
    try {
      const { email } = this.resetForm.getRawValue();
      const res = await this.auth.sendPasswordReset(email);
      if (res.ok) {
        this.resetSuccess.set('Password reset email sent. Check your inbox.');
      } else {
        this.errorMessage.set(res.error ?? 'Could not send reset link.');
      }
    } finally {
      this.submitting.set(false);
    }
  }
}
