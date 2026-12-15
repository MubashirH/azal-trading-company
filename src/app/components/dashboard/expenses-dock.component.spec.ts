import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ExpenseCategory } from '../../models/ledger.models';
import { LEDGER_STORAGE_KEY, MockLedgerService } from '../../services/mock-ledger.service';
import { getTodayIsoDate } from '../../utils/ledger-math.util';
import { ExpensesDockComponent } from './expenses-dock.component';

describe('ExpensesDockComponent', () => {
  beforeEach(() => {
    localStorage.removeItem(LEDGER_STORAGE_KEY);
  });

  afterEach(() => {
    localStorage.removeItem(LEDGER_STORAGE_KEY);
  });
  it('starts collapsed by default, expands to save Petrol/Labour/Misc via + buttons, and updates Today & Total totals', async () => {
    await TestBed.configureTestingModule({
      imports: [ExpensesDockComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    const initialTotal = ledger.totalExpensesPaise();
    const initialToday = ledger.todayExpensesPaise();

    const fixture = TestBed.createComponent(ExpensesDockComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    // Defaults to collapsed & today's date
    expect(comp.expenseDate()).toBe(getTodayIsoDate());
    expect(comp.isExpanded()).toBe(false);
    expect(el.querySelector('input[aria-label="Petrol expense amount"]')).toBeNull();
    expect(el.textContent).toContain('Today:');
    expect(el.textContent).toContain('Total:');

    // Expand form
    const toggleBtn = el.querySelector('button[aria-label="Toggle expenses form"]') as HTMLButtonElement;
    toggleBtn.click();
    fixture.detectChanges();
    expect(comp.isExpanded()).toBe(true);

    // Save Petrol for today
    comp.petrolAmount.set('250');
    const petrolBtn = el.querySelector('button[aria-label="Add Petrol expense"]') as HTMLButtonElement;
    petrolBtn.click();
    fixture.detectChanges();

    expect(comp.petrolAmount()).toBe('');
    expect(ledger.todayExpensesPaise()).toBe(initialToday + 25_000);
    expect(ledger.totalExpensesPaise()).toBe(initialTotal + 25_000);

    // Save Labour for a specific past date
    comp.expenseDate.set('2026-12-01');
    comp.labourAmount.set('400');
    const labourBtn = el.querySelector('button[aria-label="Add Labour expense"]') as HTMLButtonElement;
    labourBtn.click();
    fixture.detectChanges();

    expect(ledger.todayExpensesPaise()).toBe(initialToday + 25_000);
    expect(ledger.totalExpensesPaise()).toBe(initialTotal + 65_000);

    // Save Miscellaneous
    comp.miscAmount.set('100.50');
    comp.saveExpense(ExpenseCategory.MISCELLANEOUS);
    fixture.detectChanges();
    expect(ledger.totalExpensesPaise()).toBe(initialTotal + 75_050);

    // Collapse hides inputs while keeping Today & Total bar visible
    toggleBtn.click();
    fixture.detectChanges();
    expect(comp.isExpanded()).toBe(false);
    expect(el.querySelector('input[aria-label="Petrol expense amount"]')).toBeNull();
  });
});
