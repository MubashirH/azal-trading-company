import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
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
  History,
  LucideAngularModule,
  Package,
  PackagePlus,
  Recycle,
  Trash2,
  X,
} from 'lucide-angular';
import { KeepFocusedVisibleDirective } from '../../directives/keep-focused-visible.directive';
import {
  InventoryEntry,
  InventoryGroup,
  PRODUCT_TYPES,
  ProductType,
  WastageEntry,
  WastageStatus,
} from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import {
  bagsToKg,
  calculateBagTotalPaise,
  formatDateShort,
  formatInr,
  formatKg,
  getTodayIsoDate,
  paiseToRupees,
  rupeesToPaise,
} from '../../utils/ledger-math.util';
import { productStyle } from '../../utils/product-style.util';
import { AddInventoryModalComponent } from './add-inventory-modal.component';

export type EditInventoryLineForm = FormGroup<{
  productType: FormControl<ProductType>;
  bags: FormControl<number | null>;
  ratePerKgRupees: FormControl<number | null>;
}>;

interface EditInventoryLinePreview {
  productType: ProductType;
  previousBags: number;
  bags: number;
  kg: number;
  ratePaise: number;
  totalPaise: number;
  minAllowedBags: number;
  isActive: boolean;
  invalidBags: boolean;
  belowMinStock: boolean;
  missingRate: boolean;
}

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
          <div class="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 tabular-nums sm:text-sm">
            <span>
              Total Stock on Hand:
              <span class="font-semibold text-slate-800">{{ ledger.stockOnHandBags() }} bags</span>
              ({{ ledger.stockOnHandKg() | number }} kg)
            </span>
            <span class="text-slate-300" aria-hidden="true">•</span>
            <span data-total-remaining-stock-cost>
              Remaining Stock Cost:
              <span class="font-semibold text-emerald-700">
                {{ formatCurrency(ledger.remainingStockCostPaise(), false) }}
              </span>
            </span>
          </div>
        </div>

        <button
          type="button"
          (click)="openAddInventoryModal()"
          class="inline-flex items-center gap-1.5 self-start rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-blue-700 sm:self-auto sm:text-sm"
        >
          <lucide-icon [img]="PackagePlusIcon" class="h-4 w-4 text-blue-100" />
          Add Inventory Entry
        </button>
      </div>

      <!-- Product-Type Stock KPI Grid (2-col mobile, 3-col tablet, 5-col desktop) -->
      <div
        class="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5"
        aria-label="Stock by product type"
      >
        @for (kpi of productStockKpis(); track kpi.productType) {
          @let style = getProductStyle(kpi.productType);
          @let isActive = selectedProductFilter() === kpi.productType;
          <button
            type="button"
            (click)="toggleProductFilter(kpi.productType)"
            [attr.data-inventory-kpi]="kpi.productType"
            [attr.aria-pressed]="isActive"
            class="group rounded-xl border bg-white p-4 text-left shadow-2xs transition hover:shadow-sm sm:p-5"
            [ngClass]="
              isActive
                ? 'border-indigo-500 ring-2 ring-indigo-500/25'
                : 'border-slate-200 hover:border-slate-300'
            "
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="truncate text-[11px] font-semibold tracking-wide text-slate-500 uppercase sm:text-xs">
                  {{ kpi.productType }}
                </p>
                <p class="mt-2 flex items-baseline gap-1.5 tabular-nums">
                  <span
                    class="text-2xl font-extrabold tracking-tight sm:text-3xl"
                    [ngClass]="kpi.stockBags > 0 ? 'text-slate-900' : 'text-rose-600'"
                  >
                    {{ kpi.stockBags }}
                  </span>
                  <span class="text-xs font-medium text-slate-500 sm:text-sm">
                    {{ kpi.stockBags === 1 ? 'bag' : 'bags' }}
                  </span>
                </p>
                <p
                  class="mt-1 text-xs font-semibold tabular-nums sm:text-sm"
                  [ngClass]="kpi.stockBags > 0 ? style.text : 'text-rose-600'"
                >
                  {{ kpi.stockKg | number }} kg
                </p>
              </div>
              <div
                class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:h-11 sm:w-11"
                [ngClass]="style.iconBox"
              >
                <lucide-icon [img]="style.icon" class="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
            </div>

            <div
              [attr.data-inventory-kpi-cost]="kpi.productType"
              class="mt-2.5 flex items-baseline justify-between gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 tabular-nums sm:mt-3"
            >
              <span class="text-[11px] font-medium text-slate-500">Stock Cost</span>
              <span
                class="text-xs font-bold sm:text-sm"
                [ngClass]="kpi.stockBags > 0 ? 'text-slate-900' : 'text-slate-400'"
              >
                {{ formatCurrency(kpi.stockCostPaise, false) }}
              </span>
            </div>

            <div
              class="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 tabular-nums sm:mt-3 sm:pt-3 sm:text-xs"
            >
              <span>In: {{ kpi.purchasedBags }}b</span>
              <span>Out: {{ kpi.orderedBags }}b</span>
            </div>
          </button>
        }
      </div>

      <!-- Inventory Entries Table (Grouped by Date) -->
      <section class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        <div
          class="flex flex-col gap-2 border-b border-slate-200 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-sm font-semibold text-slate-900">Inventory Entries</h2>
              @if (selectedProductFilter() !== 'ALL') {
                <button
                  type="button"
                  (click)="selectedProductFilter.set('ALL')"
                  class="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
                >
                  {{ selectedProductFilter() }}
                  <lucide-icon [img]="XIcon" class="h-3 w-3" />
                </button>
              }
            </div>
            <p class="text-xs text-slate-500 tabular-nums">
              Showing {{ groupedInventory().length }} batch(es)
              ({{ visiblePeriodBags() }} bags •
              @if (visiblePeriodSourceWastagePaise() > 0) {
                <span class="line-through text-slate-400">{{ formatCurrency(visiblePeriodCostPaise()) }}</span>
                <span class="ml-1 font-semibold text-slate-800">{{ formatCurrency(visiblePeriodNetCostPaise()) }}</span>
                <span class="ml-1 text-emerald-700">
                  (−{{ formatCurrency(visiblePeriodSourceWastagePaise()) }} source wastage)
                </span>
              } @else {
                {{ formatCurrency(visiblePeriodCostPaise()) }}
              })
            </p>
          </div>
          <span class="text-xs text-slate-500 tabular-nums">
            Period Paid: {{ formatCurrency(visiblePeriodPaidPaise()) }}
          </span>
        </div>

        <div class="overflow-x-auto">
          <table class="min-w-full text-left text-xs sm:text-sm">
            <thead
              class="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500 uppercase sm:text-xs"
            >
              <tr>
                <th
                  class="sticky left-0 z-20 border-r border-slate-200/80 bg-slate-50 px-2.5 py-2.5 whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)] sm:px-4 sm:py-3"
                >
                  Date
                </th>
                <th
                  class="w-[92px] min-w-[92px] max-w-[92px] px-1.5 py-2.5 whitespace-nowrap sm:w-auto sm:min-w-0 sm:max-w-none sm:px-4 sm:py-3"
                >
                  Product
                </th>
                <th class="px-2.5 py-2.5 text-right whitespace-nowrap sm:px-4 sm:py-3">
                  <div
                    class="inline-flex items-center rounded-md border border-slate-200 bg-white p-0.5 text-[11px] font-semibold normal-case shadow-2xs"
                    role="group"
                    aria-label="Inventory quantity unit switch"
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
                <th
                  class="border-l border-slate-200/70 px-2.5 py-2.5 text-right whitespace-nowrap sm:px-4 sm:py-3"
                >
                  Batch Total
                </th>
                <th class="px-2.5 py-2.5 text-right whitespace-nowrap sm:px-4 sm:py-3">Paid</th>
                <th class="px-2.5 py-2.5 text-right whitespace-nowrap sm:px-4 sm:py-3">Balance</th>
                <th class="px-2.5 py-2.5 whitespace-nowrap sm:px-4 sm:py-3">Status</th>
                <th class="px-2.5 py-2.5 text-right whitespace-nowrap sm:px-4 sm:py-3">Actions</th>
              </tr>
            </thead>

            @for (group of groupedInventory(); track group.groupKey; let gIdx = $index) {
              <tbody
                [attr.data-inventory-group]="group.groupKey"
                class="group border-b border-slate-200 transition-colors last:border-b-0"
                [ngClass]="
                  gIdx % 2 === 1
                    ? 'bg-slate-50/75 hover:bg-slate-100/70'
                    : 'bg-white hover:bg-slate-100/70'
                "
              >
                @for (line of group.lines; track line.id; let lineIdx = $index) {
                  <tr [ngClass]="lineIdx > 0 ? 'border-t border-slate-100/90' : ''">
                    <!-- Single Date cell spanning all products purchased on that date -->
                    @if (lineIdx === 0) {
                      <td
                        [attr.rowspan]="group.lines.length"
                        class="sticky left-0 z-10 border-r border-slate-100 px-2.5 py-2.5 align-middle font-medium whitespace-nowrap text-slate-900 tabular-nums shadow-[2px_0_4px_-2px_rgba(15,23,42,0.06)] transition-colors sm:px-4 sm:py-3"
                        [ngClass]="
                          gIdx % 2 === 1
                            ? 'bg-slate-50 group-hover:bg-slate-100'
                            : 'bg-white group-hover:bg-slate-100'
                        "
                      >
                        {{ formatDate(group.date) }}
                      </td>
                    }

                    <!-- Product Type (Separate row per product) -->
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

                    <!-- Quantity: Bags or Kgs (Separate row per product) -->
                    <td
                      class="whitespace-nowrap px-2.5 py-2 text-right align-middle font-semibold text-slate-900 tabular-nums sm:px-4 sm:py-2.5"
                    >
                      @if (quantityUnit() === 'BAGS') {
                        {{ line.bags }} {{ line.bags === 1 ? 'bag' : 'bags' }}
                      } @else {
                        {{ bagsToKg(line.bags) | number }} kg
                      }
                    </td>

                    <!-- Rate/kg (Separate row per product) -->
                    <td
                      class="whitespace-nowrap px-2.5 py-2 text-right align-middle text-slate-700 tabular-nums sm:px-4 sm:py-2.5"
                    >
                      {{ formatCurrency(line.ratePerKgPaise) }}
                    </td>

                    <!-- Line Total (Separate row per product) -->
                    <td
                      class="whitespace-nowrap px-2.5 py-2 text-right align-middle font-medium text-slate-800 tabular-nums sm:px-4 sm:py-2.5"
                    >
                      {{ formatCurrency(line.totalAmountPaise) }}
                    </td>

                    <!-- Single-row accumulated totals, Paid, Balance, Status & Actions -->
                    @if (lineIdx === 0) {
                      <!-- Accumulated Batch Total -->
                      <td
                        [attr.rowspan]="group.lines.length"
                        class="whitespace-nowrap border-l border-slate-100 px-2.5 py-2.5 text-right align-middle tabular-nums sm:px-4 sm:py-3"
                      >
                        <span class="font-bold text-slate-900">
                          {{ formatCurrency(group.totalAmountPaise) }}
                        </span>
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

                      <!-- Single Paid -->
                      <td
                        [attr.rowspan]="group.lines.length"
                        class="whitespace-nowrap px-2.5 py-2.5 text-right align-middle text-emerald-700 tabular-nums sm:px-4 sm:py-3"
                      >
                        {{ formatCurrency(group.paidAmountPaise) }}
                      </td>

                      <!-- Single Balance -->
                      <td
                        [attr.rowspan]="group.lines.length"
                        class="whitespace-nowrap px-2.5 py-2.5 text-right align-middle font-semibold tabular-nums sm:px-4 sm:py-3"
                        [ngClass]="group.balanceDuePaise > 0 ? 'text-amber-700' : 'text-slate-400'"
                      >
                        {{ formatCurrency(group.balanceDuePaise) }}
                      </td>

                      <!-- Single Status -->
                      <td
                        [attr.rowspan]="group.lines.length"
                        class="whitespace-nowrap px-2.5 py-2.5 align-middle sm:px-4 sm:py-3"
                      >
                        @if (group.balanceDuePaise === 0) {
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

                      <!-- Single Actions -->
                      <td
                        [attr.rowspan]="group.lines.length"
                        class="whitespace-nowrap px-2.5 py-2.5 text-right align-middle sm:px-4 sm:py-3"
                      >
                        <div class="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            (click)="openPaymentModal(group)"
                            class="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition"
                            [ngClass]="
                              group.balanceDuePaise > 0
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'border-sky-200 bg-sky-50/60 text-sky-700 hover:bg-sky-100'
                            "
                          >
                            <lucide-icon
                              [img]="group.balanceDuePaise > 0 ? CreditCardIcon : HistoryIcon"
                              class="h-3.5 w-3.5"
                            />
                            {{ group.balanceDuePaise > 0 ? 'Pay Balance' : 'History' }}
                          </button>

                          <button
                            type="button"
                            (click)="openEditModal(group)"
                            [attr.aria-label]="'Edit inventory batch from ' + formatDate(group.date)"
                            class="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1 text-xs font-medium text-amber-800 transition hover:bg-amber-100"
                          >
                            <lucide-icon [img]="EditIcon" class="h-3.5 w-3.5 text-amber-600" />
                            Edit
                          </button>

                          <button
                            type="button"
                            (click)="openDeleteModal(group)"
                            [attr.aria-label]="'Delete inventory batch from ' + formatDate(group.date)"
                            title="Delete inventory batch"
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
                  <td colspan="10" class="px-4 py-8 text-center text-sm text-slate-500">
                    No inventory entries match the active filters.
                  </td>
                </tr>
              </tbody>
            }

            <!-- Source Wastage Deductions & Net Inventory Cost Footer (shows Source Rate only) -->
            @if (visibleSourceWastageEntries().length > 0) {
              <tfoot class="border-t-2 border-slate-200 bg-emerald-50/40">
                @for (w of visibleSourceWastageEntries(); track w.id) {
                  <tr
                    [attr.data-inventory-source-wastage-row]="w.id"
                    class="border-b border-slate-200/80 transition hover:bg-emerald-50/70"
                  >
                    <td
                      class="sticky left-0 z-10 border-r border-slate-200/80 bg-emerald-50 px-2.5 py-2.5 font-medium whitespace-nowrap text-emerald-900 tabular-nums shadow-[2px_0_4px_-2px_rgba(15,23,42,0.06)] sm:px-4 sm:py-2.5"
                    >
                      {{ formatDate(w.settledDate || w.date) }}
                    </td>
                    <td class="px-1.5 py-2 whitespace-nowrap sm:px-4 sm:py-2.5">
                      <span
                        class="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 sm:text-xs"
                      >
                        <lucide-icon [img]="RecycleIcon" class="h-3 w-3 shrink-0" />
                        Source Wastage
                      </span>
                    </td>
                    <td class="whitespace-nowrap px-2.5 py-2 text-right font-medium text-emerald-900 tabular-nums sm:px-4 sm:py-2.5">
                      {{ formatWeight(w.wastageGrams) }}
                    </td>
                    <td
                      [attr.data-source-wastage-rate]="w.id"
                      class="whitespace-nowrap px-2.5 py-2 text-right font-semibold text-emerald-800 tabular-nums sm:px-4 sm:py-2.5"
                    >
                      {{ formatCurrency(w.sourceSaleRatePerKgPaise!) }}/kg
                    </td>
                    <td class="whitespace-nowrap px-2.5 py-2 text-right font-semibold text-emerald-700 tabular-nums sm:px-4 sm:py-2.5">
                      -{{ formatCurrency(w.deductionAmountPaise) }}
                    </td>
                    <td class="whitespace-nowrap border-l border-slate-200/70 px-2.5 py-2 text-right font-bold text-emerald-700 tabular-nums sm:px-4 sm:py-2.5">
                      -{{ formatCurrency(w.deductionAmountPaise) }}
                    </td>
                    <td class="whitespace-nowrap px-2.5 py-2 text-right text-slate-400 tabular-nums sm:px-4 sm:py-2.5">
                      —
                    </td>
                    <td class="whitespace-nowrap px-2.5 py-2 text-right font-semibold text-emerald-700 tabular-nums sm:px-4 sm:py-2.5">
                      -{{ formatCurrency(w.deductionAmountPaise) }}
                    </td>
                    <td class="whitespace-nowrap px-2.5 py-2 sm:px-4 sm:py-2.5">
                      <span
                        class="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-emerald-600/20"
                      >
                        <lucide-icon [img]="CheckCircleIcon" class="h-3 w-3" />
                        SOURCE DED.
                      </span>
                    </td>
                    <td class="whitespace-nowrap px-2.5 py-2 text-right sm:px-4 sm:py-2.5">
                      <button
                        type="button"
                        (click)="ledger.setTab('wastage')"
                        class="text-xs font-medium text-emerald-700 hover:underline"
                      >
                        Wastage →
                      </button>
                    </td>
                  </tr>
                }

                <!-- Net Inventory Cost Summary Row -->
                <tr data-inventory-net-total-row class="bg-slate-50 font-semibold">
                  <td
                    colspan="4"
                    class="px-2.5 py-3 text-left text-xs font-semibold text-slate-800 sm:px-4"
                  >
                    Net Total Inventory Cost (after Source Wastage)
                  </td>
                  <td class="whitespace-nowrap px-2.5 py-3 text-right text-xs text-slate-400 line-through tabular-nums sm:px-4">
                    {{ formatCurrency(visiblePeriodCostPaise()) }}
                  </td>
                  <td
                    data-inventory-net-cost-cell
                    class="whitespace-nowrap border-l border-slate-200/70 px-2.5 py-3 text-right tabular-nums sm:px-4"
                  >
                    <span class="font-bold text-slate-900">
                      {{ formatCurrency(visiblePeriodNetCostPaise()) }}
                    </span>
                    <span class="mt-0.5 block text-[10px] font-medium text-emerald-700">
                      Source Ded: -{{ formatCurrency(visiblePeriodSourceWastagePaise()) }}
                    </span>
                  </td>
                  <td class="whitespace-nowrap px-2.5 py-3 text-right font-semibold text-emerald-700 tabular-nums sm:px-4">
                    {{ formatCurrency(visiblePeriodPaidPaise()) }}
                  </td>
                  <td
                    data-inventory-net-balance-cell
                    class="whitespace-nowrap px-2.5 py-3 text-right font-bold tabular-nums sm:px-4"
                    [ngClass]="
                      visiblePeriodNetBalancePaise() > 0 ? 'text-indigo-700' : 'text-emerald-700'
                    "
                  >
                    {{ formatCurrency(visiblePeriodNetBalancePaise()) }}
                  </td>
                  <td colspan="2" class="px-2.5 py-3 text-right text-[11px] font-medium text-slate-500 sm:px-4">
                    Net Payable to Source
                  </td>
                </tr>
              </tfoot>
            }
          </table>
        </div>
      </section>
    </div>

    <!-- Add Inventory Modal -->
    <app-add-inventory-modal />

    <!-- Edit Inventory Batch Modal -->
    @if (editingGroup(); as targetGroup) {
      <div
        appKeepFocusedVisible
        class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4"
      >
        <div
          class="max-h-[90dvh] w-full max-w-2xl overflow-x-hidden overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6"
        >
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div class="flex items-center gap-2">
              <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <lucide-icon [img]="EditIcon" class="h-4 w-4" />
              </div>
              <div>
                <h3 class="text-base font-semibold text-slate-900">
                  Edit Inventory Batch ({{ formatDate(targetGroup.date) }})
                </h3>
                <p class="text-xs text-slate-500">
                  Update purchase date, bags, or per-kg rates across product types
                </p>
              </div>
            </div>
            <button
              type="button"
              (click)="closeEditModal()"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <lucide-icon [img]="XIcon" class="h-5 w-5" />
            </button>
          </div>

          <form [formGroup]="editForm" (ngSubmit)="submitEdit()" class="mt-4 space-y-4">
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div class="min-w-0">
                <label class="mb-1 block text-xs font-medium text-slate-700">Purchase Date</label>
                <input
                  type="date"
                  formControlName="date"
                  class="w-full min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>

              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Notes (Optional)</label>
                <input
                  type="text"
                  formControlName="notes"
                  placeholder="Lot number, transport memo, or adjustment note"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>
            </div>

            <!-- Per-Product Editable Bags & Rate Inputs -->
            <div formArrayName="products" class="space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <label class="text-xs font-semibold text-slate-800">
                  Products — Bags &amp; Rate (₹ per kg)
                </label>
                @if (editPreview(); as preview) {
                  <span
                    class="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 tabular-nums"
                  >
                    {{ preview.activeProductCount }}
                    {{ preview.activeProductCount === 1 ? 'product' : 'products' }}
                    · {{ preview.totalBags }}
                    {{ preview.totalBags === 1 ? 'bag' : 'bags' }}
                  </span>
                }
              </div>

              <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                @for (lineCtrl of editProductLineControls; track lineCtrl.controls.productType.value; let i = $index) {
                  @let pt = lineCtrl.controls.productType.value;
                  @let style = getProductStyle(pt);
                  @let linePrev = editPreview()?.lines?.[i];
                  <div
                    [formGroupName]="i"
                    [attr.data-edit-inventory-product-row]="pt"
                    class="rounded-xl border p-3 transition"
                    [ngClass]="
                      linePrev?.invalidBags || linePrev?.belowMinStock || linePrev?.missingRate
                        ? 'border-rose-300 bg-rose-50/40'
                        : linePrev?.isActive
                          ? 'border-amber-200 bg-amber-50/40 shadow-2xs'
                          : 'border-slate-200 bg-white'
                    "
                  >
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex min-w-0 items-center gap-2">
                        <div
                          class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                          [ngClass]="style.iconBox"
                        >
                          <lucide-icon [img]="style.icon" class="h-3.5 w-3.5" />
                        </div>
                        <div class="min-w-0">
                          <p class="truncate text-xs font-semibold text-slate-900">{{ pt }}</p>
                          <p class="text-[11px] text-slate-500 tabular-nums">
                            @if (linePrev && linePrev.previousBags > 0) {
                              Was {{ linePrev.previousBags }}b
                              @if (linePrev.minAllowedBags > 0) {
                                · min {{ linePrev.minAllowedBags }}b
                              }
                            } @else {
                              Not in batch
                            }
                          </p>
                        </div>
                      </div>

                      <div class="shrink-0 text-right tabular-nums">
                        @if (linePrev && linePrev.isActive && linePrev.totalPaise > 0) {
                          <p class="text-xs font-bold text-slate-900">
                            {{ formatCurrency(linePrev.totalPaise) }}
                          </p>
                          <p class="text-[10px] text-slate-500">{{ linePrev.kg | number }} kg</p>
                        } @else if (linePrev?.isActive) {
                          <p class="text-[11px] font-medium text-amber-700">
                            {{ linePrev?.kg | number }} kg
                          </p>
                        } @else {
                          <span class="text-[11px] text-slate-400">—</span>
                        }
                      </div>
                    </div>

                    <div class="mt-2.5 grid grid-cols-2 gap-2">
                      <div>
                        <label
                          [attr.for]="'edit-inv-bags-' + i"
                          class="mb-1 block text-[11px] font-medium text-slate-600"
                        >
                          Bags
                        </label>
                        <input
                          [id]="'edit-inv-bags-' + i"
                          type="number"
                          min="0"
                          step="1"
                          inputmode="numeric"
                          placeholder="0"
                          formControlName="bags"
                          [attr.aria-label]="'Edit ' + pt + ' inventory bags'"
                          class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          [attr.for]="'edit-inv-rate-' + i"
                          class="mb-1 block text-[11px] font-medium text-slate-600"
                        >
                          Rate (₹/kg)
                        </label>
                        <input
                          [id]="'edit-inv-rate-' + i"
                          type="number"
                          min="0.01"
                          step="0.01"
                          inputmode="decimal"
                          placeholder="52.00"
                          formControlName="ratePerKgRupees"
                          [attr.aria-label]="'Edit ' + pt + ' inventory rate per kg'"
                          class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                        />
                      </div>
                    </div>

                    @if (linePrev?.invalidBags) {
                      <p class="mt-1.5 text-[11px] font-medium text-rose-600">
                        Enter a whole number of bags (0 or more).
                      </p>
                    } @else if (linePrev?.belowMinStock) {
                      <p class="mt-1.5 text-[11px] font-medium text-rose-600">
                        Min {{ linePrev?.minAllowedBags }} {{ pt }} bags required (already sold to clients).
                      </p>
                    }
                    @if (linePrev?.missingRate) {
                      <p class="mt-1 text-[11px] font-medium text-rose-600">
                        Enter rate (₹/kg) for {{ pt }}.
                      </p>
                    }
                  </div>
                }
              </div>
            </div>

            <!-- Live Combined Edit Preview -->
            @if (editPreview(); as preview) {
              <div
                class="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs sm:grid-cols-4"
              >
                <div>
                  <span class="block text-slate-500">Batch Weight</span>
                  <span class="mt-0.5 block font-semibold text-slate-900 tabular-nums">
                    {{ preview.previousTotalBags }} → {{ preview.totalBags }}b ({{
                      preview.totalKg | number
                    }}
                    kg)
                  </span>
                </div>
                <div>
                  <span class="block text-slate-500">Revised Total</span>
                  <span class="mt-0.5 block font-bold text-slate-900 tabular-nums">
                    {{ formatCurrency(preview.totalPaise) }}
                  </span>
                </div>
                <div>
                  <span class="block text-slate-500">Paid</span>
                  <span class="mt-0.5 block font-semibold text-emerald-700 tabular-nums">
                    {{ formatCurrency(preview.effectivePaidPaise) }}
                  </span>
                </div>
                <div>
                  <span class="block text-slate-500">Balance Due</span>
                  <span
                    class="mt-0.5 block font-semibold tabular-nums"
                    [ngClass]="preview.balancePaise > 0 ? 'text-amber-700' : 'text-slate-600'"
                  >
                    {{ formatCurrency(preview.balancePaise) }}
                  </span>
                </div>
              </div>

              @if (preview.paidAdjusted) {
                <div
                  class="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"
                >
                  <lucide-icon [img]="AlertTriangleIcon" class="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <p>
                    Already paid amount ({{ formatCurrency(preview.previousPaidPaise) }}) exceeds the
                    revised total ({{ formatCurrency(preview.totalPaise) }}) and will be adjusted to
                    <strong class="tabular-nums">{{ formatCurrency(preview.effectivePaidPaise) }}</strong>.
                  </p>
                </div>
              }
            }

            @if (editError()) {
              <p class="text-xs font-medium text-rose-600">{{ editError() }}</p>
            }

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                (click)="closeEditModal()"
                class="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                [disabled]="editForm.invalid"
                class="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <lucide-icon [img]="EditIcon" class="h-3.5 w-3.5" />
                Save Changes
              </button>
            </div>
          </form>
        </div>
      </div>
    }

    <!-- Grouped Payment Drawer / Modal -->
    @if (activePaymentGroup(); as target) {
      <div
        appKeepFocusedVisible
        class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4"
      >
        <div
          class="max-h-[90dvh] w-full max-w-lg overflow-x-hidden overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6"
        >
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 class="text-base font-semibold text-slate-900">
                Source Batch Settlement ({{ formatDate(target.date) }})
              </h3>
              <p class="text-xs text-slate-500">
                {{ target.totalBags }} {{ target.totalBags === 1 ? 'bag' : 'bags' }} ({{
                  bagsToKg(target.totalBags) | number
                }}
                kg) • {{ target.lines.length }}
                {{ target.lines.length === 1 ? 'product' : 'products' }}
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

          <!-- Product Breakdown -->
          @if (target.lines.length > 1) {
            <div class="mt-3 space-y-1.5 rounded-xl border border-slate-100 bg-slate-50/60 p-3 text-xs">
              @for (line of target.lines; track line.id) {
                <div class="flex items-center justify-between gap-2">
                  <span class="font-medium text-slate-800">
                    {{ line.productType }} · {{ line.bags }}b @ {{ formatCurrency(line.ratePerKgPaise) }}/kg
                  </span>
                  <span class="font-semibold text-slate-900 tabular-nums">
                    {{ formatCurrency(line.totalAmountPaise) }}
                  </span>
                </div>
              }
            </div>
          }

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
              <p class="text-slate-500">Balance</p>
              <p class="mt-0.5 font-bold text-amber-700 tabular-nums">
                {{ formatCurrency(target.balanceDuePaise) }}
              </p>
            </div>
          </div>

          @if (target.balanceDuePaise > 0) {
            <form [formGroup]="paymentForm" (ngSubmit)="submitPayment()" class="mt-4 space-y-3">
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div class="min-w-0">
                  <label class="mb-1 block text-xs font-medium text-slate-700">Payment Date</label>
                  <input
                    type="date"
                    formControlName="date"
                    class="w-full min-w-0 max-w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
                  placeholder="NEFT / RTGS / Cash reference"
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
              @for (p of activePaymentRecords(); track p.id) {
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
              <dt class="text-slate-500">Purchase Date</dt>
              <dd class="font-medium text-slate-800 tabular-nums">{{ formatDate(target.date) }}</dd>
            </div>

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

            <div class="flex items-center justify-between">
              <dt class="text-slate-500">Batch Total</dt>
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
              <dt class="text-slate-600">Balance Due</dt>
              <dd
                class="font-bold tabular-nums"
                [ngClass]="target.balanceDuePaise > 0 ? 'text-amber-700' : 'text-slate-600'"
              >
                {{ formatCurrency(target.balanceDuePaise) }}
              </dd>
            </div>
          </dl>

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
  readonly RecycleIcon = Recycle;
  readonly CreditCardIcon = CreditCard;
  readonly EditIcon = Edit3;
  readonly AlertTriangleIcon = AlertTriangle;
  readonly HistoryIcon = History;
  readonly CheckCircleIcon = CheckCircle2;
  readonly ClockIcon = Clock;
  readonly TrashIcon = Trash2;
  readonly XIcon = X;

  readonly getProductStyle = productStyle;

  readonly paymentError = signal<string | null>(null);
  readonly editError = signal<string | null>(null);
  readonly activePaymentGroupKey = signal<string | null>(null);
  readonly editingGroupKey = signal<string | null>(null);
  readonly deletingGroupKey = signal<string | null>(null);
  readonly selectedProductFilter = signal<ProductType | 'ALL'>('ALL');
  readonly quantityUnit = signal<'BAGS' | 'KG'>('BAGS');
  private readonly editFormRevision = signal<number>(0);

  readonly productStockKpis = computed(() => {
    const stockMap = this.ledger.stockBagsByProduct();
    const costMap = this.ledger.remainingStockCostByProduct();
    const orderedMap = this.ledger.orderedBagsByProduct();
    const allInventory = this.ledger.inventoryEntries();

    return PRODUCT_TYPES.map((productType) => {
      const stockBags = stockMap[productType] ?? 0;
      const stockCostPaise = costMap[productType] ?? 0;
      const orderedBags = orderedMap[productType] ?? 0;
      const purchasedBags = allInventory
        .filter((e) => e.productType === productType)
        .reduce((sum, e) => sum + e.bags, 0);

      return {
        productType,
        stockBags,
        stockKg: bagsToKg(stockBags),
        stockCostPaise,
        purchasedBags,
        orderedBags,
      };
    });
  });

  readonly visibleEntries = computed<InventoryEntry[]>(() => {
    const product = this.selectedProductFilter();
    const entries = this.ledger.filteredInventoryEntries();
    return product === 'ALL' ? entries : entries.filter((e) => e.productType === product);
  });

  readonly groupedInventory = computed<InventoryGroup[]>(() =>
    this.groupInventoryEntries(this.visibleEntries()),
  );

  readonly visiblePeriodBags = computed(() =>
    this.visibleEntries().reduce((sum, e) => sum + e.bags, 0),
  );

  readonly visiblePeriodCostPaise = computed(() =>
    this.visibleEntries().reduce((sum, e) => sum + e.totalAmountPaise, 0),
  );

  readonly visiblePeriodPaidPaise = computed(() =>
    this.visibleEntries().reduce((sum, e) => sum + e.paidAmountPaise, 0),
  );

  readonly visibleSourceWastageEntries = computed<WastageEntry[]>(() => {
    if (this.selectedProductFilter() !== 'ALL') return [];
    return this.ledger
      .filteredWastageEntries()
      .filter(
        (w) =>
          w.status === WastageStatus.DEDUCTED &&
          w.sourceSaleRatePerKgPaise !== null &&
          w.deductionAmountPaise > 0,
      );
  });

  readonly visiblePeriodSourceWastagePaise = computed(() =>
    this.visibleSourceWastageEntries().reduce((sum, w) => sum + w.deductionAmountPaise, 0),
  );

  readonly visiblePeriodNetCostPaise = computed(
    () => this.visiblePeriodCostPaise() - this.visiblePeriodSourceWastagePaise(),
  );

  readonly visiblePeriodNetBalancePaise = computed(
    () => this.visiblePeriodNetCostPaise() - this.visiblePeriodPaidPaise(),
  );

  readonly activePaymentGroup = computed<InventoryGroup | null>(() => {
    const key = this.activePaymentGroupKey();
    if (!key) return null;
    return this.buildInventoryGroupByDate(this.ledger.inventoryEntries(), key);
  });

  readonly activePaymentRecords = computed(() => {
    const group = this.activePaymentGroup();
    if (!group) return [];
    return this.ledger.getPaymentsForTargets(
      'INVENTORY',
      group.lines.map((l) => l.id),
    );
  });

  readonly deletingGroup = computed<InventoryGroup | null>(() => {
    const key = this.deletingGroupKey();
    if (!key) return null;
    return this.buildInventoryGroupByDate(this.ledger.inventoryEntries(), key);
  });

  readonly editingGroup = computed<InventoryGroup | null>(() => {
    const key = this.editingGroupKey();
    if (!key) return null;
    return this.buildInventoryGroupByDate(this.ledger.inventoryEntries(), key);
  });

  readonly editForm = this.fb.group(
    {
      date: [getTodayIsoDate(), Validators.required],
      products: this.fb.array<EditInventoryLineForm>(
        PRODUCT_TYPES.map((pt) => this.createEditProductLineGroup(pt)),
      ),
      notes: [''],
    },
    { validators: [(g) => this.validateEditForm(g)] },
  );

  readonly editFormVal = toSignal(this.editForm.valueChanges, {
    initialValue: this.editForm.getRawValue(),
  });

  get editProductLineControls(): EditInventoryLineForm[] {
    return this.editForm.controls.products.controls;
  }

  getEditProductLineControl(productType: ProductType): EditInventoryLineForm {
    const idx = PRODUCT_TYPES.indexOf(productType);
    return this.editForm.controls.products.at(idx >= 0 ? idx : 0);
  }

  readonly editPreview = computed(() => {
    this.editFormRevision();
    this.editFormVal();
    const group = this.editingGroup();
    if (!group) return null;

    const entryIds = group.lines.map((l) => l.id);
    const rawLines = this.editForm.controls.products.getRawValue();

    const lines: EditInventoryLinePreview[] = PRODUCT_TYPES.map((pt, idx) => {
      const row = rawLines[idx];
      const previousBags = group.lines
        .filter((l) => l.productType === pt)
        .reduce((sum, l) => sum + l.bags, 0);
      const minAllowedBags = this.ledger.getMinAllowedInventoryBags(entryIds, pt);

      const rawBags = row?.bags;
      const isEmptyBags = rawBags === null || rawBags === undefined || (rawBags as unknown) === '';
      const parsedBags = isEmptyBags ? 0 : Number(rawBags);
      const invalidBags =
        !isEmptyBags &&
        (!Number.isFinite(parsedBags) || !Number.isInteger(parsedBags) || parsedBags < 0);
      const bags = !invalidBags && parsedBags > 0 ? parsedBags : 0;
      const isActive = bags > 0;
      const belowMinStock = !invalidBags && bags < minAllowedBags;
      const ratePaise = rupeesToPaise(row?.ratePerKgRupees);
      const missingRate = isActive && ratePaise <= 0;
      const totalPaise = isActive && ratePaise > 0 ? calculateBagTotalPaise(bags, ratePaise) : 0;

      return {
        productType: pt,
        previousBags,
        bags,
        kg: bagsToKg(bags),
        ratePaise,
        totalPaise,
        minAllowedBags,
        isActive,
        invalidBags,
        belowMinStock,
        missingRate,
      };
    });

    const activeProductCount = lines.filter((l) => l.isActive).length;
    const totalBags = lines.reduce((sum, l) => sum + l.bags, 0);
    const totalPaise = lines.reduce((sum, l) => sum + l.totalPaise, 0);
    const previousPaidPaise = group.paidAmountPaise;
    const effectivePaidPaise = Math.min(previousPaidPaise, totalPaise);
    const balancePaise = Math.max(0, totalPaise - effectivePaidPaise);

    return {
      lines,
      activeProductCount,
      previousTotalBags: group.totalBags,
      totalBags,
      totalKg: bagsToKg(totalBags),
      totalPaise,
      previousPaidPaise,
      effectivePaidPaise,
      balancePaise,
      paidAdjusted: totalPaise > 0 && previousPaidPaise > totalPaise,
    };
  });

  readonly paymentForm = this.fb.group({
    date: [getTodayIsoDate(), Validators.required],
    amountRupees: [0, [Validators.required, Validators.min(0.01)]],
    notes: [''],
  });

  private groupInventoryEntries(entries: InventoryEntry[]): InventoryGroup[] {
    const map = new Map<string, InventoryEntry[]>();
    for (const entry of entries) {
      const key = entry.date;
      const bucket = map.get(key);
      if (bucket) {
        bucket.push(entry);
      } else {
        map.set(key, [entry]);
      }
    }

    const groups: InventoryGroup[] = [];
    for (const [groupKey, lines] of map.entries()) {
      groups.push(this.assembleInventoryGroup(groupKey, lines));
    }

    return groups.sort((a, b) => b.date.localeCompare(a.date));
  }

  private buildInventoryGroupByDate(entries: InventoryEntry[], dateKey: string): InventoryGroup | null {
    const lines = entries.filter((e) => e.date === dateKey);
    if (lines.length === 0) return null;
    return this.assembleInventoryGroup(dateKey, lines);
  }

  private assembleInventoryGroup(groupKey: string, rawLines: InventoryEntry[]): InventoryGroup {
    const lines = [...rawLines].sort((a, b) => {
      const idxDiff = PRODUCT_TYPES.indexOf(a.productType) - PRODUCT_TYPES.indexOf(b.productType);
      if (idxDiff !== 0) return idxDiff;
      return a.id.localeCompare(b.id);
    });

    const first = lines[0];
    const totalBags = lines.reduce((sum, l) => sum + l.bags, 0);
    const totalAmountPaise = lines.reduce((sum, l) => sum + l.totalAmountPaise, 0);
    const paidAmountPaise = lines.reduce((sum, l) => sum + l.paidAmountPaise, 0);
    const balanceDuePaise = Math.max(0, totalAmountPaise - paidAmountPaise);

    return {
      groupKey,
      date: first.date,
      monthKey: first.monthKey,
      sourceId: first.sourceId,
      lines,
      totalBags,
      totalAmountPaise,
      paidAmountPaise,
      balanceDuePaise,
    };
  }

  toggleProductFilter(productType: ProductType): void {
    this.selectedProductFilter.update((cur) => (cur === productType ? 'ALL' : productType));
  }

  openAddInventoryModal(): void {
    this.ledger.openAddInventoryModal();
  }

  openPaymentModal(target: InventoryGroup | InventoryEntry): void {
    this.paymentError.set(null);
    const dateKey = 'groupKey' in target ? target.groupKey : target.date;
    this.activePaymentGroupKey.set(dateKey);
    const group = this.activePaymentGroup();
    this.paymentForm.reset({
      date: getTodayIsoDate(),
      amountRupees: paiseToRupees(group?.balanceDuePaise ?? 0),
      notes: '',
    });
  }

  closePaymentModal(): void {
    this.activePaymentGroupKey.set(null);
  }

  submitPayment(): void {
    this.paymentError.set(null);
    const group = this.activePaymentGroup();
    if (!group || this.paymentForm.invalid) return;

    const v = this.paymentForm.getRawValue();
    const res = this.ledger.recordInventoryGroupPayment({
      entryIds: group.lines.map((l) => l.id),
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

  openDeleteModal(target: InventoryGroup | InventoryEntry): void {
    const dateKey = 'groupKey' in target ? target.groupKey : target.date;
    this.deletingGroupKey.set(dateKey);
  }

  private createEditProductLineGroup(productType: ProductType): EditInventoryLineForm {
    return this.fb.group({
      productType: this.fb.nonNullable.control<ProductType>(productType),
      bags: this.fb.control<number | null>(null, [Validators.min(0)]),
      ratePerKgRupees: this.fb.control<number | null>(null, [Validators.min(0)]),
    });
  }

  private validateEditForm(groupCtrl: AbstractControl): ValidationErrors | null {
    const targetGroup = this.editingGroup();
    if (!targetGroup) return null;

    const entryIds = targetGroup.lines.map((l) => l.id);
    const productsCtrl = groupCtrl.get('products') as FormArray<EditInventoryLineForm> | null;
    const lines = productsCtrl ? productsCtrl.getRawValue() : [];
    const errors: ValidationErrors = {};

    let activeCount = 0;
    const invalidBagsProducts: ProductType[] = [];
    const belowMinStockProducts: ProductType[] = [];
    const invalidRateProducts: ProductType[] = [];

    for (const line of lines) {
      const pt = line.productType;
      const rawBags = line.bags;
      const isEmptyBags = rawBags === null || rawBags === undefined || (rawBags as unknown) === '';
      const minRequired = this.ledger.getMinAllowedInventoryBags(entryIds, pt);

      if (isEmptyBags) {
        if (minRequired > 0) {
          belowMinStockProducts.push(pt);
        }
        continue;
      }

      const numBags = Number(rawBags);
      if (!Number.isFinite(numBags) || !Number.isInteger(numBags) || numBags < 0) {
        invalidBagsProducts.push(pt);
        continue;
      }

      if (numBags < minRequired) {
        belowMinStockProducts.push(pt);
      }

      if (numBags === 0) {
        continue;
      }

      activeCount += 1;
      const ratePaise = rupeesToPaise(line.ratePerKgRupees);
      if (ratePaise <= 0) {
        invalidRateProducts.push(pt);
      }
    }

    if (activeCount === 0 && invalidBagsProducts.length === 0) {
      errors['noProductsSelected'] = true;
    }
    if (invalidBagsProducts.length > 0) {
      errors['invalidBags'] = invalidBagsProducts;
    }
    if (belowMinStockProducts.length > 0) {
      errors['belowMinStock'] = belowMinStockProducts;
    }
    if (invalidRateProducts.length > 0) {
      errors['invalidRate'] = invalidRateProducts;
    }

    return Object.keys(errors).length > 0 ? errors : null;
  }

  openEditModal(target: InventoryGroup | InventoryEntry): void {
    this.editError.set(null);
    const dateKey = 'groupKey' in target ? target.groupKey : target.date;
    this.editingGroupKey.set(dateKey);

    const group = this.editingGroup();
    if (!group) return;

    const firstNote = group.lines.find((l) => l.notes)?.notes ?? '';
    const productsReset = PRODUCT_TYPES.map((pt) => {
      const matching = group.lines.filter((l) => l.productType === pt);
      if (matching.length === 0) {
        return { productType: pt, bags: null, ratePerKgRupees: null };
      }
      const totalBags = matching.reduce((sum, l) => sum + l.bags, 0);
      return {
        productType: pt,
        bags: totalBags,
        ratePerKgRupees: paiseToRupees(matching[0].ratePerKgPaise),
      };
    });

    this.editForm.reset({
      date: group.date,
      products: productsReset,
      notes: firstNote,
    });
    this.editForm.updateValueAndValidity();
    this.editFormRevision.update((v) => v + 1);
  }

  closeEditModal(): void {
    this.editingGroupKey.set(null);
  }

  submitEdit(): void {
    this.editError.set(null);
    const group = this.editingGroup();
    if (!group || this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      return;
    }

    const v = this.editForm.getRawValue();
    const items = v.products
      .filter((line) => Number(line.bags) > 0)
      .map((line) => ({
        productType: line.productType,
        bags: Math.trunc(Number(line.bags)),
        ratePerKgPaise: rupeesToPaise(line.ratePerKgRupees),
      }));

    const res = this.ledger.editInventoryGroup({
      entryIds: group.lines.map((l) => l.id),
      date: v.date!,
      items,
      notes: v.notes ?? undefined,
    });

    if (!res.ok) {
      this.editError.set(res.error ?? 'Failed to update inventory batch.');
      return;
    }

    this.closeEditModal();
  }

  closeDeleteModal(): void {
    this.deletingGroupKey.set(null);
  }

  confirmDelete(): void {
    const group = this.deletingGroup();
    if (!group) return;
    this.ledger.deleteInventoryGroup(group.lines.map((l) => l.id));
    this.closeDeleteModal();
  }

  bagsToKg(bags: number): number {
    return bagsToKg(bags);
  }

  formatCurrency(paise: number, showDecimals = true): string {
    return formatInr(paise, showDecimals);
  }

  formatWeight(grams: number): string {
    return formatKg(grams);
  }

  formatDate(dateStr: string): string {
    return formatDateShort(dateStr);
  }
}
