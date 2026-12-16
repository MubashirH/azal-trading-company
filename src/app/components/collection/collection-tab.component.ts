import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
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
  HandCoins,
  History,
  LucideAngularModule,
  Receipt,
  Search,
  X,
} from 'lucide-angular';
import { KeepFocusedVisibleDirective } from '../../directives/keep-focused-visible.directive';
import { ClientSalesAnalytics } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import {
  formatDateShort,
  formatInr,
  formatMonthKey,
  getTodayIsoDate,
  paiseToRupees,
  rupeesToPaise,
} from '../../utils/ledger-math.util';

type CollectionViewTab = 'clients' | 'payments';
type ClientBalanceFilter = 'ALL' | 'DUE' | 'SETTLED' | 'OVERPAID';

@Component({
  selector: 'app-collection-tab',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    LucideAngularModule,
    KeepFocusedVisibleDirective,
  ],
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 class="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Client Collections
          </h1>
          <p class="text-sm text-slate-500">
            View completed collections, track remaining balances by client, and record follow-up
            collections
            <span class="font-medium text-slate-700">
              ({{
                ledger.selectedMonth() === 'ALL'
                  ? 'All Months'
                  : formatMonth(ledger.selectedMonth())
              }})
            </span>
          </p>
        </div>

        <button
          type="button"
          (click)="openQuickCollectionModal()"
          class="inline-flex items-center gap-1.5 self-start rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-emerald-700 sm:self-auto sm:text-sm"
        >
          <lucide-icon [img]="HandCoinsIcon" class="h-4 w-4 text-emerald-100" />
          Update Collection
        </button>
      </div>

      <!-- Summary KPI Strip (2x2 mobile, 4-col desktop) -->
      <div class="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <!-- Total Collected -->
        <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs sm:p-5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="text-[11px] font-medium tracking-wide text-slate-500 uppercase sm:text-xs">
                Collected
              </p>
              <p class="mt-1.5 text-lg font-bold text-emerald-700 tabular-nums sm:mt-2 sm:text-2xl">
                {{ formatCurrency(ledger.periodOrderPaidPaise(), false) }}
              </p>
              <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums sm:text-xs">
                {{ ledger.filteredOrderPayments().length }} payment(s)
              </p>
            </div>
            <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 sm:h-10 sm:w-10">
              <lucide-icon [img]="HandCoinsIcon" class="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </div>
        </div>

        <!-- Remaining Balance -->
        <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs sm:p-5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="text-[11px] font-medium tracking-wide text-slate-500 uppercase sm:text-xs">
                Remaining Due
              </p>
              <p class="mt-1.5 text-lg font-bold text-amber-700 tabular-nums sm:mt-2 sm:text-2xl">
                {{ formatCurrency(ledger.periodOrderBalanceDuePaise(), false) }}
              </p>
              <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums sm:text-xs">
                {{ clientsWithDueCount() }} client(s) pending
              </p>
            </div>
            <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 sm:h-10 sm:w-10">
              <lucide-icon [img]="ClockIcon" class="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </div>
        </div>

        <!-- Total Billed -->
        <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs sm:p-5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="text-[11px] font-medium tracking-wide text-slate-500 uppercase sm:text-xs">
                Total Billed
              </p>
              <p class="mt-1.5 text-lg font-bold text-slate-900 tabular-nums sm:mt-2 sm:text-2xl">
                {{ formatCurrency(ledger.periodOrderRevenuePaise(), false) }}
              </p>
              <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums sm:text-xs">
                {{ ledger.periodOrderBags() }} bags ordered
              </p>
            </div>
            <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 sm:h-10 sm:w-10">
              <lucide-icon [img]="ReceiptIcon" class="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </div>
        </div>

        <!-- Collection Rate -->
        <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs sm:p-5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="text-[11px] font-medium tracking-wide text-slate-500 uppercase sm:text-xs">
                Collection Rate
              </p>
              <p class="mt-1.5 text-lg font-bold text-slate-900 tabular-nums sm:mt-2 sm:text-2xl">
                {{ collectionRatePct() }}%
              </p>
              <p class="mt-0.5 text-[11px] text-sky-700 tabular-nums sm:text-xs">
                @if (ledger.periodOrderOverpaymentPaise() > 0) {
                  Credit: {{ formatCurrency(ledger.periodOrderOverpaymentPaise(), false) }}
                } @else {
                  No overpayment credits
                }
              </p>
            </div>
            <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600 sm:h-10 sm:w-10">
              <lucide-icon [img]="CheckCircleIcon" class="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </div>
        </div>
      </div>

      <!-- Tabbed Tables: Client Balances & Completed Collections -->
      <section class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        <div
          class="flex flex-col gap-3 border-b border-slate-200 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <!-- Sub-tabs -->
          <div class="inline-flex self-start rounded-lg bg-slate-100 p-1 text-xs font-medium">
            <button
              type="button"
              (click)="activeSubTab.set('clients')"
              class="rounded-md px-3 py-1.5 transition"
              [ngClass]="
                activeSubTab() === 'clients'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              "
            >
              By Client ({{ filteredClientRows().length }})
            </button>
            <button
              type="button"
              (click)="activeSubTab.set('payments')"
              class="rounded-md px-3 py-1.5 transition"
              [ngClass]="
                activeSubTab() === 'payments'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              "
            >
              Completed Collections ({{ filteredPaymentRows().length }})
            </button>
          </div>

          <!-- Context Filters -->
          @if (activeSubTab() === 'clients') {
            <div class="flex flex-wrap items-center gap-2">
              <div class="relative">
                <lucide-icon
                  [img]="SearchIcon"
                  class="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  aria-label="Search clients"
                  [ngModel]="clientSearch()"
                  (ngModelChange)="clientSearch.set($event)"
                  placeholder="Search client..."
                  class="w-40 rounded-lg border border-slate-200 bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none sm:w-48"
                />
              </div>

              <select
                aria-label="Filter clients by collection status"
                [ngModel]="statusFilter()"
                (ngModelChange)="statusFilter.set($event)"
                class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="ALL">All Statuses</option>
                <option value="DUE">Remaining Due</option>
                <option value="SETTLED">Settled</option>
                <option value="OVERPAID">Overpaid / Credit</option>
              </select>
            </div>
          } @else {
            <div class="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter completed collections by client"
                [ngModel]="paymentClientFilter()"
                (ngModelChange)="paymentClientFilter.set($event)"
                class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="ALL">All Clients</option>
                @for (c of clientsWithOrders(); track c.id) {
                  <option [value]="c.id">{{ c.name }}</option>
                }
              </select>
            </div>
          }
        </div>

        <!-- View 1: By Client Balances Table -->
        @if (activeSubTab() === 'clients') {
          <div class="overflow-x-auto">
            <table class="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead class="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                <tr>
                  <th
                    class="sticky left-0 z-20 w-[96px] min-w-[96px] max-w-[96px] border-r border-slate-200/80 bg-slate-50 px-2 py-2.5 whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)] sm:w-auto sm:min-w-0 sm:max-w-none sm:px-4 sm:py-3"
                  >
                    Client
                  </th>
                  <th class="px-4 py-3 text-right whitespace-nowrap">Bags</th>
                  <th class="px-4 py-3 text-right whitespace-nowrap">Total Billed</th>
                  <th class="px-4 py-3 text-right whitespace-nowrap">Wastage Ded.</th>
                  <th class="px-4 py-3 text-right whitespace-nowrap">Collected</th>
                  <th class="px-4 py-3 text-right whitespace-nowrap">Balance</th>
                  <th class="px-4 py-3 whitespace-nowrap">Status</th>
                  <th class="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                @for (row of filteredClientRows(); track row.clientId) {
                  <tr
                    class="group transition hover:bg-slate-100/70"
                    [ngClass]="
                      row.overpaymentPaise > 0
                        ? 'bg-rose-50/40'
                        : 'odd:bg-white even:bg-slate-50/75'
                    "
                  >
                    <td
                      [title]="row.clientName"
                      class="sticky left-0 z-10 w-[96px] min-w-[96px] max-w-[96px] border-r border-slate-100 px-2 py-2.5 text-[11px] leading-tight font-medium whitespace-normal break-words text-slate-900 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.06)] transition-colors sm:w-auto sm:min-w-0 sm:max-w-none sm:px-4 sm:py-3 sm:text-sm sm:whitespace-nowrap"
                      [ngClass]="
                        row.overpaymentPaise > 0
                          ? 'bg-rose-50 group-hover:bg-rose-100/70'
                          : 'bg-white group-even:bg-slate-50 group-hover:bg-slate-100'
                      "
                    >
                      {{ row.clientName }}
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-right text-slate-700 tabular-nums">
                      <span class="font-semibold text-slate-900">{{ row.bagsOrdered }} bags</span>
                      <span class="ml-1 text-xs text-slate-400">({{ row.orderCount }})</span>
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                      @if (row.wastageDeductionPaise > 0) {
                        <span class="block text-[10px] font-normal text-slate-400 line-through">
                          {{ formatCurrency(row.grossRevenuePaise) }}
                        </span>
                      }
                      {{ formatCurrency(row.revenuePaise) }}
                    </td>
                    <td
                      data-collection-wastage-cell
                      class="whitespace-nowrap px-4 py-3 text-right tabular-nums"
                    >
                      @if (row.wastageDeductionPaise > 0) {
                        <span class="font-semibold text-rose-600">
                          -{{ formatCurrency(row.wastageDeductionPaise) }}
                        </span>
                        @if (row.clientWastageRatePerKgPaise !== null) {
                          <span class="mt-0.5 block text-[10px] font-medium text-slate-500">
                            &#64; {{ formatCurrency(row.clientWastageRatePerKgPaise) }}/kg
                          </span>
                        }
                      } @else {
                        <span class="text-slate-400">—</span>
                      }
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-right font-semibold text-emerald-700 tabular-nums">
                      {{ formatCurrency(row.paidPaise) }}
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-right font-bold tabular-nums">
                      @if (row.overpaymentPaise > 0) {
                        <span class="text-rose-600">
                          +{{ formatCurrency(row.overpaymentPaise) }} credit
                        </span>
                      } @else if (row.balanceDuePaise > 0) {
                        <span class="text-amber-700">{{ formatCurrency(row.balanceDuePaise) }}</span>
                      } @else {
                        <span class="text-slate-400">₹0.00</span>
                      }
                    </td>
                    <td class="whitespace-nowrap px-4 py-3">
                      @if (row.overpaymentPaise > 0) {
                        <span
                          class="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-rose-600/20"
                        >
                          <lucide-icon [img]="AlertTriangleIcon" class="h-3 w-3" />
                          OVERPAID
                        </span>
                      } @else if (row.balanceDuePaise > 0) {
                        <span
                          class="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-amber-600/20"
                        >
                          <lucide-icon [img]="ClockIcon" class="h-3 w-3" />
                          BALANCE DUE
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
                      <button
                        type="button"
                        (click)="openClientCollectionModal(row.clientId)"
                        class="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition"
                        [ngClass]="
                          getClientAllTimeDuePaise(row.clientId) > 0
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'border-sky-200 bg-sky-50/70 text-sky-700 hover:bg-sky-100'
                        "
                      >
                        <lucide-icon
                          [img]="
                            getClientAllTimeDuePaise(row.clientId) > 0
                              ? CreditCardIcon
                              : HistoryIcon
                          "
                          class="h-3.5 w-3.5"
                        />
                        {{
                          getClientAllTimeDuePaise(row.clientId) > 0
                            ? 'Update Collection'
                            : 'History'
                        }}
                      </button>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="8" class="px-4 py-8 text-center text-sm text-slate-500">
                      No clients with orders match the active filters.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }

        <!-- View 2: Completed Collections Table -->
        @if (activeSubTab() === 'payments') {
          <div class="overflow-x-auto">
            <table class="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead class="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                <tr>
                  <th class="px-4 py-3 whitespace-nowrap">Date</th>
                  <th class="px-4 py-3 whitespace-nowrap">Client</th>
                  <th class="px-4 py-3 whitespace-nowrap">Order Ref</th>
                  <th class="px-4 py-3 text-right whitespace-nowrap">Collected (₹)</th>
                  <th class="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                @for (payment of filteredPaymentRows(); track payment.id) {
                  <tr class="transition odd:bg-white even:bg-slate-50/75 hover:bg-slate-100/70">
                    <td class="whitespace-nowrap px-4 py-3 font-medium text-slate-900 tabular-nums">
                      {{ formatDate(payment.date) }}
                    </td>
                    <td
                      [title]="ledger.getPartyName(payment.partyId)"
                      class="w-[96px] max-w-[96px] px-2 py-2.5 text-[11px] leading-tight font-medium whitespace-normal break-words text-slate-900 sm:w-auto sm:max-w-none sm:px-4 sm:py-3 sm:text-sm sm:whitespace-nowrap"
                    >
                      {{ ledger.getPartyName(payment.partyId) }}
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      {{ orderSummaryLabel(payment.targetId) }}
                    </td>
                    <td class="whitespace-nowrap px-4 py-3 text-right font-bold text-emerald-700 tabular-nums">
                      {{ formatCurrency(payment.amountPaise) }}
                    </td>
                    <td class="px-4 py-3 text-xs text-slate-500">
                      {{ payment.notes || 'Collection payment' }}
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="5" class="px-4 py-8 text-center text-sm text-slate-500">
                      No completed collections found for the selected filter.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    </div>

    <!-- Update Collection Per Client Modal -->
    @if (activeClientId(); as clientId) {
      <div
        appKeepFocusedVisible
        class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4"
      >
        <div
          class="max-h-[90dvh] w-full max-w-lg overflow-x-hidden overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6"
        >
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div class="flex items-center gap-2.5">
              <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <lucide-icon [img]="HandCoinsIcon" class="h-4 w-4" />
              </div>
              <div>
                <h3 class="text-base font-semibold text-slate-900">
                  Update Collection — {{ ledger.getPartyName(clientId) }}
                </h3>
                <p class="text-xs text-slate-500">
                  {{ activeClientOpenOrders().length }} open order(s) with remaining balance
                </p>
              </div>
            </div>
            <button
              type="button"
              (click)="closeCollectionModal()"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <lucide-icon [img]="XIcon" class="h-5 w-5" />
            </button>
          </div>

          <!-- Client Selector inside Modal -->
          <div class="mt-4">
            <label class="mb-1 block text-xs font-medium text-slate-700">Client</label>
            <select
              aria-label="Select client for collection"
              [ngModel]="clientId"
              (ngModelChange)="switchModalClient($event)"
              class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              @for (c of clientsWithOrders(); track c.id) {
                <option [value]="c.id">
                  {{ c.name }} (Due: {{ formatCurrency(getClientAllTimeDuePaise(c.id), false) }})
                </option>
              }
            </select>
          </div>

          <!-- Client Cumulative Summary Strip -->
          <div class="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs">
            <div>
              <p class="text-slate-500">Total Billed</p>
              <p class="mt-0.5 font-semibold text-slate-900 tabular-nums">
                {{ formatCurrency(activeClientTotals().billedPaise) }}
              </p>
              @if (activeClientTotals().wastageDeductionPaise > 0) {
                <p class="mt-0.5 text-[10px] font-medium text-rose-600 tabular-nums">
                  Wastage: -{{ formatCurrency(activeClientTotals().wastageDeductionPaise) }}
                </p>
              }
            </div>
            <div>
              <p class="text-slate-500">Collected</p>
              <p class="mt-0.5 font-semibold text-emerald-700 tabular-nums">
                {{ formatCurrency(activeClientTotals().collectedPaise) }}
              </p>
            </div>
            <div>
              <p class="text-slate-500">Remaining</p>
              <p class="mt-0.5 font-bold text-amber-700 tabular-nums">
                {{ formatCurrency(activeClientTotals().duePaise) }}
              </p>
            </div>
          </div>

          @if (activeClientTotals().duePaise > 0) {
            <form [formGroup]="collectionForm" (ngSubmit)="submitCollection()" class="mt-4 space-y-3">

              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div class="min-w-0">
                  <label class="mb-1 block text-xs font-medium text-slate-700">Collection Date</label>
                  <input
                    type="date"
                    formControlName="date"
                    class="w-full min-w-0 max-w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label class="mb-1 block text-xs font-medium text-slate-700">
                    Amount (₹) — max {{ formatCurrency(maxCollectablePaise()) }}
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

              @if (collectionError()) {
                <p class="text-xs font-medium text-rose-600">{{ collectionError() }}</p>
              }

              <div class="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  (click)="closeCollectionModal()"
                  class="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  [disabled]="collectionForm.invalid"
                  class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-emerald-700 disabled:opacity-45"
                >
                  <lucide-icon [img]="HandCoinsIcon" class="h-3.5 w-3.5" />
                  Save Collection
                </button>
              </div>
            </form>
          } @else {
            <p class="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-xs font-medium text-emerald-800">
              All orders for this client are fully collected!
            </p>
          }

          <!-- Completed Collections History for Client -->
          <div class="mt-5 border-t border-slate-100 pt-3">
            <h4 class="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Completed Collections ({{ ledger.getOrderPaymentsForClient(clientId).length }})
            </h4>
            <div class="mt-2 max-h-40 space-y-2 overflow-y-auto">
              @for (p of ledger.getOrderPaymentsForClient(clientId); track p.id) {
                <div
                  class="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2 text-xs"
                >
                  <div>
                    <p class="font-medium text-slate-800 tabular-nums">
                      {{ formatDate(p.date) }} • {{ orderSummaryLabel(p.targetId) }}
                    </p>
                    <p class="text-slate-500">{{ p.notes || 'Collection payment' }}</p>
                  </div>
                  <span class="font-semibold text-emerald-700 tabular-nums">
                    {{ formatCurrency(p.amountPaise) }}
                  </span>
                </div>
              } @empty {
                <p class="text-xs text-slate-400">No collections recorded for this client yet.</p>
              }
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class CollectionTabComponent {
  readonly ledger = inject(MockLedgerService);
  private readonly fb = inject(FormBuilder);

  readonly HandCoinsIcon = HandCoins;
  readonly ClockIcon = Clock;
  readonly ReceiptIcon = Receipt;
  readonly CheckCircleIcon = CheckCircle2;
  readonly AlertTriangleIcon = AlertTriangle;
  readonly CreditCardIcon = CreditCard;
  readonly HistoryIcon = History;
  readonly SearchIcon = Search;
  readonly XIcon = X;

  readonly activeSubTab = signal<CollectionViewTab>('clients');
  readonly statusFilter = signal<ClientBalanceFilter>('ALL');
  readonly clientSearch = signal<string>('');
  readonly paymentClientFilter = signal<string>('ALL');

  readonly activeClientId = signal<string | null>(null);
  readonly collectionError = signal<string | null>(null);

  constructor() {
    effect(() => {
      const pendingClientId = this.ledger.pendingCollectionClientId();
      if (pendingClientId) {
        this.activeSubTab.set('clients');
        this.openClientCollectionModal(pendingClientId);
        this.ledger.clearPendingCollectionClient();
      }
    });
  }

  readonly collectionForm = this.fb.group({
    orderId: [''],
    date: [getTodayIsoDate(), Validators.required],
    amountRupees: [0, [Validators.required, Validators.min(0.01)]],
    notes: [''],
  });

  readonly clientsWithOrders = computed(() => {
    const orderClientIds = new Set(this.ledger.clientOrders().map((o) => o.clientId));
    return this.ledger.clients().filter((c) => orderClientIds.has(c.id));
  });

  readonly clientsWithDueCount = computed(
    () =>
      this.ledger
        .clientSalesAnalytics()
        .filter((c) => c.orderCount > 0 && c.balanceDuePaise > 0).length,
  );

  readonly collectionRatePct = computed(() => {
    const billed = this.ledger.periodOrderRevenuePaise();
    if (billed <= 0) return 0;
    return Math.min(100, Math.round((this.ledger.periodOrderPaidPaise() / billed) * 100));
  });

  readonly filteredClientRows = computed<ClientSalesAnalytics[]>(() => {
    const status = this.statusFilter();
    const query = this.clientSearch().trim().toLowerCase();

    return this.ledger.clientSalesAnalytics().filter((row) => {
      if (row.orderCount <= 0) return false;
      if (query && !row.clientName.toLowerCase().includes(query)) return false;
      if (status === 'DUE' && row.balanceDuePaise <= 0) return false;
      if (status === 'OVERPAID' && row.overpaymentPaise <= 0) return false;
      if (status === 'SETTLED' && (row.balanceDuePaise > 0 || row.overpaymentPaise > 0)) {
        return false;
      }
      return true;
    });
  });

  readonly filteredPaymentRows = computed(() => {
    const client = this.paymentClientFilter();
    return this.ledger
      .filteredOrderPayments()
      .filter((p) => client === 'ALL' || p.partyId === client);
  });

  readonly activeClientOpenOrders = computed(() => {
    const id = this.activeClientId();
    return id ? this.ledger.getOpenOrdersForClient(id) : [];
  });

  readonly activeClientTotals = computed(() => {
    const id = this.activeClientId();
    if (!id) {
      return { billedPaise: 0, wastageDeductionPaise: 0, collectedPaise: 0, duePaise: 0 };
    }
    const orders = this.ledger.clientOrders().filter((o) => o.clientId === id);
    return {
      billedPaise: orders.reduce((s, o) => s + o.totalAmountPaise, 0),
      wastageDeductionPaise: orders.reduce((s, o) => s + (o.wastageDeductionPaise ?? 0), 0),
      collectedPaise: orders.reduce((s, o) => s + o.paidAmountPaise, 0),
      duePaise: orders.reduce((s, o) => s + o.balanceDuePaise, 0),
    };
  });

  getClientAllTimeDuePaise(clientId: string): number {
    return this.ledger
      .clientOrders()
      .filter((o) => o.clientId === clientId)
      .reduce((s, o) => s + o.balanceDuePaise, 0);
  }

  maxCollectablePaise(): number {
    const selectedOrderId = this.collectionForm.controls.orderId.value;
    if (selectedOrderId) {
      const ord = this.activeClientOpenOrders().find((o) => o.id === selectedOrderId);
      return ord?.balanceDuePaise ?? 0;
    }
    return this.activeClientTotals().duePaise;
  }

  openQuickCollectionModal(): void {
    const orderedClients = this.clientsWithOrders();
    const firstWithDue = orderedClients.find((c) => this.getClientAllTimeDuePaise(c.id) > 0);
    const targetId = firstWithDue?.id ?? orderedClients[0]?.id ?? null;
    if (targetId) {
      this.openClientCollectionModal(targetId);
    } else {
      this.ledger.showToast(
        'No client orders yet. Create a client order first to track collections.',
        'info',
      );
    }
  }

  openClientCollectionModal(clientId: string): void {
    const hasOrder = this.ledger.clientOrders().some((o) => o.clientId === clientId);
    if (!hasOrder) {
      this.ledger.showToast(
        'This client has no orders yet. Create an order first to record collections.',
        'info',
      );
      return;
    }
    this.collectionError.set(null);
    this.activeClientId.set(clientId);
    const duePaise = this.getClientAllTimeDuePaise(clientId);
    this.collectionForm.reset({
      orderId: '',
      date: getTodayIsoDate(),
      amountRupees: paiseToRupees(duePaise),
      notes: '',
    });
  }

  switchModalClient(clientId: string): void {
    this.openClientCollectionModal(clientId);
  }

  syncAmountToTargetOrder(): void {
    this.collectionForm.controls.amountRupees.setValue(paiseToRupees(this.maxCollectablePaise()));
  }

  closeCollectionModal(): void {
    this.activeClientId.set(null);
  }

  submitCollection(): void {
    this.collectionError.set(null);
    const clientId = this.activeClientId();
    if (!clientId || this.collectionForm.invalid) {
      this.collectionForm.markAllAsTouched();
      return;
    }

    const v = this.collectionForm.getRawValue();
    const res = this.ledger.recordClientCollection({
      clientId,
      date: v.date!,
      amountPaise: rupeesToPaise(v.amountRupees),
      orderId: v.orderId || undefined,
      notes: v.notes || undefined,
    });

    if (!res.ok) {
      this.collectionError.set(res.error ?? 'Failed to record collection.');
      return;
    }

    this.closeCollectionModal();
  }

  orderSummaryLabel(orderId: string): string {
    const ord = this.ledger.clientOrders().find((o) => o.id === orderId);
    if (!ord) return orderId;
    return `${formatDateShort(ord.date)} • ${ord.productType} (${ord.bags}b)`;
  }

  formatDate(dateStr: string): string {
    return formatDateShort(dateStr);
  }

  formatCurrency(paise: number, showDecimals = true): string {
    return formatInr(paise, showDecimals);
  }

  formatMonth(monthKey: string): string {
    return formatMonthKey(monthKey);
  }
}
