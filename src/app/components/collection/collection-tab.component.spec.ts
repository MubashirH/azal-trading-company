import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LEDGER_STORAGE_KEY, MockLedgerService } from '../../services/mock-ledger.service';
import { OrdersTabComponent } from '../orders/orders-tab.component';
import { AppShellComponent } from '../shell/app-shell.component';
import { CollectionTabComponent } from './collection-tab.component';

describe('CollectionTabComponent & moved collection workflow', () => {
  beforeEach(() => {
    localStorage.removeItem(LEDGER_STORAGE_KEY);
  });

  afterEach(() => {
    localStorage.removeItem(LEDGER_STORAGE_KEY);
  });
  it('shows completed collections & remaining balances by client and records client collection updates', async () => {
    await TestBed.configureTestingModule({
      imports: [CollectionTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);
    const fixture = TestBed.createComponent(CollectionTabComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    // Initial state: cli-1 (Annapurna Traders) has ₹7,000.00 due (ord-5)
    expect(el.textContent).toContain('Annapurna Traders');
    expect(comp.getClientAllTimeDuePaise('cli-1')).toBe(700_000);

    // Open Update Collection modal for cli-1 and record ₹2,500.00 partial collection
    comp.openClientCollectionModal('cli-1');
    fixture.detectChanges();
    expect(el.querySelector('form')).not.toBeNull();

    comp.collectionForm.patchValue({
      amountRupees: 2500,
      notes: 'UPI part settlement',
    });
    comp.submitCollection();
    fixture.detectChanges();

    expect(comp.activeClientId()).toBeNull();
    expect(comp.getClientAllTimeDuePaise('cli-1')).toBe(450_000);

    // Switch to Completed Collections tab and confirm new payment is listed
    comp.activeSubTab.set('payments');
    fixture.detectChanges();
    expect(el.textContent).toContain('UPI part settlement');
    expect(el.textContent).toContain('₹2,500.00');
  });

  it('removes follow-up Pay button from OrdersTabComponent rows', async () => {
    await TestBed.configureTestingModule({
      imports: [OrdersTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);
    const fixture = TestBed.createComponent(OrdersTabComponent);
    fixture.detectChanges();

    const rowButtons = Array.from(
      fixture.nativeElement.querySelectorAll('tbody button') as NodeListOf<HTMLButtonElement>,
    ).map((b) => b.textContent?.trim());
    expect(rowButtons).not.toContain('Pay');
  });

  it('navigates directly to Collection and opens the client collection modal when clicking a Status badge in Orders', async () => {
    await TestBed.configureTestingModule({
      imports: [AppShellComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);
    ledger.setTab('orders');

    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    const statusBtn = el.querySelector(
      'button[aria-label="Open collection for Annapurna Traders"]',
    ) as HTMLButtonElement;
    expect(statusBtn).not.toBeNull();

    statusBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(ledger.activeTab()).toBe('collection');
    expect(ledger.pendingCollectionClientId()).toBeNull();
    expect(el.textContent).toContain('Update Collection — Annapurna Traders');
    expect(el.textContent).toContain('₹7,000.00');
  });
});
