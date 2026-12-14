import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import {
  Check,
  ChevronDown,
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
  rupeesToPaise,
} from '../../utils/ledger-math.util';
import { PartyFormModalComponent } from '../parties/party-form-modal.component';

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
          class="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6"
        >
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div class="flex items-center gap-2">
              <lucide-icon [img]="ShoppingCartIcon" class="h-4 w-4 text-indigo-600" />
              <div>
                <h3 class="text-base font-semibold text-slate-900">
                  Create Client Order (25 kg Bags)
                </h3>
                <p class="text-xs text-slate-500">
                  Available Stock: {{ ledger.stockOnHandBags() }} bags ({{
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
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <!-- Date (Defaults to Today) -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Order Date</label>
                <input
                  type="date"
                  formControlName="date"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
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
                        <button
                          type="button"
                          (click)="selectClient(client)"
                          class="flex w-full items-center justify-between px-3 py-2 text-left text-xs transition hover:bg-slate-50"
                          [ngClass]="
                            orderFormVal()?.clientId === client.id
                              ? 'bg-slate-50 font-semibold text-indigo-700'
                              : 'text-slate-700'
                          "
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
                            <lucide-icon [img]="CheckIcon" class="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                          }
                        </button>
                      } @empty {
                        <p class="px-3 py-3 text-center text-xs text-slate-400">
                          No matching clients. Use "+ Add New Client" above.
                        </p>
                      }
                    </div>
                  </div>
                }
              </div>

              <!-- Product Type -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Product Type</label>
                <select
                  formControlName="productType"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                >
                  @for (pt of PRODUCT_TYPES; track pt) {
                    <option [value]="pt">
                      {{ pt }} ({{ ledger.getProductStockBags(pt) }} bags)
                    </option>
                  }
                </select>
              </div>

              <!-- Bags -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">
                  Bags (max {{ selectedProductStock() }})
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  formControlName="bags"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
                @if (orderForm.hasError('exceedsStock')) {
                  <p class="mt-1 text-xs text-rose-600">
                    Only {{ selectedProductStock() }} {{ orderFormVal()?.productType }} bags available in stock.
                  </p>
                }
              </div>

              <!-- Rate per kg -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Rate (₹ per kg)</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  formControlName="ratePerKgRupees"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>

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

            <!-- Live Calculation Preview -->
            <div
              class="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs sm:grid-cols-5"
            >
              <div>
                <span class="block text-slate-500">Order Weight</span>
                <span class="mt-0.5 block font-semibold text-slate-900 tabular-nums">
                  {{ liveOrderPreview().kg | number }} kg
                </span>
              </div>
              <div>
                <span class="block text-slate-500">Total</span>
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
                  {{ liveOrderPreview().remainingStock }} bags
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
                Create Client Order
              </button>
            </div>
          </form>
        </div>
      </div>
    }

    <!-- Nested Add New Client Modal -->
    <app-party-form-modal
      [isOpen]="showAddClientModal()"
      [editingParty]="null"
      (closed)="showAddClientModal.set(false)"
      (saved)="onNewClientSaved($event)"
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
  readonly SearchIcon = Search;
  readonly UserPlusIcon = UserPlus;
  readonly CheckIcon = Check;
  readonly XIcon = X;

  readonly orderError = signal<string | null>(null);
  readonly clientDropdownOpen = signal<boolean>(false);
  readonly clientSearch = signal<string>('');
  readonly showAddClientModal = signal<boolean>(false);

  readonly orderForm = this.fb.group(
    {
      date: [getTodayIsoDate(), Validators.required],
      clientId: ['cli-1', Validators.required],
      productType: [ProductType.RASI as ProductType, Validators.required],
      bags: [4, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]],
      ratePerKgRupees: [60, [Validators.required, Validators.min(0.01)]],
      paymentMode: [PaymentMode.PARTIAL_PAYMENT as PaymentMode, Validators.required],
      paidAmountRupees: [0, [Validators.min(0)]],
      notes: [''],
    },
    { validators: [(g) => this.validateOrderForm(g)] },
  );

  readonly orderFormVal = toSignal(this.orderForm.valueChanges, {
    initialValue: this.orderForm.getRawValue(),
  });

  readonly selectedProductStock = computed<number>(() => {
    const pt = this.orderFormVal()?.productType ?? ProductType.RASI;
    return this.ledger.getProductStockBags(pt);
  });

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

  readonly liveOrderPreview = computed(() => {
    const val = this.orderFormVal();
    const bags = Math.max(0, Math.trunc(Number(val?.bags) || 0));
    const ratePaise = rupeesToPaise(val?.ratePerKgRupees);
    const totalPaise = calculateBagTotalPaise(bags, ratePaise);
    const mode = val?.paymentMode ?? PaymentMode.PARTIAL_PAYMENT;
    const partialPaise = rupeesToPaise(val?.paidAmountRupees);
    const settlement = calculateSettlementAmounts(totalPaise, mode, partialPaise);

    return {
      bags,
      kg: bagsToKg(bags),
      totalPaise,
      paidPaise: settlement.paidAmountPaise,
      balancePaise: settlement.balanceDuePaise,
      remainingStock: this.selectedProductStock() - bags,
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

  private resetFormForNewOrder(): void {
    this.orderError.set(null);
    this.clientDropdownOpen.set(false);
    this.clientSearch.set('');
    const defaultProduct = ProductType.RASI;
    const stock = Math.max(1, this.ledger.getProductStockBags(defaultProduct));
    this.orderForm.reset({
      date: getTodayIsoDate(),
      clientId: this.ledger.clients()[0]?.id ?? '',
      productType: defaultProduct,
      bags: Math.min(4, stock),
      ratePerKgRupees: 60,
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountRupees: 0,
      notes: '',
    });
  }

  private validateOrderForm(group: AbstractControl): ValidationErrors | null {
    const bags = Math.max(0, Math.trunc(Number(group.get('bags')?.value) || 0));
    const pt = (group.get('productType')?.value as ProductType) ?? ProductType.RASI;
    const errors: ValidationErrors = {};

    if (bags > this.ledger.getProductStockBags(pt)) {
      errors['exceedsStock'] = true;
    }

    const mode = group.get('paymentMode')?.value;
    if (mode === PaymentMode.PARTIAL_PAYMENT) {
      const ratePaise = rupeesToPaise(group.get('ratePerKgRupees')?.value);
      const totalPaise = calculateBagTotalPaise(bags, ratePaise);
      const paidPaise = rupeesToPaise(group.get('paidAmountRupees')?.value);
      if (totalPaise > 0 && paidPaise >= totalPaise) {
        errors['partialExceedsTotal'] = true;
      }
    }

    return Object.keys(errors).length > 0 ? errors : null;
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
    this.showAddClientModal.set(true);
  }

  onNewClientSaved(party: Party): void {
    this.showAddClientModal.set(false);
    this.orderForm.controls.clientId.setValue(party.id);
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
    const res = this.ledger.addClientOrder({
      date: v.date!,
      clientId: v.clientId!,
      productType: v.productType!,
      bags: Number(v.bags),
      ratePerKgPaise: rupeesToPaise(v.ratePerKgRupees),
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
