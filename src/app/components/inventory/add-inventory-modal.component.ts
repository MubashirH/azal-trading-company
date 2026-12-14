import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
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
  calculateSettlementAmounts,
  formatInr,
  getTodayIsoDate,
  rupeesToPaise,
} from '../../utils/ledger-math.util';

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
          class="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6"
        >
          <div class="flex items-start justify-between border-b border-slate-100 pb-3">
            <div class="flex items-center gap-2">
              <lucide-icon [img]="PackagePlusIcon" class="h-4 w-4 text-indigo-600" />
              <div>
                <h3 class="text-base font-semibold text-slate-900">
                  Add 25 kg Bag Inventory Entry
                </h3>
                <p class="text-xs text-slate-500">
                  Batch from {{ ledger.sourceParty()?.name ?? 'Single Source' }} at per-kg rate (1
                  bag = {{ BAG_WEIGHT_KG }} kg)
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
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <!-- Date (Defaults to Today) -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Purchase Date</label>
                <input
                  type="date"
                  formControlName="date"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>

              <!-- Product Type -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Product Type</label>
                <select
                  formControlName="productType"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                >
                  @for (pt of PRODUCT_TYPES; track pt) {
                    <option [value]="pt">{{ pt }}</option>
                  }
                </select>
              </div>

              <!-- Bags -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">
                  Quantity (25 kg Bags)
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  formControlName="bags"
                  placeholder="e.g. 20"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
                @if (bagsControl.touched && bagsControl.invalid) {
                  <p class="mt-1 text-xs text-rose-600">Enter an integer ≥ 1 bag.</p>
                }
              </div>

              <!-- Rate per Kg -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Rate (₹ per kg)</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  formControlName="ratePerKgRupees"
                  placeholder="e.g. 52.00"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
                @if (rateControl.touched && rateControl.invalid) {
                  <p class="mt-1 text-xs text-rose-600">Enter rate/kg &gt; ₹0.</p>
                }
              </div>

              <!-- Settlement Mode (Defaults to PARTIAL_PAYMENT) -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Settlement Mode</label>
                <select
                  formControlName="paymentMode"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                >
                  <option [value]="PaymentMode.PARTIAL_PAYMENT">PARTIAL_PAYMENT</option>
                  <option [value]="PaymentMode.FULL_PAYMENT">FULL_PAYMENT</option>
                </select>
              </div>

              @if (formValue()?.paymentMode === PaymentMode.PARTIAL_PAYMENT) {
                <div>
                  <label class="mb-1 block text-xs font-medium text-slate-700">
                    Initial Paid Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    formControlName="paidAmountRupees"
                    placeholder="Must be less than total"
                    class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                  />
                  @if (inventoryForm.hasError('partialExceedsTotal')) {
                    <p class="mt-1 text-xs text-rose-600">
                      Partial payment must be strictly less than total ({{
                        formatCurrency(livePreview().totalPaise)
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
                placeholder="Lot number, transport memo, or batch note"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
            </div>

            <!-- Live Calculation Preview -->
            <div
              class="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs sm:grid-cols-4"
            >
              <div>
                <span class="block text-slate-500">Weight Eqv</span>
                <span class="mt-0.5 block font-semibold text-slate-900 tabular-nums">
                  {{ livePreview().bags }} × {{ BAG_WEIGHT_KG }} = {{ livePreview().kg | number }} kg
                </span>
              </div>
              <div>
                <span class="block text-slate-500">Total Amount</span>
                <span class="mt-0.5 block font-bold text-slate-900 tabular-nums">
                  {{ formatCurrency(livePreview().totalPaise) }}
                </span>
              </div>
              <div>
                <span class="block text-slate-500">Paid Now</span>
                <span class="mt-0.5 block font-semibold text-emerald-700 tabular-nums">
                  {{ formatCurrency(livePreview().paidPaise) }}
                </span>
              </div>
              <div>
                <span class="block text-slate-500">Balance Due</span>
                <span
                  class="mt-0.5 block font-semibold tabular-nums"
                  [ngClass]="livePreview().balancePaise > 0 ? 'text-amber-700' : 'text-slate-600'"
                >
                  {{ formatCurrency(livePreview().balancePaise) }}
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
                Save Inventory Entry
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

  readonly PaymentMode = PaymentMode;
  readonly PRODUCT_TYPES = PRODUCT_TYPES;
  readonly BAG_WEIGHT_KG = BAG_WEIGHT_KG;
  readonly PackagePlusIcon = PackagePlus;
  readonly XIcon = X;

  readonly formError = signal<string | null>(null);

  readonly inventoryForm = this.fb.group(
    {
      date: [getTodayIsoDate(), Validators.required],
      productType: [ProductType.RASI as ProductType, Validators.required],
      bags: [10, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]],
      ratePerKgRupees: [52, [Validators.required, Validators.min(0.01)]],
      paymentMode: [PaymentMode.PARTIAL_PAYMENT as PaymentMode, Validators.required],
      paidAmountRupees: [0, [Validators.min(0)]],
      notes: [''],
    },
    { validators: [this.validatePartialPayment] },
  );

  readonly formValue = toSignal(this.inventoryForm.valueChanges, {
    initialValue: this.inventoryForm.getRawValue(),
  });

  readonly livePreview = computed(() => {
    const val = this.formValue();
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

  get bagsControl() {
    return this.inventoryForm.controls.bags;
  }

  get rateControl() {
    return this.inventoryForm.controls.ratePerKgRupees;
  }

  private resetForm(): void {
    this.formError.set(null);
    this.inventoryForm.reset({
      date: getTodayIsoDate(),
      productType: ProductType.RASI,
      bags: 10,
      ratePerKgRupees: 52,
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountRupees: 0,
      notes: '',
    });
  }

  private validatePartialPayment(group: AbstractControl): ValidationErrors | null {
    const mode = group.get('paymentMode')?.value;
    if (mode !== PaymentMode.PARTIAL_PAYMENT) {
      return null;
    }
    const bags = Math.max(0, Math.trunc(Number(group.get('bags')?.value) || 0));
    const ratePaise = rupeesToPaise(group.get('ratePerKgRupees')?.value);
    const totalPaise = calculateBagTotalPaise(bags, ratePaise);
    const paidPaise = rupeesToPaise(group.get('paidAmountRupees')?.value);

    if (totalPaise > 0 && paidPaise >= totalPaise) {
      return { partialExceedsTotal: true };
    }
    return null;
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
    const sourceId = this.ledger.sourceParty()?.id ?? 'src-1';
    const result = this.ledger.addInventoryEntry({
      date: v.date!,
      sourceId,
      productType: v.productType!,
      bags: Number(v.bags),
      ratePerKgPaise: rupeesToPaise(v.ratePerKgRupees),
      paymentMode: v.paymentMode!,
      paidAmountPaise: rupeesToPaise(v.paidAmountRupees),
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
