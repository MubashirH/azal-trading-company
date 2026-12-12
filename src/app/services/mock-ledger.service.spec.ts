import { beforeEach, describe, expect, it } from 'vitest';
import { PartyType, PaymentMode, WastageStatus } from '../models/ledger.models';
import { MockLedgerService } from './mock-ledger.service';

describe('MockLedgerService', () => {
  let service: MockLedgerService;

  beforeEach(() => {
    service = new MockLedgerService();
  });

  it('seeds 1 source, 4 clients, stock on hand, and multi-month ledger data', () => {
    expect(service.sourceParty()?.type).toBe(PartyType.SOURCE);
    expect(service.clients().length).toBe(4);
    expect(service.totalPurchasedBags()).toBe(120);
    expect(service.totalOrderedBags()).toBe(79);
    expect(service.stockOnHandBags()).toBe(41);
    expect(service.stockOnHandKg()).toBe(1025);
    expect(service.netSourcePayablePaise()).toBe(3518575);
  });

  it('handles 4 -> 1 bag order edit return, restores stock, and flags overpayment credit', () => {
    const targetOrder = service.clientOrders().find((o) => o.id === 'ord-6');
    expect(targetOrder?.bags).toBe(4);
    expect(targetOrder?.paidAmountPaise).toBe(600000);

    const res = service.editClientOrderBags({ orderId: 'ord-6', newBags: 1 });
    expect(res.ok).toBe(true);
    expect(res.data?.bagsDelta).toBe(3);

    // Stock increases from 41 -> 44 bags
    expect(service.stockOnHandBags()).toBe(44);

    // Order total drops to 1 * 25 * 6000 = 150000, paid = 600000 -> overpayment = 450000
    const updated = service.clientOrders().find((o) => o.id === 'ord-6');
    expect(updated?.bags).toBe(1);
    expect(updated?.totalAmountPaise).toBe(150000);
    expect(updated?.balanceDuePaise).toBe(0);
    expect(updated?.overpaymentPaise).toBe(450000);
  });

  it('applies source wastage rate and deducts from net source payable', () => {
    const initialPayable = service.netSourcePayablePaise();
    // wst-4 is 15.5 kg (15500 g), pending source rate
    const res = service.applySourceWastageRate({
      wastageId: 'wst-4',
      sourceSaleRatePerKgPaise: 2000, // ₹20.00/kg
      settledDate: '2026-12-12',
    });

    expect(res.ok).toBe(true);
    expect(res.data?.status).toBe(WastageStatus.DEDUCTED);
    // 15500 * 2000 / 1000 = 31000 paise (₹310.00)
    expect(res.data?.deductionAmountPaise).toBe(31000);
    expect(service.netSourcePayablePaise()).toBe(initialPayable - 31000);
  });

  it('records follow-up partial payments and resets cleanly', () => {
    const invRes = service.recordInventoryPayment({
      inventoryId: 'inv-3',
      date: '2026-12-12',
      amountPaise: 500000,
    });
    expect(invRes.ok).toBe(true);
    expect(service.inventoryEntries().find((e) => e.id === 'inv-3')?.balanceDuePaise).toBe(
      1400000,
    );

    const ordRes = service.addClientOrder({
      date: '2026-12-12',
      clientId: 'cli-1',
      bags: 2,
      ratePerKgPaise: 6000,
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountPaise: 100000,
    });
    expect(ordRes.ok).toBe(true);
    expect(service.stockOnHandBags()).toBe(39);

    service.resetMockData(false);
    expect(service.stockOnHandBags()).toBe(41);
    expect(service.inventoryEntries().find((e) => e.id === 'inv-3')?.balanceDuePaise).toBe(
      1900000,
    );
  });
});
