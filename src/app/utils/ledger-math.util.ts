import { PaymentMode } from '../models/ledger.models';

export const BAG_WEIGHT_KG = 25;
export const BAG_WEIGHT_GRAMS = 25_000;
export const GRAMS_PER_KG = 1_000;
export const PAISE_PER_RUPEE = 100;

/**
 * Parses a numeric or string decimal into an exact scaled integer without
 * floating-point representation drift (e.g., 19.99 * 100 -> 1999).
 */
function decimalToScaledInt(value: number | string | null | undefined, decimals: number): number {
  if (value === null || value === undefined || value === '') {
    return 0;
  }

  const raw = typeof value === 'number' ? value.toString() : value.trim();
  if (!raw || Number.isNaN(Number(raw))) {
    return 0;
  }

  // Handle scientific notation safely if a number happens to format with e/E
  const normalized = Number(raw);
  if (!Number.isFinite(normalized)) {
    return 0;
  }

  if (raw.includes('e') || raw.includes('E')) {
    return Math.round(normalized * 10 ** decimals);
  }

  const isNegative = raw.startsWith('-');
  const unsigned = isNegative || raw.startsWith('+') ? raw.slice(1) : raw;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');

  const paddedFrac = (fracPart + '0'.repeat(decimals + 1)).slice(0, decimals + 1);
  const keptFrac = paddedFrac.slice(0, decimals);
  const roundingDigit = Number(paddedFrac.charAt(decimals) || '0');

  const wholeInt = Number(wholePart || '0') * 10 ** decimals;
  const fracInt = Number(keptFrac || '0');
  let total = wholeInt + fracInt + (roundingDigit >= 5 ? 1 : 0);

  if (!Number.isSafeInteger(total)) {
    total = Math.round(Math.abs(normalized) * 10 ** decimals);
  }

  return isNegative ? -total : total;
}

/**
 * Converts rupees (e.g., 42.5) into integer paise (4250).
 */
export function rupeesToPaise(rupees: number | string | null | undefined): number {
  return decimalToScaledInt(rupees, 2);
}

/**
 * Converts integer paise into rupees for numeric form fields.
 */
export function paiseToRupees(paise: number): number {
  return Math.trunc(paise) / PAISE_PER_RUPEE;
}

/**
 * Formats integer paise in Indian Rupee notation (₹1,25,000.00).
 */
export function formatInr(paise: number, showDecimals = true): string {
  const safePaise = Math.round(paise || 0);
  const isNegative = safePaise < 0;
  const absPaise = Math.abs(safePaise);

  const wholeRupees = Math.floor(absPaise / PAISE_PER_RUPEE);
  const remPaise = absPaise % PAISE_PER_RUPEE;

  const formattedWhole = wholeRupees.toLocaleString('en-IN');
  const prefix = isNegative ? '-₹' : '₹';

  if (!showDecimals && remPaise === 0) {
    return `${prefix}${formattedWhole}`;
  }

  const decStr = remPaise.toString().padStart(2, '0');
  return `${prefix}${formattedWhole}.${decStr}`;
}

/**
 * Converts kilograms (e.g., 14.75) into integer grams (14750).
 */
export function kgToGrams(kg: number | string | null | undefined): number {
  return decimalToScaledInt(kg, 3);
}

/**
 * Converts integer grams into kilograms for display/editing.
 */
export function gramsToKg(grams: number): number {
  return Math.trunc(grams) / GRAMS_PER_KG;
}

/**
 * Formats integer grams as kilograms with clean trailing precision (e.g. "14.75 kg").
 */
export function formatKg(grams: number, unit = 'kg'): string {
  const safeGrams = Math.round(grams || 0);
  const kgValue = safeGrams / GRAMS_PER_KG;
  const formatted = kgValue.toLocaleString('en-IN', {
    minimumFractionDigits: safeGrams % 1000 === 0 ? 0 : 1,
    maximumFractionDigits: 3,
  });
  return unit ? `${formatted} ${unit}` : formatted;
}

/**
 * Converts integer bags (25 kg each) to total kilograms.
 */
export function bagsToKg(bags: number): number {
  return Math.trunc(bags || 0) * BAG_WEIGHT_KG;
}

/**
 * Converts integer bags (25 kg each) to integer grams.
 */
export function bagsToGrams(bags: number): number {
  return Math.trunc(bags || 0) * BAG_WEIGHT_GRAMS;
}

/**
 * Calculates total amount in integer paise from integer bags and per-kg rate in paise.
 * Formula: bags * 25 * ratePerKgPaise
 */
export function calculateBagTotalPaise(bags: number, ratePerKgPaise: number): number {
  const safeBags = Math.max(0, Math.trunc(bags || 0));
  const safeRate = Math.max(0, Math.trunc(ratePerKgPaise || 0));
  return safeBags * BAG_WEIGHT_KG * safeRate;
}

/**
 * Computes paid, balance due, and overpayment in integer paise given settlement mode.
 */
export function calculateSettlementAmounts(
  totalAmountPaise: number,
  paymentMode: PaymentMode,
  partialPaidPaise: number,
): { paidAmountPaise: number; balanceDuePaise: number; overpaymentPaise: number } {
  const safeTotal = Math.max(0, Math.trunc(totalAmountPaise));
  if (paymentMode === PaymentMode.FULL_PAYMENT) {
    return {
      paidAmountPaise: safeTotal,
      balanceDuePaise: 0,
      overpaymentPaise: 0,
    };
  }

  const safePaid = Math.max(0, Math.trunc(partialPaidPaise));
  return {
    paidAmountPaise: safePaid,
    balanceDuePaise: Math.max(0, safeTotal - safePaid),
    overpaymentPaise: Math.max(0, safePaid - safeTotal),
  };
}

/**
 * Computes source deduction in integer paise from integer wastage grams and
 * source sale rate per kg in paise.
 * Formula: Math.round((wastageGrams * sourceSaleRatePerKgPaise) / 1000)
 */
export function calculateWastageDeductionPaise(
  wastageGrams: number,
  sourceSaleRatePerKgPaise: number,
): number {
  const safeGrams = Math.max(0, Math.trunc(wastageGrams || 0));
  const safeRate = Math.max(0, Math.trunc(sourceSaleRatePerKgPaise || 0));
  return Math.round((safeGrams * safeRate) / GRAMS_PER_KG);
}

/**
 * Computes Net Payable to Single Source in integer paise:
 * netSourcePayablePaise = totalInventoryCostPaise - directSourcePaymentsPaise - totalWastageDeductionsPaise
 */
export function calculateNetSourcePayablePaise(
  totalInventoryCostPaise: number,
  directSourcePaymentsPaise: number,
  totalWastageDeductionsPaise: number,
): number {
  return (
    Math.trunc(totalInventoryCostPaise) -
    Math.trunc(directSourcePaymentsPaise) -
    Math.trunc(totalWastageDeductionsPaise)
  );
}

/**
 * Derives YYYY-MM monthKey from YYYY-MM-DD date string.
 */
export function dateToMonthKey(dateStr: string): string {
  if (!dateStr || dateStr.length < 7) {
    return new Date().toISOString().slice(0, 7);
  }
  return dateStr.slice(0, 7);
}

/**
 * Formats a YYYY-MM month key into a concise readable label (e.g., "Dec 2026").
 */
export function formatMonthKey(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month || month < 1 || month > 12) {
    return monthKey;
  }
  const date = new Date(Date.UTC(year, month - 1, 1));
  return date.toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/**
 * Formats an ISO YYYY-MM-DD date string as "dd Mmm, yy" (e.g., "2026-09-12" -> "12 Sep, 26").
 */
export function formatDateShort(dateStr: string | null | undefined): string {
  if (!dateStr) {
    return '';
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    return dateStr;
  }
  const [, yearStr, monthStr, dayStr] = match;
  const monthIdx = Number(monthStr) - 1;
  if (monthIdx < 0 || monthIdx > 11) {
    return dateStr;
  }
  const monthAbbr = SHORT_MONTHS[monthIdx];
  const shortYear = yearStr.slice(-2);
  return `${dayStr} ${monthAbbr}, ${shortYear}`;
}

/**
 * Returns whole calendar days elapsed from startDate (YYYY-MM-DD) to endDate (YYYY-MM-DD).
 */
export function daysBetweenIsoDates(startDate: string, endDate: string): number {
  const parseUtc = (iso: string): number | null => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
    if (!m) return null;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  };
  const startMs = parseUtc(startDate);
  const endMs = parseUtc(endDate);
  if (startMs === null || endMs === null) {
    return 0;
  }
  return Math.floor((endMs - startMs) / 86_400_000);
}

/**
 * Returns today's local date in YYYY-MM-DD format.
 */
export function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
