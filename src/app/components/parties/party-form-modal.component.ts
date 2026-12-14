import { CommonModule } from '@angular/common';
import { Component, effect, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Edit3, LucideAngularModule, PlusCircle, UserPlus, X } from 'lucide-angular';
import { KeepFocusedVisibleDirective } from '../../directives/keep-focused-visible.directive';
import { Party, PartyType } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';

@Component({
  selector: 'app-party-form-modal',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, LucideAngularModule, KeepFocusedVisibleDirective],
  template: `
    @if (isOpen()) {
      <div
        appKeepFocusedVisible
        class="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4"
      >
        <section
          class="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6"
        >
          <div class="mb-4 flex items-start justify-between border-b border-slate-100 pb-3">
            <div class="flex items-center gap-2">
              <lucide-icon
                [img]="editingParty() ? EditIcon : UserPlusIcon"
                class="h-4 w-4 text-indigo-600"
              />
              <h2 class="text-base font-semibold text-slate-900">
                {{ editingParty() ? 'Edit Party Profile' : 'Add New Client Profile' }}
              </h2>
            </div>
            <button
              type="button"
              (click)="close()"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <lucide-icon [img]="XIcon" class="h-5 w-5" />
            </button>
          </div>

          <form [formGroup]="partyForm" (ngSubmit)="submitParty()" class="space-y-4">
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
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

              <!-- Role -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Role</label>
                <select
                  formControlName="type"
                  class="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700 focus:outline-none"
                >
                  <option [value]="PartyType.CLIENT">CLIENT</option>
                  @if (editingParty()?.type === PartyType.SOURCE || !ledger.sourceParty()) {
                    <option [value]="PartyType.SOURCE">SOURCE (Single Source)</option>
                  }
                </select>
              </div>

              <!-- Phone -->
              <div>
                <label class="mb-1 block text-xs font-medium text-slate-700">Phone</label>
                <input
                  type="tel"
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

            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">Notes</label>
              <input
                type="text"
                formControlName="notes"
                placeholder="Settlement preference or delivery instructions"
                class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
            </div>

            @if (partyError()) {
              <p class="text-xs font-medium text-rose-600">{{ partyError() }}</p>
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
                [disabled]="partyForm.invalid"
                class="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-45 sm:text-sm"
              >
                <lucide-icon [img]="editingParty() ? EditIcon : PlusCircleIcon" class="h-4 w-4" />
                {{ editingParty() ? 'Update Profile' : 'Save Client' }}
              </button>
            </div>
          </form>
        </section>
      </div>
    }
  `,
})
export class PartyFormModalComponent {
  readonly ledger = inject(MockLedgerService);
  private readonly fb = inject(FormBuilder);

  readonly isOpen = input<boolean>(false);
  readonly editingParty = input<Party | null>(null);

  readonly closed = output<void>();
  readonly saved = output<Party>();

  readonly PartyType = PartyType;
  readonly UserPlusIcon = UserPlus;
  readonly PlusCircleIcon = PlusCircle;
  readonly EditIcon = Edit3;
  readonly XIcon = X;

  readonly partyError = signal<string | null>(null);

  readonly partyForm = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    type: [PartyType.CLIENT as PartyType, Validators.required],
    phone: [''],
    location: [''],
    notes: [''],
  });

  constructor() {
    effect(() => {
      if (!this.isOpen()) {
        return;
      }

      this.partyError.set(null);
      const party = this.editingParty();
      if (party) {
        this.partyForm.reset({
          name: party.name,
          type: party.type,
          phone: party.phone ?? '',
          location: party.location ?? '',
          notes: party.notes ?? '',
        });
        this.partyForm.controls.type.disable();
      } else {
        this.partyForm.controls.type.enable();
        this.partyForm.reset({
          name: '',
          type: PartyType.CLIENT,
          phone: '',
          location: '',
          notes: '',
        });
      }
    });
  }

  close(): void {
    this.closed.emit();
  }

  submitParty(): void {
    this.partyError.set(null);
    if (this.partyForm.invalid) {
      this.partyForm.markAllAsTouched();
      return;
    }

    const v = this.partyForm.getRawValue();
    const res = this.ledger.saveParty({
      id: this.editingParty()?.id,
      name: v.name!,
      type: v.type!,
      phone: v.phone ?? undefined,
      location: v.location ?? undefined,
      notes: v.notes ?? undefined,
    });

    if (!res.ok || !res.data) {
      this.partyError.set(res.error ?? 'Failed to save party.');
      return;
    }

    this.saved.emit(res.data);
  }
}
