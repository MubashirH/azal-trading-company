import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  LucideAngularModule,
  PackagePlus,
  X,
} from 'lucide-angular';
import { InventoryEntry, PaymentMode } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import {
  BAG_WEIGHT_KG,
  bagsToKg,
  calculateBagTotalPaise,
  calculateSettlementAmounts,
  formatInr,
  formatMonthKey,
  paiseToRupees,
  rupeesToPaise,
} from '../../utils/ledger-math.util';

@Component({
  selector: 'app-inventory-tab',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, LucideAngularModule],
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 class="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Bag Inventory Ledger
          </h1>
          <p class="text-sm text-slate-500">
            Record 25 kg bag purchases from {{ ledger.sourceParty()?.name ?? 'Single Source' }} at
            per-kg rates and settle partial balances.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <div
            class="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2 text-xs"
          >
            <span class="text-slate-500">Stock on Hand:</span>
            <span class="font-bold text-indigo-900 tabular-nums">
              {{ ledger.stockOnHandBags() }} bags
            </span>
            <span class="text-indigo-700 tabular-nums">
              ({{ ledger.stockOnHandKg() | number }} kg)
            </span>
          </div>

          <button
            type="button"
            (click)="openAddInventoryModal()"
            class="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-slate-800 sm:text-sm"
          >
            <lucide-icon [img]="PackagePlusIcon" class="h-4 w-4" />
            Add Inventory Entry
          </button>
        </div>
      </div>

      <!-- Inventory Entries Table -->
      <section class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        <div class="flex flex-col gap-2 border-b border-slate-200 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 class="text-sm font-semibold text-slate-900">Inventory Entries</h2>
            <p class="text-xs text-slate-500">
              Showing {{ ledger.filteredInventoryEntries().length }} batch(es)
              ({{ ledger.periodInventoryBags() }} bags • {{ formatCurrency(ledger.periodInventoryCostPaise()) }})
            </p>
          </div>
          <span class="text-xs text-slate-500 tabular-nums">
            Period Paid: {{ formatCurrency(ledger.periodInventoryPaidPaise()) }}
          </span>
        </div>

        <div class="overflow-x-auto">
          <table class="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
            <thead class="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
              <tr>
                <th class="px-4 py-3">Date</th>
                <th class="px-4 py-3">Month</th>
                <th class="px-4 py-3">Source</th>
                <th class="px-4 py-3 text-right">Bags</th>
                <th class="px-4 py-3 text-right">Kg Eqv</th>
                <th class="px-4 py-3 text-right">Rate/kg</th>
                <th class="px-4 py-3 text-right">Total</th>
                <th class="px-4 py-3 text-right">Paid</th>
                <th class="px-4 py-3 text-right">Balance</th>
                <th class="px-4 py-3">Status</th>
                <th class="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 bg-white">
              @for (entry of ledger.filteredInventoryEntries(); track entry.id) {
                <tr class="transition hover:bg-slate-50/80">
                  <td class="whitespace-nowrap px-4 py-3 font-medium text-slate-900 tabular-nums">
                    {{ entry.date }}
                    @if (entry.notes) {
                      <p class="max-w-[180px] truncate text-xs font-normal text-slate-400">
                        {{ entry.notes }}
                      </p>
                    }
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-slate-600">
                    {{ formatMonth(entry.monthKey) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-slate-800">
                    {{ ledger.getPartyName(entry.sourceId) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                    {{ entry.bags }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right text-slate-600 tabular-nums">
                    {{ bagsToKg(entry.bags) | number }} kg
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right text-slate-700 tabular-nums">
                    {{ formatCurrency(entry.ratePerKgPaise) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                    {{ formatCurrency(entry.totalAmountPaise) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right text-emerald-700 tabular-nums">
                    {{ formatCurrency(entry.paidAmountPaise) }}
                  </td>
                  <td
                    class="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums"
                    [ngClass]="entry.balanceDuePaise > 0 ? 'text-amber-700' : 'text-slate-400'"
                  >
                    {{ formatCurrency(entry.balanceDuePaise) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-3">
                    @if (entry.balanceDuePaise === 0) {
                      <span
                        class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20"
                      >
                        <lucide-icon [img]="CheckCircleIcon" class="h-3 w-3" />
                        SETTLED
                      </span>
                    } @else {
                      <span
                        class="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-amber-600/20"
                      >
                        <lucide-icon [img]="ClockIcon" class="h-3 w-3" />
                        PARTIAL
                      </span>
                    }
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right">
                    <button
                      type="button"
                      (click)="openPaymentModal(entry)"
                      class="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition"
                      [ngClass]="
                        entry.balanceDuePaise > 0
                          ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      "
                    >
                      <lucide-icon
                        [img]="entry.balanceDuePaise > 0 ? CreditCardIcon : HistoryIcon"
                        class="h-3.5 w-3.5"
                      />
                      {{ entry.balanceDuePaise > 0 ? 'Pay Balance' : 'History' }}
                    </button>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="11" class="px-4 py-8 text-center text-sm text-slate-500">
                    No inventory entries match the selected month filter.
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <!-- Add Inventory Modal -->
    @if (showAddModal()) {
      <div class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4">
        <div class="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div class="flex items-center gap-2">
              <lucide-icon [img]="PackagePlusIcon" class="h-4 w-4 text-indigo-600" />
              <div>
                <h3 class="text-base font-semibold text-slate-900">Add 25 kg Bag Inventory Entry</h3>
                <p class="text-xs text-slate-500">
                  Single-source batch at per-kg rate (1 bag = {{ BAG_WEIGHT_KG }} kg)
                </p>
              </div>
            </div>
            <button
              type="button"
              (click)="closeAddInventoryModal()"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <lucide-icon [img]="XIcon" class="h-5 w-5" />
            </button>
          </div>

          <form [formGroup]="inventoryForm" (ngSubmit)="submitInventory()" class="mt-4 space-y-4">
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <!-- Date -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Purchase Date</label>
                <input
                  type="date"
                  formControlName="date"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>

              <!-- Source -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Single Source</label>
                <select
                  formControlName="sourceId"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                >
                  @if (ledger.sourceParty(); as src) {
                    <option [value]="src.id">{{ src.name }}</option>
                  }
                </select>
              </div>

              <!-- Bags -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">
                  Quantity (25 kg Bags)
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  formControlName="bags"
                  placeholder="e.g. 20"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
                @if (bagsControl.touched && bagsControl.invalid) {
                  <p class="mt-1 text-xs text-rose-600">Enter an integer ≥ 1 bag.</p>
                }
              </div>

              <!-- Rate per Kg -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Rate (₹ per kg)</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  formControlName="ratePerKgRupees"
                  placeholder="e.g. 52.00"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
                @if (rateControl.touched && rateControl.invalid) {
                  <p class="mt-1 text-xs text-rose-600">Enter rate/kg &gt; ₹0.</p>
                }
              </div>

              <!-- Settlement Mode -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Settlement Mode</label>
                <select
                  formControlName="paymentMode"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                >
                  <option [value]="PaymentMode.FULL_PAYMENT">FULL_PAYMENT</option>
                  <option [value]="PaymentMode.PARTIAL_PAYMENT">PARTIAL_PAYMENT</option>
                </select>
              </div>

              @if (formValue()?.paymentMode === PaymentMode.PARTIAL_PAYMENT) {
                <div>
                  <label class="mb-1 block text-xs font-medium text-slate-700">
                    Initial Paid Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    formControlName="paidAmountRupees"
                    placeholder="Must be less than total"
                    class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                  />
                  @if (inventoryForm.hasError('partialExceedsTotal')) {
                    <p class="mt-1 text-xs text-rose-600">
                      Partial payment must be strictly less than total ({{ formatCurrency(livePreview().totalPaise) }}).
                    </p>
                  }
                </div>
              }
            </div>

            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">Notes (Optional)</label>
              <input
                type="text"
                formControlName="notes"
                placeholder="Lot number, transport memo, or batch note"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
            </div>

            <!-- Live Calculation Preview -->
            <div class="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs sm:grid-cols-4">
              <div>
                <span class="block text-slate-500">Weight Eqv</span>
                <span class="mt-0.5 block font-semibold text-slate-900 tabular-nums">
                  {{ livePreview().bags }} × {{ BAG_WEIGHT_KG }} = {{ livePreview().kg | number }} kg
                </span>
              </div>
              <div>
                <span class="block text-slate-500">Total Amount</span>
                <span class="mt-0.5 block font-bold text-slate-900 tabular-nums">
                  {{ formatCurrency(livePreview().totalPaise) }}
                </span>
              </div>
              <div>
                <span class="block text-slate-500">Paid Now</span>
                <span class="mt-0.5 block font-semibold text-emerald-700 tabular-nums">
                  {{ formatCurrency(livePreview().paidPaise) }}
                </span>
              </div>
              <div>
                <span class="block text-slate-500">Balance Due</span>
                <span
                  class="mt-0.5 block font-semibold tabular-nums"
                  [ngClass]="livePreview().balancePaise > 0 ? 'text-amber-700' : 'text-slate-600'"
                >
                  {{ formatCurrency(livePreview().balancePaise) }}
                </span>
              </div>
            </div>

            @if (formError()) {
              <p class="text-xs font-medium text-rose-600">{{ formError() }}</p>
            }

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                (click)="closeAddInventoryModal()"
                class="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                [disabled]="inventoryForm.invalid"
                class="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <lucide-icon [img]="PackagePlusIcon" class="h-4 w-4" />
                Save Inventory Entry
              </button>
            </div>
          </form>
        </div>
      </div>
    }

    <!-- Payment Drawer / Modal -->
    @if (activePaymentEntry(); as target) {
      <div class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4">
        <div class="w-full max-w-lg rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 class="text-base font-semibold text-slate-900">
                Source Batch Settlement ({{ target.date }})
              </h3>
              <p class="text-xs text-slate-500">
                {{ target.bags }} bags ({{ bagsToKg(target.bags) }} kg) @
                {{ formatCurrency(target.ratePerKgPaise) }}/kg
              </p>
            </div>
            <button
              type="button"
              (click)="closePaymentModal()"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <lucide-icon [img]="XIcon" class="h-5 w-5" />
            </button>
          </div>

          <div class="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs">
            <div>
              <p class="text-slate-500">Total</p>
              <p class="mt-0.5 font-semibold text-slate-900 tabular-nums">
                {{ formatCurrency(target.totalAmountPaise) }}
              </p>
            </div>
            <div>
              <p class="text-slate-500">Paid</p>
              <p class="mt-0.5 font-semibold text-emerald-700 tabular-nums">
                {{ formatCurrency(target.paidAmountPaise) }}
              </p>
            </div>
            <div>
              <p class="text-slate-500">Balance Due</p>
              <p class="mt-0.5 font-bold text-amber-700 tabular-nums">
                {{ formatCurrency(target.balanceDuePaise) }}
              </p>
            </div>
          </div>

          @if (target.balanceDuePaise > 0) {
            <form [formGroup]="paymentForm" (ngSubmit)="submitPayment()" class="mt-4 space-y-3">
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label class="mb-1 block text-xs font-medium text-slate-700">Payment Date</label>
                  <input
                    type="date"
                    formControlName="date"
                    class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label class="mb-1 block text-xs font-medium text-slate-700">
                    Amount (₹) — max {{ formatCurrency(target.balanceDuePaise) }}
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    formControlName="amountRupees"
                    class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Notes</label>
                <input
                  type="text"
                  formControlName="notes"
                  placeholder="UTR / bank reference"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              @if (paymentError()) {
                <p class="text-xs font-medium text-rose-600">{{ paymentError() }}</p>
              }

              <div class="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  (click)="closePaymentModal()"
                  class="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  [disabled]="paymentForm.invalid"
                  class="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-45"
                >
                  Record Payment
                </button>
              </div>
            </form>
          }

          <!-- Payment History -->
          <div class="mt-5 border-t border-slate-100 pt-3">
            <h4 class="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Payment History
            </h4>
            <div class="mt-2 max-h-40 space-y-2 overflow-y-auto">
              @for (p of ledger.getPaymentsForTarget('INVENTORY', target.id); track p.id) {
                <div
                  class="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2 text-xs"
                >
                  <div>
                    <p class="font-medium text-slate-800 tabular-nums">{{ p.date }}</p>
                    <p class="text-slate-500">{{ p.notes || 'Payment' }}</p>
                  </div>
                  <span class="font-semibold text-emerald-700 tabular-nums">
                    {{ formatCurrency(p.amountPaise) }}
                  </span>
                </div>
              } @empty {
                <p class="text-xs text-slate-400">No payments recorded yet.</p>
              }
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class InventoryTabComponent {
  readonly ledger = inject(MockLedgerService);
  private readonly fb = inject(FormBuilder);

  readonly PaymentMode = PaymentMode;
  readonly BAG_WEIGHT_KG = BAG_WEIGHT_KG;

  readonly PackagePlusIcon = PackagePlus;
  readonly CreditCardIcon = CreditCard;
  readonly HistoryIcon = History;
  readonly CheckCircleIcon = CheckCircle2;
  readonly ClockIcon = Clock;
  readonly XIcon = X;

  readonly showAddModal = signal<boolean>(false);
  readonly formError = signal<string | null>(null);
  readonly paymentError = signal<string | null>(null);
  readonly activePaymentEntryId = signal<string | null>(null);

  readonly activePaymentEntry = computed<InventoryEntry | null>(() => {
    const id = this.activePaymentEntryId();
    if (!id) return null;
    return this.ledger.inventoryEntries().find((e) => e.id === id) ?? null;
  });

  readonly inventoryForm = this.fb.group(
    {
      date: ['2026-12-12', Validators.required],
      sourceId: ['src-1', Validators.required],
      bags: [10, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]],
      ratePerKgRupees: [52, [Validators.required, Validators.min(0.01)]],
      paymentMode: [PaymentMode.FULL_PAYMENT as PaymentMode, Validators.required],
      paidAmountRupees: [0, [Validators.min(0)]],
      notes: [''],
    },
    { validators: [this.validatePartialPayment] },
  );

  readonly paymentForm = this.fb.group({
    date: ['2026-12-12', Validators.required],
    amountRupees: [0, [Validators.required, Validators.min(0.01)]],
    notes: [''],
  });

  readonly formValue = toSignal(this.inventoryForm.valueChanges, {
    initialValue: this.inventoryForm.getRawValue(),
  });

  readonly livePreview = computed(() => {
    const val = this.formValue();
    const bags = Math.max(0, Math.trunc(Number(val?.bags) || 0));
    const ratePaise = rupeesToPaise(val?.ratePerKgRupees);
    const totalPaise = calculateBagTotalPaise(bags, ratePaise);
    const mode = val?.paymentMode ?? PaymentMode.FULL_PAYMENT;
    const partialPaise = rupeesToPaise(val?.paidAmountRupees);
    const settlement = calculateSettlementAmounts(totalPaise, mode, partialPaise);

    return {
      bags,
      kg: bagsToKg(bags),
      totalPaise,
      paidPaise: settlement.paidAmountPaise,
      balancePaise: settlement.balanceDuePaise,
    };
  });

  constructor() {
    effect(() => {
      const src = this.ledger.sourceParty();
      if (src && !this.inventoryForm.controls.sourceId.value) {
        this.inventoryForm.controls.sourceId.setValue(src.id);
      }
    });
  }

  get bagsControl() {
    return this.inventoryForm.controls.bags;
  }

  get rateControl() {
    return this.inventoryForm.controls.ratePerKgRupees;
  }

  private validatePartialPayment(group: AbstractControl): ValidationErrors | null {
    const mode = group.get('paymentMode')?.value;
    if (mode !== PaymentMode.PARTIAL_PAYMENT) {
      return null;
    }
    const bags = Math.max(0, Math.trunc(Number(group.get('bags')?.value) || 0));
    const ratePaise = rupeesToPaise(group.get('ratePerKgRupees')?.value);
    const totalPaise = calculateBagTotalPaise(bags, ratePaise);
    const paidPaise = rupeesToPaise(group.get('paidAmountRupees')?.value);

    if (totalPaise > 0 && paidPaise >= totalPaise) {
      return { partialExceedsTotal: true };
    }
    return null;
  }

  openAddInventoryModal(): void {
    this.formError.set(null);
    this.inventoryForm.reset({
      date: '2026-12-12',
      sourceId: this.ledger.sourceParty()?.id ?? 'src-1',
      bags: 10,
      ratePerKgRupees: 52,
      paymentMode: PaymentMode.FULL_PAYMENT,
      paidAmountRupees: 0,
      notes: '',
    });
    this.showAddModal.set(true);
  }

  closeAddInventoryModal(): void {
    this.showAddModal.set(false);
  }

  submitInventory(): void {
    this.formError.set(null);
    if (this.inventoryForm.invalid) {
      this.inventoryForm.markAllAsTouched();
      return;
    }

    const v = this.inventoryForm.getRawValue();
    const result = this.ledger.addInventoryEntry({
      date: v.date!,
      sourceId: v.sourceId!,
      bags: Number(v.bags),
      ratePerKgPaise: rupeesToPaise(v.ratePerKgRupees),
      paymentMode: v.paymentMode!,
      paidAmountPaise: rupeesToPaise(v.paidAmountRupees),
      notes: v.notes ?? undefined,
    });

    if (!result.ok) {
      this.formError.set(result.error ?? 'Failed to add inventory entry.');
      return;
    }

    this.closeAddInventoryModal();
  }

  openPaymentModal(entry: InventoryEntry): void {
    this.paymentError.set(null);
    this.activePaymentEntryId.set(entry.id);
    this.paymentForm.reset({
      date: '2026-12-12',
      amountRupees: paiseToRupees(entry.balanceDuePaise),
      notes: '',
    });
  }

  closePaymentModal(): void {
    this.activePaymentEntryId.set(null);
  }

  submitPayment(): void {
    this.paymentError.set(null);
    const entry = this.activePaymentEntry();
    if (!entry || this.paymentForm.invalid) return;

    const v = this.paymentForm.getRawValue();
    const res = this.ledger.recordInventoryPayment({
      inventoryId: entry.id,
      date: v.date!,
      amountPaise: rupeesToPaise(v.amountRupees),
      notes: v.notes ?? undefined,
    });

    if (!res.ok) {
      this.paymentError.set(res.error ?? 'Failed to record payment.');
      return;
    }

    this.closePaymentModal();
  }

  bagsToKg(bags: number): number {
    return bagsToKg(bags);
  }

  formatCurrency(paise: number): string {
    return formatInr(paise);
  }

  formatMonth(monthKey: string): string {
    return formatMonthKey(monthKey);
  }
}
