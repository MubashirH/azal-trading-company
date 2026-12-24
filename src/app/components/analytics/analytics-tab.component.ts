import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  Boxes,
  Calendar,
  ChartColumn,
  ChartLine,
  ChartPie,
  HandCoins,
  LucideAngularModule,
  PackagePlus,
  Percent,
  Receipt,
  Recycle,
  ShoppingCart,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-angular';
import {
  ClientExpenseAnalytics,
  ExpenseCategory,
  ExpenseCategoryAnalytics,
  ExpenseEntry,
  MonthlyExpenseAnalytics,
  ProductType,
} from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import {
  formatInr,
  formatKg,
  formatMonthKey,
} from '../../utils/ledger-math.util';
import { expenseStyle, productStyle } from '../../utils/product-style.util';
import { AddInventoryModalComponent } from '../inventory/add-inventory-modal.component';
import { CreateOrderModalComponent } from '../orders/create-order-modal.component';

type ProductMetric = 'REVENUE' | 'BAGS' | 'PROFIT';
type ExpenseAnalyticsView = 'ALL' | 'MONTH' | 'CLIENT';
const GENERAL_EXPENSE_CLIENT_KEY = '__GENERAL__';

interface DonutSegment {
  key: string;
  label: string;
  hex: string;
  value: number;
  pct: number;
  dashArray: string;
  dashOffset: number;
}

@Component({
  selector: 'app-analytics-tab',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideAngularModule,
    CreateOrderModalComponent,
    AddInventoryModalComponent,
  ],
  template: `
    <div class="space-y-6">
      <!-- Page Header -->
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 class="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Business Analytics
          </h1>
          <p class="text-sm text-slate-500">
            Sales vs product types, monthly cashflow trends, stock sell-through, client receivables,
            wastage recovery, and operating expenses
            <span class="font-medium text-slate-700">
              ({{
                ledger.selectedMonth() === 'ALL'
                  ? 'All Months'
                  : formatMonth(ledger.selectedMonth())
              }})
            </span>
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            (click)="ledger.openAddInventoryModal()"
            class="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 shadow-2xs transition hover:bg-blue-100"
          >
            <lucide-icon [img]="PackagePlusIcon" class="h-3.5 w-3.5 text-blue-600" />
            Add Stock
          </button>
          <button
            type="button"
            (click)="ledger.openCreateOrderModal()"
            class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow-2xs transition hover:bg-emerald-700"
          >
            <lucide-icon [img]="ShoppingCartIcon" class="h-3.5 w-3.5 text-emerald-100" />
            New Order
          </button>
        </div>
      </div>

      <!-- Top 4 Executive Analytics KPI Cards -->
      <div class="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <!-- KPI 1: Total Sales Revenue -->
        <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs sm:p-5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="text-[11px] font-medium tracking-wide text-slate-500 uppercase sm:text-xs">
                Sales Revenue
              </p>
              <p class="mt-1.5 text-lg font-bold text-slate-900 tabular-nums sm:mt-2 sm:text-2xl">
                {{ formatCurrency(ledger.periodOrderRevenuePaise(), false) }}
              </p>
              <p class="mt-0.5 text-[11px] text-emerald-700 tabular-nums sm:text-xs">
                {{ ledger.periodOrderBags() }} bags • Avg
                {{ formatCurrency(weightedAvgSellRatePaise()) }}/kg
              </p>
            </div>
            <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 sm:h-10 sm:w-10">
              <lucide-icon [img]="TrendingUpIcon" class="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </div>
        </div>

        <!-- KPI 2: Total Profit (considers expenses) -->
        <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs sm:p-5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="text-[11px] font-medium tracking-wide text-slate-500 uppercase sm:text-xs">
                Profit
              </p>
              <p
                class="mt-1.5 text-lg font-bold tabular-nums sm:mt-2 sm:text-2xl"
                [ngClass]="totalProfitPaise() >= 0 ? 'text-slate-900' : 'text-rose-600'"
              >
                {{ formatCurrency(totalProfitPaise(), false) }}
              </p>
              <p class="mt-0.5 text-[11px] text-violet-700 tabular-nums sm:text-xs">
                {{ totalProfitPct() }}% net (after {{ formatCurrency(ledger.periodExpensesPaise(), false) }} exp.)
              </p>
            </div>
            <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-600 sm:h-10 sm:w-10">
              <lucide-icon [img]="PercentIcon" class="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </div>
        </div>

        <!-- KPI 3: Collection Efficiency -->
        <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs sm:p-5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="text-[11px] font-medium tracking-wide text-slate-500 uppercase sm:text-xs">
                Collection Rate
              </p>
              <p class="mt-1.5 text-lg font-bold text-slate-900 tabular-nums sm:mt-2 sm:text-2xl">
                {{ collectionEfficiencyPct() }}%
              </p>
              <p class="mt-0.5 text-[11px] text-sky-700 tabular-nums sm:text-xs">
                Due: {{ formatCurrency(ledger.periodOrderBalanceDuePaise(), false) }}
              </p>
            </div>
            <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600 sm:h-10 sm:w-10">
              <lucide-icon [img]="HandCoinsIcon" class="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </div>
        </div>

        <!-- KPI 4: Expenses (Expenses only, excludes wastage) -->
        <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs sm:p-5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="text-[11px] font-medium tracking-wide text-slate-500 uppercase sm:text-xs">
                Expenses
              </p>
              <p class="mt-1.5 text-lg font-bold text-slate-900 tabular-nums sm:mt-2 sm:text-2xl">
                {{ formatCurrency(ledger.periodExpensesPaise(), false) }}
              </p>
              <p class="mt-0.5 text-[11px] text-orange-700 tabular-nums sm:text-xs">
                {{ ledger.filteredExpenseEntries().length }} entry(ies) • Today:
                {{ formatCurrency(ledger.todayExpensesPaise(), false) }}
              </p>
            </div>
            <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-600 sm:h-10 sm:w-10">
              <lucide-icon [img]="ReceiptIcon" class="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </div>
        </div>
      </div>

      <!-- Featured Section 1: Sales vs Product Types -->
      <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
        <div class="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div class="flex items-center gap-2.5">
            <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <lucide-icon [img]="ChartColumnIcon" class="h-4 w-4" />
            </div>
            <div>
              <h2 class="text-sm font-semibold text-slate-900 sm:text-base">
                Sales vs Product Types
              </h2>
              <p class="text-xs text-slate-500">
                Compare revenue, bag volume, and profit across Rasi, Sanna Medium, Medium, Best
                Rasi, and Goli
              </p>
            </div>
          </div>

          <!-- Metric Switcher -->
          <div
            class="inline-flex self-start rounded-lg bg-slate-100 p-1 text-xs font-medium sm:self-auto"
            role="group"
            aria-label="Product sales chart metric"
          >
            <button
              type="button"
              (click)="productMetric.set('REVENUE')"
              class="rounded-md px-2.5 py-1 transition"
              [ngClass]="
                productMetric() === 'REVENUE'
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              "
            >
              Revenue (₹)
            </button>
            <button
              type="button"
              (click)="productMetric.set('BAGS')"
              class="rounded-md px-2.5 py-1 transition"
              [ngClass]="
                productMetric() === 'BAGS'
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              "
            >
              Bags Sold
            </button>
            <button
              type="button"
              (click)="productMetric.set('PROFIT')"
              class="rounded-md px-2.5 py-1 transition"
              [ngClass]="
                productMetric() === 'PROFIT'
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              "
            >
              Profit
            </button>
          </div>
        </div>

        <div class="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <!-- Bar Plot -->
          <div class="space-y-4 lg:col-span-7">
            @for (row of ledger.productSalesAnalytics(); track row.productType) {
              <button
                type="button"
                (click)="openProductOrders(row.productType)"
                class="group block w-full rounded-xl border border-slate-100 bg-slate-50/50 p-3 text-left transition hover:border-slate-300 hover:bg-slate-50"
              >
                <div class="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <div class="flex items-center gap-2">
                    <span
                      class="flex h-7 w-7 items-center justify-center rounded-lg"
                      [ngClass]="getProductStyle(row.productType).iconBox"
                    >
                      <lucide-icon [img]="getProductStyle(row.productType).icon" class="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p class="font-semibold text-slate-900">{{ row.productType }}</p>
                      <p class="text-[11px] text-slate-500 tabular-nums">
                        {{ row.orderCount }} order(s) • {{ row.bagsSold }} bags ({{
                          row.kgSold | number
                        }}
                        kg)
                      </p>
                    </div>
                  </div>

                  <div class="text-right tabular-nums">
                    <p class="font-bold text-slate-900">
                      @if (productMetric() === 'REVENUE') {
                        {{ formatCurrency(row.revenuePaise) }}
                      } @else if (productMetric() === 'BAGS') {
                        {{ row.bagsSold }} bags
                      } @else {
                        {{ formatCurrency(row.profitPaise) }}
                      }
                    </p>
                    <p class="text-[11px] font-medium" [ngClass]="getProductStyle(row.productType).text">
                      {{ productBarPct(row) }}% of top • {{ row.revenueSharePct }}% share
                    </p>
                  </div>
                </div>

                <div class="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    class="h-full rounded-full transition-all duration-300"
                    [style.width.%]="productBarPct(row)"
                    [style.background-color]="getProductStyle(row.productType).hex"
                  ></div>
                </div>
              </button>
            }
          </div>

          <!-- Donut Share Plot -->
          <div class="flex flex-col items-center justify-center rounded-xl border border-slate-100 bg-slate-50/60 p-4 lg:col-span-5">
            <div class="relative flex items-center justify-center">
              <svg viewBox="0 0 180 180" class="h-44 w-44 -rotate-90" aria-label="Sales share by product type">
                <circle
                  cx="90"
                  cy="90"
                  r="66"
                  fill="none"
                  class="stroke-slate-200 dark:stroke-slate-700"
                  stroke-width="22"
                />
                @for (seg of productDonutSegments(); track seg.key) {
                  <circle
                    cx="90"
                    cy="90"
                    r="66"
                    fill="none"
                    [attr.stroke]="seg.hex"
                    stroke-width="22"
                    [attr.stroke-dasharray]="seg.dashArray"
                    [attr.stroke-dashoffset]="seg.dashOffset"
                    stroke-linecap="butt"
                  />
                }
              </svg>
              <div class="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span class="text-[11px] font-medium text-slate-500 uppercase">
                  {{
                    productMetric() === 'BAGS'
                      ? 'Total Bags'
                      : productMetric() === 'PROFIT'
                        ? 'Product Profit'
                        : 'Total Sales'
                  }}
                </span>
                <span class="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
                  @if (productMetric() === 'BAGS') {
                    {{ ledger.periodOrderBags() }}b
                  } @else if (productMetric() === 'PROFIT') {
                    {{ formatCurrency(productProfitTotalPaise(), false) }}
                  } @else {
                    {{ formatCurrency(ledger.periodOrderRevenuePaise(), false) }}
                  }
                </span>
              </div>
            </div>

            <div class="mt-4 grid w-full grid-cols-2 gap-2 text-xs">
              @for (seg of productDonutSegments(); track seg.key) {
                <div class="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-slate-200/70">
                  <span class="flex items-center gap-1.5 truncate font-medium text-slate-700">
                    <span
                      class="h-2.5 w-2.5 shrink-0 rounded-full"
                      [style.background-color]="seg.hex"
                    ></span>
                    <span class="truncate">{{ seg.label }}</span>
                  </span>
                  <span class="ml-1 font-semibold text-slate-900 tabular-nums">{{ seg.pct }}%</span>
                </div>
              }
            </div>
          </div>
        </div>

        <!-- Product Unit Economics Matrix Table -->
        <div class="mt-6 overflow-x-auto rounded-xl border border-slate-200">
          <table class="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
            <thead class="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
              <tr>
                <th class="px-4 py-2.5">Product</th>
                <th class="px-4 py-2.5 text-right">Bags Sold</th>
                <th class="px-4 py-2.5 text-right">Avg Buy/kg</th>
                <th class="px-4 py-2.5 text-right">Avg Sell/kg</th>
                <th class="px-4 py-2.5 text-right">Sales (₹)</th>
                <th class="px-4 py-2.5 text-right">Collected</th>
                <th class="px-4 py-2.5 text-right">Profit</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 bg-white">
              @for (row of ledger.productSalesAnalytics(); track row.productType) {
                <tr class="transition odd:bg-white even:bg-slate-50/75 hover:bg-slate-100/70">
                  <td class="whitespace-nowrap px-4 py-2.5">
                    <span
                      class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium"
                      [ngClass]="getProductStyle(row.productType).badge"
                    >
                      <lucide-icon [img]="getProductStyle(row.productType).icon" class="h-3 w-3" />
                      {{ row.productType }}
                    </span>
                  </td>
                  <td class="whitespace-nowrap px-4 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                    {{ row.bagsSold }}
                    <span class="text-xs font-normal text-slate-400">({{ row.kgSold | number }} kg)</span>
                  </td>
                  <td class="whitespace-nowrap px-4 py-2.5 text-right text-slate-600 tabular-nums">
                    {{ formatCurrency(row.avgPurchaseRatePerKgPaise) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-2.5 text-right font-medium text-slate-800 tabular-nums">
                    {{ formatCurrency(row.avgSellingRatePerKgPaise) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-2.5 text-right font-bold text-slate-900 tabular-nums">
                    {{ formatCurrency(row.revenuePaise) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-2.5 text-right text-emerald-700 tabular-nums">
                    {{ formatCurrency(row.collectedPaise) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-2.5 text-right font-semibold text-violet-700 tabular-nums">
                    {{ formatCurrency(row.profitPaise) }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <!-- Section 2: Monthly Financial Trend (Grouped SVG Column Chart) -->
      <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
        <div class="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div class="flex items-center gap-2.5">
            <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <lucide-icon [img]="ChartLineIcon" class="h-4 w-4" />
            </div>
            <div>
              <h2 class="text-sm font-semibold text-slate-900 sm:text-base">
                Monthly Financial Trend
              </h2>
              <p class="text-xs text-slate-500">
                Inventory purchases vs client sales revenue vs collections by month (click a month to filter)
              </p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-3 text-xs">
            <span class="inline-flex items-center gap-1.5 text-slate-600">
              <span class="h-2.5 w-2.5 rounded-xs bg-blue-500"></span> Inventory Cost
            </span>
            <span class="inline-flex items-center gap-1.5 text-slate-600">
              <span class="h-2.5 w-2.5 rounded-xs bg-emerald-500"></span> Client Sales
            </span>
            <span class="inline-flex items-center gap-1.5 text-slate-600">
              <span class="h-2.5 w-2.5 rounded-xs bg-violet-500"></span> Collections
            </span>
          </div>
        </div>

        <div class="mt-5 overflow-x-auto">
          <svg
            [attr.viewBox]="'0 0 ' + monthlyChartWidth() + ' 220'"
            class="h-56 w-full min-w-[340px]"
            aria-label="Monthly financial comparison bar chart"
          >
            <!-- Horizontal Grid Lines -->
            @for (tick of monthlyGridTicks(); track tick.y) {
              <line
                x1="56"
                [attr.x2]="monthlyChartWidth() - 16"
                [attr.y1]="tick.y"
                [attr.y2]="tick.y"
                class="stroke-slate-200 dark:stroke-slate-700"
                stroke-dasharray="3 3"
              />
              <text
                x="50"
                [attr.y]="tick.y + 4"
                text-anchor="end"
                class="fill-slate-400 text-[10px]"
              >
                {{ tick.label }}
              </text>
            }

            <!-- Month Groups -->
            @for (m of monthlyChartBars(); track m.monthKey) {
              <g
                class="cursor-pointer"
                (click)="ledger.setMonthFilter(ledger.selectedMonth() === m.monthKey ? 'ALL' : m.monthKey)"
              >
                <!-- Inventory Cost Bar -->
                <rect
                  [attr.x]="m.x"
                  [attr.y]="m.invY"
                  width="24"
                  [attr.height]="m.invH"
                  rx="4"
                  fill="#3b82f6"
                >
                  <title>{{ m.label }} Inventory Cost: {{ formatCurrency(m.inventoryCostPaise) }}</title>
                </rect>
                <!-- Client Sales Bar -->
                <rect
                  [attr.x]="m.x + 28"
                  [attr.y]="m.salesY"
                  width="24"
                  [attr.height]="m.salesH"
                  rx="4"
                  fill="#10b981"
                >
                  <title>{{ m.label }} Sales: {{ formatCurrency(m.salesRevenuePaise) }}</title>
                </rect>
                <!-- Collections Bar -->
                <rect
                  [attr.x]="m.x + 56"
                  [attr.y]="m.collY"
                  width="24"
                  [attr.height]="m.collH"
                  rx="4"
                  fill="#8b5cf6"
                >
                  <title>{{ m.label }} Collections: {{ formatCurrency(m.collectionsPaise) }}</title>
                </rect>

                <text
                  [attr.x]="m.x + 40"
                  y="206"
                  text-anchor="middle"
                  class="text-[11px] font-semibold"
                  [ngClass]="
                    ledger.selectedMonth() === m.monthKey
                      ? 'fill-indigo-600 dark:fill-indigo-400'
                      : 'fill-slate-600 dark:fill-slate-400'
                  "
                >
                  {{ m.label }}
                </text>
              </g>
            } @empty {
              <text
                [attr.x]="monthlyChartWidth() / 2"
                y="112"
                text-anchor="middle"
                class="fill-slate-400 text-xs font-medium"
              >
                No monthly records yet
              </text>
            }
          </svg>
        </div>

        <!-- Monthly Numeric Table -->
        <div class="mt-4 overflow-x-auto rounded-xl border border-slate-200">
          <table class="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
            <thead class="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
              <tr>
                <th class="px-4 py-2.5">Month</th>
                <th class="px-4 py-2.5 text-right">Inv. Cost</th>
                <th class="px-4 py-2.5 text-right">Sales</th>
                <th class="px-4 py-2.5 text-right">Collections</th>
                <th class="px-4 py-2.5 text-right">Wastage Ded.</th>
                <th class="px-4 py-2.5 text-right">Expenses</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 bg-white">
              @for (m of ledger.monthlyFinancialTrends(); track m.monthKey) {
                <tr
                  class="cursor-pointer transition odd:bg-white even:bg-slate-50/75 hover:bg-slate-100/70"
                  (click)="ledger.setMonthFilter(ledger.selectedMonth() === m.monthKey ? 'ALL' : m.monthKey)"
                >
                  <td class="whitespace-nowrap px-4 py-2.5 font-medium text-slate-900">
                    {{ formatMonth(m.monthKey) }}
                    <span class="ml-1 text-xs text-slate-400">({{ m.monthKey }})</span>
                  </td>
                  <td class="whitespace-nowrap px-4 py-2.5 text-right text-blue-700 tabular-nums">
                    {{ formatCurrency(m.inventoryCostPaise, false) }}
                    <span class="text-[11px] text-slate-400">({{ m.inventoryBags }}b)</span>
                  </td>
                  <td class="whitespace-nowrap px-4 py-2.5 text-right font-semibold text-emerald-700 tabular-nums">
                    {{ formatCurrency(m.salesRevenuePaise, false) }}
                    <span class="text-[11px] text-slate-400">({{ m.salesBags }}b)</span>
                  </td>
                  <td class="whitespace-nowrap px-4 py-2.5 text-right text-violet-700 tabular-nums">
                    {{ formatCurrency(m.collectionsPaise, false) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-2.5 text-right text-rose-700 tabular-nums">
                    -{{ formatCurrency(m.wastageDeductionPaise) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-2.5 text-right text-orange-700 tabular-nums">
                    {{ formatCurrency(m.expensesPaise, false) }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <!-- Section 3: Expenses Analytics (All, By Month & By Client) -->
      <section
        data-expense-analytics-section
        class="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6"
      >
        <div
          class="flex flex-col gap-3 border-b border-slate-100 pb-4 lg:flex-row lg:items-center lg:justify-between"
        >
          <div class="flex items-center gap-2.5">
            <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
              <lucide-icon [img]="ReceiptIcon" class="h-4 w-4" />
            </div>
            <div>
              <h2 class="text-sm font-semibold text-slate-900 sm:text-base">
                Expenses Analytics
              </h2>
              <p class="text-xs text-slate-500">
                Petrol, Labour &amp; Miscellaneous breakdown across All, Month, and Client
              </p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <!-- View Switch: All / By Month / By Client -->
            <div
              role="group"
              aria-label="Expense analytics view"
              class="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium"
            >
              <button
                type="button"
                data-expense-view="ALL"
                (click)="expenseViewMode.set('ALL')"
                class="rounded-md px-2.5 py-1 transition"
                [ngClass]="
                  expenseViewMode() === 'ALL'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                "
              >
                All
              </button>
              <button
                type="button"
                data-expense-view="MONTH"
                (click)="expenseViewMode.set('MONTH')"
                class="rounded-md px-2.5 py-1 transition"
                [ngClass]="
                  expenseViewMode() === 'MONTH'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                "
              >
                By Month
              </button>
              <button
                type="button"
                data-expense-view="CLIENT"
                (click)="expenseViewMode.set('CLIENT')"
                class="rounded-md px-2.5 py-1 transition"
                [ngClass]="
                  expenseViewMode() === 'CLIENT'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                "
              >
                By Client
              </button>
            </div>

            <!-- Month Scope Filter -->
            <select
              aria-label="Filter expense analytics by month"
              [ngModel]="expenseMonthFilter()"
              (ngModelChange)="expenseMonthFilter.set($event)"
              class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="ALL">All Months</option>
              @for (m of availableExpenseMonths(); track m) {
                <option [value]="m">{{ formatMonth(m) }}</option>
              }
            </select>

            <!-- Client Scope Filter -->
            <select
              aria-label="Filter expense analytics by client"
              [ngModel]="expenseClientFilter()"
              (ngModelChange)="expenseClientFilter.set($event)"
              class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="ALL">All Clients</option>
              <option [value]="GENERAL_EXPENSE_CLIENT_KEY">No Client (General)</option>
              @for (c of ledger.clients(); track c.id) {
                <option [value]="c.id">{{ c.name }}</option>
              }
            </select>
          </div>
        </div>

        <!-- Scoped Expense KPI Summary Strip -->
        <div class="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div class="rounded-xl border border-orange-200/80 bg-orange-50/50 p-3">
            <p class="text-[11px] font-medium text-orange-800 uppercase">Total Expenses</p>
            <p
              data-expense-analytics-total
              class="mt-1 text-base font-bold text-slate-900 tabular-nums sm:text-lg"
            >
              {{ formatCurrency(expenseAnalyticsTotalPaise()) }}
            </p>
            <p class="mt-0.5 text-[11px] text-slate-600 tabular-nums">
              {{ filteredExpenseAnalyticsEntries().length }} entry(ies)
            </p>
          </div>

          @for (cat of expenseCategoryBreakdown(); track cat.category) {
            <div class="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div class="flex items-center justify-between gap-1.5">
                <p class="truncate text-[11px] font-medium text-slate-600 uppercase">
                  {{ cat.label }}
                </p>
                <span
                  class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
                  [ngClass]="getExpenseStyle(cat.category).iconBox"
                >
                  <lucide-icon [img]="getExpenseStyle(cat.category).icon" class="h-3.5 w-3.5" />
                </span>
              </div>
              <p class="mt-1 text-base font-bold text-slate-900 tabular-nums sm:text-lg">
                {{ formatCurrency(cat.amountPaise) }}
              </p>
              <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                {{ cat.sharePct }}% • {{ cat.entryCount }} entry(ies)
              </p>
            </div>
          }
        </div>

        <!-- View 1: All (Category Mix + Client vs General Split) -->
        @if (expenseViewMode() === 'ALL') {
          <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            @for (exp of expenseCategoryBreakdown(); track exp.category) {
              <div class="rounded-xl border border-slate-100 bg-slate-50/60 p-3.5">
                <div class="flex items-center justify-between text-xs sm:text-sm">
                  <div class="flex items-center gap-2">
                    <span
                      class="flex h-7 w-7 items-center justify-center rounded-lg"
                      [ngClass]="getExpenseStyle(exp.category).iconBox"
                    >
                      <lucide-icon [img]="getExpenseStyle(exp.category).icon" class="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p class="font-semibold text-slate-900">{{ exp.label }}</p>
                      <p class="text-[11px] text-slate-500">{{ exp.entryCount }} entry(ies)</p>
                    </div>
                  </div>
                  <div class="text-right tabular-nums">
                    <p class="font-bold text-slate-900">{{ formatCurrency(exp.amountPaise) }}</p>
                    <p class="text-[11px] text-slate-500">{{ exp.sharePct }}%</p>
                  </div>
                </div>
                <div class="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    class="h-full rounded-full transition-all"
                    [ngClass]="getExpenseStyle(exp.category).bar"
                    [style.width.%]="exp.sharePct"
                  ></div>
                </div>
              </div>
            }
          </div>

          <!-- Client-Attributed vs General (No Client) Split -->
          <div class="mt-4 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span class="font-semibold text-slate-800">
                Client-Attributed vs General (No Client)
              </span>
              <span class="text-slate-600 tabular-nums">
                Clients:
                <strong class="text-indigo-700">
                  {{ formatCurrency(expenseAttributionSplit().clientPaise) }}
                  ({{ expenseAttributionSplit().clientPct }}%)
                </strong>
                • General:
                <strong class="text-slate-800">
                  {{ formatCurrency(expenseAttributionSplit().generalPaise) }}
                  ({{ expenseAttributionSplit().generalPct }}%)
                </strong>
              </span>
            </div>
            <div class="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80">
              <div
                class="h-full bg-indigo-500 transition-all"
                [style.width.%]="expenseAttributionSplit().clientPct"
              ></div>
              <div
                class="h-full bg-slate-400 transition-all"
                [style.width.%]="expenseAttributionSplit().generalPct"
              ></div>
            </div>
          </div>
        }

        <!-- View 2: By Month Breakdown Table -->
        @if (expenseViewMode() === 'MONTH') {
          <div class="mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <table
              data-expense-monthly-table
              class="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm"
            >
              <thead class="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                <tr>
                  <th class="px-4 py-2.5 whitespace-nowrap">Month</th>
                  <th class="px-4 py-2.5 text-right whitespace-nowrap">Entries</th>
                  <th class="px-4 py-2.5 text-right whitespace-nowrap">Petrol</th>
                  <th class="px-4 py-2.5 text-right whitespace-nowrap">Labour</th>
                  <th class="px-4 py-2.5 text-right whitespace-nowrap">Misc</th>
                  <th class="px-4 py-2.5 text-right whitespace-nowrap">Total</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                @for (row of monthlyExpenseBreakdown(); track row.monthKey) {
                  <tr
                    (click)="
                      expenseMonthFilter.set(
                        expenseMonthFilter() === row.monthKey ? 'ALL' : row.monthKey
                      )
                    "
                    class="cursor-pointer transition hover:bg-slate-100/70"
                    [ngClass]="
                      expenseMonthFilter() === row.monthKey
                        ? 'bg-indigo-50/70'
                        : 'odd:bg-white even:bg-slate-50/75'
                    "
                  >
                    <td class="whitespace-nowrap px-4 py-2.5 font-medium text-slate-900">
                      {{ formatMonth(row.monthKey) }}
                      <span class="ml-1 text-xs text-slate-400">({{ row.monthKey }})</span>
                    </td>
                    <td class="whitespace-nowrap px-4 py-2.5 text-right text-slate-600 tabular-nums">
                      {{ row.entryCount }}
                    </td>
                    <td class="whitespace-nowrap px-4 py-2.5 text-right text-orange-700 tabular-nums">
                      {{ formatCurrency(row.petrolPaise) }}
                    </td>
                    <td class="whitespace-nowrap px-4 py-2.5 text-right text-sky-700 tabular-nums">
                      {{ formatCurrency(row.labourPaise) }}
                    </td>
                    <td class="whitespace-nowrap px-4 py-2.5 text-right text-violet-700 tabular-nums">
                      {{ formatCurrency(row.miscPaise) }}
                    </td>
                    <td class="whitespace-nowrap px-4 py-2.5 text-right font-bold text-slate-900 tabular-nums">
                      {{ formatCurrency(row.totalPaise) }}
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="px-4 py-6 text-center text-xs text-slate-400">
                      No expenses recorded for the selected client filter.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }

        <!-- View 3: By Client Breakdown Table -->
        @if (expenseViewMode() === 'CLIENT') {
          <div class="mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <table
              data-expense-client-table
              class="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm"
            >
              <thead class="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                <tr>
                  <th class="px-4 py-2.5 whitespace-nowrap">Client</th>
                  <th class="px-4 py-2.5 text-right whitespace-nowrap">Entries</th>
                  <th class="px-4 py-2.5 text-right whitespace-nowrap">Petrol</th>
                  <th class="px-4 py-2.5 text-right whitespace-nowrap">Labour</th>
                  <th class="px-4 py-2.5 text-right whitespace-nowrap">Misc</th>
                  <th class="px-4 py-2.5 text-right whitespace-nowrap">Total</th>
                  <th class="px-4 py-2.5 text-right whitespace-nowrap">Share</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                @for (row of clientExpenseBreakdown(); track row.clientId) {
                  <tr
                    (click)="
                      expenseClientFilter.set(
                        expenseClientFilter() === row.clientId ? 'ALL' : row.clientId
                      )
                    "
                    class="cursor-pointer transition hover:bg-slate-100/70"
                    [ngClass]="
                      expenseClientFilter() === row.clientId
                        ? 'bg-indigo-50/70'
                        : 'odd:bg-white even:bg-slate-50/75'
                    "
                  >
                    <td class="whitespace-nowrap px-4 py-2.5 font-medium text-slate-900">
                      {{ row.clientName }}
                    </td>
                    <td class="whitespace-nowrap px-4 py-2.5 text-right text-slate-600 tabular-nums">
                      {{ row.entryCount }}
                    </td>
                    <td class="whitespace-nowrap px-4 py-2.5 text-right text-orange-700 tabular-nums">
                      {{ formatCurrency(row.petrolPaise) }}
                    </td>
                    <td class="whitespace-nowrap px-4 py-2.5 text-right text-sky-700 tabular-nums">
                      {{ formatCurrency(row.labourPaise) }}
                    </td>
                    <td class="whitespace-nowrap px-4 py-2.5 text-right text-violet-700 tabular-nums">
                      {{ formatCurrency(row.miscPaise) }}
                    </td>
                    <td class="whitespace-nowrap px-4 py-2.5 text-right font-bold text-slate-900 tabular-nums">
                      {{ formatCurrency(row.totalPaise) }}
                    </td>
                    <td class="whitespace-nowrap px-4 py-2.5 text-right text-slate-600 tabular-nums">
                      {{ row.sharePct }}%
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="7" class="px-4 py-6 text-center text-xs text-slate-400">
                      No expenses recorded for the selected month.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>

      <!-- Section 4 & 5: Stock Utilization + Client Sales Leaderboard -->
      <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <!-- Stock Utilization & Sell-Through -->
        <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
          <div class="flex items-center justify-between border-b border-slate-100 pb-3.5">
            <div class="flex items-center gap-2.5">
              <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <lucide-icon [img]="BoxesIcon" class="h-4 w-4" />
              </div>
              <div>
                <h2 class="text-sm font-semibold text-slate-900">Stock Sell-Through by Product</h2>
                <p class="text-xs text-slate-500">
                  @if (ledger.selectedMonth() === 'ALL') {
                    Ordered vs remaining stock across {{ sellThroughTotals().availableBags }} purchased bags
                  } @else {
                    {{ formatMonth(ledger.selectedMonth()) }}:
                    {{ sellThroughTotals().soldBags }}b sold of {{ sellThroughTotals().availableBags }}b available
                  }
                </p>
              </div>
            </div>
            <span class="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 tabular-nums">
              {{ sellThroughTotals().remainingBags }}b left
            </span>
          </div>

          <div class="mt-4 space-y-4">
            @for (row of ledger.productSalesAnalytics(); track row.productType) {
              <div>
                <div class="flex items-center justify-between text-xs">
                  <span class="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                    <lucide-icon
                      [img]="getProductStyle(row.productType).icon"
                      class="h-3.5 w-3.5"
                      [ngClass]="getProductStyle(row.productType).text"
                    />
                    {{ row.productType }}
                  </span>
                  <span class="text-slate-600 tabular-nums">
                    <strong class="text-slate-900">{{ row.sellThroughPct }}%</strong> sold
                    ({{ row.bagsSold }}b) •
                    <span class="font-medium text-indigo-700">{{ row.stockOnHandBags }}b</span> /
                    {{ row.purchasedBags }}b left
                  </span>
                </div>
                <div class="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    class="h-full rounded-full transition-all"
                    [style.width.%]="row.sellThroughPct"
                    [style.background-color]="getProductStyle(row.productType).hex"
                  ></div>
                </div>
              </div>
            }
          </div>
        </section>

        <!-- Client Sales & Receivables Leaderboard -->
        <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
          <div class="flex items-center justify-between border-b border-slate-100 pb-3.5">
            <div class="flex items-center gap-2.5">
              <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                <lucide-icon [img]="UsersIcon" class="h-4 w-4" />
              </div>
              <div>
                <h2 class="text-sm font-semibold text-slate-900">Client Sales &amp; Collections</h2>
                <p class="text-xs text-slate-500">
                  Ranked by sales revenue with collected vs due split
                </p>
              </div>
            </div>
            <span class="text-xs font-medium text-slate-500">
              {{ ledger.clientSalesAnalytics().length }} client(s)
            </span>
          </div>

          <div class="mt-4 space-y-3.5">
            @for (client of ledger.clientSalesAnalytics(); track client.clientId) {
              <div class="rounded-xl border border-slate-100 bg-slate-50/50 p-3">
                <div class="flex items-start justify-between gap-2 text-xs sm:text-sm">
                  <div class="min-w-0">
                    <p class="truncate font-semibold text-slate-900">{{ client.clientName }}</p>
                    <p class="text-[11px] text-slate-500 tabular-nums">
                      {{ client.orderCount }} order(s) • {{ client.bagsOrdered }} bags ({{
                        client.kgOrdered | number
                      }}
                      kg)
                    </p>
                  </div>
                  <div class="shrink-0 text-right tabular-nums">
                    <p class="font-bold text-slate-900">
                      {{ formatCurrency(client.revenuePaise, false) }}
                    </p>
                    <p class="text-[11px]">
                      @if (client.overpaymentPaise > 0) {
                        <span class="font-semibold text-rose-600">
                          Credit +{{ formatCurrency(client.overpaymentPaise, false) }}
                        </span>
                      } @else if (client.balanceDuePaise > 0) {
                        <span class="font-medium text-amber-700">
                          Due {{ formatCurrency(client.balanceDuePaise, false) }}
                        </span>
                      } @else {
                        <span class="font-medium text-emerald-700">100% settled</span>
                      }
                    </p>
                  </div>
                </div>

                <!-- Stacked Collected vs Due Bar relative to top client -->
                <div class="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    class="h-full bg-emerald-500"
                    [style.width.%]="clientBarPartPct(client.paidPaise)"
                  ></div>
                  <div
                    class="h-full bg-amber-400"
                    [style.width.%]="clientBarPartPct(client.balanceDuePaise)"
                  ></div>
                </div>
              </div>
            } @empty {
              <p class="py-6 text-center text-xs text-slate-400">
                No client orders recorded for the selected period.
              </p>
            }
          </div>
        </section>
      </div>

      <!-- Section 6: Wastage by Client & Source Payable Settlement -->
      <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
          <div class="flex items-center justify-between border-b border-slate-100 pb-3.5">
            <div class="flex items-center gap-2.5">
              <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                <lucide-icon [img]="RecycleIcon" class="h-4 w-4" />
              </div>
              <div>
                <h2 class="text-sm font-semibold text-slate-900">Wastage &amp; Source Settlement</h2>
                <p class="text-xs text-slate-500">
                  Wastage by client and source payable reconciliation
                </p>
              </div>
            </div>
            <button
              type="button"
              (click)="ledger.setTab('wastage')"
              class="text-xs font-medium text-rose-600 hover:underline"
            >
              Manage →
            </button>
          </div>

          <div data-analytics-wastage-by-client class="mt-4 space-y-3">
            @for (row of ledger.clientWastageSummaries(); track row.clientId) {
              <div class="flex items-center justify-between gap-3 text-xs">
                <span
                  [title]="row.clientName"
                  class="w-32 shrink-0 truncate font-medium text-slate-800 sm:w-44"
                >
                  {{ row.clientName }}
                </span>
                <div class="flex-1">
                  <div class="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      class="h-full rounded-full bg-rose-500"
                      [style.width.%]="wastageBarPct(row.totalGrams)"
                    ></div>
                  </div>
                </div>
                <span class="w-28 text-right font-medium text-slate-800 tabular-nums">
                  {{ formatWeight(row.totalGrams) }}
                  <span class="block text-[10px] text-emerald-700">
                    -{{ formatCurrency(row.totalDeductionPaise, false) }}
                  </span>
                </span>
              </div>
            } @empty {
              <p class="py-4 text-center text-xs text-slate-400">
                No client wastage recorded for the selected period.
              </p>
            }
          </div>

          <!-- Source Payable Summary Box -->
          <div class="mt-5 rounded-xl border border-amber-200/80 bg-amber-50/40 p-4">
            <div class="mb-2.5 flex items-center justify-between">
              <span class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <lucide-icon [img]="WalletIcon" class="h-4 w-4 text-amber-600" />
                Single-Source Payable ({{ ledger.sourceParty()?.name ?? 'Source' }})
              </span>
              <span class="text-xs font-bold text-amber-800 tabular-nums">
                {{ formatCurrency(ledger.netSourcePayablePaise()) }}
              </span>
            </div>
            <div class="grid grid-cols-3 gap-2 text-center text-[11px] tabular-nums">
              <div class="rounded-lg bg-white p-2 ring-1 ring-slate-200/70">
                <p class="text-slate-500">Purchased</p>
                <p class="mt-0.5 font-semibold text-slate-900">
                  {{ formatCurrency(ledger.totalInventoryCostPaise(), false) }}
                </p>
              </div>
              <div class="rounded-lg bg-white p-2 ring-1 ring-slate-200/70">
                <p class="text-slate-500">Direct Paid</p>
                <p class="mt-0.5 font-semibold text-emerald-700">
                  -{{ formatCurrency(ledger.directSourcePaymentsPaise(), false) }}
                </p>
              </div>
              <div class="rounded-lg bg-white p-2 ring-1 ring-slate-200/70">
                <p class="text-slate-500">Wastage Ded.</p>
                <p class="mt-0.5 font-semibold text-rose-700">
                  -{{ formatCurrency(ledger.totalWastageDeductionsPaise(), false) }}
                </p>
              </div>
            </div>
          </div>
        </section>
    </div>

    <app-create-order-modal />
    <app-add-inventory-modal />
  `,
})
export class AnalyticsTabComponent {
  readonly ledger = inject(MockLedgerService);

  readonly CalendarIcon = Calendar;
  readonly ChartColumnIcon = ChartColumn;
  readonly ChartLineIcon = ChartLine;
  readonly ChartPieIcon = ChartPie;
  readonly TrendingUpIcon = TrendingUp;
  readonly PercentIcon = Percent;
  readonly HandCoinsIcon = HandCoins;
  readonly BoxesIcon = Boxes;
  readonly ReceiptIcon = Receipt;
  readonly UsersIcon = Users;
  readonly RecycleIcon = Recycle;
  readonly WalletIcon = Wallet;
  readonly PackagePlusIcon = PackagePlus;
  readonly ShoppingCartIcon = ShoppingCart;

  readonly GENERAL_EXPENSE_CLIENT_KEY = GENERAL_EXPENSE_CLIENT_KEY;

  readonly productMetric = signal<ProductMetric>('REVENUE');
  readonly expenseViewMode = signal<ExpenseAnalyticsView>('ALL');
  readonly expenseMonthFilter = signal<string>('ALL');
  readonly expenseClientFilter = signal<string>('ALL');

  readonly getProductStyle = productStyle;
  readonly getExpenseStyle = expenseStyle;

  constructor() {
    effect(() => {
      this.expenseMonthFilter.set(this.ledger.selectedMonth());
    });
  }

  readonly availableExpenseMonths = computed<string[]>(() => {
    const months = new Set<string>(this.ledger.availableMonths());
    for (const e of this.ledger.expenseEntries()) {
      months.add(e.monthKey);
    }
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  });

  readonly filteredExpenseAnalyticsEntries = computed<ExpenseEntry[]>(() => {
    const month = this.expenseMonthFilter();
    const client = this.expenseClientFilter();

    return this.ledger.expenseEntries().filter((e) => {
      if (month !== 'ALL' && e.monthKey !== month) return false;
      if (client === GENERAL_EXPENSE_CLIENT_KEY) return !e.clientId;
      if (client !== 'ALL' && e.clientId !== client) return false;
      return true;
    });
  });

  readonly expenseAnalyticsTotalPaise = computed(() =>
    this.filteredExpenseAnalyticsEntries().reduce((sum, e) => sum + e.amountPaise, 0),
  );

  readonly expenseCategoryBreakdown = computed<ExpenseCategoryAnalytics[]>(() => {
    const entries = this.filteredExpenseAnalyticsEntries();
    const total = entries.reduce((sum, e) => sum + e.amountPaise, 0);
    const categories: { category: ExpenseCategory; label: string }[] = [
      { category: ExpenseCategory.PETROL, label: 'Petrol' },
      { category: ExpenseCategory.LABOUR, label: 'Labour' },
      { category: ExpenseCategory.MISCELLANEOUS, label: 'Miscellaneous' },
    ];

    return categories.map(({ category, label }) => {
      const matched = entries.filter((e) => e.category === category);
      const amountPaise = matched.reduce((sum, e) => sum + e.amountPaise, 0);
      return {
        category,
        label,
        entryCount: matched.length,
        amountPaise,
        sharePct: total > 0 ? Math.round((amountPaise / total) * 1000) / 10 : 0,
      };
    });
  });

  readonly expenseAttributionSplit = computed(() => {
    const entries = this.filteredExpenseAnalyticsEntries();
    let clientPaise = 0;
    let generalPaise = 0;
    for (const e of entries) {
      if (e.clientId) {
        clientPaise += e.amountPaise;
      } else {
        generalPaise += e.amountPaise;
      }
    }
    const total = clientPaise + generalPaise;
    const clientPct = total > 0 ? Math.round((clientPaise / total) * 1000) / 10 : 0;
    const generalPct = total > 0 ? Math.round((generalPaise / total) * 1000) / 10 : 0;
    return { clientPaise, generalPaise, clientPct, generalPct };
  });

  readonly monthlyExpenseBreakdown = computed<MonthlyExpenseAnalytics[]>(() => {
    const client = this.expenseClientFilter();
    const entries = this.ledger.expenseEntries().filter((e) => {
      if (client === GENERAL_EXPENSE_CLIENT_KEY) return !e.clientId;
      if (client !== 'ALL' && e.clientId !== client) return false;
      return true;
    });

    const byMonth = new Map<string, MonthlyExpenseAnalytics>();
    for (const e of entries) {
      const row = byMonth.get(e.monthKey) ?? {
        monthKey: e.monthKey,
        entryCount: 0,
        petrolPaise: 0,
        labourPaise: 0,
        miscPaise: 0,
        totalPaise: 0,
      };
      row.entryCount += 1;
      if (e.category === ExpenseCategory.PETROL) row.petrolPaise += e.amountPaise;
      else if (e.category === ExpenseCategory.LABOUR) row.labourPaise += e.amountPaise;
      else row.miscPaise += e.amountPaise;
      row.totalPaise += e.amountPaise;
      byMonth.set(e.monthKey, row);
    }

    return Array.from(byMonth.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  });

  readonly clientExpenseBreakdown = computed<ClientExpenseAnalytics[]>(() => {
    const month = this.expenseMonthFilter();
    const entries = this.ledger
      .expenseEntries()
      .filter((e) => month === 'ALL' || e.monthKey === month);
    const grandTotal = entries.reduce((sum, e) => sum + e.amountPaise, 0);

    const byClient = new Map<string, ClientExpenseAnalytics>();
    for (const e of entries) {
      const key = e.clientId || GENERAL_EXPENSE_CLIENT_KEY;
      const isGeneral = !e.clientId;
      const row = byClient.get(key) ?? {
        clientId: key,
        clientName: isGeneral ? 'No Client (General)' : this.ledger.getPartyName(key),
        isGeneral,
        entryCount: 0,
        petrolPaise: 0,
        labourPaise: 0,
        miscPaise: 0,
        totalPaise: 0,
        sharePct: 0,
      };
      row.entryCount += 1;
      if (e.category === ExpenseCategory.PETROL) row.petrolPaise += e.amountPaise;
      else if (e.category === ExpenseCategory.LABOUR) row.labourPaise += e.amountPaise;
      else row.miscPaise += e.amountPaise;
      row.totalPaise += e.amountPaise;
      byClient.set(key, row);
    }

    return Array.from(byClient.values())
      .map((row) => ({
        ...row,
        sharePct: grandTotal > 0 ? Math.round((row.totalPaise / grandTotal) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.totalPaise - a.totalPaise);
  });

  /** Sum of product-level profits (excludes operating expenses). */
  readonly productProfitTotalPaise = computed(() =>
    this.ledger.productSalesAnalytics().reduce((sum, r) => sum + r.profitPaise, 0),
  );

  /** Total business profit (product profits minus operating expenses). */
  readonly totalProfitPaise = computed(
    () => this.productProfitTotalPaise() - this.ledger.periodExpensesPaise(),
  );

  readonly totalProfitPct = computed(() => {
    const rev = this.ledger.periodOrderRevenuePaise();
    if (rev <= 0) return 0;
    return Math.round((this.totalProfitPaise() / rev) * 1000) / 10;
  });

  readonly weightedAvgSellRatePaise = computed(() => {
    const kg = this.ledger.periodOrderBags() * 25;
    if (kg <= 0) return 0;
    return Math.round(this.ledger.periodOrderRevenuePaise() / kg);
  });

  readonly collectionEfficiencyPct = computed(() => {
    const rev = this.ledger.periodOrderRevenuePaise();
    if (rev <= 0) return 100;
    const paid = this.ledger.periodOrderPaidPaise();
    return Math.min(100, Math.round((paid / rev) * 100));
  });

  readonly maxProductMetricValue = computed(() => {
    const metric = this.productMetric();
    const values = this.ledger.productSalesAnalytics().map((r) =>
      metric === 'BAGS'
        ? r.bagsSold
        : metric === 'PROFIT'
          ? Math.max(0, r.profitPaise)
          : r.revenuePaise,
    );
    return Math.max(1, ...values);
  });

  readonly productDonutSegments = computed<DonutSegment[]>(() => {
    const metric = this.productMetric();
    const rows = this.ledger.productSalesAnalytics();
    const circumference = 2 * Math.PI * 66;
    const total = rows.reduce((sum, r) => {
      const val =
        metric === 'BAGS'
          ? r.bagsSold
          : metric === 'PROFIT'
            ? Math.max(0, r.profitPaise)
            : r.revenuePaise;
      return sum + val;
    }, 0);

    let cumulativeLength = 0;
    return rows.map((row) => {
      const value =
        metric === 'BAGS'
          ? row.bagsSold
          : metric === 'PROFIT'
            ? Math.max(0, row.profitPaise)
            : row.revenuePaise;
      const fraction = total > 0 ? value / total : 0;
      const segLength = fraction * circumference;
      const offset = -cumulativeLength;
      cumulativeLength += segLength;

      return {
        key: row.productType,
        label: row.productType,
        hex: productStyle(row.productType).hex,
        value,
        pct: total > 0 ? Math.round(fraction * 1000) / 10 : 0,
        dashArray: `${segLength} ${circumference}`,
        dashOffset: offset,
      };
    });
  });

  readonly monthlyChartWidth = computed(() =>
    Math.max(420, 80 + this.ledger.monthlyFinancialTrends().length * 124),
  );

  readonly monthlyMaxPaise = computed(() => {
    const trends = this.ledger.monthlyFinancialTrends();
    const maxVal = trends.reduce(
      (max, m) => Math.max(max, m.inventoryCostPaise, m.salesRevenuePaise, m.collectionsPaise),
      0,
    );
    return Math.max(100_000, maxVal);
  });

  readonly monthlyGridTicks = computed(() => {
    const maxP = this.monthlyMaxPaise();
    const steps = [1, 0.75, 0.5, 0.25, 0];
    return steps.map((ratio) => {
      const paise = Math.round(maxP * ratio);
      const y = 20 + (1 - ratio) * 165;
      const rupees = Math.round(paise / 100);
      const label = rupees >= 1000 ? `₹${Math.round(rupees / 1000)}k` : `₹${rupees}`;
      return { y, label };
    });
  });

  readonly monthlyChartBars = computed(() => {
    const trends = this.ledger.monthlyFinancialTrends();
    const maxP = this.monthlyMaxPaise();
    const chartBottom = 185;
    const chartHeight = 165;

    return trends.map((m, idx) => {
      const invH = Math.max(2, Math.round((m.inventoryCostPaise / maxP) * chartHeight));
      const salesH = Math.max(2, Math.round((m.salesRevenuePaise / maxP) * chartHeight));
      const collH = Math.max(2, Math.round((m.collectionsPaise / maxP) * chartHeight));

      return {
        ...m,
        label: formatMonthKey(m.monthKey),
        x: 74 + idx * 124,
        invH,
        invY: chartBottom - invH,
        salesH,
        salesY: chartBottom - salesH,
        collH,
        collY: chartBottom - collH,
      };
    });
  });

  readonly sellThroughTotals = computed(() => {
    const rows = this.ledger.productSalesAnalytics();
    return {
      availableBags: rows.reduce((s, r) => s + r.purchasedBags, 0),
      soldBags: rows.reduce((s, r) => s + r.bagsSold, 0),
      remainingBags: rows.reduce((s, r) => s + r.stockOnHandBags, 0),
    };
  });

  readonly maxClientRevenuePaise = computed(() =>
    Math.max(1, ...this.ledger.clientSalesAnalytics().map((c) => c.revenuePaise)),
  );

  readonly maxWastageGrams = computed(() =>
    Math.max(1, ...this.ledger.clientWastageSummaries().map((r) => r.totalGrams)),
  );

  productBarPct(row: { revenuePaise: number; bagsSold: number; profitPaise: number }): number {
    const metric = this.productMetric();
    const value =
      metric === 'BAGS'
        ? row.bagsSold
        : metric === 'PROFIT'
          ? Math.max(0, row.profitPaise)
          : row.revenuePaise;
    return Math.round((value / this.maxProductMetricValue()) * 100);
  }

  clientBarPartPct(partPaise: number): number {
    return Math.min(100, Math.round((Math.max(0, partPaise) / this.maxClientRevenuePaise()) * 100));
  }

  wastageBarPct(grams: number): number {
    if (grams <= 0) return 0;
    return Math.max(6, Math.round((grams / this.maxWastageGrams()) * 100));
  }

  openProductOrders(productType: ProductType): void {
    this.ledger.setOrderDateFilter('');
    this.ledger.setOrderProductFilter(productType);
    this.ledger.setTab('orders');
  }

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
