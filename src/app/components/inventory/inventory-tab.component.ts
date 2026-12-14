import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  LucideAngularModule,
  Package,
  PackagePlus,
  Trash2,
  X,
} from 'lucide-angular';
import { KeepFocusedVisibleDirective } from '../../directives/keep-focused-visible.directive';
import { InventoryEntry } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import {
  bagsToKg,
  formatDateShort,
  formatInr,
  formatMonthKey,
  getTodayIsoDate,
  paiseToRupees,
  rupeesToPaise,
} from '../../utils/ledger-math.util';
import { productStyle } from '../../utils/product-style.util';
import { AddInventoryModalComponent } from './add-inventory-modal.component';

@Component({
  selector: 'app-inventory-tab',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    LucideAngularModule,
    KeepFocusedVisibleDirective,
    AddInventoryModalComponent,
  ],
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
            class="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs"
          >
            <lucide-icon [img]="PackageIcon" class="h-3.5 w-3.5 text-blue-600" />
            <span class="text-slate-600">Stock on Hand:</span>
            <span class="font-bold text-blue-900 tabular-nums">
              {{ ledger.stockOnHandBags() }} bags
            </span>
            <span class="text-blue-700 tabular-nums">
              ({{ ledger.stockOnHandKg() | number }} kg)
            </span>
          </div>

          <button
            type="button"
            (click)="openAddInventoryModal()"
            class="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-blue-700 sm:text-sm"
          >
            <lucide-icon [img]="PackagePlusIcon" class="h-4 w-4 text-blue-100" />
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
                <th class="w-[92px] max-w-[92px] px-2 py-2.5 sm:w-auto sm:max-w-none sm:px-4 sm:py-3">Product</th>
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
                <tr class="transition odd:bg-white even:bg-slate-50/75 hover:bg-slate-100/70">
                  <td class="whitespace-nowrap px-4 py-3 font-medium text-slate-900 tabular-nums">
                    {{ formatDate(entry.date) }}
                    @if (entry.notes) {
                      <p class="max-w-[180px] truncate text-xs font-normal text-slate-400">
                        {{ entry.notes }}
                      </p>
                    }
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-slate-600">
                    {{ formatMonth(entry.monthKey) }}
                  </td>
                  <td class="w-[92px] max-w-[92px] px-2 py-2.5 sm:w-auto sm:max-w-none sm:px-4 sm:py-3 sm:whitespace-nowrap">
                    <span
                      [title]="entry.productType"
                      class="inline-flex max-w-[84px] items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-tight sm:max-w-none sm:px-2.5 sm:text-xs"
                      [ngClass]="getProductStyle(entry.productType).badge"
                    >
                      <lucide-icon [img]="getProductStyle(entry.productType).icon" class="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" />
                      <span class="truncate">{{ entry.productType }}</span>
                    </span>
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
                    <div class="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        (click)="openPaymentModal(entry)"
                        class="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition"
                        [ngClass]="
                          entry.balanceDuePaise > 0
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'border-sky-200 bg-sky-50/60 text-sky-700 hover:bg-sky-100'
                        "
                      >
                        <lucide-icon
                          [img]="entry.balanceDuePaise > 0 ? CreditCardIcon : HistoryIcon"
                          class="h-3.5 w-3.5"
                        />
                        {{ entry.balanceDuePaise > 0 ? 'Pay Balance' : 'History' }}
                      </button>

                      <button
                        type="button"
                        (click)="openDeleteModal(entry)"
                        [attr.aria-label]="'Delete inventory batch from ' + formatDate(entry.date)"
                        title="Delete inventory entry"
                        class="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50/70 p-1.5 text-rose-600 transition hover:bg-rose-100"
                      >
                        <lucide-icon [img]="TrashIcon" class="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="12" class="px-4 py-8 text-center text-sm text-slate-500">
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
    <app-add-inventory-modal />

    <!-- Payment Drawer / Modal -->
    @if (activePaymentEntry(); as target) {
      <div
        appKeepFocusedVisible
        class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4"
      >
        <div class="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6">
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 class="text-base font-semibold text-slate-900">
                Source Batch Settlement ({{ formatDate(target.date) }})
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
                    <p class="font-medium text-slate-800 tabular-nums">{{ formatDate(p.date) }}</p>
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

    <!-- Delete Inventory Confirmation Modal -->
    @if (deletingEntry(); as target) {
      <div
        appKeepFocusedVisible
        class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4"
      >
        <div class="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6">
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div class="flex items-center gap-2.5">
              <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <lucide-icon [img]="TrashIcon" class="h-4 w-4" />
              </div>
              <div>
                <h3 class="text-base font-semibold text-slate-900">Delete Inventory Batch?</h3>
                <p class="text-xs text-slate-500">
                  This removes the batch and its source payment records.
                </p>
              </div>
            </div>
            <button
              type="button"
              (click)="closeDeleteModal()"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <lucide-icon [img]="XIcon" class="h-5 w-5" />
            </button>
          </div>

          <dl class="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Source</dt>
              <dd class="font-semibold text-slate-900">{{ ledger.getPartyName(target.sourceId) }}</dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Product Type</dt>
              <dd class="font-semibold text-slate-900">{{ target.productType }}</dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Purchase Date</dt>
              <dd class="font-medium text-slate-800 tabular-nums">{{ formatDate(target.date) }}</dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Quantity</dt>
              <dd class="font-semibold text-slate-900 tabular-nums">
                {{ target.bags }} bags ({{ bagsToKg(target.bags) | number }} kg)
              </dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Rate / kg</dt>
              <dd class="text-slate-800 tabular-nums">{{ formatCurrency(target.ratePerKgPaise) }}</dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Batch Total</dt>
              <dd class="font-bold text-slate-900 tabular-nums">{{ formatCurrency(target.totalAmountPaise) }}</dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Paid</dt>
              <dd class="font-semibold text-emerald-700 tabular-nums">{{ formatCurrency(target.paidAmountPaise) }}</dd>
            </div>
            <div class="flex items-center justify-between border-t border-slate-200 pt-2">
              <dt class="text-slate-600">Balance Due</dt>
              <dd
                class="font-bold tabular-nums"
                [ngClass]="target.balanceDuePaise > 0 ? 'text-amber-700' : 'text-slate-600'"
              >
                {{ formatCurrency(target.balanceDuePaise) }}
              </dd>
            </div>
          </dl>

          @if (target.bags > ledger.stockOnHandBags()) {
            <p class="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Note: Deleting {{ target.bags }} bags exceeds the current {{ ledger.stockOnHandBags() }} bags on hand and will reduce stock below 0.
            </p>
          }

          <div class="mt-5 flex justify-end gap-2">
            <button
              type="button"
              (click)="closeDeleteModal()"
              class="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              (click)="confirmDelete()"
              class="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-rose-700"
            >
              <lucide-icon [img]="TrashIcon" class="h-3.5 w-3.5" />
              Delete Batch
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class InventoryTabComponent {
  readonly ledger = inject(MockLedgerService);
  private readonly fb = inject(FormBuilder);

  readonly PackageIcon = Package;
  readonly PackagePlusIcon = PackagePlus;
  readonly CreditCardIcon = CreditCard;
  readonly HistoryIcon = History;
  readonly CheckCircleIcon = CheckCircle2;
  readonly ClockIcon = Clock;
  readonly TrashIcon = Trash2;
  readonly XIcon = X;

  readonly getProductStyle = productStyle;

  readonly paymentError = signal<string | null>(null);
  readonly activePaymentEntryId = signal<string | null>(null);
  readonly deletingEntryId = signal<string | null>(null);

  readonly activePaymentEntry = computed<InventoryEntry | null>(() => {
    const id = this.activePaymentEntryId();
    if (!id) return null;
    return this.ledger.inventoryEntries().find((e) => e.id === id) ?? null;
  });

  readonly deletingEntry = computed<InventoryEntry | null>(() => {
    const id = this.deletingEntryId();
    if (!id) return null;
    return this.ledger.inventoryEntries().find((e) => e.id === id) ?? null;
  });

  readonly paymentForm = this.fb.group({
    date: [getTodayIsoDate(), Validators.required],
    amountRupees: [0, [Validators.required, Validators.min(0.01)]],
    notes: [''],
  });

  openAddInventoryModal(): void {
    this.ledger.openAddInventoryModal();
  }

  openPaymentModal(entry: InventoryEntry): void {
    this.paymentError.set(null);
    this.activePaymentEntryId.set(entry.id);
    this.paymentForm.reset({
      date: getTodayIsoDate(),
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

  openDeleteModal(entry: InventoryEntry): void {
    this.deletingEntryId.set(entry.id);
  }

  closeDeleteModal(): void {
    this.deletingEntryId.set(null);
  }

  confirmDelete(): void {
    const entry = this.deletingEntry();
    if (!entry) return;
    this.ledger.deleteInventoryEntry(entry.id);
    this.closeDeleteModal();
  }

  bagsToKg(bags: number): number {
    return bagsToKg(bags);
  }

  formatCurrency(paise: number): string {
    return formatInr(paise);
  }

  formatDate(dateStr: string): string {
    return formatDateShort(dateStr);
  }

  formatMonth(monthKey: string): string {
    return formatMonthKey(monthKey);
  }
}
