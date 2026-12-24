import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ExpenseCategory, PRODUCT_TYPES, PartyType, ProductType } from '../../models/ledger.models';
import { LEDGER_STORAGE_KEY, MockLedgerService } from '../../services/mock-ledger.service';
import { AppShellComponent } from '../shell/app-shell.component';
import { AnalyticsTabComponent } from './analytics-tab.component';

describe('AnalyticsTabComponent & Shell navigation replacement', () => {
  beforeEach(() => {
    localStorage.removeItem(LEDGER_STORAGE_KEY);
  });

  afterEach(() => {
    localStorage.removeItem(LEDGER_STORAGE_KEY);
  });
  it('places Collection in primary nav and Analytics + Wastage under More Options in AppShellComponent', async () => {
    await TestBed.configureTestingModule({
      imports: [AppShellComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();

    const primaryLabels = fixture.componentInstance.navItems.map((i) => i.label);
    const moreLabels = fixture.componentInstance.moreNavItems.map((i) => i.label);

    expect(primaryLabels).toEqual(['Dashboard', 'Inventory', 'Client Orders', 'Collection']);
    expect(moreLabels).toEqual(['Analytics', 'Wastage']);
    expect(primaryLabels).not.toContain('Parties');
    expect(primaryLabels).not.toContain('Wastage');

    // Open More Options and navigate to Analytics
    fixture.componentInstance.toggleMoreMenu();
    fixture.detectChanges();
    expect(fixture.componentInstance.moreMenuOpen()).toBe(true);

    fixture.componentInstance.selectTab('analytics');
    fixture.detectChanges();
    expect(fixture.componentInstance.moreMenuOpen()).toBe(false);
    expect(ledger.activeTab()).toBe('analytics');
    expect(fixture.nativeElement.textContent).toContain('Business Analytics');
    expect(fixture.nativeElement.textContent).toContain('Sales vs Product Types');
  });

  it('plots renamed products, product profit (excl. expenses), total profit (incl. expenses), and Expenses-only KPI', async () => {
    await TestBed.configureTestingModule({
      imports: [AnalyticsTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);
    const fixture = TestBed.createComponent(AnalyticsTabComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const comp = fixture.componentInstance;

    // Product types including Goli
    expect(PRODUCT_TYPES).toEqual(['Rasi', 'Sanna Medium', 'Medium', 'Best Rasi', 'Goli']);
    for (const pt of PRODUCT_TYPES) {
      expect(el.textContent).toContain(pt);
    }
    expect(el.textContent).not.toContain('Ulta Sanna');
    expect(el.textContent).not.toContain('Premium');

    // Profit label & Expenses-only KPI (no wastage credit in KPI)
    expect(el.textContent).not.toContain('Est. Gross Margin');
    expect(el.textContent).not.toContain('Expenses / Recovery');
    expect(el.textContent).not.toContain('Wastage credit:');

    // Product profit excludes expenses; total profit deducts period expenses
    const sumProductProfit = ledger
      .productSalesAnalytics()
      .reduce((s, r) => s + r.profitPaise, 0);
    expect(comp.productProfitTotalPaise()).toBe(sumProductProfit);
    expect(comp.totalProfitPaise()).toBe(sumProductProfit - ledger.periodExpensesPaise());
    expect(ledger.periodExpensesPaise()).toBeGreaterThan(0);

    // SVG plots & metric toggle
    expect(comp.productDonutSegments().length).toBe(PRODUCT_TYPES.length);
    expect(el.querySelector('svg[aria-label="Sales share by product type"]')).toBeTruthy();
    expect(el.querySelector('svg[aria-label="Monthly financial comparison bar chart"]')).toBeTruthy();

    comp.productMetric.set('BAGS');
    fixture.detectChanges();
    expect(comp.productDonutSegments().reduce((s, d) => s + d.value, 0)).toBe(79);

    comp.productMetric.set('PROFIT');
    fixture.detectChanges();
    expect(comp.productDonutSegments().reduce((s, d) => s + d.value, 0)).toBe(sumProductProfit);

    // Clicking a product drills into Orders filtered by Best Rasi
    comp.openProductOrders(ProductType.BEST_RASI);
    expect(ledger.activeTab()).toBe('orders');
    expect(ledger.orderProductFilter()).toBe(ProductType.BEST_RASI);

    // Wastage & Source Settlement renders by client rather than product type
    const wastageByClientEl = el.querySelector('[data-analytics-wastage-by-client]') as HTMLElement;
    expect(wastageByClientEl).not.toBeNull();
    expect(wastageByClientEl.textContent).toContain('Annapurna Traders');
    expect(wastageByClientEl.textContent).not.toContain('Rasi');
    expect(wastageByClientEl.textContent).not.toContain('Best Rasi');
  });

  it('updates Stock Sell-Through by Product when global Month Filter changes', async () => {
    await TestBed.configureTestingModule({
      imports: [AnalyticsTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);
    const fixture = TestBed.createComponent(AnalyticsTabComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;

    // All Months: 120 purchased, 79 sold, 41 left
    expect(comp.sellThroughTotals()).toEqual({
      availableBags: 120,
      soldBags: 79,
      remainingBags: 41,
    });

    // Oct 2026: 40 bought (25 Rasi + 15 Medium), 30 sold (18 Rasi + 12 Medium), 10 closing
    ledger.setMonthFilter('2026-10');
    fixture.detectChanges();
    expect(comp.sellThroughTotals()).toEqual({
      availableBags: 40,
      soldBags: 30,
      remainingBags: 10,
    });
    const octRasi = ledger.productSalesAnalytics().find((r) => r.productType === ProductType.RASI)!;
    expect(octRasi.sellThroughPct).toBe(72);
    expect(octRasi.stockOnHandBags).toBe(7);

    // Dec 2026: carryover (25) + 30 bought = 55 available, 14 Sanna Medium sold, 41 closing
    ledger.setMonthFilter('2026-12');
    fixture.detectChanges();
    expect(comp.sellThroughTotals()).toEqual({
      availableBags: 55,
      soldBags: 14,
      remainingBags: 41,
    });
    const decSanna = ledger
      .productSalesAnalytics()
      .find((r) => r.productType === ProductType.SANNA_MEDIUM)!;
    expect(decSanna.sellThroughPct).toBe(47);
    expect(decSanna.stockOnHandBags).toBe(16);
  });

  it('computes and displays Expenses Analytics across All, By Month, and By Client (including No Client)', async () => {
    await TestBed.configureTestingModule({
      imports: [AnalyticsTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    const cliA = ledger.saveParty({ name: 'Alpha Stores', type: PartyType.CLIENT }).data!;
    const cliB = ledger.saveParty({ name: 'Beta Mart', type: PartyType.CLIENT }).data!;

    // Oct: Alpha ₹500 Petrol; Nov: Alpha ₹300 Labour + General ₹200 Misc; Dec: Beta ₹1,000 Petrol
    ledger.addExpenseEntry({
      date: '2026-10-15',
      category: ExpenseCategory.PETROL,
      amountPaise: 50_000,
      clientId: cliA.id,
    });
    ledger.addExpenseEntry({
      date: '2026-11-10',
      category: ExpenseCategory.LABOUR,
      amountPaise: 30_000,
      clientId: cliA.id,
    });
    ledger.addExpenseEntry({
      date: '2026-11-18',
      category: ExpenseCategory.MISCELLANEOUS,
      amountPaise: 20_000,
    });
    ledger.addExpenseEntry({
      date: '2026-12-05',
      category: ExpenseCategory.PETROL,
      amountPaise: 100_000,
      clientId: cliB.id,
    });

    const fixture = TestBed.createComponent(AnalyticsTabComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    // ALL scope: ₹2,000 total (Clients ₹1,800 = 90%, General ₹200 = 10%)
    expect(comp.expenseAnalyticsTotalPaise()).toBe(200_000);
    expect(comp.expenseAttributionSplit()).toEqual({
      clientPaise: 180_000,
      generalPaise: 20_000,
      clientPct: 90,
      generalPct: 10,
    });

    // Switch to By Month view -> shows 3 months (Dec, Nov, Oct)
    const byMonthBtn = el.querySelector('button[data-expense-view="MONTH"]') as HTMLButtonElement;
    byMonthBtn.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-expense-monthly-table]')).not.toBeNull();
    expect(comp.monthlyExpenseBreakdown().map((m) => [m.monthKey, m.totalPaise])).toEqual([
      ['2026-12', 100_000],
      ['2026-11', 50_000],
      ['2026-10', 50_000],
    ]);

    // Switch to By Client view -> Beta ₹1,000, Alpha ₹800, No Client (General) ₹200
    const byClientBtn = el.querySelector('button[data-expense-view="CLIENT"]') as HTMLButtonElement;
    byClientBtn.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-expense-client-table]')).not.toBeNull();
    expect(comp.clientExpenseBreakdown().map((c) => [c.clientName, c.totalPaise])).toEqual([
      ['Beta Mart', 100_000],
      ['Alpha Stores', 80_000],
      ['No Client (General)', 20_000],
    ]);

    // Filter by specific Month (2026-11) -> ₹500 total (Alpha ₹300, General ₹200)
    comp.expenseMonthFilter.set('2026-11');
    fixture.detectChanges();
    expect(comp.expenseAnalyticsTotalPaise()).toBe(50_000);
    expect(comp.clientExpenseBreakdown().map((c) => [c.clientName, c.totalPaise])).toEqual([
      ['Alpha Stores', 30_000],
      ['No Client (General)', 20_000],
    ]);

    // Filter by specific Client (Alpha Stores) across All Months -> ₹800 total (Oct ₹500 + Nov ₹300)
    comp.expenseMonthFilter.set('ALL');
    comp.expenseClientFilter.set(cliA.id);
    fixture.detectChanges();
    expect(comp.expenseAnalyticsTotalPaise()).toBe(80_000);
    expect(comp.monthlyExpenseBreakdown().map((m) => [m.monthKey, m.totalPaise])).toEqual([
      ['2026-11', 30_000],
      ['2026-10', 50_000],
    ]);

    // Filter by No Client (General) -> ₹200 total
    comp.expenseClientFilter.set(comp.GENERAL_EXPENSE_CLIENT_KEY);
    fixture.detectChanges();
    expect(comp.expenseAnalyticsTotalPaise()).toBe(20_000);
  });
});
