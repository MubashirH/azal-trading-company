import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Coins,
  Fuel,
  LucideAngularModule,
  Plus,
  Receipt,
  Users,
} from 'lucide-angular';
import { ExpenseCategory } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import { formatInr, getTodayIsoDate, rupeesToPaise } from '../../utils/ledger-math.util';

@Component({
  selector: 'app-expenses-dock',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule],
  template: `
    <section
      aria-label="Expenses"
      [style.bottom.px]="bottomOffsetPx()"
      (focusin)="onFocusIn($event)"
      class="fixed inset-x-0 max-w-full overflow-x-hidden border-t border-slate-200 bg-white/95 shadow-[0_-6px_24px_-6px_rgba(15,23,42,0.12)] backdrop-blur-sm md:left-64"
      [ngClass]="keyboardOpen() ? 'z-50' : 'z-30'"
    >
      <div class="mx-auto max-w-7xl px-3 sm:px-6">
        <!-- Always-Visible Header / Summary Bar -->
        <div class="flex flex-wrap items-center justify-between gap-2 py-2.5">
          <button
            type="button"
            (click)="toggleExpanded()"
            [attr.aria-expanded]="isExpanded()"
            class="flex min-w-0 items-center gap-2 text-left"
          >
            <div
              class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orange-500 text-white shadow-2xs"
            >
              <lucide-icon [img]="ReceiptIcon" class="h-3.5 w-3.5" />
            </div>
            <div class="min-w-0">
              <span class="text-xs font-semibold text-slate-900 sm:text-sm">Expenses</span>
              <span class="ml-2 hidden text-xs text-slate-500 sm:inline">
                Petrol • Labour • Miscellaneous
              </span>
            </div>
          </button>

          <div class="flex flex-wrap items-center gap-1.5 sm:gap-3">
            <!-- Today's Expense & Total Expense -->
            <div class="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] tabular-nums sm:gap-1.5 sm:px-2.5 sm:text-xs">
              <span class="text-slate-500">Today:</span>
              <span class="font-bold text-slate-900">
                {{ formatCurrency(ledger.todayExpensesPaise()) }}
              </span>
            </div>
            <div class="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2 py-1 text-[11px] tabular-nums sm:gap-1.5 sm:px-2.5 sm:text-xs">
              <span class="text-indigo-700">Total:</span>
              <span class="font-bold text-indigo-950">
                {{ formatCurrency(ledger.totalExpensesPaise()) }}
              </span>
            </div>

            <!-- Expand / Collapse Toggle -->
            <button
              type="button"
              (click)="toggleExpanded()"
              [attr.aria-expanded]="isExpanded()"
              aria-label="Toggle expenses form"
              class="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <span class="hidden sm:inline">{{ isExpanded() ? 'Collapse' : 'Expand' }}</span>
              <lucide-icon
                [img]="isExpanded() ? ChevronDownIcon : ChevronUpIcon"
                class="h-4 w-4"
              />
            </button>
          </div>
        </div>

        <!-- Collapsible Expense Form -->
        @if (isExpanded()) {
          <div
            [style.maxHeight.px]="expandedMaxHeightPx()"
            class="overflow-x-hidden overflow-y-auto border-t border-slate-100 pt-2.5 pb-3"
          >
            <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <!-- Date Picker (Defaults to Today) -->
              <div class="min-w-0">
                <label class="mb-1 flex items-center justify-between gap-2 text-[11px] font-medium text-slate-600">
                  <span class="inline-flex items-center gap-1">
                    <lucide-icon [img]="CalendarIcon" class="h-3 w-3 text-indigo-500" />
                    Expense Date
                  </span>
                  <span class="shrink-0 text-slate-400 tabular-nums">
                    Day: {{ formatCurrency(selectedDateTotalPaise()) }}
                  </span>
                </label>
                <input
                  type="date"
                  aria-label="Expense date"
                  [ngModel]="expenseDate()"
                  (ngModelChange)="expenseDate.set($event || todayDate)"
                  class="w-full min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>

              <!-- Petrol Input + (+) Button -->
              <div class="min-w-0">
                <label class="mb-1 inline-flex items-center gap-1 text-[11px] font-medium text-orange-700">
                  <lucide-icon [img]="FuelIcon" class="h-3 w-3 text-orange-500" />
                  Petrol (₹)
                </label>
                <div class="flex min-w-0 items-center gap-1.5">
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputmode="decimal"
                    aria-label="Petrol expense amount"
                    [ngModel]="petrolAmount()"
                    (ngModelChange)="petrolAmount.set($event)"
                    (keydown.enter)="saveExpense(ExpenseCategory.PETROL)"
                    placeholder="0.00"
                    class="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 tabular-nums focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 focus:outline-none"
                  />
                  <button
                    type="button"
                    (click)="saveExpense(ExpenseCategory.PETROL)"
                    aria-label="Add Petrol expense"
                    title="Save Petrol expense"
                    class="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg bg-orange-500 text-white transition hover:bg-orange-600 sm:h-[34px] sm:w-[34px]"
                  >
                    <lucide-icon [img]="PlusIcon" class="h-4 w-4" />
                  </button>
                </div>
              </div>

              <!-- Labour Input + (+) Button -->
              <div class="min-w-0">
                <label class="mb-1 inline-flex items-center gap-1 text-[11px] font-medium text-sky-700">
                  <lucide-icon [img]="UsersIcon" class="h-3 w-3 text-sky-500" />
                  Labour (₹)
                </label>
                <div class="flex min-w-0 items-center gap-1.5">
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputmode="decimal"
                    aria-label="Labour expense amount"
                    [ngModel]="labourAmount()"
                    (ngModelChange)="labourAmount.set($event)"
                    (keydown.enter)="saveExpense(ExpenseCategory.LABOUR)"
                    placeholder="0.00"
                    class="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 tabular-nums focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                  />
                  <button
                    type="button"
                    (click)="saveExpense(ExpenseCategory.LABOUR)"
                    aria-label="Add Labour expense"
                    title="Save Labour expense"
                    class="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white transition hover:bg-sky-700 sm:h-[34px] sm:w-[34px]"
                  >
                    <lucide-icon [img]="PlusIcon" class="h-4 w-4" />
                  </button>
                </div>
              </div>

              <!-- Miscellaneous Input + (+) Button -->
              <div class="min-w-0">
                <label class="mb-1 inline-flex items-center gap-1 text-[11px] font-medium text-violet-700">
                  <lucide-icon [img]="CoinsIcon" class="h-3 w-3 text-violet-500" />
                  Miscellaneous (₹)
                </label>
                <div class="flex min-w-0 items-center gap-1.5">
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputmode="decimal"
                    aria-label="Miscellaneous expense amount"
                    [ngModel]="miscAmount()"
                    (ngModelChange)="miscAmount.set($event)"
                    (keydown.enter)="saveExpense(ExpenseCategory.MISCELLANEOUS)"
                    placeholder="0.00"
                    class="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 tabular-nums focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 focus:outline-none"
                  />
                  <button
                    type="button"
                    (click)="saveExpense(ExpenseCategory.MISCELLANEOUS)"
                    aria-label="Add Miscellaneous expense"
                    title="Save Miscellaneous expense"
                    class="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white transition hover:bg-violet-700 sm:h-[34px] sm:w-[34px]"
                  >
                    <lucide-icon [img]="PlusIcon" class="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            @if (expenseError()) {
              <p class="mt-1.5 text-xs font-medium text-rose-600">{{ expenseError() }}</p>
            }
          </div>
        }
      </div>
    </section>
  `,
})
export class ExpensesDockComponent implements OnInit {
  readonly ledger = inject(MockLedgerService);
  private readonly destroyRef = inject(DestroyRef);

  readonly ExpenseCategory = ExpenseCategory;
  readonly ReceiptIcon = Receipt;
  readonly CalendarIcon = Calendar;
  readonly FuelIcon = Fuel;
  readonly UsersIcon = Users;
  readonly CoinsIcon = Coins;
  readonly PlusIcon = Plus;
  readonly ChevronUpIcon = ChevronUp;
  readonly ChevronDownIcon = ChevronDown;

  readonly todayDate = getTodayIsoDate();
  readonly isExpanded = signal<boolean>(false);
  readonly expenseDate = signal<string>(this.todayDate);

  readonly petrolAmount = signal<string | number>('');
  readonly labourAmount = signal<string | number>('');
  readonly miscAmount = signal<string | number>('');
  readonly expenseError = signal<string | null>(null);

  readonly bottomOffsetPx = signal<number>(this.computeViewportMetrics().bottomOffset);
  readonly keyboardOpen = signal<boolean>(this.computeViewportMetrics().keyboardOpen);
  readonly expandedMaxHeightPx = signal<number>(this.computeViewportMetrics().maxExpandedHeight);

  readonly selectedDateTotalPaise = computed(() => {
    const date = this.expenseDate();
    return this.ledger
      .expenseEntries()
      .filter((e) => e.date === date)
      .reduce((sum, e) => sum + e.amountPaise, 0);
  });

  ngOnInit(): void {
    if (typeof window === 'undefined') return;

    const syncOffset = () => {
      const m = this.computeViewportMetrics();
      this.bottomOffsetPx.set(m.bottomOffset);
      this.keyboardOpen.set(m.keyboardOpen);
      this.expandedMaxHeightPx.set(m.maxExpandedHeight);
    };

    syncOffset();
    window.addEventListener('resize', syncOffset);
    window.visualViewport?.addEventListener('resize', syncOffset);
    window.visualViewport?.addEventListener('scroll', syncOffset);

    this.destroyRef.onDestroy(() => {
      window.removeEventListener('resize', syncOffset);
      window.visualViewport?.removeEventListener('resize', syncOffset);
      window.visualViewport?.removeEventListener('scroll', syncOffset);
    });
  }

  private computeViewportMetrics(): {
    bottomOffset: number;
    keyboardOpen: boolean;
    maxExpandedHeight: number;
  } {
    if (typeof window === 'undefined') {
      return { bottomOffset: 0, keyboardOpen: false, maxExpandedHeight: 420 };
    }
    const isDesktop = window.innerWidth >= 768;
    const vv = window.visualViewport;
    if (vv) {
      const keyboardHeight = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      if (keyboardHeight > 80) {
        return {
          bottomOffset: Math.round(keyboardHeight),
          keyboardOpen: true,
          maxExpandedHeight: Math.max(180, Math.round(vv.height - 64)),
        };
      }
      return {
        bottomOffset: isDesktop ? 0 : 57,
        keyboardOpen: false,
        maxExpandedHeight: Math.max(240, Math.round(vv.height * 0.6)),
      };
    }
    return {
      bottomOffset: isDesktop ? 0 : 57,
      keyboardOpen: false,
      maxExpandedHeight: Math.max(240, Math.round(window.innerHeight * 0.6)),
    };
  }

  onFocusIn(event: FocusEvent): void {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (!target.matches('input') || typeof target.scrollIntoView !== 'function') return;
    setTimeout(() => {
      target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    }, 260);
  }

  toggleExpanded(): void {
    this.isExpanded.update((v) => !v);
  }

  saveExpense(category: ExpenseCategory): void {
    this.expenseError.set(null);
    const rawValue =
      category === ExpenseCategory.PETROL
        ? this.petrolAmount()
        : category === ExpenseCategory.LABOUR
          ? this.labourAmount()
          : this.miscAmount();

    const amountPaise = rupeesToPaise(rawValue);
    const res = this.ledger.addExpenseEntry({
      date: this.expenseDate(),
      category,
      amountPaise,
    });

    if (!res.ok) {
      this.expenseError.set(res.error ?? 'Enter an amount greater than ₹0.00.');
      return;
    }

    if (category === ExpenseCategory.PETROL) {
      this.petrolAmount.set('');
    } else if (category === ExpenseCategory.LABOUR) {
      this.labourAmount.set('');
    } else {
      this.miscAmount.set('');
    }
  }

  formatCurrency(paise: number): string {
    return formatInr(paise);
  }
}
