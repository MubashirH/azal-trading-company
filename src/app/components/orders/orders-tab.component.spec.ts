import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { PRODUCT_TYPES, PartyType, PaymentMode, ProductType } from '../../models/ledger.models';
import { MockLedgerService } from '../../services/mock-ledger.service';
import { getTodayIsoDate } from '../../utils/ledger-math.util';
import { DashboardComponent } from '../dashboard/dashboard.component';
import { AddInventoryModalComponent } from '../inventory/add-inventory-modal.component';
import { InventoryTabComponent } from '../inventory/inventory-tab.component';
import { WastageTabComponent } from '../wastage/wastage-tab.component';
import { CreateOrderModalComponent } from './create-order-modal.component';
import { OrdersTabComponent } from './orders-tab.component';

describe('Modal-gated forms, Dashboard New Order & Client Orders table', () => {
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
    expect(headers).not.toContain('Kg');
    expect(headers.length).toBe(11);

    const firstTh = el.querySelector('thead th');
    expect(firstTh?.className).toContain('sticky');
    expect(firstTh?.className).toContain('left-0');
    expect(firstTh?.className).toContain('w-[96px]');

    const productTh = el.querySelectorAll('thead th')[2];
    expect(productTh?.className).toContain('w-[92px]');

    // Dates render in D.MM.YY format (e.g., 2026-12-09 -> 9.12.26)
    expect(el.textContent).toContain('9.12.26');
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

    fixture.componentInstance.openAddInventoryModal();
    fixture.detectChanges();

    const modalComp = fixture.debugElement.children
      .find((de) => de.componentInstance instanceof AddInventoryModalComponent)
      ?.componentInstance as AddInventoryModalComponent;
    expect(modalComp.inventoryForm.controls.date.value).toBe(getTodayIsoDate());
    expect(modalComp.inventoryForm.controls.paymentMode.value).toBe(PaymentMode.PARTIAL_PAYMENT);
    expect(fixture.nativeElement.textContent).not.toContain('Single Source');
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

    // Action & Status starts with product-type ordered bag counts, followed by 3 action cards
    const productButtons = Array.from(
      el.querySelectorAll('.sm\\:grid-cols-4 button') as NodeListOf<HTMLButtonElement>,
    );
    expect(productButtons.length).toBe(PRODUCT_TYPES.length);
    expect(productButtons[0]?.textContent).toContain('Rasi');
    expect(productButtons[0]?.textContent).toContain('38');

    const actionButtons = Array.from(
      el.querySelectorAll('.sm\\:grid-cols-3 button') as NodeListOf<HTMLButtonElement>,
    );
    expect(actionButtons.length).toBe(3);
    expect(actionButtons[0]?.textContent).toContain("Today's Orders");
    expect(actionButtons[1]?.textContent).toContain("Today's Payments Received");
    expect(actionButtons[2]?.textContent).toContain('Current Stock');

    // Clicking Today's Orders navigates to orders with today's date filter
    actionButtons[0].click();
    expect(ledger.activeTab()).toBe('orders');
    expect(ledger.orderDateFilter()).toBe(getTodayIsoDate());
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

    // All 4 product types have their own dedicated bags & rate inputs (no single product select)
    const productRows = el.querySelectorAll('[data-product-row]');
    expect(productRows.length).toBe(PRODUCT_TYPES.length);
    for (const pt of PRODUCT_TYPES) {
      expect(el.querySelector(`input[aria-label="${pt} bags"]`)).not.toBeNull();
      expect(el.querySelector(`input[aria-label="${pt} rate per kg"]`)).not.toBeNull();
    }

    // Initially invalid until at least 1 product has bags entered
    expect(comp.orderForm.invalid).toBe(true);
    expect(comp.orderForm.hasError('noProductsSelected')).toBe(true);

    // Entering bags without a rate triggers missingRate validation
    const rasiRow = comp.getProductLineControl(ProductType.RASI);
    rasiRow.controls.bags.setValue(2);
    fixture.detectChanges();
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

    // Row 1 has all 11 cells with rowspan=2 on Client, Date, Order Total, Paid, Balance, Status, Actions
    const row1Cells = Array.from(rows[0].querySelectorAll('td'));
    expect(row1Cells.length).toBe(11);
    expect(row1Cells[0].getAttribute('rowspan')).toBe('2'); // Client
    expect(row1Cells[0].textContent).toContain('Annapurna Traders');
    expect(row1Cells[1].getAttribute('rowspan')).toBe('2'); // Date
    expect(row1Cells[1].textContent?.trim()).toBe('14.12.26');
    expect(row1Cells[2].textContent).toContain('Rasi');
    expect(row1Cells[5].textContent).toContain('₹3,125.00'); // Line Total 1
    expect(row1Cells[6].getAttribute('rowspan')).toBe('2'); // Accumulated Order Total
    expect(row1Cells[6].textContent).toContain('₹8,375.00');
    expect(row1Cells[7].getAttribute('rowspan')).toBe('2'); // Paid
    expect(row1Cells[7].textContent).toContain('₹4,000.00');
    expect(row1Cells[8].getAttribute('rowspan')).toBe('2'); // Balance Due
    expect(row1Cells[8].textContent).toContain('₹4,375.00');
    expect(row1Cells[9].getAttribute('rowspan')).toBe('2'); // Status
    expect(row1Cells[9].textContent).toContain('PARTIAL');
    expect(row1Cells[10].getAttribute('rowspan')).toBe('2'); // Actions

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
    expect(el.textContent).toContain('14.12.26');
    expect(el.textContent).toContain('Products (2)');

    comp.confirmDeleteOrder();
    fixture.detectChanges();

    expect(comp.filteredOrderGroups().find((g) => g.groupKey === 'cli-1|2026-12-14')).toBeUndefined();
    expect(ledger.getProductStockBags(ProductType.RASI)).toBe(initialRasiStock);
    expect(ledger.getProductStockBags(ProductType.BEST_RASI)).toBe(initialBestRasiStock);
  });
});
