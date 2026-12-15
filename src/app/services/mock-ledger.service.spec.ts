import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LEDGER_SEED_SNAPSHOT } from '../data/ledger-seed.data';
import { ExpenseCategory, PartyType, PaymentMode, ProductType, WastageStatus } from '../models/ledger.models';
import { LEDGER_STORAGE_KEY, MockLedgerService } from './mock-ledger.service';

describe('MockLedgerService', () => {
  let service: MockLedgerService;

  beforeEach(() => {
    localStorage.removeItem(LEDGER_STORAGE_KEY);
    service = new MockLedgerService();
  });

  afterEach(() => {
    localStorage.removeItem(LEDGER_STORAGE_KEY);
  });

  it('starts completely empty by default, persists entered real data across reloads, and clears only on clearAllData', () => {
    expect(service.parties().length).toBe(0);
    expect(service.inventoryEntries().length).toBe(0);
    expect(service.clientOrders().length).toBe(0);
    expect(service.paymentRecords().length).toBe(0);
    expect(service.wastageEntries().length).toBe(0);
    expect(service.expenseEntries().length).toBe(0);
    expect(service.stockOnHandBags()).toBe(0);
    expect(service.netSourcePayablePaise()).toBe(0);

    // Add real inventory without pre-seeded source party
    const inv = service.addInventoryEntry({
      date: '2026-12-14',
      sourceId: 'src-1',
      productType: ProductType.RASI,
      bags: 10,
      ratePerKgPaise: 5000,
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountPaise: 500_000,
    });
    expect(inv.ok).toBe(true);
    expect(service.getPartyName('src-1')).toBe('Single Source');
    expect(service.stockOnHandBags()).toBe(10);

    // Add real client & multi-product order
    const clientRes = service.saveParty({ name: 'Real Buyer Co', type: PartyType.CLIENT });
    expect(clientRes.ok).toBe(true);
    const ord = service.addClientOrdersBatch({
      date: '2026-12-14',
      clientId: clientRes.data!.id,
      items: [{ productType: ProductType.RASI, bags: 4, ratePerKgPaise: 6000 }],
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountPaise: 200_000,
    });
    expect(ord.ok).toBe(true);
    expect(service.stockOnHandBags()).toBe(6);

    // Add expense
    expect(
      service.addExpenseEntry({
        date: '2026-12-14',
        category: ExpenseCategory.PETROL,
        amountPaise: 50_000,
      }).ok,
    ).toBe(true);

    // Simulate full browser page refresh by constructing a fresh MockLedgerService instance
    const reloaded = new MockLedgerService();
    expect(reloaded.parties().length).toBe(1);
    expect(reloaded.parties()[0].name).toBe('Real Buyer Co');
    expect(reloaded.inventoryEntries().length).toBe(1);
    expect(reloaded.clientOrders().length).toBe(1);
    expect(reloaded.paymentRecords().length).toBe(2);
    expect(reloaded.expenseEntries().length).toBe(1);
    expect(reloaded.stockOnHandBags()).toBe(6);
    expect(reloaded.totalExpensesPaise()).toBe(50_000);

    // Creating another entry after refresh generates a unique non-colliding ID
    const secondClient = reloaded.saveParty({ name: 'Second Buyer', type: PartyType.CLIENT });
    expect(secondClient.ok).toBe(true);
    expect(secondClient.data!.id).not.toBe(clientRes.data!.id);

    // Explicitly clearing removes all saved data from storage as well
    reloaded.clearAllData(false);
    expect(localStorage.getItem(LEDGER_STORAGE_KEY)).toBeNull();
    const afterClear = new MockLedgerService();
    expect(afterClear.parties().length).toBe(0);
    expect(afterClear.inventoryEntries().length).toBe(0);
    expect(afterClear.clientOrders().length).toBe(0);
    expect(afterClear.expenseEntries().length).toBe(0);
    expect(afterClear.stockOnHandBags()).toBe(0);
  });

  it('preserves full 3-month seed snapshot in ledger-seed.data.ts and loads it via resetMockData', () => {
    expect(LEDGER_SEED_SNAPSHOT.parties.length).toBe(5);
    expect(LEDGER_SEED_SNAPSHOT.inventoryEntries.length).toBe(5);
    expect(LEDGER_SEED_SNAPSHOT.clientOrders.length).toBe(6);
    expect(LEDGER_SEED_SNAPSHOT.paymentRecords.length).toBe(12);
    expect(LEDGER_SEED_SNAPSHOT.wastageEntries.length).toBe(6);
    expect(LEDGER_SEED_SNAPSHOT.expenseEntries.length).toBe(3);

    service.resetMockData(false);
    expect(service.sourceParty()?.type).toBe(PartyType.SOURCE);
    expect(service.clients().length).toBe(4);
    expect(service.totalPurchasedBags()).toBe(120);
    expect(service.totalOrderedBags()).toBe(79);
    expect(service.stockOnHandBags()).toBe(41);
    expect(service.stockOnHandKg()).toBe(1025);
    expect(service.netSourcePayablePaise()).toBe(3518575);
  });

  it('handles 4 -> 1 bag order edit return, restores stock, and flags overpayment credit', () => {
    service.resetMockData(false);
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
    service.resetMockData(false);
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
    service.resetMockData(false);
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
