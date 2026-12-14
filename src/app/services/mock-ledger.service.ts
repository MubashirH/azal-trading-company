import { Injectable, computed, signal } from '@angular/core';
import {
  BagEditPreview,
  ClientOrder,
  ClientSalesAnalytics,
  ClientWastageSummary,
  ExpenseCategory,
  ExpenseCategoryAnalytics,
  ExpenseEntry,
  GroupBagEditLinePreview,
  GroupBagEditPreview,
  InventoryEntry,
  LedgerTab,
  MonthlyFinancialTrend,
  MonthlyWastageSummary,
  PRODUCT_TYPES,
  Party,
  PartyLedgerSummary,
  PartyType,
  PaymentMode,
  PaymentRecord,
  ProductSalesAnalytics,
  ProductType,
  WastageEntry,
  WastageStatus,
} from '../models/ledger.models';
import {
  bagsToKg,
  calculateBagTotalPaise,
  calculateNetSourcePayablePaise,
  calculateSettlementAmounts,
  calculateWastageDeductionPaise,
  dateToMonthKey,
  formatDateShort,
  getTodayIsoDate,
} from '../utils/ledger-math.util';

interface LedgerSeedData {
  parties: Party[];
  inventoryEntries: InventoryEntry[];
  clientOrders: ClientOrder[];
  paymentRecords: PaymentRecord[];
  wastageEntries: WastageEntry[];
  expenseEntries: ExpenseEntry[];
}

export interface ActionResult<T = void> {
  ok: boolean;
  error?: string;
  data?: T;
}

@Injectable({
  providedIn: 'root',
})
export class MockLedgerService {
  private idCounter = 100;

  readonly activeTab = signal<LedgerTab>('dashboard');
  readonly selectedMonth = signal<string>('ALL');
  readonly orderDateFilter = signal<string>('');
  readonly orderProductFilter = signal<string>('ALL');
  readonly createOrderModalOpen = signal<boolean>(false);
  readonly addInventoryModalOpen = signal<boolean>(false);
  readonly toast = signal<{ text: string; type: 'success' | 'warning' | 'info' } | null>(null);

  readonly parties = signal<Party[]>([]);
  readonly inventoryEntries = signal<InventoryEntry[]>([]);
  readonly clientOrders = signal<ClientOrder[]>([]);
  readonly paymentRecords = signal<PaymentRecord[]>([]);
  readonly wastageEntries = signal<WastageEntry[]>([]);
  readonly expenseEntries = signal<ExpenseEntry[]>([]);

  readonly totalExpensesPaise = computed<number>(() =>
    this.expenseEntries().reduce((sum, e) => sum + e.amountPaise, 0),
  );

  readonly todayExpensesPaise = computed<number>(() => {
    const today = getTodayIsoDate();
    return this.expenseEntries()
      .filter((e) => e.date === today)
      .reduce((sum, e) => sum + e.amountPaise, 0);
  });

  constructor() {
    this.resetMockData(false);
  }

  // ---------- Party & Month Selectors ----------

  readonly sourceParty = computed<Party | null>(
    () => this.parties().find((p) => p.type === PartyType.SOURCE) ?? null,
  );

  readonly clients = computed<Party[]>(() =>
    this.parties().filter((p) => p.type === PartyType.CLIENT),
  );

  readonly partyMap = computed<Map<string, Party>>(() => {
    const map = new Map<string, Party>();
    for (const party of this.parties()) {
      map.set(party.id, party);
    }
    return map;
  });

  readonly availableMonths = computed<string[]>(() => {
    const months = new Set<string>();
    for (const entry of this.inventoryEntries()) months.add(entry.monthKey);
    for (const order of this.clientOrders()) months.add(order.monthKey);
    for (const wastage of this.wastageEntries()) months.add(wastage.monthKey);
    for (const exp of this.expenseEntries()) months.add(exp.monthKey);
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  });

  // ---------- Filtered Lists (by Global Month Filter) ----------

  readonly filteredInventoryEntries = computed<InventoryEntry[]>(() => {
    const month = this.selectedMonth();
    const list =
      month === 'ALL'
        ? this.inventoryEntries()
        : this.inventoryEntries().filter((e) => e.monthKey === month);
    return [...list].sort((a, b) => b.date.localeCompare(a.date));
  });

  readonly filteredClientOrders = computed<ClientOrder[]>(() => {
    const month = this.selectedMonth();
    const list =
      month === 'ALL'
        ? this.clientOrders()
        : this.clientOrders().filter((o) => o.monthKey === month);
    return [...list].sort((a, b) => b.date.localeCompare(a.date));
  });

  readonly filteredWastageEntries = computed<WastageEntry[]>(() => {
    const month = this.selectedMonth();
    const list =
      month === 'ALL'
        ? this.wastageEntries()
        : this.wastageEntries().filter((w) => w.monthKey === month);
    return [...list].sort((a, b) => b.date.localeCompare(a.date));
  });

  readonly filteredExpenseEntries = computed<ExpenseEntry[]>(() => {
    const month = this.selectedMonth();
    const list =
      month === 'ALL'
        ? this.expenseEntries()
        : this.expenseEntries().filter((e) => e.monthKey === month);
    return [...list].sort((a, b) => b.date.localeCompare(a.date));
  });

  readonly filteredOrderPayments = computed<PaymentRecord[]>(() => {
    const month = this.selectedMonth();
    const list = this.paymentRecords().filter(
      (p) => p.targetType === 'ORDER' && (month === 'ALL' || p.monthKey === month),
    );
    return [...list].sort((a, b) => b.date.localeCompare(a.date));
  });

  // ---------- Global Physical Stock (25 kg Bags) ----------

  readonly totalPurchasedBags = computed<number>(() =>
    this.inventoryEntries().reduce((sum, entry) => sum + entry.bags, 0),
  );

  readonly totalOrderedBags = computed<number>(() =>
    this.clientOrders().reduce((sum, order) => sum + order.bags, 0),
  );

  readonly stockOnHandBags = computed<number>(
    () => this.totalPurchasedBags() - this.totalOrderedBags(),
  );

  readonly stockOnHandKg = computed<number>(() => bagsToKg(this.stockOnHandBags()));

  readonly orderedBagsByProduct = computed<Record<ProductType, number>>(() => {
    const counts: Record<ProductType, number> = {
      [ProductType.RASI]: 0,
      [ProductType.SANNA_MEDIUM]: 0,
      [ProductType.MEDIUM]: 0,
      [ProductType.BEST_RASI]: 0,
    };
    for (const order of this.clientOrders()) {
      counts[order.productType] = (counts[order.productType] ?? 0) + order.bags;
    }
    return counts;
  });

  readonly stockBagsByProduct = computed<Record<ProductType, number>>(() => {
    const counts: Record<ProductType, number> = {
      [ProductType.RASI]: 0,
      [ProductType.SANNA_MEDIUM]: 0,
      [ProductType.MEDIUM]: 0,
      [ProductType.BEST_RASI]: 0,
    };
    for (const entry of this.inventoryEntries()) {
      counts[entry.productType] = (counts[entry.productType] ?? 0) + entry.bags;
    }
    for (const order of this.clientOrders()) {
      counts[order.productType] = (counts[order.productType] ?? 0) - order.bags;
    }
    return counts;
  });

  readonly productOrderSummaries = computed(() =>
    PRODUCT_TYPES.map((productType) => ({
      productType,
      orderedBags: this.orderedBagsByProduct()[productType],
      stockBags: this.stockBagsByProduct()[productType],
    })),
  );

  // ---------- Cumulative Source Payable & Deductions ----------

  readonly totalInventoryCostPaise = computed<number>(() =>
    this.inventoryEntries().reduce((sum, e) => sum + e.totalAmountPaise, 0),
  );

  readonly directSourcePaymentsPaise = computed<number>(() =>
    this.inventoryEntries().reduce((sum, e) => sum + e.paidAmountPaise, 0),
  );

  readonly totalWastageDeductionsPaise = computed<number>(() =>
    this.wastageEntries()
      .filter((w) => w.status === WastageStatus.DEDUCTED)
      .reduce((sum, w) => sum + w.deductionAmountPaise, 0),
  );

  readonly netSourcePayablePaise = computed<number>(() =>
    calculateNetSourcePayablePaise(
      this.totalInventoryCostPaise(),
      this.directSourcePaymentsPaise(),
      this.totalWastageDeductionsPaise(),
    ),
  );

  // ---------- Period-Scoped KPIs (Reflects Selected Month or ALL) ----------

  readonly periodInventoryCostPaise = computed<number>(() =>
    this.filteredInventoryEntries().reduce((sum, e) => sum + e.totalAmountPaise, 0),
  );

  readonly periodInventoryPaidPaise = computed<number>(() =>
    this.filteredInventoryEntries().reduce((sum, e) => sum + e.paidAmountPaise, 0),
  );

  readonly periodInventoryBags = computed<number>(() =>
    this.filteredInventoryEntries().reduce((sum, e) => sum + e.bags, 0),
  );

  readonly periodOrderRevenuePaise = computed<number>(() =>
    this.filteredClientOrders().reduce((sum, o) => sum + o.totalAmountPaise, 0),
  );

  readonly periodOrderPaidPaise = computed<number>(() =>
    this.filteredClientOrders().reduce((sum, o) => sum + o.paidAmountPaise, 0),
  );

  readonly periodOrderBalanceDuePaise = computed<number>(() =>
    this.filteredClientOrders().reduce((sum, o) => sum + o.balanceDuePaise, 0),
  );

  readonly periodOrderOverpaymentPaise = computed<number>(() =>
    this.filteredClientOrders().reduce((sum, o) => sum + o.overpaymentPaise, 0),
  );

  readonly periodOrderBags = computed<number>(() =>
    this.filteredClientOrders().reduce((sum, o) => sum + o.bags, 0),
  );

  readonly periodWastageGrams = computed<number>(() =>
    this.filteredWastageEntries().reduce((sum, w) => sum + w.wastageGrams, 0),
  );

  readonly periodPendingWastageGrams = computed<number>(() =>
    this.filteredWastageEntries()
      .filter((w) => w.status === WastageStatus.PENDING_SOURCE_RATE)
      .reduce((sum, w) => sum + w.wastageGrams, 0),
  );

  readonly periodWastageDeductionPaise = computed<number>(() =>
    this.filteredWastageEntries()
      .filter((w) => w.status === WastageStatus.DEDUCTED)
      .reduce((sum, w) => sum + w.deductionAmountPaise, 0),
  );

  // ---------- Aggregated Wastage Tables ----------

  readonly monthlyWastageSummaries = computed<MonthlyWastageSummary[]>(() => {
    const grouped = new Map<string, MonthlyWastageSummary>();
    for (const entry of this.wastageEntries()) {
      const existing = grouped.get(entry.monthKey) ?? {
        monthKey: entry.monthKey,
        entryCount: 0,
        totalGrams: 0,
        pendingGrams: 0,
        deductedGrams: 0,
        totalDeductionPaise: 0,
      };
      existing.entryCount += 1;
      existing.totalGrams += entry.wastageGrams;
      if (entry.status === WastageStatus.DEDUCTED) {
        existing.deductedGrams += entry.wastageGrams;
        existing.totalDeductionPaise += entry.deductionAmountPaise;
      } else {
        existing.pendingGrams += entry.wastageGrams;
      }
      grouped.set(entry.monthKey, existing);
    }
    return Array.from(grouped.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  });

  readonly clientWastageSummaries = computed<ClientWastageSummary[]>(() => {
    const entries = this.filteredWastageEntries();
    const parties = this.partyMap();
    const grouped = new Map<string, ClientWastageSummary>();

    for (const client of this.clients()) {
      grouped.set(client.id, {
        clientId: client.id,
        clientName: client.name,
        entryCount: 0,
        totalGrams: 0,
        pendingGrams: 0,
        deductedGrams: 0,
        totalDeductionPaise: 0,
      });
    }

    for (const entry of entries) {
      const existing = grouped.get(entry.clientId) ?? {
        clientId: entry.clientId,
        clientName: parties.get(entry.clientId)?.name ?? 'Unknown Client',
        entryCount: 0,
        totalGrams: 0,
        pendingGrams: 0,
        deductedGrams: 0,
        totalDeductionPaise: 0,
      };
      existing.entryCount += 1;
      existing.totalGrams += entry.wastageGrams;
      if (entry.status === WastageStatus.DEDUCTED) {
        existing.deductedGrams += entry.wastageGrams;
        existing.totalDeductionPaise += entry.deductionAmountPaise;
      } else {
        existing.pendingGrams += entry.wastageGrams;
      }
      grouped.set(entry.clientId, existing);
    }

    return Array.from(grouped.values()).sort((a, b) => b.totalGrams - a.totalGrams);
  });

  // ---------- Party Summaries (for Parties & Balances Table) ----------

  readonly partyLedgerSummaries = computed<PartyLedgerSummary[]>(() => {
    const invEntries = this.filteredInventoryEntries();
    const orders = this.filteredClientOrders();
    const wastages = this.filteredWastageEntries();

    return this.parties().map((party) => {
      if (party.type === PartyType.SOURCE) {
        const partyInv = invEntries.filter((e) => e.sourceId === party.id);
        const totalBags = partyInv.reduce((s, e) => s + e.bags, 0);
        const grossAmountPaise = partyInv.reduce((s, e) => s + e.totalAmountPaise, 0);
        const paidAmountPaise = partyInv.reduce((s, e) => s + e.paidAmountPaise, 0);
        const wastageGrams = wastages.reduce((s, w) => s + w.wastageGrams, 0);
        const wastageDeductionPaise = wastages
          .filter((w) => w.status === WastageStatus.DEDUCTED)
          .reduce((s, w) => s + w.deductionAmountPaise, 0);

        return {
          party,
          entryCount: partyInv.length,
          totalBags,
          totalKg: bagsToKg(totalBags),
          grossAmountPaise,
          paidAmountPaise,
          balanceDuePaise: Math.max(0, grossAmountPaise - paidAmountPaise),
          overpaymentCreditPaise: 0,
          wastageGrams,
          wastageDeductionPaise,
          netSourcePayablePaise: calculateNetSourcePayablePaise(
            grossAmountPaise,
            paidAmountPaise,
            wastageDeductionPaise,
          ),
        };
      }

      const clientOrders = orders.filter((o) => o.clientId === party.id);
      const clientWastage = wastages.filter((w) => w.clientId === party.id);
      const totalBags = clientOrders.reduce((s, o) => s + o.bags, 0);
      const grossAmountPaise = clientOrders.reduce((s, o) => s + o.totalAmountPaise, 0);
      const paidAmountPaise = clientOrders.reduce((s, o) => s + o.paidAmountPaise, 0);
      const balanceDuePaise = clientOrders.reduce((s, o) => s + o.balanceDuePaise, 0);
      const overpaymentCreditPaise = clientOrders.reduce((s, o) => s + o.overpaymentPaise, 0);
      const wastageGrams = clientWastage.reduce((s, w) => s + w.wastageGrams, 0);
      const wastageDeductionPaise = clientWastage
        .filter((w) => w.status === WastageStatus.DEDUCTED)
        .reduce((s, w) => s + w.deductionAmountPaise, 0);

      return {
        party,
        entryCount: clientOrders.length,
        totalBags,
        totalKg: bagsToKg(totalBags),
        grossAmountPaise,
        paidAmountPaise,
        balanceDuePaise,
        overpaymentCreditPaise,
        wastageGrams,
        wastageDeductionPaise,
        netSourcePayablePaise: 0,
      };
    });
  });

  // ---------- Analytics Computations ----------

  readonly periodExpensesPaise = computed<number>(() =>
    this.filteredExpenseEntries().reduce((sum, e) => sum + e.amountPaise, 0),
  );

  readonly productSalesAnalytics = computed<ProductSalesAnalytics[]>(() => {
    const selectedMonth = this.selectedMonth();
    const orders = this.filteredClientOrders();
    const periodInventory = this.filteredInventoryEntries();
    const allInventory = this.inventoryEntries();
    const allOrders = this.clientOrders();
    const wastages = this.filteredWastageEntries();
    const totalRevenue = orders.reduce((s, o) => s + o.totalAmountPaise, 0);

    return PRODUCT_TYPES.map((productType) => {
      const prodOrders = orders.filter((o) => o.productType === productType);
      const prodAllInv = allInventory.filter((i) => i.productType === productType);
      const prodPeriodInv = periodInventory.filter((i) => i.productType === productType);
      const prodWastage = wastages.filter((w) => w.productType === productType);

      const bagsSold = prodOrders.reduce((s, o) => s + o.bags, 0);
      const kgSold = bagsToKg(bagsSold);
      const revenuePaise = prodOrders.reduce((s, o) => s + o.totalAmountPaise, 0);
      const collectedPaise = prodOrders.reduce((s, o) => s + o.paidAmountPaise, 0);
      const balanceDuePaise = prodOrders.reduce((s, o) => s + o.balanceDuePaise, 0);

      // Weighted average buy rate across inventory for accurate unit-cost profit
      const allPurchasedBags = prodAllInv.reduce((s, i) => s + i.bags, 0);
      const allPurchasedKg = bagsToKg(allPurchasedBags);
      const allPurchasedCostPaise = prodAllInv.reduce((s, i) => s + i.totalAmountPaise, 0);

      const avgSellingRatePerKgPaise = kgSold > 0 ? Math.round(revenuePaise / kgSold) : 0;
      const avgPurchaseRatePerKgPaise =
        allPurchasedKg > 0 ? Math.round(allPurchasedCostPaise / allPurchasedKg) : 0;
      const profitPaise =
        kgSold > 0 ? revenuePaise - kgSold * avgPurchaseRatePerKgPaise : 0;

      // Month-scoped available stock (opening carryover + period purchases) vs period sold
      let openingBags = 0;
      if (selectedMonth !== 'ALL') {
        const priorPurchased = prodAllInv
          .filter((i) => i.monthKey < selectedMonth)
          .reduce((s, i) => s + i.bags, 0);
        const priorOrdered = allOrders
          .filter((o) => o.productType === productType && o.monthKey < selectedMonth)
          .reduce((s, o) => s + o.bags, 0);
        openingBags = Math.max(0, priorPurchased - priorOrdered);
      }

      const periodPurchasedBags = prodPeriodInv.reduce((s, i) => s + i.bags, 0);
      const availableBags =
        selectedMonth === 'ALL' ? allPurchasedBags : openingBags + periodPurchasedBags;
      const closingStockBags = availableBags - bagsSold;
      const sellThroughPct =
        availableBags > 0
          ? Math.min(100, Math.round((bagsSold / availableBags) * 100))
          : bagsSold > 0
            ? 100
            : 0;
      const revenueSharePct =
        totalRevenue > 0 ? Math.round((revenuePaise / totalRevenue) * 1000) / 10 : 0;

      const wastageGrams = prodWastage.reduce((s, w) => s + w.wastageGrams, 0);
      const wastageDeductionPaise = prodWastage
        .filter((w) => w.status === WastageStatus.DEDUCTED)
        .reduce((s, w) => s + w.deductionAmountPaise, 0);

      return {
        productType,
        orderCount: prodOrders.length,
        bagsSold,
        kgSold,
        revenuePaise,
        collectedPaise,
        balanceDuePaise,
        avgSellingRatePerKgPaise,
        avgPurchaseRatePerKgPaise,
        profitPaise,
        purchasedBags: availableBags,
        stockOnHandBags: closingStockBags,
        sellThroughPct,
        revenueSharePct,
        wastageGrams,
        wastageDeductionPaise,
      };
    });
  });

  readonly monthlyFinancialTrends = computed<MonthlyFinancialTrend[]>(() => {
    const months = [...this.availableMonths()].sort((a, b) => a.localeCompare(b));
    return months.map((monthKey) => {
      const inv = this.inventoryEntries().filter((i) => i.monthKey === monthKey);
      const ord = this.clientOrders().filter((o) => o.monthKey === monthKey);
      const wst = this.wastageEntries().filter((w) => w.monthKey === monthKey);
      const exp = this.expenseEntries().filter((e) => e.monthKey === monthKey);

      return {
        monthKey,
        inventoryCostPaise: inv.reduce((s, i) => s + i.totalAmountPaise, 0),
        inventoryBags: inv.reduce((s, i) => s + i.bags, 0),
        salesRevenuePaise: ord.reduce((s, o) => s + o.totalAmountPaise, 0),
        salesBags: ord.reduce((s, o) => s + o.bags, 0),
        collectionsPaise: ord.reduce((s, o) => s + o.paidAmountPaise, 0),
        wastageGrams: wst.reduce((s, w) => s + w.wastageGrams, 0),
        wastageDeductionPaise: wst
          .filter((w) => w.status === WastageStatus.DEDUCTED)
          .reduce((s, w) => s + w.deductionAmountPaise, 0),
        expensesPaise: exp.reduce((s, e) => s + e.amountPaise, 0),
      };
    });
  });

  readonly clientSalesAnalytics = computed<ClientSalesAnalytics[]>(() => {
    const orders = this.filteredClientOrders();
    const wastages = this.filteredWastageEntries();
    const totalRevenue = orders.reduce((s, o) => s + o.totalAmountPaise, 0);

    return this.clients()
      .map((client) => {
        const clientOrders = orders.filter((o) => o.clientId === client.id);
        const clientWastage = wastages.filter((w) => w.clientId === client.id);

        const bagsOrdered = clientOrders.reduce((s, o) => s + o.bags, 0);
        const revenuePaise = clientOrders.reduce((s, o) => s + o.totalAmountPaise, 0);
        const paidPaise = clientOrders.reduce((s, o) => s + o.paidAmountPaise, 0);
        const balanceDuePaise = clientOrders.reduce((s, o) => s + o.balanceDuePaise, 0);
        const overpaymentPaise = clientOrders.reduce((s, o) => s + o.overpaymentPaise, 0);
        const wastageGrams = clientWastage.reduce((s, w) => s + w.wastageGrams, 0);

        const revenueSharePct =
          totalRevenue > 0 ? Math.round((revenuePaise / totalRevenue) * 1000) / 10 : 0;
        const collectionPct =
          revenuePaise > 0 ? Math.min(100, Math.round((paidPaise / revenuePaise) * 100)) : 100;

        return {
          clientId: client.id,
          clientName: client.name,
          location: client.location,
          orderCount: clientOrders.length,
          bagsOrdered,
          kgOrdered: bagsToKg(bagsOrdered),
          revenuePaise,
          paidPaise,
          balanceDuePaise,
          overpaymentPaise,
          wastageGrams,
          revenueSharePct,
          collectionPct,
        };
      })
      .sort((a, b) => b.revenuePaise - a.revenuePaise);
  });

  readonly expenseCategoryAnalytics = computed<ExpenseCategoryAnalytics[]>(() => {
    const entries = this.filteredExpenseEntries();
    const total = entries.reduce((s, e) => s + e.amountPaise, 0);
    const categories: { category: ExpenseCategory; label: string }[] = [
      { category: ExpenseCategory.PETROL, label: 'Petrol' },
      { category: ExpenseCategory.LABOUR, label: 'Labour' },
      { category: ExpenseCategory.MISCELLANEOUS, label: 'Miscellaneous' },
    ];

    return categories.map(({ category, label }) => {
      const matched = entries.filter((e) => e.category === category);
      const amountPaise = matched.reduce((s, e) => s + e.amountPaise, 0);
      return {
        category,
        label,
        entryCount: matched.length,
        amountPaise,
        sharePct: total > 0 ? Math.round((amountPaise / total) * 1000) / 10 : 0,
      };
    });
  });

  // ---------- Helpers ----------

  getPartyName(partyId: string): string {
    return this.partyMap().get(partyId)?.name ?? 'Unknown Party';
  }

  getPaymentsForTarget(targetType: 'INVENTORY' | 'ORDER', targetId: string): PaymentRecord[] {
    return this.paymentRecords()
      .filter((p) => p.targetType === targetType && p.targetId === targetId)
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  getOrderPaymentsForClient(clientId: string): PaymentRecord[] {
    return this.paymentRecords()
      .filter((p) => p.targetType === 'ORDER' && p.partyId === clientId)
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  getOpenOrdersForClient(clientId: string): ClientOrder[] {
    return this.clientOrders()
      .filter((o) => o.clientId === clientId && o.balanceDuePaise > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  setTab(tab: LedgerTab): void {
    this.activeTab.set(tab);
  }

  openCreateOrderModal(): void {
    this.createOrderModalOpen.set(true);
  }

  closeCreateOrderModal(): void {
    this.createOrderModalOpen.set(false);
  }

  openAddInventoryModal(): void {
    this.addInventoryModalOpen.set(true);
  }

  closeAddInventoryModal(): void {
    this.addInventoryModalOpen.set(false);
  }

  getProductStockBags(productType: ProductType): number {
    return this.stockBagsByProduct()[productType] ?? 0;
  }

  setOrderDateFilter(dateStr: string): void {
    this.orderDateFilter.set(dateStr.trim());
  }

  setOrderProductFilter(productType: string): void {
    this.orderProductFilter.set(productType);
  }

  setMonthFilter(monthKey: string): void {
    this.selectedMonth.set(monthKey);
  }

  showToast(text: string, type: 'success' | 'warning' | 'info' = 'success'): void {
    this.toast.set({ text, type });
    setTimeout(() => {
      if (this.toast()?.text === text) {
        this.toast.set(null);
      }
    }, 4000);
  }

  dismissToast(): void {
    this.toast.set(null);
  }

  private nextId(prefix: string): string {
    this.idCounter += 1;
    return `${prefix}-${this.idCounter}`;
  }

  // ---------- Inventory Actions ----------

  addInventoryEntry(input: {
    date: string;
    sourceId: string;
    productType?: ProductType;
    bags: number;
    ratePerKgPaise: number;
    paymentMode: PaymentMode;
    paidAmountPaise: number;
    notes?: string;
  }): ActionResult<InventoryEntry> {
    const bags = Math.trunc(input.bags);
    if (bags < 1) {
      return { ok: false, error: 'Inventory bags must be at least 1 integer bag.' };
    }
    if (input.ratePerKgPaise <= 0) {
      return { ok: false, error: 'Rate per kg must be greater than ₹0.00.' };
    }

    const totalAmountPaise = calculateBagTotalPaise(bags, input.ratePerKgPaise);
    if (
      input.paymentMode === PaymentMode.PARTIAL_PAYMENT &&
      (input.paidAmountPaise < 0 || input.paidAmountPaise >= totalAmountPaise)
    ) {
      return {
        ok: false,
        error: 'Partial payment must be at least ₹0.00 and strictly less than total amount.',
      };
    }

    const settlement = calculateSettlementAmounts(
      totalAmountPaise,
      input.paymentMode,
      input.paidAmountPaise,
    );

    const productType = input.productType ?? ProductType.RASI;
    const monthKey = dateToMonthKey(input.date);
    const id = this.nextId('inv');
    const now = new Date().toISOString();

    const newEntry: InventoryEntry = {
      id,
      date: input.date,
      monthKey,
      sourceId: input.sourceId,
      productType,
      bags,
      ratePerKgPaise: Math.trunc(input.ratePerKgPaise),
      totalAmountPaise,
      paymentMode: input.paymentMode,
      paidAmountPaise: settlement.paidAmountPaise,
      balanceDuePaise: settlement.balanceDuePaise,
      notes: input.notes?.trim() || undefined,
      createdAt: now,
    };

    this.inventoryEntries.update((list) => [newEntry, ...list]);

    if (settlement.paidAmountPaise > 0) {
      const payment: PaymentRecord = {
        id: this.nextId('pay'),
        date: input.date,
        monthKey,
        targetType: 'INVENTORY',
        targetId: id,
        partyId: input.sourceId,
        amountPaise: settlement.paidAmountPaise,
        notes:
          input.paymentMode === PaymentMode.FULL_PAYMENT
            ? 'Full settlement at stock receipt'
            : 'Initial partial payment at stock receipt',
        createdAt: now,
      };
      this.paymentRecords.update((list) => [payment, ...list]);
    }

    this.showToast(`Added ${bags} bags (${productType}) to inventory.`);
    return { ok: true, data: newEntry };
  }

  recordInventoryPayment(input: {
    inventoryId: string;
    date: string;
    amountPaise: number;
    notes?: string;
  }): ActionResult {
    const entry = this.inventoryEntries().find((e) => e.id === input.inventoryId);
    if (!entry) {
      return { ok: false, error: 'Inventory entry not found.' };
    }
    const amountPaise = Math.trunc(input.amountPaise);
    if (amountPaise <= 0) {
      return { ok: false, error: 'Payment amount must be greater than ₹0.00.' };
    }
    if (amountPaise > entry.balanceDuePaise) {
      return { ok: false, error: 'Payment exceeds remaining inventory balance due.' };
    }

    const newPaid = entry.paidAmountPaise + amountPaise;
    const newBalance = Math.max(0, entry.totalAmountPaise - newPaid);

    this.inventoryEntries.update((list) =>
      list.map((e) =>
        e.id === entry.id
          ? {
              ...e,
              paidAmountPaise: newPaid,
              balanceDuePaise: newBalance,
            }
          : e,
      ),
    );

    const payment: PaymentRecord = {
      id: this.nextId('pay'),
      date: input.date,
      monthKey: dateToMonthKey(input.date),
      targetType: 'INVENTORY',
      targetId: entry.id,
      partyId: entry.sourceId,
      amountPaise,
      notes: input.notes?.trim() || 'Follow-up source payment',
      createdAt: new Date().toISOString(),
    };
    this.paymentRecords.update((list) => [payment, ...list]);

    this.showToast('Recorded follow-up payment to source.');
    return { ok: true };
  }

  deleteInventoryEntry(inventoryId: string): ActionResult {
    const entry = this.inventoryEntries().find((e) => e.id === inventoryId);
    if (!entry) {
      return { ok: false, error: 'Inventory entry not found.' };
    }

    this.inventoryEntries.update((list) => list.filter((e) => e.id !== inventoryId));
    this.paymentRecords.update((list) =>
      list.filter((p) => !(p.targetType === 'INVENTORY' && p.targetId === inventoryId)),
    );

    this.showToast(
      `Deleted inventory batch (${entry.bags} bags • ${bagsToKg(entry.bags)} kg).`,
      'info',
    );
    return { ok: true };
  }

  // ---------- Client Order Actions ----------

  addClientOrder(input: {
    date: string;
    clientId: string;
    productType?: ProductType;
    bags: number;
    ratePerKgPaise: number;
    paymentMode: PaymentMode;
    paidAmountPaise: number;
    notes?: string;
  }): ActionResult<ClientOrder> {
    const productType = input.productType ?? ProductType.RASI;
    const bags = Math.trunc(input.bags);
    if (bags < 1) {
      return { ok: false, error: 'Order bags must be at least 1 integer bag.' };
    }
    const availableForProduct = this.getProductStockBags(productType);
    if (bags > availableForProduct) {
      return {
        ok: false,
        error: `Insufficient ${productType} stock: requested ${bags} bags, only ${availableForProduct} bags on hand.`,
      };
    }
    if (input.ratePerKgPaise <= 0) {
      return { ok: false, error: 'Rate per kg must be greater than ₹0.00.' };
    }

    const totalAmountPaise = calculateBagTotalPaise(bags, input.ratePerKgPaise);
    if (
      input.paymentMode === PaymentMode.PARTIAL_PAYMENT &&
      (input.paidAmountPaise < 0 || input.paidAmountPaise >= totalAmountPaise)
    ) {
      return {
        ok: false,
        error: 'Partial payment must be at least ₹0.00 and strictly less than total order amount.',
      };
    }

    const settlement = calculateSettlementAmounts(
      totalAmountPaise,
      input.paymentMode,
      input.paidAmountPaise,
    );

    const monthKey = dateToMonthKey(input.date);
    const id = this.nextId('ord');
    const now = new Date().toISOString();

    const newOrder: ClientOrder = {
      id,
      date: input.date,
      monthKey,
      clientId: input.clientId,
      productType,
      bags,
      originalBags: bags,
      ratePerKgPaise: Math.trunc(input.ratePerKgPaise),
      totalAmountPaise,
      paymentMode: input.paymentMode,
      paidAmountPaise: settlement.paidAmountPaise,
      balanceDuePaise: settlement.balanceDuePaise,
      overpaymentPaise: settlement.overpaymentPaise,
      notes: input.notes?.trim() || undefined,
      createdAt: now,
    };

    this.clientOrders.update((list) => [newOrder, ...list]);

    if (settlement.paidAmountPaise > 0) {
      const payment: PaymentRecord = {
        id: this.nextId('pay'),
        date: input.date,
        monthKey,
        targetType: 'ORDER',
        targetId: id,
        partyId: input.clientId,
        amountPaise: settlement.paidAmountPaise,
        notes:
          input.paymentMode === PaymentMode.FULL_PAYMENT
            ? 'Full payment with order'
            : 'Initial partial payment with order',
        createdAt: now,
      };
      this.paymentRecords.update((list) => [payment, ...list]);
    }

    this.showToast(`Created ${productType} order for ${bags} bags (${bagsToKg(bags)} kg).`);
    return { ok: true, data: newOrder };
  }

  addClientOrdersBatch(input: {
    date: string;
    clientId: string;
    items: { productType: ProductType; bags: number; ratePerKgPaise: number }[];
    paymentMode: PaymentMode;
    paidAmountPaise: number;
    notes?: string;
  }): ActionResult<ClientOrder[]> {
    const activeItems = input.items
      .map((item) => ({
        productType: item.productType,
        bags: Math.trunc(item.bags || 0),
        ratePerKgPaise: Math.trunc(item.ratePerKgPaise || 0),
      }))
      .filter((item) => item.bags > 0);

    if (activeItems.length === 0) {
      return { ok: false, error: 'Enter at least 1 bag for at least one product type.' };
    }

    // Validate stock and rate atomically per product type
    const requestedByProduct = new Map<ProductType, number>();
    for (const item of activeItems) {
      if (item.ratePerKgPaise <= 0) {
        return {
          ok: false,
          error: `Rate per kg for ${item.productType} must be greater than ₹0.00.`,
        };
      }
      requestedByProduct.set(
        item.productType,
        (requestedByProduct.get(item.productType) ?? 0) + item.bags,
      );
    }

    for (const [pt, reqBags] of requestedByProduct.entries()) {
      const available = this.getProductStockBags(pt);
      if (reqBags > available) {
        return {
          ok: false,
          error: `Insufficient ${pt} stock: requested ${reqBags} bags, only ${available} bags on hand.`,
        };
      }
    }

    const lineTotals = activeItems.map((item) =>
      calculateBagTotalPaise(item.bags, item.ratePerKgPaise),
    );
    const grandTotalPaise = lineTotals.reduce((sum, t) => sum + t, 0);

    if (
      input.paymentMode === PaymentMode.PARTIAL_PAYMENT &&
      (input.paidAmountPaise < 0 || input.paidAmountPaise >= grandTotalPaise)
    ) {
      return {
        ok: false,
        error: 'Partial payment must be at least ₹0.00 and strictly less than grand total.',
      };
    }

    const monthKey = dateToMonthKey(input.date);
    const now = new Date().toISOString();
    let remainingPaid =
      input.paymentMode === PaymentMode.FULL_PAYMENT
        ? grandTotalPaise
        : Math.max(0, Math.trunc(input.paidAmountPaise));

    const createdOrders: ClientOrder[] = [];
    const createdPayments: PaymentRecord[] = [];

    for (let i = 0; i < activeItems.length; i += 1) {
      const item = activeItems[i];
      const totalAmountPaise = lineTotals[i];
      const linePaid =
        input.paymentMode === PaymentMode.FULL_PAYMENT
          ? totalAmountPaise
          : Math.min(remainingPaid, totalAmountPaise);
      remainingPaid -= linePaid;

      const id = this.nextId('ord');
      const newOrder: ClientOrder = {
        id,
        date: input.date,
        monthKey,
        clientId: input.clientId,
        productType: item.productType,
        bags: item.bags,
        originalBags: item.bags,
        ratePerKgPaise: item.ratePerKgPaise,
        totalAmountPaise,
        paymentMode: input.paymentMode,
        paidAmountPaise: linePaid,
        balanceDuePaise: Math.max(0, totalAmountPaise - linePaid),
        overpaymentPaise: 0,
        notes: input.notes?.trim() || undefined,
        createdAt: now,
      };
      createdOrders.push(newOrder);

      if (linePaid > 0) {
        createdPayments.push({
          id: this.nextId('pay'),
          date: input.date,
          monthKey,
          targetType: 'ORDER',
          targetId: id,
          partyId: input.clientId,
          amountPaise: linePaid,
          notes:
            input.paymentMode === PaymentMode.FULL_PAYMENT
              ? 'Full payment with order'
              : 'Initial partial payment with order',
          createdAt: now,
        });
      }
    }

    this.clientOrders.update((list) => [...createdOrders, ...list]);
    if (createdPayments.length > 0) {
      this.paymentRecords.update((list) => [...createdPayments, ...list]);
    }

    const totalBags = activeItems.reduce((s, i) => s + i.bags, 0);
    const summaryLabel =
      createdOrders.length === 1
        ? `Created ${createdOrders[0].productType} order for ${totalBags} bags (${bagsToKg(totalBags)} kg).`
        : `Created ${createdOrders.length} product order lines (${totalBags} bags • ${bagsToKg(totalBags)} kg).`;
    this.showToast(summaryLabel);
    return { ok: true, data: createdOrders };
  }

  deleteClientOrder(orderId: string): ActionResult {
    const order = this.clientOrders().find((o) => o.id === orderId);
    if (!order) {
      return { ok: false, error: 'Client order not found.' };
    }

    this.clientOrders.update((list) => list.filter((o) => o.id !== orderId));
    this.paymentRecords.update((list) =>
      list.filter((p) => !(p.targetType === 'ORDER' && p.targetId === orderId)),
    );
    this.wastageEntries.update((list) =>
      list.map((w) => (w.orderId === orderId ? { ...w, orderId: undefined } : w)),
    );

    const clientName = this.getPartyName(order.clientId);
    this.showToast(
      `Deleted order for ${clientName} (${order.bags} bags restored to stock).`,
      'info',
    );
    return { ok: true };
  }

  deleteClientOrderGroup(orderIds: string[]): ActionResult {
    const idSet = new Set(orderIds);
    const matching = this.clientOrders().filter((o) => idSet.has(o.id));
    if (matching.length === 0) {
      return { ok: false, error: 'Client order not found.' };
    }

    const totalBags = matching.reduce((sum, o) => sum + o.bags, 0);
    const clientName = this.getPartyName(matching[0].clientId);

    this.clientOrders.update((list) => list.filter((o) => !idSet.has(o.id)));
    this.paymentRecords.update((list) =>
      list.filter((p) => !(p.targetType === 'ORDER' && idSet.has(p.targetId))),
    );
    this.wastageEntries.update((list) =>
      list.map((w) => (w.orderId && idSet.has(w.orderId) ? { ...w, orderId: undefined } : w)),
    );

    this.showToast(
      `Deleted order for ${clientName} (${totalBags} ${totalBags === 1 ? 'bag' : 'bags'} restored to stock).`,
      'info',
    );
    return { ok: true };
  }

  previewOrderBagEdit(orderId: string, newBagsInput: number): BagEditPreview | null {
    const order = this.clientOrders().find((o) => o.id === orderId);
    if (!order) return null;

    const newBags = Math.max(0, Math.trunc(newBagsInput || 0));
    const newTotalAmountPaise = calculateBagTotalPaise(newBags, order.ratePerKgPaise);
    const newBalanceDuePaise = Math.max(0, newTotalAmountPaise - order.paidAmountPaise);
    const overpaymentPaise = Math.max(0, order.paidAmountPaise - newTotalAmountPaise);

    return {
      previousBags: order.bags,
      newBags,
      bagsDelta: order.bags - newBags,
      newTotalAmountPaise,
      paidAmountPaise: order.paidAmountPaise,
      newBalanceDuePaise,
      overpaymentPaise,
    };
  }

  editClientOrderBags(input: {
    orderId: string;
    newBags: number;
    notes?: string;
  }): ActionResult<BagEditPreview> {
    const order = this.clientOrders().find((o) => o.id === input.orderId);
    if (!order) {
      return { ok: false, error: 'Order not found.' };
    }

    const newBags = Math.trunc(input.newBags);
    if (newBags < 1) {
      return { ok: false, error: 'Order must keep at least 1 bag.' };
    }

    const additionalBagsNeeded = newBags - order.bags;
    const availableForProduct = this.getProductStockBags(order.productType);
    if (additionalBagsNeeded > availableForProduct) {
      return {
        ok: false,
        error: `Cannot increase ${order.productType} order by ${additionalBagsNeeded} bags; only ${availableForProduct} bags available in stock.`,
      };
    }

    const preview = this.previewOrderBagEdit(order.id, newBags);
    if (!preview) {
      return { ok: false, error: 'Unable to calculate order adjustment.' };
    }

    const now = new Date().toISOString();
    this.clientOrders.update((list) =>
      list.map((o) =>
        o.id === order.id
          ? {
              ...o,
              bags: newBags,
              totalAmountPaise: preview.newTotalAmountPaise,
              balanceDuePaise: preview.newBalanceDuePaise,
              overpaymentPaise: preview.overpaymentPaise,
              notes: input.notes?.trim() || o.notes,
              lastEditedAt: now,
            }
          : o,
      ),
    );

    if (preview.bagsDelta > 0) {
      const creditMsg =
        preview.overpaymentPaise > 0
          ? ' Overpayment credit flagged on order.'
          : '';
      this.showToast(
        `Returned ${preview.bagsDelta} bag(s) to stock (${order.bags} → ${newBags}).${creditMsg}`,
        preview.overpaymentPaise > 0 ? 'warning' : 'success',
      );
    } else if (preview.bagsDelta < 0) {
      this.showToast(`Updated order bags (${order.bags} → ${newBags}).`);
    }

    return { ok: true, data: preview };
  }

  previewOrderGroupBagEdit(
    updates: { orderId: string; newBags: number }[],
  ): GroupBagEditPreview | null {
    if (updates.length === 0) return null;

    const orderMap = new Map(this.clientOrders().map((o) => [o.id, o]));
    const lines: GroupBagEditLinePreview[] = [];
    let totalPaidPaise = 0;

    for (const u of updates) {
      const order = orderMap.get(u.orderId);
      if (!order) return null;
      const newBags = Math.max(0, Math.trunc(u.newBags || 0));
      const newTotalAmountPaise = calculateBagTotalPaise(newBags, order.ratePerKgPaise);
      totalPaidPaise += order.paidAmountPaise;
      lines.push({
        orderId: order.id,
        productType: order.productType,
        ratePerKgPaise: order.ratePerKgPaise,
        previousBags: order.bags,
        newBags,
        bagsDelta: order.bags - newBags,
        newTotalAmountPaise,
      });
    }

    const previousTotalBags = lines.reduce((sum, l) => sum + l.previousBags, 0);
    const newTotalBags = lines.reduce((sum, l) => sum + l.newBags, 0);
    const newGrandTotalPaise = lines.reduce((sum, l) => sum + l.newTotalAmountPaise, 0);
    const newBalanceDuePaise = Math.max(0, newGrandTotalPaise - totalPaidPaise);
    const overpaymentPaise = Math.max(0, totalPaidPaise - newGrandTotalPaise);

    return {
      lines,
      previousTotalBags,
      newTotalBags,
      totalBagsDelta: previousTotalBags - newTotalBags,
      newGrandTotalPaise,
      totalPaidPaise,
      newBalanceDuePaise,
      overpaymentPaise,
    };
  }

  editClientOrderGroupBags(input: {
    updates: { orderId: string; newBags: number }[];
    notes?: string;
  }): ActionResult<GroupBagEditPreview> {
    if (input.updates.length === 0) {
      return { ok: false, error: 'No order lines specified.' };
    }

    const orderMap = new Map(this.clientOrders().map((o) => [o.id, o]));
    const resolved: { order: ClientOrder; newBags: number }[] = [];

    for (const u of input.updates) {
      const order = orderMap.get(u.orderId);
      if (!order) {
        return { ok: false, error: 'Order line not found.' };
      }
      if (!Number.isFinite(u.newBags) || !Number.isInteger(u.newBags) || u.newBags < 0) {
        return { ok: false, error: `Invalid bag count for ${order.productType}.` };
      }
      resolved.push({ order, newBags: Math.trunc(u.newBags) });
    }

    const totalNewBags = resolved.reduce((sum, r) => sum + r.newBags, 0);
    if (totalNewBags < 1) {
      return { ok: false, error: 'Order must keep at least 1 bag across its products.' };
    }

    // Validate net additional bags per product against available stock
    const additionalByProduct = new Map<ProductType, number>();
    for (const r of resolved) {
      const delta = r.newBags - r.order.bags;
      additionalByProduct.set(
        r.order.productType,
        (additionalByProduct.get(r.order.productType) ?? 0) + delta,
      );
    }

    for (const [pt, additionalNeeded] of additionalByProduct.entries()) {
      if (additionalNeeded > 0) {
        const available = this.getProductStockBags(pt);
        if (additionalNeeded > available) {
          return {
            ok: false,
            error: `Cannot increase ${pt} by ${additionalNeeded} bags; only ${available} bags available in stock.`,
          };
        }
      }
    }

    const preview = this.previewOrderGroupBagEdit(
      resolved.map((r) => ({ orderId: r.order.id, newBags: r.newBags })),
    );
    if (!preview) {
      return { ok: false, error: 'Unable to calculate order adjustment.' };
    }

    const surviving = resolved.filter((r) => r.newBags > 0);
    const removedIds = new Set(resolved.filter((r) => r.newBags === 0).map((r) => r.order.id));
    const firstSurvivingId = surviving[0].order.id;

    // Re-allocate total group paid amount sequentially across surviving lines
    let remainingPaid = preview.totalPaidPaise;
    const now = new Date().toISOString();
    const updatedById = new Map<string, ClientOrder>();

    surviving.forEach((item, idx) => {
      const newTotal = calculateBagTotalPaise(item.newBags, item.order.ratePerKgPaise);
      let linePaid: number;
      let lineBalance: number;
      let lineOverpayment: number;

      if (idx < surviving.length - 1) {
        linePaid = Math.min(remainingPaid, newTotal);
        remainingPaid -= linePaid;
        lineBalance = Math.max(0, newTotal - linePaid);
        lineOverpayment = 0;
      } else {
        linePaid = remainingPaid;
        remainingPaid = 0;
        lineBalance = Math.max(0, newTotal - linePaid);
        lineOverpayment = Math.max(0, linePaid - newTotal);
      }

      updatedById.set(item.order.id, {
        ...item.order,
        bags: item.newBags,
        totalAmountPaise: newTotal,
        paidAmountPaise: linePaid,
        balanceDuePaise: lineBalance,
        overpaymentPaise: lineOverpayment,
        notes: input.notes?.trim() || item.order.notes,
        lastEditedAt: now,
      });
    });

    this.clientOrders.update((list) =>
      list
        .filter((o) => !removedIds.has(o.id))
        .map((o) => updatedById.get(o.id) ?? o),
    );

    if (removedIds.size > 0) {
      this.paymentRecords.update((list) =>
        list.map((p) =>
          p.targetType === 'ORDER' && removedIds.has(p.targetId)
            ? { ...p, targetId: firstSurvivingId }
            : p,
        ),
      );
      this.wastageEntries.update((list) =>
        list.map((w) => (w.orderId && removedIds.has(w.orderId) ? { ...w, orderId: undefined } : w)),
      );
    }

    if (preview.totalBagsDelta > 0) {
      const creditMsg =
        preview.overpaymentPaise > 0 ? ' Overpayment credit flagged on order.' : '';
      this.showToast(
        `Returned ${preview.totalBagsDelta} bag(s) to stock (${preview.previousTotalBags} → ${preview.newTotalBags}).${creditMsg}`,
        preview.overpaymentPaise > 0 ? 'warning' : 'success',
      );
    } else if (preview.totalBagsDelta < 0) {
      this.showToast(
        `Updated order bags (${preview.previousTotalBags} → ${preview.newTotalBags}).`,
      );
    } else {
      this.showToast('Updated order bag allocation.');
    }

    return { ok: true, data: preview };
  }

  recordOrderPayment(input: {
    orderId: string;
    date: string;
    amountPaise: number;
    notes?: string;
  }): ActionResult {
    const order = this.clientOrders().find((o) => o.id === input.orderId);
    if (!order) {
      return { ok: false, error: 'Client order not found.' };
    }

    const amountPaise = Math.trunc(input.amountPaise);
    if (amountPaise <= 0) {
      return { ok: false, error: 'Payment amount must be greater than ₹0.00.' };
    }
    if (amountPaise > order.balanceDuePaise) {
      return { ok: false, error: 'Payment exceeds remaining order balance due.' };
    }

    const newPaid = order.paidAmountPaise + amountPaise;
    const newBalance = Math.max(0, order.totalAmountPaise - newPaid);
    const newOverpayment = Math.max(0, newPaid - order.totalAmountPaise);

    this.clientOrders.update((list) =>
      list.map((o) =>
        o.id === order.id
          ? {
              ...o,
              paidAmountPaise: newPaid,
              balanceDuePaise: newBalance,
              overpaymentPaise: newOverpayment,
            }
          : o,
      ),
    );

    const payment: PaymentRecord = {
      id: this.nextId('pay'),
      date: input.date,
      monthKey: dateToMonthKey(input.date),
      targetType: 'ORDER',
      targetId: order.id,
      partyId: order.clientId,
      amountPaise,
      notes: input.notes?.trim() || 'Follow-up client payment',
      createdAt: new Date().toISOString(),
    };
    this.paymentRecords.update((list) => [payment, ...list]);

    this.showToast('Recorded follow-up client payment.');
    return { ok: true };
  }

  recordClientCollection(input: {
    clientId: string;
    date: string;
    amountPaise: number;
    orderId?: string;
    notes?: string;
  }): ActionResult {
    if (input.orderId) {
      return this.recordOrderPayment({
        orderId: input.orderId,
        date: input.date,
        amountPaise: input.amountPaise,
        notes: input.notes,
      });
    }

    const openOrders = this.getOpenOrdersForClient(input.clientId);
    const totalDuePaise = openOrders.reduce((sum, o) => sum + o.balanceDuePaise, 0);
    if (openOrders.length === 0 || totalDuePaise <= 0) {
      return { ok: false, error: 'This client has no remaining balance due.' };
    }

    const amountPaise = Math.trunc(input.amountPaise);
    if (amountPaise <= 0) {
      return { ok: false, error: 'Collection amount must be greater than ₹0.00.' };
    }
    if (amountPaise > totalDuePaise) {
      return { ok: false, error: 'Collection amount exceeds total remaining balance due for client.' };
    }

    let remainingToAllocate = amountPaise;
    const allocations = new Map<string, number>();
    const newPayments: PaymentRecord[] = [];
    const now = new Date().toISOString();
    const monthKey = dateToMonthKey(input.date);

    for (const order of openOrders) {
      if (remainingToAllocate <= 0) break;
      const applied = Math.min(remainingToAllocate, order.balanceDuePaise);
      allocations.set(order.id, applied);
      remainingToAllocate -= applied;

      newPayments.push({
        id: this.nextId('pay'),
        date: input.date,
        monthKey,
        targetType: 'ORDER',
        targetId: order.id,
        partyId: input.clientId,
        amountPaise: applied,
        notes: input.notes?.trim() || 'Client collection payment',
        createdAt: now,
      });
    }

    this.clientOrders.update((list) =>
      list.map((o) => {
        const applied = allocations.get(o.id);
        if (!applied) return o;
        const newPaid = o.paidAmountPaise + applied;
        return {
          ...o,
          paidAmountPaise: newPaid,
          balanceDuePaise: Math.max(0, o.totalAmountPaise - newPaid),
          overpaymentPaise: Math.max(0, newPaid - o.totalAmountPaise),
        };
      }),
    );

    this.paymentRecords.update((list) => [...newPayments, ...list]);
    this.showToast(`Recorded collection for ${this.getPartyName(input.clientId)}.`);
    return { ok: true };
  }

  // ---------- Wastage Return & Source Deduction Actions ----------

  addWastageEntry(input: {
    date: string;
    monthKey?: string;
    clientId: string;
    productType?: ProductType;
    orderId?: string;
    wastageGrams: number;
    notes?: string;
  }): ActionResult<WastageEntry> {
    const grams = Math.trunc(input.wastageGrams);
    if (grams <= 0) {
      return { ok: false, error: 'Wastage weight must be greater than 0 kg.' };
    }

    const linkedOrder = input.orderId
      ? this.clientOrders().find((o) => o.id === input.orderId)
      : undefined;
    const productType = input.productType ?? linkedOrder?.productType ?? ProductType.RASI;
    const monthKey = input.monthKey?.trim() || dateToMonthKey(input.date);
    const entry: WastageEntry = {
      id: this.nextId('wst'),
      date: input.date,
      monthKey,
      clientId: input.clientId,
      productType,
      orderId: input.orderId?.trim() || undefined,
      wastageGrams: grams,
      status: WastageStatus.PENDING_SOURCE_RATE,
      sourceSaleRatePerKgPaise: null,
      deductionAmountPaise: 0,
      notes: input.notes?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    this.wastageEntries.update((list) => [entry, ...list]);
    this.showToast(`Logged ${(grams / 1000).toFixed(2)} kg wastage return (pending source rate).`);
    return { ok: true, data: entry };
  }

  applySourceWastageRate(input: {
    wastageId: string;
    sourceSaleRatePerKgPaise: number;
    settledDate: string;
    notes?: string;
  }): ActionResult<WastageEntry> {
    const entry = this.wastageEntries().find((w) => w.id === input.wastageId);
    if (!entry) {
      return { ok: false, error: 'Wastage entry not found.' };
    }
    const ratePaise = Math.trunc(input.sourceSaleRatePerKgPaise);
    if (ratePaise <= 0) {
      return { ok: false, error: 'Source sale rate per kg must be greater than ₹0.00.' };
    }

    const deductionAmountPaise = calculateWastageDeductionPaise(entry.wastageGrams, ratePaise);
    let updatedEntry: WastageEntry | undefined;

    this.wastageEntries.update((list) =>
      list.map((w) => {
        if (w.id !== entry.id) return w;
        updatedEntry = {
          ...w,
          status: WastageStatus.DEDUCTED,
          sourceSaleRatePerKgPaise: ratePaise,
          deductionAmountPaise,
          settledDate: input.settledDate,
          notes: input.notes?.trim() || w.notes,
        };
        return updatedEntry;
      }),
    );

    this.showToast('Source sale rate applied & deducted from Net Payable to Source.');
    return { ok: true, data: updatedEntry };
  }

  // ---------- Party Management Actions ----------

  saveParty(input: {
    id?: string;
    name: string;
    type: PartyType;
    phone?: string;
    location?: string;
    notes?: string;
  }): ActionResult<Party> {
    const trimmedName = input.name.trim();
    if (!trimmedName) {
      return { ok: false, error: 'Party name is required.' };
    }

    if (input.id) {
      let updated: Party | undefined;
      this.parties.update((list) =>
        list.map((p) => {
          if (p.id !== input.id) return p;
          updated = {
            ...p,
            name: trimmedName,
            phone: input.phone?.trim() || undefined,
            location: input.location?.trim() || undefined,
            notes: input.notes?.trim() || undefined,
          };
          return updated;
        }),
      );
      this.showToast(`Updated ${trimmedName}.`);
      return { ok: true, data: updated };
    }

    // Enforce Single-Source invariant
    if (input.type === PartyType.SOURCE && this.sourceParty()) {
      return {
        ok: false,
        error: 'Single-source rule: a Source already exists. Edit the existing Source profile instead.',
      };
    }

    const created: Party = {
      id: this.nextId(input.type === PartyType.SOURCE ? 'src' : 'cli'),
      name: trimmedName,
      type: input.type,
      phone: input.phone?.trim() || undefined,
      location: input.location?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    this.parties.update((list) => [...list, created]);
    this.showToast(`Added ${trimmedName} to ledger.`);
    return { ok: true, data: created };
  }

  // ---------- Expense Actions ----------

  addExpenseEntry(input: {
    date: string;
    category: ExpenseCategory;
    amountPaise: number;
  }): ActionResult<ExpenseEntry> {
    const amountPaise = Math.trunc(input.amountPaise);
    if (amountPaise <= 0) {
      return { ok: false, error: 'Expense amount must be greater than ₹0.00.' };
    }
    const date = input.date?.trim() || getTodayIsoDate();
    const entry: ExpenseEntry = {
      id: this.nextId('exp'),
      date,
      monthKey: dateToMonthKey(date),
      category: input.category,
      amountPaise,
      createdAt: new Date().toISOString(),
    };

    this.expenseEntries.update((list) => [entry, ...list]);
    const labelMap: Record<ExpenseCategory, string> = {
      PETROL: 'Petrol',
      LABOUR: 'Labour',
      MISCELLANEOUS: 'Miscellaneous',
    };
    this.showToast(`Added ${labelMap[input.category]} expense for ${formatDateShort(date)}.`);
    return { ok: true, data: entry };
  }

  // ---------- Reset Mock Data ----------

  resetMockData(notify = true): void {
    const seed = this.buildMockSeed();
    this.parties.set(seed.parties);
    this.inventoryEntries.set(seed.inventoryEntries);
    this.clientOrders.set(seed.clientOrders);
    this.paymentRecords.set(seed.paymentRecords);
    this.wastageEntries.set(seed.wastageEntries);
    this.expenseEntries.set(seed.expenseEntries);
    this.selectedMonth.set('ALL');
    this.orderDateFilter.set('');
    this.orderProductFilter.set('ALL');
    this.idCounter = 100;
    if (notify) {
      this.showToast('Mock ledger data reset to initial 3-month dataset.', 'info');
    }
  }

  private buildMockSeed(): LedgerSeedData {
    const parties: Party[] = [
      {
        id: 'src-1',
        name: 'Kaveri Agro Mills',
        type: PartyType.SOURCE,
        phone: '+91 98450 11220',
        location: 'Mandya, Karnataka',
        notes: 'Single wholesale source (25 kg standard bags; wastage credited at salvage rate).',
        createdAt: '2026-10-01T08:00:00Z',
      },
      {
        id: 'cli-1',
        name: 'Annapurna Traders',
        type: PartyType.CLIENT,
        phone: '+91 98801 44510',
        location: 'Yeshwanthpur, Bengaluru',
        notes: 'High-volume distributor, settles via bank transfer.',
        createdAt: '2026-10-01T08:10:00Z',
      },
      {
        id: 'cli-2',
        name: 'Sri Lakshmi Stores',
        type: PartyType.CLIENT,
        phone: '+91 99002 77321',
        location: 'Jayanagar, Bengaluru',
        notes: 'Regular retail buyer.',
        createdAt: '2026-10-01T08:15:00Z',
      },
      {
        id: 'cli-3',
        name: 'Metro Fresh Mart',
        type: PartyType.CLIENT,
        phone: '+91 97411 60982',
        location: 'Indiranagar, Bengaluru',
        notes: 'Prefers full payment on dispatch.',
        createdAt: '2026-10-01T08:20:00Z',
      },
      {
        id: 'cli-4',
        name: 'Deccan Super Bazaar',
        type: PartyType.CLIENT,
        phone: '+91 96115 33804',
        location: 'Koramangala, Bengaluru',
        notes: 'Partial settlement account.',
        createdAt: '2026-10-01T08:25:00Z',
      },
    ];

    // 120 total bags purchased across Oct, Nov, Dec 2026 across all 4 product types
    const inventoryEntries: InventoryEntry[] = [
      {
        id: 'inv-1',
        date: '2026-10-05',
        monthKey: '2026-10',
        sourceId: 'src-1',
        productType: ProductType.RASI,
        bags: 25, // 625 kg
        ratePerKgPaise: 4800, // ₹48.00/kg
        totalAmountPaise: 3_000_000, // ₹30,000.00
        paymentMode: PaymentMode.FULL_PAYMENT,
        paidAmountPaise: 3_000_000,
        balanceDuePaise: 0,
        notes: 'October opening Rasi batch (Lot #KM-101)',
        createdAt: '2026-10-05T09:00:00Z',
      },
      {
        id: 'inv-4',
        date: '2026-10-14',
        monthKey: '2026-10',
        sourceId: 'src-1',
        productType: ProductType.MEDIUM,
        bags: 15, // 375 kg
        ratePerKgPaise: 4800, // ₹48.00/kg
        totalAmountPaise: 1_800_000, // ₹18,000.00
        paymentMode: PaymentMode.FULL_PAYMENT,
        paidAmountPaise: 1_800_000,
        balanceDuePaise: 0,
        notes: 'October Medium batch (Lot #KM-105)',
        createdAt: '2026-10-14T10:00:00Z',
      },
      {
        id: 'inv-2',
        date: '2026-11-08',
        monthKey: '2026-11',
        sourceId: 'src-1',
        productType: ProductType.RASI,
        bags: 30, // 750 kg
        ratePerKgPaise: 5000, // ₹50.00/kg
        totalAmountPaise: 3_750_000, // ₹37,500.00
        paymentMode: PaymentMode.PARTIAL_PAYMENT,
        paidAmountPaise: 2_500_000,
        balanceDuePaise: 1_250_000,
        notes: 'November Rasi replenishment (Lot #KM-114)',
        createdAt: '2026-11-08T09:30:00Z',
      },
      {
        id: 'inv-5',
        date: '2026-11-15',
        monthKey: '2026-11',
        sourceId: 'src-1',
        productType: ProductType.BEST_RASI,
        bags: 20, // 500 kg
        ratePerKgPaise: 5000, // ₹50.00/kg
        totalAmountPaise: 2_500_000, // ₹25,000.00
        paymentMode: PaymentMode.PARTIAL_PAYMENT,
        paidAmountPaise: 2_000_000,
        balanceDuePaise: 500_000,
        notes: 'November Best Rasi stock (Lot #KM-118)',
        createdAt: '2026-11-15T11:00:00Z',
      },
      {
        id: 'inv-3',
        date: '2026-12-02',
        monthKey: '2026-12',
        sourceId: 'src-1',
        productType: ProductType.SANNA_MEDIUM,
        bags: 30, // 750 kg
        ratePerKgPaise: 5200, // ₹52.00/kg
        totalAmountPaise: 3_900_000, // ₹39,000.00
        paymentMode: PaymentMode.PARTIAL_PAYMENT,
        paidAmountPaise: 2_000_000, // ₹20,000.00
        balanceDuePaise: 1_900_000, // ₹19,000.00
        notes: 'December Sanna Medium winter stock (Lot #KM-121)',
        createdAt: '2026-12-02T10:00:00Z',
      },
    ];

    // 79 total bags ordered -> 41 bags (1,025 kg) remaining on hand
    const clientOrders: ClientOrder[] = [
      {
        id: 'ord-1',
        date: '2026-10-12',
        monthKey: '2026-10',
        clientId: 'cli-1',
        productType: ProductType.RASI,
        bags: 18,
        originalBags: 18,
        ratePerKgPaise: 5600, // ₹56.00/kg
        totalAmountPaise: 2_520_000, // ₹25,200.00
        paymentMode: PaymentMode.FULL_PAYMENT,
        paidAmountPaise: 2_520_000,
        balanceDuePaise: 0,
        overpaymentPaise: 0,
        notes: 'Full NEFT clearance on delivery',
        createdAt: '2026-10-12T11:00:00Z',
      },
      {
        id: 'ord-2',
        date: '2026-10-22',
        monthKey: '2026-10',
        clientId: 'cli-2',
        productType: ProductType.MEDIUM,
        bags: 12,
        originalBags: 12,
        ratePerKgPaise: 5500, // ₹55.00/kg
        totalAmountPaise: 1_650_000, // ₹16,500.00
        paymentMode: PaymentMode.PARTIAL_PAYMENT,
        paidAmountPaise: 1_000_000, // ₹10,000.00
        balanceDuePaise: 650_000, // ₹6,500.00
        overpaymentPaise: 0,
        notes: 'Balance scheduled after festive cycle',
        createdAt: '2026-10-22T14:00:00Z',
      },
      {
        id: 'ord-3',
        date: '2026-11-11',
        monthKey: '2026-11',
        clientId: 'cli-3',
        productType: ProductType.RASI,
        bags: 20,
        originalBags: 20,
        ratePerKgPaise: 5800, // ₹58.00/kg
        totalAmountPaise: 2_900_000, // ₹29,000.00
        paymentMode: PaymentMode.FULL_PAYMENT,
        paidAmountPaise: 2_900_000,
        balanceDuePaise: 0,
        overpaymentPaise: 0,
        notes: 'Morning dispatch, full UPI settlement',
        createdAt: '2026-11-11T09:15:00Z',
      },
      {
        id: 'ord-4',
        date: '2026-11-19',
        monthKey: '2026-11',
        clientId: 'cli-4',
        productType: ProductType.BEST_RASI,
        bags: 15,
        originalBags: 15,
        ratePerKgPaise: 5750, // ₹57.50/kg
        totalAmountPaise: 2_156_250, // ₹21,562.50
        paymentMode: PaymentMode.PARTIAL_PAYMENT,
        paidAmountPaise: 1_200_000, // ₹12,000.00
        balanceDuePaise: 956_250, // ₹9,562.50
        overpaymentPaise: 0,
        notes: 'Partial advance received',
        createdAt: '2026-11-19T16:20:00Z',
      },
      {
        id: 'ord-5',
        date: '2026-12-04',
        monthKey: '2026-12',
        clientId: 'cli-1',
        productType: ProductType.SANNA_MEDIUM,
        bags: 10,
        originalBags: 10,
        ratePerKgPaise: 6000, // ₹60.00/kg
        totalAmountPaise: 1_500_000, // ₹15,000.00
        paymentMode: PaymentMode.PARTIAL_PAYMENT,
        paidAmountPaise: 800_000, // ₹8,000.00
        balanceDuePaise: 700_000, // ₹7,000.00
        overpaymentPaise: 0,
        notes: 'December first slot',
        createdAt: '2026-12-04T11:45:00Z',
      },
      {
        id: 'ord-6',
        date: '2026-12-09',
        monthKey: '2026-12',
        clientId: 'cli-2',
        productType: ProductType.SANNA_MEDIUM,
        bags: 4, // Ready to test editing down 4 -> 1 bag!
        originalBags: 4,
        ratePerKgPaise: 6000, // ₹60.00/kg
        totalAmountPaise: 600_000, // ₹6,000.00
        paymentMode: PaymentMode.FULL_PAYMENT,
        paidAmountPaise: 600_000,
        balanceDuePaise: 0,
        overpaymentPaise: 0,
        notes: '4-bag order (ready to test edit-return down to 1 bag)',
        createdAt: '2026-12-09T13:10:00Z',
      },
    ];

    const paymentRecords: PaymentRecord[] = [
      {
        id: 'pay-1',
        date: '2026-10-05',
        monthKey: '2026-10',
        targetType: 'INVENTORY',
        targetId: 'inv-1',
        partyId: 'src-1',
        amountPaise: 3_000_000,
        notes: 'Full payment for Lot #KM-101',
        createdAt: '2026-10-05T09:05:00Z',
      },
      {
        id: 'pay-11',
        date: '2026-10-14',
        monthKey: '2026-10',
        targetType: 'INVENTORY',
        targetId: 'inv-4',
        partyId: 'src-1',
        amountPaise: 1_800_000,
        notes: 'Full payment for Lot #KM-105',
        createdAt: '2026-10-14T10:05:00Z',
      },
      {
        id: 'pay-2',
        date: '2026-11-08',
        monthKey: '2026-11',
        targetType: 'INVENTORY',
        targetId: 'inv-2',
        partyId: 'src-1',
        amountPaise: 1_500_000,
        notes: 'Initial partial transfer for Lot #KM-114',
        createdAt: '2026-11-08T09:35:00Z',
      },
      {
        id: 'pay-3',
        date: '2026-11-21',
        monthKey: '2026-11',
        targetType: 'INVENTORY',
        targetId: 'inv-2',
        partyId: 'src-1',
        amountPaise: 1_000_000,
        notes: 'Follow-up installment for Lot #KM-114',
        createdAt: '2026-11-21T15:00:00Z',
      },
      {
        id: 'pay-12',
        date: '2026-11-15',
        monthKey: '2026-11',
        targetType: 'INVENTORY',
        targetId: 'inv-5',
        partyId: 'src-1',
        amountPaise: 2_000_000,
        notes: 'Partial transfer for Lot #KM-118',
        createdAt: '2026-11-15T11:05:00Z',
      },
      {
        id: 'pay-4',
        date: '2026-12-02',
        monthKey: '2026-12',
        targetType: 'INVENTORY',
        targetId: 'inv-3',
        partyId: 'src-1',
        amountPaise: 2_000_000,
        notes: 'Initial partial transfer for Lot #KM-121',
        createdAt: '2026-12-02T10:05:00Z',
      },
      {
        id: 'pay-5',
        date: '2026-10-12',
        monthKey: '2026-10',
        targetType: 'ORDER',
        targetId: 'ord-1',
        partyId: 'cli-1',
        amountPaise: 2_520_000,
        notes: 'Full payment',
        createdAt: '2026-10-12T11:05:00Z',
      },
      {
        id: 'pay-6',
        date: '2026-10-22',
        monthKey: '2026-10',
        targetType: 'ORDER',
        targetId: 'ord-2',
        partyId: 'cli-2',
        amountPaise: 1_000_000,
        notes: 'Partial cash + UPI',
        createdAt: '2026-10-22T14:05:00Z',
      },
      {
        id: 'pay-7',
        date: '2026-11-11',
        monthKey: '2026-11',
        targetType: 'ORDER',
        targetId: 'ord-3',
        partyId: 'cli-3',
        amountPaise: 2_900_000,
        notes: 'Full UPI settlement',
        createdAt: '2026-11-11T09:20:00Z',
      },
      {
        id: 'pay-8',
        date: '2026-11-19',
        monthKey: '2026-11',
        targetType: 'ORDER',
        targetId: 'ord-4',
        partyId: 'cli-4',
        amountPaise: 1_200_000,
        notes: 'Initial advance',
        createdAt: '2026-11-19T16:25:00Z',
      },
      {
        id: 'pay-9',
        date: '2026-12-04',
        monthKey: '2026-12',
        targetType: 'ORDER',
        targetId: 'ord-5',
        partyId: 'cli-1',
        amountPaise: 800_000,
        notes: 'Initial partial settlement',
        createdAt: '2026-12-04T11:50:00Z',
      },
      {
        id: 'pay-10',
        date: '2026-12-09',
        monthKey: '2026-12',
        targetType: 'ORDER',
        targetId: 'ord-6',
        partyId: 'cli-2',
        amountPaise: 600_000,
        notes: 'Full payment for 4-bag order',
        createdAt: '2026-12-09T13:15:00Z',
      },
    ];

    const wastageEntries: WastageEntry[] = [
      {
        id: 'wst-1',
        date: '2026-10-26',
        monthKey: '2026-10',
        clientId: 'cli-1',
        productType: ProductType.RASI,
        orderId: 'ord-1',
        wastageGrams: 18_500, // 18.5 kg
        status: WastageStatus.DEDUCTED,
        sourceSaleRatePerKgPaise: 2400, // ₹24.00/kg
        deductionAmountPaise: 44_400, // ₹444.00
        settledDate: '2026-10-30',
        notes: 'Transit moisture & torn outer sack spillage returned to source',
        createdAt: '2026-10-26T15:00:00Z',
      },
      {
        id: 'wst-2',
        date: '2026-10-28',
        monthKey: '2026-10',
        clientId: 'cli-2',
        productType: ProductType.MEDIUM,
        orderId: 'ord-2',
        wastageGrams: 12_000, // 12.0 kg
        status: WastageStatus.DEDUCTED,
        sourceSaleRatePerKgPaise: 2200, // ₹22.00/kg
        deductionAmountPaise: 26_400, // ₹264.00
        settledDate: '2026-10-30',
        notes: 'Broken grain sweepings sent back to Kaveri Agro Mills',
        createdAt: '2026-10-28T17:00:00Z',
      },
      {
        id: 'wst-3',
        date: '2026-11-24',
        monthKey: '2026-11',
        clientId: 'cli-3',
        productType: ProductType.RASI,
        orderId: 'ord-3',
        wastageGrams: 24_250, // 24.25 kg
        status: WastageStatus.DEDUCTED,
        sourceSaleRatePerKgPaise: 2500, // ₹25.00/kg
        deductionAmountPaise: 60_625, // ₹606.25
        settledDate: '2026-11-29',
        notes: 'Damaged bottom-pallet stock resold by source',
        createdAt: '2026-11-24T12:30:00Z',
      },
      {
        id: 'wst-4',
        date: '2026-11-27',
        monthKey: '2026-11',
        clientId: 'cli-4',
        productType: ProductType.BEST_RASI,
        orderId: 'ord-4',
        wastageGrams: 15_500, // 15.5 kg
        status: WastageStatus.PENDING_SOURCE_RATE,
        sourceSaleRatePerKgPaise: null,
        deductionAmountPaise: 0,
        notes: 'Awaiting source salvage sale rate confirmation',
        createdAt: '2026-11-27T16:10:00Z',
      },
      {
        id: 'wst-5',
        date: '2026-12-07',
        monthKey: '2026-12',
        clientId: 'cli-1',
        productType: ProductType.SANNA_MEDIUM,
        orderId: 'ord-5',
        wastageGrams: 14_750, // 14.75 kg
        status: WastageStatus.PENDING_SOURCE_RATE,
        sourceSaleRatePerKgPaise: null,
        deductionAmountPaise: 0,
        notes: 'Spoiled stock collected from Yeshwanthpur godown',
        createdAt: '2026-12-07T14:20:00Z',
      },
      {
        id: 'wst-6',
        date: '2026-12-10',
        monthKey: '2026-12',
        clientId: 'cli-2',
        productType: ProductType.SANNA_MEDIUM,
        orderId: 'ord-6',
        wastageGrams: 9_000, // 9.0 kg
        status: WastageStatus.PENDING_SOURCE_RATE,
        sourceSaleRatePerKgPaise: null,
        deductionAmountPaise: 0,
        notes: 'Returned broken lot pending source rate entry',
        createdAt: '2026-12-10T11:00:00Z',
      },
    ];

    const expenseEntries: ExpenseEntry[] = [
      {
        id: 'exp-1',
        date: '2026-12-08',
        monthKey: '2026-12',
        category: ExpenseCategory.PETROL,
        amountPaise: 120_000, // ₹1,200.00
        createdAt: '2026-12-08T10:00:00Z',
      },
      {
        id: 'exp-2',
        date: '2026-12-10',
        monthKey: '2026-12',
        category: ExpenseCategory.LABOUR,
        amountPaise: 85_000, // ₹850.00
        createdAt: '2026-12-10T17:30:00Z',
      },
      {
        id: 'exp-3',
        date: '2026-12-12',
        monthKey: '2026-12',
        category: ExpenseCategory.MISCELLANEOUS,
        amountPaise: 35_000, // ₹350.00
        createdAt: '2026-12-12T14:15:00Z',
      },
    ];

    return {
      parties,
      inventoryEntries,
      clientOrders,
      paymentRecords,
      wastageEntries,
      expenseEntries,
    };
  }
}
