import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PartyType, PaymentMode, ProductType } from '../../models/ledger.models';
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

  it('only shows collections for clients that actually have orders', async () => {
    await TestBed.configureTestingModule({
      imports: [CollectionTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    const fixture = TestBed.createComponent(CollectionTabComponent);

    // Add a client with NO orders
    const noOrderClient = ledger.saveParty({
      name: 'No Order Traders',
      type: PartyType.CLIENT,
      location: 'Yeshwantpura',
    }).data!;
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    expect(comp.filteredClientRows().length).toBe(0);
    expect(comp.clientsWithOrders().length).toBe(0);
    expect(comp.collectionRatePct()).toBe(0);
    expect(el.textContent).not.toContain('No Order Traders');

    // Clicking quick Update Collection when no client has orders must not open modal
    comp.openQuickCollectionModal();
    fixture.detectChanges();
    expect(comp.activeClientId()).toBeNull();

    // Add stock + a second client WITH an order
    ledger.addInventoryEntry({
      date: '2026-12-10',
      sourceId: 'src-1',
      productType: ProductType.RASI,
      bags: 10,
      ratePerKgPaise: 5000,
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountPaise: 0,
    });
    const orderedClient = ledger.saveParty({
      name: 'Active Buyer Mart',
      type: PartyType.CLIENT,
      location: 'Nelamangala',
    }).data!;
    const order = ledger.addClientOrder({
      date: '2026-12-12',
      clientId: orderedClient.id,
      productType: ProductType.RASI,
      bags: 2,
      ratePerKgPaise: 6000,
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountPaise: 100_000,
    }).data!;
    fixture.detectChanges();

    // Only Active Buyer Mart appears; No Order Traders stays hidden everywhere
    expect(comp.filteredClientRows().map((r) => r.clientName)).toEqual(['Active Buyer Mart']);
    expect(comp.clientsWithOrders().map((c) => c.name)).toEqual(['Active Buyer Mart']);
    expect(el.textContent).toContain('Active Buyer Mart');
    expect(el.textContent).not.toContain('No Order Traders');

    // Update Collection modal selector only includes clients with orders
    comp.openQuickCollectionModal();
    fixture.detectChanges();
    expect(comp.activeClientId()).toBe(orderedClient.id);
    const modalOptions = Array.from(
      el.querySelectorAll('select[aria-label="Select client for collection"] option'),
    ).map((o) => o.textContent?.trim());
    expect(modalOptions.length).toBe(1);
    expect(modalOptions[0]).toContain('Active Buyer Mart');
    expect(modalOptions[0]).not.toContain('No Order Traders');
    comp.closeCollectionModal();
    fixture.detectChanges();

    // Selecting a month with no orders hides Active Buyer Mart for that month
    ledger.setMonthFilter('2026-11');
    fixture.detectChanges();
    expect(comp.filteredClientRows().length).toBe(0);
    ledger.setMonthFilter('ALL');
    fixture.detectChanges();
    expect(comp.filteredClientRows().length).toBe(1);

    // Deleting the client's only order removes them from collections too
    ledger.deleteClientOrder(order.id);
    fixture.detectChanges();
    expect(comp.filteredClientRows().length).toBe(0);
    expect(comp.clientsWithOrders().length).toBe(0);
    expect(comp.filteredPaymentRows().length).toBe(0);

    // Direct call for orderless client does not open modal
    comp.openClientCollectionModal(noOrderClient.id);
    expect(comp.activeClientId()).toBeNull();
  });
});
