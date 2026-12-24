import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PRODUCT_TYPES, PartyType, PaymentMode, ProductType } from '../../models/ledger.models';
import { LEDGER_STORAGE_KEY, MockLedgerService } from '../../services/mock-ledger.service';
import { getTodayIsoDate } from '../../utils/ledger-math.util';
import { DashboardComponent } from '../dashboard/dashboard.component';
import { CollectionTabComponent } from '../collection/collection-tab.component';
import { AddInventoryModalComponent } from '../inventory/add-inventory-modal.component';
import { InventoryTabComponent } from '../inventory/inventory-tab.component';
import { CLIENT_LOCATIONS, PartyFormModalComponent } from '../parties/party-form-modal.component';
import { WastageTabComponent } from '../wastage/wastage-tab.component';
import { CreateOrderModalComponent } from './create-order-modal.component';
import { OrdersTabComponent } from './orders-tab.component';

describe('Modal-gated forms, Dashboard New Order & Client Orders table', () => {
  beforeEach(() => {
    localStorage.removeItem(LEDGER_STORAGE_KEY);
  });

  afterEach(() => {
    localStorage.removeItem(LEDGER_STORAGE_KEY);
  });
  it('hides forms by default across Inventory, Orders, and Wastage and opens them via header button', async () => {
    await TestBed.configureTestingModule({
      imports: [
        InventoryTabComponent,
        OrdersTabComponent,
        WastageTabComponent,
      ],
    }).compileComponents();

    const invFixture = TestBed.createComponent(InventoryTabComponent);
    invFixture.detectChanges();
    expect(invFixture.nativeElement.querySelector('form')).toBeNull();
    invFixture.componentInstance.openAddInventoryModal();
    invFixture.detectChanges();
    expect(invFixture.nativeElement.querySelector('form')).not.toBeNull();

    const ordFixture = TestBed.createComponent(OrdersTabComponent);
    ordFixture.detectChanges();
    expect(ordFixture.nativeElement.querySelector('form')).toBeNull();
    ordFixture.componentInstance.openCreateOrderModal();
    ordFixture.detectChanges();
    expect(ordFixture.nativeElement.querySelector('form')).not.toBeNull();

    const wstFixture = TestBed.createComponent(WastageTabComponent);
    wstFixture.detectChanges();
    expect(wstFixture.nativeElement.querySelector('form')).toBeNull();
    wstFixture.componentInstance.openWastageModal();
    wstFixture.detectChanges();
    expect(wstFixture.nativeElement.querySelector('form')).not.toBeNull();
  });

  it('opens Create Order modal directly on Dashboard without navigating away and sets today date + PARTIAL_PAYMENT defaults', async () => {
    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    const dashFixture = TestBed.createComponent(DashboardComponent);
    dashFixture.detectChanges();

    expect(dashFixture.nativeElement.querySelector('form')).toBeNull();

    const newOrderBtn = Array.from(
      dashFixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.includes('New Order')) as HTMLButtonElement;
    expect(newOrderBtn).toBeTruthy();

    newOrderBtn.click();
    dashFixture.detectChanges();

    expect(ledger.activeTab()).toBe('dashboard');
    expect(ledger.createOrderModalOpen()).toBe(true);
    expect(dashFixture.nativeElement.querySelector('form')).not.toBeNull();

    const modalComp = dashFixture.debugElement.children
      .find((de) => de.componentInstance instanceof CreateOrderModalComponent)
      ?.componentInstance as CreateOrderModalComponent;
    expect(modalComp.orderForm.controls.date.value).toBe(getTodayIsoDate());
    expect(modalComp.orderForm.controls.paymentMode.value).toBe(PaymentMode.PARTIAL_PAYMENT);
  });

  it('supports searchable client dropdown with "+ Add New Client" first and auto-selects newly saved client', async () => {
    await TestBed.configureTestingModule({
      imports: [CreateOrderModalComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);
    ledger.openCreateOrderModal();

    const fixture = TestBed.createComponent(CreateOrderModalComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;

    comp.toggleClientDropdown();
    fixture.detectChanges();

    // First option inside dropdown list must be "+ Add New Client"
    const dropdownButtons = Array.from(
      fixture.nativeElement.querySelectorAll('.max-h-52 button'),
    ) as HTMLButtonElement[];
    expect(dropdownButtons[0]?.textContent).toContain('+ Add New Client');

    // Search filters clients
    comp.clientSearch.set('Metro');
    fixture.detectChanges();
    expect(comp.filteredClients().map((c) => c.name)).toEqual(['Metro Fresh Mart']);

    // Adding a new client auto-selects it
    comp.openAddClientModal();
    fixture.detectChanges();
    expect(comp.showAddClientModal()).toBe(true);

    const createdRes = ledger.saveParty({
      name: 'Cauvery Provisions',
      type: PartyType.CLIENT,
      location: 'Mysuru',
    });
    expect(createdRes.ok).toBe(true);
    comp.onNewClientSaved(createdRes.data!);
    fixture.detectChanges();

    expect(comp.showAddClientModal()).toBe(false);
    expect(comp.orderForm.controls.clientId.value).toBe(createdRes.data!.id);
    expect(comp.selectedClient()?.name).toBe('Cauvery Provisions');
  });

  it('renders sticky Client first, removes separate Kg/notes/month, and toggles Bags/Kgs in Orders table', async () => {
    await TestBed.configureTestingModule({
      imports: [OrdersTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);
    const fixture = TestBed.createComponent(OrdersTabComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    const headers = Array.from(el.querySelectorAll('thead th')).map((th) =>
      th.textContent?.trim(),
    );
    expect(headers[0]).toBe('Client');
    expect(headers[1]).toBe('Date');
    expect(headers[2]).toBe('Product');
    expect(headers[5]).toBe('Total');
    expect(headers[6]).toBe('Order Total');
    expect(headers[7]).toBe('Status');
    expect(headers[8]).toBe('Actions');
    expect(headers).not.toContain('Kg');
    expect(headers).not.toContain('Paid');
    expect(headers).not.toContain('Balance / Credit');
    expect(headers.length).toBe(9);

    const firstTh = el.querySelector('thead th');
    expect(firstTh?.className).toContain('sticky');
    expect(firstTh?.className).toContain('left-0');
    expect(firstTh?.className).toContain('w-[96px]');

    const productTh = el.querySelectorAll('thead th')[2];
    expect(productTh?.className).toContain('w-[92px]');

    // Dates render in "dd Mmm, yy" format (e.g., 2026-12-09 -> 09 Dec, 26)
    expect(el.textContent).toContain('09 Dec, 26');
    expect(el.textContent).not.toContain('2026-12-09');

    // Default unit is Bags; ord-6 has 4 bags = 100 kg
    expect(el.textContent).toContain('4 bags');
    expect(el.textContent).not.toContain('4-bag order');

    const kgsButton = Array.from(el.querySelectorAll('thead th button')).find(
      (btn) => btn.textContent?.trim() === 'Kgs',
    ) as HTMLButtonElement;
    expect(kgsButton).toBeTruthy();
    kgsButton.click();
    fixture.detectChanges();

    expect(el.textContent).toContain('100 kg');

    // Filter orders by Client + Product Type
    fixture.componentInstance.clientFilter.set('cli-1');
    ledger.setOrderProductFilter(ProductType.RASI);
    fixture.detectChanges();
    expect(fixture.componentInstance.filteredOrders().length).toBe(1);
    expect(fixture.componentInstance.filteredOrders()[0]?.id).toBe('ord-1');
  });

  it('opens delete confirmation modal with order details and deletes order cleanly', async () => {
    await TestBed.configureTestingModule({
      imports: [OrdersTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);
    const initialStock = ledger.stockOnHandBags();
    const fixture = TestBed.createComponent(OrdersTabComponent);
    fixture.detectChanges();

    const ord6 = ledger.clientOrders().find((o) => o.id === 'ord-6')!;
    fixture.componentInstance.openDeleteOrderModal(ord6);
    fixture.detectChanges();

    const modalText = fixture.nativeElement.textContent as string;
    expect(modalText).toContain('Delete Client Order?');
    expect(modalText).toContain('Sri Lakshmi Stores');
    expect(modalText).toContain('4 bags (100 kg)');
    expect(modalText).toContain('₹6,000.00');

    fixture.componentInstance.confirmDeleteOrder();
    fixture.detectChanges();

    expect(ledger.clientOrders().find((o) => o.id === 'ord-6')).toBeUndefined();
    expect(ledger.stockOnHandBags()).toBe(initialStock + 4);
  });

  it('defaults inventory form to today date & PARTIAL_PAYMENT without Single Source field, and deletes via confirmation modal', async () => {
    await TestBed.configureTestingModule({
      imports: [InventoryTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);
    const fixture = TestBed.createComponent(InventoryTabComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    // 4 product-type stock KPI cards directly at the top of Inventory
    const kpiCards = Array.from(
      el.querySelectorAll('button[data-inventory-kpi]') as NodeListOf<HTMLButtonElement>,
    );
    expect(kpiCards.length).toBe(PRODUCT_TYPES.length);
    expect(kpiCards[0].textContent).toContain('Rasi');
    expect(kpiCards[0].textContent).toContain('17');
    expect(kpiCards[0].textContent).toContain('425 kg');
    expect(kpiCards[1].textContent).toContain('Sanna Medium');
    expect(kpiCards[1].textContent).toContain('16');
    expect(kpiCards[2].textContent).toContain('Medium');
    expect(kpiCards[2].textContent).toContain('3');
    expect(kpiCards[3].textContent).toContain('Best Rasi');
    expect(kpiCards[3].textContent).toContain('5');

    // Clicking a product KPI card filters visible inventory entries, clicking again resets
    kpiCards[0].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.selectedProductFilter()).toBe(ProductType.RASI);
    expect(fixture.componentInstance.visibleEntries().every((e) => e.productType === ProductType.RASI)).toBe(true);
    kpiCards[0].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.selectedProductFilter()).toBe('ALL');

    fixture.componentInstance.openAddInventoryModal();
    fixture.detectChanges();

    const modalComp = fixture.debugElement.children
      .find((de) => de.componentInstance instanceof AddInventoryModalComponent)
      ?.componentInstance as AddInventoryModalComponent;
    expect(modalComp.inventoryForm.controls.date.value).toBe(getTodayIsoDate());
    expect(fixture.nativeElement.textContent).not.toContain('Single Source');
    expect(fixture.nativeElement.textContent).not.toContain('Settlement Mode');
    expect(fixture.nativeElement.textContent).not.toContain('Initial Paid Amount');
    modalComp.close();
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    const inv3 = ledger.inventoryEntries().find((e) => e.id === 'inv-3')!;
    comp.openDeleteModal(inv3);
    fixture.detectChanges();

    const modalText = fixture.nativeElement.textContent as string;
    expect(modalText).toContain('Delete Inventory Batch?');
    expect(modalText).toContain('30 bags (750 kg)');
    expect(modalText).toContain('₹39,000.00');

    comp.confirmDelete();
    fixture.detectChanges();

    expect(ledger.inventoryEntries().find((e) => e.id === 'inv-3')).toBeUndefined();
  });

  it('renders 4 Dashboard KPIs in 2-col mobile grid, 3 Action & Status cards, no wastage summaries, and opens Add Stock modal directly', async () => {
    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    // 4 KPIs in grid-cols-2 lg:grid-cols-4
    const kpiGrid = el.querySelector('.grid-cols-2.lg\\:grid-cols-4');
    expect(kpiGrid).toBeTruthy();
    expect(kpiGrid?.children.length).toBe(4);
    expect(fixture.componentInstance.ordersScope()).toBe('TODAY');
    expect(fixture.componentInstance.salesScope()).toBe('TODAY');
    expect(el.textContent).toContain('Receivable:');

    // Wastage summary tables removed
    expect(el.textContent).not.toContain('Monthly Wastage Summary');
    expect(el.textContent).not.toContain('Client Wastage Summary');

    // Add Stock opens AddInventoryModalComponent directly on Dashboard
    const addStockBtn = Array.from(
      el.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.includes('Add Stock'))!;
    addStockBtn.click();
    fixture.detectChanges();
    expect(ledger.activeTab()).toBe('dashboard');
    expect(ledger.addInventoryModalOpen()).toBe(true);
    ledger.closeAddInventoryModal();
    fixture.detectChanges();

    // Action & Status starts with product-type remaining stock tiles (not total/ordered stock), followed by 3 action cards
    const productButtons = Array.from(
      el.querySelectorAll('[data-product-stock-tile]') as NodeListOf<HTMLButtonElement>,
    );
    expect(productButtons.length).toBe(PRODUCT_TYPES.length);
    expect(productButtons[0]?.textContent).toContain('Rasi');
    expect(productButtons[0]?.textContent).toContain('17');
    expect(productButtons[0]?.textContent).toContain('425 kg remaining');
    expect(productButtons[0]?.textContent).not.toContain('38');
    expect(productButtons[0]?.textContent).not.toContain('55');

    const actionCards = Array.from(
      el.querySelectorAll('[data-action-card]') as NodeListOf<HTMLElement>,
    );
    expect(actionCards.length).toBe(3);
    expect(actionCards[0]?.textContent).toContain("Today's Orders");
    expect(actionCards[1]?.textContent).toContain("Today's Payments Received");
    expect(actionCards[2]?.textContent).toContain('Collection');
    expect(actionCards[2]?.textContent).not.toContain('Current Stock');

    // Clicking Collection card navigates to collection tab
    actionCards[2].click();
    expect(ledger.activeTab()).toBe('collection');

    // Clicking Today's Orders navigates to orders with today's date filter
    actionCards[0].click();
    expect(ledger.activeTab()).toBe('orders');
    expect(ledger.orderDateFilter()).toBe(getTodayIsoDate());
  });

  it('removes Role from Add New Client modal and provides searchable preset locations', async () => {
    await TestBed.configureTestingModule({
      imports: [PartyFormModalComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(PartyFormModalComponent);
    fixture.componentRef.setInput('isOpen', true);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    // Role section removed
    expect(el.textContent).not.toContain('Role');
    expect(el.textContent).not.toContain('SOURCE (Single Source)');

    // Modal is centered with increased height
    const modalBackdrop = el.querySelector('div[appKeepFocusedVisible]') as HTMLElement;
    const modalSection = el.querySelector('section') as HTMLElement;
    expect(modalBackdrop.className).toContain('items-center');
    expect(modalSection.className).toContain('h-[min(580px,85dvh)]');

    // Searchable Location options include all 4 required locations and stay within modal height
    const locTrigger = el.querySelector(
      'button[aria-label="Select client location"]',
    ) as HTMLButtonElement;
    expect(locTrigger).not.toBeNull();

    modalSection.getBoundingClientRect = () =>
      ({ top: 100, bottom: 680, height: 580, left: 0, right: 390, width: 390, x: 0, y: 100, toJSON: () => ({}) }) as DOMRect;
    locTrigger.getBoundingClientRect = () =>
      ({ top: 276, bottom: 316, height: 40, left: 20, right: 370, width: 350, x: 20, y: 276, toJSON: () => ({}) }) as DOMRect;

    locTrigger.click();
    fixture.detectChanges();

    const dropdown = el.querySelector('[data-location-dropdown]') as HTMLElement;
    expect(dropdown).not.toBeNull();
    expect(comp.locationDropdownMaxHeightPx()).toBe(334);
    expect(dropdown.style.maxHeight).toBe('334px');

    const optionTexts = Array.from(
      el.querySelectorAll('[data-location-options] button') as NodeListOf<HTMLButtonElement>,
    ).map((b) => b.textContent?.trim());
    expect(optionTexts).toEqual([
      'Yeshwantpura',
      'Nelamangala',
      'Old Tarak Pete (OT Pete)',
      'Anti Pete',
    ]);
    expect(CLIENT_LOCATIONS).toEqual([
      'Yeshwantpura',
      'Nelamangala',
      'Old Tarak Pete (OT Pete)',
      'Anti Pete',
    ]);

    // Search filters matching preset locations
    comp.locationSearch.set('Pete');
    fixture.detectChanges();
    expect(comp.filteredLocations()).toEqual(['Old Tarak Pete (OT Pete)', 'Anti Pete']);

    // Selecting a location & submitting saves a CLIENT party cleanly
    comp.selectLocation('Old Tarak Pete (OT Pete)');
    comp.partyForm.controls.name.setValue('Pete Wholesale Mart');
    let savedParty: { name: string; type: string; location?: string } | null = null;
    comp.saved.subscribe((p) => (savedParty = p));
    comp.submitParty();
    fixture.detectChanges();

    expect(savedParty).not.toBeNull();
    expect(savedParty!.type).toBe(PartyType.CLIENT);
    expect(savedParty!.location).toBe('Old Tarak Pete (OT Pete)');
  });

  it('shows Dashboard Collection client list only for clients pending >14 days (name + order date + balance) and enables vertical scroll when >3 clients', async () => {
    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    const shiftDays = (daysAgo: number): string => {
      const todayIso = getTodayIsoDate();
      const [y, m, d] = todayIso.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d - daysAgo));
      return dt.toISOString().slice(0, 10);
    };

    // Add stock + clients: 15d overdue, 14d (not >14), 5d recent, and settled
    ledger.addInventoryEntry({
      date: shiftDays(25),
      sourceId: 'src-1',
      productType: ProductType.RASI,
      bags: 30,
      ratePerKgPaise: 5000,
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountPaise: 0,
    });
    const cOverdue1 = ledger.saveParty({ name: 'Overdue Traders', type: PartyType.CLIENT }).data!;
    const cDay14 = ledger.saveParty({ name: 'Day14 Mart', type: PartyType.CLIENT }).data!;
    const cRecent = ledger.saveParty({ name: 'Recent Stores', type: PartyType.CLIENT }).data!;
    const cSettled = ledger.saveParty({ name: 'Settled Mart', type: PartyType.CLIENT }).data!;

    // 15 days ago: partial payment -> balance ₹4,000.00 (MUST show)
    ledger.addClientOrder({
      date: shiftDays(15),
      clientId: cOverdue1.id,
      productType: ProductType.RASI,
      bags: 4, // 100 kg * ₹60 = ₹6,000
      ratePerKgPaise: 6000,
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountPaise: 200_000, // ₹2,000 paid -> ₹4,000 due
    });

    // 14 days ago: partial payment -> NOT >14 days (must NOT show)
    ledger.addClientOrder({
      date: shiftDays(14),
      clientId: cDay14.id,
      productType: ProductType.RASI,
      bags: 2,
      ratePerKgPaise: 6000,
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountPaise: 100_000,
    });

    // 5 days ago: partial payment -> recent (must NOT show)
    ledger.addClientOrder({
      date: shiftDays(5),
      clientId: cRecent.id,
      productType: ProductType.RASI,
      bags: 2,
      ratePerKgPaise: 6000,
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountPaise: 100_000,
    });

    // 20 days ago: full payment -> settled (must NOT show)
    ledger.addClientOrder({
      date: shiftDays(20),
      clientId: cSettled.id,
      productType: ProductType.RASI,
      bags: 1,
      ratePerKgPaise: 6000,
      paymentMode: PaymentMode.FULL_PAYMENT,
      paidAmountPaise: 150_000,
    });

    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    const collectionList = el.querySelector('[data-dashboard-collection-list]') as HTMLElement;
    expect(collectionList).not.toBeNull();
    // Minimal non-tabular layout (no <table>)
    expect(collectionList.querySelector('table')).toBeNull();
    expect(el.querySelector('[data-action-card="collection"]')?.textContent).toContain(
      'Collection Pending',
    );
    expect(collectionList.querySelectorAll('[data-collection-client]').length).toBe(1);
    expect(collectionList.textContent).toContain('Overdue Traders');
    expect(collectionList.textContent).toContain('₹4,000.00');
    expect(collectionList.textContent).not.toContain('Day14 Mart');
    expect(collectionList.textContent).not.toContain('Recent Stores');
    expect(collectionList.textContent).not.toContain('Settled Mart');
    expect(collectionList.className).not.toContain('overflow-y-auto');

    // Add 2 more >14d overdue clients (total 3 -> still fits 3-client height without scroll)
    const cOverdue2 = ledger.saveParty({ name: 'Second Overdue', type: PartyType.CLIENT }).data!;
    const cOverdue3 = ledger.saveParty({ name: 'Third Overdue', type: PartyType.CLIENT }).data!;
    ledger.addClientOrder({
      date: shiftDays(16),
      clientId: cOverdue2.id,
      productType: ProductType.RASI,
      bags: 2,
      ratePerKgPaise: 6000,
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountPaise: 100_000,
    });
    ledger.addClientOrder({
      date: shiftDays(18),
      clientId: cOverdue3.id,
      productType: ProductType.RASI,
      bags: 2,
      ratePerKgPaise: 6000,
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountPaise: 50_000,
    });
    fixture.detectChanges();

    expect(collectionList.querySelectorAll('[data-collection-client]').length).toBe(3);
    expect(collectionList.className).not.toContain('overflow-y-auto');

    // Add a 4th >14d overdue client (total 4 > 3 -> enables vertical scroll capped at 3-client height)
    const cOverdue4 = ledger.saveParty({ name: 'Fourth Overdue', type: PartyType.CLIENT }).data!;
    ledger.addClientOrder({
      date: shiftDays(21),
      clientId: cOverdue4.id,
      productType: ProductType.RASI,
      bags: 2,
      ratePerKgPaise: 6000,
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountPaise: 50_000,
    });
    fixture.detectChanges();

    expect(collectionList.querySelectorAll('[data-collection-client]').length).toBe(4);
    expect(collectionList.className).toContain('max-h-[150px]');
    expect(collectionList.className).toContain('overflow-y-auto');

    // Clicking a client row opens Collection for that exact client
    const clientBtn = el.querySelector(
      `button[data-collection-client="${cOverdue1.id}"]`,
    ) as HTMLButtonElement;
    expect(clientBtn).not.toBeNull();
    clientBtn.click();
    expect(ledger.activeTab()).toBe('collection');
    expect(ledger.pendingCollectionClientId()).toBe(cOverdue1.id);
  });

  it('renders separate bags & rate inputs for all product types, validates per-product stock/rates, and submits multi-product orders', async () => {
    await TestBed.configureTestingModule({
      imports: [CreateOrderModalComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);
    const initialRasiStock = ledger.getProductStockBags(ProductType.RASI);
    const initialBestRasiStock = ledger.getProductStockBags(ProductType.BEST_RASI);
    const initialMediumStock = ledger.getProductStockBags(ProductType.MEDIUM);
    const initialOrderCount = ledger.clientOrders().length;

    ledger.openCreateOrderModal();
    const fixture = TestBed.createComponent(CreateOrderModalComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    // All 4 product types have their own dedicated bags & rate inputs and display latest purchase rate
    const productRows = el.querySelectorAll('[data-product-row]');
    expect(productRows.length).toBe(PRODUCT_TYPES.length);
    for (const pt of PRODUCT_TYPES) {
      expect(el.querySelector(`input[aria-label="${pt} bags"]`)).not.toBeNull();
      expect(el.querySelector(`input[aria-label="${pt} rate per kg"]`)).not.toBeNull();
    }
    expect(productRows[0].textContent).toContain('₹50.00/kg'); // Rasi latest purchase rate
    expect(productRows[1].textContent).toContain('₹52.00/kg'); // Sanna Medium latest purchase rate
    expect(productRows[2].textContent).toContain('₹48.00/kg'); // Medium latest purchase rate
    expect(productRows[3].textContent).toContain('₹50.00/kg'); // Best Rasi latest purchase rate
    expect(productRows[0].textContent).not.toContain('in stock');
    // Balance bags displayed beside each product
    expect(productRows[0].querySelector('[data-balance-bags]')?.textContent).toContain(
      `Bal: ${initialRasiStock} bags`,
    );
    expect(productRows[2].querySelector('[data-balance-bags]')?.textContent).toContain(
      `Bal: ${initialMediumStock} bags`,
    );
    expect(productRows[3].querySelector('[data-balance-bags]')?.textContent).toContain(
      `Bal: ${initialBestRasiStock} bags`,
    );

    // Initially invalid until at least 1 product has bags entered
    expect(comp.orderForm.invalid).toBe(true);
    expect(comp.orderForm.hasError('noProductsSelected')).toBe(true);

    // Entering bags without a rate triggers missingRate validation and updates balance bags live
    const rasiRow = comp.getProductLineControl(ProductType.RASI);
    rasiRow.controls.bags.setValue(2);
    fixture.detectChanges();
    expect(productRows[0].querySelector('[data-balance-bags]')?.textContent).toContain(
      `Bal: ${initialRasiStock - 2} bags`,
    );
    expect(comp.orderForm.hasError('invalidRate')).toBe(true);
    expect(el.textContent).toContain('Enter rate (₹/kg) for Rasi.');

    // Exceeding a specific product's available stock triggers per-product exceedsStock error
    const mediumRow = comp.getProductLineControl(ProductType.MEDIUM);
    mediumRow.controls.bags.setValue(initialMediumStock + 1);
    mediumRow.controls.ratePerKgRupees.setValue(60);
    fixture.detectChanges();
    expect(comp.orderForm.hasError('exceedsStock')).toBe(true);
    expect(el.textContent).toContain(`Only ${initialMediumStock} Medium bags available in stock.`);

    // Clear Medium, enter valid Rasi (2 bags @ ₹62.50/kg = ₹3,125) and Best Rasi (3 bags @ ₹70/kg = ₹5,250)
    mediumRow.controls.bags.setValue(null);
    mediumRow.controls.ratePerKgRupees.setValue(null);
    rasiRow.controls.ratePerKgRupees.setValue(62.5);

    const bestRasiRow = comp.getProductLineControl(ProductType.BEST_RASI);
    bestRasiRow.controls.bags.setValue(3);
    bestRasiRow.controls.ratePerKgRupees.setValue(70);

    comp.orderForm.controls.paymentMode.setValue(PaymentMode.PARTIAL_PAYMENT);
    comp.orderForm.controls.paidAmountRupees.setValue(4000);
    fixture.detectChanges();

    expect(comp.orderForm.valid).toBe(true);
    expect(comp.liveOrderPreview().activeProductCount).toBe(2);
    expect(comp.liveOrderPreview().totalBags).toBe(5);
    expect(comp.liveOrderPreview().totalKg).toBe(125);
    expect(comp.liveOrderPreview().totalPaise).toBe(837_500);
    expect(comp.liveOrderPreview().paidPaise).toBe(400_000);
    expect(comp.liveOrderPreview().balancePaise).toBe(437_500);

    // Submit batch order
    comp.submitOrder();
    fixture.detectChanges();

    expect(ledger.createOrderModalOpen()).toBe(false);
    expect(ledger.clientOrders().length).toBe(initialOrderCount + 2);
    expect(ledger.getProductStockBags(ProductType.RASI)).toBe(initialRasiStock - 2);
    expect(ledger.getProductStockBags(ProductType.BEST_RASI)).toBe(initialBestRasiStock - 3);

    const createdRasi = ledger.clientOrders()[0];
    const createdBestRasi = ledger.clientOrders()[1];
    expect(createdRasi.productType).toBe(ProductType.RASI);
    expect(createdRasi.bags).toBe(2);
    expect(createdRasi.ratePerKgPaise).toBe(6250);
    expect(createdRasi.totalAmountPaise).toBe(312_500);
    expect(createdRasi.paidAmountPaise).toBe(312_500);
    expect(createdRasi.balanceDuePaise).toBe(0);

    expect(createdBestRasi.productType).toBe(ProductType.BEST_RASI);
    expect(createdBestRasi.bags).toBe(3);
    expect(createdBestRasi.ratePerKgPaise).toBe(7000);
    expect(createdBestRasi.totalAmountPaise).toBe(525_000);
    expect(createdBestRasi.paidAmountPaise).toBe(87_500);
    expect(createdBestRasi.balanceDuePaise).toBe(437_500);
  });

  it('groups multi-product orders for same client & date with merged single-row columns and edits bags for all products in one modal', async () => {
    await TestBed.configureTestingModule({
      imports: [OrdersTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);
    const initialRasiStock = ledger.getProductStockBags(ProductType.RASI);
    const initialBestRasiStock = ledger.getProductStockBags(ProductType.BEST_RASI);

    const batchRes = ledger.addClientOrdersBatch({
      date: '2026-12-14',
      clientId: 'cli-1',
      items: [
        { productType: ProductType.RASI, bags: 2, ratePerKgPaise: 6250 }, // ₹3,125.00
        { productType: ProductType.BEST_RASI, bags: 3, ratePerKgPaise: 7000 }, // ₹5,250.00
      ],
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountPaise: 400_000, // ₹4,000.00
    });
    expect(batchRes.ok).toBe(true);

    const fixture = TestBed.createComponent(OrdersTabComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    const groupTbody = el.querySelector('tbody[data-order-group="cli-1|2026-12-14"]');
    expect(groupTbody).not.toBeNull();

    const rows = Array.from(groupTbody!.querySelectorAll('tr'));
    expect(rows.length).toBe(2);

    // Row 1 has all 9 cells with rowspan=2 on Client, Date, Order Total, Status, Actions
    const row1Cells = Array.from(rows[0].querySelectorAll('td'));
    expect(row1Cells.length).toBe(9);
    expect(row1Cells[0].getAttribute('rowspan')).toBe('2'); // Client
    expect(row1Cells[0].textContent).toContain('Annapurna Traders');
    expect(row1Cells[1].getAttribute('rowspan')).toBe('2'); // Date
    expect(row1Cells[1].textContent?.trim()).toBe('14 Dec, 26');
    expect(row1Cells[2].textContent).toContain('Rasi');
    expect(row1Cells[5].textContent).toContain('₹3,125.00'); // Line Total 1
    expect(row1Cells[6].getAttribute('rowspan')).toBe('2'); // Accumulated Order Total
    expect(row1Cells[6].textContent).toContain('₹8,375.00');
    expect(row1Cells[7].getAttribute('rowspan')).toBe('2'); // Status
    expect(row1Cells[7].textContent).toContain('PARTIAL');
    expect(row1Cells[8].getAttribute('rowspan')).toBe('2'); // Actions

    // Row 2 has only the 4 per-product cells: Product, Bags/Kgs, Rate/kg, Line Total
    const row2Cells = Array.from(rows[1].querySelectorAll('td'));
    expect(row2Cells.length).toBe(4);
    expect(row2Cells[0].textContent).toContain('Best Rasi');
    expect(row2Cells[1].textContent).toContain('3 bags');
    expect(row2Cells[2].textContent).toContain('₹70.00');
    expect(row2Cells[3].textContent).toContain('₹5,250.00');

    // Opening Edit Bags shows bags inputs for BOTH product types in that client order
    const targetGroup = comp.filteredOrderGroups().find((g) => g.groupKey === 'cli-1|2026-12-14')!;
    comp.openEditBagsModal(targetGroup);
    fixture.detectChanges();

    expect(el.querySelectorAll('[data-edit-product-row]').length).toBe(2);
    expect(el.querySelector('input[aria-label="Rasi new bags"]')).not.toBeNull();
    expect(el.querySelector('input[aria-label="Best Rasi new bags"]')).not.toBeNull();

    // Reduce Rasi 2 -> 1 bag (₹1,562.50) and Best Rasi 3 -> 2 bags (₹3,500.00); total = ₹5,062.50, paid = ₹4,000 -> due = ₹1,062.50
    comp.editLineControls[0].controls.newBags.setValue(1);
    comp.editLineControls[1].controls.newBags.setValue(2);
    fixture.detectChanges();

    expect(comp.editPreview()?.previousTotalBags).toBe(5);
    expect(comp.editPreview()?.newTotalBags).toBe(3);
    expect(comp.editPreview()?.totalBagsDelta).toBe(2);
    expect(comp.editPreview()?.newGrandTotalPaise).toBe(506_250);
    expect(comp.editPreview()?.newBalanceDuePaise).toBe(106_250);
    expect(comp.editPreview()?.overpaymentPaise).toBe(0);

    comp.submitEditBags();
    fixture.detectChanges();

    expect(comp.editingGroup()).toBeNull();
    expect(ledger.getProductStockBags(ProductType.RASI)).toBe(initialRasiStock - 1);
    expect(ledger.getProductStockBags(ProductType.BEST_RASI)).toBe(initialBestRasiStock - 2);

    const updatedGroup = comp.filteredOrderGroups().find((g) => g.groupKey === 'cli-1|2026-12-14')!;
    expect(updatedGroup.totalBags).toBe(3);
    expect(updatedGroup.totalAmountPaise).toBe(506_250);
    expect(updatedGroup.paidAmountPaise).toBe(400_000);
    expect(updatedGroup.balanceDuePaise).toBe(106_250);
    expect(updatedGroup.overpaymentPaise).toBe(0);

    // Deleting the grouped order restores all 3 remaining bags back to stock
    comp.openDeleteOrderModal(updatedGroup);
    fixture.detectChanges();
    expect(el.textContent).toContain('14 Dec, 26');
    expect(el.textContent).toContain('Products (2)');

    comp.confirmDeleteOrder();
    fixture.detectChanges();

    expect(comp.filteredOrderGroups().find((g) => g.groupKey === 'cli-1|2026-12-14')).toBeUndefined();
    expect(ledger.getProductStockBags(ProductType.RASI)).toBe(initialRasiStock);
    expect(ledger.getProductStockBags(ProductType.BEST_RASI)).toBe(initialBestRasiStock);
  });

  it('supports multi-product Add Inventory form, groups same-date inventory rows with Bags/Kgs switch, and handles group payments & delete', async () => {
    await TestBed.configureTestingModule({
      imports: [InventoryTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);
    const initialRasiStock = ledger.getProductStockBags(ProductType.RASI);
    const initialMediumStock = ledger.getProductStockBags(ProductType.MEDIUM);

    const fixture = TestBed.createComponent(InventoryTabComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    // Verify 10-column headers (no Month, no Source, no Kg Eqv)
    const headers = Array.from(el.querySelectorAll('thead th')).map((th) =>
      th.textContent?.trim(),
    );
    expect(headers[0]).toBe('Date');
    expect(headers[1]).toBe('Product');
    expect(headers[3]).toBe('Rate/kg');
    expect(headers[4]).toBe('Total');
    expect(headers[5]).toBe('Batch Total');
    expect(headers[6]).toBe('Paid');
    expect(headers[7]).toBe('Balance');
    expect(headers[8]).toBe('Status');
    expect(headers[9]).toBe('Actions');
    expect(headers).not.toContain('Month');
    expect(headers).not.toContain('Source');
    expect(headers).not.toContain('Kg Eqv');
    expect(headers.length).toBe(10);

    // Open Add Inventory modal & verify all 4 product inputs
    comp.openAddInventoryModal();
    fixture.detectChanges();

    const modalComp = fixture.debugElement.children
      .find((de) => de.componentInstance instanceof AddInventoryModalComponent)
      ?.componentInstance as AddInventoryModalComponent;

    expect(el.querySelectorAll('[data-inventory-product-row]').length).toBe(PRODUCT_TYPES.length);
    for (const pt of PRODUCT_TYPES) {
      expect(el.querySelector(`input[aria-label="${pt} inventory bags"]`)).not.toBeNull();
      expect(el.querySelector(`input[aria-label="${pt} inventory rate per kg"]`)).not.toBeNull();
    }

    // Enter 2 products on 2026-12-15: Rasi 4b @ ₹50 (₹5,000) + Medium 6b @ ₹52 (₹7,800) = ₹12,800 (Paid ₹0 initially)
    modalComp.inventoryForm.controls.date.setValue('2026-12-15');
    const rasiRow = modalComp.getProductLineControl(ProductType.RASI);
    rasiRow.controls.bags.setValue(4);
    rasiRow.controls.ratePerKgRupees.setValue(50);

    const mediumRow = modalComp.getProductLineControl(ProductType.MEDIUM);
    mediumRow.controls.bags.setValue(6);
    mediumRow.controls.ratePerKgRupees.setValue(52);
    fixture.detectChanges();

    expect(modalComp.inventoryForm.valid).toBe(true);
    expect(modalComp.livePreview().activeProductCount).toBe(2);
    expect(modalComp.livePreview().totalBags).toBe(10);
    expect(modalComp.livePreview().totalKg).toBe(250);
    expect(modalComp.livePreview().totalPaise).toBe(1_280_000);

    modalComp.submitInventory();
    fixture.detectChanges();

    expect(ledger.addInventoryModalOpen()).toBe(false);
    expect(ledger.getProductStockBags(ProductType.RASI)).toBe(initialRasiStock + 4);
    expect(ledger.getProductStockBags(ProductType.MEDIUM)).toBe(initialMediumStock + 6);

    // Table renders a single grouped tbody for 2026-12-15 with 2 product rows
    const groupTbody = el.querySelector('tbody[data-inventory-group="2026-12-15"]');
    expect(groupTbody).not.toBeNull();

    const rows = Array.from(groupTbody!.querySelectorAll('tr'));
    expect(rows.length).toBe(2);

    const row1Cells = Array.from(rows[0].querySelectorAll('td'));
    expect(row1Cells.length).toBe(10);
    expect(row1Cells[0].getAttribute('rowspan')).toBe('2'); // Date
    expect(row1Cells[0].textContent?.trim()).toBe('15 Dec, 26');
    expect(row1Cells[1].textContent).toContain('Rasi');
    expect(row1Cells[2].textContent).toContain('4 bags');
    expect(row1Cells[4].textContent).toContain('₹5,000.00'); // Line Total 1
    expect(row1Cells[5].getAttribute('rowspan')).toBe('2'); // Batch Total
    expect(row1Cells[5].textContent).toContain('₹12,800.00');
    expect(row1Cells[6].getAttribute('rowspan')).toBe('2'); // Paid
    expect(row1Cells[6].textContent).toContain('₹0.00');
    expect(row1Cells[7].getAttribute('rowspan')).toBe('2'); // Balance
    expect(row1Cells[7].textContent).toContain('₹12,800.00');
    expect(row1Cells[8].getAttribute('rowspan')).toBe('2'); // Status
    expect(row1Cells[8].textContent).toContain('PARTIAL');
    expect(row1Cells[9].getAttribute('rowspan')).toBe('2'); // Actions

    const row2Cells = Array.from(rows[1].querySelectorAll('td'));
    expect(row2Cells.length).toBe(4);
    expect(row2Cells[0].textContent).toContain('Medium');
    expect(row2Cells[1].textContent).toContain('6 bags');
    expect(row2Cells[2].textContent).toContain('₹52.00');
    expect(row2Cells[3].textContent).toContain('₹7,800.00');

    // Toggle header unit switch to Kgs (4 bags -> 100 kg, 6 bags -> 150 kg)
    const kgsBtn = Array.from(el.querySelectorAll('thead th button')).find(
      (b) => b.textContent?.trim() === 'Kgs',
    ) as HTMLButtonElement;
    expect(kgsBtn).toBeTruthy();
    kgsBtn.click();
    fixture.detectChanges();
    expect(row1Cells[2].textContent).toContain('100 kg');
    expect(row2Cells[1].textContent).toContain('150 kg');

    // Pay remaining ₹6,800 across the grouped batch
    const group = comp.groupedInventory().find((g) => g.groupKey === '2026-12-15')!;
    comp.openPaymentModal(group);
    fixture.detectChanges();
    comp.submitPayment();
    fixture.detectChanges();

    const settledGroup = comp.groupedInventory().find((g) => g.groupKey === '2026-12-15')!;
    expect(settledGroup.balanceDuePaise).toBe(0);
    expect(settledGroup.paidAmountPaise).toBe(1_280_000);

    // Delete the grouped batch & confirm both products' stock reverts cleanly
    comp.openDeleteModal(settledGroup);
    fixture.detectChanges();
    expect(el.textContent).toContain('Products (2)');
    comp.confirmDelete();
    fixture.detectChanges();

    expect(comp.groupedInventory().find((g) => g.groupKey === '2026-12-15')).toBeUndefined();
    expect(ledger.getProductStockBags(ProductType.RASI)).toBe(initialRasiStock);
    expect(ledger.getProductStockBags(ProductType.MEDIUM)).toBe(initialMediumStock);
  });

  it('edits inventory batch bags, rates, and products with minimum-stock guard and payment cap synchronization', async () => {
    await TestBed.configureTestingModule({
      imports: [InventoryTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);
    const initialRasiStock = ledger.getProductStockBags(ProductType.RASI); // 17
    const initialSannaStock = ledger.getProductStockBags(ProductType.SANNA_MEDIUM); // 16

    const fixture = TestBed.createComponent(InventoryTabComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    // Click Edit button on 2026-12-02 (inv-3: Sanna Medium 30b @ ₹52 = ₹39,000, paid ₹20,000; 14b sold -> min 14b)
    const editBtn = el.querySelector(
      'button[aria-label="Edit inventory batch from 02 Dec, 26"]',
    ) as HTMLButtonElement;
    expect(editBtn).not.toBeNull();
    editBtn.click();
    fixture.detectChanges();

    expect(comp.editingGroup()?.groupKey).toBe('2026-12-02');
    expect(el.querySelectorAll('[data-edit-inventory-product-row]').length).toBe(PRODUCT_TYPES.length);

    const sannaCtrl = comp.getEditProductLineControl(ProductType.SANNA_MEDIUM);
    expect(sannaCtrl.controls.bags.value).toBe(30);
    expect(sannaCtrl.controls.ratePerKgRupees.value).toBe(52);

    // Reducing Sanna Medium below 14 bags (already sold) must fail validation
    sannaCtrl.controls.bags.setValue(10);
    fixture.detectChanges();
    expect(comp.editForm.hasError('belowMinStock')).toBe(true);
    expect(el.textContent).toContain('Min 14 Sanna Medium bags required');

    // Update Sanna Medium to 20 bags @ ₹54 (₹27,000) and add Rasi 5 bags @ ₹50 (₹6,250) -> Total ₹33,250, Paid ₹20,000, Balance ₹13,250
    sannaCtrl.controls.bags.setValue(20);
    sannaCtrl.controls.ratePerKgRupees.setValue(54);
    const rasiCtrl = comp.getEditProductLineControl(ProductType.RASI);
    rasiCtrl.controls.bags.setValue(5);
    rasiCtrl.controls.ratePerKgRupees.setValue(50);
    fixture.detectChanges();

    expect(comp.editForm.valid).toBe(true);
    expect(comp.editPreview()?.totalBags).toBe(25);
    expect(comp.editPreview()?.totalPaise).toBe(3_325_000);
    expect(comp.editPreview()?.effectivePaidPaise).toBe(2_000_000);
    expect(comp.editPreview()?.balancePaise).toBe(1_325_000);
    expect(comp.editPreview()?.paidAdjusted).toBe(false);

    comp.submitEdit();
    fixture.detectChanges();

    expect(comp.editingGroup()).toBeNull();
    expect(ledger.getProductStockBags(ProductType.SANNA_MEDIUM)).toBe(initialSannaStock - 10);
    expect(ledger.getProductStockBags(ProductType.RASI)).toBe(initialRasiStock + 5);

    const updatedBatch = comp.groupedInventory().find((g) => g.groupKey === '2026-12-02')!;
    expect(updatedBatch.lines.length).toBe(2);
    expect(updatedBatch.totalBags).toBe(25);
    expect(updatedBatch.totalAmountPaise).toBe(3_325_000);
    expect(updatedBatch.paidAmountPaise).toBe(2_000_000);
    expect(updatedBatch.balanceDuePaise).toBe(1_325_000);

    // Editing a settled batch downward caps recorded paid & syncs paymentRecords
    const octMediumBatch = comp.groupedInventory().find((g) => g.groupKey === '2026-10-14')!; // Medium 15b @ ₹48 = ₹18,000 paid full (12b sold -> min 12b)
    comp.openEditModal(octMediumBatch);
    fixture.detectChanges();

    const mediumCtrl = comp.getEditProductLineControl(ProductType.MEDIUM);
    mediumCtrl.controls.bags.setValue(12);
    mediumCtrl.controls.ratePerKgRupees.setValue(45); // 12 * 25 * 45 = ₹13,500 (< ₹18,000 paid)
    fixture.detectChanges();

    expect(comp.editPreview()?.paidAdjusted).toBe(true);
    expect(comp.editPreview()?.effectivePaidPaise).toBe(1_350_000);

    comp.submitEdit();
    fixture.detectChanges();

    const revisedOctBatch = comp.groupedInventory().find((g) => g.groupKey === '2026-10-14')!;
    expect(revisedOctBatch.totalAmountPaise).toBe(1_350_000);
    expect(revisedOctBatch.paidAmountPaise).toBe(1_350_000);
    expect(revisedOctBatch.balanceDuePaise).toBe(0);
    const batchPaymentSum = ledger
      .getPaymentsForTargets(
        'INVENTORY',
        revisedOctBatch.lines.map((l) => l.id),
      )
      .reduce((s, p) => s + p.amountPaise, 0);
    expect(batchPaymentSum).toBe(1_350_000);
  });

  it('provides per-client Edit button in New Client Order dropdown with edit-mode Delete option', async () => {
    await TestBed.configureTestingModule({
      imports: [CreateOrderModalComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    const cliA = ledger.saveParty({
      name: 'Editable Client',
      type: PartyType.CLIENT,
      location: 'Yeshwantpura',
    }).data!;
    const cliB = ledger.saveParty({
      name: 'Protected Client',
      type: PartyType.CLIENT,
      location: 'Anti Pete',
    }).data!;

    // Link an order to cliB so deletion is guarded while cliA can be freely deleted
    ledger.addInventoryEntry({
      date: '2026-12-10',
      sourceId: 'src-1',
      productType: ProductType.RASI,
      bags: 5,
      ratePerKgPaise: 5000,
      paymentMode: PaymentMode.PARTIAL_PAYMENT,
      paidAmountPaise: 0,
    });
    ledger.addClientOrder({
      date: '2026-12-11',
      clientId: cliB.id,
      productType: ProductType.RASI,
      bags: 1,
      ratePerKgPaise: 6000,
      paymentMode: PaymentMode.FULL_PAYMENT,
      paidAmountPaise: 150_000,
    });

    ledger.openCreateOrderModal();
    const fixture = TestBed.createComponent(CreateOrderModalComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    // In add mode, Delete button must NOT appear
    comp.openAddClientModal();
    fixture.detectChanges();
    expect(el.querySelector('[data-delete-client-btn]')).toBeNull();
    comp.closePartyModal();
    fixture.detectChanges();

    // Open client dropdown and click Edit button for cliA
    comp.toggleClientDropdown();
    fixture.detectChanges();
    const editBtnA = el.querySelector(
      `button[data-edit-client="${cliA.id}"]`,
    ) as HTMLButtonElement;
    expect(editBtnA).not.toBeNull();
    editBtnA.click();
    fixture.detectChanges();

    expect(comp.showAddClientModal()).toBe(true);
    expect(comp.editingClient()?.id).toBe(cliA.id);
    expect(el.textContent).toContain('Edit Client Profile');
    expect(el.querySelector('[data-delete-client-btn]')).not.toBeNull();

    // Update name via PartyFormModalComponent
    const partyModal = fixture.debugElement.children
      .find((de) => de.componentInstance instanceof PartyFormModalComponent)
      ?.componentInstance as PartyFormModalComponent;
    partyModal.partyForm.controls.name.setValue('Renamed Client');
    partyModal.submitParty();
    fixture.detectChanges();

    expect(comp.showAddClientModal()).toBe(false);
    expect(ledger.getPartyName(cliA.id)).toBe('Renamed Client');
    expect(comp.selectedClient()?.id).toBe(cliA.id);

    // Re-open edit mode for cliA and delete via inline confirmation
    comp.toggleClientDropdown();
    fixture.detectChanges();
    (el.querySelector(`button[data-edit-client="${cliA.id}"]`) as HTMLButtonElement).click();
    fixture.detectChanges();

    (el.querySelector('[data-delete-client-btn]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-confirm-delete-client-bar]')).not.toBeNull();

    (el.querySelector('[data-confirm-delete-client-btn]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(ledger.clients().some((c) => c.id === cliA.id)).toBe(false);
    expect(comp.showAddClientModal()).toBe(false);
    expect(comp.orderForm.controls.clientId.value).toBe(cliB.id);

    // Attempting to delete cliB (which has an order) shows error and keeps client intact
    comp.openEditClientModal(cliB);
    fixture.detectChanges();
    (el.querySelector('[data-delete-client-btn]') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el.querySelector('[data-confirm-delete-client-btn]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(ledger.clients().some((c) => c.id === cliB.id)).toBe(true);
    expect(el.textContent).toContain('Cannot delete Protected Client');
  });

  it('shows Wastage strictly by client without product type and updates Log Wastage Order Ref per client', async () => {
    await TestBed.configureTestingModule({
      imports: [WastageTabComponent, OrdersTabComponent, CollectionTabComponent, InventoryTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);

    const fixture = TestBed.createComponent(WastageTabComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    // Wastage table & filters have NO Product column and NO Product Type filter
    const headers = Array.from(el.querySelectorAll('thead th')).map((th) =>
      th.textContent?.trim(),
    );
    expect(headers[0]).toBe('Client');
    expect(headers).not.toContain('Product');
    expect(el.querySelector('select[aria-label="Filter wastage by product type"]')).toBeNull();

    // Open Log Wastage modal -> Product Type field removed; Order Ref updates per selected client
    comp.openWastageModal();
    fixture.detectChanges();
    expect(el.textContent).not.toContain('Product Type');

    // Select cli-1 (Annapurna Traders: 2 orders in seed -> 12 Oct, 26 & 04 Dec, 26)
    comp.wastageForm.controls.clientId.setValue('cli-1');
    comp.onClientChanged();
    fixture.detectChanges();

    const orderRefOptions1 = Array.from(
      el.querySelectorAll('select[aria-label="Wastage order reference"] option'),
    ).map((o) => o.textContent?.trim());
    expect(orderRefOptions1.length).toBe(3); // "No specific order" + 2 cli-1 orders
    expect(orderRefOptions1[1]).toContain('04 Dec, 26 Annapurna Traders - 10 bags (₹15,000.00)');
    expect(orderRefOptions1[2]).toContain('12 Oct, 26 Annapurna Traders - 18 bags (₹25,200.00)');
    expect(orderRefOptions1.join(' ')).not.toContain('Rasi');
    expect(orderRefOptions1.join(' ')).not.toContain('Sanna Medium');

    // Select an order ref for cli-1, then switch to cli-2 -> orderId resets and options update to cli-2's order
    const firstCli1OrderId = comp.clientOrderGroupsForSelectedClient()[0].orderId;
    comp.wastageForm.controls.orderId.setValue(firstCli1OrderId);
    comp.wastageForm.controls.clientId.setValue('cli-2');
    comp.onClientChanged();
    fixture.detectChanges();

    expect(comp.wastageForm.controls.orderId.value).toBe('');
    const orderRefOptions2 = Array.from(
      el.querySelectorAll('select[aria-label="Wastage order reference"] option'),
    ).map((o) => o.textContent?.trim());
    expect(orderRefOptions2.length).toBe(3); // "No specific order" + 2 cli-2 orders (09 Dec, 26 & 22 Oct, 26)
    expect(orderRefOptions2[1]).toContain('09 Dec, 26 Sri Lakshmi Stores - 4 bags (₹6,000.00)');
    expect(orderRefOptions2[2]).toContain('22 Oct, 26 Sri Lakshmi Stores - 12 bags (₹16,500.00)');
    expect(orderRefOptions2.join(' ')).not.toContain('04 Dec, 26');

    // Select cli-1's partial order (ord-5: ₹15,000 total, ₹8,000 paid, ₹7,000 due) and apply 10 kg @ ₹50/kg = ₹500 deduction
    comp.wastageForm.controls.clientId.setValue('cli-1');
    comp.onClientChanged();
    fixture.detectChanges();
    const ord5Id = comp.clientOrderGroupsForSelectedClient()[0].orderId; // ord-5
    comp.wastageForm.controls.orderId.setValue(ord5Id);
    comp.onOrderRefChanged();
    fixture.detectChanges();
    // Auto-fills order's selling rate (₹60/kg), and allows user to customize it to ₹50/kg
    expect(comp.wastageForm.controls.wastageRateRupees.value).toBe(60);

    const initialNetInventoryCost = ledger.netInventoryCostPaise();
    const initialNetSourcePayable = ledger.netSourcePayablePaise();

    comp.wastageForm.patchValue({
      wastageKg: 10,
      wastageRateRupees: 50,
      sourceRateRupees: 26,
      notes: 'Moisture damage',
    });
    fixture.detectChanges();
    expect(comp.liveClientWastageCostPaise()).toBe(50_000); // 10 kg * ₹50 = ₹500 (client order only)
    expect(comp.liveSourceDeductionPaise()).toBe(26_000); // 10 kg * ₹26 = ₹260 (inventory cost only)
    expect(el.querySelector('[data-live-wastage-order-deduction]')?.textContent).toContain(
      '-₹500.00',
    );
    expect(el.querySelector('[data-live-wastage-source-deduction]')?.textContent).toContain(
      '-₹260.00',
    );

    comp.submitWastage();
    fixture.detectChanges();

    expect(comp.showWastageModal()).toBe(false);
    const newest = ledger.wastageEntries()[0];
    expect(newest.clientId).toBe('cli-1');
    expect(newest.orderId).toBe(ord5Id);
    expect(newest.wastageGrams).toBe(10_000);
    expect(newest.clientRatePerKgPaise).toBe(5000);
    expect(newest.clientDeductionAmountPaise).toBe(50_000);
    expect(newest.sourceSaleRatePerKgPaise).toBe(2600);
    expect(newest.deductionAmountPaise).toBe(26_000);

    // Client wastage rate is ONLY deducted from linked order ord-5 (₹15,000 -> ₹14,500, balance ₹7,000 -> ₹6,500)
    const updatedOrd5 = ledger.clientOrders().find((o) => o.id === ord5Id)!;
    expect(updatedOrd5.wastageDeductionPaise).toBe(50_000);
    expect(updatedOrd5.totalAmountPaise).toBe(1_450_000);
    expect(updatedOrd5.balanceDuePaise).toBe(650_000);

    // Source rate is ONLY deducted from total inventory cost & net source payable (-₹260.00, NOT -₹500.00)
    expect(ledger.netInventoryCostPaise()).toBe(initialNetInventoryCost - 26_000);
    expect(ledger.netSourcePayablePaise()).toBe(initialNetSourcePayable - 26_000);

    // Orders table shows ONLY client wastage rate (₹50.00/kg) & deduction (-₹500.00), NOT source rate (₹26.00/kg)
    const ordersFixture = TestBed.createComponent(OrdersTabComponent);
    ordersFixture.detectChanges();
    const ordGroupEl = ordersFixture.nativeElement.querySelector(
      'tbody[data-order-group="cli-1|2026-12-04"]',
    ) as HTMLElement;
    expect(ordGroupEl).not.toBeNull();
    const orderTotalCell = ordGroupEl.querySelector('[data-order-total-cell]') as HTMLElement;
    expect(orderTotalCell.textContent).toContain('₹15,000.00');
    expect(orderTotalCell.textContent).toContain('₹14,500.00');
    expect(orderTotalCell.querySelector('[data-order-wastage-deduction]')?.textContent).toContain(
      'Wastage: -₹500.00',
    );
    expect(orderTotalCell.querySelector('[data-order-wastage-deduction]')?.textContent).toContain(
      '₹50.00/kg',
    );
    expect(orderTotalCell.textContent).not.toContain('₹26.00');
    expect(orderTotalCell.textContent).not.toContain('₹260.00');

    // Collections table shows ONLY client wastage rate (@ ₹50.00/kg) & deduction (-₹500.00), NOT source rate
    const collFixture = TestBed.createComponent(CollectionTabComponent);
    collFixture.detectChanges();
    const collRows = Array.from(
      collFixture.nativeElement.querySelectorAll('tbody tr') as NodeListOf<HTMLTableRowElement>,
    );
    const cli1Row = collRows.find((r) => r.textContent?.includes('Annapurna Traders'))!;
    expect(cli1Row).toBeTruthy();
    const collWastageCell = cli1Row.querySelector('[data-collection-wastage-cell]') as HTMLElement;
    expect(collWastageCell.textContent).toContain('-₹500.00');
    expect(collWastageCell.textContent).toContain('₹50.00/kg');
    expect(collWastageCell.textContent).not.toContain('₹26.00');
    expect(cli1Row.textContent).toContain('₹39,700.00'); // ₹25,200 + ₹14,500
    expect(cli1Row.textContent).toContain('₹6,500.00'); // reduced from ₹7,000

    // Inventory table shows ONLY source rate (₹26.00/kg) & source deduction (-₹260.00) on net total inventory cost
    const invFixture = TestBed.createComponent(InventoryTabComponent);
    invFixture.detectChanges();
    const invEl: HTMLElement = invFixture.nativeElement;
    const sourceWastageRow = invEl.querySelector(
      `tr[data-inventory-source-wastage-row="${newest.id}"]`,
    ) as HTMLElement;
    expect(sourceWastageRow).not.toBeNull();
    expect(
      sourceWastageRow.querySelector(`[data-source-wastage-rate="${newest.id}"]`)?.textContent,
    ).toContain('₹26.00/kg');
    expect(sourceWastageRow.textContent).toContain('-₹260.00');
    expect(sourceWastageRow.textContent).not.toContain('₹50.00');
    expect(sourceWastageRow.textContent).not.toContain('₹500.00');
    expect(invEl.querySelector('[data-inventory-net-cost-cell]')?.textContent).toContain(
      '₹1,47,925.75', // ₹1,49,500 - ₹1,314.25 (seed) - ₹260.00
    );
    expect(invEl.querySelector('[data-inventory-net-cost-cell]')?.textContent).toContain(
      'Source Ded: -₹1,574.25',
    );
  });

  it('allows editing both rate per kg and bags on client orders with validation and recalculation', async () => {
    await TestBed.configureTestingModule({
      imports: [OrdersTabComponent],
    }).compileComponents();

    const ledger = TestBed.inject(MockLedgerService);
    ledger.resetMockData(false);

    const fixture = TestBed.createComponent(OrdersTabComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;

    // Seed order ord-5: cli-1 on 2026-12-04, Sanna Medium 10 bags @ ₹60/kg = ₹15,000, paid ₹8,000, due ₹7,000
    const targetGroup = comp.filteredOrderGroups().find((g) => g.groupKey === 'cli-1|2026-12-04')!;
    comp.openEditBagsModal(targetGroup);
    fixture.detectChanges();

    const bagsInput = el.querySelector('input[aria-label="Sanna Medium new bags"]');
    const rateInput = el.querySelector('input[aria-label="Sanna Medium new rate per kg"]');
    expect(bagsInput).not.toBeNull();
    expect(rateInput).not.toBeNull();
    expect(comp.editLineControls[0].controls.newRatePerKgRupees.value).toBe(60);

    // Invalid rate (0) should block submission
    comp.editLineControls[0].controls.newRatePerKgRupees.setValue(0);
    fixture.detectChanges();
    expect(comp.editBagsForm.invalid).toBe(true);
    expect(comp.editBagsForm.hasError('invalidRate')).toBe(true);

    // Edit BOTH bags (10 -> 8) and rate (₹60 -> ₹65.50/kg):
    // 8 * 25 * 65.50 = ₹13,100.00 (1,310,000p), paid = ₹8,000 (800,000p) -> due = ₹5,100 (510,000p)
    comp.editLineControls[0].controls.newBags.setValue(8);
    comp.editLineControls[0].controls.newRatePerKgRupees.setValue(65.5);
    fixture.detectChanges();

    expect(comp.editBagsForm.valid).toBe(true);
    expect(comp.editPreview()?.newTotalBags).toBe(8);
    expect(comp.editPreview()?.newGrandTotalPaise).toBe(1_310_000);
    expect(comp.editPreview()?.newBalanceDuePaise).toBe(510_000);

    comp.submitEditBags();
    fixture.detectChanges();

    expect(comp.editingGroup()).toBeNull();
    const updated = ledger.clientOrders().find((o) => o.id === 'ord-5')!;
    expect(updated.bags).toBe(8);
    expect(updated.ratePerKgPaise).toBe(6550);
    expect(updated.totalAmountPaise).toBe(1_310_000);
    expect(updated.balanceDuePaise).toBe(510_000);
    expect(updated.overpaymentPaise).toBe(0);
  });
});
