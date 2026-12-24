export const PartyType = {
  SOURCE: 'SOURCE',
  CLIENT: 'CLIENT',
} as const;
export type PartyType = (typeof PartyType)[keyof typeof PartyType];

export const PaymentMode = {
  FULL_PAYMENT: 'FULL_PAYMENT',
  PARTIAL_PAYMENT: 'PARTIAL_PAYMENT',
} as const;
export type PaymentMode = (typeof PaymentMode)[keyof typeof PaymentMode];

export const WastageStatus = {
  PENDING_SOURCE_RATE: 'PENDING_SOURCE_RATE',
  DEDUCTED: 'DEDUCTED',
} as const;
export type WastageStatus = (typeof WastageStatus)[keyof typeof WastageStatus];

export const ExpenseCategory = {
  PETROL: 'PETROL',
  LABOUR: 'LABOUR',
  MISCELLANEOUS: 'MISCELLANEOUS',
} as const;
export type ExpenseCategory = (typeof ExpenseCategory)[keyof typeof ExpenseCategory];

export const ProductType = {
  RASI: 'Rasi',
  SANNA_MEDIUM: 'Sanna Medium',
  MEDIUM: 'Medium',
  BEST_RASI: 'Best Rasi',
  GOLI: 'Goli',
} as const;
export type ProductType = (typeof ProductType)[keyof typeof ProductType];

export const PRODUCT_TYPES: ProductType[] = [
  ProductType.RASI,
  ProductType.SANNA_MEDIUM,
  ProductType.MEDIUM,
  ProductType.BEST_RASI,
  ProductType.GOLI,
];

export type PaymentTargetType = 'INVENTORY' | 'ORDER';

export type LedgerTab =
  | 'dashboard'
  | 'inventory'
  | 'orders'
  | 'collection'
  | 'wastage'
  | 'analytics';

export interface Party {
  id: string;
  name: string;
  type: PartyType;
  phone?: string;
  location?: string;
  notes?: string;
  createdAt: string;
}

export interface InventoryEntry {
  id: string;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  sourceId: string;
  productType: ProductType;
  bags: number; // integer bags (1 bag = 25 kg)
  ratePerKgPaise: number; // integer paise per kg
  totalAmountPaise: number; // bags * 25 * ratePerKgPaise
  paymentMode: PaymentMode;
  paidAmountPaise: number; // integer paise
  balanceDuePaise: number; // integer paise
  notes?: string;
  createdAt: string;
}

export interface ClientOrder {
  id: string;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  clientId: string;
  productType: ProductType;
  bags: number; // integer bags (1 bag = 25 kg)
  originalBags: number; // initial bags before any edit-return adjustment
  ratePerKgPaise: number; // integer paise per kg
  totalAmountPaise: number; // net total = max(0, bags * 25 * ratePerKgPaise - wastageDeductionPaise)
  wastageDeductionPaise?: number; // client wastage cost deducted from this order (integer paise)
  paymentMode: PaymentMode;
  paidAmountPaise: number; // integer paise
  balanceDuePaise: number; // max(0, totalAmountPaise - paidAmountPaise)
  overpaymentPaise: number; // max(0, paidAmountPaise - totalAmountPaise)
  notes?: string;
  lastEditedAt?: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  targetType: PaymentTargetType;
  targetId: string;
  partyId: string;
  amountPaise: number; // integer paise
  notes?: string;
  createdAt: string;
}

export interface WastageEntry {
  id: string;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  clientId: string;
  productType?: ProductType;
  orderId?: string;
  wastageGrams: number; // integer grams (1 kg = 1000 g)
  clientRatePerKgPaise?: number | null; // rate/kg credited to client for collected wastage
  clientDeductionAmountPaise?: number; // integer paise deducted from linked client order
  status: WastageStatus;
  sourceSaleRatePerKgPaise: number | null;
  deductionAmountPaise: number; // integer paise deducted from source payable
  settledDate?: string;
  notes?: string;
  createdAt: string;
}

export interface MonthlyWastageSummary {
  monthKey: string;
  entryCount: number;
  totalGrams: number;
  pendingGrams: number;
  deductedGrams: number;
  totalDeductionPaise: number;
}

export interface ClientWastageSummary {
  clientId: string;
  clientName: string;
  entryCount: number;
  totalGrams: number;
  pendingGrams: number;
  deductedGrams: number;
  totalDeductionPaise: number;
}

export interface PartyLedgerSummary {
  party: Party;
  entryCount: number;
  totalBags: number;
  totalKg: number;
  grossAmountPaise: number;
  paidAmountPaise: number;
  balanceDuePaise: number;
  overpaymentCreditPaise: number;
  wastageGrams: number;
  wastageDeductionPaise: number;
  netSourcePayablePaise: number;
}

export interface BagEditPreview {
  previousBags: number;
  newBags: number;
  bagsDelta: number; // positive when bags returned to stock
  newTotalAmountPaise: number;
  paidAmountPaise: number;
  newBalanceDuePaise: number;
  overpaymentPaise: number;
}

export interface GroupBagEditLinePreview {
  orderId: string;
  productType: ProductType;
  previousRatePerKgPaise: number;
  ratePerKgPaise: number;
  previousBags: number;
  newBags: number;
  bagsDelta: number; // positive when bags returned to stock
  newTotalAmountPaise: number;
}

export interface GroupBagEditPreview {
  lines: GroupBagEditLinePreview[];
  previousTotalBags: number;
  newTotalBags: number;
  totalBagsDelta: number;
  newGrandTotalPaise: number;
  totalPaidPaise: number;
  newBalanceDuePaise: number;
  overpaymentPaise: number;
}

export interface OrderGroup {
  groupKey: string; // `${clientId}|${date}`
  clientId: string;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  lines: ClientOrder[];
  totalBags: number;
  originalTotalBags: number;
  grossAmountPaise: number; // sum of line bag totals before wastage deductions
  wastageDeductionPaise: number; // total client wastage cost deducted from this order group
  wastageRatePerKgPaise: number | null; // effective client wastage rate/kg for this order group
  totalAmountPaise: number; // net order total after wastage deduction
  paidAmountPaise: number;
  balanceDuePaise: number;
  overpaymentPaise: number;
}

export interface InventoryGroup {
  groupKey: string; // `${date}`
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  sourceId: string;
  lines: InventoryEntry[];
  totalBags: number;
  totalAmountPaise: number;
  paidAmountPaise: number;
  balanceDuePaise: number;
}

export interface ExpenseEntry {
  id: string;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  category: ExpenseCategory;
  amountPaise: number; // integer paise
  clientId?: string; // optional client attribution (undefined = No Client / General)
  createdAt: string;
}

export interface ProductSalesAnalytics {
  productType: ProductType;
  orderCount: number;
  bagsSold: number;
  kgSold: number;
  revenuePaise: number;
  collectedPaise: number;
  balanceDuePaise: number;
  avgSellingRatePerKgPaise: number;
  avgPurchaseRatePerKgPaise: number;
  profitPaise: number;
  purchasedBags: number;
  stockOnHandBags: number;
  sellThroughPct: number;
  revenueSharePct: number;
  wastageGrams: number;
  wastageDeductionPaise: number;
}

export interface MonthlyFinancialTrend {
  monthKey: string;
  inventoryCostPaise: number;
  inventoryBags: number;
  salesRevenuePaise: number;
  salesBags: number;
  collectionsPaise: number;
  wastageGrams: number;
  wastageDeductionPaise: number;
  expensesPaise: number;
}

export interface ClientSalesAnalytics {
  clientId: string;
  clientName: string;
  location?: string;
  orderCount: number;
  bagsOrdered: number;
  kgOrdered: number;
  grossRevenuePaise: number;
  wastageDeductionPaise: number;
  wastageDeductedGrams: number;
  clientWastageRatePerKgPaise: number | null;
  revenuePaise: number;
  paidPaise: number;
  balanceDuePaise: number;
  overpaymentPaise: number;
  wastageGrams: number;
  revenueSharePct: number;
  collectionPct: number;
}

export interface ExpenseCategoryAnalytics {
  category: ExpenseCategory;
  label: string;
  entryCount: number;
  amountPaise: number;
  sharePct: number;
}

export interface ClientExpenseAnalytics {
  clientId: string; // party id or '__GENERAL__' when no client is selected
  clientName: string;
  isGeneral: boolean;
  entryCount: number;
  petrolPaise: number;
  labourPaise: number;
  miscPaise: number;
  totalPaise: number;
  sharePct: number;
}

export interface MonthlyExpenseAnalytics {
  monthKey: string;
  entryCount: number;
  petrolPaise: number;
  labourPaise: number;
  miscPaise: number;
  totalPaise: number;
}
