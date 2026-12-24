import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProductType } from '../../models/ledger.models';
import { LEDGER_STORAGE_KEY, MockLedgerService } from '../../services/mock-ledger.service';
import { InventoryTabComponent } from './inventory-tab.component';

describe('InventoryTabComponent', () => {
  beforeEach(() => {
    localStorage.removeItem(LEDGER_STORAGE_KEY);
  });

  afterEach(() => {
    localStorage.removeItem(LEDGER_STORAGE_KEY);
  });

  it('displays total remaining stock cost beside Total Stock on Hand and per-product remaining stock cost in KPI cards', async () => {
    await TestBed.configureTestingModule({
      imports: [InventoryTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);

    const fixture = TestBed.createComponent(InventoryTabComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    // Header shows Total Stock on Hand and Remaining Stock Cost together
    const totalCostEl = el.querySelector('[data-total-remaining-stock-cost]');
    expect(totalCostEl).not.toBeNull();
    expect(totalCostEl?.textContent).toContain('Remaining Stock Cost:');
    expect(totalCostEl?.textContent).toContain('₹51,900');

    // Product type cards show each product's remaining stock cost
    const rasiCost = el.querySelector(`[data-inventory-kpi-cost="${ProductType.RASI}"]`);
    const sannaCost = el.querySelector(`[data-inventory-kpi-cost="${ProductType.SANNA_MEDIUM}"]`);
    const mediumCost = el.querySelector(`[data-inventory-kpi-cost="${ProductType.MEDIUM}"]`);
    const bestRasiCost = el.querySelector(`[data-inventory-kpi-cost="${ProductType.BEST_RASI}"]`);
    const goliCost = el.querySelector(`[data-inventory-kpi-cost="${ProductType.GOLI}"]`);

    expect(rasiCost?.textContent).toContain('₹21,250');
    expect(sannaCost?.textContent).toContain('₹20,800');
    expect(mediumCost?.textContent).toContain('₹3,600');
    expect(bestRasiCost?.textContent).toContain('₹6,250');
    expect(goliCost?.textContent).toContain('₹0');

    // Reactively updates when an order is edited (ord-6: 4 -> 1 bag restores 3 bags of Sanna Medium @ ₹52/kg = +₹3,900)
    ledger.editClientOrderBags({ orderId: 'ord-6', newBags: 1 });
    fixture.detectChanges();

    expect(totalCostEl?.textContent).toContain('₹55,800');
    expect(sannaCost?.textContent).toContain('₹24,700');
  });

  it('shows ₹0 for remaining stock costs when inventory is empty', async () => {
    await TestBed.configureTestingModule({
      imports: [InventoryTabComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(InventoryTabComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    const totalCostEl = el.querySelector('[data-total-remaining-stock-cost]');
    expect(totalCostEl?.textContent).toContain('₹0');

    const rasiCost = el.querySelector(`[data-inventory-kpi-cost="${ProductType.RASI}"]`);
    expect(rasiCost?.textContent).toContain('₹0');
  });
});
