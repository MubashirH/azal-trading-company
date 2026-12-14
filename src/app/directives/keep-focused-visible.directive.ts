import { DestroyRef, Directive, ElementRef, HostListener, OnInit, inject } from '@angular/core';

/**
 * Keeps focused form controls visible above the mobile virtual keyboard (especially iOS Safari).
 *
 * Apply to any fixed modal backdrop (`fixed inset-0 ...`):
 * - Tracks `window.visualViewport` height and offsetTop so the modal container shrinks to the
 *   visible area above the virtual keyboard rather than being covered by it.
 * - Ensures the inner modal panel respects `max-h-full` and scrolls the focused input into view
 *   after the keyboard animates open.
 */
@Directive({
  selector: '[appKeepFocusedVisible]',
  standalone: true,
})
export class KeepFocusedVisibleDirective implements OnInit {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);

  private activeFocusTarget: HTMLElement | null = null;
  private scrollTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    if (typeof window === 'undefined') {
      return;
    }

    const vv = window.visualViewport;
    if (!vv) {
      return;
    }

    const syncViewport = () => {
      const container = this.host.nativeElement;
      const top = Math.max(0, vv.offsetTop);
      const height = Math.max(220, vv.height);

      container.style.top = `${top}px`;
      container.style.bottom = 'auto';
      container.style.height = `${height}px`;

      const panel = container.firstElementChild as HTMLElement | null;
      if (panel) {
        panel.style.maxHeight = `${Math.max(200, height - 16)}px`;
        panel.style.overflowY = 'auto';
      }

      if (this.activeFocusTarget) {
        this.scheduleScrollIntoView(this.activeFocusTarget, 60);
      }
    };

    syncViewport();
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);

    this.destroyRef.onDestroy(() => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
      if (this.scrollTimer) {
        clearTimeout(this.scrollTimer);
      }
    });
  }

  @HostListener('focusin', ['$event'])
  onFocusIn(event: FocusEvent): void {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    if (!target.matches('input, select, textarea, [data-focus-target]')) {
      return;
    }

    this.activeFocusTarget = target;
    this.scheduleScrollIntoView(target, 280);
  }

  @HostListener('focusout')
  onFocusOut(): void {
    // Clear only if focus moves outside any input in this host
    setTimeout(() => {
      const active = typeof document !== 'undefined' ? document.activeElement : null;
      if (!active || !this.host.nativeElement.contains(active)) {
        this.activeFocusTarget = null;
      }
    }, 0);
  }

  private scheduleScrollIntoView(target: HTMLElement, delayMs: number): void {
    if (this.scrollTimer) {
      clearTimeout(this.scrollTimer);
    }

    // Immediate adjustment + post-keyboard-animation adjustment for iOS Safari
    if (typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    }

    this.scrollTimer = setTimeout(() => {
      if (typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
      }
    }, delayMs);
  }
}
