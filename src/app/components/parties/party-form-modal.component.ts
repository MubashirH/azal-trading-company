import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  Check,
  ChevronDown,
  Edit3,
  LucideAngularModule,
  MapPin,
  PlusCircle,
  Search,
  UserPlus,
  X,
} from 'lucide-angular';
import { KeepFocusedVisibleDirective } from '../../directives/keep-focused-visible.directive';
import { Party, PartyType } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';

export const CLIENT_LOCATIONS: readonly string[] = [
  'Yeshwantpura',
  'Nelamangala',
  'Old Tarak Pete (OT Pete)',
  'Anti Pete',
];

@Component({
  selector: 'app-party-form-modal',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    LucideAngularModule,
    KeepFocusedVisibleDirective,
  ],
  template: `
    @if (isOpen()) {
      <div
        appKeepFocusedVisible
        class="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4"
      >
        <section
          class="max-h-[90dvh] w-full max-w-2xl overflow-x-hidden overflow-y-auto rounded-t-2xl bg-white p-5 pb-7 shadow-xl sm:rounded-2xl sm:p-6"
        >
          <div class="mb-4 flex items-start justify-between border-b border-slate-100 pb-3">
            <div class="flex items-center gap-2">
              <lucide-icon
                [img]="editingParty() ? EditIcon : UserPlusIcon"
                class="h-4 w-4 text-indigo-600"
              />
              <h2 class="text-base font-semibold text-slate-900">
                {{ editingParty() ? 'Edit Client Profile' : 'Add New Client Profile' }}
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
              <!-- Client Name -->
              <div class="sm:col-span-2">
                <label class="mb-1 block text-xs font-medium text-slate-700">Client Name</label>
                <input
                  type="text"
                  formControlName="name"
                  placeholder="e.g. Cauvery Provisions"
                  class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
                @if (partyForm.controls.name.touched && partyForm.controls.name.invalid) {
                  <p class="mt-1 text-xs text-rose-600">Client name is required.</p>
                }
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

              <!-- Searchable Location Options List -->
              <div class="relative">
                <label class="mb-1 block text-xs font-medium text-slate-700">Location</label>
                <button
                  type="button"
                  aria-label="Select client location"
                  [attr.aria-expanded]="locationDropdownOpen()"
                  (click)="toggleLocationDropdown()"
                  class="flex w-full items-center justify-between rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                >
                  <span class="flex min-w-0 items-center gap-2">
                    <lucide-icon [img]="MapPinIcon" class="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                    <span
                      class="truncate"
                      [ngClass]="selectedLocation() ? 'text-slate-900' : 'text-slate-400'"
                    >
                      {{ selectedLocation() || 'Select location' }}
                    </span>
                  </span>
                  <lucide-icon [img]="ChevronDownIcon" class="h-4 w-4 shrink-0 text-slate-400" />
                </button>

                @if (locationDropdownOpen()) {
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
                        aria-label="Search locations"
                        [ngModel]="locationSearch()"
                        (ngModelChange)="locationSearch.set($event)"
                        [ngModelOptions]="{ standalone: true }"
                        placeholder="Search location..."
                        class="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-2.5 pl-7 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div class="max-h-52 overflow-y-auto py-1" data-location-options>
                      @for (loc of filteredLocations(); track loc) {
                        <button
                          type="button"
                          (click)="selectLocation(loc)"
                          class="flex w-full items-center justify-between px-3 py-2 text-left text-xs transition hover:bg-slate-50"
                          [ngClass]="
                            selectedLocation() === loc
                              ? 'bg-slate-50 font-semibold text-indigo-700'
                              : 'text-slate-700'
                          "
                        >
                          <span class="truncate">{{ loc }}</span>
                          @if (selectedLocation() === loc) {
                            <lucide-icon [img]="CheckIcon" class="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                          }
                        </button>
                      } @empty {
                        <p class="px-3 py-2.5 text-center text-xs text-slate-400">
                          No matching preset location.
                        </p>
                      }

                      @if (customLocationCandidate(); as customLoc) {
                        <button
                          type="button"
                          (click)="selectLocation(customLoc)"
                          class="flex w-full items-center gap-1.5 border-t border-slate-100 bg-indigo-50/50 px-3 py-2 text-left text-xs font-medium text-indigo-700 transition hover:bg-indigo-100"
                        >
                          <lucide-icon [img]="MapPinIcon" class="h-3.5 w-3.5 shrink-0" />
                          <span>Use "{{ customLoc }}"</span>
                        </button>
                      }
                    </div>
                  </div>
                }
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

  readonly CLIENT_LOCATIONS = CLIENT_LOCATIONS;
  readonly UserPlusIcon = UserPlus;
  readonly PlusCircleIcon = PlusCircle;
  readonly EditIcon = Edit3;
  readonly MapPinIcon = MapPin;
  readonly ChevronDownIcon = ChevronDown;
  readonly SearchIcon = Search;
  readonly CheckIcon = Check;
  readonly XIcon = X;

  readonly partyError = signal<string | null>(null);
  readonly locationDropdownOpen = signal<boolean>(false);
  readonly locationSearch = signal<string>('');
  readonly selectedLocation = signal<string>('');

  readonly filteredLocations = computed<string[]>(() => {
    const q = this.locationSearch().trim().toLowerCase();
    if (!q) return [...CLIENT_LOCATIONS];
    return CLIENT_LOCATIONS.filter((loc) => loc.toLowerCase().includes(q));
  });

  readonly customLocationCandidate = computed<string | null>(() => {
    const trimmed = this.locationSearch().trim();
    if (!trimmed) return null;
    const exactMatch = CLIENT_LOCATIONS.some(
      (loc) => loc.toLowerCase() === trimmed.toLowerCase(),
    );
    return exactMatch ? null : trimmed;
  });

  readonly partyForm = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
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
      this.locationDropdownOpen.set(false);
      this.locationSearch.set('');
      const party = this.editingParty();
      if (party) {
        const loc = party.location ?? '';
        this.selectedLocation.set(loc);
        this.partyForm.reset({
          name: party.name,
          phone: party.phone ?? '',
          location: loc,
          notes: party.notes ?? '',
        });
      } else {
        this.selectedLocation.set('');
        this.partyForm.reset({
          name: '',
          phone: '',
          location: '',
          notes: '',
        });
      }
    });
  }

  toggleLocationDropdown(): void {
    this.locationDropdownOpen.update((open) => !open);
    if (this.locationDropdownOpen()) {
      this.locationSearch.set('');
    }
  }

  selectLocation(location: string): void {
    this.selectedLocation.set(location);
    this.partyForm.controls.location.setValue(location);
    this.locationDropdownOpen.set(false);
    this.locationSearch.set('');
  }

  close(): void {
    this.locationDropdownOpen.set(false);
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
      type: this.editingParty()?.type ?? PartyType.CLIENT,
      phone: v.phone ?? undefined,
      location: v.location ?? undefined,
      notes: v.notes ?? undefined,
    });

    if (!res.ok || !res.data) {
      this.partyError.set(res.error ?? 'Failed to save party.');
      return;
    }

    this.locationDropdownOpen.set(false);
    this.saved.emit(res.data);
  }
}
