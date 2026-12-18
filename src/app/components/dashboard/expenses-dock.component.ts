import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Coins,
  Edit3,
  Fuel,
  LucideAngularModule,
  Plus,
  Receipt,
  Search,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-angular';
import { KeepFocusedVisibleDirective } from '../../directives/keep-focused-visible.directive';
import { ExpenseCategory, ExpenseEntry, Party } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import {
  formatDateShort,
  formatInr,
  getTodayIsoDate,
  paiseToRupees,
  rupeesToPaise,
} from '../../utils/ledger-math.util';
import { expenseStyle } from '../../utils/product-style.util';

@Component({
  selector: 'app-expenses-dock',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, KeepFocusedVisibleDirective],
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
            <div
              class="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] tabular-nums sm:gap-1.5 sm:px-2.5 sm:text-xs"
            >
              <span class="text-slate-500">Today:</span>
              <span class="font-bold text-slate-900">
                {{ formatCurrency(ledger.todayExpensesPaise()) }}
              </span>
            </div>
            <div
              class="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2 py-1 text-[11px] tabular-nums sm:gap-1.5 sm:px-2.5 sm:text-xs"
            >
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
            <!-- Date & Client inside a Flex Box -->
            <div data-expense-date-client-row class="flex items-end gap-2.5">
              <!-- Date Picker (Defaults to Today) -->
              <div class="min-w-0 flex-1">
                <label class="mb-1 flex items-center justify-between gap-1.5 text-[11px] font-medium text-slate-600">
                  <span class="inline-flex min-w-0 items-center gap-1 truncate">
                    <lucide-icon [img]="CalendarIcon" class="h-3 w-3 shrink-0 text-indigo-500" />
                    <span class="truncate">Expense Date</span>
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

              <!-- Searchable Client Dropdown (with No Client option) -->
              <div class="min-w-0 flex-1">
                <label class="mb-1 flex items-center justify-between gap-1.5 text-[11px] font-medium text-slate-600">
                  <span class="inline-flex min-w-0 items-center gap-1 truncate">
                    <lucide-icon [img]="UserIcon" class="h-3 w-3 shrink-0 text-indigo-500" />
                    <span class="truncate">Client (Optional)</span>
                  </span>
                </label>
                <button
                  #clientTrigger
                  type="button"
                  aria-label="Select expense client"
                  [attr.aria-expanded]="clientDropdownOpen()"
                  (click)="toggleClientDropdown()"
                  class="flex h-[38px] w-full min-w-0 items-center justify-between gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-left text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none sm:h-[38px]"
                >
                  <span
                    class="truncate"
                    [ngClass]="selectedClient() ? 'font-medium text-slate-900' : 'text-slate-500'"
                  >
                    {{ selectedClient()?.name ?? 'No Client' }}
                  </span>
                  <lucide-icon [img]="ChevronDownIcon" class="h-4 w-4 shrink-0 text-slate-400" />
                </button>
              </div>
            </div>

            <!-- Expense Categories (Petrol, Labour, Miscellaneous) -->
            <div class="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <!-- Petrol Input + (+) Button + Edit Today Button -->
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
                  <button
                    type="button"
                    (click)="openEditTodayModal(ExpenseCategory.PETROL)"
                    aria-label="Edit today's Petrol expenses"
                    title="Edit today's Petrol expenses"
                    class="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-amber-50/70 text-amber-700 transition hover:bg-amber-100 sm:h-[34px] sm:w-[34px]"
                  >
                    <lucide-icon [img]="EditIcon" class="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <!-- Labour Input + (+) Button + Edit Today Button -->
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
                  <button
                    type="button"
                    (click)="openEditTodayModal(ExpenseCategory.LABOUR)"
                    aria-label="Edit today's Labour expenses"
                    title="Edit today's Labour expenses"
                    class="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50/70 text-sky-700 transition hover:bg-sky-100 sm:h-[34px] sm:w-[34px]"
                  >
                    <lucide-icon [img]="EditIcon" class="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <!-- Miscellaneous Input + (+) Button + Edit Today Button -->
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
                  <button
                    type="button"
                    (click)="openEditTodayModal(ExpenseCategory.MISCELLANEOUS)"
                    aria-label="Edit today's Miscellaneous expenses"
                    title="Edit today's Miscellaneous expenses"
                    class="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-violet-200 bg-violet-50/60 text-violet-700 transition hover:bg-violet-100 sm:h-[34px] sm:w-[34px]"
                  >
                    <lucide-icon [img]="EditIcon" class="h-3.5 w-3.5" />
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

    <!-- Floating Searchable Client Dropdown for Expenses (rendered outside dock to avoid backdrop-filter/overflow clipping) -->
    @if (isExpanded() && clientDropdownOpen()) {
      <div
        class="fixed inset-0 z-[55]"
        aria-hidden="true"
        (click)="closeClientDropdown()"
      ></div>
      <div
        data-expense-client-dropdown
        [ngStyle]="clientDropdownPositionStyle()"
        class="fixed z-[56] flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
      >
        <div class="relative shrink-0 border-b border-slate-100 p-2">
          <lucide-icon
            [img]="SearchIcon"
            class="pointer-events-none absolute top-1/2 left-4 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            aria-label="Search expense client"
            [ngModel]="clientSearch()"
            (ngModelChange)="clientSearch.set($event)"
            placeholder="Search client..."
            class="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-2.5 pl-7 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto py-1" data-expense-client-options>
          <!-- No Client Option -->
          <button
            type="button"
            data-expense-client-option="NONE"
            (click)="selectClient(null)"
            class="flex w-full items-center justify-between border-b border-slate-100 px-3 py-2 text-left text-xs transition hover:bg-slate-50"
            [ngClass]="
              selectedClientId() === null
                ? 'bg-indigo-50/60 font-semibold text-indigo-700'
                : 'text-slate-700'
            "
          >
            <span class="truncate">No Client (General)</span>
            @if (selectedClientId() === null) {
              <lucide-icon [img]="CheckIcon" class="h-3.5 w-3.5 shrink-0 text-indigo-600" />
            }
          </button>

          @for (client of filteredClients(); track client.id) {
            <button
              type="button"
              [attr.data-expense-client-option]="client.id"
              (click)="selectClient(client.id)"
              class="flex w-full items-center justify-between px-3 py-2 text-left text-xs transition hover:bg-slate-50"
              [ngClass]="
                selectedClientId() === client.id
                  ? 'bg-slate-50 font-semibold text-indigo-700'
                  : 'text-slate-700'
              "
            >
              <div class="min-w-0">
                <p class="truncate">{{ client.name }}</p>
                @if (client.location) {
                  <p class="truncate text-[11px] font-normal text-slate-400">
                    {{ client.location }}
                  </p>
                }
              </div>
              @if (selectedClientId() === client.id) {
                <lucide-icon [img]="CheckIcon" class="h-3.5 w-3.5 shrink-0 text-indigo-600" />
              }
            </button>
          } @empty {
            <p class="px-3 py-2.5 text-center text-xs text-slate-400">
              No matching clients.
            </p>
          }
        </div>
      </div>
    }

    <!-- Edit Today's Expenses Modal -->
    @if (editingCategory(); as category) {
      @let style = getExpenseStyle(category);
      <div
        appKeepFocusedVisible
        class="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4"
      >
        <div
          data-edit-today-expenses-modal
          class="max-h-[85dvh] w-full max-w-md overflow-x-hidden overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6"
        >
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div class="flex items-center gap-2.5">
              <div
                class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                [ngClass]="style.iconBox"
              >
                <lucide-icon [img]="style.icon" class="h-4 w-4" />
              </div>
              <div>
                <h3 class="text-base font-semibold text-slate-900">
                  Edit Today's {{ style.label }} Expenses
                </h3>
                <p class="text-xs text-slate-500 tabular-nums">
                  {{ formatDate(todayDate) }} • Today's {{ style.label }}:
                  <strong class="text-slate-800">{{ formatCurrency(editingCategoryTodayTotalPaise()) }}</strong>
                </p>
              </div>
            </div>
            <button
              type="button"
              (click)="closeEditTodayModal()"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <lucide-icon [img]="XIcon" class="h-5 w-5" />
            </button>
          </div>

          <div class="mt-4 space-y-2.5">
            @for (entry of todayEntriesForEditingCategory(); track entry.id; let idx = $index) {
              <div
                [attr.data-today-expense-row]="entry.id"
                class="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-2.5"
              >
                <div class="min-w-0 flex-1">
                  <div class="mb-1 flex items-center justify-between gap-2 text-[11px]">
                    <span class="font-semibold text-slate-500 tabular-nums">#{{ idx + 1 }}</span>
                    <span class="truncate font-medium text-indigo-700">
                      {{ entry.clientId ? ledger.getPartyName(entry.clientId) : 'No Client' }}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputmode="decimal"
                    [attr.aria-label]="style.label + ' expense entry ' + (idx + 1)"
                    [ngModel]="getEditDraft(entry)"
                    (ngModelChange)="setEditDraft(entry.id, $event)"
                    (keydown.enter)="updateTodayExpense(entry)"
                    class="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-900 tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  (click)="updateTodayExpense(entry)"
                  [attr.aria-label]="'Update ' + style.label + ' expense ' + (idx + 1)"
                  class="inline-flex h-[38px] shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white transition hover:bg-slate-800 sm:h-[34px]"
                >
                  <lucide-icon [img]="CheckIcon" class="h-3.5 w-3.5" />
                  Update
                </button>
                <button
                  type="button"
                  (click)="deleteTodayExpense(entry)"
                  [attr.aria-label]="'Delete ' + style.label + ' expense ' + (idx + 1)"
                  title="Delete expense"
                  class="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/70 text-rose-600 transition hover:bg-rose-100 sm:h-[34px] sm:w-[34px]"
                >
                  <lucide-icon [img]="TrashIcon" class="h-3.5 w-3.5" />
                </button>
              </div>
            } @empty {
              <p class="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-6 text-center text-xs text-slate-500">
                No {{ style.label }} expenses recorded for today ({{ formatDate(todayDate) }}).
              </p>
            }

            @if (editModalError()) {
              <p class="text-xs font-medium text-rose-600">{{ editModalError() }}</p>
            }
          </div>

          <div class="mt-5 flex justify-end">
            <button
              type="button"
              (click)="closeEditTodayModal()"
              class="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ExpensesDockComponent implements OnInit {
  readonly ledger = inject(MockLedgerService);
  private readonly destroyRef = inject(DestroyRef);

  readonly ExpenseCategory = ExpenseCategory;
  readonly ReceiptIcon = Receipt;
  readonly CalendarIcon = Calendar;
  readonly FuelIcon = Fuel;
  readonly UserIcon = User;
  readonly UsersIcon = Users;
  readonly CoinsIcon = Coins;
  readonly PlusIcon = Plus;
  readonly EditIcon = Edit3;
  readonly CheckIcon = Check;
  readonly TrashIcon = Trash2;
  readonly SearchIcon = Search;
  readonly ChevronUpIcon = ChevronUp;
  readonly ChevronDownIcon = ChevronDown;
  readonly XIcon = X;

  readonly clientTriggerRef = viewChild<ElementRef<HTMLElement>>('clientTrigger');

  readonly todayDate = getTodayIsoDate();
  readonly isExpanded = signal<boolean>(false);
  readonly expenseDate = signal<string>(this.todayDate);
  readonly selectedClientId = signal<string | null>(null);
  readonly clientDropdownOpen = signal<boolean>(false);
  readonly clientSearch = signal<string>('');
  readonly clientDropdownPositionStyle = signal<Record<string, string>>({
    left: '12px',
    right: '12px',
    bottom: '220px',
    maxHeight: '220px',
  });

  readonly selectedClient = computed<Party | null>(() => {
    const id = this.selectedClientId();
    return id ? (this.ledger.clients().find((c) => c.id === id) ?? null) : null;
  });

  readonly filteredClients = computed<Party[]>(() => {
    const q = this.clientSearch().trim().toLowerCase();
    const list = this.ledger.clients();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.location?.toLowerCase().includes(q) ?? false),
    );
  });

  readonly petrolAmount = signal<string | number>('');
  readonly labourAmount = signal<string | number>('');
  readonly miscAmount = signal<string | number>('');
  readonly expenseError = signal<string | null>(null);

  readonly editingCategory = signal<ExpenseCategory | null>(null);
  readonly editDrafts = signal<Record<string, string | number>>({});
  readonly editModalError = signal<string | null>(null);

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

  readonly todayEntriesForEditingCategory = computed<ExpenseEntry[]>(() => {
    const category = this.editingCategory();
    if (!category) return [];
    return this.ledger
      .expenseEntries()
      .filter((e) => e.category === category && e.date === this.todayDate);
  });

  readonly editingCategoryTodayTotalPaise = computed(() =>
    this.todayEntriesForEditingCategory().reduce((sum, e) => sum + e.amountPaise, 0),
  );

  ngOnInit(): void {
    if (typeof window === 'undefined') return;

    const syncOffset = () => {
      const m = this.computeViewportMetrics();
      this.bottomOffsetPx.set(m.bottomOffset);
      this.keyboardOpen.set(m.keyboardOpen);
      this.expandedMaxHeightPx.set(m.maxExpandedHeight);
      if (this.clientDropdownOpen()) {
        this.updateClientDropdownPosition();
      }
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

  private getMobileBottomNavHeight(): number {
    if (typeof document === 'undefined') return 57;
    const nav = document.querySelector('nav[data-mobile-bottom-nav]');
    const h = nav?.getBoundingClientRect().height ?? 0;
    return h > 0 ? Math.round(h) : 57;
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
    const mobileNavHeight = isDesktop ? 0 : this.getMobileBottomNavHeight();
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
        bottomOffset: mobileNavHeight,
        keyboardOpen: false,
        maxExpandedHeight: Math.max(240, Math.round(vv.height * 0.6)),
      };
    }
    return {
      bottomOffset: mobileNavHeight,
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
    if (!this.isExpanded()) {
      this.clientDropdownOpen.set(false);
    }
  }

  toggleClientDropdown(): void {
    const next = !this.clientDropdownOpen();
    this.clientDropdownOpen.set(next);
    if (next) {
      this.clientSearch.set('');
      this.updateClientDropdownPosition();
    }
  }

  closeClientDropdown(): void {
    this.clientDropdownOpen.set(false);
  }

  selectClient(clientId: string | null): void {
    this.selectedClientId.set(clientId);
    this.clientDropdownOpen.set(false);
    this.clientSearch.set('');
  }

  private updateClientDropdownPosition(): void {
    if (typeof window === 'undefined') return;
    const trigger = this.clientTriggerRef()?.nativeElement;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    if (rect.height <= 0) {
      this.clientDropdownPositionStyle.set({
        left: '12px',
        right: '12px',
        bottom: '220px',
        maxHeight: '220px',
      });
      return;
    }

    const vv = window.visualViewport;
    const viewportWidth = vv ? vv.width : window.innerWidth;
    const vvTop = vv ? vv.offsetTop : 0;
    const width = Math.min(viewportWidth - 24, Math.max(rect.width, 230));
    const left = Math.max(12, Math.min(rect.right - width, viewportWidth - width - 12));
    const bottom = Math.max(8, window.innerHeight - rect.top + 6);
    const availableAbove = Math.floor(rect.top - vvTop - 16);
    const maxHeight = Math.max(120, Math.min(240, availableAbove));

    this.clientDropdownPositionStyle.set({
      left: `${Math.round(left)}px`,
      width: `${Math.round(width)}px`,
      bottom: `${Math.round(bottom)}px`,
      maxHeight: `${Math.round(maxHeight)}px`,
    });
  }

  openEditTodayModal(category: ExpenseCategory): void {
    this.editModalError.set(null);
    this.editingCategory.set(category);
    const entries = this.ledger
      .expenseEntries()
      .filter((e) => e.category === category && e.date === this.todayDate);
    const nextDrafts: Record<string, string | number> = {};
    for (const e of entries) {
      nextDrafts[e.id] = paiseToRupees(e.amountPaise);
    }
    this.editDrafts.set(nextDrafts);
  }

  closeEditTodayModal(): void {
    this.editingCategory.set(null);
    this.editModalError.set(null);
  }

  getEditDraft(entry: ExpenseEntry): string | number {
    const drafts = this.editDrafts();
    return entry.id in drafts ? drafts[entry.id] : paiseToRupees(entry.amountPaise);
  }

  setEditDraft(entryId: string, value: string | number): void {
    this.editDrafts.update((d) => ({ ...d, [entryId]: value }));
  }

  updateTodayExpense(entry: ExpenseEntry): void {
    this.editModalError.set(null);
    const amountPaise = rupeesToPaise(this.getEditDraft(entry));
    const res = this.ledger.updateExpenseEntry({
      expenseId: entry.id,
      amountPaise,
    });
    if (!res.ok) {
      this.editModalError.set(res.error ?? 'Enter an amount greater than ₹0.00.');
      return;
    }
    this.setEditDraft(entry.id, paiseToRupees(amountPaise));
  }

  deleteTodayExpense(entry: ExpenseEntry): void {
    this.editModalError.set(null);
    this.ledger.deleteExpenseEntry(entry.id);
    this.editDrafts.update((d) => {
      const copy = { ...d };
      delete copy[entry.id];
      return copy;
    });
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
      clientId: this.selectedClientId(),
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

  getExpenseStyle(category: ExpenseCategory) {
    return expenseStyle(category);
  }

  formatDate(dateStr: string): string {
    return formatDateShort(dateStr);
  }

  formatCurrency(paise: number): string {
    return formatInr(paise);
  }
}
