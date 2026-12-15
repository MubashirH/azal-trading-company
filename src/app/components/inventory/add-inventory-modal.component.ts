import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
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
import { LucideAngularModule, PackagePlus, X } from 'lucide-angular';
import { KeepFocusedVisibleDirective } from '../../directives/keep-focused-visible.directive';
import { PRODUCT_TYPES, PaymentMode, ProductType } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import {
  BAG_WEIGHT_KG,
  bagsToKg,
  calculateBagTotalPaise,
  formatInr,
  getTodayIsoDate,
  paiseToRupees,
  rupeesToPaise,
} from '../../utils/ledger-math.util';
import { productStyle } from '../../utils/product-style.util';

export type ProductInventoryLineForm = FormGroup<{
  productType: FormControl<ProductType>;
  bags: FormControl<number | null>;
  ratePerKgRupees: FormControl<number | null>;
}>;

interface InventoryLinePreview {
  productType: ProductType;
  bags: number;
  kg: number;
  ratePaise: number;
  totalPaise: number;
  stockBags: number;
  isActive: boolean;
  invalidBags: boolean;
  missingRate: boolean;
}

@Component({
  selector: 'app-add-inventory-modal',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, LucideAngularModule, KeepFocusedVisibleDirective],
  template: `
    @if (ledger.addInventoryModalOpen()) {
      <div
        appKeepFocusedVisible
        class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4"
      >
        <div
          class="max-h-[90dvh] w-full max-w-2xl overflow-x-hidden overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6"
        >
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div class="flex items-center gap-2">
              <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <lucide-icon [img]="PackagePlusIcon" class="h-4 w-4" />
              </div>
              <div>
                <h3 class="text-base font-semibold text-slate-900">
                  Add 25 kg Bag Inventory Entry
                </h3>
                <p class="text-xs text-slate-500">
                  Enter bags &amp; purchase rate per kg (1 bag = {{ BAG_WEIGHT_KG }} kg)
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

          <form [formGroup]="inventoryForm" (ngSubmit)="submitInventory()" class="mt-4 space-y-4">
            <!-- Purchase Date & Notes -->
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
                  placeholder="Lot number, transport memo, or batch note"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>
            </div>

            <!-- Per-Product Bags & Purchase Rate Inputs -->
            <div formArrayName="products" class="space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <label class="text-xs font-semibold text-slate-800">
                  Products — Bags &amp; Rate (₹ per kg)
                </label>
                @if (livePreview().activeProductCount > 0) {
                  <span
                    class="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 tabular-nums"
                  >
                    {{ livePreview().activeProductCount }}
                    {{ livePreview().activeProductCount === 1 ? 'product' : 'products' }}
                    · {{ livePreview().totalBags }}
                    {{ livePreview().totalBags === 1 ? 'bag' : 'bags' }}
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
                  @let preview = livePreview().lines[i];
                  <div
                    [formGroupName]="i"
                    [attr.data-inventory-product-row]="pt"
                    class="rounded-xl border p-3 transition"
                    [ngClass]="
                      preview.invalidBags || preview.missingRate
                        ? 'border-rose-300 bg-rose-50/40'
                        : preview.isActive
                          ? 'border-blue-300 bg-blue-50/40 shadow-2xs'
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
                          <p class="truncate text-xs font-semibold text-slate-900">{{ pt }}</p>
                          <p class="text-[11px] text-slate-500 tabular-nums">
                            {{ preview.stockBags }} {{ preview.stockBags === 1 ? 'bag' : 'bags' }} on hand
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
                          [attr.for]="'inv-bags-' + i"
                          class="mb-1 block text-[11px] font-medium text-slate-600"
                        >
                          Bags
                        </label>
                        <input
                          [id]="'inv-bags-' + i"
                          type="number"
                          min="0"
                          step="1"
                          inputmode="numeric"
                          placeholder="0"
                          formControlName="bags"
                          [attr.aria-label]="pt + ' inventory bags'"
                          class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          [attr.for]="'inv-rate-' + i"
                          class="mb-1 block text-[11px] font-medium text-slate-600"
                        >
                          Rate (₹/kg)
                        </label>
                        <input
                          [id]="'inv-rate-' + i"
                          type="number"
                          min="0.01"
                          step="0.01"
                          inputmode="decimal"
                          [placeholder]="getSuggestedRatePlaceholder(pt)"
                          formControlName="ratePerKgRupees"
                          [attr.aria-label]="pt + ' inventory rate per kg'"
                          class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                        />
                      </div>
                    </div>

                    <!-- Inline Product Validation -->
                    @if (preview.invalidBags) {
                      <p class="mt-1.5 text-[11px] font-medium text-rose-600">
                        Enter a whole number of bags (0 or more).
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

            <!-- Live Combined Calculation Preview -->
            <div
              class="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs"
            >
              <div>
                <span class="block text-slate-500">Batch Weight</span>
                <span class="mt-0.5 block font-semibold text-slate-900 tabular-nums">
                  {{ livePreview().totalBags }} bags ({{ livePreview().totalKg | number }} kg)
                </span>
              </div>
              <div class="text-right">
                <span class="block text-slate-500">Grand Total</span>
                <span class="mt-0.5 block text-sm font-bold text-slate-900 tabular-nums">
                  {{ formatCurrency(livePreview().totalPaise) }}
                </span>
              </div>
            </div>

            @if (formError()) {
              <p class="text-xs font-medium text-rose-600">{{ formError() }}</p>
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
                [disabled]="inventoryForm.invalid"
                class="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <lucide-icon [img]="PackagePlusIcon" class="h-4 w-4" />
                @if (livePreview().activeProductCount > 1) {
                  Save Inventory ({{ livePreview().activeProductCount }} Products)
                } @else {
                  Save Inventory Entry
                }
              </button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
})
export class AddInventoryModalComponent {
  readonly ledger = inject(MockLedgerService);
  private readonly fb = inject(FormBuilder);

  readonly PRODUCT_TYPES = PRODUCT_TYPES;
  readonly BAG_WEIGHT_KG = BAG_WEIGHT_KG;
  readonly PackagePlusIcon = PackagePlus;
  readonly XIcon = X;

  readonly formError = signal<string | null>(null);

  readonly inventoryForm = this.fb.group(
    {
      date: [getTodayIsoDate(), Validators.required],
      products: this.fb.array<ProductInventoryLineForm>(
        PRODUCT_TYPES.map((pt) => this.createProductLineGroup(pt)),
      ),
      notes: [''],
    },
    { validators: [(g) => this.validateInventoryForm(g)] },
  );

  readonly formValue = toSignal(this.inventoryForm.valueChanges, {
    initialValue: this.inventoryForm.getRawValue(),
  });

  get productLineControls(): ProductInventoryLineForm[] {
    return this.inventoryForm.controls.products.controls;
  }

  getProductLineControl(productType: ProductType): ProductInventoryLineForm {
    const idx = PRODUCT_TYPES.indexOf(productType);
    return this.inventoryForm.controls.products.at(idx >= 0 ? idx : 0);
  }

  readonly livePreview = computed(() => {
    const val = this.formValue();
    const stockMap = this.ledger.stockBagsByProduct();
    const rawLines = val?.products ?? [];

    const lines: InventoryLinePreview[] = PRODUCT_TYPES.map((pt, idx) => {
      const row = rawLines[idx];
      const stockBags = stockMap[pt] ?? 0;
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
      const totalPaise = isActive && ratePaise > 0 ? calculateBagTotalPaise(bags, ratePaise) : 0;

      return {
        productType: pt,
        bags,
        kg: bagsToKg(bags),
        ratePaise,
        totalPaise,
        stockBags,
        isActive,
        invalidBags,
        missingRate,
      };
    });

    const activeProductCount = lines.filter((l) => l.isActive).length;
    const totalBags = lines.reduce((sum, l) => sum + l.bags, 0);
    const totalPaise = lines.reduce((sum, l) => sum + l.totalPaise, 0);

    return {
      lines,
      activeProductCount,
      totalBags,
      totalKg: bagsToKg(totalBags),
      totalPaise,
    };
  });

  private wasOpen = false;

  constructor() {
    effect(() => {
      const open = this.ledger.addInventoryModalOpen();
      if (open && !this.wasOpen) {
        this.resetForm();
      }
      this.wasOpen = open;
    });
  }

  private createProductLineGroup(productType: ProductType): ProductInventoryLineForm {
    return this.fb.group({
      productType: this.fb.nonNullable.control<ProductType>(productType),
      bags: this.fb.control<number | null>(null, [Validators.min(0)]),
      ratePerKgRupees: this.fb.control<number | null>(null, [Validators.min(0)]),
    });
  }

  private resetForm(): void {
    this.formError.set(null);
    this.inventoryForm.reset({
      date: getTodayIsoDate(),
      products: PRODUCT_TYPES.map((pt) => ({
        productType: pt,
        bags: null,
        ratePerKgRupees: null,
      })),
      notes: '',
    });
    this.inventoryForm.updateValueAndValidity();
  }

  private validateInventoryForm(group: AbstractControl): ValidationErrors | null {
    const productsCtrl = group.get('products') as FormArray<ProductInventoryLineForm> | null;
    const lines = productsCtrl ? productsCtrl.getRawValue() : [];
    const errors: ValidationErrors = {};

    let activeCount = 0;
    const invalidBagsProducts: ProductType[] = [];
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
    if (invalidRateProducts.length > 0) {
      errors['invalidRate'] = invalidRateProducts;
    }

    return Object.keys(errors).length > 0 ? errors : null;
  }

  getProductStyle(pt: ProductType) {
    return productStyle(pt);
  }

  getSuggestedRatePlaceholder(pt: ProductType): string {
    const latestEntry = this.ledger
      .inventoryEntries()
      .filter((e) => e.productType === pt)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    return latestEntry ? paiseToRupees(latestEntry.ratePerKgPaise).toFixed(2) : '52.00';
  }

  close(): void {
    this.ledger.closeAddInventoryModal();
  }

  submitInventory(): void {
    this.formError.set(null);
    if (this.inventoryForm.invalid) {
      this.inventoryForm.markAllAsTouched();
      return;
    }

    const v = this.inventoryForm.getRawValue();
    const items = v.products
      .filter((line) => Number(line.bags) > 0)
      .map((line) => ({
        productType: line.productType,
        bags: Math.trunc(Number(line.bags)),
        ratePerKgPaise: rupeesToPaise(line.ratePerKgRupees),
      }));

    const sourceId = this.ledger.sourceParty()?.id ?? 'src-1';
    const result = this.ledger.addInventoryEntriesBatch({
      date: v.date!,
      sourceId,
      items,
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountPaise: 0,
      notes: v.notes ?? undefined,
    });

    if (!result.ok) {
      this.formError.set(result.error ?? 'Failed to add inventory entry.');
      return;
    }

    this.close();
  }

  formatCurrency(paise: number): string {
    return formatInr(paise);
  }
}
