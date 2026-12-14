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

  it('plots Sales vs Product Types, Monthly Trend, Stock Sell-Through, Expenses, Clients & Wastage', async () => {
    await TestBed.configureTestingModule({
      imports: [AnalyticsTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    const fixture = TestBed.createComponent(AnalyticsTabComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const comp = fixture.componentInstance;

    // All 4 product types plotted with donut + bar chart
    for (const pt of PRODUCT_TYPES) {
      expect(el.textContent).toContain(pt);
    }
    expect(comp.productDonutSegments().length).toBe(4);
    expect(el.querySelector('svg[aria-label="Sales share by product type"]')).toBeTruthy();
    expect(el.querySelector('svg[aria-label="Monthly financial comparison bar chart"]')).toBeTruthy();

    // All key analytics sections rendered
    expect(el.textContent).toContain('Sales vs Product Types');
    expect(el.textContent).toContain('Monthly Financial Trend');
    expect(el.textContent).toContain('Stock Sell-Through by Product');
    expect(el.textContent).toContain('Operating Expenses Mix');
    expect(el.textContent).toContain('Client Sales & Collections');
    expect(el.textContent).toContain('Wastage & Source Settlement');

    // Metric switcher toggles cleanly between REVENUE, BAGS, and MARGIN
    comp.productMetric.set('BAGS');
    fixture.detectChanges();
    expect(comp.productDonutSegments().reduce((s, d) => s + d.value, 0)).toBe(79);

    comp.productMetric.set('MARGIN');
    fixture.detectChanges();
    expect(comp.totalEstimatedMarginPaise()).toBeGreaterThan(0);

    // Clicking a product drills into Orders filtered by that product type
    comp.openProductOrders(ProductType.PREMIUM);
    expect(ledger.activeTab()).toBe('orders');
    expect(ledger.orderProductFilter()).toBe(ProductType.PREMIUM);
  });
});
