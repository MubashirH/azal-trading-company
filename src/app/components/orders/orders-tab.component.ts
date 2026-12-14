import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  LucideAngularModule,
  Package,
  RotateCcw,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-angular';
import { KeepFocusedVisibleDirective } from '../../directives/keep-focused-visible.directive';
import { BagEditPreview, ClientOrder, PRODUCT_TYPES } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import {
  bagsToKg,
  formatInr,
  getTodayIsoDate,
  paiseToRupees,
  rupeesToPaise,
} from '../../utils/ledger-math.util';
import { productStyle } from '../../utils/product-style.util';
import { CreateOrderModalComponent } from './create-order-modal.component';

type OrderStatusFilter = 'ALL' | 'SETTLED' | 'DUE' | 'OVERPAID';

@Component({
  selector: 'app-orders-tab',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    LucideAngularModule,
    KeepFocusedVisibleDirective,
    CreateOrderModalComponent,
  ],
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
            class="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs shadow-2xs"
          >
            <lucide-icon [img]="PackageIcon" class="h-3.5 w-3.5 text-blue-600" />
            <span class="text-slate-600">Available Stock:</span>
            <span
              class="font-bold tabular-nums"
              [ngClass]="ledger.stockOnHandBags() > 0 ? 'text-blue-800' : 'text-rose-600'"
            >
              {{ ledger.stockOnHandBags() }} bags ({{ ledger.stockOnHandKg() | number }} kg)
            </span>
          </div>

          <button
            type="button"
            (click)="openCreateOrderModal()"
            class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-emerald-700 sm:text-sm"
          >
            <lucide-icon [img]="ShoppingCartIcon" class="h-4 w-4 text-emerald-100" />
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
            <div class="flex items-center gap-1">
              <input
                type="date"
                aria-label="Filter orders by date"
                [ngModel]="ledger.orderDateFilter()"
                (ngModelChange)="ledger.setOrderDateFilter($event || '')"
                class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              />
              @if (ledger.orderDateFilter()) {
                <button
                  type="button"
                  (click)="ledger.setOrderDateFilter('')"
                  class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  Clear
                </button>
              } @else {
                <button
                  type="button"
                  (click)="ledger.setOrderDateFilter(todayDate)"
                  class="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Today
                </button>
              }
            </div>

            <select
              aria-label="Filter orders by client"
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
              aria-label="Filter orders by product type"
              [ngModel]="ledger.orderProductFilter()"
              (ngModelChange)="ledger.setOrderProductFilter($event)"
              class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="ALL">All Products</option>
              @for (pt of PRODUCT_TYPES; track pt) {
                <option [value]="pt">{{ pt }}</option>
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
                <th
                  class="sticky left-0 z-20 border-r border-slate-200/80 bg-slate-50 px-4 py-3 whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]"
                >
                  Client
                </th>
                <th class="px-4 py-3 whitespace-nowrap">Date</th>
                <th class="px-4 py-3 whitespace-nowrap">Product</th>
                <th class="px-4 py-3 text-right whitespace-nowrap">
                  <div
                    class="inline-flex items-center rounded-md border border-slate-200 bg-white p-0.5 text-[11px] font-semibold normal-case shadow-2xs"
                    role="group"
                    aria-label="Quantity unit switch"
                  >
                    <button
                      type="button"
                      (click)="quantityUnit.set('BAGS')"
                      class="rounded px-2 py-0.5 transition"
                      [ngClass]="
                        quantityUnit() === 'BAGS'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      "
                    >
                      Bags
                    </button>
                    <button
                      type="button"
                      (click)="quantityUnit.set('KG')"
                      class="rounded px-2 py-0.5 transition"
                      [ngClass]="
                        quantityUnit() === 'KG'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      "
                    >
                      Kgs
                    </button>
                  </div>
                </th>
                <th class="px-4 py-3 text-right whitespace-nowrap">Rate/kg</th>
                <th class="px-4 py-3 text-right whitespace-nowrap">Total</th>
                <th class="px-4 py-3 text-right whitespace-nowrap">Paid</th>
                <th class="px-4 py-3 text-right whitespace-nowrap">Balance / Credit</th>
                <th class="px-4 py-3 whitespace-nowrap">Status</th>
                <th class="px-4 py-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 bg-white">
              @for (order of filteredOrders(); track order.id) {
                <tr
                  class="group transition hover:bg-slate-100/70"
                  [ngClass]="
                    order.overpaymentPaise > 0
                      ? 'bg-rose-50/40'
                      : 'odd:bg-white even:bg-slate-50/75'
                  "
                >
                  <td
                    class="sticky left-0 z-10 border-r border-slate-100 px-4 py-3 font-medium whitespace-nowrap text-slate-900 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.06)] transition-colors"
                    [ngClass]="
                      order.overpaymentPaise > 0
                        ? 'bg-rose-50 group-hover:bg-rose-100/70'
                        : 'bg-white group-even:bg-slate-50 group-hover:bg-slate-100'
                    "
                  >
                    {{ ledger.getPartyName(order.clientId) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 font-medium text-slate-900 tabular-nums">
                    {{ order.date }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-3">
                    <span
                      class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium"
                      [ngClass]="getProductStyle(order.productType).badge"
                    >
                      <lucide-icon [img]="getProductStyle(order.productType).icon" class="h-3 w-3" />
                      {{ order.productType }}
                    </span>
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                    @if (quantityUnit() === 'BAGS') {
                      <span class="font-semibold text-slate-900">
                        {{ order.bags }} {{ order.bags === 1 ? 'bag' : 'bags' }}
                      </span>
                      @if (order.bags < order.originalBags) {
                        <span
                          class="mt-0.5 block text-[11px] font-medium text-indigo-600"
                          title="Bags returned to stock"
                        >
                          was {{ order.originalBags }} (−{{ order.originalBags - order.bags }})
                        </span>
                      }
                    } @else {
                      <span class="font-semibold text-slate-900">
                        {{ bagsToKg(order.bags) | number }} kg
                      </span>
                      @if (order.bags < order.originalBags) {
                        <span
                          class="mt-0.5 block text-[11px] font-medium text-indigo-600"
                          title="Weight returned to stock"
                        >
                          was {{ bagsToKg(order.originalBags) | number }} kg (−{{ bagsToKg(order.originalBags - order.bags) | number }} kg)
                        </span>
                      }
                    }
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
                        class="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1 text-xs font-medium text-amber-800 transition hover:bg-amber-100"
                      >
                        <lucide-icon [img]="EditIcon" class="h-3.5 w-3.5 text-amber-600" />
                        Edit Bags
                      </button>

                      @if (order.balanceDuePaise > 0) {
                        <button
                          type="button"
                          (click)="openOrderPaymentModal(order)"
                          class="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
                        >
                          <lucide-icon [img]="CreditCardIcon" class="h-3.5 w-3.5 text-emerald-600" />
                          Pay
                        </button>
                      }

                      <button
                        type="button"
                        (click)="openDeleteOrderModal(order)"
                        [attr.aria-label]="'Delete order for ' + ledger.getPartyName(order.clientId)"
                        title="Delete order"
                        class="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50/70 p-1.5 text-rose-600 transition hover:bg-rose-100"
                      >
                        <lucide-icon [img]="TrashIcon" class="h-3.5 w-3.5" />
                      </button>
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
    <app-create-order-modal />

    <!-- Edit Order Bags Modal (Bag Return + Overpayment Warning) -->
    @if (editingOrder(); as target) {
      <div
        appKeepFocusedVisible
        class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4"
      >
        <div class="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6">
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 class="text-base font-semibold text-slate-900">
                Edit Order Bags — {{ ledger.getPartyName(target.clientId) }}
              </h3>
              <p class="text-xs text-slate-500">
                Order {{ target.date }} • {{ target.productType }} • Current: {{ target.bags }} bags @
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
                  New Bag Count (min 1, max {{ target.bags + ledger.getProductStockBags(target.productType) }})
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
      <div
        appKeepFocusedVisible
        class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4"
      >
        <div class="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6">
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

    <!-- Delete Order Confirmation Modal -->
    @if (deletingOrder(); as target) {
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
                <h3 class="text-base font-semibold text-slate-900">Delete Client Order?</h3>
                <p class="text-xs text-slate-500">
                  This action removes the order and its recorded payments.
                </p>
              </div>
            </div>
            <button
              type="button"
              (click)="closeDeleteOrderModal()"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <lucide-icon [img]="XIcon" class="h-5 w-5" />
            </button>
          </div>

          <dl class="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Client</dt>
              <dd class="font-semibold text-slate-900">{{ ledger.getPartyName(target.clientId) }}</dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Product Type</dt>
              <dd class="font-semibold text-slate-900">{{ target.productType }}</dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Order Date</dt>
              <dd class="font-medium text-slate-800 tabular-nums">{{ target.date }}</dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Quantity</dt>
              <dd class="font-semibold text-slate-900 tabular-nums">
                {{ target.bags }} {{ target.bags === 1 ? 'bag' : 'bags' }} ({{ bagsToKg(target.bags) | number }} kg)
              </dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Rate / kg</dt>
              <dd class="text-slate-800 tabular-nums">{{ formatCurrency(target.ratePerKgPaise) }}</dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Order Total</dt>
              <dd class="font-bold text-slate-900 tabular-nums">{{ formatCurrency(target.totalAmountPaise) }}</dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Paid</dt>
              <dd class="font-semibold text-emerald-700 tabular-nums">{{ formatCurrency(target.paidAmountPaise) }}</dd>
            </div>
            <div class="flex items-center justify-between border-t border-slate-200 pt-2">
              <dt class="text-slate-600">
                {{ target.overpaymentPaise > 0 ? 'Overpayment Credit' : 'Balance Due' }}
              </dt>
              <dd
                class="font-bold tabular-nums"
                [ngClass]="
                  target.overpaymentPaise > 0
                    ? 'text-rose-600'
                    : target.balanceDuePaise > 0
                      ? 'text-amber-700'
                      : 'text-slate-600'
                "
              >
                {{
                  formatCurrency(
                    target.overpaymentPaise > 0 ? target.overpaymentPaise : target.balanceDuePaise
                  )
                }}
              </dd>
            </div>
          </dl>

          <p class="mt-3 rounded-lg border border-indigo-100 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-800">
            Restores <strong class="tabular-nums">{{ target.bags }}</strong>
            {{ target.bags === 1 ? 'bag' : 'bags' }} ({{ bagsToKg(target.bags) | number }} kg) back to Stock on Hand.
          </p>

          <div class="mt-5 flex justify-end gap-2">
            <button
              type="button"
              (click)="closeDeleteOrderModal()"
              class="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              (click)="confirmDeleteOrder()"
              class="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-rose-700"
            >
              <lucide-icon [img]="TrashIcon" class="h-3.5 w-3.5" />
              Delete Order
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class OrdersTabComponent {
  readonly ledger = inject(MockLedgerService);
  private readonly fb = inject(FormBuilder);

  readonly PRODUCT_TYPES = PRODUCT_TYPES;
  readonly PackageIcon = Package;
  readonly ShoppingCartIcon = ShoppingCart;
  readonly getProductStyle = productStyle;
  readonly EditIcon = Edit3;
  readonly CreditCardIcon = CreditCard;
  readonly AlertTriangleIcon = AlertTriangle;
  readonly CheckCircleIcon = CheckCircle2;
  readonly ClockIcon = Clock;
  readonly RotateCcwIcon = RotateCcw;
  readonly TrashIcon = Trash2;
  readonly XIcon = X;
  readonly todayDate = getTodayIsoDate();

  readonly clientFilter = signal<string>('ALL');
  readonly statusFilter = signal<OrderStatusFilter>('ALL');
  readonly quantityUnit = signal<'BAGS' | 'KG'>('BAGS');

  readonly editError = signal<string | null>(null);
  readonly orderPaymentError = signal<string | null>(null);

  readonly editingOrderId = signal<string | null>(null);
  readonly payingOrderId = signal<string | null>(null);
  readonly deletingOrderId = signal<string | null>(null);

  readonly editingOrder = computed<ClientOrder | null>(() => {
    const id = this.editingOrderId();
    return id ? this.ledger.clientOrders().find((o) => o.id === id) ?? null : null;
  });

  readonly payingOrder = computed<ClientOrder | null>(() => {
    const id = this.payingOrderId();
    return id ? this.ledger.clientOrders().find((o) => o.id === id) ?? null : null;
  });

  readonly deletingOrder = computed<ClientOrder | null>(() => {
    const id = this.deletingOrderId();
    return id ? this.ledger.clientOrders().find((o) => o.id === id) ?? null : null;
  });

  readonly editBagsForm = this.fb.group({
    newBags: [1, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]],
    notes: [''],
  });

  readonly orderPaymentForm = this.fb.group({
    date: [getTodayIsoDate(), Validators.required],
    amountRupees: [0, [Validators.required, Validators.min(0.01)]],
    notes: [''],
  });

  readonly editBagsVal = toSignal(this.editBagsForm.valueChanges, {
    initialValue: this.editBagsForm.getRawValue(),
  });

  readonly editPreview = computed<BagEditPreview | null>(() => {
    const order = this.editingOrder();
    if (!order) return null;
    const newBags = Math.max(0, Math.trunc(Number(this.editBagsVal()?.newBags) || 0));
    return this.ledger.previewOrderBagEdit(order.id, newBags);
  });

  readonly filteredOrders = computed<ClientOrder[]>(() => {
    const client = this.clientFilter();
    const product = this.ledger.orderProductFilter();
    const status = this.statusFilter();
    const dateFilter = this.ledger.orderDateFilter();

    return this.ledger.filteredClientOrders().filter((order) => {
      if (dateFilter && order.date !== dateFilter) return false;
      if (client !== 'ALL' && order.clientId !== client) return false;
      if (product !== 'ALL' && order.productType !== product) return false;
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

  openCreateOrderModal(): void {
    this.ledger.openCreateOrderModal();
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
      date: getTodayIsoDate(),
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

  openDeleteOrderModal(order: ClientOrder): void {
    this.deletingOrderId.set(order.id);
  }

  closeDeleteOrderModal(): void {
    this.deletingOrderId.set(null);
  }

  confirmDeleteOrder(): void {
    const order = this.deletingOrder();
    if (!order) return;
    this.ledger.deleteClientOrder(order.id);
    this.closeDeleteOrderModal();
  }

  bagsToKg(bags: number): number {
    return bagsToKg(bags);
  }

  formatCurrency(paise: number): string {
    return formatInr(paise);
  }
}
