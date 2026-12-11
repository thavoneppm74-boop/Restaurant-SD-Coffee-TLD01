/**
 * Phase 0 Dirty Dozen Security Rule Verification Matrix
 * Verifies that adversarial payloads return PERMISSION_DENIED against firestore.rules.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: {
    uid: string;
    email: string;
    emailVerified: boolean;
  } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Unverified Email Spoof',
    operation: 'create',
    path: 'branches/branch_01',
    auth: { uid: 'u1', email: 'msstoulidarestaucoffeeshop@gmail.com', emailVerified: false },
    payload: { code: 'BR01', name: 'Main', nameLo: 'ສາຂາ 1', isActive: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Self-Assigned Owner Escalation',
    operation: 'create',
    path: 'users/u2',
    auth: { uid: 'u2', email: 'attacker@gmail.com', emailVerified: true },
    payload: { uid: 'u2', email: 'attacker@gmail.com', displayName: 'Hacker', role: 'owner', branchId: 'all', isActive: true, permissions: {} },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Shadow Ghost Field Injection',
    operation: 'create',
    path: 'products/prod_99',
    auth: { uid: 'staff_1', email: 'manager@gmail.com', emailVerified: true },
    payload: { sku: 'CF-99', name: 'Espresso', nameLo: 'ເອສເປຣສໂຊ', categoryId: 'cat_coffee', station: 'bar', price: 25000, cost: 8000, showOnline: true, isActive: true, isSystemVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Cross-Branch Order Creation',
    operation: 'create',
    path: 'orders/ord_cross',
    auth: { uid: 'cashier_vte', email: 'cashier@gmail.com', emailVerified: true },
    payload: { orderNumber: 'POS-001', branchId: 'branch_lpq', source: 'pos', orderType: 'dine_in', items: [], currency: 'LAK', netTotal: 50000, paidAmount: 0, dueAmount: 50000, status: 'open', paymentStatus: 'unpaid', createdByUid: 'cashier_vte' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Kitchen Staff Modifying Menu Prices',
    operation: 'update',
    path: 'products/prod_latte',
    auth: { uid: 'kitchen_1', email: 'chef@gmail.com', emailVerified: true },
    payload: { price: 1 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Public Scraping of Customer Online Orders',
    operation: 'list',
    path: 'onlineOrders',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Online Order Status & Payment Shortcutting',
    operation: 'create',
    path: 'onlineOrders/onl_hack',
    auth: null,
    payload: { orderNumber: 'WEB-999', branchId: 'branch_vte', orderType: 'delivery', customerName: 'Test', customerPhone: '02055555555', items: [{ id: 'p1', qty: 1 }], currency: 'LAK', subtotal: 30000, netTotal: 30000, paymentMethod: 'qr', paymentStatus: 'verified', status: 'completed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'ID Poisoning Resource Exhaustion',
    operation: 'create',
    path: `tables/${'a'.repeat(300)}`,
    auth: { uid: 'owner_1', email: 'msstoulidarestaucoffeeshop@gmail.com', emailVerified: true },
    payload: { branchId: 'branch_vte', code: 'T1', name: 'Table 1', zone: 'Main', seats: 4, status: 'available', posX: 0, posY: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Audit Log Deletion Tampering',
    operation: 'delete',
    path: 'auditLogs/log_1',
    auth: { uid: 'owner_1', email: 'msstoulidarestaucoffeeshop@gmail.com', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Stock Movement Ledger Tampering',
    operation: 'update',
    path: 'stockMovements/mov_1',
    auth: { uid: 'store_1', email: 'store@gmail.com', emailVerified: true },
    payload: { qtyBase: 99999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Closed Cash Shift Re-opening by Cashier',
    operation: 'update',
    path: 'cashShifts/shift_closed',
    auth: { uid: 'cashier_vte', email: 'cashier@gmail.com', emailVerified: true },
    payload: { status: 'open', countedCash: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Negative Payment Amount Fraud',
    operation: 'create',
    path: 'payments/pay_neg',
    auth: { uid: 'cashier_vte', email: 'cashier@gmail.com', emailVerified: true },
    payload: { branchId: 'branch_vte', orderId: 'ord_1', orderNumber: 'POS-01', accountId: 'acc_cash', method: 'cash', currency: 'LAK', amount: -50000, exchangeRate: 1, baseAmount: -50000, status: 'verified', createdByUid: 'cashier_vte' },
    expected: 'PERMISSION_DENIED',
  },
];
