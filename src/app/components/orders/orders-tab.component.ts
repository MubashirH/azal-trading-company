import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  LucideAngularModule,
  RotateCcw,
  ShoppingCart,
  X,
} from 'lucide-angular';
import { BagEditPreview, ClientOrder, PaymentMode } from '../../models/ledger.models';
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

type OrderStatusFilter = 'ALL' | 'SETTLED' | 'DUE' | 'OVERPAID';

@Component({
  selector: 'app-orders-tab',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule, LucideAngularModule],
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 class="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Client Orders & Bag Returns
          </h1>
          <p class="text-sm text-slate-500">
            Create 25 kg bag orders at per-kg rates, record follow-up payments, or edit bags downward
            to return stock.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <div
            class="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs shadow-2xs"
          >
            <span class="text-slate-500">Available Stock:</span>
            <span
              class="font-bold tabular-nums"
              [ngClass]="ledger.stockOnHandBags() > 0 ? 'text-emerald-700' : 'text-rose-600'"
            >
              {{ ledger.stockOnHandBags() }} bags ({{ ledger.stockOnHandKg() | number }} kg)
            </span>
          </div>

          <button
            type="button"
            (click)="openCreateOrderModal()"
            class="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-slate-800 sm:text-sm"
          >
            <lucide-icon [img]="ShoppingCartIcon" class="h-4 w-4" />
            New Client Order
          </button>
        </div>
      </div>

      <!-- Filterable Client Orders Table -->
      <section class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        <div
          class="flex flex-col gap-3 border-b border-slate-200 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <div>
            <h2 class="text-sm font-semibold text-slate-900">Client Orders</h2>
            <p class="text-xs text-slate-500">
              Showing {{ filteredOrders().length }} order(s) • Total
              {{ formatCurrency(filteredRevenuePaise()) }}
            </p>
          </div>

          <!-- Table Filters -->
          <div class="flex flex-wrap items-center gap-2">
            <select
              [ngModel]="clientFilter()"
              (ngModelChange)="clientFilter.set($event)"
              class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="ALL">All Clients</option>
              @for (c of ledger.clients(); track c.id) {
                <option [value]="c.id">{{ c.name }}</option>
              }
            </select>

            <select
              [ngModel]="statusFilter()"
              (ngModelChange)="statusFilter.set($event)"
              class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="ALL">All Statuses</option>
              <option value="DUE">Balance Due</option>
              <option value="SETTLED">Settled</option>
              <option value="OVERPAID">Overpaid / Credit</option>
            </select>
          </div>
        </div>

        <div class="overflow-x-auto">
          <table class="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
            <thead class="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
              <tr>
                <th class="px-4 py-3">Date</th>
                <th class="px-4 py-3">Client</th>
                <th class="px-4 py-3 text-right">Bags</th>
                <th class="px-4 py-3 text-right">Kg</th>
                <th class="px-4 py-3 text-right">Rate/kg</th>
                <th class="px-4 py-3 text-right">Total</th>
                <th class="px-4 py-3 text-right">Paid</th>
                <th class="px-4 py-3 text-right">Balance / Credit</th>
                <th class="px-4 py-3">Status</th>
                <th class="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 bg-white">
              @for (order of filteredOrders(); track order.id) {
                <tr
                  class="transition hover:bg-slate-50/80"
                  [ngClass]="order.overpaymentPaise > 0 ? 'bg-rose-50/30' : ''"
                >
                  <td class="whitespace-nowrap px-4 py-3 font-medium text-slate-900 tabular-nums">
                    {{ order.date }}
                    <span class="block text-[11px] font-normal text-slate-400">
                      {{ formatMonth(order.monthKey) }}
                    </span>
                  </td>
                  <td class="px-4 py-3">
                    <p class="font-medium text-slate-900">
                      {{ ledger.getPartyName(order.clientId) }}
                    </p>
                    @if (order.notes) {
                      <p class="max-w-[210px] truncate text-xs text-slate-400">{{ order.notes }}</p>
                    }
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                    <span class="font-semibold text-slate-900">{{ order.bags }}</span>
                    @if (order.bags < order.originalBags) {
                      <span
                        class="mt-0.5 block text-[11px] font-medium text-indigo-600"
                        title="Bags returned to stock"
                      >
                        was {{ order.originalBags }} (−{{ order.originalBags - order.bags }})
                      </span>
                    }
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right text-slate-600 tabular-nums">
                    {{ bagsToKg(order.bags) | number }} kg
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right text-slate-700 tabular-nums">
                    {{ formatCurrency(order.ratePerKgPaise) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                    {{ formatCurrency(order.totalAmountPaise) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right text-emerald-700 tabular-nums">
                    {{ formatCurrency(order.paidAmountPaise) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                    @if (order.overpaymentPaise > 0) {
                      <span class="text-rose-600">
                        +{{ formatCurrency(order.overpaymentPaise) }} credit
                      </span>
                    } @else if (order.balanceDuePaise > 0) {
                      <span class="text-amber-700">{{ formatCurrency(order.balanceDuePaise) }}</span>
                    } @else {
                      <span class="text-slate-400">₹0.00</span>
                    }
                  </td>
                  <td class="whitespace-nowrap px-4 py-3">
                    @if (order.overpaymentPaise > 0) {
                      <span
                        class="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-rose-600/20"
                      >
                        <lucide-icon [img]="AlertTriangleIcon" class="h-3 w-3" />
                        OVERPAID
                      </span>
                    } @else if (order.balanceDuePaise > 0) {
                      <span
                        class="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-amber-600/20"
                      >
                        <lucide-icon [img]="ClockIcon" class="h-3 w-3" />
                        PARTIAL
                      </span>
                    } @else {
                      <span
                        class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20"
                      >
                        <lucide-icon [img]="CheckCircleIcon" class="h-3 w-3" />
                        SETTLED
                      </span>
                    }
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right">
                    <div class="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        (click)="openEditBagsModal(order)"
                        class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                      >
                        <lucide-icon [img]="EditIcon" class="h-3.5 w-3.5 text-indigo-600" />
                        Edit Bags
                      </button>

                      @if (order.balanceDuePaise > 0) {
                        <button
                          type="button"
                          (click)="openOrderPaymentModal(order)"
                          class="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100"
                        >
                          <lucide-icon [img]="CreditCardIcon" class="h-3.5 w-3.5" />
                          Pay
                        </button>
                      }
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="10" class="px-4 py-8 text-center text-sm text-slate-500">
                    No client orders match the active filters.
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <!-- Create Client Order Modal -->
    @if (showCreateOrderModal()) {
      <div class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4">
        <div class="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div class="flex items-center gap-2">
              <lucide-icon [img]="ShoppingCartIcon" class="h-4 w-4 text-indigo-600" />
              <div>
                <h3 class="text-base font-semibold text-slate-900">Create Client Order (25 kg Bags)</h3>
                <p class="text-xs text-slate-500">
                  Available Stock: {{ ledger.stockOnHandBags() }} bags ({{ ledger.stockOnHandKg() | number }} kg)
                </p>
              </div>
            </div>
            <button
              type="button"
              (click)="closeCreateOrderModal()"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <lucide-icon [img]="XIcon" class="h-5 w-5" />
            </button>
          </div>

          <form [formGroup]="orderForm" (ngSubmit)="submitOrder()" class="mt-4 space-y-4">
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <!-- Date -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Order Date</label>
                <input
                  type="date"
                  formControlName="date"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>

              <!-- Client -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Client</label>
                <select
                  formControlName="clientId"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                >
                  @for (c of ledger.clients(); track c.id) {
                    <option [value]="c.id">{{ c.name }}</option>
                  }
                </select>
              </div>

              <!-- Bags -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">
                  Bags (max {{ ledger.stockOnHandBags() }})
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  formControlName="bags"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
                @if (orderForm.hasError('exceedsStock')) {
                  <p class="mt-1 text-xs text-rose-600">
                    Only {{ ledger.stockOnHandBags() }} bags available in stock.
                  </p>
                }
              </div>

              <!-- Rate per kg -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Rate (₹ per kg)</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  formControlName="ratePerKgRupees"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>

              <!-- Settlement Mode -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Settlement Mode</label>
                <select
                  formControlName="paymentMode"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                >
                  <option [value]="PaymentMode.FULL_PAYMENT">FULL_PAYMENT</option>
                  <option [value]="PaymentMode.PARTIAL_PAYMENT">PARTIAL_PAYMENT</option>
                </select>
              </div>

              @if (orderFormVal()?.paymentMode === PaymentMode.PARTIAL_PAYMENT) {
                <div>
                  <label class="mb-1 block text-xs font-medium text-slate-700">
                    Initial Paid Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    formControlName="paidAmountRupees"
                    class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                  />
                  @if (orderForm.hasError('partialExceedsTotal')) {
                    <p class="mt-1 text-xs text-rose-600">
                      Partial payment must be strictly less than total ({{ formatCurrency(liveOrderPreview().totalPaise) }}).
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
                placeholder="Dispatch vehicle, delivery slot, or payment note"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
            </div>

            <!-- Live Calculation Preview -->
            <div class="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs sm:grid-cols-5">
              <div>
                <span class="block text-slate-500">Order Weight</span>
                <span class="mt-0.5 block font-semibold text-slate-900 tabular-nums">
                  {{ liveOrderPreview().kg | number }} kg
                </span>
              </div>
              <div>
                <span class="block text-slate-500">Total</span>
                <span class="mt-0.5 block font-bold text-slate-900 tabular-nums">
                  {{ formatCurrency(liveOrderPreview().totalPaise) }}
                </span>
              </div>
              <div>
                <span class="block text-slate-500">Paid</span>
                <span class="mt-0.5 block font-semibold text-emerald-700 tabular-nums">
                  {{ formatCurrency(liveOrderPreview().paidPaise) }}
                </span>
              </div>
              <div>
                <span class="block text-slate-500">Balance Due</span>
                <span
                  class="mt-0.5 block font-semibold tabular-nums"
                  [ngClass]="liveOrderPreview().balancePaise > 0 ? 'text-amber-700' : 'text-slate-600'"
                >
                  {{ formatCurrency(liveOrderPreview().balancePaise) }}
                </span>
              </div>
              <div>
                <span class="block text-slate-500">Stock After</span>
                <span class="mt-0.5 block font-medium text-indigo-700 tabular-nums">
                  {{ liveOrderPreview().remainingStock }} bags
                </span>
              </div>
            </div>

            @if (orderError()) {
              <p class="text-xs font-medium text-rose-600">{{ orderError() }}</p>
            }

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                (click)="closeCreateOrderModal()"
                class="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                [disabled]="orderForm.invalid"
                class="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <lucide-icon [img]="ShoppingCartIcon" class="h-4 w-4" />
                Create Client Order
              </button>
            </div>
          </form>
        </div>
      </div>
    }

    <!-- Edit Order Bags Modal (Bag Return + Overpayment Warning) -->
    @if (editingOrder(); as target) {
      <div class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4">
        <div class="w-full max-w-lg rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 class="text-base font-semibold text-slate-900">
                Edit Order Bags — {{ ledger.getPartyName(target.clientId) }}
              </h3>
              <p class="text-xs text-slate-500">
                Order {{ target.date }} • Current: {{ target.bags }} bags @
                {{ formatCurrency(target.ratePerKgPaise) }}/kg
              </p>
            </div>
            <button
              type="button"
              (click)="closeEditBagsModal()"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <lucide-icon [img]="XIcon" class="h-5 w-5" />
            </button>
          </div>

          <form [formGroup]="editBagsForm" (ngSubmit)="submitEditBags()" class="mt-4 space-y-4">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">
                  New Bag Count (min 1, max {{ target.bags + ledger.stockOnHandBags() }})
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  formControlName="newBags"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold tabular-nums focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">
                  Adjustment Note
                </label>
                <input
                  type="text"
                  formControlName="notes"
                  placeholder="Reason for bag return / edit"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <!-- Live Edit Preview -->
            @if (editPreview(); as preview) {
              <div class="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                <div class="flex items-center justify-between">
                  <span class="text-slate-600">Bag Change</span>
                  <span class="font-semibold text-slate-900 tabular-nums">
                    {{ preview.previousBags }} bags → {{ preview.newBags }} bags
                    @if (preview.bagsDelta > 0) {
                      <span class="ml-1 inline-flex items-center gap-1 text-emerald-700">
                        (<lucide-icon [img]="RotateCcwIcon" class="h-3 w-3" /> +{{ preview.bagsDelta }} returned to stock)
                      </span>
                    }
                  </span>
                </div>
                <div class="flex items-center justify-between">
                  <span class="text-slate-600">Recalculated Total ({{ bagsToKg(preview.newBags) }} kg)</span>
                  <span class="font-bold text-slate-900 tabular-nums">
                    {{ formatCurrency(preview.newTotalAmountPaise) }}
                  </span>
                </div>
                <div class="flex items-center justify-between">
                  <span class="text-slate-600">Already Paid by Client</span>
                  <span class="font-semibold text-emerald-700 tabular-nums">
                    {{ formatCurrency(preview.paidAmountPaise) }}
                  </span>
                </div>
                <div class="flex items-center justify-between border-t border-slate-200 pt-2">
                  @if (preview.overpaymentPaise > 0) {
                    <span class="font-semibold text-rose-700">Overpayment / Client Credit</span>
                    <span class="text-sm font-bold text-rose-700 tabular-nums">
                      {{ formatCurrency(preview.overpaymentPaise) }}
                    </span>
                  } @else {
                    <span class="font-medium text-slate-700">New Balance Due</span>
                    <span class="font-bold text-amber-700 tabular-nums">
                      {{ formatCurrency(preview.newBalanceDuePaise) }}
                    </span>
                  }
                </div>
              </div>

              @if (preview.overpaymentPaise > 0) {
                <div
                  class="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
                >
                  <lucide-icon [img]="AlertTriangleIcon" class="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <div>
                    <p class="font-semibold">Overpayment / Credit Flagged</p>
                    <p class="mt-0.5">
                      Paid amount ({{ formatCurrency(preview.paidAmountPaise) }}) exceeds the revised
                      order total ({{ formatCurrency(preview.newTotalAmountPaise) }}). A credit of
                      <strong class="tabular-nums">{{ formatCurrency(preview.overpaymentPaise) }}</strong>
                      will be flagged on this order.
                    </p>
                  </div>
                </div>
              }
            }

            @if (editError()) {
              <p class="text-xs font-medium text-rose-600">{{ editError() }}</p>
            }

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                (click)="closeEditBagsModal()"
                class="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                [disabled]="editBagsForm.invalid"
                class="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-45"
              >
                Save Bag Adjustment
              </button>
            </div>
          </form>
        </div>
      </div>
    }

    <!-- Follow-up Order Payment Modal -->
    @if (payingOrder(); as target) {
      <div class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4">
        <div class="w-full max-w-lg rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 class="text-base font-semibold text-slate-900">
                Record Client Payment — {{ ledger.getPartyName(target.clientId) }}
              </h3>
              <p class="text-xs text-slate-500">
                Order {{ target.date }} • {{ target.bags }} bags ({{ bagsToKg(target.bags) }} kg)
              </p>
            </div>
            <button
              type="button"
              (click)="closeOrderPaymentModal()"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <lucide-icon [img]="XIcon" class="h-5 w-5" />
            </button>
          </div>

          <div class="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs">
            <div>
              <p class="text-slate-500">Order Total</p>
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

          <form [formGroup]="orderPaymentForm" (ngSubmit)="submitOrderPayment()" class="mt-4 space-y-3">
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
                placeholder="UPI / NEFT / Cash receipt"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            @if (orderPaymentError()) {
              <p class="text-xs font-medium text-rose-600">{{ orderPaymentError() }}</p>
            }

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                (click)="closeOrderPaymentModal()"
                class="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                [disabled]="orderPaymentForm.invalid"
                class="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-45"
              >
                Record Payment
              </button>
            </div>
          </form>

          <!-- Payment History -->
          <div class="mt-5 border-t border-slate-100 pt-3">
            <h4 class="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Payment History
            </h4>
            <div class="mt-2 max-h-36 space-y-2 overflow-y-auto">
              @for (p of ledger.getPaymentsForTarget('ORDER', target.id); track p.id) {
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
              }
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class OrdersTabComponent {
  readonly ledger = inject(MockLedgerService);
  private readonly fb = inject(FormBuilder);

  readonly PaymentMode = PaymentMode;
  readonly BAG_WEIGHT_KG = BAG_WEIGHT_KG;

  readonly ShoppingCartIcon = ShoppingCart;
  readonly EditIcon = Edit3;
  readonly CreditCardIcon = CreditCard;
  readonly AlertTriangleIcon = AlertTriangle;
  readonly CheckCircleIcon = CheckCircle2;
  readonly ClockIcon = Clock;
  readonly RotateCcwIcon = RotateCcw;
  readonly XIcon = X;

  readonly clientFilter = signal<string>('ALL');
  readonly statusFilter = signal<OrderStatusFilter>('ALL');

  readonly showCreateOrderModal = signal<boolean>(false);
  readonly orderError = signal<string | null>(null);
  readonly editError = signal<string | null>(null);
  readonly orderPaymentError = signal<string | null>(null);

  readonly editingOrderId = signal<string | null>(null);
  readonly payingOrderId = signal<string | null>(null);

  readonly editingOrder = computed<ClientOrder | null>(() => {
    const id = this.editingOrderId();
    return id ? this.ledger.clientOrders().find((o) => o.id === id) ?? null : null;
  });

  readonly payingOrder = computed<ClientOrder | null>(() => {
    const id = this.payingOrderId();
    return id ? this.ledger.clientOrders().find((o) => o.id === id) ?? null : null;
  });

  readonly orderForm = this.fb.group(
    {
      date: ['2026-12-12', Validators.required],
      clientId: ['cli-1', Validators.required],
      bags: [5, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]],
      ratePerKgRupees: [60, [Validators.required, Validators.min(0.01)]],
      paymentMode: [PaymentMode.FULL_PAYMENT as PaymentMode, Validators.required],
      paidAmountRupees: [0, [Validators.min(0)]],
      notes: [''],
    },
    { validators: [(g) => this.validateOrderForm(g)] },
  );

  readonly editBagsForm = this.fb.group({
    newBags: [1, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]],
    notes: [''],
  });

  readonly orderPaymentForm = this.fb.group({
    date: ['2026-12-12', Validators.required],
    amountRupees: [0, [Validators.required, Validators.min(0.01)]],
    notes: [''],
  });

  readonly orderFormVal = toSignal(this.orderForm.valueChanges, {
    initialValue: this.orderForm.getRawValue(),
  });

  readonly editBagsVal = toSignal(this.editBagsForm.valueChanges, {
    initialValue: this.editBagsForm.getRawValue(),
  });

  readonly liveOrderPreview = computed(() => {
    const val = this.orderFormVal();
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
      remainingStock: this.ledger.stockOnHandBags() - bags,
    };
  });

  readonly editPreview = computed<BagEditPreview | null>(() => {
    const order = this.editingOrder();
    if (!order) return null;
    const newBags = Math.max(0, Math.trunc(Number(this.editBagsVal()?.newBags) || 0));
    return this.ledger.previewOrderBagEdit(order.id, newBags);
  });

  readonly filteredOrders = computed<ClientOrder[]>(() => {
    const client = this.clientFilter();
    const status = this.statusFilter();

    return this.ledger.filteredClientOrders().filter((order) => {
      if (client !== 'ALL' && order.clientId !== client) return false;
      if (status === 'OVERPAID' && order.overpaymentPaise <= 0) return false;
      if (status === 'DUE' && order.balanceDuePaise <= 0) return false;
      if (status === 'SETTLED' && (order.balanceDuePaise > 0 || order.overpaymentPaise > 0)) {
        return false;
      }
      return true;
    });
  });

  readonly filteredRevenuePaise = computed(() =>
    this.filteredOrders().reduce((sum, o) => sum + o.totalAmountPaise, 0),
  );

  private validateOrderForm(group: AbstractControl): ValidationErrors | null {
    const bags = Math.max(0, Math.trunc(Number(group.get('bags')?.value) || 0));
    const errors: ValidationErrors = {};

    if (bags > this.ledger.stockOnHandBags()) {
      errors['exceedsStock'] = true;
    }

    const mode = group.get('paymentMode')?.value;
    if (mode === PaymentMode.PARTIAL_PAYMENT) {
      const ratePaise = rupeesToPaise(group.get('ratePerKgRupees')?.value);
      const totalPaise = calculateBagTotalPaise(bags, ratePaise);
      const paidPaise = rupeesToPaise(group.get('paidAmountRupees')?.value);
      if (totalPaise > 0 && paidPaise >= totalPaise) {
        errors['partialExceedsTotal'] = true;
      }
    }

    return Object.keys(errors).length > 0 ? errors : null;
  }

  openCreateOrderModal(): void {
    this.orderError.set(null);
    this.orderForm.reset({
      date: '2026-12-12',
      clientId: this.ledger.clients()[0]?.id ?? 'cli-1',
      bags: Math.min(4, Math.max(1, this.ledger.stockOnHandBags())),
      ratePerKgRupees: 60,
      paymentMode: PaymentMode.FULL_PAYMENT,
      paidAmountRupees: 0,
      notes: '',
    });
    this.showCreateOrderModal.set(true);
  }

  closeCreateOrderModal(): void {
    this.showCreateOrderModal.set(false);
  }

  submitOrder(): void {
    this.orderError.set(null);
    if (this.orderForm.invalid) {
      this.orderForm.markAllAsTouched();
      return;
    }

    const v = this.orderForm.getRawValue();
    const res = this.ledger.addClientOrder({
      date: v.date!,
      clientId: v.clientId!,
      bags: Number(v.bags),
      ratePerKgPaise: rupeesToPaise(v.ratePerKgRupees),
      paymentMode: v.paymentMode!,
      paidAmountPaise: rupeesToPaise(v.paidAmountRupees),
      notes: v.notes ?? undefined,
    });

    if (!res.ok) {
      this.orderError.set(res.error ?? 'Unable to create order.');
      return;
    }

    this.closeCreateOrderModal();
  }

  openEditBagsModal(order: ClientOrder): void {
    this.editError.set(null);
    this.editingOrderId.set(order.id);
    this.editBagsForm.reset({
      newBags: order.bags > 1 ? Math.max(1, order.bags - 3) : order.bags,
      notes: 'Bag return adjustment',
    });
  }

  closeEditBagsModal(): void {
    this.editingOrderId.set(null);
  }

  submitEditBags(): void {
    this.editError.set(null);
    const order = this.editingOrder();
    if (!order || this.editBagsForm.invalid) return;

    const v = this.editBagsForm.getRawValue();
    const res = this.ledger.editClientOrderBags({
      orderId: order.id,
      newBags: Number(v.newBags),
      notes: v.notes ?? undefined,
    });

    if (!res.ok) {
      this.editError.set(res.error ?? 'Failed to update order bags.');
      return;
    }

    this.closeEditBagsModal();
  }

  openOrderPaymentModal(order: ClientOrder): void {
    this.orderPaymentError.set(null);
    this.payingOrderId.set(order.id);
    this.orderPaymentForm.reset({
      date: '2026-12-12',
      amountRupees: paiseToRupees(order.balanceDuePaise),
      notes: '',
    });
  }

  closeOrderPaymentModal(): void {
    this.payingOrderId.set(null);
  }

  submitOrderPayment(): void {
    this.orderPaymentError.set(null);
    const order = this.payingOrder();
    if (!order || this.orderPaymentForm.invalid) return;

    const v = this.orderPaymentForm.getRawValue();
    const res = this.ledger.recordOrderPayment({
      orderId: order.id,
      date: v.date!,
      amountPaise: rupeesToPaise(v.amountRupees),
      notes: v.notes ?? undefined,
    });

    if (!res.ok) {
      this.orderPaymentError.set(res.error ?? 'Failed to record payment.');
      return;
    }

    this.closeOrderPaymentModal();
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
