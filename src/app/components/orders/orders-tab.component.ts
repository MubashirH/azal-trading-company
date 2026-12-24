import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  LucideAngularModule,
  Package,
  RotateCcw,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-angular';
import { KeepFocusedVisibleDirective } from '../../directives/keep-focused-visible.directive';
import {
  ClientOrder,
  GroupBagEditPreview,
  OrderGroup,
  PRODUCT_TYPES,
  ProductType,
} from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import {
  bagsToKg,
  calculateBagTotalPaise,
  formatDateShort,
  formatInr,
  getTodayIsoDate,
  paiseToRupees,
  rupeesToPaise,
} from '../../utils/ledger-math.util';
import { productStyle } from '../../utils/product-style.util';
import { CreateOrderModalComponent } from './create-order-modal.component';

type OrderStatusFilter = 'ALL' | 'SETTLED' | 'DUE' | 'OVERPAID';

export type EditOrderBagLineForm = FormGroup<{
  orderId: FormControl<string>;
  productType: FormControl<ProductType>;
  ratePerKgPaise: FormControl<number>;
  previousBags: FormControl<number>;
  newBags: FormControl<number | null>;
  newRatePerKgRupees: FormControl<number | null>;
}>;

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
              Showing {{ filteredOrderGroups().length }} order(s) • Total
              {{ formatCurrency(filteredRevenuePaise()) }}
            </p>
          </div>

          <!-- Table Filters -->
          <div class="flex flex-wrap items-center gap-2">
            <div class="flex min-w-0 items-center gap-1">
              <input
                type="date"
                aria-label="Filter orders by date"
                [ngModel]="ledger.orderDateFilter()"
                (ngModelChange)="ledger.setOrderDateFilter($event || '')"
                class="!w-[144px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 sm:!w-auto"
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
          <table class="min-w-full text-left text-xs sm:text-sm">
            <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500 uppercase sm:text-xs">
              <tr>
                <th
                  class="sticky left-0 z-20 w-[96px] min-w-[96px] max-w-[96px] border-r border-slate-200/80 bg-slate-50 px-2 py-2.5 whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)] sm:w-auto sm:min-w-0 sm:max-w-none sm:px-4 sm:py-3"
                >
                  Client
                </th>
                <th class="px-2.5 py-2.5 whitespace-nowrap sm:px-4 sm:py-3">Date</th>
                <th
                  class="w-[92px] min-w-[92px] max-w-[92px] px-1.5 py-2.5 whitespace-nowrap sm:w-auto sm:min-w-0 sm:max-w-none sm:px-4 sm:py-3"
                >
                  Product
                </th>
                <th class="px-2.5 py-2.5 text-right whitespace-nowrap sm:px-4 sm:py-3">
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
                <th class="px-2.5 py-2.5 text-right whitespace-nowrap sm:px-4 sm:py-3">Rate/kg</th>
                <th class="px-2.5 py-2.5 text-right whitespace-nowrap sm:px-4 sm:py-3">Total</th>
                <th class="border-l border-slate-200/70 px-2.5 py-2.5 text-right whitespace-nowrap sm:px-4 sm:py-3">
                  Order Total
                </th>
                <th class="px-2.5 py-2.5 whitespace-nowrap sm:px-4 sm:py-3">Status</th>
                <th class="px-2.5 py-2.5 text-right whitespace-nowrap sm:px-4 sm:py-3">Actions</th>
              </tr>
            </thead>

            @for (group of filteredOrderGroups(); track group.groupKey; let gIdx = $index) {
              <tbody
                [attr.data-order-group]="group.groupKey"
                class="group border-b border-slate-200 transition-colors last:border-b-0"
                [ngClass]="
                  group.overpaymentPaise > 0
                    ? 'bg-rose-50/40 hover:bg-rose-50/70'
                    : gIdx % 2 === 1
                      ? 'bg-slate-50/75 hover:bg-slate-100/70'
                      : 'bg-white hover:bg-slate-100/70'
                "
              >
                @for (line of group.lines; track line.id; let lineIdx = $index) {
                  <tr [ngClass]="lineIdx > 0 ? 'border-t border-slate-100/90' : ''">
                    <!-- Client (Single merged cell across all products in group) -->
                    @if (lineIdx === 0) {
                      <td
                        [attr.rowspan]="group.lines.length"
                        [title]="ledger.getPartyName(group.clientId)"
                        class="sticky left-0 z-10 w-[96px] min-w-[96px] max-w-[96px] border-r border-slate-100 px-2 py-2.5 align-middle text-[11px] leading-tight font-medium whitespace-normal break-words text-slate-900 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.06)] transition-colors sm:w-auto sm:min-w-0 sm:max-w-none sm:px-4 sm:py-3 sm:text-sm sm:whitespace-nowrap"
                        [ngClass]="
                          group.overpaymentPaise > 0
                            ? 'bg-rose-50 group-hover:bg-rose-100/70'
                            : gIdx % 2 === 1
                              ? 'bg-slate-50 group-hover:bg-slate-100'
                              : 'bg-white group-hover:bg-slate-100'
                        "
                      >
                        {{ ledger.getPartyName(group.clientId) }}
                      </td>

                      <!-- Date (Single merged cell, D.MM.YY) -->
                      <td
                        [attr.rowspan]="group.lines.length"
                        class="whitespace-nowrap px-2.5 py-2.5 align-middle font-medium text-slate-900 tabular-nums sm:px-4 sm:py-3"
                      >
                        {{ formatDate(group.date) }}
                      </td>
                    }

                    <!-- Product Type (In rows, compact on mobile) -->
                    <td
                      class="w-[92px] min-w-[92px] max-w-[92px] px-1.5 py-2 align-middle sm:w-auto sm:min-w-0 sm:max-w-none sm:px-4 sm:py-2.5 sm:whitespace-nowrap"
                    >
                      <span
                        [title]="line.productType"
                        class="inline-flex max-w-[84px] items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] leading-tight font-medium sm:max-w-none sm:px-2.5 sm:text-xs"
                        [ngClass]="getProductStyle(line.productType).badge"
                      >
                        <lucide-icon
                          [img]="getProductStyle(line.productType).icon"
                          class="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3"
                        />
                        <span class="truncate">{{ line.productType }}</span>
                      </span>
                    </td>

                    <!-- Quantity: Bags or Kgs (In rows) -->
                    <td class="whitespace-nowrap px-2.5 py-2 text-right align-middle tabular-nums sm:px-4 sm:py-2.5">
                      @if (quantityUnit() === 'BAGS') {
                        <span class="font-semibold text-slate-900">
                          {{ line.bags }} {{ line.bags === 1 ? 'bag' : 'bags' }}
                        </span>
                        @if (line.bags < line.originalBags) {
                          <span
                            class="mt-0.5 block text-[11px] font-medium text-indigo-600"
                            title="Bags returned to stock"
                          >
                            was {{ line.originalBags }} (−{{ line.originalBags - line.bags }})
                          </span>
                        }
                      } @else {
                        <span class="font-semibold text-slate-900">
                          {{ bagsToKg(line.bags) | number }} kg
                        </span>
                        @if (line.bags < line.originalBags) {
                          <span
                            class="mt-0.5 block text-[11px] font-medium text-indigo-600"
                            title="Weight returned to stock"
                          >
                            was {{ bagsToKg(line.originalBags) | number }} kg (−{{
                              bagsToKg(line.originalBags - line.bags) | number
                            }}
                            kg)
                          </span>
                        }
                      }
                    </td>

                    <!-- Rate/kg (In rows) -->
                    <td class="whitespace-nowrap px-2.5 py-2 text-right align-middle text-slate-700 tabular-nums sm:px-4 sm:py-2.5">
                      {{ formatCurrency(line.ratePerKgPaise) }}
                    </td>

                    <!-- Line Total (In rows) -->
                    <td class="whitespace-nowrap px-2.5 py-2 text-right align-middle font-medium text-slate-800 tabular-nums sm:px-4 sm:py-2.5">
                      {{ formatCurrency(lineGrossTotalPaise(line)) }}
                    </td>

                    <!-- Single-row accumulated group summary + Status + Actions -->
                    @if (lineIdx === 0) {
                      <!-- Accumulated Order Total (net after wastage deduction) -->
                      <td
                        [attr.rowspan]="group.lines.length"
                        data-order-total-cell
                        class="whitespace-nowrap border-l border-slate-100 px-2.5 py-2.5 text-right align-middle tabular-nums sm:px-4 sm:py-3"
                      >
                        @if (group.wastageDeductionPaise > 0) {
                          <span class="block text-[10px] text-slate-400 line-through">
                            {{ formatCurrency(group.grossAmountPaise) }}
                          </span>
                        }
                        <span class="font-bold text-slate-900">
                          {{ formatCurrency(group.totalAmountPaise) }}
                        </span>
                        @if (group.wastageDeductionPaise > 0) {
                          <span
                            data-order-wastage-deduction
                            class="mt-0.5 block text-[10px] font-semibold text-rose-600"
                          >
                            Wastage: -{{ formatCurrency(group.wastageDeductionPaise) }}
                            @if (group.wastageRatePerKgPaise !== null) {
                              ({{ formatCurrency(group.wastageRatePerKgPaise) }}/kg)
                            }
                          </span>
                        }
                        @if (group.lines.length > 1) {
                          <span class="mt-0.5 block text-[10px] font-medium text-slate-500">
                            @if (quantityUnit() === 'BAGS') {
                              {{ group.totalBags }} bags
                            } @else {
                              {{ bagsToKg(group.totalBags) | number }} kg
                            }
                          </span>
                        }
                      </td>

                      <!-- Single Status (Click opens Client Collection details) -->
                      <td
                        [attr.rowspan]="group.lines.length"
                        class="whitespace-nowrap px-2.5 py-2.5 align-middle sm:px-4 sm:py-3"
                      >
                        <button
                          type="button"
                          (click)="openClientCollection(group.clientId)"
                          [title]="'View & update collection for ' + ledger.getPartyName(group.clientId)"
                          [attr.aria-label]="'Open collection for ' + ledger.getPartyName(group.clientId)"
                          class="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 transition active:scale-[0.97]"
                          [ngClass]="
                            group.overpaymentPaise > 0
                              ? 'bg-rose-50 text-rose-700 ring-rose-600/20 hover:bg-rose-100'
                              : group.balanceDuePaise > 0
                                ? 'bg-amber-50 text-amber-700 ring-amber-600/20 hover:bg-amber-100'
                                : 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 hover:bg-emerald-100'
                          "
                        >
                          @if (group.overpaymentPaise > 0) {
                            <lucide-icon [img]="AlertTriangleIcon" class="h-3 w-3" />
                            OVERPAID
                          } @else if (group.balanceDuePaise > 0) {
                            <lucide-icon [img]="ClockIcon" class="h-3 w-3" />
                            PARTIAL
                          } @else {
                            <lucide-icon [img]="CheckCircleIcon" class="h-3 w-3" />
                            SETTLED
                          }
                        </button>
                      </td>

                      <!-- Single Actions -->
                      <td
                        [attr.rowspan]="group.lines.length"
                        class="whitespace-nowrap px-2.5 py-2.5 text-right align-middle sm:px-4 sm:py-3"
                      >
                        <div class="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            (click)="openEditBagsModal(group)"
                            class="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1 text-xs font-medium text-amber-800 transition hover:bg-amber-100"
                          >
                            <lucide-icon [img]="EditIcon" class="h-3.5 w-3.5 text-amber-600" />
                            Edit
                          </button>

                          <button
                            type="button"
                            (click)="openDeleteOrderModal(group)"
                            [attr.aria-label]="'Delete order for ' + ledger.getPartyName(group.clientId)"
                            title="Delete order"
                            class="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50/70 p-1.5 text-rose-600 transition hover:bg-rose-100"
                          >
                            <lucide-icon [img]="TrashIcon" class="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    }
                  </tr>
                }
              </tbody>
            } @empty {
              <tbody>
                <tr>
                  <td colspan="9" class="px-4 py-8 text-center text-sm text-slate-500">
                    No client orders match the active filters.
                  </td>
                </tr>
              </tbody>
            }
          </table>
        </div>
      </section>
    </div>

    <!-- Create Client Order Modal -->
    <app-create-order-modal />

    <!-- Edit Order Bags Modal (Shows Bags for All Product Types in That Client Order) -->
    @if (editingGroup(); as targetGroup) {
      <div
        appKeepFocusedVisible
        class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4"
      >
        <div
          class="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6"
        >
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 class="text-base font-semibold text-slate-900">
                Edit Order — {{ ledger.getPartyName(targetGroup.clientId) }}
              </h3>
              <p class="text-xs text-slate-500">
                Order {{ formatDate(targetGroup.date) }} • {{ targetGroup.lines.length }}
                {{ targetGroup.lines.length === 1 ? 'product' : 'products' }} • Current:
                {{ targetGroup.totalBags }}
                {{ targetGroup.totalBags === 1 ? 'bag' : 'bags' }}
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
            <!-- Per-Product Bags Inputs -->
            <div formArrayName="lines" class="space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-800">
                  Products — Bags &amp; Rate (₹ per kg)
                </span>
                @if (editLineControls.length > 1) {
                  <span class="text-[11px] text-slate-500">
                    Set bags to 0 to remove a product line (min 1 bag total)
                  </span>
                }
              </div>

              @for (lineCtrl of editLineControls; track lineCtrl.controls.orderId.value; let i = $index) {
                @let pt = lineCtrl.controls.productType.value;
                @let prevBags = lineCtrl.controls.previousBags.value;
                @let ratePaise = lineCtrl.controls.ratePerKgPaise.value;
                @let maxAllowed = prevBags + ledger.getProductStockBags(pt);
                @let style = getProductStyle(pt);
                @let linePreview = editPreview()?.lines?.[i];

                <div
                  [formGroupName]="i"
                  [attr.data-edit-product-row]="pt"
                  class="rounded-xl border border-slate-200 bg-white p-3"
                >
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                      <div
                        class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                        [ngClass]="style.iconBox"
                      >
                        <lucide-icon [img]="style.icon" class="h-3.5 w-3.5" />
                      </div>
                      <div>
                        <p class="text-xs font-semibold text-slate-900">{{ pt }}</p>
                        <p class="text-[11px] text-slate-500 tabular-nums">
                          Current: {{ prevBags }} {{ prevBags === 1 ? 'bag' : 'bags' }} @
                          {{ formatCurrency(ratePaise) }}/kg
                        </p>
                      </div>
                    </div>

                    @if (linePreview) {
                      <div class="text-right tabular-nums">
                        <p class="text-xs font-bold text-slate-900">
                          {{ formatCurrency(linePreview.newTotalAmountPaise) }}
                        </p>
                        @if (linePreview.bagsDelta > 0) {
                          <p class="text-[11px] font-medium text-emerald-700">
                            +{{ linePreview.bagsDelta }} returned
                          </p>
                        } @else if (linePreview.bagsDelta < 0) {
                          <p class="text-[11px] font-medium text-indigo-700">
                            {{ linePreview.bagsDelta * -1 }} added
                          </p>
                        } @else if (linePreview.ratePerKgPaise !== linePreview.previousRatePerKgPaise) {
                          <p class="text-[11px] font-medium text-amber-700">Rate updated</p>
                        } @else {
                          <p class="text-[11px] text-slate-400">No change</p>
                        }
                      </div>
                    }
                  </div>

                  <div class="mt-2.5 grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        [attr.for]="'edit-bags-' + i"
                        class="mb-1 block text-[11px] font-medium text-slate-700"
                      >
                        Bags (min {{ editLineControls.length === 1 ? 1 : 0 }}, max {{ maxAllowed }})
                      </label>
                      <input
                        [id]="'edit-bags-' + i"
                        type="number"
                        [min]="editLineControls.length === 1 ? 1 : 0"
                        step="1"
                        inputmode="numeric"
                        formControlName="newBags"
                        [attr.aria-label]="pt + ' new bags'"
                        class="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        [attr.for]="'edit-rate-' + i"
                        class="mb-1 block text-[11px] font-medium text-slate-700"
                      >
                        Rate (₹/kg)
                      </label>
                      <input
                        [id]="'edit-rate-' + i"
                        type="number"
                        min="0.01"
                        step="0.01"
                        inputmode="decimal"
                        formControlName="newRatePerKgRupees"
                        [attr.aria-label]="pt + ' new rate per kg'"
                        class="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              }
            </div>

            @if (editBagsForm.hasError('zeroTotalBags')) {
              <p class="text-xs font-medium text-rose-600">
                Keep at least 1 bag across the order (or use Delete to remove the entire order).
              </p>
            }
            @if (editBagsForm.hasError('exceedsStock')) {
              <p class="text-xs font-medium text-rose-600">
                Requested bag increase exceeds available stock for:
                {{ editBagsForm.getError('exceedsStock').join(', ') }}.
              </p>
            }
            @if (editBagsForm.hasError('invalidRate')) {
              <p class="text-xs font-medium text-rose-600">
                Enter a valid rate (₹/kg) greater than ₹0.00 for:
                {{ editBagsForm.getError('invalidRate').join(', ') }}.
              </p>
            }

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

            <!-- Live Combined Edit Preview -->
            @if (editPreview(); as preview) {
              <div class="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                <div class="flex items-center justify-between">
                  <span class="text-slate-600">Total Bag Change</span>
                  <span class="font-semibold text-slate-900 tabular-nums">
                    {{ preview.previousTotalBags }} bags → {{ preview.newTotalBags }} bags
                    @if (preview.totalBagsDelta > 0) {
                      <span class="ml-1 inline-flex items-center gap-1 text-emerald-700">
                        (<lucide-icon [img]="RotateCcwIcon" class="h-3 w-3" /> +{{
                          preview.totalBagsDelta
                        }}
                        returned to stock)
                      </span>
                    }
                  </span>
                </div>
                <div class="flex items-center justify-between">
                  <span class="text-slate-600">
                    Recalculated Order Total ({{ bagsToKg(preview.newTotalBags) | number }} kg)
                  </span>
                  <span class="font-bold text-slate-900 tabular-nums">
                    {{ formatCurrency(preview.newGrandTotalPaise) }}
                  </span>
                </div>
                <div class="flex items-center justify-between">
                  <span class="text-slate-600">Already Paid by Client</span>
                  <span class="font-semibold text-emerald-700 tabular-nums">
                    {{ formatCurrency(preview.totalPaidPaise) }}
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
                      Paid amount ({{ formatCurrency(preview.totalPaidPaise) }}) exceeds the revised
                      order total ({{ formatCurrency(preview.newGrandTotalPaise) }}). A credit of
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
                Save Changes
              </button>
            </div>
          </form>
        </div>
      </div>
    }

    <!-- Delete Order Confirmation Modal -->
    @if (deletingGroup(); as target) {
      <div
        appKeepFocusedVisible
        class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4"
      >
        <div
          class="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6"
        >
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
              <dt class="text-slate-500">Order Date</dt>
              <dd class="font-medium text-slate-800 tabular-nums">{{ formatDate(target.date) }}</dd>
            </div>

            <!-- Product Breakdown -->
            @if (target.lines.length === 1) {
              <div class="flex items-center justify-between">
                <dt class="text-slate-500">Product Type</dt>
                <dd class="font-semibold text-slate-900">{{ target.lines[0].productType }}</dd>
              </div>
              <div class="flex items-center justify-between">
                <dt class="text-slate-500">Quantity</dt>
                <dd class="font-semibold text-slate-900 tabular-nums">
                  {{ target.totalBags }} {{ target.totalBags === 1 ? 'bag' : 'bags' }} ({{
                    bagsToKg(target.totalBags) | number
                  }}
                  kg)
                </dd>
              </div>
              <div class="flex items-center justify-between">
                <dt class="text-slate-500">Rate / kg</dt>
                <dd class="text-slate-800 tabular-nums">
                  {{ formatCurrency(target.lines[0].ratePerKgPaise) }}
                </dd>
              </div>
            } @else {
              <div class="space-y-1.5 border-y border-slate-200 py-2">
                <p class="text-[11px] font-semibold text-slate-600 uppercase">
                  Products ({{ target.lines.length }})
                </p>
                @for (line of target.lines; track line.id) {
                  <div class="flex items-center justify-between gap-2 text-xs">
                    <span class="font-medium text-slate-800">
                      {{ line.productType }} · {{ line.bags }}b @ {{ formatCurrency(line.ratePerKgPaise) }}/kg
                    </span>
                    <span class="font-semibold text-slate-900 tabular-nums">
                      {{ formatCurrency(line.totalAmountPaise) }}
                    </span>
                  </div>
                }
              </div>
              <div class="flex items-center justify-between">
                <dt class="text-slate-500">Total Quantity</dt>
                <dd class="font-semibold text-slate-900 tabular-nums">
                  {{ target.totalBags }} {{ target.totalBags === 1 ? 'bag' : 'bags' }} ({{
                    bagsToKg(target.totalBags) | number
                  }}
                  kg)
                </dd>
              </div>
            }

            @if (target.wastageDeductionPaise > 0) {
              <div class="flex items-center justify-between">
                <dt class="text-rose-600">Wastage Deducted</dt>
                <dd class="font-semibold text-rose-600 tabular-nums">
                  -{{ formatCurrency(target.wastageDeductionPaise) }}
                </dd>
              </div>
            }
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Order Total</dt>
              <dd class="font-bold text-slate-900 tabular-nums">
                {{ formatCurrency(target.totalAmountPaise) }}
              </dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Paid</dt>
              <dd class="font-semibold text-emerald-700 tabular-nums">
                {{ formatCurrency(target.paidAmountPaise) }}
              </dd>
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
            Restores <strong class="tabular-nums">{{ target.totalBags }}</strong>
            {{ target.totalBags === 1 ? 'bag' : 'bags' }} ({{ bagsToKg(target.totalBags) | number }}
            kg) back to Stock on Hand.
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
  readonly editingGroupKey = signal<string | null>(null);
  readonly deletingGroupKey = signal<string | null>(null);
  private readonly editFormRevision = signal<number>(0);

  readonly editBagsForm = this.fb.group(
    {
      lines: this.fb.array<EditOrderBagLineForm>([]),
      notes: [''],
    },
    { validators: [(g) => this.validateEditBagsForm(g)] },
  );

  readonly editBagsVal = toSignal(this.editBagsForm.valueChanges, {
    initialValue: this.editBagsForm.getRawValue(),
  });

  get editLineControls(): EditOrderBagLineForm[] {
    return this.editBagsForm.controls.lines.controls;
  }

  readonly editingGroup = computed<OrderGroup | null>(() => {
    const key = this.editingGroupKey();
    if (!key) return null;
    return this.buildOrderGroupByKey(this.ledger.clientOrders(), key);
  });

  readonly deletingGroup = computed<OrderGroup | null>(() => {
    const key = this.deletingGroupKey();
    if (!key) return null;
    return this.buildOrderGroupByKey(this.ledger.clientOrders(), key);
  });

  readonly editPreview = computed<GroupBagEditPreview | null>(() => {
    this.editFormRevision();
    this.editBagsVal();
    const group = this.editingGroup();
    if (!group) return null;

    const formLines = this.editBagsForm.controls.lines.getRawValue();
    if (formLines.length === 0) return null;

    const updates = formLines
      .filter((l) => !!l.orderId)
      .map((l) => ({
        orderId: l.orderId,
        newBags: Math.max(0, Math.trunc(Number(l.newBags) || 0)),
        newRatePerKgPaise: rupeesToPaise(l.newRatePerKgRupees),
      }));

    if (updates.length === 0) return null;
    return this.ledger.previewOrderGroupBagEdit(updates);
  });

  readonly filteredOrderGroups = computed<OrderGroup[]>(() => {
    const client = this.clientFilter();
    const product = this.ledger.orderProductFilter();
    const status = this.statusFilter();
    const dateFilter = this.ledger.orderDateFilter();

    const matchingLines = this.ledger.filteredClientOrders().filter((order) => {
      if (dateFilter && order.date !== dateFilter) return false;
      if (client !== 'ALL' && order.clientId !== client) return false;
      if (product !== 'ALL' && order.productType !== product) return false;
      return true;
    });

    const groups = this.groupClientOrders(matchingLines);

    return groups.filter((group) => {
      if (status === 'OVERPAID' && group.overpaymentPaise <= 0) return false;
      if (status === 'DUE' && group.balanceDuePaise <= 0) return false;
      if (status === 'SETTLED' && (group.balanceDuePaise > 0 || group.overpaymentPaise > 0)) {
        return false;
      }
      return true;
    });
  });

  readonly filteredOrders = computed<ClientOrder[]>(() =>
    this.filteredOrderGroups().flatMap((g) => g.lines),
  );

  readonly filteredRevenuePaise = computed(() =>
    this.filteredOrderGroups().reduce((sum, g) => sum + g.totalAmountPaise, 0),
  );

  private groupClientOrders(orders: ClientOrder[]): OrderGroup[] {
    const map = new Map<string, ClientOrder[]>();
    for (const order of orders) {
      const key = `${order.clientId}|${order.date}`;
      const bucket = map.get(key);
      if (bucket) {
        bucket.push(order);
      } else {
        map.set(key, [order]);
      }
    }

    const groups: OrderGroup[] = [];
    for (const [groupKey, lines] of map.entries()) {
      groups.push(this.assembleOrderGroup(groupKey, lines));
    }

    return groups.sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      const latestA = a.lines.reduce((m, l) => (l.createdAt > m ? l.createdAt : m), '');
      const latestB = b.lines.reduce((m, l) => (l.createdAt > m ? l.createdAt : m), '');
      return latestB.localeCompare(latestA);
    });
  }

  private buildOrderGroupByKey(orders: ClientOrder[], groupKey: string): OrderGroup | null {
    const lines = orders.filter((o) => `${o.clientId}|${o.date}` === groupKey);
    if (lines.length === 0) return null;
    return this.assembleOrderGroup(groupKey, lines);
  }

  private assembleOrderGroup(groupKey: string, rawLines: ClientOrder[]): OrderGroup {
    const lines = [...rawLines].sort((a, b) => {
      const idxDiff = PRODUCT_TYPES.indexOf(a.productType) - PRODUCT_TYPES.indexOf(b.productType);
      if (idxDiff !== 0) return idxDiff;
      return a.id.localeCompare(b.id);
    });

    const first = lines[0];
    const totalBags = lines.reduce((sum, l) => sum + l.bags, 0);
    const originalTotalBags = lines.reduce((sum, l) => sum + l.originalBags, 0);
    const grossAmountPaise = lines.reduce(
      (sum, l) => sum + calculateBagTotalPaise(l.bags, l.ratePerKgPaise),
      0,
    );
    const wastageDeductionPaise = lines.reduce(
      (sum, l) => sum + (l.wastageDeductionPaise ?? 0),
      0,
    );
    const lineIds = new Set(lines.map((l) => l.id));
    const linkedWastageGrams = this.ledger
      .wastageEntries()
      .filter(
        (w) =>
          !!w.orderId && lineIds.has(w.orderId) && (w.clientDeductionAmountPaise ?? 0) > 0,
      )
      .reduce((sum, w) => sum + w.wastageGrams, 0);
    const wastageRatePerKgPaise =
      wastageDeductionPaise > 0 && linkedWastageGrams > 0
        ? Math.round((wastageDeductionPaise * 1000) / linkedWastageGrams)
        : null;
    const totalAmountPaise = lines.reduce((sum, l) => sum + l.totalAmountPaise, 0);
    const paidAmountPaise = lines.reduce((sum, l) => sum + l.paidAmountPaise, 0);
    const balanceDuePaise = Math.max(0, totalAmountPaise - paidAmountPaise);
    const overpaymentPaise = Math.max(0, paidAmountPaise - totalAmountPaise);

    return {
      groupKey,
      clientId: first.clientId,
      date: first.date,
      monthKey: first.monthKey,
      lines,
      totalBags,
      originalTotalBags,
      grossAmountPaise,
      wastageDeductionPaise,
      wastageRatePerKgPaise,
      totalAmountPaise,
      paidAmountPaise,
      balanceDuePaise,
      overpaymentPaise,
    };
  }

  lineGrossTotalPaise(line: ClientOrder): number {
    return calculateBagTotalPaise(line.bags, line.ratePerKgPaise);
  }

  private validateEditBagsForm(group: AbstractControl): ValidationErrors | null {
    const linesArr = group.get('lines') as FormArray<EditOrderBagLineForm> | null;
    if (!linesArr || linesArr.length === 0) return null;

    const raw = linesArr.getRawValue();
    const errors: ValidationErrors = {};
    let totalNewBags = 0;
    const additionalByProduct = new Map<ProductType, number>();
    const invalidRateProducts: ProductType[] = [];

    for (const line of raw) {
      const val = line.newBags;
      if (val === null || val === undefined || (val as unknown) === '') {
        errors['invalidBags'] = true;
        continue;
      }
      const n = Number(val);
      if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
        errors['invalidBags'] = true;
        continue;
      }
      if (raw.length === 1 && n < 1) {
        errors['zeroTotalBags'] = true;
      }
      if (n > 0 && rupeesToPaise(line.newRatePerKgRupees) <= 0) {
        invalidRateProducts.push(line.productType);
      }
      totalNewBags += n;
      const delta = n - line.previousBags;
      additionalByProduct.set(
        line.productType,
        (additionalByProduct.get(line.productType) ?? 0) + delta,
      );
    }

    if (totalNewBags < 1) {
      errors['zeroTotalBags'] = true;
    }

    if (invalidRateProducts.length > 0) {
      errors['invalidRate'] = invalidRateProducts;
    }

    const exceedingProducts: ProductType[] = [];
    for (const [pt, needed] of additionalByProduct.entries()) {
      if (needed > 0 && needed > this.ledger.getProductStockBags(pt)) {
        exceedingProducts.push(pt);
      }
    }
    if (exceedingProducts.length > 0) {
      errors['exceedsStock'] = exceedingProducts;
    }

    return Object.keys(errors).length > 0 ? errors : null;
  }

  openCreateOrderModal(): void {
    this.ledger.openCreateOrderModal();
  }

  openClientCollection(clientId: string): void {
    this.ledger.openCollectionForClient(clientId);
  }

  openEditBagsModal(target: OrderGroup | ClientOrder): void {
    this.editError.set(null);
    const key = 'groupKey' in target ? target.groupKey : `${target.clientId}|${target.date}`;
    this.editingGroupKey.set(key);

    const group = this.editingGroup();
    const linesArr = this.editBagsForm.controls.lines;
    linesArr.clear({ emitEvent: false });

    if (group) {
      for (const line of group.lines) {
        linesArr.push(
          this.fb.group({
            orderId: this.fb.nonNullable.control(line.id),
            productType: this.fb.nonNullable.control<ProductType>(line.productType),
            ratePerKgPaise: this.fb.nonNullable.control(line.ratePerKgPaise),
            previousBags: this.fb.nonNullable.control(line.bags),
            newBags: this.fb.control<number | null>(line.bags, [
              Validators.required,
              Validators.min(group.lines.length === 1 ? 1 : 0),
              Validators.pattern(/^\d+$/),
            ]),
            newRatePerKgRupees: this.fb.control<number | null>(
              paiseToRupees(line.ratePerKgPaise),
              [Validators.min(0)],
            ),
          }),
          { emitEvent: false },
        );
      }
    }

    this.editBagsForm.controls.notes.setValue('Bag return adjustment', { emitEvent: false });
    this.editBagsForm.updateValueAndValidity();
    this.editFormRevision.update((v) => v + 1);
  }

  closeEditBagsModal(): void {
    this.editingGroupKey.set(null);
  }

  submitEditBags(): void {
    this.editError.set(null);
    const group = this.editingGroup();
    if (!group || this.editBagsForm.invalid) {
      this.editBagsForm.markAllAsTouched();
      return;
    }

    const v = this.editBagsForm.getRawValue();
    const res = this.ledger.editClientOrderGroupBags({
      updates: v.lines.map((l) => ({
        orderId: l.orderId,
        newBags: Math.trunc(Number(l.newBags) || 0),
        newRatePerKgPaise: rupeesToPaise(l.newRatePerKgRupees),
      })),
      notes: v.notes ?? undefined,
    });

    if (!res.ok) {
      this.editError.set(res.error ?? 'Failed to update order bags.');
      return;
    }

    this.closeEditBagsModal();
  }

  openDeleteOrderModal(target: OrderGroup | ClientOrder): void {
    const key = 'groupKey' in target ? target.groupKey : `${target.clientId}|${target.date}`;
    this.deletingGroupKey.set(key);
  }

  closeDeleteOrderModal(): void {
    this.deletingGroupKey.set(null);
  }

  confirmDeleteOrder(): void {
    const group = this.deletingGroup();
    if (!group) return;
    this.ledger.deleteClientOrderGroup(group.lines.map((l) => l.id));
    this.closeDeleteOrderModal();
  }

  bagsToKg(bags: number): number {
    return bagsToKg(bags);
  }

  formatDate(dateStr: string): string {
    return formatDateShort(dateStr);
  }

  formatCurrency(paise: number): string {
    return formatInr(paise);
  }
}
