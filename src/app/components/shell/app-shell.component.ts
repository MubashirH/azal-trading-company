import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AlertTriangle,
  Calendar,
  ChartColumn,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Ellipsis,
  HandCoins,
  LayoutDashboard,
  LogOut,
  LucideAngularModule,
  Moon,
  Package,
  Recycle,
  RotateCcw,
  Share,
  ShoppingCart,
  Smartphone,
  Sun,
  Trash2,
  Wallet,
  X,
} from 'lucide-angular';
import { LedgerTab } from '../../models/ledger.models';
import { FirebaseAuthService } from '../../services/firebase-auth.service';
import { MockLedgerService } from '../../services/mock-ledger.service';
import { PwaInstallService } from '../../services/pwa-install.service';
import { ThemeService } from '../../services/theme.service';
import { formatInr, formatMonthKey } from '../../utils/ledger-math.util';
import { AnalyticsTabComponent } from '../analytics/analytics-tab.component';
import { CollectionTabComponent } from '../collection/collection-tab.component';
import { DashboardComponent } from '../dashboard/dashboard.component';
import { InventoryTabComponent } from '../inventory/inventory-tab.component';
import { OrdersTabComponent } from '../orders/orders-tab.component';
import { WastageTabComponent } from '../wastage/wastage-tab.component';

interface NavItem {
  id: LedgerTab;
  label: string;
  shortLabel: string;
  description?: string;
  icon: typeof LayoutDashboard;
  iconColor: string;
  activeIconColor: string;
  mobileActiveColor: string;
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
    CollectionTabComponent,
    WastageTabComponent,
    AnalyticsTabComponent,
  ],
  template: `
    <div class="min-h-screen w-full max-w-full overflow-x-clip bg-slate-50 text-slate-900 md:flex">
      <!-- Desktop Sidebar -->
      <aside
        class="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:border-r md:border-slate-200 md:bg-white"
      >
        <!-- Brand -->
        <div class="flex h-16 items-center gap-3 border-b border-slate-200 px-5">
          <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <lucide-icon [img]="PackageIcon" class="h-5 w-5" />
          </div>
          <div class="min-w-0">
            <p class="truncate text-sm font-bold tracking-tight text-slate-900">Mudabbir Ledger</p>
            <p class="truncate text-[11px] text-slate-500">25 kg Bag &amp; Collections</p>
          </div>
        </div>

        <!-- Primary Nav Links (Dashboard, Inventory, Orders, Collection) -->
        <nav class="flex-1 space-y-1 p-3">
          @for (item of navItems; track item.id) {
            <button
              type="button"
              (click)="selectTab(item.id)"
              class="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition"
              [ngClass]="
                ledger.activeTab() === item.id
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              "
            >
              <span class="flex items-center gap-2.5">
                <lucide-icon
                  [img]="item.icon"
                  class="h-4 w-4"
                  [ngClass]="ledger.activeTab() === item.id ? item.activeIconColor : item.iconColor"
                />
                {{ item.label }}
              </span>

              @if (item.id === 'inventory') {
                <span
                  class="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                  [ngClass]="
                    ledger.activeTab() === item.id
                      ? 'bg-blue-500/30 text-blue-100'
                      : 'bg-blue-50 text-blue-700'
                  "
                >
                  {{ ledger.stockOnHandBags() }}b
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
              } @else if (item.id === 'collection' && openCollectionClientsCount() > 0) {
                <span
                  class="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                  [ngClass]="
                    ledger.activeTab() === item.id
                      ? 'bg-amber-400 text-slate-900'
                      : 'bg-amber-100 text-amber-800'
                  "
                >
                  {{ openCollectionClientsCount() }}
                </span>
              }
            </button>
          }
        </nav>

        <!-- Bottom End: More Options (Analytics & Wastage) + Source Payable -->
        <div class="border-t border-slate-200 p-3 space-y-3">
          <div class="relative">
            @if (moreMenuOpen()) {
              <div
                class="mb-2 space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-1.5 shadow-sm"
                role="menu"
                aria-label="More options"
              >
                @for (item of moreNavItems; track item.id) {
                  <button
                    type="button"
                    role="menuitem"
                    (click)="selectTab(item.id)"
                    class="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition"
                    [ngClass]="
                      ledger.activeTab() === item.id
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'text-slate-700 hover:bg-white hover:text-slate-900'
                    "
                  >
                    <span class="flex items-center gap-2">
                      <lucide-icon
                        [img]="item.icon"
                        class="h-4 w-4"
                        [ngClass]="ledger.activeTab() === item.id ? item.activeIconColor : item.iconColor"
                      />
                      {{ item.label }}
                    </span>
                    @if (item.id === 'wastage' && pendingWastageCount() > 0) {
                      <span
                        class="rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
                        [ngClass]="
                          ledger.activeTab() === item.id
                            ? 'bg-amber-400 text-slate-900'
                            : 'bg-amber-100 text-amber-800'
                        "
                      >
                        {{ pendingWastageCount() }}
                      </span>
                    }
                  </button>
                }
              </div>
            }

            <button
              type="button"
              (click)="toggleMoreMenu()"
              [attr.aria-expanded]="moreMenuOpen()"
              aria-label="More options"
              class="flex w-full items-center justify-between rounded-xl border px-3 py-2 text-sm font-medium transition"
              [ngClass]="
                isMoreTabActive()
                  ? 'border-violet-300 bg-violet-50 text-violet-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              "
            >
              <span class="flex items-center gap-2.5">
                <lucide-icon
                  [img]="MoreIcon"
                  class="h-4 w-4"
                  [ngClass]="isMoreTabActive() ? 'text-violet-600' : 'text-slate-500'"
                />
                More Options
              </span>
              <div class="flex items-center gap-1.5">
                @if (pendingWastageCount() > 0 && !moreMenuOpen()) {
                  <span class="h-2 w-2 rounded-full bg-amber-500"></span>
                }
                <lucide-icon
                  [img]="moreMenuOpen() ? ChevronDownIcon : ChevronUpIcon"
                  class="h-4 w-4 text-slate-400"
                />
              </div>
            </button>
          </div>

          @if (pwa.canShowInstallButton()) {
            <button
              type="button"
              data-install-app-btn
              (click)="installApp()"
              class="flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              <lucide-icon [img]="DownloadIcon" class="h-4 w-4" />
              Install Phone App
            </button>
          }

          <div class="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3.5 text-xs">
            <div class="flex items-center justify-between">
              <p class="font-medium text-amber-900">Net Source Payable</p>
              <span class="flex h-6 w-6 items-center justify-center rounded-md bg-amber-100 text-amber-700">
                <lucide-icon [img]="WalletIcon" class="h-3.5 w-3.5" />
              </span>
            </div>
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
          class="sticky top-0 z-30 flex h-16 max-w-full items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur-sm sm:gap-3 sm:px-6"
        >
          <!-- Mobile Brand / Desktop Active Section -->
          <div class="flex min-w-0 items-center gap-2">
            <div
              class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white md:hidden"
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

          <!-- Global Controls: Stock Pill, Month Filter, Theme & Clear Data -->
          <div class="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <div
              class="hidden items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-xs font-medium text-blue-900 lg:inline-flex"
            >
              <lucide-icon [img]="PackageIcon" class="h-3.5 w-3.5 text-blue-600" />
              <span>Stock:</span>
              <span class="font-bold tabular-nums">{{ ledger.stockOnHandBags() }} bags</span>
              <span class="text-blue-700 tabular-nums">({{ ledger.stockOnHandKg() | number }} kg)</span>
            </div>

            <!-- Global Month Filter -->
            <div class="relative flex items-center">
              <lucide-icon
                [img]="CalendarIcon"
                class="pointer-events-none absolute left-2 h-3.5 w-3.5 text-indigo-500 sm:left-2.5"
              />
              <select
                aria-label="Filter by month"
                [ngModel]="ledger.selectedMonth()"
                (ngModelChange)="ledger.setMonthFilter($event)"
                class="max-w-[116px] truncate rounded-lg border border-slate-200 bg-white py-1.5 pr-5 pl-7 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none sm:max-w-none sm:pr-7 sm:pl-8"
              >
                <option value="ALL">All Months</option>
                @for (month of ledger.availableMonths(); track month) {
                  <option [value]="month">{{ formatMonth(month) }} ({{ month }})</option>
                }
              </select>
            </div>

            <!-- Theme Switcher (Light / Dark) -->
            <button
              type="button"
              (click)="themeService.toggleTheme()"
              [attr.aria-label]="themeService.isDark() ? 'Switch to light theme' : 'Switch to dark theme'"
              [attr.aria-pressed]="themeService.isDark()"
              [title]="themeService.isDark() ? 'Switch to light theme' : 'Switch to dark theme'"
              class="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 active:scale-[0.98] sm:px-2.5"
            >
              @if (themeService.isDark()) {
                <lucide-icon [img]="SunIcon" class="h-3.5 w-3.5 text-amber-500" />
                <span class="hidden sm:inline">Light</span>
              } @else {
                <lucide-icon [img]="MoonIcon" class="h-3.5 w-3.5 text-indigo-600" />
                <span class="hidden sm:inline">Dark</span>
              }
            </button>

            <!-- Clear Ledger Data -->
            <button
              type="button"
              (click)="openClearConfirm()"
              title="Clear all saved ledger data"
              aria-label="Clear all ledger data"
              class="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/60 px-2 py-1.5 text-xs font-medium text-amber-800 shadow-2xs transition hover:bg-amber-100/80 active:scale-[0.98] sm:px-2.5"
            >
              <lucide-icon [img]="RotateCcwIcon" class="h-3.5 w-3.5 text-amber-600" />
              <span class="hidden sm:inline">Clear Data</span>
            </button>

            @if (auth.isEnabled()) {
              <button
                type="button"
                (click)="signOut()"
                title="Sign out"
                aria-label="Sign out"
                class="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-rose-50 hover:text-rose-700 active:scale-[0.98] sm:px-2.5"
              >
                <lucide-icon [img]="LogOutIcon" class="h-3.5 w-3.5" />
                <span class="hidden sm:inline">Sign Out</span>
              </button>
            }
          </div>
        </header>

        <!-- Content Area -->
        <main class="min-w-0 flex-1 px-3 py-4 pb-24 sm:px-6 sm:py-6 md:pb-8">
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
              @case ('collection') {
                <app-collection-tab />
              }
              @case ('wastage') {
                <app-wastage-tab />
              }
              @case ('analytics') {
                <app-analytics-tab />
              }
            }
          </div>
        </main>
      </div>

      <!-- Mobile More Options Sheet / Popover (Analytics & Wastage) -->
      @if (moreMenuOpen()) {
        <div
          class="fixed inset-0 z-40 bg-slate-900/25 md:hidden"
          (click)="closeMoreMenu()"
        ></div>
        <div
          class="fixed right-3 bottom-16 z-50 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl md:hidden"
          role="menu"
          aria-label="More options"
        >
          <div class="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
            <span>More Options</span>
            <button
              type="button"
              (click)="closeMoreMenu()"
              class="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <lucide-icon [img]="XIcon" class="h-3.5 w-3.5" />
            </button>
          </div>
          <div class="space-y-1">
            @for (item of moreNavItems; track item.id) {
              <button
                type="button"
                role="menuitem"
                (click)="selectTab(item.id)"
                class="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition"
                [ngClass]="
                  ledger.activeTab() === item.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-800 hover:bg-slate-50'
                "
              >
                <div class="flex items-center gap-2.5 min-w-0">
                  <lucide-icon
                    [img]="item.icon"
                    class="h-4 w-4 shrink-0"
                    [ngClass]="ledger.activeTab() === item.id ? item.activeIconColor : item.iconColor"
                  />
                  <div class="min-w-0">
                    <p class="truncate text-xs font-semibold">{{ item.label }}</p>
                    @if (item.description) {
                      <p
                        class="truncate text-[10px]"
                        [ngClass]="ledger.activeTab() === item.id ? 'text-slate-300' : 'text-slate-400'"
                      >
                        {{ item.description }}
                      </p>
                    }
                  </div>
                </div>
                @if (item.id === 'wastage' && pendingWastageCount() > 0) {
                  <span
                    class="rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
                    [ngClass]="
                      ledger.activeTab() === item.id
                        ? 'bg-amber-400 text-slate-900'
                        : 'bg-amber-100 text-amber-800'
                    "
                  >
                    {{ pendingWastageCount() }}
                  </span>
                }
              </button>
            }

            @if (pwa.canShowInstallButton()) {
              <div class="my-1 border-t border-slate-100 pt-1">
                <button
                  type="button"
                  role="menuitem"
                  data-install-app-btn
                  (click)="installApp()"
                  class="flex w-full items-center gap-2.5 rounded-xl bg-indigo-50/70 px-3 py-2.5 text-left text-indigo-800 transition hover:bg-indigo-100"
                >
                  <lucide-icon [img]="SmartphoneIcon" class="h-4 w-4 shrink-0 text-indigo-600" />
                  <div class="min-w-0">
                    <p class="truncate text-xs font-semibold">Install Phone App</p>
                    <p class="truncate text-[10px] text-indigo-600/80">
                      Add icon to Home Screen
                    </p>
                  </div>
                </button>
              </div>
            }
          </div>
        </div>
      }

      <!-- Mobile Bottom Navigation (4 primary tabs + More button at end) -->
      <nav
        data-mobile-bottom-nav
        class="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden"
      >
        @for (item of navItems; track item.id) {
          <button
            type="button"
            (click)="selectTab(item.id)"
            class="relative flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition"
            [ngClass]="
              ledger.activeTab() === item.id ? item.mobileActiveColor : 'text-slate-500'
            "
          >
            <lucide-icon
              [img]="item.icon"
              class="h-4 w-4"
              [ngClass]="ledger.activeTab() === item.id ? item.mobileActiveColor : item.iconColor"
            />
            <span>{{ item.shortLabel }}</span>
          </button>
        }

        <!-- 5th Slot: More Options Button -->
        <button
          type="button"
          (click)="toggleMoreMenu()"
          [attr.aria-expanded]="moreMenuOpen()"
          aria-label="More options"
          class="relative flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition"
          [ngClass]="
            isMoreTabActive() || moreMenuOpen() ? 'text-violet-600' : 'text-slate-500'
          "
        >
          <lucide-icon
            [img]="MoreIcon"
            class="h-4 w-4"
            [ngClass]="isMoreTabActive() || moreMenuOpen() ? 'text-violet-600' : 'text-slate-500'"
          />
          <span>More</span>
          @if (pendingWastageCount() > 0) {
            <span class="absolute top-1.5 right-3 h-2 w-2 rounded-full bg-amber-500"></span>
          }
        </button>
      </nav>

      <!-- Install App Guide Modal (iOS Add to Home Screen & Manual Browser Install) -->
      @if (pwa.installGuideOpen()) {
        <div
          class="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4"
        >
          <div
            data-install-guide-modal
            class="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl sm:p-6"
          >
            <div class="flex items-start justify-between border-b border-slate-100 pb-3">
              <div class="flex items-center gap-3">
                <img
                  src="icons/icon-192x192.png"
                  alt="Mudabbir Ledger App Icon"
                  class="h-11 w-11 shrink-0 rounded-xl shadow-sm"
                />
                <div>
                  <h3 class="text-base font-semibold text-slate-900">Install Mudabbir Ledger</h3>
                  <p class="text-xs text-slate-500">
                    Add to your Home Screen to open like a phone app
                  </p>
                </div>
              </div>
              <button
                type="button"
                (click)="pwa.closeInstallGuide()"
                class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <lucide-icon [img]="XIcon" class="h-5 w-5" />
              </button>
            </div>

            <div class="mt-4 space-y-3 text-xs text-slate-700 sm:text-sm">
              @if (pwa.isIos()) {
                <ol class="space-y-2.5">
                  <li class="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                      1
                    </span>
                    <div class="min-w-0">
                      <p class="font-semibold text-slate-900">Tap the Share icon</p>
                      <p class="mt-0.5 text-xs text-slate-500">
                        @if (pwa.isIosChrome()) {
                          Tap the <strong class="text-slate-800">Share</strong> (<lucide-icon [img]="ShareIcon" class="inline h-3.5 w-3.5 text-indigo-600" />) button in the top-right address bar of Chrome.
                        } @else {
                          Tap the <strong class="text-slate-800">Share</strong> (<lucide-icon [img]="ShareIcon" class="inline h-3.5 w-3.5 text-indigo-600" />) button at the bottom of Safari.
                        }
                      </p>
                    </div>
                  </li>
                  <li class="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                      2
                    </span>
                    <div class="min-w-0">
                      <p class="font-semibold text-slate-900">Select "Add to Home Screen"</p>
                      <p class="mt-0.5 text-xs text-slate-500">
                        Scroll down the share sheet, tap <strong class="text-slate-800">Add to Home Screen</strong>, then tap <strong class="text-slate-800">Add</strong>.
                      </p>
                    </div>
                  </li>
                </ol>
              } @else {
                <ol class="space-y-2.5">
                  <li class="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                      1
                    </span>
                    <div class="min-w-0">
                      <p class="font-semibold text-slate-900">Open Browser Menu</p>
                      <p class="mt-0.5 text-xs text-slate-500">
                        Tap the browser menu (<strong class="text-slate-800">⋮</strong>) or install icon in the address bar.
                      </p>
                    </div>
                  </li>
                  <li class="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                      2
                    </span>
                    <div class="min-w-0">
                      <p class="font-semibold text-slate-900">Tap "Install app" or "Add to Home screen"</p>
                      <p class="mt-0.5 text-xs text-slate-500">
                        The Mudabbir Ledger icon will appear on your Home Screen and launch full-screen.
                      </p>
                    </div>
                  </li>
                </ol>
              }
            </div>

            <div class="mt-5 flex justify-end">
              <button
                type="button"
                (click)="pwa.closeInstallGuide()"
                class="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Clear All Data Confirmation Modal -->
      @if (clearConfirmOpen()) {
        <div
          class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4"
        >
          <div class="w-full max-w-md rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6">
            <div class="flex items-start justify-between border-b border-slate-100 pb-3">
              <div class="flex items-center gap-2.5">
                <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                  <lucide-icon [img]="TrashIcon" class="h-4 w-4" />
                </div>
                <div>
                  <h3 class="text-base font-semibold text-slate-900">Clear All Saved Data?</h3>
                  <p class="text-xs text-slate-500">
                    This permanently clears all locally saved entries from this browser.
                  </p>
                </div>
              </div>
              <button
                type="button"
                (click)="closeClearConfirm()"
                class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <lucide-icon [img]="XIcon" class="h-5 w-5" />
              </button>
            </div>

            <dl class="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs tabular-nums">
              <div class="flex items-center justify-between gap-2">
                <dt class="text-slate-500">Clients</dt>
                <dd class="font-semibold text-slate-900">{{ ledger.clients().length }}</dd>
              </div>
              <div class="flex items-center justify-between gap-2">
                <dt class="text-slate-500">Stock Batches</dt>
                <dd class="font-semibold text-slate-900">{{ ledger.inventoryEntries().length }}</dd>
              </div>
              <div class="flex items-center justify-between gap-2">
                <dt class="text-slate-500">Orders</dt>
                <dd class="font-semibold text-slate-900">{{ ledger.clientOrders().length }}</dd>
              </div>
              <div class="flex items-center justify-between gap-2">
                <dt class="text-slate-500">Expenses</dt>
                <dd class="font-semibold text-slate-900">{{ ledger.expenseEntries().length }}</dd>
              </div>
              <div class="flex items-center justify-between gap-2">
                <dt class="text-slate-500">Wastage</dt>
                <dd class="font-semibold text-slate-900">{{ ledger.wastageEntries().length }}</dd>
              </div>
              <div class="flex items-center justify-between gap-2">
                <dt class="text-slate-500">Payments</dt>
                <dd class="font-semibold text-slate-900">{{ ledger.paymentRecords().length }}</dd>
              </div>
            </dl>

            <div class="mt-5 flex justify-end gap-2">
              <button
                type="button"
                (click)="closeClearConfirm()"
                class="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                (click)="confirmClearAllData()"
                class="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-rose-700"
              >
                <lucide-icon [img]="TrashIcon" class="h-3.5 w-3.5" />
                Clear Everything
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Toast Feedback Banner -->
      @if (ledger.toast(); as t) {
        <div
          class="app-toast fixed right-4 bottom-20 z-50 flex max-w-sm items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium shadow-lg md:bottom-6"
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
  readonly auth = inject(FirebaseAuthService);
  readonly ledger = inject(MockLedgerService);
  readonly themeService = inject(ThemeService);
  readonly pwa = inject(PwaInstallService);

  readonly PackageIcon = Package;
  readonly CalendarIcon = Calendar;
  readonly MoonIcon = Moon;
  readonly SunIcon = Sun;
  readonly RotateCcwIcon = RotateCcw;
  readonly LogOutIcon = LogOut;
  readonly WalletIcon = Wallet;
  readonly MoreIcon = Ellipsis;
  readonly DownloadIcon = Download;
  readonly SmartphoneIcon = Smartphone;
  readonly ShareIcon = Share;
  readonly ChevronUpIcon = ChevronUp;
  readonly ChevronDownIcon = ChevronDown;
  readonly CheckCircleIcon = CheckCircle2;
  readonly AlertTriangleIcon = AlertTriangle;
  readonly TrashIcon = Trash2;
  readonly XIcon = X;

  readonly moreMenuOpen = signal<boolean>(false);
  readonly clearConfirmOpen = signal<boolean>(false);

  readonly navItems: NavItem[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      shortLabel: 'Home',
      icon: LayoutDashboard,
      iconColor: 'text-indigo-500',
      activeIconColor: 'text-indigo-300',
      mobileActiveColor: 'text-indigo-600',
    },
    {
      id: 'inventory',
      label: 'Inventory',
      shortLabel: 'Stock',
      icon: Package,
      iconColor: 'text-blue-500',
      activeIconColor: 'text-blue-300',
      mobileActiveColor: 'text-blue-600',
    },
    {
      id: 'orders',
      label: 'Client Orders',
      shortLabel: 'Orders',
      icon: ShoppingCart,
      iconColor: 'text-emerald-500',
      activeIconColor: 'text-emerald-300',
      mobileActiveColor: 'text-emerald-600',
    },
    {
      id: 'collection',
      label: 'Collection',
      shortLabel: 'Collect',
      icon: HandCoins,
      iconColor: 'text-teal-500',
      activeIconColor: 'text-teal-300',
      mobileActiveColor: 'text-teal-600',
    },
  ];

  readonly moreNavItems: NavItem[] = [
    {
      id: 'analytics',
      label: 'Analytics',
      shortLabel: 'Analytics',
      description: 'Sales, profit & stock trends',
      icon: ChartColumn,
      iconColor: 'text-violet-500',
      activeIconColor: 'text-violet-300',
      mobileActiveColor: 'text-violet-600',
    },
    {
      id: 'wastage',
      label: 'Wastage',
      shortLabel: 'Waste',
      description: 'Client wastage & deductions',
      icon: Recycle,
      iconColor: 'text-rose-500',
      activeIconColor: 'text-rose-300',
      mobileActiveColor: 'text-rose-600',
    },
  ];

  readonly isMoreTabActive = computed(() => {
    const active = this.ledger.activeTab();
    return active === 'analytics' || active === 'wastage';
  });

  readonly activeNavLabel = computed(() => {
    const all = [...this.navItems, ...this.moreNavItems];
    return all.find((n) => n.id === this.ledger.activeTab())?.label ?? 'Dashboard';
  });

  readonly pendingWastageCount = computed(
    () =>
      this.ledger.wastageEntries().filter((w) => w.status === 'PENDING_SOURCE_RATE').length,
  );

  readonly overpaidCount = computed(
    () => this.ledger.clientOrders().filter((o) => o.overpaymentPaise > 0).length,
  );

  readonly openCollectionClientsCount = computed(
    () => this.ledger.clientSalesAnalytics().filter((c) => c.balanceDuePaise > 0).length,
  );

  selectTab(tab: LedgerTab): void {
    this.ledger.setTab(tab);
    this.moreMenuOpen.set(false);
  }

  toggleMoreMenu(): void {
    this.moreMenuOpen.update((v) => !v);
  }

  closeMoreMenu(): void {
    this.moreMenuOpen.set(false);
  }

  installApp(): void {
    this.moreMenuOpen.set(false);
    void this.pwa.promptInstall();
  }

  openClearConfirm(): void {
    this.clearConfirmOpen.set(true);
  }

  closeClearConfirm(): void {
    this.clearConfirmOpen.set(false);
  }

  confirmClearAllData(): void {
    this.ledger.clearAllData();
    this.clearConfirmOpen.set(false);
  }

  signOut(): void {
    this.moreMenuOpen.set(false);
    void this.auth.signOut();
  }

  formatCurrency(paise: number): string {
    return formatInr(paise);
  }

  formatMonth(monthKey: string): string {
    return formatMonthKey(monthKey);
  }
}
