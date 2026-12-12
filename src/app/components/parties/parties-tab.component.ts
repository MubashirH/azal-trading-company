import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  Building2,
  Edit3,
  LucideAngularModule,
  PlusCircle,
  UserPlus,
  Users,
} from 'lucide-angular';
import { Party, PartyType } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import { formatInr, formatKg, formatMonthKey } from '../../utils/ledger-math.util';

@Component({
  selector: 'app-parties-tab',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, LucideAngularModule],
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 class="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Source & Client Directory
          </h1>
          <p class="text-sm text-slate-500">
            Manage the single Source and Client accounts, and review period balances, wastage kg,
            and source payable deductions.
          </p>
        </div>

        <div class="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs shadow-2xs sm:self-auto">
          <lucide-icon [img]="UsersIcon" class="h-4 w-4 text-indigo-600" />
          <span class="text-slate-600">
            1 Source • {{ ledger.clients().length }} Clients
          </span>
        </div>
      </div>

      <!-- Add / Edit Party Form -->
      <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
        <div class="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <div class="flex items-center gap-2">
            <lucide-icon
              [img]="editingPartyId() ? EditIcon : UserPlusIcon"
              class="h-4 w-4 text-indigo-600"
            />
            <h2 class="text-sm font-semibold text-slate-900">
              {{ editingPartyId() ? 'Edit Party Profile' : 'Add New Client Profile' }}
            </h2>
          </div>

          @if (editingPartyId()) {
            <button
              type="button"
              (click)="cancelEdit()"
              class="text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              Cancel Edit
            </button>
          }
        </div>

        <form [formGroup]="partyForm" (ngSubmit)="submitParty()" class="space-y-4">
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <!-- Name -->
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">Party Name</label>
              <input
                type="text"
                formControlName="name"
                placeholder="e.g. Cauvery Provisions"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
              @if (partyForm.controls.name.touched && partyForm.controls.name.invalid) {
                <p class="mt-1 text-xs text-rose-600">Party name is required.</p>
              }
            </div>

            <!-- Type (Locked to CLIENT when adding new since single source exists) -->
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">Role</label>
              <select
                formControlName="type"
                class="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700 focus:outline-none"
              >
                <option [value]="PartyType.CLIENT">CLIENT</option>
                @if (editingPartyType() === PartyType.SOURCE || !ledger.sourceParty()) {
                  <option [value]="PartyType.SOURCE">SOURCE (Single Source)</option>
                }
              </select>
            </div>

            <!-- Phone -->
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">Phone</label>
              <input
                type="text"
                formControlName="phone"
                placeholder="+91 98xxx xxxxx"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
            </div>

            <!-- Location -->
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">Location</label>
              <input
                type="text"
                formControlName="location"
                placeholder="Market / City"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
            </div>
          </div>

          <div class="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div class="flex-1">
              <label class="mb-1 block text-xs font-medium text-slate-700">Notes</label>
              <input
                type="text"
                formControlName="notes"
                placeholder="Settlement preference or delivery instructions"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              [disabled]="partyForm.invalid"
              class="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-45"
            >
              <lucide-icon [img]="editingPartyId() ? EditIcon : PlusCircleIcon" class="h-4 w-4" />
              {{ editingPartyId() ? 'Update Profile' : 'Add Client' }}
            </button>
          </div>

          @if (partyError()) {
            <p class="text-xs font-medium text-rose-600">{{ partyError() }}</p>
          }
        </form>
      </section>

      <!-- Parties & Balances Table -->
      <section class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        <div class="flex flex-col gap-1 border-b border-slate-200 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 class="text-sm font-semibold text-slate-900">Parties & Financial Breakdown</h2>
            <p class="text-xs text-slate-500">
              Scoped to
              {{ ledger.selectedMonth() === 'ALL' ? 'All Months' : formatMonth(ledger.selectedMonth()) }}
            </p>
          </div>
          <span class="text-xs text-slate-500">Single Source highlighted first</span>
        </div>

        <div class="overflow-x-auto">
          <table class="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
            <thead class="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
              <tr>
                <th class="px-4 py-3">Party</th>
                <th class="px-4 py-3">Role</th>
                <th class="px-4 py-3 text-right">Entries / Bags</th>
                <th class="px-4 py-3 text-right">Gross (₹)</th>
                <th class="px-4 py-3 text-right">Paid (₹)</th>
                <th class="px-4 py-3 text-right">Wastage</th>
                <th class="px-4 py-3 text-right">Deduction / Credit</th>
                <th class="px-4 py-3 text-right">Net Balance</th>
                <th class="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 bg-white">
              @for (row of ledger.partyLedgerSummaries(); track row.party.id) {
                <tr
                  class="transition hover:bg-slate-50/80"
                  [ngClass]="row.party.type === PartyType.SOURCE ? 'bg-indigo-50/25' : ''"
                >
                  <td class="px-4 py-3">
                    <div class="flex items-center gap-2">
                      @if (row.party.type === PartyType.SOURCE) {
                        <lucide-icon [img]="BuildingIcon" class="h-4 w-4 shrink-0 text-indigo-600" />
                      }
                      <div>
                        <p class="font-semibold text-slate-900">{{ row.party.name }}</p>
                        <p class="text-xs text-slate-400">
                          {{ row.party.location || '—' }}
                          @if (row.party.phone) {
                            • {{ row.party.phone }}
                          }
                        </p>
                      </div>
                    </div>
                  </td>
                  <td class="whitespace-nowrap px-4 py-3">
                    <span
                      class="inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ring-1"
                      [ngClass]="
                        row.party.type === PartyType.SOURCE
                          ? 'bg-indigo-50 text-indigo-700 ring-indigo-600/20'
                          : 'bg-slate-100 text-slate-700 ring-slate-600/15'
                      "
                    >
                      {{ row.party.type }}
                    </span>
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                    <span class="font-semibold text-slate-900">{{ row.totalBags }} bags</span>
                    <span class="block text-xs text-slate-400">
                      {{ row.entryCount }} entry • {{ row.totalKg | number }} kg
                    </span>
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right font-medium text-slate-900 tabular-nums">
                    {{ formatCurrency(row.grossAmountPaise) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right text-emerald-700 tabular-nums">
                    {{ formatCurrency(row.paidAmountPaise) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right text-slate-700 tabular-nums">
                    {{ formatWeight(row.wastageGrams) }}
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                    @if (row.party.type === PartyType.SOURCE) {
                      <span class="font-medium text-emerald-700">
                        -{{ formatCurrency(row.wastageDeductionPaise) }}
                      </span>
                      <span class="block text-[11px] text-slate-400">Wastage deducted</span>
                    } @else if (row.overpaymentCreditPaise > 0) {
                      <span class="font-semibold text-rose-600">
                        +{{ formatCurrency(row.overpaymentCreditPaise) }}
                      </span>
                      <span class="block text-[11px] text-rose-500">Order credit</span>
                    } @else {
                      <span class="text-slate-400">—</span>
                    }
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right font-bold tabular-nums">
                    @if (row.party.type === PartyType.SOURCE) {
                      <span class="text-indigo-700">
                        {{ formatCurrency(row.netSourcePayablePaise) }}
                      </span>
                      <span class="block text-[11px] font-normal text-slate-400">
                        Net Payable
                      </span>
                    } @else if (row.balanceDuePaise > 0) {
                      <span class="text-amber-700">{{ formatCurrency(row.balanceDuePaise) }}</span>
                      <span class="block text-[11px] font-normal text-slate-400">Receivable</span>
                    } @else {
                      <span class="text-emerald-700">₹0.00</span>
                    }
                  </td>
                  <td class="whitespace-nowrap px-4 py-3 text-right">
                    <button
                      type="button"
                      (click)="startEdit(row.party)"
                      class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                    >
                      <lucide-icon [img]="EditIcon" class="h-3.5 w-3.5 text-indigo-600" />
                      Edit
                    </button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
})
export class PartiesTabComponent {
  readonly ledger = inject(MockLedgerService);
  private readonly fb = inject(FormBuilder);

  readonly PartyType = PartyType;

  readonly UsersIcon = Users;
  readonly UserPlusIcon = UserPlus;
  readonly PlusCircleIcon = PlusCircle;
  readonly EditIcon = Edit3;
  readonly BuildingIcon = Building2;

  readonly editingPartyId = signal<string | null>(null);
  readonly editingPartyType = signal<PartyType | null>(null);
  readonly partyError = signal<string | null>(null);

  readonly partyForm = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    type: [PartyType.CLIENT as PartyType, Validators.required],
    phone: [''],
    location: [''],
    notes: [''],
  });

  startEdit(party: Party): void {
    this.partyError.set(null);
    this.editingPartyId.set(party.id);
    this.editingPartyType.set(party.type);
    this.partyForm.reset({
      name: party.name,
      type: party.type,
      phone: party.phone ?? '',
      location: party.location ?? '',
      notes: party.notes ?? '',
    });
    this.partyForm.controls.type.disable();
  }

  cancelEdit(): void {
    this.editingPartyId.set(null);
    this.editingPartyType.set(null);
    this.partyForm.controls.type.enable();
    this.partyForm.reset({
      name: '',
      type: PartyType.CLIENT,
      phone: '',
      location: '',
      notes: '',
    });
  }

  submitParty(): void {
    this.partyError.set(null);
    if (this.partyForm.invalid) {
      this.partyForm.markAllAsTouched();
      return;
    }

    const v = this.partyForm.getRawValue();
    const res = this.ledger.saveParty({
      id: this.editingPartyId() ?? undefined,
      name: v.name!,
      type: v.type!,
      phone: v.phone ?? undefined,
      location: v.location ?? undefined,
      notes: v.notes ?? undefined,
    });

    if (!res.ok) {
      this.partyError.set(res.error ?? 'Failed to save party.');
      return;
    }

    this.cancelEdit();
  }

  formatCurrency(paise: number): string {
    return formatInr(paise);
  }

  formatWeight(grams: number): string {
    return formatKg(grams);
  }

  formatMonth(monthKey: string): string {
    return formatMonthKey(monthKey);
  }
}
