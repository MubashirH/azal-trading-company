import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { buildLedgerSeedData } from '../data/ledger-seed.data';
import { FirebaseAuthService } from './firebase-auth.service';
import { FIREBASE_RUNTIME_ENABLED } from './firebase.client';
import { FirestoreLedgerService, FirestoreLedgerSnapshot } from './firestore-ledger.service';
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
  formatInr,
  getTodayIsoDate,
} from '../utils/ledger-math.util';

export const LEDGER_STORAGE_KEY = 'mudabbir-ledger-state-v1';

interface PersistedLedgerState {
  version: 1;
  idCounter: number;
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
  private readonly firebaseEnabled: boolean;
  private readonly auth: FirebaseAuthService | null;
  private readonly firestoreLedger: FirestoreLedgerService | null;
  private cloudHydratedUid: string | null = null;
  private idCounter = 100;

  readonly activeTab = signal<LedgerTab>('dashboard');
  readonly selectedMonth = signal<string>('ALL');
  readonly orderDateFilter = signal<string>('');
  readonly orderProductFilter = signal<string>('ALL');
  readonly createOrderModalOpen = signal<boolean>(false);
  readonly addInventoryModalOpen = signal<boolean>(false);
  readonly pendingCollectionClientId = signal<string | null>(null);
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
    let enabled = false;
    let authSvc: FirebaseAuthService | null = null;
    let fsSvc: FirestoreLedgerService | null = null;
    try {
      enabled = inject(FIREBASE_RUNTIME_ENABLED);
      if (enabled) {
        authSvc = inject(FirebaseAuthService);
        fsSvc = inject(FirestoreLedgerService);
      }
    } catch {
      enabled = false;
    }

    this.firebaseEnabled = enabled;
    this.auth = authSvc;
    this.firestoreLedger = fsSvc;

    if (!this.firebaseEnabled) {
      this.hydrateFromStorage();
      return;
    }

    effect(() => {
      const authenticated = this.auth?.isAuthenticated() ?? false;
      const uid = this.auth?.userUid() ?? null;

      if (authenticated && uid) {
        if (this.cloudHydratedUid !== uid) {
          this.cloudHydratedUid = uid;
          void this.hydrateFromFirestore(uid);
        }
      } else if (this.cloudHydratedUid !== null) {
        this.cloudHydratedUid = null;
        this.firestoreLedger?.resetCache();
        this.clearInMemoryState();
      }
    });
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
    const activeOrderIds = new Set(this.clientOrders().map((o) => o.id));
    const list = this.paymentRecords().filter(
      (p) =>
        p.targetType === 'ORDER' &&
        activeOrderIds.has(p.targetId) &&
        (month === 'ALL' || p.monthKey === month),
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
      [ProductType.GOLI]: 0,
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
      [ProductType.GOLI]: 0,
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

  /**
   * FIFO purchase cost (in integer paise) of remaining stock bags on hand per product.
   * Oldest purchased bags are consumed first, so remaining bags reflect the most recent
   * purchase batches for each product.
   */
  readonly remainingStockCostByProduct = computed<Record<ProductType, number>>(() => {
    const stockByProduct = this.stockBagsByProduct();
    const entries = this.inventoryEntries();
    const costs: Record<ProductType, number> = {
      [ProductType.RASI]: 0,
      [ProductType.SANNA_MEDIUM]: 0,
      [ProductType.MEDIUM]: 0,
      [ProductType.BEST_RASI]: 0,
      [ProductType.GOLI]: 0,
    };

    for (const productType of PRODUCT_TYPES) {
      let remainingBags = Math.max(0, stockByProduct[productType] ?? 0);
      if (remainingBags === 0) {
        costs[productType] = 0;
        continue;
      }

      const productBatchesNewestFirst = entries
        .filter((e) => e.productType === productType && e.bags > 0)
        .sort((a, b) => {
          const dateDiff = b.date.localeCompare(a.date);
          if (dateDiff !== 0) return dateDiff;
          const createdDiff = b.createdAt.localeCompare(a.createdAt);
          if (createdDiff !== 0) return createdDiff;
          return b.id.localeCompare(a.id);
        });

      let costPaise = 0;
      for (const batch of productBatchesNewestFirst) {
        if (remainingBags <= 0) break;
        const takeBags = Math.min(remainingBags, batch.bags);
        costPaise += calculateBagTotalPaise(takeBags, batch.ratePerKgPaise);
        remainingBags -= takeBags;
      }

      costs[productType] = costPaise;
    }

    return costs;
  });

  readonly remainingStockCostPaise = computed<number>(() => {
    const byProduct = this.remainingStockCostByProduct();
    return PRODUCT_TYPES.reduce((sum, pt) => sum + (byProduct[pt] ?? 0), 0);
  });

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

  readonly netInventoryCostPaise = computed<number>(
    () => this.totalInventoryCostPaise() - this.totalWastageDeductionsPaise(),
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

  readonly periodNetInventoryCostPaise = computed<number>(
    () => this.periodInventoryCostPaise() - this.periodWastageDeductionPaise(),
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
        const orderIdSet = new Set(clientOrders.map((o) => o.id));
        const linkedClientWastage = this.wastageEntries().filter(
          (w) =>
            w.clientId === client.id &&
            !!w.orderId &&
            orderIdSet.has(w.orderId) &&
            (w.clientDeductionAmountPaise ?? 0) > 0,
        );
        const wastageDeductedGrams = linkedClientWastage.reduce(
          (s, w) => s + w.wastageGrams,
          0,
        );

        const bagsOrdered = clientOrders.reduce((s, o) => s + o.bags, 0);
        const wastageDeductionPaise = clientOrders.reduce(
          (s, o) => s + (o.wastageDeductionPaise ?? 0),
          0,
        );
        const clientWastageRatePerKgPaise =
          wastageDeductionPaise > 0 && wastageDeductedGrams > 0
            ? Math.round((wastageDeductionPaise * 1000) / wastageDeductedGrams)
            : null;
        const revenuePaise = clientOrders.reduce((s, o) => s + o.totalAmountPaise, 0);
        const grossRevenuePaise = revenuePaise + wastageDeductionPaise;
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
          grossRevenuePaise,
          wastageDeductionPaise,
          wastageDeductedGrams,
          clientWastageRatePerKgPaise,
          revenuePaise,
          paidPaise,
          balanceDuePaise,
          overpaymentPaise,
          wastageGrams,
          revenueSharePct,
          collectionPct,
        };
      })
      .filter((row) => row.orderCount > 0)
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
    const found = this.partyMap().get(partyId)?.name;
    if (found) return found;
    return partyId === 'src-1' ? 'Single Source' : 'Unknown Party';
  }

  getPaymentsForTarget(targetType: 'INVENTORY' | 'ORDER', targetId: string): PaymentRecord[] {
    return this.paymentRecords()
      .filter((p) => p.targetType === targetType && p.targetId === targetId)
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  getPaymentsForTargets(targetType: 'INVENTORY' | 'ORDER', targetIds: string[]): PaymentRecord[] {
    const idSet = new Set(targetIds);
    return this.paymentRecords()
      .filter((p) => p.targetType === targetType && idSet.has(p.targetId))
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  getOrderPaymentsForClient(clientId: string): PaymentRecord[] {
    const activeOrderIds = new Set(this.clientOrders().map((o) => o.id));
    return this.paymentRecords()
      .filter(
        (p) =>
          p.targetType === 'ORDER' && p.partyId === clientId && activeOrderIds.has(p.targetId),
      )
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

  openCollectionForClient(clientId: string): void {
    this.pendingCollectionClientId.set(clientId);
    this.activeTab.set('collection');
  }

  clearPendingCollectionClient(): void {
    this.pendingCollectionClientId.set(null);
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

    this.persistState();
    this.showToast(`Added ${bags} bags (${productType}) to inventory.`);
    return { ok: true, data: newEntry };
  }

  addInventoryEntriesBatch(input: {
    date: string;
    sourceId: string;
    items: { productType: ProductType; bags: number; ratePerKgPaise: number }[];
    paymentMode: PaymentMode;
    paidAmountPaise: number;
    notes?: string;
  }): ActionResult<InventoryEntry[]> {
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

    for (const item of activeItems) {
      if (item.ratePerKgPaise <= 0) {
        return {
          ok: false,
          error: `Rate per kg for ${item.productType} must be greater than ₹0.00.`,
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

    const createdEntries: InventoryEntry[] = [];
    const createdPayments: PaymentRecord[] = [];

    for (let i = 0; i < activeItems.length; i += 1) {
      const item = activeItems[i];
      const totalAmountPaise = lineTotals[i];
      const linePaid =
        input.paymentMode === PaymentMode.FULL_PAYMENT
          ? totalAmountPaise
          : Math.min(remainingPaid, totalAmountPaise);
      remainingPaid -= linePaid;

      const id = this.nextId('inv');
      const newEntry: InventoryEntry = {
        id,
        date: input.date,
        monthKey,
        sourceId: input.sourceId,
        productType: item.productType,
        bags: item.bags,
        ratePerKgPaise: item.ratePerKgPaise,
        totalAmountPaise,
        paymentMode: input.paymentMode,
        paidAmountPaise: linePaid,
        balanceDuePaise: Math.max(0, totalAmountPaise - linePaid),
        notes: input.notes?.trim() || undefined,
        createdAt: now,
      };
      createdEntries.push(newEntry);

      if (linePaid > 0) {
        createdPayments.push({
          id: this.nextId('pay'),
          date: input.date,
          monthKey,
          targetType: 'INVENTORY',
          targetId: id,
          partyId: input.sourceId,
          amountPaise: linePaid,
          notes:
            input.paymentMode === PaymentMode.FULL_PAYMENT
              ? 'Full settlement at stock receipt'
              : 'Initial partial payment at stock receipt',
          createdAt: now,
        });
      }
    }

    this.inventoryEntries.update((list) => [...createdEntries, ...list]);
    if (createdPayments.length > 0) {
      this.paymentRecords.update((list) => [...createdPayments, ...list]);
    }

    const totalBags = activeItems.reduce((sum, i) => sum + i.bags, 0);
    const summaryLabel =
      createdEntries.length === 1
        ? `Added ${totalBags} bags (${createdEntries[0].productType}) to inventory.`
        : `Added ${createdEntries.length} product stock lines (${totalBags} bags • ${bagsToKg(totalBags)} kg).`;
    this.persistState();
    this.showToast(summaryLabel);
    return { ok: true, data: createdEntries };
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
    this.persistState();

    this.showToast('Recorded follow-up payment to source.');
    return { ok: true };
  }

  recordInventoryGroupPayment(input: {
    entryIds: string[];
    date: string;
    amountPaise: number;
    notes?: string;
  }): ActionResult {
    const idSet = new Set(input.entryIds);
    const openEntries = this.inventoryEntries()
      .filter((e) => idSet.has(e.id) && e.balanceDuePaise > 0)
      .sort(
        (a, b) =>
          PRODUCT_TYPES.indexOf(a.productType) - PRODUCT_TYPES.indexOf(b.productType) ||
          a.id.localeCompare(b.id),
      );

    if (openEntries.length === 0) {
      return { ok: false, error: 'No open balance remaining on this inventory batch.' };
    }

    const amountPaise = Math.trunc(input.amountPaise);
    if (amountPaise <= 0) {
      return { ok: false, error: 'Payment amount must be greater than ₹0.00.' };
    }

    const totalOpenDue = openEntries.reduce((sum, e) => sum + e.balanceDuePaise, 0);
    if (amountPaise > totalOpenDue) {
      return { ok: false, error: 'Payment exceeds remaining batch balance due.' };
    }

    let remaining = amountPaise;
    const allocations = new Map<string, number>();
    for (const entry of openEntries) {
      if (remaining <= 0) break;
      const alloc = Math.min(remaining, entry.balanceDuePaise);
      allocations.set(entry.id, alloc);
      remaining -= alloc;
    }

    this.inventoryEntries.update((list) =>
      list.map((e) => {
        const alloc = allocations.get(e.id);
        if (!alloc) return e;
        const newPaid = e.paidAmountPaise + alloc;
        return {
          ...e,
          paidAmountPaise: newPaid,
          balanceDuePaise: Math.max(0, e.totalAmountPaise - newPaid),
        };
      }),
    );

    const monthKey = dateToMonthKey(input.date);
    const now = new Date().toISOString();
    const newPayments: PaymentRecord[] = [];
    for (const [targetId, alloc] of allocations.entries()) {
      const entry = openEntries.find((e) => e.id === targetId)!;
      newPayments.push({
        id: this.nextId('pay'),
        date: input.date,
        monthKey,
        targetType: 'INVENTORY',
        targetId,
        partyId: entry.sourceId,
        amountPaise: alloc,
        notes: input.notes?.trim() || 'Follow-up source payment',
        createdAt: now,
      });
    }

    this.paymentRecords.update((list) => [...newPayments, ...list]);
    this.persistState();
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
    this.persistState();

    this.showToast(
      `Deleted inventory batch (${entry.bags} bags • ${bagsToKg(entry.bags)} kg).`,
      'info',
    );
    return { ok: true };
  }

  deleteInventoryGroup(entryIds: string[]): ActionResult {
    const idSet = new Set(entryIds);
    const matching = this.inventoryEntries().filter((e) => idSet.has(e.id));
    if (matching.length === 0) {
      return { ok: false, error: 'Inventory batch not found.' };
    }

    const totalBags = matching.reduce((sum, e) => sum + e.bags, 0);
    this.inventoryEntries.update((list) => list.filter((e) => !idSet.has(e.id)));
    this.paymentRecords.update((list) =>
      list.filter((p) => !(p.targetType === 'INVENTORY' && idSet.has(p.targetId))),
    );
    this.persistState();

    this.showToast(
      `Deleted inventory batch (${totalBags} ${totalBags === 1 ? 'bag' : 'bags'} • ${bagsToKg(totalBags)} kg).`,
      'info',
    );
    return { ok: true };
  }

  getMinAllowedInventoryBags(entryIds: string[], productType: ProductType): number {
    const idSet = new Set(entryIds);
    const existingBatchBags = this.inventoryEntries()
      .filter((e) => idSet.has(e.id) && e.productType === productType)
      .reduce((sum, e) => sum + e.bags, 0);
    const currentStock = this.getProductStockBags(productType);
    return Math.max(0, existingBatchBags - currentStock);
  }

  editInventoryGroup(input: {
    entryIds: string[];
    date: string;
    items: { productType: ProductType; bags: number; ratePerKgPaise: number }[];
    notes?: string;
  }): ActionResult<InventoryEntry[]> {
    const oldIdSet = new Set(input.entryIds);
    const existingEntries = this.inventoryEntries().filter((e) => oldIdSet.has(e.id));
    if (existingEntries.length === 0) {
      return { ok: false, error: 'Inventory batch not found.' };
    }

    const activeItems = input.items
      .map((item) => ({
        productType: item.productType,
        bags: Math.trunc(item.bags || 0),
        ratePerKgPaise: Math.trunc(item.ratePerKgPaise || 0),
      }))
      .filter((item) => item.bags > 0);

    if (activeItems.length === 0) {
      return {
        ok: false,
        error: 'Inventory batch must keep at least 1 bag across its products.',
      };
    }

    for (const item of activeItems) {
      if (item.ratePerKgPaise <= 0) {
        return {
          ok: false,
          error: `Rate per kg for ${item.productType} must be greater than ₹0.00.`,
        };
      }
    }

    // Validate resulting stock per product does not go negative
    const newBagsByProduct = new Map<ProductType, number>();
    for (const item of activeItems) {
      newBagsByProduct.set(
        item.productType,
        (newBagsByProduct.get(item.productType) ?? 0) + item.bags,
      );
    }

    for (const pt of PRODUCT_TYPES) {
      const minRequired = this.getMinAllowedInventoryBags(input.entryIds, pt);
      const proposedBags = newBagsByProduct.get(pt) ?? 0;
      if (proposedBags < minRequired) {
        return {
          ok: false,
          error: `Cannot reduce ${pt} below ${minRequired} ${minRequired === 1 ? 'bag' : 'bags'} (already allocated to client orders).`,
        };
      }
    }

    const lineTotals = activeItems.map((item) =>
      calculateBagTotalPaise(item.bags, item.ratePerKgPaise),
    );
    const newGrandTotalPaise = lineTotals.reduce((sum, t) => sum + t, 0);
    const previousPaidPaise = existingEntries.reduce((sum, e) => sum + e.paidAmountPaise, 0);
    const effectivePaidPaise = Math.min(previousPaidPaise, newGrandTotalPaise);
    const excessPaidPaise = Math.max(0, previousPaidPaise - newGrandTotalPaise);

    const monthKey = dateToMonthKey(input.date);
    const sourceId = existingEntries[0].sourceId;
    const now = new Date().toISOString();
    const existingByProduct = new Map<ProductType, InventoryEntry[]>();
    for (const e of existingEntries) {
      const list = existingByProduct.get(e.productType) ?? [];
      list.push(e);
      existingByProduct.set(e.productType, list);
    }

    let remainingPaid = effectivePaidPaise;
    const paymentMode =
      effectivePaidPaise >= newGrandTotalPaise
        ? PaymentMode.FULL_PAYMENT
        : PaymentMode.PARTIAL_PAYMENT;

    const updatedEntries: InventoryEntry[] = activeItems.map((item, idx) => {
      const reused = existingByProduct.get(item.productType)?.shift();
      const totalAmountPaise = lineTotals[idx];
      const linePaid = Math.min(remainingPaid, totalAmountPaise);
      remainingPaid -= linePaid;

      return {
        id: reused?.id ?? this.nextId('inv'),
        date: input.date,
        monthKey,
        sourceId,
        productType: item.productType,
        bags: item.bags,
        ratePerKgPaise: item.ratePerKgPaise,
        totalAmountPaise,
        paymentMode,
        paidAmountPaise: linePaid,
        balanceDuePaise: Math.max(0, totalAmountPaise - linePaid),
        notes: input.notes?.trim() || undefined,
        createdAt: reused?.createdAt ?? now,
      };
    });

    const firstSurvivingId = updatedEntries[0].id;
    const survivingIdSet = new Set(updatedEntries.map((e) => e.id));

    this.inventoryEntries.update((list) => {
      const remaining = list.filter((e) => !oldIdSet.has(e.id));
      return [...updatedEntries, ...remaining];
    });

    // Re-point orphaned payments & trim excess paid if revised total dropped below prior paid
    this.paymentRecords.update((list) => {
      let toTrim = excessPaidPaise;
      const result: PaymentRecord[] = [];
      for (const p of list) {
        if (p.targetType !== 'INVENTORY' || !oldIdSet.has(p.targetId)) {
          result.push(p);
          continue;
        }
        const targetId = survivingIdSet.has(p.targetId) ? p.targetId : firstSurvivingId;
        if (toTrim > 0) {
          const reduction = Math.min(toTrim, p.amountPaise);
          toTrim -= reduction;
          const remainingAmount = p.amountPaise - reduction;
          if (remainingAmount > 0) {
            result.push({ ...p, targetId, amountPaise: remainingAmount });
          }
        } else {
          result.push({ ...p, targetId });
        }
      }
      return result;
    });

    this.persistState();
    const totalBags = activeItems.reduce((sum, i) => sum + i.bags, 0);
    const paidAdjustNote =
      excessPaidPaise > 0 ? ' Paid amount adjusted to match revised total.' : '';
    this.showToast(
      `Updated inventory batch (${totalBags} ${totalBags === 1 ? 'bag' : 'bags'} • ${bagsToKg(totalBags)} kg).${paidAdjustNote}`,
      excessPaidPaise > 0 ? 'warning' : 'success',
    );
    return { ok: true, data: updatedEntries };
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

    this.persistState();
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
    this.persistState();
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
    this.persistState();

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
    this.persistState();

    this.showToast(
      `Deleted order for ${clientName} (${totalBags} ${totalBags === 1 ? 'bag' : 'bags'} restored to stock).`,
      'info',
    );
    return { ok: true };
  }

  previewOrderBagEdit(
    orderId: string,
    newBagsInput: number,
    newRatePerKgPaise?: number,
  ): BagEditPreview | null {
    const order = this.clientOrders().find((o) => o.id === orderId);
    if (!order) return null;

    const newBags = Math.max(0, Math.trunc(newBagsInput || 0));
    const effectiveRatePaise =
      newRatePerKgPaise !== undefined
        ? Math.max(0, Math.trunc(newRatePerKgPaise || 0))
        : order.ratePerKgPaise;
    const grossTotalPaise = calculateBagTotalPaise(newBags, effectiveRatePaise);
    const appliedWastagePaise = Math.min(order.wastageDeductionPaise ?? 0, grossTotalPaise);
    const newTotalAmountPaise = grossTotalPaise - appliedWastagePaise;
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
    newRatePerKgPaise?: number;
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

    const effectiveRatePaise =
      input.newRatePerKgPaise !== undefined
        ? Math.trunc(input.newRatePerKgPaise)
        : order.ratePerKgPaise;
    if (effectiveRatePaise <= 0) {
      return {
        ok: false,
        error: `Rate per kg for ${order.productType} must be greater than ₹0.00.`,
      };
    }

    const additionalBagsNeeded = newBags - order.bags;
    const availableForProduct = this.getProductStockBags(order.productType);
    if (additionalBagsNeeded > availableForProduct) {
      return {
        ok: false,
        error: `Cannot increase ${order.productType} order by ${additionalBagsNeeded} bags; only ${availableForProduct} bags available in stock.`,
      };
    }

    const preview = this.previewOrderBagEdit(order.id, newBags, effectiveRatePaise);
    if (!preview) {
      return { ok: false, error: 'Unable to calculate order adjustment.' };
    }

    const now = new Date().toISOString();
    const newGrossTotalPaise = calculateBagTotalPaise(newBags, effectiveRatePaise);
    const appliedWastagePaise = Math.min(order.wastageDeductionPaise ?? 0, newGrossTotalPaise);
    this.clientOrders.update((list) =>
      list.map((o) =>
        o.id === order.id
          ? {
              ...o,
              bags: newBags,
              ratePerKgPaise: effectiveRatePaise,
              wastageDeductionPaise: appliedWastagePaise > 0 ? appliedWastagePaise : undefined,
              totalAmountPaise: preview.newTotalAmountPaise,
              balanceDuePaise: preview.newBalanceDuePaise,
              overpaymentPaise: preview.overpaymentPaise,
              notes: input.notes?.trim() || o.notes,
              lastEditedAt: now,
            }
          : o,
      ),
    );

    this.persistState();
    const creditMsg =
      preview.overpaymentPaise > 0 ? ' Overpayment credit flagged on order.' : '';
    if (preview.bagsDelta > 0) {
      this.showToast(
        `Returned ${preview.bagsDelta} bag(s) to stock (${order.bags} → ${newBags}).${creditMsg}`,
        preview.overpaymentPaise > 0 ? 'warning' : 'success',
      );
    } else if (preview.bagsDelta < 0) {
      this.showToast(
        `Updated order bags (${order.bags} → ${newBags}).${creditMsg}`,
        preview.overpaymentPaise > 0 ? 'warning' : 'success',
      );
    } else if (effectiveRatePaise !== order.ratePerKgPaise) {
      this.showToast(
        `Updated order rate.${creditMsg}`,
        preview.overpaymentPaise > 0 ? 'warning' : 'success',
      );
    }

    return { ok: true, data: preview };
  }

  previewOrderGroupBagEdit(
    updates: { orderId: string; newBags: number; newRatePerKgPaise?: number }[],
  ): GroupBagEditPreview | null {
    if (updates.length === 0) return null;

    const orderMap = new Map(this.clientOrders().map((o) => [o.id, o]));
    const lines: GroupBagEditLinePreview[] = [];
    let totalPaidPaise = 0;
    let totalExistingWastagePaise = 0;

    for (const u of updates) {
      const order = orderMap.get(u.orderId);
      if (!order) return null;
      const newBags = Math.max(0, Math.trunc(u.newBags || 0));
      const effectiveRatePaise =
        u.newRatePerKgPaise !== undefined
          ? Math.max(0, Math.trunc(u.newRatePerKgPaise || 0))
          : order.ratePerKgPaise;
      const newTotalAmountPaise = calculateBagTotalPaise(newBags, effectiveRatePaise);
      totalPaidPaise += order.paidAmountPaise;
      totalExistingWastagePaise += order.wastageDeductionPaise ?? 0;
      lines.push({
        orderId: order.id,
        productType: order.productType,
        previousRatePerKgPaise: order.ratePerKgPaise,
        ratePerKgPaise: effectiveRatePaise,
        previousBags: order.bags,
        newBags,
        bagsDelta: order.bags - newBags,
        newTotalAmountPaise,
      });
    }

    const previousTotalBags = lines.reduce((sum, l) => sum + l.previousBags, 0);
    const newTotalBags = lines.reduce((sum, l) => sum + l.newBags, 0);
    const grossGrandTotalPaise = lines.reduce((sum, l) => sum + l.newTotalAmountPaise, 0);
    const appliedWastagePaise = Math.min(totalExistingWastagePaise, grossGrandTotalPaise);
    const newGrandTotalPaise = grossGrandTotalPaise - appliedWastagePaise;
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
    updates: { orderId: string; newBags: number; newRatePerKgPaise?: number }[];
    notes?: string;
  }): ActionResult<GroupBagEditPreview> {
    if (input.updates.length === 0) {
      return { ok: false, error: 'No order lines specified.' };
    }

    const orderMap = new Map(this.clientOrders().map((o) => [o.id, o]));
    const resolved: { order: ClientOrder; newBags: number; newRatePerKgPaise: number }[] = [];

    for (const u of input.updates) {
      const order = orderMap.get(u.orderId);
      if (!order) {
        return { ok: false, error: 'Order line not found.' };
      }
      if (!Number.isFinite(u.newBags) || !Number.isInteger(u.newBags) || u.newBags < 0) {
        return { ok: false, error: `Invalid bag count for ${order.productType}.` };
      }
      const newBags = Math.trunc(u.newBags);
      const effectiveRatePaise =
        u.newRatePerKgPaise !== undefined
          ? Math.trunc(u.newRatePerKgPaise)
          : order.ratePerKgPaise;
      if (newBags > 0 && effectiveRatePaise <= 0) {
        return {
          ok: false,
          error: `Rate per kg for ${order.productType} must be greater than ₹0.00.`,
        };
      }
      resolved.push({ order, newBags, newRatePerKgPaise: effectiveRatePaise });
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
      resolved.map((r) => ({
        orderId: r.order.id,
        newBags: r.newBags,
        newRatePerKgPaise: r.newRatePerKgPaise,
      })),
    );
    if (!preview) {
      return { ok: false, error: 'Unable to calculate order adjustment.' };
    }

    const surviving = resolved.filter((r) => r.newBags > 0);
    const removedIds = new Set(resolved.filter((r) => r.newBags === 0).map((r) => r.order.id));
    const firstSurvivingId = surviving[0].order.id;

    // Preserve group wastage deduction and re-allocate total group paid sequentially across surviving lines
    let remainingWastage = resolved.reduce((sum, r) => sum + (r.order.wastageDeductionPaise ?? 0), 0);
    let remainingPaid = preview.totalPaidPaise;
    const now = new Date().toISOString();
    const updatedById = new Map<string, ClientOrder>();

    surviving.forEach((item, idx) => {
      const grossLineTotal = calculateBagTotalPaise(item.newBags, item.newRatePerKgPaise);
      const lineWastage = Math.min(remainingWastage, grossLineTotal);
      remainingWastage -= lineWastage;
      const newTotal = grossLineTotal - lineWastage;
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
        ratePerKgPaise: item.newRatePerKgPaise,
        wastageDeductionPaise: lineWastage > 0 ? lineWastage : undefined,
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
        list.map((w) =>
          w.orderId && removedIds.has(w.orderId) ? { ...w, orderId: firstSurvivingId } : w,
        ),
      );
    }

    this.persistState();
    const creditMsg =
      preview.overpaymentPaise > 0 ? ' Overpayment credit flagged on order.' : '';
    if (preview.totalBagsDelta > 0) {
      this.showToast(
        `Returned ${preview.totalBagsDelta} bag(s) to stock (${preview.previousTotalBags} → ${preview.newTotalBags}).${creditMsg}`,
        preview.overpaymentPaise > 0 ? 'warning' : 'success',
      );
    } else if (preview.totalBagsDelta < 0) {
      this.showToast(
        `Updated order bags (${preview.previousTotalBags} → ${preview.newTotalBags}).${creditMsg}`,
        preview.overpaymentPaise > 0 ? 'warning' : 'success',
      );
    } else {
      this.showToast(
        `Updated order details.${creditMsg}`,
        preview.overpaymentPaise > 0 ? 'warning' : 'success',
      );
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
    this.persistState();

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
    this.persistState();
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
    clientRatePerKgPaise?: number | null;
    sourceSaleRatePerKgPaise?: number | null;
    notes?: string;
  }): ActionResult<WastageEntry> {
    const grams = Math.trunc(input.wastageGrams);
    if (grams <= 0) {
      return { ok: false, error: 'Wastage weight must be greater than 0 kg.' };
    }

    const rawClientRate =
      input.clientRatePerKgPaise !== undefined && input.clientRatePerKgPaise !== null
        ? Math.trunc(input.clientRatePerKgPaise)
        : 0;
    if (rawClientRate < 0) {
      return { ok: false, error: 'Client wastage rate per kg cannot be negative.' };
    }

    const rawSourceRate =
      input.sourceSaleRatePerKgPaise !== undefined && input.sourceSaleRatePerKgPaise !== null
        ? Math.trunc(input.sourceSaleRatePerKgPaise)
        : 0;
    if (rawSourceRate < 0) {
      return { ok: false, error: 'Source rate per kg cannot be negative.' };
    }

    const linkedOrder = input.orderId
      ? this.clientOrders().find((o) => o.id === input.orderId)
      : undefined;
    const clientRatePerKgPaise = rawClientRate > 0 ? rawClientRate : null;
    const calculatedClientDeductionPaise =
      clientRatePerKgPaise !== null
        ? calculateWastageDeductionPaise(grams, clientRatePerKgPaise)
        : 0;

    const sourceSaleRatePerKgPaise = rawSourceRate > 0 ? rawSourceRate : null;
    const sourceDeductionAmountPaise =
      sourceSaleRatePerKgPaise !== null
        ? calculateWastageDeductionPaise(grams, sourceSaleRatePerKgPaise)
        : 0;

    let appliedToOrderPaise = 0;
    let flaggedOverpayment = false;
    if (linkedOrder && calculatedClientDeductionPaise > 0) {
      const applied = this.applyWastageDeductionToOrderGroup(
        linkedOrder.clientId,
        linkedOrder.date,
        calculatedClientDeductionPaise,
      );
      appliedToOrderPaise = applied.appliedPaise;
      flaggedOverpayment = applied.overpaymentPaise > 0;
    }

    const productType = input.productType ?? linkedOrder?.productType;
    const monthKey = dateToMonthKey(input.date);
    const entry: WastageEntry = {
      id: this.nextId('wst'),
      date: input.date,
      monthKey: input.monthKey?.trim() || monthKey,
      clientId: input.clientId,
      productType,
      orderId: input.orderId?.trim() || undefined,
      wastageGrams: grams,
      clientRatePerKgPaise,
      clientDeductionAmountPaise: linkedOrder
        ? appliedToOrderPaise
        : calculatedClientDeductionPaise,
      status:
        sourceSaleRatePerKgPaise !== null
          ? WastageStatus.DEDUCTED
          : WastageStatus.PENDING_SOURCE_RATE,
      sourceSaleRatePerKgPaise,
      deductionAmountPaise: sourceDeductionAmountPaise,
      settledDate: sourceSaleRatePerKgPaise !== null ? input.date : undefined,
      notes: input.notes?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    this.wastageEntries.update((list) => [entry, ...list]);
    this.persistState();
    const parts: string[] = [];
    if (appliedToOrderPaise > 0) {
      parts.push(`order −${formatInr(appliedToOrderPaise)}`);
    }
    if (sourceDeductionAmountPaise > 0) {
      parts.push(`inventory −${formatInr(sourceDeductionAmountPaise)}`);
    }
    if (parts.length > 0) {
      const creditNote = flaggedOverpayment ? ' Overpayment credit flagged on order.' : '';
      this.showToast(
        `Logged ${(grams / 1000).toFixed(2)} kg wastage (${parts.join(', ')}).${creditNote}`,
        flaggedOverpayment ? 'warning' : 'success',
      );
    } else {
      this.showToast(`Logged ${(grams / 1000).toFixed(2)} kg wastage return (pending source rate).`);
    }
    return { ok: true, data: entry };
  }

  private applyWastageDeductionToOrderGroup(
    clientId: string,
    date: string,
    addedDeductionPaise: number,
  ): { appliedPaise: number; overpaymentPaise: number } {
    const groupLines = this.clientOrders().filter(
      (o) => o.clientId === clientId && o.date === date,
    );
    if (groupLines.length === 0 || addedDeductionPaise <= 0) {
      return { appliedPaise: 0, overpaymentPaise: 0 };
    }

    const existingWastage = groupLines.reduce((sum, o) => sum + (o.wastageDeductionPaise ?? 0), 0);
    const groupGross = groupLines.reduce(
      (sum, o) => sum + calculateBagTotalPaise(o.bags, o.ratePerKgPaise),
      0,
    );
    const remainingCapacity = Math.max(0, groupGross - existingWastage);
    const appliedPaise = Math.min(addedDeductionPaise, remainingCapacity);
    if (appliedPaise <= 0) {
      return { appliedPaise: 0, overpaymentPaise: 0 };
    }

    let remainingWastage = existingWastage + appliedPaise;
    let remainingPaid = groupLines.reduce((sum, o) => sum + o.paidAmountPaise, 0);
    const now = new Date().toISOString();
    const updatedById = new Map<string, ClientOrder>();
    let groupOverpaymentPaise = 0;

    groupLines.forEach((line, idx) => {
      const gross = calculateBagTotalPaise(line.bags, line.ratePerKgPaise);
      const lineWastage = Math.min(remainingWastage, gross);
      remainingWastage -= lineWastage;
      const newNetTotal = gross - lineWastage;

      let linePaid: number;
      let lineBalance: number;
      let lineOverpayment: number;

      if (idx < groupLines.length - 1) {
        linePaid = Math.min(remainingPaid, newNetTotal);
        remainingPaid -= linePaid;
        lineBalance = Math.max(0, newNetTotal - linePaid);
        lineOverpayment = 0;
      } else {
        linePaid = remainingPaid;
        remainingPaid = 0;
        lineBalance = Math.max(0, newNetTotal - linePaid);
        lineOverpayment = Math.max(0, linePaid - newNetTotal);
        groupOverpaymentPaise = lineOverpayment;
      }

      updatedById.set(line.id, {
        ...line,
        wastageDeductionPaise: lineWastage > 0 ? lineWastage : undefined,
        totalAmountPaise: newNetTotal,
        paidAmountPaise: linePaid,
        balanceDuePaise: lineBalance,
        overpaymentPaise: lineOverpayment,
        lastEditedAt: now,
      });
    });

    this.clientOrders.update((list) => list.map((o) => updatedById.get(o.id) ?? o));
    return { appliedPaise, overpaymentPaise: groupOverpaymentPaise };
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

    this.persistState();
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
      this.persistState();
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
    this.persistState();
    this.showToast(`Added ${trimmedName} to ledger.`);
    return { ok: true, data: created };
  }

  deleteParty(partyId: string): ActionResult {
    const party = this.parties().find((p) => p.id === partyId);
    if (!party) {
      return { ok: false, error: 'Client profile not found.' };
    }

    if (party.type === PartyType.SOURCE) {
      const invCount = this.inventoryEntries().filter((e) => e.sourceId === partyId).length;
      if (invCount > 0) {
        return {
          ok: false,
          error: `Cannot delete ${party.name}: ${invCount} inventory entry(ies) are linked to this source.`,
        };
      }
    }

    const orderCount = this.clientOrders().filter((o) => o.clientId === partyId).length;
    const wastageCount = this.wastageEntries().filter((w) => w.clientId === partyId).length;
    if (orderCount > 0 || wastageCount > 0) {
      const parts: string[] = [];
      if (orderCount > 0) parts.push(`${orderCount} order(s)`);
      if (wastageCount > 0) parts.push(`${wastageCount} wastage entry(ies)`);
      return {
        ok: false,
        error: `Cannot delete ${party.name}: linked to ${parts.join(' and ')}. Delete those records first.`,
      };
    }

    this.parties.update((list) => list.filter((p) => p.id !== partyId));
    // Unlink any optional client attribution on expenses
    this.expenseEntries.update((list) =>
      list.map((e) => (e.clientId === partyId ? { ...e, clientId: undefined } : e)),
    );
    this.persistState();
    this.showToast(`Deleted client ${party.name}.`, 'info');
    return { ok: true };
  }

  // ---------- Expense Actions ----------

  addExpenseEntry(input: {
    date: string;
    category: ExpenseCategory;
    amountPaise: number;
    clientId?: string | null;
  }): ActionResult<ExpenseEntry> {
    const amountPaise = Math.trunc(input.amountPaise);
    if (amountPaise <= 0) {
      return { ok: false, error: 'Expense amount must be greater than ₹0.00.' };
    }
    const date = input.date?.trim() || getTodayIsoDate();
    const clientId = input.clientId?.trim() || undefined;
    const entry: ExpenseEntry = {
      id: this.nextId('exp'),
      date,
      monthKey: dateToMonthKey(date),
      category: input.category,
      amountPaise,
      clientId,
      createdAt: new Date().toISOString(),
    };

    this.expenseEntries.update((list) => [entry, ...list]);
    this.persistState();
    const labelMap: Record<ExpenseCategory, string> = {
      PETROL: 'Petrol',
      LABOUR: 'Labour',
      MISCELLANEOUS: 'Miscellaneous',
    };
    const clientSuffix = clientId ? ` (${this.getPartyName(clientId)})` : '';
    this.showToast(
      `Added ${labelMap[input.category]} expense${clientSuffix} for ${formatDateShort(date)}.`,
    );
    return { ok: true, data: entry };
  }

  updateExpenseEntry(input: {
    expenseId: string;
    amountPaise: number;
    clientId?: string | null;
  }): ActionResult<ExpenseEntry> {
    const existing = this.expenseEntries().find((e) => e.id === input.expenseId);
    if (!existing) {
      return { ok: false, error: 'Expense entry not found.' };
    }
    const amountPaise = Math.trunc(input.amountPaise);
    if (amountPaise <= 0) {
      return { ok: false, error: 'Expense amount must be greater than ₹0.00.' };
    }

    const nextClientId =
      input.clientId !== undefined ? input.clientId?.trim() || undefined : existing.clientId;

    let updated: ExpenseEntry | undefined;
    this.expenseEntries.update((list) =>
      list.map((e) => {
        if (e.id !== existing.id) return e;
        updated = { ...e, amountPaise, clientId: nextClientId };
        return updated;
      }),
    );
    this.persistState();

    const labelMap: Record<ExpenseCategory, string> = {
      PETROL: 'Petrol',
      LABOUR: 'Labour',
      MISCELLANEOUS: 'Miscellaneous',
    };
    this.showToast(`Updated ${labelMap[existing.category]} expense.`);
    return { ok: true, data: updated };
  }

  deleteExpenseEntry(expenseId: string): ActionResult {
    const existing = this.expenseEntries().find((e) => e.id === expenseId);
    if (!existing) {
      return { ok: false, error: 'Expense entry not found.' };
    }

    this.expenseEntries.update((list) => list.filter((e) => e.id !== expenseId));
    this.persistState();

    const labelMap: Record<ExpenseCategory, string> = {
      PETROL: 'Petrol',
      LABOUR: 'Labour',
      MISCELLANEOUS: 'Miscellaneous',
    };
    this.showToast(`Deleted ${labelMap[existing.category]} expense.`, 'info');
    return { ok: true };
  }

  // ---------- Clear, Seed & Persistence ----------

  clearAllData(notify = true): void {
    this.parties.set([]);
    this.inventoryEntries.set([]);
    this.clientOrders.set([]);
    this.paymentRecords.set([]);
    this.wastageEntries.set([]);
    this.expenseEntries.set([]);
    this.selectedMonth.set('ALL');
    this.orderDateFilter.set('');
    this.orderProductFilter.set('ALL');
    this.pendingCollectionClientId.set(null);
    this.idCounter = 1;
    this.removePersistedState();
    if (notify) {
      this.showToast('All ledger data cleared.', 'info');
    }
  }

  resetMockData(notify = true): void {
    const seed = buildLedgerSeedData();
    this.parties.set(seed.parties);
    this.inventoryEntries.set(seed.inventoryEntries);
    this.clientOrders.set(seed.clientOrders);
    this.paymentRecords.set(seed.paymentRecords);
    this.wastageEntries.set(seed.wastageEntries);
    this.expenseEntries.set(seed.expenseEntries);
    this.selectedMonth.set('ALL');
    this.orderDateFilter.set('');
    this.orderProductFilter.set('ALL');
    this.pendingCollectionClientId.set(null);
    this.idCounter = 100;
    this.persistState();
    if (notify) {
      this.showToast('Sample ledger dataset loaded.', 'info');
    }
  }

  private clearInMemoryState(): void {
    this.parties.set([]);
    this.inventoryEntries.set([]);
    this.clientOrders.set([]);
    this.paymentRecords.set([]);
    this.wastageEntries.set([]);
    this.expenseEntries.set([]);
    this.selectedMonth.set('ALL');
    this.orderDateFilter.set('');
    this.orderProductFilter.set('ALL');
    this.pendingCollectionClientId.set(null);
    this.idCounter = 1;
  }

  private computeNextCounter(snapshot: FirestoreLedgerSnapshot): number {
    const allIds = [
      ...snapshot.parties.map((p) => p.id),
      ...snapshot.inventoryEntries.map((i) => i.id),
      ...snapshot.clientOrders.map((o) => o.id),
      ...snapshot.paymentRecords.map((p) => p.id),
      ...snapshot.wastageEntries.map((w) => w.id),
      ...snapshot.expenseEntries.map((e) => e.id),
    ];
    let maxNum = 0;
    for (const id of allIds) {
      const m = /-(\d+)$/.exec(id);
      if (m) {
        const n = Number(m[1]);
        if (n > maxNum) maxNum = n;
      }
    }
    const savedCounter =
      typeof snapshot.idCounter === 'number' && snapshot.idCounter > 0 ? snapshot.idCounter : 1;
    return Math.max(savedCounter, maxNum + 1);
  }

  private async hydrateFromFirestore(ownerUid: string): Promise<void> {
    if (!this.firestoreLedger) return;
    try {
      const cloud = await this.firestoreLedger.bootstrapAndLoad(ownerUid);
      const cloudIsEmpty =
        cloud.parties.length === 0 &&
        cloud.inventoryEntries.length === 0 &&
        cloud.clientOrders.length === 0 &&
        cloud.paymentRecords.length === 0 &&
        cloud.wastageEntries.length === 0 &&
        cloud.expenseEntries.length === 0;

      if (cloudIsEmpty) {
        // One-time seamless migration if the browser already had local ledger data
        const local = this.readLocalStorageSnapshot();
        if (
          local &&
          (local.parties.length > 0 ||
            local.inventoryEntries.length > 0 ||
            local.clientOrders.length > 0 ||
            local.expenseEntries.length > 0)
        ) {
          this.applySnapshot(local);
          await this.firestoreLedger.queueSync(ownerUid, this.buildCurrentSnapshot());
          this.clearLocalStorageOnly();
          this.showToast('Migrated local ledger data to Cloud Firestore.', 'info');
          return;
        }
      }

      this.applySnapshot(cloud);
    } catch {
      this.showToast(
        'Could not load cloud data. Ensure Firestore security rules are deployed.',
        'warning',
      );
    }
  }

  private applySnapshot(snapshot: FirestoreLedgerSnapshot): void {
    this.parties.set(snapshot.parties);
    this.inventoryEntries.set(snapshot.inventoryEntries);
    this.clientOrders.set(snapshot.clientOrders);
    this.paymentRecords.set(snapshot.paymentRecords);
    this.wastageEntries.set(snapshot.wastageEntries);
    this.expenseEntries.set(snapshot.expenseEntries);
    this.idCounter = this.computeNextCounter(snapshot);
  }

  private buildCurrentSnapshot(): FirestoreLedgerSnapshot {
    return {
      idCounter: this.idCounter,
      parties: this.parties(),
      inventoryEntries: this.inventoryEntries(),
      clientOrders: this.clientOrders(),
      paymentRecords: this.paymentRecords(),
      wastageEntries: this.wastageEntries(),
      expenseEntries: this.expenseEntries(),
    };
  }

  private readLocalStorageSnapshot(): FirestoreLedgerSnapshot | null {
    try {
      const raw = globalThis.localStorage?.getItem(LEDGER_STORAGE_KEY);
      if (!raw) return null;

      const parsed = JSON.parse(raw) as Partial<PersistedLedgerState> | null;
      if (!parsed || typeof parsed !== 'object') return null;

      return {
        idCounter: typeof parsed.idCounter === 'number' && parsed.idCounter > 0 ? parsed.idCounter : 1,
        parties: Array.isArray(parsed.parties) ? parsed.parties : [],
        inventoryEntries: Array.isArray(parsed.inventoryEntries) ? parsed.inventoryEntries : [],
        clientOrders: Array.isArray(parsed.clientOrders) ? parsed.clientOrders : [],
        paymentRecords: Array.isArray(parsed.paymentRecords) ? parsed.paymentRecords : [],
        wastageEntries: Array.isArray(parsed.wastageEntries) ? parsed.wastageEntries : [],
        expenseEntries: Array.isArray(parsed.expenseEntries) ? parsed.expenseEntries : [],
      };
    } catch {
      return null;
    }
  }

  private hydrateFromStorage(): void {
    const local = this.readLocalStorageSnapshot();
    if (!local) {
      this.idCounter = 1;
      return;
    }
    this.applySnapshot(local);
  }

  private persistState(): void {
    if (this.firebaseEnabled) {
      const uid = this.auth?.userUid();
      if (uid && this.auth?.isAuthenticated() && this.firestoreLedger) {
        void this.firestoreLedger.queueSync(uid, this.buildCurrentSnapshot());
      }
      return;
    }

    try {
      const payload: PersistedLedgerState = {
        version: 1,
        ...this.buildCurrentSnapshot(),
      };
      globalThis.localStorage?.setItem(LEDGER_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or private-browsing errors
    }
  }

  private clearLocalStorageOnly(): void {
    try {
      globalThis.localStorage?.removeItem(LEDGER_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  private removePersistedState(): void {
    this.clearLocalStorageOnly();
    if (this.firebaseEnabled) {
      const uid = this.auth?.userUid();
      if (uid && this.auth?.isAuthenticated() && this.firestoreLedger) {
        void this.firestoreLedger.queueClearAll(uid);
      }
    }
  }
}
