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
  Calculator,
  CheckCircle2,
  Clock,
  LucideAngularModule,
  Recycle,
  TrendingDown,
  X,
} from 'lucide-angular';
import { KeepFocusedVisibleDirective } from '../../directives/keep-focused-visible.directive';
import {
  PRODUCT_TYPES,
  ProductType,
  WastageEntry,
  WastageStatus,
} from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import {
  calculateWastageDeductionPaise,
  dateToMonthKey,
  formatDateShort,
  formatInr,
  formatKg,
  formatMonthKey,
  getTodayIsoDate,
  kgToGrams,
  paiseToRupees,
  rupeesToPaise,
} from '../../utils/ledger-math.util';
import { productStyle } from '../../utils/product-style.util';

type WastageViewTab = 'entries' | 'monthly' | 'client';
type WastageStatusFilter = 'ALL' | WastageStatus;

@Component({
  selector: 'app-wastage-tab',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    LucideAngularModule,
    KeepFocusedVisibleDirective,
  ],
  template: `
    <div class="space-y-6">
      <!-- Header & Source Deduction Snapshot -->
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 class="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Client Wastage & Source Deductions
          </h1>
          <p class="text-sm text-slate-500">
            Log client wastage in kg, track monthly & client totals, and apply source resale rate/kg
            to deduct from Net Source Payable.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <button
            type="button"
            (click)="openWastageModal()"
            class="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-rose-700 sm:text-sm"
          >
            <lucide-icon [img]="RecycleIcon" class="h-4 w-4 text-rose-100" />
            Log Wastage
          </button>
          <div
            class="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2 text-xs"
          >
            <div>
              <span class="text-slate-600">Deducted:</span>
              <span class="ml-1 font-bold text-emerald-800 tabular-nums">
                -{{ formatCurrency(ledger.totalWastageDeductionsPaise()) }}
              </span>
            </div>
            <span class="text-slate-300">|</span>
            <div>
              <span class="text-slate-600">Net Source Payable:</span>
              <span class="ml-1 font-bold text-slate-900 tabular-nums">
                {{ formatCurrency(ledger.netSourcePayablePaise()) }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- Log Client Wastage Form -->
      @if (showWastageModal()) {
        <div
          appKeepFocusedVisible
          class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4"
        >
          <section class="max-h-[90dvh] w-full max-w-3xl overflow-x-hidden overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6">
            <div class="mb-4 flex items-start justify-between border-b border-slate-100 pb-3">
              <div class="flex items-center gap-2">
                <lucide-icon [img]="RecycleIcon" class="h-4 w-4 text-rose-600" />
                <h2 class="text-sm font-semibold text-slate-900">Log Client Wastage Return (kg)</h2>
              </div>
              <button
                type="button"
                (click)="closeWastageModal()"
                class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <lucide-icon [img]="XIcon" class="h-5 w-5" />
              </button>
            </div>

            <form [formGroup]="wastageForm" (ngSubmit)="submitWastage()" class="space-y-4">
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <!-- Date -->
            <div class="min-w-0">
              <label class="mb-1 block text-xs font-medium text-slate-700">Return Date</label>
              <input
                type="date"
                formControlName="date"
                (change)="syncMonthFromDate()"
                class="w-full min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
            </div>

            <!-- Month Key -->
            <div class="min-w-0">
              <label class="mb-1 block text-xs font-medium text-slate-700">
                Ledger Month (YYYY-MM)
              </label>
              <input
                type="month"
                formControlName="monthKey"
                class="w-full min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
            </div>

            <!-- Client -->
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">Client</label>
              <select
                formControlName="clientId"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              >
                @if (ledger.clients().length === 0) {
                  <option value="" disabled>No clients yet — add one via New Order</option>
                }
                @for (c of ledger.clients(); track c.id) {
                  <option [value]="c.id">{{ c.name }}</option>
                }
              </select>
            </div>

            <!-- Wastage Kg -->
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">
                Wastage Weight (kg)
              </label>
              <input
                type="number"
                min="0.001"
                step="0.05"
                formControlName="wastageKg"
                placeholder="e.g. 12.5"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
            </div>

            <!-- Optional Order Ref -->
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">
                Order Ref (Optional)
              </label>
              <select
                formControlName="orderId"
                (change)="syncProductFromOrder()"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              >
                <option value="">No specific order</option>
                @for (ord of clientOrdersForSelectedClient(); track ord.id) {
                  <option [value]="ord.id">
                    {{ formatDate(ord.date) }} — {{ ord.productType }} ({{ ord.bags }} bags)
                  </option>
                }
              </select>
            </div>

            <!-- Product Type -->
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">Product Type</label>
              <select
                formControlName="productType"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              >
                @for (pt of PRODUCT_TYPES; track pt) {
                  <option [value]="pt">{{ pt }}</option>
                }
              </select>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-5">
            <div class="sm:col-span-3">
              <label class="mb-1 block text-xs font-medium text-slate-700">Notes</label>
              <input
                type="text"
                formControlName="notes"
                placeholder="Reason (e.g. moisture damage, torn sack, sweepings)"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
            </div>

            <div
              class="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 sm:col-span-2"
            >
              <div class="text-xs">
                <p class="text-slate-500">Stored Precision</p>
                <p class="font-semibold text-slate-900 tabular-nums">
                  {{ formatWeight(liveWastageGrams()) }} ({{ liveWastageGrams() | number }} g)
                </p>
              </div>

              <button
                type="submit"
                [disabled]="wastageForm.invalid"
                class="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-45 sm:text-sm"
              >
                <lucide-icon [img]="RecycleIcon" class="h-4 w-4" />
                Log Wastage
              </button>
            </div>
          </div>

          @if (wastageError()) {
            <p class="text-xs font-medium text-rose-600">{{ wastageError() }}</p>
          }
            </form>
          </section>
        </div>
      }

      <!-- Segmented / Tabbed Tables -->
      <section class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        <div
          class="flex flex-col gap-3 border-b border-slate-200 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <!-- Sub-tabs -->
          <div class="inline-flex self-start rounded-lg bg-slate-100 p-1 text-xs font-medium">
            <button
              type="button"
              (click)="activeSubTab.set('entries')"
              class="rounded-md px-3 py-1.5 transition"
              [ngClass]="
                activeSubTab() === 'entries'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              "
            >
              Wastage Entries ({{ filteredEntries().length }})
            </button>
            <button
              type="button"
              (click)="activeSubTab.set('monthly')"
              class="rounded-md px-3 py-1.5 transition"
              [ngClass]="
                activeSubTab() === 'monthly'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              "
            >
              Monthly ({{ ledger.monthlyWastageSummaries().length }})
            </button>
            <button
              type="button"
              (click)="activeSubTab.set('client')"
              class="rounded-md px-3 py-1.5 transition"
              [ngClass]="
                activeSubTab() === 'client'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              "
            >
              By Client ({{ ledger.clientWastageSummaries().length }})
            </button>
          </div>

          <!-- Filters for Entries view -->
          @if (activeSubTab() === 'entries') {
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
                aria-label="Filter wastage by product type"
                [ngModel]="productFilter()"
                (ngModelChange)="productFilter.set($event)"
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
                <option [value]="WastageStatus.PENDING_SOURCE_RATE">Pending Source Rate</option>
                <option [value]="WastageStatus.DEDUCTED">Deducted</option>
              </select>
            </div>
          }
        </div>

        <!-- View 1: Wastage Entries Table -->
        @if (activeSubTab() === 'entries') {
          <div class="overflow-x-auto">
            <table class="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead class="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                <tr>
                  <th class="px-4 py-3">Date</th>
                  <th class="px-4 py-3">Month</th>
                  <th class="w-[96px] max-w-[96px] px-2 py-2.5 sm:w-auto sm:max-w-none sm:px-4 sm:py-3">Client</th>
                  <th class="w-[92px] max-w-[92px] px-2 py-2.5 sm:w-auto sm:max-w-none sm:px-4 sm:py-3">Product</th>
                  <th class="px-4 py-3 text-right">Wastage (kg)</th>
                  <th class="px-4 py-3 text-right">Source Rate/kg</th>
                  <th class="px-4 py-3 text-right">Deduction (₹)</th>
                  <th class="px-4 py-3">Status</th>
                  <th class="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                @for (entry of filteredEntries(); track entry.id) {
                  <tr class="transition odd:bg-white even:bg-slate-50/75 hover:bg-slate-100/70">
                    <td class="whitespace-nowrap px-4 py-3 font-medium text-slate-900 tabular-nums">
                      {{ formatDate(entry.date) }}
                      @if (entry.notes) {
                        <p class="max-w-[210px] truncate text-xs font-normal text-slate-400">
                          {{ entry.notes }}
                        </p>
                      }
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-slate-600 tabular-nums">
                      {{ formatMonth(entry.monthKey) }}
                    </td>
                    <td
                      [title]="ledger.getPartyName(entry.clientId)"
                      class="w-[96px] max-w-[96px] px-2 py-2.5 text-[11px] leading-tight font-medium whitespace-normal break-words text-slate-900 sm:w-auto sm:max-w-none sm:px-4 sm:py-3 sm:text-sm sm:whitespace-nowrap"
                    >
                      {{ ledger.getPartyName(entry.clientId) }}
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
                    <td class="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                      {{ formatWeight(entry.wastageGrams) }}
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-right text-slate-700 tabular-nums">
                      @if (entry.sourceSaleRatePerKgPaise !== null) {
                        {{ formatCurrency(entry.sourceSaleRatePerKgPaise) }}
                      } @else {
                        <span class="text-slate-400">—</span>
                      }
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                      @if (entry.status === WastageStatus.DEDUCTED) {
                        <span class="text-emerald-700">
                          -{{ formatCurrency(entry.deductionAmountPaise) }}
                        </span>
                      } @else {
                        <span class="text-slate-400">₹0.00</span>
                      }
                    </td>
                    <td class="whitespace-nowrap px-4 py-3">
                      @if (entry.status === WastageStatus.DEDUCTED) {
                        <span
                          class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20"
                        >
                          <lucide-icon [img]="CheckCircleIcon" class="h-3 w-3" />
                          DEDUCTED
                        </span>
                      } @else {
                        <span
                          class="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-amber-600/20"
                        >
                          <lucide-icon [img]="ClockIcon" class="h-3 w-3" />
                          PENDING RATE
                        </span>
                      }
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-right">
                      <button
                        type="button"
                        (click)="openRateModal(entry)"
                        class="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition"
                        [ngClass]="
                          entry.status === WastageStatus.PENDING_SOURCE_RATE
                            ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                            : 'border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100'
                        "
                      >
                        <lucide-icon
                          [img]="CalculatorIcon"
                          class="h-3.5 w-3.5"
                          [ngClass]="
                            entry.status === WastageStatus.PENDING_SOURCE_RATE
                              ? 'text-amber-600'
                              : 'text-emerald-600'
                          "
                        />
                        {{
                          entry.status === WastageStatus.PENDING_SOURCE_RATE
                            ? 'Apply Source Rate'
                            : 'Edit Rate'
                        }}
                      </button>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="9" class="px-4 py-8 text-center text-sm text-slate-500">
                      No wastage entries match the active filters.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }

        <!-- View 2: Monthly Wastage Table (YYYY-MM) -->
        @if (activeSubTab() === 'monthly') {
          <div class="overflow-x-auto">
            <table class="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead class="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                <tr>
                  <th class="px-4 py-3">Month (YYYY-MM)</th>
                  <th class="px-4 py-3 text-right">Entries</th>
                  <th class="px-4 py-3 text-right">Total Wastage</th>
                  <th class="px-4 py-3 text-right">Pending Rate</th>
                  <th class="px-4 py-3 text-right">Deducted Weight</th>
                  <th class="px-4 py-3 text-right">Source Deduction (₹)</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                @for (row of ledger.monthlyWastageSummaries(); track row.monthKey) {
                  <tr class="transition odd:bg-white even:bg-slate-50/75 hover:bg-slate-100/70">
                    <td class="px-4 py-3 font-medium text-slate-900">
                      {{ formatMonth(row.monthKey) }}
                      <span class="ml-1 text-xs text-slate-400">({{ row.monthKey }})</span>
                    </td>
                    <td class="px-4 py-3 text-right text-slate-600 tabular-nums">
                      {{ row.entryCount }}
                    </td>
                    <td class="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                      {{ formatWeight(row.totalGrams) }}
                    </td>
                    <td class="px-4 py-3 text-right tabular-nums">
                      <span
                        [ngClass]="
                          row.pendingGrams > 0 ? 'font-medium text-amber-600' : 'text-slate-400'
                        "
                      >
                        {{ formatWeight(row.pendingGrams) }}
                      </span>
                    </td>
                    <td class="px-4 py-3 text-right text-slate-700 tabular-nums">
                      {{ formatWeight(row.deductedGrams) }}
                    </td>
                    <td class="px-4 py-3 text-right font-bold text-emerald-700 tabular-nums">
                      -{{ formatCurrency(row.totalDeductionPaise) }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }

        <!-- View 3: Client Wastage Table -->
        @if (activeSubTab() === 'client') {
          <div class="overflow-x-auto">
            <table class="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead class="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                <tr>
                  <th class="px-4 py-3">Client</th>
                  <th class="px-4 py-3 text-right">Entries</th>
                  <th class="px-4 py-3 text-right">Total Wastage</th>
                  <th class="px-4 py-3 text-right">Pending Rate</th>
                  <th class="px-4 py-3 text-right">Deducted Weight</th>
                  <th class="px-4 py-3 text-right">Source Deduction (₹)</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                @for (row of ledger.clientWastageSummaries(); track row.clientId) {
                  <tr class="transition odd:bg-white even:bg-slate-50/75 hover:bg-slate-100/70">
                    <td class="px-4 py-3 font-medium text-slate-900">{{ row.clientName }}</td>
                    <td class="px-4 py-3 text-right text-slate-600 tabular-nums">
                      {{ row.entryCount }}
                    </td>
                    <td class="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                      {{ formatWeight(row.totalGrams) }}
                    </td>
                    <td class="px-4 py-3 text-right tabular-nums">
                      <span
                        [ngClass]="
                          row.pendingGrams > 0 ? 'font-medium text-amber-600' : 'text-slate-400'
                        "
                      >
                        {{ formatWeight(row.pendingGrams) }}
                      </span>
                    </td>
                    <td class="px-4 py-3 text-right text-slate-700 tabular-nums">
                      {{ formatWeight(row.deductedGrams) }}
                    </td>
                    <td class="px-4 py-3 text-right font-bold text-emerald-700 tabular-nums">
                      -{{ formatCurrency(row.totalDeductionPaise) }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    </div>

    <!-- Source Sale Rate & Deduction Modal -->
    @if (settlingEntry(); as target) {
      <div
        appKeepFocusedVisible
        class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4"
      >
        <div class="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6">
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 class="text-base font-semibold text-slate-900">
                Apply Source Sale Rate — {{ ledger.getPartyName(target.clientId) }}
              </h3>
              <p class="text-xs text-slate-500">
                Wastage: {{ formatWeight(target.wastageGrams) }} ({{ formatDate(target.date) }} •
                {{ formatMonth(target.monthKey) }})
              </p>
            </div>
            <button
              type="button"
              (click)="closeRateModal()"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <lucide-icon [img]="XIcon" class="h-5 w-5" />
            </button>
          </div>

          <form [formGroup]="rateForm" (ngSubmit)="submitSourceRate()" class="mt-4 space-y-4">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">
                  Source Sale Rate (₹ per kg)
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  formControlName="sourceSaleRateRupees"
                  placeholder="e.g. 24.00"
                  class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold tabular-nums focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div class="min-w-0">
                <label class="mb-1 block text-xs font-medium text-slate-700">Settled Date</label>
                <input
                  type="date"
                  formControlName="settledDate"
                  class="w-full min-w-0 max-w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">Notes</label>
              <input
                type="text"
                formControlName="notes"
                placeholder="Source salvage sale memo"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <!-- Live Deduction Preview -->
            <div class="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
              <div class="flex items-center justify-between">
                <span class="text-slate-600">Formula</span>
                <span class="font-mono text-slate-800 tabular-nums">
                  {{ target.wastageGrams }} g ×
                  {{ formatCurrency(rupeesToPaise(rateFormVal()?.sourceSaleRateRupees)) }} / 1000
                </span>
              </div>
              <div class="flex items-center justify-between">
                <span class="font-medium text-emerald-900">Computed Source Deduction</span>
                <span class="text-base font-bold text-emerald-700 tabular-nums">
                  -{{ formatCurrency(liveDeductionPreview().deductionPaise) }}
                </span>
              </div>
              <div class="flex items-center justify-between border-t border-emerald-200/70 pt-2">
                <span class="text-slate-700">Projected Net Source Payable</span>
                <span class="font-bold text-slate-900 tabular-nums">
                  {{ formatCurrency(liveDeductionPreview().projectedNetPayablePaise) }}
                </span>
              </div>
            </div>

            @if (rateError()) {
              <p class="text-xs font-medium text-rose-600">{{ rateError() }}</p>
            }

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                (click)="closeRateModal()"
                class="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                [disabled]="rateForm.invalid"
                class="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-45"
              >
                <lucide-icon [img]="TrendingDownIcon" class="h-3.5 w-3.5" />
                Apply Deduction
              </button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
})
export class WastageTabComponent {
  readonly ledger = inject(MockLedgerService);
  private readonly fb = inject(FormBuilder);

  readonly WastageStatus = WastageStatus;
  readonly PRODUCT_TYPES = PRODUCT_TYPES;
  readonly getProductStyle = productStyle;

  readonly RecycleIcon = Recycle;
  readonly CalculatorIcon = Calculator;
  readonly CheckCircleIcon = CheckCircle2;
  readonly ClockIcon = Clock;
  readonly TrendingDownIcon = TrendingDown;
  readonly XIcon = X;

  readonly activeSubTab = signal<WastageViewTab>('entries');
  readonly clientFilter = signal<string>('ALL');
  readonly productFilter = signal<string>('ALL');
  readonly statusFilter = signal<WastageStatusFilter>('ALL');

  readonly wastageError = signal<string | null>(null);
  readonly rateError = signal<string | null>(null);
  readonly showWastageModal = signal(false);
  readonly settlingEntryId = signal<string | null>(null);

  readonly settlingEntry = computed<WastageEntry | null>(() => {
    const id = this.settlingEntryId();
    return id ? this.ledger.wastageEntries().find((w) => w.id === id) ?? null : null;
  });

  readonly wastageForm = this.fb.group({
    date: [getTodayIsoDate(), Validators.required],
    monthKey: [dateToMonthKey(getTodayIsoDate()), [Validators.required, Validators.pattern(/^\d{4}-\d{2}$/)]],
    clientId: ['', Validators.required],
    productType: [ProductType.RASI as ProductType, Validators.required],
    wastageKg: [10, [Validators.required, Validators.min(0.001)]],
    orderId: [''],
    notes: [''],
  });

  readonly rateForm = this.fb.group({
    sourceSaleRateRupees: [24, [Validators.required, Validators.min(0.01)]],
    settledDate: [getTodayIsoDate(), Validators.required],
    notes: [''],
  });

  readonly wastageFormVal = toSignal(this.wastageForm.valueChanges, {
    initialValue: this.wastageForm.getRawValue(),
  });

  readonly rateFormVal = toSignal(this.rateForm.valueChanges, {
    initialValue: this.rateForm.getRawValue(),
  });

  readonly liveWastageGrams = computed(() =>
    kgToGrams(this.wastageFormVal()?.wastageKg),
  );

  readonly clientOrdersForSelectedClient = computed(() => {
    const clientId = this.wastageFormVal()?.clientId;
    return this.ledger.clientOrders().filter((o) => o.clientId === clientId);
  });

  readonly filteredEntries = computed(() => {
    const client = this.clientFilter();
    const product = this.productFilter();
    const status = this.statusFilter();

    return this.ledger.filteredWastageEntries().filter((w) => {
      if (client !== 'ALL' && w.clientId !== client) return false;
      if (product !== 'ALL' && w.productType !== product) return false;
      if (status !== 'ALL' && w.status !== status) return false;
      return true;
    });
  });

  readonly liveDeductionPreview = computed(() => {
    const entry = this.settlingEntry();
    if (!entry) {
      return { deductionPaise: 0, projectedNetPayablePaise: this.ledger.netSourcePayablePaise() };
    }
    const ratePaise = rupeesToPaise(this.rateFormVal()?.sourceSaleRateRupees);
    const deductionPaise = calculateWastageDeductionPaise(entry.wastageGrams, ratePaise);
    const delta = deductionPaise - entry.deductionAmountPaise;
    return {
      deductionPaise,
      projectedNetPayablePaise: this.ledger.netSourcePayablePaise() - delta,
    };
  });

  syncMonthFromDate(): void {
    const dateVal = this.wastageForm.controls.date.value;
    if (dateVal) {
      this.wastageForm.controls.monthKey.setValue(dateToMonthKey(dateVal));
    }
  }

  syncProductFromOrder(): void {
    const orderId = this.wastageForm.controls.orderId.value;
    if (!orderId) return;
    const ord = this.ledger.clientOrders().find((o) => o.id === orderId);
    if (ord) {
      this.wastageForm.controls.productType.setValue(ord.productType);
    }
  }

  openWastageModal(): void {
    this.wastageError.set(null);
    const today = getTodayIsoDate();
    const currentClientId = this.wastageForm.controls.clientId.value;
    const validClient = this.ledger.clients().some((c) => c.id === currentClientId);
    this.wastageForm.patchValue({
      date: today,
      monthKey: dateToMonthKey(today),
      clientId: validClient ? currentClientId : (this.ledger.clients()[0]?.id ?? ''),
      orderId: '',
    });
    this.showWastageModal.set(true);
  }

  closeWastageModal(): void {
    this.showWastageModal.set(false);
  }

  submitWastage(): void {
    this.wastageError.set(null);
    if (this.wastageForm.invalid) {
      this.wastageForm.markAllAsTouched();
      return;
    }

    const v = this.wastageForm.getRawValue();
    const res = this.ledger.addWastageEntry({
      date: v.date!,
      monthKey: v.monthKey!,
      clientId: v.clientId!,
      productType: v.productType!,
      orderId: v.orderId || undefined,
      wastageGrams: kgToGrams(v.wastageKg),
      notes: v.notes || undefined,
    });

    if (!res.ok) {
      this.wastageError.set(res.error ?? 'Unable to log wastage.');
      return;
    }

    this.wastageForm.patchValue({
      wastageKg: 5,
      orderId: '',
      notes: '',
    });
    this.closeWastageModal();
  }

  openRateModal(entry: WastageEntry): void {
    this.rateError.set(null);
    this.settlingEntryId.set(entry.id);
    this.rateForm.reset({
      sourceSaleRateRupees:
        entry.sourceSaleRatePerKgPaise !== null
          ? paiseToRupees(entry.sourceSaleRatePerKgPaise)
          : 24,
      settledDate: entry.settledDate || getTodayIsoDate(),
      notes: entry.notes || '',
    });
  }

  closeRateModal(): void {
    this.settlingEntryId.set(null);
  }

  submitSourceRate(): void {
    this.rateError.set(null);
    const entry = this.settlingEntry();
    if (!entry || this.rateForm.invalid) return;

    const v = this.rateForm.getRawValue();
    const res = this.ledger.applySourceWastageRate({
      wastageId: entry.id,
      sourceSaleRatePerKgPaise: rupeesToPaise(v.sourceSaleRateRupees),
      settledDate: v.settledDate!,
      notes: v.notes || undefined,
    });

    if (!res.ok) {
      this.rateError.set(res.error ?? 'Failed to apply source sale rate.');
      return;
    }

    this.closeRateModal();
  }

  rupeesToPaise(val: number | string | null | undefined): number {
    return rupeesToPaise(val);
  }

  formatCurrency(paise: number): string {
    return formatInr(paise);
  }

  formatWeight(grams: number): string {
    return formatKg(grams);
  }

  formatDate(dateStr: string): string {
    return formatDateShort(dateStr);
  }

  formatMonth(monthKey: string): string {
    return formatMonthKey(monthKey);
  }
}
