import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Clock,
  HandCoins,
  LucideAngularModule,
  Package,
  PackagePlus,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-angular';
import { ClientOrder, ProductType } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import {
  bagsToKg,
  daysBetweenIsoDates,
  formatDateShort,
  formatInr,
  formatMonthKey,
  getTodayIsoDate,
} from '../../utils/ledger-math.util';
import { productStyle } from '../../utils/product-style.util';
import { AddInventoryModalComponent } from '../inventory/add-inventory-modal.component';
import { CreateOrderModalComponent } from '../orders/create-order-modal.component';
import { ExpensesDockComponent } from './expenses-dock.component';

type KpiScope = 'TODAY' | 'MONTH' | 'TOTAL';

export interface OverdueCollectionAlert {
  clientId: string;
  clientName: string;
  overdueOrderCount: number;
  overdueBalancePaise: number;
  oldestOrderDate: string;
  daysOverdue: number;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideAngularModule,
    CreateOrderModalComponent,
    AddInventoryModalComponent,
    ExpensesDockComponent,
  ],
  template: `
    <div class="space-y-6 pb-64 md:pb-44">
      <!-- Page Title & Quick Modals -->
      <div class="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 class="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Ledger Overview
          </h1>
        </div>

        <div class="flex flex-wrap items-center gap-2 pt-2 sm:pt-0">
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
            <lucide-icon [img]="ArrowRightIcon" class="h-3.5 w-3.5 text-emerald-100" />
          </button>
        </div>
      </div>

      <!-- 4 KPI Cards (2x2 on mobile, 4-col on desktop) -->
      <div class="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <!-- KPI 1: Stock (click -> Inventory) -->
        <div
          role="button"
          tabindex="0"
          (click)="ledger.setTab('inventory')"
          (keydown.enter)="ledger.setTab('inventory')"
          class="min-w-0 cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-2xs transition hover:border-blue-300 hover:shadow-sm sm:p-5"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="text-[11px] font-medium tracking-wide text-slate-500 uppercase sm:text-xs">
                Stock
              </p>
              <p class="mt-1.5 text-xl font-bold text-slate-900 tabular-nums sm:mt-2 sm:text-2xl">
                {{ ledger.stockOnHandBags() }}
                <span class="text-xs font-medium text-slate-500 sm:text-sm">bags</span>
              </p>
              <p class="mt-0.5 text-[11px] font-medium text-blue-600 tabular-nums sm:text-xs">
                {{ ledger.stockOnHandKg() | number }} kg
              </p>
            </div>
            <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 sm:h-10 sm:w-10">
              <lucide-icon [img]="PackageIcon" class="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </div>
          <div
            class="mt-3 flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 tabular-nums sm:mt-4 sm:pt-3 sm:text-xs"
          >
            <span>In: {{ ledger.totalPurchasedBags() }}b</span>
            <span>Out: {{ ledger.totalOrderedBags() }}b</span>
          </div>
        </div>

        <!-- KPI 2: Orders (Today / Current Month / Total + Order Receivables, click -> Orders) -->
        <div
          role="button"
          tabindex="0"
          (click)="openOrdersFromKpi()"
          (keydown.enter)="openOrdersFromKpi()"
          class="min-w-0 cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-2xs transition hover:border-indigo-300 hover:shadow-sm sm:p-5"
        >
          <div class="flex flex-wrap items-center justify-between gap-1.5">
            <div class="flex min-w-0 items-center gap-1.5">
              <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-indigo-50 text-indigo-600 sm:h-7 sm:w-7">
                <lucide-icon [img]="ShoppingCartIcon" class="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </span>
              <p class="truncate text-[11px] font-medium tracking-wide text-slate-500 uppercase sm:text-xs">
                Orders
              </p>
            </div>
            <select
              aria-label="Orders KPI scope"
              [ngModel]="ordersScope()"
              (ngModelChange)="ordersScope.set($event)"
              (click)="$event.stopPropagation()"
              (keydown.enter)="$event.stopPropagation()"
              class="min-w-0 max-w-full shrink rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="TODAY">Today</option>
              <option value="MONTH">This Month</option>
              <option value="TOTAL">Total</option>
            </select>
          </div>
          <p class="mt-1.5 text-xl font-bold text-slate-900 tabular-nums sm:mt-2 sm:text-2xl">
            {{ scopedOrdersSummary().count }}
            <span class="text-xs font-medium text-slate-500 sm:text-sm">
              ({{ scopedOrdersSummary().bags }}b)
            </span>
          </p>
          <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums sm:text-xs">
            {{ scopedOrdersSummary().kg | number }} kg
          </p>
          <div
            class="mt-3 flex items-center justify-between gap-1 border-t border-slate-100 pt-2.5 text-[11px] tabular-nums sm:mt-4 sm:pt-3 sm:text-xs"
          >
            <span class="text-slate-500">Receivable:</span>
            <span class="font-semibold text-amber-700">
              {{ formatCurrency(totalOrderReceivablesPaise(), false) }}
            </span>
          </div>
        </div>

        <!-- KPI 3: Sales (Today / Current Month / Total) -->
        <div class="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-2xs sm:p-5">
          <div class="flex flex-wrap items-center justify-between gap-1.5">
            <div class="flex min-w-0 items-center gap-1.5">
              <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-emerald-600 sm:h-7 sm:w-7">
                <lucide-icon [img]="TrendingUpIcon" class="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </span>
              <p class="truncate text-[11px] font-medium tracking-wide text-slate-500 uppercase sm:text-xs">
                Sales
              </p>
            </div>
            <select
              aria-label="Sales KPI scope"
              [ngModel]="salesScope()"
              (ngModelChange)="salesScope.set($event)"
              class="min-w-0 max-w-full shrink rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="TODAY">Today</option>
              <option value="MONTH">This Month</option>
              <option value="TOTAL">Total</option>
            </select>
          </div>
          <p class="mt-1.5 text-xl font-bold text-slate-900 tabular-nums sm:mt-2 sm:text-2xl">
            {{ formatCurrency(scopedSalesSummary().totalPaise, false) }}
          </p>
          <p class="mt-0.5 text-[11px] text-slate-500 sm:text-xs">
            {{ scopeLabel(salesScope()) }}
          </p>
          <div
            class="mt-3 flex items-center justify-between gap-1 border-t border-slate-100 pt-2.5 text-[11px] tabular-nums sm:mt-4 sm:pt-3 sm:text-xs"
          >
            <span class="text-slate-500">Collected:</span>
            <span class="font-semibold text-emerald-700">
              {{ formatCurrency(scopedSalesSummary().paidPaise, false) }}
            </span>
          </div>
        </div>

        <!-- KPI 4: Net Source Payable -->
        <div class="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-2xs sm:p-5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="text-[11px] font-medium tracking-wide text-slate-500 uppercase sm:text-xs">
                Net Source Payable
              </p>
              <p class="mt-1.5 text-xl font-bold text-slate-900 tabular-nums sm:mt-2 sm:text-2xl">
                {{ formatCurrency(ledger.netSourcePayablePaise(), false) }}
              </p>
              <!-- <p class="mt-0.5 truncate text-[11px] text-slate-500 sm:text-xs">
                {{ ledger.sourceParty()?.name ?? 'Single Source' }}
              </p> -->
            </div>
            <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 sm:h-10 sm:w-10">
              <lucide-icon [img]="WalletIcon" class="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </div>
          <div
            class="mt-3 flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 tabular-nums sm:mt-4 sm:pt-3 sm:text-xs"
          >
            <span>Paid: {{ formatCurrency(ledger.directSourcePaymentsPaise(), false) }}</span>
            <span class="font-medium text-emerald-700">Wastage Deducted:
              -{{ formatCurrency(ledger.totalWastageDeductionsPaise(), false) }}
            </span>
          </div>
        </div>
      </div>

      <!-- Action & Status (3 items only) + Source Payable Reconciliation -->
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <!-- Action & Status -->
        <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-2">
          <div class="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 class="text-sm font-semibold text-slate-900">Action & Status</h2>
            <span class="text-xs text-slate-500 tabular-nums">{{ formatDate(todayDate) }}</span>
          </div>

          <!-- Ordered Bags by Product Type (Beginning of Action & Status) -->
          <div class="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            @for (item of ledger.productOrderSummaries(); track item.productType) {
              <button
                type="button"
                (click)="openProductOrders(item.productType)"
                class="rounded-lg border px-3 py-2.5 text-left transition"
                [ngClass]="getProductStyle(item.productType).card"
              >
                <div class="flex items-center justify-between gap-1.5">
                  <p class="truncate text-[11px] font-semibold text-slate-700 uppercase">
                    {{ item.productType }}
                  </p>
                  <span
                    class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
                    [ngClass]="getProductStyle(item.productType).iconBox"
                  >
                    <lucide-icon [img]="getProductStyle(item.productType).icon" class="h-3.5 w-3.5" />
                  </span>
                </div>
                <p class="mt-1 text-sm font-bold text-slate-900 tabular-nums">
                  {{ item.orderedBags }}
                  <span class="text-xs font-medium text-slate-500">bags</span>
                </p>
                <p class="text-[11px] font-medium tabular-nums" [ngClass]="getProductStyle(item.productType).text">
                  Stock: {{ item.stockBags }}b
                </p>
              </button>
            }
          </div>

          <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <!-- 1. Today's Orders (navigates to Orders with today's date filter applied) -->
            <button
              type="button"
              (click)="openTodaysOrders()"
              class="flex items-start gap-3 rounded-lg border border-indigo-200 bg-indigo-50/50 p-3.5 text-left transition hover:bg-indigo-50"
            >
              <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                <lucide-icon [img]="ShoppingCartIcon" class="h-4 w-4" />
              </span>
              <div class="min-w-0 flex-1">
                <p class="text-xs font-semibold text-slate-900">Today's Orders</p>
                <p class="mt-1 text-base font-bold text-indigo-900 tabular-nums">
                  {{ todaysOrdersSummary().count }} order(s)
                </p>
                <p class="mt-0.5 text-xs text-slate-600 tabular-nums">
                  {{ todaysOrdersSummary().bags }} bags •
                  {{ formatCurrency(todaysOrdersSummary().totalPaise, false) }}
                </p>
              </div>
            </button>

            <!-- 2. Today's Payments Received (navigates to Orders) -->
            <button
              type="button"
              (click)="openTodaysPayments()"
              class="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3.5 text-left transition hover:bg-emerald-50"
            >
              <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                <lucide-icon [img]="HandCoinsIcon" class="h-4 w-4" />
              </span>
              <div class="min-w-0 flex-1">
                <p class="text-xs font-semibold text-slate-900">Today's Payments Received</p>
                <p class="mt-1 text-base font-bold text-emerald-800 tabular-nums">
                  {{ formatCurrency(todaysPaymentsSummary().totalPaise) }}
                </p>
                <p class="mt-0.5 text-xs text-slate-600 tabular-nums">
                  {{ todaysPaymentsSummary().count }} payment(s) today
                </p>
              </div>
            </button>

            <!-- 3. Collection (navigates to Collection) -->
            <button
              type="button"
              (click)="openCollections()"
              class="flex items-start gap-3 rounded-lg border p-3.5 text-left transition"
              [ngClass]="
                overduePendingCollections().length > 0
                  ? 'border-rose-200 bg-rose-50/60 hover:bg-rose-100'
                  : 'border-amber-200 bg-amber-50/50 hover:bg-amber-50'
              "
            >
              <span
                class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                [ngClass]="
                  overduePendingCollections().length > 0
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-amber-100 text-amber-700'
                "
              >
                <lucide-icon
                  [img]="overduePendingCollections().length > 0 ? BellIcon : ClockIcon"
                  class="h-4 w-4"
                />
              </span>
              <div class="min-w-0 flex-1">
                <div class="flex items-center justify-between gap-1.5">
                  <p class="text-xs font-semibold text-slate-900">Collection</p>
                  @if (overduePendingCollections().length > 0) {
                    <span
                      class="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 tabular-nums"
                    >
                      {{ overduePendingCollections().length }} overdue
                    </span>
                  }
                </div>
                <p
                  class="mt-1 text-base font-bold tabular-nums"
                  [ngClass]="
                    overduePendingCollections().length > 0
                      ? 'text-rose-700'
                      : totalOrderReceivablesPaise() > 0
                        ? 'text-amber-800'
                        : 'text-emerald-700'
                  "
                >
                  {{ formatCurrency(totalOrderReceivablesPaise(), false) }}
                </p>
                <p class="mt-0.5 text-xs text-slate-600 tabular-nums">
                  @if (overduePendingCollections().length > 0) {
                    {{ overduePendingCollections().length }} client(s) &gt;14d pending
                  } @else if (pendingCollectionClientsCount() > 0) {
                    {{ pendingCollectionClientsCount() }} client(s) pending
                  } @else {
                    All collections settled
                  }
                </p>
              </div>
            </button>
          </div>

          <!-- Overdue Collection Pending Notification (>14 days / 15+ days since partial order) -->
          @if (overduePendingCollections().length > 0) {
            <div
              data-overdue-collection-alerts
              class="mt-4 rounded-xl border border-rose-200 bg-rose-50/60 p-3.5"
              role="alert"
            >
              <div class="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                <div class="flex items-center gap-2">
                  <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
                    <lucide-icon [img]="AlertTriangleIcon" class="h-4 w-4" />
                  </span>
                  <div>
                    <p class="text-xs font-semibold text-rose-800">
                      Collection Pending (&gt;14 Days Overdue)
                    </p>
                    <p class="text-[11px] text-slate-600">
                      Clients with partial payments unpaid after 14 days from order date
                    </p>
                  </div>
                </div>
                <span class="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-700 tabular-nums">
                  {{ formatCurrency(overdueTotalBalancePaise()) }}
                </span>
              </div>

              <div class="space-y-2">
                @for (alert of overduePendingCollections(); track alert.clientId) {
                  <button
                    type="button"
                    (click)="openClientCollection(alert.clientId)"
                    [attr.data-overdue-client]="alert.clientId"
                    class="flex w-full items-center justify-between gap-3 rounded-lg border border-rose-200 bg-white px-3 py-2.5 text-left transition hover:bg-slate-50"
                  >
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <p class="truncate text-xs font-semibold text-slate-900 sm:text-sm">
                          {{ alert.clientName }}
                        </p>
                        <span
                          class="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 ring-1 ring-rose-600/20"
                        >
                          Collection Pending
                        </span>
                      </div>
                      <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                        Order {{ formatDate(alert.oldestOrderDate) }} • {{ alert.daysOverdue }} days ago
                        @if (alert.overdueOrderCount > 1) {
                          • {{ alert.overdueOrderCount }} orders
                        }
                      </p>
                    </div>

                    <div class="flex shrink-0 items-center gap-2">
                      <div class="text-right tabular-nums">
                        <p class="text-xs font-bold text-rose-700 sm:text-sm">
                          {{ formatCurrency(alert.overdueBalancePaise) }}
                        </p>
                        <p class="text-[10px] text-slate-500">Balance due</p>
                      </div>
                      <lucide-icon [img]="ArrowRightIcon" class="h-4 w-4 text-rose-500" />
                    </div>
                  </button>
                }
              </div>
            </div>
          }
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
    </div>

    <app-create-order-modal />
    <app-add-inventory-modal />
    <app-expenses-dock />
  `,
})
export class DashboardComponent {
  readonly ledger = inject(MockLedgerService);

  readonly PackageIcon = Package;
  readonly PackagePlusIcon = PackagePlus;
  readonly WalletIcon = Wallet;
  readonly HandCoinsIcon = HandCoins;
  readonly ShoppingCartIcon = ShoppingCart;
  readonly TrendingUpIcon = TrendingUp;
  readonly TrendingDownIcon = TrendingDown;
  readonly ArrowRightIcon = ArrowRight;
  readonly BellIcon = Bell;
  readonly AlertTriangleIcon = AlertTriangle;
  readonly ClockIcon = Clock;

  readonly getProductStyle = productStyle;

  readonly todayDate = getTodayIsoDate();
  readonly currentMonthKey = this.todayDate.slice(0, 7);

  readonly ordersScope = signal<KpiScope>('TODAY');
  readonly salesScope = signal<KpiScope>('TODAY');

  readonly totalOrderReceivablesPaise = computed(() =>
    this.ledger.clientOrders().reduce((sum, o) => sum + o.balanceDuePaise, 0),
  );

  readonly pendingCollectionClientsCount = computed(() => {
    const clientIds = new Set<string>();
    for (const order of this.ledger.clientOrders()) {
      if (order.balanceDuePaise > 0) {
        clientIds.add(order.clientId);
      }
    }
    return clientIds.size;
  });

  readonly overduePendingCollections = computed<OverdueCollectionAlert[]>(() => {
    const today = this.todayDate;
    const byClient = new Map<
      string,
      { overdueOrderCount: number; overdueBalancePaise: number; oldestOrderDate: string; maxDays: number }
    >();

    for (const order of this.ledger.clientOrders()) {
      if (order.balanceDuePaise <= 0) continue;
      const daysElapsed = daysBetweenIsoDates(order.date, today);
      if (daysElapsed <= 14) continue;

      const existing = byClient.get(order.clientId);
      if (!existing) {
        byClient.set(order.clientId, {
          overdueOrderCount: 1,
          overdueBalancePaise: order.balanceDuePaise,
          oldestOrderDate: order.date,
          maxDays: daysElapsed,
        });
      } else {
        existing.overdueOrderCount += 1;
        existing.overdueBalancePaise += order.balanceDuePaise;
        if (order.date < existing.oldestOrderDate) {
          existing.oldestOrderDate = order.date;
        }
        if (daysElapsed > existing.maxDays) {
          existing.maxDays = daysElapsed;
        }
      }
    }

    const alerts: OverdueCollectionAlert[] = [];
    for (const [clientId, info] of byClient.entries()) {
      alerts.push({
        clientId,
        clientName: this.ledger.getPartyName(clientId),
        overdueOrderCount: info.overdueOrderCount,
        overdueBalancePaise: info.overdueBalancePaise,
        oldestOrderDate: info.oldestOrderDate,
        daysOverdue: info.maxDays,
      });
    }

    return alerts.sort(
      (a, b) => b.daysOverdue - a.daysOverdue || b.overdueBalancePaise - a.overdueBalancePaise,
    );
  });

  readonly overdueTotalBalancePaise = computed(() =>
    this.overduePendingCollections().reduce((sum, a) => sum + a.overdueBalancePaise, 0),
  );

  readonly scopedOrdersSummary = computed(() => {
    const orders = this.filterOrdersByScope(this.ordersScope());
    const bags = orders.reduce((sum, o) => sum + o.bags, 0);
    return {
      count: orders.length,
      bags,
      kg: bagsToKg(bags),
    };
  });

  readonly scopedSalesSummary = computed(() => {
    const orders = this.filterOrdersByScope(this.salesScope());
    return {
      totalPaise: orders.reduce((sum, o) => sum + o.totalAmountPaise, 0),
      paidPaise: orders.reduce((sum, o) => sum + o.paidAmountPaise, 0),
    };
  });

  readonly todaysOrdersSummary = computed(() => {
    const orders = this.filterOrdersByScope('TODAY');
    return {
      count: orders.length,
      bags: orders.reduce((sum, o) => sum + o.bags, 0),
      totalPaise: orders.reduce((sum, o) => sum + o.totalAmountPaise, 0),
    };
  });

  readonly todaysPaymentsSummary = computed(() => {
    const payments = this.ledger
      .paymentRecords()
      .filter((p) => p.targetType === 'ORDER' && p.date === this.todayDate);
    return {
      count: payments.length,
      totalPaise: payments.reduce((sum, p) => sum + p.amountPaise, 0),
    };
  });

  private filterOrdersByScope(scope: KpiScope): ClientOrder[] {
    const all = this.ledger.clientOrders();
    if (scope === 'TODAY') {
      return all.filter((o) => o.date === this.todayDate);
    }
    if (scope === 'MONTH') {
      return all.filter((o) => o.monthKey === this.currentMonthKey);
    }
    return all;
  }

  openOrdersFromKpi(): void {
    const scope = this.ordersScope();
    this.ledger.setOrderProductFilter('ALL');
    if (scope === 'TODAY') {
      this.ledger.setMonthFilter('ALL');
      this.ledger.setOrderDateFilter(this.todayDate);
    } else if (scope === 'MONTH') {
      this.ledger.setOrderDateFilter('');
      this.ledger.setMonthFilter(this.currentMonthKey);
    } else {
      this.ledger.setOrderDateFilter('');
      this.ledger.setMonthFilter('ALL');
    }
    this.ledger.setTab('orders');
  }

  openProductOrders(productType: ProductType): void {
    this.ledger.setMonthFilter('ALL');
    this.ledger.setOrderDateFilter('');
    this.ledger.setOrderProductFilter(productType);
    this.ledger.setTab('orders');
  }

  openTodaysOrders(): void {
    this.ledger.setMonthFilter('ALL');
    this.ledger.setOrderProductFilter('ALL');
    this.ledger.setOrderDateFilter(this.todayDate);
    this.ledger.setTab('orders');
  }

  openTodaysPayments(): void {
    this.ledger.setOrderProductFilter('ALL');
    this.ledger.setOrderDateFilter('');
    this.ledger.setTab('collection');
  }

  openCollections(): void {
    this.ledger.setOrderProductFilter('ALL');
    this.ledger.setOrderDateFilter('');
    this.ledger.setTab('collection');
  }

  openClientCollection(clientId: string): void {
    this.ledger.openCollectionForClient(clientId);
  }

  scopeLabel(scope: KpiScope): string {
    if (scope === 'TODAY') return `Today (${formatDateShort(this.todayDate)})`;
    if (scope === 'MONTH') return formatMonthKey(this.currentMonthKey);
    return 'All-time total';
  }

  formatDate(dateStr: string): string {
    return formatDateShort(dateStr);
  }

  formatCurrency(paise: number, showDecimals = true): string {
    return formatInr(paise, showDecimals);
  }
}
