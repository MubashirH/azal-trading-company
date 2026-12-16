import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  Check,
  ChevronDown,
  Edit3,
  LucideAngularModule,
  MapPin,
  PlusCircle,
  Search,
  Trash2,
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
        class="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4"
      >
        <section
          #modalPanel
          (scroll)="updateLocationDropdownMaxHeight()"
          class="flex h-[min(580px,85dvh)] w-full max-w-2xl flex-col overflow-x-hidden overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:h-[min(520px,85dvh)] sm:p-6"
        >
          <div class="mb-4 flex shrink-0 items-start justify-between border-b border-slate-100 pb-3">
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

          <form [formGroup]="partyForm" (ngSubmit)="submitParty()" class="flex flex-1 flex-col space-y-4">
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

              <!-- Searchable Location Options List -->
              <div class="relative">
                <label class="mb-1 block text-xs font-medium text-slate-700">Location</label>
                <button
                  #locationTrigger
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
                    data-location-dropdown
                    [style.max-height.px]="locationDropdownMaxHeightPx()"
                    class="absolute z-30 mt-1.5 flex max-h-64 w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
                  >
                    <!-- Search Input -->
                    <div class="relative shrink-0 border-b border-slate-100 p-2">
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

                    <div class="min-h-0 flex-1 overflow-y-auto py-1" data-location-options>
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

            @if (editingParty() && confirmingDelete()) {
              <div
                data-confirm-delete-client-bar
                class="mt-auto flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3 pt-3"
              >
                <p class="text-xs font-medium text-rose-800">
                  Delete "{{ editingParty()!.name }}"?
                </p>
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    (click)="cancelDeleteParty()"
                    class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Keep
                  </button>
                  <button
                    type="button"
                    data-confirm-delete-client-btn
                    (click)="confirmDeleteParty()"
                    class="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-rose-700"
                  >
                    <lucide-icon [img]="TrashIcon" class="h-3.5 w-3.5" />
                    Confirm Delete
                  </button>
                </div>
              </div>
            } @else {
              <div
                class="mt-auto flex flex-wrap items-center gap-2 pt-4"
                [ngClass]="editingParty() ? 'justify-between' : 'justify-end'"
              >
                @if (editingParty()) {
                  <button
                    type="button"
                    data-delete-client-btn
                    aria-label="Delete client"
                    (click)="requestDeleteParty()"
                    class="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-100"
                  >
                    <lucide-icon [img]="TrashIcon" class="h-3.5 w-3.5" />
                    Delete
                  </button>
                }
                <div class="flex items-center gap-2">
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
              </div>
            }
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
  readonly deleted = output<Party>();

  readonly CLIENT_LOCATIONS = CLIENT_LOCATIONS;
  readonly UserPlusIcon = UserPlus;
  readonly PlusCircleIcon = PlusCircle;
  readonly EditIcon = Edit3;
  readonly TrashIcon = Trash2;
  readonly MapPinIcon = MapPin;
  readonly ChevronDownIcon = ChevronDown;
  readonly SearchIcon = Search;
  readonly CheckIcon = Check;
  readonly XIcon = X;

  readonly modalPanelRef = viewChild<ElementRef<HTMLElement>>('modalPanel');
  readonly locationTriggerRef = viewChild<ElementRef<HTMLElement>>('locationTrigger');

  readonly partyError = signal<string | null>(null);
  readonly confirmingDelete = signal<boolean>(false);
  readonly locationDropdownOpen = signal<boolean>(false);
  readonly locationSearch = signal<string>('');
  readonly selectedLocation = signal<string>('');
  readonly locationDropdownMaxHeightPx = signal<number | null>(null);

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
      this.confirmingDelete.set(false);
      this.locationDropdownOpen.set(false);
      this.locationSearch.set('');
      this.locationDropdownMaxHeightPx.set(null);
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

    effect((onCleanup) => {
      if (!this.isOpen() || !this.locationDropdownOpen()) {
        return;
      }

      this.updateLocationDropdownMaxHeight();
      if (typeof window === 'undefined') {
        return;
      }

      const handleResize = () => this.updateLocationDropdownMaxHeight();
      window.addEventListener('resize', handleResize);
      const vv = window.visualViewport;
      vv?.addEventListener('resize', handleResize);
      vv?.addEventListener('scroll', handleResize);

      onCleanup(() => {
        window.removeEventListener('resize', handleResize);
        vv?.removeEventListener('resize', handleResize);
        vv?.removeEventListener('scroll', handleResize);
      });
    });
  }

  toggleLocationDropdown(): void {
    const nextOpen = !this.locationDropdownOpen();
    this.locationDropdownOpen.set(nextOpen);
    if (nextOpen) {
      this.locationSearch.set('');
      this.updateLocationDropdownMaxHeight();
    }
  }

  updateLocationDropdownMaxHeight(): void {
    if (!this.locationDropdownOpen()) {
      return;
    }

    const panel = this.modalPanelRef()?.nativeElement;
    const trigger = this.locationTriggerRef()?.nativeElement;
    if (!panel || !trigger) {
      return;
    }

    const panelRect = panel.getBoundingClientRect();
    const triggerRect = trigger.getBoundingClientRect();
    if (panelRect.height <= 0) {
      this.locationDropdownMaxHeightPx.set(null);
      return;
    }

    // Keep the dropdown strictly within the modal's visible bottom boundary without triggering modal scroll.
    const maxWithinModal = Math.max(0, Math.floor(panelRect.bottom - triggerRect.bottom - 10));
    const preferred = Math.floor(panelRect.bottom - triggerRect.bottom - 30);
    this.locationDropdownMaxHeightPx.set(Math.min(maxWithinModal, Math.max(88, preferred)));
  }

  selectLocation(location: string): void {
    this.selectedLocation.set(location);
    this.partyForm.controls.location.setValue(location);
    this.locationDropdownOpen.set(false);
    this.locationSearch.set('');
  }

  requestDeleteParty(): void {
    this.partyError.set(null);
    this.locationDropdownOpen.set(false);
    this.confirmingDelete.set(true);
  }

  cancelDeleteParty(): void {
    this.confirmingDelete.set(false);
  }

  confirmDeleteParty(): void {
    const party = this.editingParty();
    if (!party) return;

    this.partyError.set(null);
    const res = this.ledger.deleteParty(party.id);
    if (!res.ok) {
      this.confirmingDelete.set(false);
      this.partyError.set(res.error ?? 'Failed to delete client.');
      return;
    }

    this.confirmingDelete.set(false);
    this.locationDropdownOpen.set(false);
    this.deleted.emit(party);
  }

  close(): void {
    this.confirmingDelete.set(false);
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
