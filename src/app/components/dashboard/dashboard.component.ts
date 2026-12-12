import { CommonModule } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  IndianRupee,
  LucideAngularModule,
  Package,
  Recycle,
  Scale,
  TrendingDown,
  Wallet,
} from 'lucide-angular';
import { MockLedgerService } from '../../services/mock-ledger.service';
import {
  formatInr,
  formatKg,
  formatMonthKey,
} from '../../utils/ledger-math.util';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, LucideAngularModule],
  template: `
    <div class="space-y-6">
      <!-- Page Title & Period Context -->
      <div class="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 class="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Ledger Overview
          </h1>
          <p class="text-sm text-slate-500">
            Single-source 25 kg bag stock, client order settlements, and wastage deductions
            <span class="font-medium text-slate-700">
              ({{ ledger.selectedMonth() === 'ALL' ? 'All Months' : formatMonth(ledger.selectedMonth()) }})
            </span>
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2 pt-2 sm:pt-0">
          <button
            type="button"
            (click)="ledger.setTab('inventory')"
            class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
          >
            <lucide-icon [img]="PackageIcon" class="h-3.5 w-3.5 text-indigo-600" />
            Add Stock
          </button>
          <button
            type="button"
            (click)="ledger.setTab('orders')"
            class="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-2xs transition hover:bg-slate-800"
          >
            New Order
            <lucide-icon [img]="ArrowRightIcon" class="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <!-- KPI Cards Grid -->
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <!-- KPI 1: Stock on Hand -->
        <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
          <div class="flex items-start justify-between">
            <div>
              <p class="text-xs font-medium tracking-wide text-slate-500 uppercase">
                Stock on Hand
              </p>
              <p class="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                {{ ledger.stockOnHandBags() }}
                <span class="text-sm font-medium text-slate-500">bags</span>
              </p>
              <p class="mt-0.5 text-xs font-medium text-indigo-600 tabular-nums">
                {{ ledger.stockOnHandKg() | number }} kg (25 kg/bag)
              </p>
            </div>
            <div class="rounded-lg bg-indigo-50 p-2.5 text-indigo-600">
              <lucide-icon [img]="PackageIcon" class="h-5 w-5" />
            </div>
          </div>
          <div class="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 tabular-nums">
            <span>In: {{ ledger.totalPurchasedBags() }} bags</span>
            <span>Out: {{ ledger.totalOrderedBags() }} bags</span>
          </div>
        </div>

        <!-- KPI 2: Net Payable to Source (Cumulative) -->
        <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
          <div class="flex items-start justify-between">
            <div>
              <p class="text-xs font-medium tracking-wide text-slate-500 uppercase">
                Net Source Payable
              </p>
              <p class="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                {{ formatCurrency(ledger.netSourcePayablePaise()) }}
              </p>
              <p class="mt-0.5 text-xs text-slate-500">
                {{ ledger.sourceParty()?.name ?? 'Single Source' }} (All-time)
              </p>
            </div>
            <div class="rounded-lg bg-amber-50 p-2.5 text-amber-600">
              <lucide-icon [img]="WalletIcon" class="h-5 w-5" />
            </div>
          </div>
          <div class="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 tabular-nums">
            <span>Paid: {{ formatCurrency(ledger.directSourcePaymentsPaise(), false) }}</span>
            <span class="text-emerald-700 font-medium">
              -{{ formatCurrency(ledger.totalWastageDeductionsPaise(), false) }} waste
            </span>
          </div>
        </div>

        <!-- KPI 3: Client Order Revenue & Balance Due -->
        <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
          <div class="flex items-start justify-between">
            <div>
              <p class="text-xs font-medium tracking-wide text-slate-500 uppercase">
                Order Receivables
              </p>
              <p class="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                {{ formatCurrency(ledger.periodOrderBalanceDuePaise()) }}
              </p>
              <p class="mt-0.5 text-xs text-slate-500 tabular-nums">
                of {{ formatCurrency(ledger.periodOrderRevenuePaise()) }} ({{ ledger.periodOrderBags() }} bags)
              </p>
            </div>
            <div class="rounded-lg bg-emerald-50 p-2.5 text-emerald-600">
              <lucide-icon [img]="IndianRupeeIcon" class="h-5 w-5" />
            </div>
          </div>
          <div class="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs tabular-nums">
            <span class="text-slate-500">
              Collected: {{ formatCurrency(ledger.periodOrderPaidPaise(), false) }}
            </span>
            @if (ledger.periodOrderOverpaymentPaise() > 0) {
              <span class="font-medium text-rose-600">
                Credit: {{ formatCurrency(ledger.periodOrderOverpaymentPaise(), false) }}
              </span>
            } @else {
              <span class="text-emerald-600 font-medium">No credits</span>
            }
          </div>
        </div>

        <!-- KPI 4: Client Wastage Returns -->
        <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
          <div class="flex items-start justify-between">
            <div>
              <p class="text-xs font-medium tracking-wide text-slate-500 uppercase">
                Wastage Logged
              </p>
              <p class="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                {{ formatWeight(ledger.periodWastageGrams()) }}
              </p>
              <p class="mt-0.5 text-xs text-amber-600 font-medium tabular-nums">
                Pending rate: {{ formatWeight(ledger.periodPendingWastageGrams()) }}
              </p>
            </div>
            <div class="rounded-lg bg-rose-50 p-2.5 text-rose-600">
              <lucide-icon [img]="RecycleIcon" class="h-5 w-5" />
            </div>
          </div>
          <div class="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 tabular-nums">
            <span>Deducted: {{ formatCurrency(ledger.periodWastageDeductionPaise()) }}</span>
            <button
              type="button"
              (click)="ledger.setTab('wastage')"
              class="font-medium text-indigo-600 hover:underline"
            >
              Settle rate →
            </button>
          </div>
        </div>
      </div>

      <!-- Status Indicators + Source Payable Reconciliation -->
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <!-- Quick Status Indicators -->
        <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-2">
          <div class="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 class="text-sm font-semibold text-slate-900">Action & Status Indicators</h2>
            <span class="text-xs text-slate-500">Live ledger checks</span>
          </div>

          <div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <!-- Indicator: Pending Wastage Rate -->
            <button
              type="button"
              (click)="ledger.setTab('wastage')"
              class="flex items-start gap-3 rounded-lg border p-3 text-left transition"
              [ngClass]="
                pendingWastageCount() > 0
                  ? 'border-amber-200 bg-amber-50/60 hover:bg-amber-50'
                  : 'border-emerald-200 bg-emerald-50/40 hover:bg-emerald-50'
              "
            >
              <lucide-icon
                [img]="pendingWastageCount() > 0 ? ClockIcon : CheckCircleIcon"
                class="mt-0.5 h-4 w-4 shrink-0"
                [ngClass]="pendingWastageCount() > 0 ? 'text-amber-600' : 'text-emerald-600'"
              />
              <div class="min-w-0 flex-1">
                <p class="text-xs font-semibold text-slate-900">
                  {{ pendingWastageCount() }} Wastage Return(s) Pending Source Rate
                </p>
                <p class="mt-0.5 text-xs text-slate-600 tabular-nums">
                  {{ formatWeight(allPendingWastageGrams()) }} waiting for source resale rate/kg
                </p>
              </div>
            </button>

            <!-- Indicator: Order Overpayment Credits -->
            <button
              type="button"
              (click)="ledger.setTab('orders')"
              class="flex items-start gap-3 rounded-lg border p-3 text-left transition"
              [ngClass]="
                overpaidOrdersCount() > 0
                  ? 'border-rose-200 bg-rose-50/60 hover:bg-rose-50'
                  : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/70'
              "
            >
              <lucide-icon
                [img]="overpaidOrdersCount() > 0 ? AlertTriangleIcon : CheckCircleIcon"
                class="mt-0.5 h-4 w-4 shrink-0"
                [ngClass]="overpaidOrdersCount() > 0 ? 'text-rose-600' : 'text-emerald-600'"
              />
              <div class="min-w-0 flex-1">
                <p class="text-xs font-semibold text-slate-900">
                  {{ overpaidOrdersCount() }} Order Overpayment Credit(s)
                </p>
                <p class="mt-0.5 text-xs text-slate-600 tabular-nums">
                  @if (overpaidOrdersCount() > 0) {
                    {{ formatCurrency(allOverpaymentPaise()) }} credit from bag edits
                  } @else {
                    Edit 4-bag order down to test bag return & credit flag
                  }
                </p>
              </div>
            </button>

            <!-- Indicator: Partial Client Orders -->
            <button
              type="button"
              (click)="ledger.setTab('orders')"
              class="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-left transition hover:bg-slate-100/70"
            >
              <lucide-icon [img]="IndianRupeeIcon" class="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <div class="min-w-0 flex-1">
                <p class="text-xs font-semibold text-slate-900">
                  {{ openOrderBalancesCount() }} Order(s) with Balance Due
                </p>
                <p class="mt-0.5 text-xs text-slate-600 tabular-nums">
                  {{ formatCurrency(allOrderDuePaise()) }} receivable from clients
                </p>
              </div>
            </button>

            <!-- Indicator: Partial Inventory Balances -->
            <button
              type="button"
              (click)="ledger.setTab('inventory')"
              class="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-left transition hover:bg-slate-100/70"
            >
              <lucide-icon [img]="ScaleIcon" class="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
              <div class="min-w-0 flex-1">
                <p class="text-xs font-semibold text-slate-900">
                  {{ openInventoryBalancesCount() }} Inventory Batch(es) Partial
                </p>
                <p class="mt-0.5 text-xs text-slate-600 tabular-nums">
                  {{ formatCurrency(allInventoryDuePaise()) }} before wastage deduction
                </p>
              </div>
            </button>
          </div>
        </div>

        <!-- Source Payable Formula Card -->
        <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div class="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 class="text-sm font-semibold text-slate-900">Source Payable Formula</h2>
            <lucide-icon [img]="TrendingDownIcon" class="h-4 w-4 text-emerald-600" />
          </div>

          <dl class="mt-4 space-y-2.5 text-xs sm:text-sm">
            <div class="flex items-center justify-between">
              <dt class="text-slate-600">Total Inventory Cost</dt>
              <dd class="font-medium text-slate-900 tabular-nums">
                {{ formatCurrency(ledger.totalInventoryCostPaise()) }}
              </dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-slate-600">(−) Direct Payments</dt>
              <dd class="font-medium text-slate-700 tabular-nums">
                -{{ formatCurrency(ledger.directSourcePaymentsPaise()) }}
              </dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-emerald-700">(−) Wastage Deductions</dt>
              <dd class="font-medium text-emerald-700 tabular-nums">
                -{{ formatCurrency(ledger.totalWastageDeductionsPaise()) }}
              </dd>
            </div>
            <div class="flex items-center justify-between border-t border-slate-200 pt-2.5">
              <dt class="font-semibold text-slate-900">(=) Net Payable to Source</dt>
              <dd class="text-base font-bold text-indigo-700 tabular-nums">
                {{ formatCurrency(ledger.netSourcePayablePaise()) }}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <!-- Summary Tables: Monthly Wastage & Client Wastage -->
      <div class="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <!-- Monthly Wastage Summary Table -->
        <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
          <div class="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-5">
            <div>
              <h2 class="text-sm font-semibold text-slate-900">Monthly Wastage Summary</h2>
              <p class="text-xs text-slate-500">Grouped by month (YYYY-MM)</p>
            </div>
            <button
              type="button"
              (click)="ledger.setTab('wastage')"
              class="text-xs font-medium text-indigo-600 hover:underline"
            >
              Open Wastage →
            </button>
          </div>

          <div class="overflow-x-auto">
            <table class="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead class="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                <tr>
                  <th class="px-4 py-2.5">Month</th>
                  <th class="px-4 py-2.5 text-right">Entries</th>
                  <th class="px-4 py-2.5 text-right">Total</th>
                  <th class="px-4 py-2.5 text-right">Pending</th>
                  <th class="px-4 py-2.5 text-right">Deduction</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                @for (row of ledger.monthlyWastageSummaries(); track row.monthKey) {
                  <tr
                    class="cursor-pointer transition hover:bg-slate-50"
                    (click)="ledger.setMonthFilter(row.monthKey)"
                  >
                    <td class="px-4 py-2.5 font-medium text-slate-900">
                      {{ formatMonth(row.monthKey) }}
                      <span class="ml-1 text-xs text-slate-400">({{ row.monthKey }})</span>
                    </td>
                    <td class="px-4 py-2.5 text-right text-slate-600 tabular-nums">
                      {{ row.entryCount }}
                    </td>
                    <td class="px-4 py-2.5 text-right font-medium text-slate-900 tabular-nums">
                      {{ formatWeight(row.totalGrams) }}
                    </td>
                    <td class="px-4 py-2.5 text-right tabular-nums">
                      <span
                        [ngClass]="
                          row.pendingGrams > 0 ? 'font-medium text-amber-600' : 'text-slate-400'
                        "
                      >
                        {{ formatWeight(row.pendingGrams) }}
                      </span>
                    </td>
                    <td class="px-4 py-2.5 text-right font-semibold text-emerald-700 tabular-nums">
                      {{ formatCurrency(row.totalDeductionPaise) }}
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="5" class="px-4 py-6 text-center text-sm text-slate-500">
                      No wastage entries logged yet.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>

        <!-- Client Wastage Summary Table -->
        <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
          <div class="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-5">
            <div>
              <h2 class="text-sm font-semibold text-slate-900">Client Wastage Summary</h2>
              <p class="text-xs text-slate-500">
                Filtered by {{ ledger.selectedMonth() === 'ALL' ? 'All Months' : formatMonth(ledger.selectedMonth()) }}
              </p>
            </div>
            <button
              type="button"
              (click)="ledger.setTab('parties')"
              class="text-xs font-medium text-indigo-600 hover:underline"
            >
              View Parties →
            </button>
          </div>

          <div class="overflow-x-auto">
            <table class="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead class="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                <tr>
                  <th class="px-4 py-2.5">Client</th>
                  <th class="px-4 py-2.5 text-right">Entries</th>
                  <th class="px-4 py-2.5 text-right">Total</th>
                  <th class="px-4 py-2.5 text-right">Pending</th>
                  <th class="px-4 py-2.5 text-right">Deduction</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                @for (row of ledger.clientWastageSummaries(); track row.clientId) {
                  <tr class="transition hover:bg-slate-50">
                    <td class="px-4 py-2.5 font-medium text-slate-900">
                      {{ row.clientName }}
                    </td>
                    <td class="px-4 py-2.5 text-right text-slate-600 tabular-nums">
                      {{ row.entryCount }}
                    </td>
                    <td class="px-4 py-2.5 text-right font-medium text-slate-900 tabular-nums">
                      {{ formatWeight(row.totalGrams) }}
                    </td>
                    <td class="px-4 py-2.5 text-right tabular-nums">
                      <span
                        [ngClass]="
                          row.pendingGrams > 0 ? 'font-medium text-amber-600' : 'text-slate-400'
                        "
                      >
                        {{ formatWeight(row.pendingGrams) }}
                      </span>
                    </td>
                    <td class="px-4 py-2.5 text-right font-semibold text-emerald-700 tabular-nums">
                      {{ formatCurrency(row.totalDeductionPaise) }}
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="5" class="px-4 py-6 text-center text-sm text-slate-500">
                      No client wastage records found.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class DashboardComponent {
  readonly ledger = inject(MockLedgerService);

  readonly PackageIcon = Package;
  readonly WalletIcon = Wallet;
  readonly IndianRupeeIcon = IndianRupee;
  readonly RecycleIcon = Recycle;
  readonly ClockIcon = Clock;
  readonly CheckCircleIcon = CheckCircle2;
  readonly AlertTriangleIcon = AlertTriangle;
  readonly ScaleIcon = Scale;
  readonly TrendingDownIcon = TrendingDown;
  readonly ArrowRightIcon = ArrowRight;

  readonly pendingWastageCount = computed(
    () =>
      this.ledger.wastageEntries().filter((w) => w.status === 'PENDING_SOURCE_RATE').length,
  );

  readonly allPendingWastageGrams = computed(() =>
    this.ledger
      .wastageEntries()
      .filter((w) => w.status === 'PENDING_SOURCE_RATE')
      .reduce((sum, w) => sum + w.wastageGrams, 0),
  );

  readonly overpaidOrdersCount = computed(
    () => this.ledger.clientOrders().filter((o) => o.overpaymentPaise > 0).length,
  );

  readonly allOverpaymentPaise = computed(() =>
    this.ledger.clientOrders().reduce((sum, o) => sum + o.overpaymentPaise, 0),
  );

  readonly openOrderBalancesCount = computed(
    () => this.ledger.clientOrders().filter((o) => o.balanceDuePaise > 0).length,
  );

  readonly allOrderDuePaise = computed(() =>
    this.ledger.clientOrders().reduce((sum, o) => sum + o.balanceDuePaise, 0),
  );

  readonly openInventoryBalancesCount = computed(
    () => this.ledger.inventoryEntries().filter((e) => e.balanceDuePaise > 0).length,
  );

  readonly allInventoryDuePaise = computed(() =>
    this.ledger.inventoryEntries().reduce((sum, e) => sum + e.balanceDuePaise, 0),
  );

  formatCurrency(paise: number, showDecimals = true): string {
    return formatInr(paise, showDecimals);
  }

  formatWeight(grams: number): string {
    return formatKg(grams);
  }

  formatMonth(monthKey: string): string {
    return formatMonthKey(monthKey);
  }
}
