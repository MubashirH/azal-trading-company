import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './app.component';
import { LEDGER_STORAGE_KEY } from './services/mock-ledger.service';
import { PwaInstallService } from './services/pwa-install.service';
import { ThemeService } from './services/theme.service';

describe('App', () => {
  beforeEach(async () => {
    localStorage.removeItem('mudabbir-theme');
    localStorage.removeItem(LEDGER_STORAGE_KEY);
    document.documentElement.classList.remove('dark');
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.removeItem('mudabbir-theme');
    localStorage.removeItem(LEDGER_STORAGE_KEY);
    document.documentElement.classList.remove('dark');
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render the ledger shell and dashboard overview', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Mudabbir Ledger');
    expect(compiled.querySelector('h1')?.textContent).toContain('Ledger Overview');
  });

  it('switches between light and dark themes via the header button and persists preference', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const themeService = TestBed.inject(ThemeService);
    const el: HTMLElement = fixture.nativeElement;

    expect(themeService.theme()).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    const toDarkBtn = el.querySelector(
      'button[aria-label="Switch to dark theme"]',
    ) as HTMLButtonElement;
    expect(toDarkBtn).not.toBeNull();
    toDarkBtn.click();
    fixture.detectChanges();

    expect(themeService.theme()).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('mudabbir-theme')).toBe('dark');

    const toLightBtn = el.querySelector(
      'button[aria-label="Switch to light theme"]',
    ) as HTMLButtonElement;
    expect(toLightBtn).not.toBeNull();
    toLightBtn.click();
    fixture.detectChanges();

    expect(themeService.theme()).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('mudabbir-theme')).toBe('light');
  });

  it('shows Install Phone App button when not standalone, opens install guide modal, and hides once installed', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const pwa = TestBed.inject(PwaInstallService);
    const el: HTMLElement = fixture.nativeElement;

    expect(pwa.canShowInstallButton()).toBe(true);
    const installBtn = el.querySelector('button[data-install-app-btn]') as HTMLButtonElement;
    expect(installBtn).not.toBeNull();

    // Without native beforeinstallprompt (e.g., iOS), clicking Install opens the Home Screen guide modal
    installBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const guideModal = el.querySelector('[data-install-guide-modal]') as HTMLElement;
    expect(guideModal).not.toBeNull();
    expect(guideModal.textContent).toContain('Install Mudabbir Ledger');
    expect(guideModal.querySelector('img[src="icons/icon-192x192.png"]')).not.toBeNull();

    pwa.closeInstallGuide();
    fixture.detectChanges();
    expect(el.querySelector('[data-install-guide-modal]')).toBeNull();

    // Once running in standalone mode (launched from phone Home Screen icon), hide Install button
    pwa.isStandalone.set(true);
    fixture.detectChanges();
    expect(pwa.canShowInstallButton()).toBe(false);
    expect(el.querySelector('button[data-install-app-btn]')).toBeNull();
  });
});
