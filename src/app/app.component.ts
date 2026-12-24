import { Component, inject } from '@angular/core';
import { LoginComponent } from './components/auth/login.component';
import { AppShellComponent } from './components/shell/app-shell.component';
import { FirebaseAuthService } from './services/firebase-auth.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [AppShellComponent, LoginComponent],
  template: `
    @switch (auth.status()) {
      @case ('checking') {
        <div class="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">
          <div class="flex flex-col items-center gap-3">
            <div
              class="h-8 w-8 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent"
            ></div>
            <p class="text-xs font-medium">Checking session…</p>
          </div>
        </div>
      }
      @case ('authenticated') {
        <app-shell />
      }
      @default {
        <app-login />
      }
    }
  `,
})
export class App {
  readonly auth = inject(FirebaseAuthService);
}
