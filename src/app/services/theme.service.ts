import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';

export type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'mudabbir-theme';

@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  private readonly document = inject(DOCUMENT);

  readonly theme = signal<ThemeMode>(this.readInitialTheme());
  readonly isDark = computed(() => this.theme() === 'dark');

  constructor() {
    this.applyThemeToDom(this.theme());
  }

  toggleTheme(): void {
    this.setTheme(this.isDark() ? 'light' : 'dark');
  }

  setTheme(mode: ThemeMode): void {
    this.theme.set(mode);
    this.applyThemeToDom(mode);
    this.persistTheme(mode);
  }

  private readInitialTheme(): ThemeMode {
    try {
      const saved = globalThis.localStorage?.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') {
        return saved;
      }
    } catch {
      // Ignore storage errors in private/restricted browser contexts
    }
    return this.document.documentElement?.classList.contains('dark') ? 'dark' : 'light';
  }

  private applyThemeToDom(mode: ThemeMode): void {
    const root = this.document.documentElement;
    if (!root) return;
    const dark = mode === 'dark';
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : 'light';

    const themeColorMeta = this.document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', dark ? '#0b1120' : '#f8fafc');
    }

    const appleStatusBarMeta = this.document.querySelector(
      'meta[name="apple-mobile-web-app-status-bar-style"]',
    );
    if (appleStatusBarMeta) {
      appleStatusBarMeta.setAttribute('content', dark ? 'black' : 'default');
    }
  }

  private persistTheme(mode: ThemeMode): void {
    try {
      globalThis.localStorage?.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors in private/restricted browser contexts
    }
  }
}
