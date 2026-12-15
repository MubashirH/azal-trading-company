import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './app.component';
import { LEDGER_STORAGE_KEY } from './services/mock-ledger.service';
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
});
