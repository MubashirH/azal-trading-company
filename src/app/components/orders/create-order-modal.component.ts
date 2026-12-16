import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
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
  Check,
  ChevronDown,
  Edit3,
  LucideAngularModule,
  Search,
  ShoppingCart,
  UserPlus,
  X,
} from 'lucide-angular';
import { KeepFocusedVisibleDirective } from '../../directives/keep-focused-visible.directive';
import { PRODUCT_TYPES, Party, PaymentMode, ProductType } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import {
  bagsToKg,
  calculateBagTotalPaise,
  calculateSettlementAmounts,
  formatInr,
  getTodayIsoDate,
  paiseToRupees,
  rupeesToPaise,
} from '../../utils/ledger-math.util';
import { productStyle } from '../../utils/product-style.util';
import { PartyFormModalComponent } from '../parties/party-form-modal.component';

export type ProductOrderLineForm = FormGroup<{
  productType: FormControl<ProductType>;
  bags: FormControl<number | null>;
  ratePerKgRupees: FormControl<number | null>;
}>;

interface ProductLinePreview {
  productType: ProductType;
  bags: number;
  kg: number;
  ratePaise: number;
  purchaseRatePaise: number | null;
  totalPaise: number;
  stockBags: number;
  remainingBags: number;
  isActive: boolean;
  invalidBags: boolean;
  exceedsStock: boolean;
  missingRate: boolean;
}

@Component({
  selector: 'app-create-order-modal',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    LucideAngularModule,
    KeepFocusedVisibleDirective,
    PartyFormModalComponent,
  ],
  template: `
    @if (ledger.createOrderModalOpen()) {
      <div
        appKeepFocusedVisible
        class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4"
      >
        <div
          class="max-h-[90dvh] w-full max-w-2xl overflow-x-hidden overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6"
        >
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div class="flex items-center gap-2">
              <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <lucide-icon [img]="ShoppingCartIcon" class="h-4 w-4" />
              </div>
              <div>
                <h3 class="text-base font-semibold text-slate-900">
                  Create Client Order (25 kg Bags)
                </h3>
                <p class="text-xs text-slate-500">
                  Total Available Stock: {{ ledger.stockOnHandBags() }} bags ({{
                    ledger.stockOnHandKg() | number
                  }}
                  kg)
                </p>
              </div>
            </div>
            <button
              type="button"
              (click)="close()"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <lucide-icon [img]="XIcon" class="h-5 w-5" />
            </button>
          </div>

          <form [formGroup]="orderForm" (ngSubmit)="submitOrder()" class="mt-4 space-y-4">
            <!-- Order Date & Client -->
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <!-- Date (Defaults to Today) -->
              <div class="min-w-0">
                <label class="mb-1 block text-xs font-medium text-slate-700">Order Date</label>
                <input
                  type="date"
                  formControlName="date"
                  class="w-full min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>

              <!-- Searchable Client Picker with "+ Add New Client" first -->
              <div class="relative">
                <label class="mb-1 block text-xs font-medium text-slate-700">Client</label>
                <button
                  type="button"
                  (click)="toggleClientDropdown()"
                  class="flex w-full items-center justify-between rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                >
                  <span class="truncate">
                    @if (selectedClient(); as client) {
                      {{ client.name }}
                    } @else {
                      Select a client
                    }
                  </span>
                  <lucide-icon [img]="ChevronDownIcon" class="h-4 w-4 shrink-0 text-slate-400" />
                </button>

                @if (clientDropdownOpen()) {
                  <div
                    class="absolute z-30 mt-1.5 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
                  >
                    <!-- Search Input -->
                    <div class="relative border-b border-slate-100 p-2">
                      <lucide-icon
                        [img]="SearchIcon"
                        class="pointer-events-none absolute top-1/2 left-4 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="text"
                        [ngModel]="clientSearch()"
                        (ngModelChange)="clientSearch.set($event)"
                        [ngModelOptions]="{ standalone: true }"
                        placeholder="Search client..."
                        class="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-2.5 pl-7 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div class="max-h-52 overflow-y-auto py-1">
                      <!-- First Option: Add New Client -->
                      <button
                        type="button"
                        (click)="openAddClientModal()"
                        class="flex w-full items-center gap-2 border-b border-slate-100 bg-indigo-50/70 px-3 py-2 text-left text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                      >
                        <lucide-icon [img]="UserPlusIcon" class="h-3.5 w-3.5 shrink-0" />
                        <span>+ Add New Client</span>
                      </button>

                      <!-- Filtered Clients -->
                      @for (client of filteredClients(); track client.id) {
                        <div
                          class="flex items-center justify-between gap-1 pr-1.5 transition hover:bg-slate-50"
                          [ngClass]="
                            orderFormVal()?.clientId === client.id
                              ? 'bg-slate-50 font-semibold text-indigo-700'
                              : 'text-slate-700'
                          "
                        >
                          <button
                            type="button"
                            (click)="selectClient(client)"
                            class="flex min-w-0 flex-1 items-center justify-between px-3 py-2 text-left text-xs"
                          >
                            <div class="min-w-0">
                              <p class="truncate">{{ client.name }}</p>
                              @if (client.location) {
                                <p class="truncate text-[11px] font-normal text-slate-400">
                                  {{ client.location }}
                                </p>
                              }
                            </div>
                            @if (orderFormVal()?.clientId === client.id) {
                              <lucide-icon [img]="CheckIcon" class="ml-1.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                            }
                          </button>
                          <button
                            type="button"
                            (click)="$event.stopPropagation(); openEditClientModal(client)"
                            [attr.data-edit-client]="client.id"
                            [attr.aria-label]="'Edit ' + client.name"
                            title="Edit client"
                            class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700"
                          >
                            <lucide-icon [img]="EditIcon" class="h-3.5 w-3.5" />
                          </button>
                        </div>
                      } @empty {
                        <p class="px-3 py-3 text-center text-xs text-slate-400">
                          No matching clients. Use "+ Add New Client" above.
                        </p>
                      }
                    </div>
                  </div>
                }
              </div>
            </div>

            <!-- Per-Product Bags & Rate Inputs -->
            <div formArrayName="products" class="space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <label class="text-xs font-semibold text-slate-800">
                  Products — Bags &amp; Rate (₹ per kg)
                </label>
                @if (liveOrderPreview().activeProductCount > 0) {
                  <span
                    class="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 tabular-nums"
                  >
                    {{ liveOrderPreview().activeProductCount }}
                    {{ liveOrderPreview().activeProductCount === 1 ? 'product' : 'products' }}
                    · {{ liveOrderPreview().totalBags }}
                    {{ liveOrderPreview().totalBags === 1 ? 'bag' : 'bags' }}
                  </span>
                } @else {
                  <span class="text-[11px] text-slate-500">
                    Enter bags &amp; rate for 1 or more products
                  </span>
                }
              </div>

              <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                @for (lineCtrl of productLineControls; track lineCtrl.controls.productType.value; let i = $index) {
                  @let pt = lineCtrl.controls.productType.value;
                  @let style = getProductStyle(pt);
                  @let preview = liveOrderPreview().lines[i];
                  <div
                    [formGroupName]="i"
                    [attr.data-product-row]="pt"
                    class="rounded-xl border p-3 transition"
                    [ngClass]="
                      preview.invalidBags || preview.exceedsStock || preview.missingRate
                        ? 'border-rose-300 bg-rose-50/40'
                        : preview.isActive
                          ? 'border-indigo-300 bg-indigo-50/25 shadow-2xs'
                          : 'border-slate-200 bg-white'
                    "
                  >
                    <!-- Product Row Header -->
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex min-w-0 items-center gap-2">
                        <div
                          class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                          [ngClass]="style.iconBox"
                        >
                          <lucide-icon [img]="style.icon" class="h-3.5 w-3.5" />
                        </div>
                        <div class="min-w-0">
                          <div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <p class="truncate text-xs font-semibold text-slate-900">{{ pt }}</p>
                            <span
                              data-balance-bags
                              class="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
                              [ngClass]="
                                preview.remainingBags < 0
                                  ? 'bg-rose-100 text-rose-700'
                                  : preview.remainingBags === 0
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-100 text-slate-700'
                              "
                            >
                              Bal: {{ preview.remainingBags }}
                              {{
                                preview.remainingBags === 1 || preview.remainingBags === -1
                                  ? 'bag'
                                  : 'bags'
                              }}
                            </span>
                          </div>
                          <p class="text-[11px] text-slate-500 tabular-nums">
                            @if (preview.purchaseRatePaise !== null) {
                              Buy:
                              <span class="font-medium text-slate-700">
                                {{ formatCurrency(preview.purchaseRatePaise) }}/kg
                              </span>
                            } @else {
                              Buy: —
                            }
                          </p>
                        </div>
                      </div>

                      <div class="shrink-0 text-right tabular-nums">
                        @if (preview.isActive && preview.totalPaise > 0) {
                          <p class="text-xs font-bold text-slate-900">
                            {{ formatCurrency(preview.totalPaise) }}
                          </p>
                          <p class="text-[10px] text-slate-500">{{ preview.kg | number }} kg</p>
                        } @else if (preview.isActive) {
                          <p class="text-[11px] font-medium text-amber-700">{{ preview.kg | number }} kg</p>
                        } @else {
                          <span class="text-[11px] text-slate-400">—</span>
                        }
                      </div>
                    </div>

                    <!-- Bags & Rate Inputs -->
                    <div class="mt-2.5 grid grid-cols-2 gap-2">
                      <div>
                        <label
                          [attr.for]="'order-bags-' + i"
                          class="mb-1 block text-[11px] font-medium text-slate-600"
                        >
                          Bags
                        </label>
                        <input
                          [id]="'order-bags-' + i"
                          type="number"
                          min="0"
                          step="1"
                          inputmode="numeric"
                          placeholder="0"
                          formControlName="bags"
                          [attr.aria-label]="pt + ' bags'"
                          class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          [attr.for]="'order-rate-' + i"
                          class="mb-1 block text-[11px] font-medium text-slate-600"
                        >
                          Rate (₹/kg)
                        </label>
                        <input
                          [id]="'order-rate-' + i"
                          type="number"
                          min="0.01"
                          step="0.01"
                          inputmode="decimal"
                          [placeholder]="getSuggestedRatePlaceholder(pt)"
                          formControlName="ratePerKgRupees"
                          [attr.aria-label]="pt + ' rate per kg'"
                          class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                        />
                      </div>
                    </div>

                    <!-- Inline Product Validation -->
                    @if (preview.invalidBags) {
                      <p class="mt-1.5 text-[11px] font-medium text-rose-600">
                        Enter a whole number of bags (0 or more).
                      </p>
                    } @else if (preview.exceedsStock) {
                      <p class="mt-1.5 text-[11px] font-medium text-rose-600">
                        Only {{ preview.stockBags }} {{ pt }} bags available in stock.
                      </p>
                    }
                    @if (preview.missingRate) {
                      <p class="mt-1 text-[11px] font-medium text-rose-600">
                        Enter rate (₹/kg) for {{ pt }}.
                      </p>
                    }
                  </div>
                }
              </div>
            </div>

            <!-- Settlement Mode & Initial Partial Payment -->
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <!-- Settlement Mode (Defaults to PARTIAL_PAYMENT) -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Settlement Mode</label>
                <select
                  formControlName="paymentMode"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                >
                  <option [value]="PaymentMode.PARTIAL_PAYMENT">PARTIAL_PAYMENT</option>
                  <option [value]="PaymentMode.FULL_PAYMENT">FULL_PAYMENT</option>
                </select>
              </div>

              @if (orderFormVal()?.paymentMode === PaymentMode.PARTIAL_PAYMENT) {
                <div>
                  <label class="mb-1 block text-xs font-medium text-slate-700">
                    Initial Paid Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    inputmode="decimal"
                    formControlName="paidAmountRupees"
                    class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                  />
                  @if (orderForm.hasError('partialExceedsTotal')) {
                    <p class="mt-1 text-xs text-rose-600">
                      Partial payment must be strictly less than total ({{
                        formatCurrency(liveOrderPreview().totalPaise)
                      }}).
                    </p>
                  }
                </div>
              }
            </div>

            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">Notes (Optional)</label>
              <input
                type="text"
                formControlName="notes"
                placeholder="Dispatch vehicle, delivery slot, or payment note"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
            </div>

            <!-- Live Combined Calculation Preview -->
            <div
              class="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs sm:grid-cols-5"
            >
              <div>
                <span class="block text-slate-500">Order Weight</span>
                <span class="mt-0.5 block font-semibold text-slate-900 tabular-nums">
                  {{ liveOrderPreview().totalBags }} bags ({{ liveOrderPreview().totalKg | number }} kg)
                </span>
              </div>
              <div>
                <span class="block text-slate-500">Grand Total</span>
                <span class="mt-0.5 block font-bold text-slate-900 tabular-nums">
                  {{ formatCurrency(liveOrderPreview().totalPaise) }}
                </span>
              </div>
              <div>
                <span class="block text-slate-500">Paid</span>
                <span class="mt-0.5 block font-semibold text-emerald-700 tabular-nums">
                  {{ formatCurrency(liveOrderPreview().paidPaise) }}
                </span>
              </div>
              <div>
                <span class="block text-slate-500">Balance Due</span>
                <span
                  class="mt-0.5 block font-semibold tabular-nums"
                  [ngClass]="
                    liveOrderPreview().balancePaise > 0 ? 'text-amber-700' : 'text-slate-600'
                  "
                >
                  {{ formatCurrency(liveOrderPreview().balancePaise) }}
                </span>
              </div>
              <div>
                <span class="block text-slate-500">Stock After</span>
                <span class="mt-0.5 block font-medium text-indigo-700 tabular-nums">
                  {{ liveOrderPreview().remainingTotalStock }} bags
                </span>
              </div>
            </div>

            @if (orderError()) {
              <p class="text-xs font-medium text-rose-600">{{ orderError() }}</p>
            }

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                (click)="close()"
                class="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                [disabled]="orderForm.invalid"
                class="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <lucide-icon [img]="ShoppingCartIcon" class="h-4 w-4" />
                @if (liveOrderPreview().activeProductCount > 1) {
                  Create Order ({{ liveOrderPreview().activeProductCount }} Products)
                } @else {
                  Create Client Order
                }
              </button>
            </div>
          </form>
        </div>
      </div>
    }

    <!-- Nested Add / Edit Client Modal -->
    <app-party-form-modal
      [isOpen]="showAddClientModal()"
      [editingParty]="editingClient()"
      (closed)="closePartyModal()"
      (saved)="onNewClientSaved($event)"
      (deleted)="onClientDeleted($event)"
    />
  `,
})
export class CreateOrderModalComponent {
  readonly ledger = inject(MockLedgerService);
  private readonly fb = inject(FormBuilder);

  readonly PaymentMode = PaymentMode;
  readonly PRODUCT_TYPES = PRODUCT_TYPES;
  readonly ShoppingCartIcon = ShoppingCart;
  readonly ChevronDownIcon = ChevronDown;
  readonly EditIcon = Edit3;
  readonly SearchIcon = Search;
  readonly UserPlusIcon = UserPlus;
  readonly CheckIcon = Check;
  readonly XIcon = X;

  readonly orderError = signal<string | null>(null);
  readonly clientDropdownOpen = signal<boolean>(false);
  readonly clientSearch = signal<string>('');
  readonly showAddClientModal = signal<boolean>(false);
  readonly editingClient = signal<Party | null>(null);

  readonly orderForm = this.fb.group(
    {
      date: [getTodayIsoDate(), Validators.required],
      clientId: ['', Validators.required],
      products: this.fb.array<ProductOrderLineForm>(
        PRODUCT_TYPES.map((pt) => this.createProductLineGroup(pt)),
      ),
      paymentMode: [PaymentMode.PARTIAL_PAYMENT as PaymentMode, Validators.required],
      paidAmountRupees: [0, [Validators.min(0)]],
      notes: [''],
    },
    { validators: [(g) => this.validateOrderForm(g)] },
  );

  readonly orderFormVal = toSignal(this.orderForm.valueChanges, {
    initialValue: this.orderForm.getRawValue(),
  });

  get productLineControls(): ProductOrderLineForm[] {
    return this.orderForm.controls.products.controls;
  }

  getProductLineControl(productType: ProductType): ProductOrderLineForm {
    const idx = PRODUCT_TYPES.indexOf(productType);
    return this.orderForm.controls.products.at(idx >= 0 ? idx : 0);
  }

  readonly selectedClient = computed<Party | null>(() => {
    const id = this.orderFormVal()?.clientId;
    return this.ledger.clients().find((c) => c.id === id) ?? null;
  });

  readonly filteredClients = computed<Party[]>(() => {
    const q = this.clientSearch().trim().toLowerCase();
    const list = this.ledger.clients();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.location?.toLowerCase().includes(q) ?? false),
    );
  });

  readonly latestPurchaseRateByProduct = computed<Record<ProductType, number | null>>(() => {
    const entries = this.ledger.inventoryEntries();
    const rates: Record<ProductType, number | null> = {
      [ProductType.RASI]: null,
      [ProductType.SANNA_MEDIUM]: null,
      [ProductType.MEDIUM]: null,
      [ProductType.BEST_RASI]: null,
    };
    for (const pt of PRODUCT_TYPES) {
      const latest = entries
        .filter((e) => e.productType === pt)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))[0];
      rates[pt] = latest ? latest.ratePerKgPaise : null;
    }
    return rates;
  });

  readonly liveOrderPreview = computed(() => {
    const val = this.orderFormVal();
    const stockMap = this.ledger.stockBagsByProduct();
    const purchaseRates = this.latestPurchaseRateByProduct();
    const rawLines = val?.products ?? [];

    const lines: ProductLinePreview[] = PRODUCT_TYPES.map((pt, idx) => {
      const row = rawLines[idx];
      const stockBags = stockMap[pt] ?? 0;
      const purchaseRatePaise = purchaseRates[pt] ?? null;
      const rawBags = row?.bags;
      const isEmptyBags = rawBags === null || rawBags === undefined || (rawBags as unknown) === '';
      const parsedBags = isEmptyBags ? 0 : Number(rawBags);
      const invalidBags =
        !isEmptyBags &&
        (!Number.isFinite(parsedBags) || !Number.isInteger(parsedBags) || parsedBags < 0);
      const bags = !invalidBags && parsedBags > 0 ? parsedBags : 0;
      const isActive = bags > 0;
      const ratePaise = rupeesToPaise(row?.ratePerKgRupees);
      const missingRate = isActive && ratePaise <= 0;
      const exceedsStock = isActive && bags > stockBags;
      const totalPaise = isActive && ratePaise > 0 ? calculateBagTotalPaise(bags, ratePaise) : 0;

      return {
        productType: pt,
        bags,
        kg: bagsToKg(bags),
        ratePaise,
        purchaseRatePaise,
        totalPaise,
        stockBags,
        remainingBags: stockBags - bags,
        isActive,
        invalidBags,
        exceedsStock,
        missingRate,
      };
    });

    const activeProductCount = lines.filter((l) => l.isActive).length;
    const totalBags = lines.reduce((sum, l) => sum + l.bags, 0);
    const totalPaise = lines.reduce((sum, l) => sum + l.totalPaise, 0);
    const mode = val?.paymentMode ?? PaymentMode.PARTIAL_PAYMENT;
    const partialPaise = rupeesToPaise(val?.paidAmountRupees);
    const settlement = calculateSettlementAmounts(totalPaise, mode, partialPaise);

    return {
      lines,
      activeProductCount,
      totalBags,
      totalKg: bagsToKg(totalBags),
      totalPaise,
      paidPaise: settlement.paidAmountPaise,
      balancePaise: settlement.balanceDuePaise,
      remainingTotalStock: this.ledger.stockOnHandBags() - totalBags,
    };
  });

  private wasOpen = false;

  constructor() {
    effect(() => {
      const open = this.ledger.createOrderModalOpen();
      if (open && !this.wasOpen) {
        this.resetFormForNewOrder();
      }
      this.wasOpen = open;
    });
  }

  private createProductLineGroup(productType: ProductType): ProductOrderLineForm {
    return this.fb.group({
      productType: this.fb.nonNullable.control<ProductType>(productType),
      bags: this.fb.control<number | null>(null, [Validators.min(0)]),
      ratePerKgRupees: this.fb.control<number | null>(null, [Validators.min(0)]),
    });
  }

  private resetFormForNewOrder(): void {
    this.orderError.set(null);
    this.clientDropdownOpen.set(false);
    this.clientSearch.set('');
    this.orderForm.reset({
      date: getTodayIsoDate(),
      clientId: this.ledger.clients()[0]?.id ?? '',
      products: PRODUCT_TYPES.map((pt) => ({
        productType: pt,
        bags: null,
        ratePerKgRupees: null,
      })),
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountRupees: 0,
      notes: '',
    });
    this.orderForm.updateValueAndValidity();
  }

  private validateOrderForm(group: AbstractControl): ValidationErrors | null {
    const productsCtrl = group.get('products') as FormArray<ProductOrderLineForm> | null;
    const lines = productsCtrl ? productsCtrl.getRawValue() : [];
    const errors: ValidationErrors = {};

    let activeCount = 0;
    let grandTotalPaise = 0;
    const invalidBagsProducts: ProductType[] = [];
    const exceedsStockProducts: ProductType[] = [];
    const invalidRateProducts: ProductType[] = [];

    for (const line of lines) {
      const pt = line.productType;
      const rawBags = line.bags;
      const isEmptyBags = rawBags === null || rawBags === undefined || (rawBags as unknown) === '';
      if (isEmptyBags) {
        continue;
      }

      const numBags = Number(rawBags);
      if (!Number.isFinite(numBags) || !Number.isInteger(numBags) || numBags < 0) {
        invalidBagsProducts.push(pt);
        continue;
      }

      if (numBags === 0) {
        continue;
      }

      activeCount += 1;
      const available = this.ledger.getProductStockBags(pt);
      if (numBags > available) {
        exceedsStockProducts.push(pt);
      }

      const ratePaise = rupeesToPaise(line.ratePerKgRupees);
      if (ratePaise <= 0) {
        invalidRateProducts.push(pt);
      } else {
        grandTotalPaise += calculateBagTotalPaise(numBags, ratePaise);
      }
    }

    if (activeCount === 0 && invalidBagsProducts.length === 0) {
      errors['noProductsSelected'] = true;
    }
    if (invalidBagsProducts.length > 0) {
      errors['invalidBags'] = invalidBagsProducts;
    }
    if (exceedsStockProducts.length > 0) {
      errors['exceedsStock'] = exceedsStockProducts;
    }
    if (invalidRateProducts.length > 0) {
      errors['invalidRate'] = invalidRateProducts;
    }

    const mode = group.get('paymentMode')?.value;
    if (mode === PaymentMode.PARTIAL_PAYMENT) {
      const paidPaise = rupeesToPaise(group.get('paidAmountRupees')?.value);
      if (grandTotalPaise > 0 && paidPaise >= grandTotalPaise) {
        errors['partialExceedsTotal'] = true;
      }
    }

    return Object.keys(errors).length > 0 ? errors : null;
  }

  getProductStyle(pt: ProductType) {
    return productStyle(pt);
  }

  getSuggestedRatePlaceholder(pt: ProductType): string {
    const latestOrder = this.ledger
      .clientOrders()
      .filter((o) => o.productType === pt)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    return latestOrder ? paiseToRupees(latestOrder.ratePerKgPaise).toFixed(2) : '60.00';
  }

  toggleClientDropdown(): void {
    this.clientDropdownOpen.update((open) => !open);
    if (this.clientDropdownOpen()) {
      this.clientSearch.set('');
    }
  }

  selectClient(client: Party): void {
    this.orderForm.controls.clientId.setValue(client.id);
    this.clientDropdownOpen.set(false);
    this.clientSearch.set('');
  }

  openAddClientModal(): void {
    this.clientDropdownOpen.set(false);
    this.editingClient.set(null);
    this.showAddClientModal.set(true);
  }

  openEditClientModal(client: Party): void {
    this.clientDropdownOpen.set(false);
    this.editingClient.set(client);
    this.showAddClientModal.set(true);
  }

  closePartyModal(): void {
    this.showAddClientModal.set(false);
    this.editingClient.set(null);
  }

  onNewClientSaved(party: Party): void {
    this.showAddClientModal.set(false);
    this.editingClient.set(null);
    this.orderForm.controls.clientId.setValue(party.id);
    this.clientSearch.set('');
  }

  onClientDeleted(party: Party): void {
    this.showAddClientModal.set(false);
    this.editingClient.set(null);
    if (this.orderForm.controls.clientId.value === party.id) {
      this.orderForm.controls.clientId.setValue(this.ledger.clients()[0]?.id ?? '');
    }
    this.clientSearch.set('');
  }

  close(): void {
    this.clientDropdownOpen.set(false);
    this.ledger.closeCreateOrderModal();
  }

  submitOrder(): void {
    this.orderError.set(null);
    if (this.orderForm.invalid) {
      this.orderForm.markAllAsTouched();
      return;
    }

    const v = this.orderForm.getRawValue();
    const items = v.products
      .filter((line) => Number(line.bags) > 0)
      .map((line) => ({
        productType: line.productType,
        bags: Math.trunc(Number(line.bags)),
        ratePerKgPaise: rupeesToPaise(line.ratePerKgRupees),
      }));

    const res = this.ledger.addClientOrdersBatch({
      date: v.date!,
      clientId: v.clientId!,
      items,
      paymentMode: v.paymentMode!,
      paidAmountPaise: rupeesToPaise(v.paidAmountRupees),
      notes: v.notes ?? undefined,
    });

    if (!res.ok) {
      this.orderError.set(res.error ?? 'Unable to create order.');
      return;
    }

    this.close();
  }

  formatCurrency(paise: number): string {
    return formatInr(paise);
  }
}
