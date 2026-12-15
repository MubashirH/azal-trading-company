import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ExpenseCategory, PartyType } from '../../models/ledger.models';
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

  it('provides Edit buttons for Petrol, Labour, and Miscellaneous that open a modal with only today expenses and updates amounts', async () => {
    await TestBed.configureTestingModule({
      imports: [ExpensesDockComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    const today = getTodayIsoDate();

    // Seed 1 past Petrol expense (must NOT appear in today's edit modal) + today's entries for all 3 categories
    ledger.addExpenseEntry({ date: '2026-12-01', category: ExpenseCategory.PETROL, amountPaise: 90_000 });
    const todayPetrol = ledger.addExpenseEntry({ date: today, category: ExpenseCategory.PETROL, amountPaise: 25_000 }).data!;
    const todayLabour = ledger.addExpenseEntry({ date: today, category: ExpenseCategory.LABOUR, amountPaise: 40_000 }).data!;
    const todayMisc = ledger.addExpenseEntry({ date: today, category: ExpenseCategory.MISCELLANEOUS, amountPaise: 15_000 }).data!;

    const fixture = TestBed.createComponent(ExpensesDockComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    // Expand expenses dock
    comp.toggleExpanded();
    fixture.detectChanges();

    // All 3 Edit buttons exist beside their + Add buttons
    const editPetrolBtn = el.querySelector(
      `button[aria-label="Edit today's Petrol expenses"]`,
    ) as HTMLButtonElement;
    const editLabourBtn = el.querySelector(
      `button[aria-label="Edit today's Labour expenses"]`,
    ) as HTMLButtonElement;
    const editMiscBtn = el.querySelector(
      `button[aria-label="Edit today's Miscellaneous expenses"]`,
    ) as HTMLButtonElement;
    expect(editPetrolBtn).not.toBeNull();
    expect(editLabourBtn).not.toBeNull();
    expect(editMiscBtn).not.toBeNull();

    // Open Edit modal for Petrol -> shows ONLY today's Petrol entry (not 2026-12-01)
    editPetrolBtn.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-edit-today-expenses-modal]')).not.toBeNull();
    expect(el.querySelectorAll('[data-today-expense-row]').length).toBe(1);

    // Update today's Petrol from ₹250 -> ₹320
    comp.setEditDraft(todayPetrol.id, '320');
    comp.updateTodayExpense(todayPetrol);
    fixture.detectChanges();
    expect(ledger.todayExpensesPaise()).toBe(32_000 + 40_000 + 15_000);
    expect(ledger.totalExpensesPaise()).toBe(90_000 + 32_000 + 40_000 + 15_000);
    comp.closeEditTodayModal();
    fixture.detectChanges();

    // Update today's Labour from ₹400 -> ₹500
    editLabourBtn.click();
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-today-expense-row]').length).toBe(1);
    comp.setEditDraft(todayLabour.id, 500);
    comp.updateTodayExpense(todayLabour);
    fixture.detectChanges();
    expect(ledger.todayExpensesPaise()).toBe(32_000 + 50_000 + 15_000);
    comp.closeEditTodayModal();
    fixture.detectChanges();

    // Update today's Miscellaneous from ₹150 -> ₹200
    editMiscBtn.click();
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-today-expense-row]').length).toBe(1);
    comp.setEditDraft(todayMisc.id, 200);
    comp.updateTodayExpense(todayMisc);
    fixture.detectChanges();
    expect(ledger.todayExpensesPaise()).toBe(32_000 + 50_000 + 20_000);
  });

  it('places date and searchable client picker in a flex box, supports selecting a client or No Client, and records clientId on expenses', async () => {
    await TestBed.configureTestingModule({
      imports: [ExpensesDockComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    const cli1 = ledger.saveParty({
      name: 'Annapurna Traders',
      type: PartyType.CLIENT,
      location: 'Yeshwantpura',
    }).data!;
    const cli2 = ledger.saveParty({
      name: 'Metro Fresh Mart',
      type: PartyType.CLIENT,
      location: 'Nelamangala',
    }).data!;

    const fixture = TestBed.createComponent(ExpensesDockComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    comp.toggleExpanded();
    fixture.detectChanges();

    // Date and Client live inside a flex box
    const dateClientRow = el.querySelector('[data-expense-date-client-row]') as HTMLElement;
    expect(dateClientRow).not.toBeNull();
    expect(dateClientRow.className).toContain('flex');
    expect(dateClientRow.querySelector('input[aria-label="Expense date"]')).not.toBeNull();

    const clientTrigger = dateClientRow.querySelector(
      'button[aria-label="Select expense client"]',
    ) as HTMLButtonElement;
    expect(clientTrigger).not.toBeNull();
    expect(clientTrigger.textContent).toContain('No Client');

    // Open searchable dropdown -> first option is No Client (General), search filters clients
    clientTrigger.click();
    fixture.detectChanges();

    const options = Array.from(
      el.querySelectorAll('[data-expense-client-options] button') as NodeListOf<HTMLButtonElement>,
    );
    expect(options[0]?.textContent).toContain('No Client (General)');
    expect(options.length).toBe(3);

    comp.clientSearch.set('Metro');
    fixture.detectChanges();
    expect(comp.filteredClients().map((c) => c.id)).toEqual([cli2.id]);

    // Select Metro Fresh Mart and record Petrol expense
    comp.selectClient(cli2.id);
    fixture.detectChanges();
    expect(clientTrigger.textContent).toContain('Metro Fresh Mart');

    comp.petrolAmount.set('300');
    comp.saveExpense(ExpenseCategory.PETROL);
    fixture.detectChanges();
    expect(ledger.expenseEntries()[0]?.clientId).toBe(cli2.id);
    expect(ledger.expenseEntries()[0]?.amountPaise).toBe(30_000);

    // Switch back to No Client (General) and record Labour expense (unattributed)
    comp.selectClient(null);
    fixture.detectChanges();
    expect(clientTrigger.textContent).toContain('No Client');

    comp.labourAmount.set('450');
    comp.saveExpense(ExpenseCategory.LABOUR);
    fixture.detectChanges();
    expect(ledger.expenseEntries()[0]?.clientId).toBeUndefined();
    expect(ledger.expenseEntries()[0]?.amountPaise).toBe(45_000);
    expect(cli1.id).toBeTruthy();
  });
});
