import { Injectable, computed, signal } from '@angular/core';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

@Injectable({
  providedIn: 'root',
})
export class PwaInstallService {
  private deferredPrompt: BeforeInstallPromptEvent | null = null;

  readonly isStandalone = signal<boolean>(this.detectStandalone());
  readonly isIos = signal<boolean>(this.detectIos());
  readonly isIosChrome = signal<boolean>(this.detectIosChrome());
  readonly hasNativePrompt = signal<boolean>(false);
  readonly installGuideOpen = signal<boolean>(false);

  /** Show the Install App CTA whenever the app is running inside a browser tab (not yet installed). */
  readonly canShowInstallButton = computed<boolean>(() => !this.isStandalone());

  constructor() {
    this.initBrowserListeners();
    this.registerServiceWorker();
  }

  private detectStandalone(): boolean {
    if (typeof window === 'undefined') return false;
    const standaloneMedia =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches;
    const iosStandalone = (window.navigator as { standalone?: boolean })?.standalone === true;
    return Boolean(standaloneMedia || iosStandalone);
  }

  private detectIos(): boolean {
    if (typeof window === 'undefined') return false;
    const ua = window.navigator?.userAgent ?? '';
    const isClassicIos = /iPhone|iPad|iPod/i.test(ua);
    const isIpadOs =
      window.navigator?.platform === 'MacIntel' && (window.navigator?.maxTouchPoints ?? 0) > 1;
    return isClassicIos || isIpadOs;
  }

  private detectIosChrome(): boolean {
    if (typeof window === 'undefined') return false;
    const ua = window.navigator?.userAgent ?? '';
    return /CriOS/i.test(ua);
  }

  private initBrowserListeners(): void {
    if (typeof window === 'undefined') return;

    window.addEventListener('beforeinstallprompt', (event: Event) => {
      event.preventDefault();
      this.deferredPrompt = event as BeforeInstallPromptEvent;
      this.hasNativePrompt.set(true);
    });

    window.addEventListener('appinstalled', () => {
      this.deferredPrompt = null;
      this.hasNativePrompt.set(false);
      this.isStandalone.set(true);
      this.installGuideOpen.set(false);
    });

    if (typeof window.matchMedia === 'function') {
      const mql = window.matchMedia('(display-mode: standalone)');
      const onChange = (e: MediaQueryListEvent) => {
        if (e.matches) {
          this.isStandalone.set(true);
          this.installGuideOpen.set(false);
        }
      };
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onChange);
      }
    }
  }

  private registerServiceWorker(): void {
    if (typeof window === 'undefined' || !('serviceWorker' in window.navigator)) {
      return;
    }

    const protocol = window.location?.protocol;
    if (protocol !== 'https:' && window.location?.hostname !== 'localhost') {
      return;
    }

    const doRegister = () => {
      window.navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .catch(() => {
          // Ignore registration failures in restricted/private contexts
        });
    };

    if (document.readyState === 'complete') {
      doRegister();
    } else {
      window.addEventListener('load', doRegister, { once: true });
    }
  }

  async promptInstall(): Promise<'accepted' | 'dismissed' | 'guide'> {
    if (this.deferredPrompt) {
      try {
        await this.deferredPrompt.prompt();
        const choice = await this.deferredPrompt.userChoice;
        this.deferredPrompt = null;
        this.hasNativePrompt.set(false);
        if (choice.outcome === 'accepted') {
          this.isStandalone.set(true);
        }
        return choice.outcome;
      } catch {
        this.deferredPrompt = null;
        this.hasNativePrompt.set(false);
      }
    }

    this.installGuideOpen.set(true);
    return 'guide';
  }

  closeInstallGuide(): void {
    this.installGuideOpen.set(false);
  }
}
