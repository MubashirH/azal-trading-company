import { CommonModule } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  LayoutDashboard,
  LucideAngularModule,
  Package,
  Recycle,
  RotateCcw,
  ShoppingCart,
  Users,
  X,
} from 'lucide-angular';
import { LedgerTab } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import { formatInr, formatMonthKey } from '../../utils/ledger-math.util';
import { DashboardComponent } from '../dashboard/dashboard.component';
import { InventoryTabComponent } from '../inventory/inventory-tab.component';
import { OrdersTabComponent } from '../orders/orders-tab.component';
import { PartiesTabComponent } from '../parties/parties-tab.component';
import { WastageTabComponent } from '../wastage/wastage-tab.component';

interface NavItem {
  id: LedgerTab;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideAngularModule,
    DashboardComponent,
    InventoryTabComponent,
    OrdersTabComponent,
    WastageTabComponent,
    PartiesTabComponent,
  ],
  template: `
    <div class="min-h-screen bg-slate-50 text-slate-900 md:flex">
      <!-- Desktop Sidebar -->
      <aside
        class="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:border-r md:border-slate-200 md:bg-white"
      >
        <!-- Brand -->
        <div class="flex h-16 items-center gap-3 border-b border-slate-200 px-5">
          <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
            <lucide-icon [img]="PackageIcon" class="h-5 w-5" />
          </div>
          <div class="min-w-0">
            <p class="truncate text-sm font-bold tracking-tight text-slate-900">Mudabbir Ledger</p>
            <p class="truncate text-[11px] text-slate-500">25 kg Bag & Wastage</p>
          </div>
        </div>

        <!-- Nav Links -->
        <nav class="flex-1 space-y-1 p-3">
          @for (item of navItems; track item.id) {
            <button
              type="button"
              (click)="ledger.setTab(item.id)"
              class="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition"
              [ngClass]="
                ledger.activeTab() === item.id
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              "
            >
              <span class="flex items-center gap-2.5">
                <lucide-icon [img]="item.icon" class="h-4 w-4" />
                {{ item.label }}
              </span>

              @if (item.id === 'inventory') {
                <span
                  class="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                  [ngClass]="
                    ledger.activeTab() === item.id
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-700'
                  "
                >
                  {{ ledger.stockOnHandBags() }}b
                </span>
              } @else if (item.id === 'wastage' && pendingWastageCount() > 0) {
                <span
                  class="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                  [ngClass]="
                    ledger.activeTab() === item.id
                      ? 'bg-amber-400 text-slate-900'
                      : 'bg-amber-100 text-amber-800'
                  "
                >
                  {{ pendingWastageCount() }}
                </span>
              } @else if (item.id === 'orders' && overpaidCount() > 0) {
                <span
                  class="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                  [ngClass]="
                    ledger.activeTab() === item.id
                      ? 'bg-rose-400 text-slate-900'
                      : 'bg-rose-100 text-rose-700'
                  "
                >
                  {{ overpaidCount() }}
                </span>
              }
            </button>
          }
        </nav>

        <!-- Sidebar Source Payable Card -->
        <div class="border-t border-slate-200 p-4">
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
            <p class="font-medium text-slate-500">Net Source Payable</p>
            <p class="mt-1 text-lg font-bold text-slate-900 tabular-nums">
              {{ formatCurrency(ledger.netSourcePayablePaise()) }}
            </p>
            <p class="mt-0.5 truncate text-[11px] text-slate-500">
              {{ ledger.sourceParty()?.name ?? 'Single Source' }}
            </p>
          </div>
        </div>
      </aside>

      <!-- Main Column -->
      <div class="flex min-w-0 flex-1 flex-col">
        <!-- Sticky Top Utility Header -->
        <header
          class="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm sm:px-6"
        >
          <!-- Mobile Brand / Desktop Active Section -->
          <div class="flex min-w-0 items-center gap-2.5">
            <div
              class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white md:hidden"
            >
              <lucide-icon [img]="PackageIcon" class="h-4 w-4" />
            </div>
            <div class="min-w-0">
              <p class="truncate text-sm font-bold text-slate-900 md:hidden">Mudabbir Ledger</p>
              <p class="hidden truncate text-sm font-semibold text-slate-900 md:block">
                {{ activeNavLabel() }}
              </p>
              <p class="truncate text-[11px] text-slate-500 tabular-nums md:hidden">
                Stock: {{ ledger.stockOnHandBags() }} bags ({{ ledger.stockOnHandKg() | number }} kg)
              </p>
            </div>
          </div>

          <!-- Global Controls: Stock Pill, Month Filter, Reset Mock Data -->
          <div class="flex items-center gap-2 sm:gap-3">
            <div
              class="hidden items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-xs font-medium text-indigo-900 lg:inline-flex"
            >
              <span>Stock:</span>
              <span class="font-bold tabular-nums">{{ ledger.stockOnHandBags() }} bags</span>
              <span class="text-indigo-600 tabular-nums">({{ ledger.stockOnHandKg() | number }} kg)</span>
            </div>

            <!-- Global Month Filter -->
            <div class="relative flex items-center">
              <lucide-icon
                [img]="CalendarIcon"
                class="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400"
              />
              <select
                aria-label="Filter by month"
                [ngModel]="ledger.selectedMonth()"
                (ngModelChange)="ledger.setMonthFilter($event)"
                class="rounded-lg border border-slate-200 bg-white py-1.5 pr-7 pl-8 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="ALL">All Months</option>
                @for (month of ledger.availableMonths(); track month) {
                  <option [value]="month">{{ formatMonth(month) }} ({{ month }})</option>
                }
              </select>
            </div>

            <!-- Reset Mock Data -->
            <button
              type="button"
              (click)="ledger.resetMockData()"
              title="Reset mock dataset"
              class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 active:scale-[0.98]"
            >
              <lucide-icon [img]="RotateCcwIcon" class="h-3.5 w-3.5 text-slate-500" />
              <span class="hidden sm:inline">Reset Mock Data</span>
            </button>
          </div>
        </header>

        <!-- Content Area -->
        <main class="flex-1 px-4 py-5 pb-24 sm:px-6 sm:py-6 md:pb-8">
          <div class="mx-auto max-w-7xl">
            @switch (ledger.activeTab()) {
              @case ('dashboard') {
                <app-dashboard />
              }
              @case ('inventory') {
                <app-inventory-tab />
              }
              @case ('orders') {
                <app-orders-tab />
              }
              @case ('wastage') {
                <app-wastage-tab />
              }
              @case ('parties') {
                <app-parties-tab />
              }
            }
          </div>
        </main>
      </div>

      <!-- Mobile Bottom Navigation -->
      <nav
        class="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-200 bg-white/95 backdrop-blur-sm md:hidden"
      >
        @for (item of navItems; track item.id) {
          <button
            type="button"
            (click)="ledger.setTab(item.id)"
            class="relative flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition"
            [ngClass]="
              ledger.activeTab() === item.id ? 'text-indigo-700' : 'text-slate-500'
            "
          >
            <lucide-icon [img]="item.icon" class="h-4 w-4" />
            <span>{{ item.shortLabel }}</span>
            @if (item.id === 'wastage' && pendingWastageCount() > 0) {
              <span
                class="absolute top-1.5 right-3 h-2 w-2 rounded-full bg-amber-500"
              ></span>
            }
          </button>
        }
      </nav>

      <!-- Toast Feedback Banner -->
      @if (ledger.toast(); as t) {
        <div
          class="fixed right-4 bottom-20 z-50 flex max-w-sm items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium shadow-lg md:bottom-6"
          [ngClass]="{
            'border-emerald-200 bg-emerald-50 text-emerald-900': t.type === 'success',
            'border-amber-200 bg-amber-50 text-amber-900': t.type === 'warning',
            'border-indigo-200 bg-indigo-50 text-indigo-900': t.type === 'info'
          }"
        >
          <lucide-icon
            [img]="t.type === 'warning' ? AlertTriangleIcon : CheckCircleIcon"
            class="h-4 w-4 shrink-0"
          />
          <span class="flex-1">{{ t.text }}</span>
          <button
            type="button"
            (click)="ledger.dismissToast()"
            class="rounded p-0.5 opacity-60 hover:opacity-100"
          >
            <lucide-icon [img]="XIcon" class="h-3.5 w-3.5" />
          </button>
        </div>
      }
    </div>
  `,
})
export class AppShellComponent {
  readonly ledger = inject(MockLedgerService);

  readonly PackageIcon = Package;
  readonly CalendarIcon = Calendar;
  readonly RotateCcwIcon = RotateCcw;
  readonly CheckCircleIcon = CheckCircle2;
  readonly AlertTriangleIcon = AlertTriangle;
  readonly XIcon = X;

  readonly navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
    { id: 'inventory', label: 'Inventory', shortLabel: 'Stock', icon: Package },
    { id: 'orders', label: 'Client Orders', shortLabel: 'Orders', icon: ShoppingCart },
    { id: 'wastage', label: 'Wastage', shortLabel: 'Waste', icon: Recycle },
    { id: 'parties', label: 'Parties', shortLabel: 'Parties', icon: Users },
  ];

  readonly activeNavLabel = computed(
    () => this.navItems.find((n) => n.id === this.ledger.activeTab())?.label ?? 'Dashboard',
  );

  readonly pendingWastageCount = computed(
    () =>
      this.ledger.wastageEntries().filter((w) => w.status === 'PENDING_SOURCE_RATE').length,
  );

  readonly overpaidCount = computed(
    () => this.ledger.clientOrders().filter((o) => o.overpaymentPaise > 0).length,
  );

  formatCurrency(paise: number): string {
    return formatInr(paise);
  }

  formatMonth(monthKey: string): string {
    return formatMonthKey(monthKey);
  }
}
