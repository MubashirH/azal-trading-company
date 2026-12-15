import { describe, expect, it } from 'vitest';
import { PaymentMode } from '../models/ledger.models';
import {
  BAG_WEIGHT_KG,
  calculateBagTotalPaise,
  calculateNetSourcePayablePaise,
  calculateSettlementAmounts,
  calculateWastageDeductionPaise,
  daysBetweenIsoDates,
  formatDateShort,
  formatInr,
  formatKg,
  kgToGrams,
  paiseToRupees,
  rupeesToPaise,
} from './ledger-math.util';

describe('ledger-math.util', () => {
  it('converts rupees to integer paise without floating-point drift', () => {
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(rupeesToPaise('57.50')).toBe(5750);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(paiseToRupees(1999)).toBe(19.99);
    expect(formatInr(1250050)).toBe('₹12,500.50');
  });

  it('converts kg to integer grams accurately', () => {
    expect(kgToGrams(14.75)).toBe(14750);
    expect(kgToGrams('0.125')).toBe(125);
    expect(formatKg(18500)).toBe('18.5 kg');
  });

  it('calculates 25 kg bag totals at per-kg rates in integer paise', () => {
    expect(BAG_WEIGHT_KG).toBe(25);
    // 4 bags * 25 kg * ₹60.00/kg (6000 paise) = 600000 paise (₹6,000.00)
    expect(calculateBagTotalPaise(4, 6000)).toBe(600000);
    // 15 bags * 25 kg * ₹57.50/kg (5750 paise) = 2156250 paise (₹21,562.50)
    expect(calculateBagTotalPaise(15, 5750)).toBe(2156250);
  });

  it('computes settlement amounts for FULL_PAYMENT and PARTIAL_PAYMENT', () => {
    expect(calculateSettlementAmounts(600000, PaymentMode.FULL_PAYMENT, 0)).toEqual({
      paidAmountPaise: 600000,
      balanceDuePaise: 0,
      overpaymentPaise: 0,
    });

    expect(calculateSettlementAmounts(600000, PaymentMode.PARTIAL_PAYMENT, 250000)).toEqual({
      paidAmountPaise: 250000,
      balanceDuePaise: 350000,
      overpaymentPaise: 0,
    });
  });

  it('computes wastage deduction in paise and net source payable', () => {
    // 24.25 kg (24250 g) * ₹25.00/kg (2500 paise) / 1000 = 60625 paise (₹606.25)
    expect(calculateWastageDeductionPaise(24250, 2500)).toBe(60625);

    // netSourcePayable = 14950000 - 11300000 - 131425 = 3518575
    expect(calculateNetSourcePayablePaise(14950000, 11300000, 131425)).toBe(3518575);
  });

  it('formats ISO YYYY-MM-DD dates as dd Mmm, yy and calculates elapsed days', () => {
    expect(formatDateShort('2026-09-12')).toBe('12 Sep, 26');
    expect(formatDateShort('2026-12-09')).toBe('09 Dec, 26');
    expect(formatDateShort('2026-01-05')).toBe('05 Jan, 26');
    expect(formatDateShort('2026-10-22')).toBe('22 Oct, 26');
    expect(formatDateShort('')).toBe('');

    expect(daysBetweenIsoDates('2026-12-01', '2026-12-15')).toBe(14);
    expect(daysBetweenIsoDates('2026-11-30', '2026-12-15')).toBe(15);
    expect(daysBetweenIsoDates('2026-12-15', '2026-12-15')).toBe(0);
  });
});
