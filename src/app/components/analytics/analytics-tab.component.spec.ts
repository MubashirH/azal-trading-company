import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { PRODUCT_TYPES, ProductType } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import { AppShellComponent } from '../shell/app-shell.component';
import { AnalyticsTabComponent } from './analytics-tab.component';

describe('AnalyticsTabComponent & Shell navigation replacement', () => {
  it('replaces Parties with Analytics in AppShellComponent navigation', async () => {
    await TestBed.configureTestingModule({
      imports: [AppShellComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();

    const navLabels = fixture.componentInstance.navItems.map((i) => i.label);
    expect(navLabels).toContain('Analytics');
    expect(navLabels).not.toContain('Parties');

    ledger.setTab('analytics');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Business Analytics');
    expect(fixture.nativeElement.textContent).toContain('Sales vs Product Types');
  });

  it('plots renamed products, product profit (excl. expenses), total profit (incl. expenses), and Expenses-only KPI', async () => {
    await TestBed.configureTestingModule({
      imports: [AnalyticsTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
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
});
