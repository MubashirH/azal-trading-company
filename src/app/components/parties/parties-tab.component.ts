import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import {
  Building2,
  Edit3,
  LucideAngularModule,
  UserPlus,
  Users,
} from 'lucide-angular';
import { Party, PartyType } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import { formatInr, formatKg, formatMonthKey } from '../../utils/ledger-math.util';
import { PartyFormModalComponent } from './party-form-modal.component';

@Component({
  selector: 'app-parties-tab',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, PartyFormModalComponent],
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

        <div class="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <button
            type="button"
            (click)="openAddPartyModal()"
            class="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-slate-800 sm:text-sm"
          >
            <lucide-icon [img]="UserPlusIcon" class="h-4 w-4" />
            Add Client
          </button>
          <div class="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs shadow-2xs">
            <lucide-icon [img]="UsersIcon" class="h-4 w-4 text-indigo-600" />
            <span class="text-slate-600">
              1 Source • {{ ledger.clients().length }} Clients
            </span>
          </div>
        </div>
      </div>

      <!-- Add / Edit Party Modal -->
      <app-party-form-modal
        [isOpen]="showPartyModal()"
        [editingParty]="editingParty()"
        (closed)="cancelEdit()"
        (saved)="cancelEdit()"
      />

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
                  class="transition hover:bg-slate-100/70"
                  [ngClass]="
                    row.party.type === PartyType.SOURCE
                      ? 'bg-indigo-50/35'
                      : 'odd:bg-white even:bg-slate-50/75'
                  "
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

  readonly PartyType = PartyType;
  readonly UsersIcon = Users;
  readonly UserPlusIcon = UserPlus;
  readonly EditIcon = Edit3;
  readonly BuildingIcon = Building2;

  readonly editingParty = signal<Party | null>(null);
  readonly showPartyModal = signal(false);

  openAddPartyModal(): void {
    this.editingParty.set(null);
    this.showPartyModal.set(true);
  }

  startEdit(party: Party): void {
    this.editingParty.set(party);
    this.showPartyModal.set(true);
  }

  cancelEdit(): void {
    this.editingParty.set(null);
    this.showPartyModal.set(false);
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
