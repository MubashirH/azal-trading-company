import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PRODUCT_TYPES, ProductType } from '../../models/ledger.models';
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

    // Renamed product types
    expect(PRODUCT_TYPES).toEqual(['Rasi', 'Sanna Medium', 'Medium', 'Best Rasi']);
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
    expect(comp.productDonutSegments().length).toBe(4);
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
});
