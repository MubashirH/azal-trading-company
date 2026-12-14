import {
  ClientOrder,
  ExpenseCategory,
  ExpenseEntry,
  InventoryEntry,
  Party,
  PartyType,
  PaymentMode,
  PaymentRecord,
  ProductType,
  WastageEntry,
  WastageStatus,
} from '../models/ledger.models';

export interface LedgerSeedData {
  parties: Party[];
  inventoryEntries: InventoryEntry[];
  clientOrders: ClientOrder[];
  paymentRecords: PaymentRecord[];
  wastageEntries: WastageEntry[];
  expenseEntries: ExpenseEntry[];
}

/**
 * Archived 3-month sample dataset (Oct–Dec 2026) preserved for database seeding
 * and automated testing.
 *
 * Summary:
 * - 5 parties (1 SOURCE, 4 CLIENT)
 * - 5 inventory entries (120 bags / 3,000 kg purchased)
 * - 6 client orders (79 bags / 1,975 kg ordered -> 41 bags / 1,025 kg stock on hand)
 * - 12 payment records (6 inventory payments, 6 order payments)
 * - 6 wastage entries (3 deducted, 3 pending source rate)
 * - 3 expense entries (Petrol, Labour, Miscellaneous)
 */
export function buildLedgerSeedData(): LedgerSeedData {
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

/**
 * Readonly snapshot copy of the sample dataset for inspection or DB seeding scripts.
 */
export const LEDGER_SEED_SNAPSHOT: Readonly<LedgerSeedData> = buildLedgerSeedData();
