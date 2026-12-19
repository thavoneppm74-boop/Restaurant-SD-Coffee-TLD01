import type {
  Account,
  Branch,
  BusinessSettings,
  Category,
  Customer,
  DiningTable,
  Employee,
  Ingredient,
  LanguageCode,
  LoyaltyConfig,
  ModifierGroup,
  ModuleKey,
  PermissionsMap,
  Product,
  Recipe,
  Supplier,
  UserRole,
} from '../types/cafe';

export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, PermissionsMap> = {
  owner: {
    dashboard: { view: true, create: true, edit: true, approve: true, delete: true },
    pos: { view: true, create: true, edit: true, approve: true, delete: true },
    tables: { view: true, create: true, edit: true, approve: true, delete: true },
    kds: { view: true, create: true, edit: true, approve: true, delete: true },
    online_orders: { view: true, create: true, edit: true, approve: true, delete: true },
    finance: { view: true, create: true, edit: true, approve: true, delete: true },
    menu: { view: true, create: true, edit: true, approve: true, delete: true },
    recipes: { view: true, create: true, edit: true, approve: true, delete: true },
    inventory: { view: true, create: true, edit: true, approve: true, delete: true },
    purchasing: { view: true, create: true, edit: true, approve: true, delete: true },
    employees: { view: true, create: true, edit: true, approve: true, delete: true },
    members: { view: true, create: true, edit: true, approve: true, delete: true },
    reports: { view: true, create: true, edit: true, approve: true, delete: true },
    settings: { view: true, create: true, edit: true, approve: true, delete: true },
  },
  manager: {
    dashboard: { view: true },
    pos: { view: true, create: true, edit: true, approve: true },
    tables: { view: true, create: true, edit: true, delete: true },
    kds: { view: true, edit: true },
    online_orders: { view: true, edit: true, approve: true },
    finance: { view: true, create: true, edit: true },
    menu: { view: true, create: true, edit: true },
    recipes: { view: true, create: true, edit: true },
    inventory: { view: true, create: true, edit: true },
    purchasing: { view: true, create: true, edit: true, approve: true },
    employees: { view: true, create: true, edit: true },
    members: { view: true, create: true, edit: true },
    reports: { view: true },
    settings: { view: true, edit: true },
  },
  cashier: {
    pos: { view: true, create: true, edit: true },
    tables: { view: true, edit: true },
    kds: { view: true },
    online_orders: { view: true, edit: true },
    members: { view: true, create: true, edit: true },
    reports: { view: true },
  },
  kitchen: {
    kds: { view: true, edit: true },
  },
  store: {
    inventory: { view: true, create: true, edit: true },
    purchasing: { view: true, create: true, edit: true },
    recipes: { view: true },
    reports: { view: true },
  },
  accountant: {
    dashboard: { view: true },
    inventory: { view: true },
    purchasing: { view: true },
    finance: { view: true, create: true, edit: true, approve: true },
    employees: { view: true, edit: true, approve: true },
    reports: { view: true },
  },
};

export const NAV_ITEMS: { key: ModuleKey; num: string; lo: string; en: string }[] = [
  { key: 'pos', num: '01', lo: 'ຂາຍໜ້າຮ້ານ POS', en: 'POS / Sales' },
  { key: 'kds', num: '02', lo: 'ຈໍຄົວ KDS', en: 'Kitchen Display' },
  { key: 'online_orders', num: '03', lo: 'ອໍເດີອອນລາຍ', en: 'Online Orders' },
  { key: 'tables', num: '04', lo: 'ຈັດການໂຕະ', en: 'Tables' },
  { key: 'dashboard', num: '05', lo: 'ພາບລວມ & ລາຍງານ', en: 'Dashboard & Reports' },
  { key: 'finance', num: '06', lo: 'ການເງິນ & ບັນຊີ', en: 'Finance' },
  { key: 'members', num: '07', lo: 'ລະບົບສະມາຊິກ', en: 'Members & Loyalty' },
  { key: 'menu', num: '08', lo: 'ເມນູ & ສິນຄ້າ', en: 'Menu & Products' },
  { key: 'recipes', num: '09', lo: 'ສູດ & ຕົ້ນທຶນ', en: 'Recipes & Costing' },
  { key: 'inventory', num: '10', lo: 'ສາງວັດຖຸດິບ', en: 'Inventory' },
  { key: 'purchasing', num: '11', lo: 'ຈັດຊື້ & ຜູ້ສະໜອງ', en: 'Purchasing' },
  { key: 'employees', num: '12', lo: 'ພະນັກງານ & ເງິນເດືອນ', en: 'Employees & Payroll' },
  { key: 'reports', num: '13', lo: 'ລາຍງານ & ທົດສອບ', en: 'Reports & UAT' },
  { key: 'settings', num: '14', lo: 'ຕັ້ງຄ່າ & ຄວາມປອດໄພ', en: 'Settings & Security' },
];

export const ROLE_LABELS: Record<UserRole, { lo: string; en: string }> = {
  owner: { lo: 'ເຈົ້າຂອງຮ້ານ', en: 'Owner' },
  manager: { lo: 'ຜູ້ຈັດການ', en: 'Manager' },
  cashier: { lo: 'ພະນັກງານເກັບເງິນ', en: 'Cashier' },
  kitchen: { lo: 'ຄົວ / ບາກາເຟ', en: 'Kitchen / Bar' },
  store: { lo: 'ພະນັກງານສາງ', en: 'Storekeeper' },
  accountant: { lo: 'ບັນຊີ', en: 'Accountant' },
};

export const UAT_CHECKLIST_ITEMS: { id: string; group: string; groupLo: string; groupEn: string; labelLo: string; labelEn: string }[] = [
  { id: 'A1', group: 'A', groupLo: 'ກ. ລະບົບບັນຊີ ແລະ ຄວາມປອດໄພ', groupEn: 'A. Accounts & Security', labelLo: 'ເຂົ້າ / ອອກລະບົບ ແລະ ສິດທຸກຕຳແໜ່ງ (ເຈົ້າຂອງ, ຜູ້ຈັດການ, ເກັບເງິນ, ຄົວ, ສາງ)', labelEn: 'Login/Logout & RBAC permissions for all roles' },
  { id: 'A2', group: 'A', groupLo: 'ກ. ລະບົບບັນຊີ ແລະ ຄວາມປອດໄພ', groupEn: 'A. Accounts & Security', labelLo: 'ຜູ້ໃຊ້ສາຂາ ກ ບໍ່ສາມາດເຫັນຂໍ້ມູນສາຂາທີ່ບໍ່ມີສິດ', labelEn: 'Branch A user cannot access other branch records' },
  { id: 'A3', group: 'A', groupLo: 'ກ. ລະບົບບັນຊີ ແລະ ຄວາມປອດໄພ', groupEn: 'A. Accounts & Security', labelLo: 'ທຸລະກິດ ກ ບໍ່ສາມາດເຫັນຂໍ້ມູນທຸລະກິດ ຂ (ແຍກລະບົບຖານຂໍ້ມູນ)', labelEn: 'Business isolation via separate Firebase Project' },
  { id: 'A4', group: 'A', groupLo: 'ກ. ລະບົບບັນຊີ ແລະ ຄວາມປອດໄພ', groupEn: 'A. Accounts & Security', labelLo: 'ທົດສອບການອະນຸມັດ ແລະ ບັນທຶກປະຫວັດການນຳໃຊ້', labelEn: 'Approval workflows and immutable Audit Log' },

  { id: 'B1', group: 'B', groupLo: 'ຂ. ຂາຍໜ້າຮ້ານ, ໂຕະ ແລະ ຄົວ', groupEn: 'B. POS, Tables & KDS', labelLo: 'ສ້າງອໍເດີ, ເພີ່ມ/ຍົກເລີກລາຍການກ່ອນປິດບິນ', labelEn: 'Create POS order, add/void items before closing' },
  { id: 'B2', group: 'B', groupLo: 'ຂ. ຂາຍໜ້າຮ້ານ, ໂຕະ ແລະ ຄົວ', groupEn: 'B. POS, Tables & KDS', labelLo: 'ຍ້າຍໂຕະ, ແຍກບິນ, ລວມບິນ', labelEn: 'Move table, split bill, merge bills' },
  { id: 'B3', group: 'B', groupLo: 'ຂ. ຂາຍໜ້າຮ້ານ, ໂຕະ ແລະ ຄົວ', groupEn: 'B. POS, Tables & KDS', labelLo: 'ສົ່ງລາຍການເຂົ້າສະຖານີປຸງແຕ່ງທີ່ຖືກຕ້ອງ (ຄົວ / ບາ / ຂອງຫວານ)', labelEn: 'Route items to correct KDS station' },
  { id: 'B4', group: 'B', groupLo: 'ຂ. ຂາຍໜ້າຮ້ານ, ໂຕະ ແລະ ຄົວ', groupEn: 'B. POS, Tables & KDS', labelLo: 'ຈໍຄົວອັບເດດສະຖານະ ແລະ ພິມໃບອໍເດີບໍ່ຊ້ຳ', labelEn: 'KDS status updates and non-duplicate ticket print' },

  { id: 'C1', group: 'C', groupLo: 'ຄ. ເງິນ ແລະ ສະກຸນເງິນ', groupEn: 'C. Money & Currencies', labelLo: 'ທົດສອບສະກຸນເງິນ LAK, THB, USD ແລະ ອັດຕາແລກປ່ຽນ', labelEn: 'Multi-currency LAK/THB/USD & frozen exchange rates' },
  { id: 'C2', group: 'C', groupLo: 'ຄ. ເງິນ ແລະ ສະກຸນເງິນ', groupEn: 'C. Money & Currencies', labelLo: 'ຮັບເງິນສົດ, ໂອນ, QR ແລະ ຮັບບາງສ່ວນ', labelEn: 'Cash, Bank Transfer, QR manual verification & partial payments' },
  { id: 'C3', group: 'C', groupLo: 'ຄ. ເງິນ ແລະ ສະກຸນເງິນ', groupEn: 'C. Money & Currencies', labelLo: 'ທົດສອບເງິນທອນ, ຍອດຄ້າງ ແລະ ການຄືນເງິນ', labelEn: 'Change calculation, due balance, and refund logging' },
  { id: 'C4', group: 'C', groupLo: 'ຄ. ເງິນ ແລະ ສະກຸນເງິນ', groupEn: 'C. Money & Currencies', labelLo: 'ກວດວ່າລາຍງານບໍ່ນັບໜີ້ຄ້າງເປັນເງິນຮັບຈິງ', labelEn: 'Receivables are never counted as actual cash received' },

  { id: 'D1', group: 'D', groupLo: 'ງ. ສາງ ແລະ ຈັດຊື້', groupEn: 'D. Inventory & Purchasing', labelLo: 'ທົດສອບສູດອາຫານ ແລະ ການຫັກສາງອັດຕະໂນມັດ', labelEn: 'Recipe BOM deduction on completed sale' },
  { id: 'D2', group: 'D', groupLo: 'ງ. ສາງ ແລະ ຈັດຊື້', groupEn: 'D. Inventory & Purchasing', labelLo: 'ຮັບສິນຄ້າບາງສ່ວນ, ໂອນສາງ ແລະ ນັບສາງ', labelEn: 'Partial PO receiving, branch transfer & stock count' },
  { id: 'D3', group: 'D', groupLo: 'ງ. ສາງ ແລະ ຈັດຊື້', groupEn: 'D. Inventory & Purchasing', labelLo: 'ທົດສອບວັນໝົດອາຍຸ (FEFO) ແລະ ຂອງເສຍ', labelEn: 'FEFO expiry batch deduction and spoilage logging' },
  { id: 'D4', group: 'D', groupLo: 'ງ. ສາງ ແລະ ຈັດຊື້', groupEn: 'D. Inventory & Purchasing', labelLo: 'ກວດຕົ້ນທຶນສະເລ່ຍ (WAC) ແລະ ບໍ່ຫັກສາງຊ້ຳ', labelEn: 'Weighted Average Cost & zero duplicate stock deduction' },

  { id: 'E1', group: 'E', groupLo: 'ຈ. ການເງິນ ແລະ ພະນັກງານ', groupEn: 'E. Finance & Payroll', labelLo: 'ກວດລາຍຮັບ, ລາຍຈ່າຍ, ກຳໄລ ແລະ ໜີ້ຄ້າງ', labelEn: 'P&L revenue, COGS, expenses, gross & net profit check' },
  { id: 'E2', group: 'E', groupLo: 'ຈ. ການເງິນ ແລະ ພະນັກງານ', groupEn: 'E. Finance & Payroll', labelLo: 'ທົດສອບເປີດ/ປິດກະເງິນສົດ', labelEn: 'Cash Shift open, expected vs counted cash variance' },
  { id: 'E3', group: 'E', groupLo: 'ຈ. ການເງິນ ແລະ ພະນັກງານ', groupEn: 'E. Finance & Payroll', labelLo: 'ຄິດເງິນເດືອນ, ລ່ວງເວລາ, ໂບນັດ, ເງິນລ່ວງໜ້າ ແລະ ການຫັກເງິນ', labelEn: 'Payroll calculation with OT, bonus, advance & deductions' },
  { id: 'E4', group: 'E', groupLo: 'ຈ. ການເງິນ ແລະ ພະນັກງານ', groupEn: 'E. Finance & Payroll', labelLo: 'ກວດວ່າເງິນລ່ວງໜ້າບໍ່ຖືກນັບຊ້ຳໃນລາຍຈ່າຍ', labelEn: 'Salary advances are not double-counted in expenses' },

  { id: 'F1', group: 'F', groupLo: 'ສ. ອອນລາຍ, ແອັບ ແລະ ການກູ້ຄືນ', groupEn: 'F. Online, App & Recovery', labelLo: 'ທົດສອບອໍເດີອອນລາຍຈາກລູກຄ້າເຖິງລະບົບຂາຍ & ຄົວ', labelEn: 'End-to-end Customer Online Order to Staff POS & KDS' },
  { id: 'F2', group: 'F', groupLo: 'ສ. ອອນລາຍ, ແອັບ ແລະ ການກູ້ຄືນ', groupEn: 'F. Online, App & Recovery', labelLo: 'ທົດສອບໜ້າຈໍໃນຄອມພິວເຕີ, ແທັບເລັດ ແລະ ມືຖື', labelEn: 'Responsive layout across PC, Tablet & Mobile' },
  { id: 'F3', group: 'F', groupLo: 'ສ. ອອນລາຍ, ແອັບ ແລະ ການກູ້ຄືນ', groupEn: 'F. Online, App & Recovery', labelLo: 'ຕິດຕັ້ງແອັບ Windows, ອັບເດດ ແລະ ເປີດໃຊ້ງານ', labelEn: 'Windows Installable App (PWA) & auto-update' },
  { id: 'F4', group: 'F', groupLo: 'ສ. ອອນລາຍ, ແອັບ ແລະ ການກູ້ຄືນ', groupEn: 'F. Online, App & Recovery', labelLo: 'ທົດສອບການພິມບິນ, ຂາຍຕອນບໍ່ມີເນັດ, ສຳຮອງ ແລະ ກູ້ຄືນຂໍ້ມູນ', labelEn: 'Receipt/KDS print, Offline POS queue sync, Backup/Restore' },
];

export const DEFAULT_LOYALTY_CONFIG: LoyaltyConfig = {
  lakPerEarnPoint: 10000,
  lakPerRedeemPoint: 1000,
  minRedeemPoints: 10,
  welcomeBonusPoints: 20,
  tiers: {
    bronze: { minPoints: 0, discountPercent: 0 },
    silver: { minPoints: 100, discountPercent: 3 },
    gold: { minPoints: 350, discountPercent: 6 },
    vip: { minPoints: 1000, discountPercent: 10 },
  },
};

export const DEFAULT_BUSINESS_SETTINGS: Omit<BusinessSettings, 'id' | 'updatedByUid'> = {
  businessName: 'Restaurant and SD Coffee TLD',
  businessNameLo: 'Restaurant and SD Coffee TLD',
  tagline: 'Restaurant and SD Coffee TLD — Specialty Coffee & Artisanal Cuisine',
  baseCurrency: 'LAK',
  exchangeRates: {
    LAK: 1,
    THB: 650,
    USD: 22000,
  },
  taxRate: 7,
  serviceChargeRate: 0,
  receiptFooter: 'ຂອບໃຈທີ່ອຸດໜູນ · Thank you for dining with us',
  printerConfig: {
    receiptWidth: '80mm',
    autoPrintKitchen: true,
    cashDrawerPulse: true,
    barcodePrefix: '',
  },
  loyaltyConfig: DEFAULT_LOYALTY_CONFIG,
  posAutoHideSeconds: 0,
  managerPin: '',
  soundAlerts: {
    onlineOrderEnabled: true,
    newOrderEnabled: true,
    readyOrderEnabled: true,
  },
};

export const SEED_BRANCHES: Branch[] = [
  {
    id: 'branch_vte',
    code: 'VTE01',
    name: 'Vientiane Flagship',
    nameLo: 'ສາຂາ ວຽງຈັນ (ສີຫອມ)',
    address: 'Chao Anou Rd, Chanthabouly, Vientiane',
    phone: '020 5588 1122',
    openHours: '07:00 - 22:00',
    isActive: true,
  },
  {
    id: 'branch_say',
    code: 'SAY02',
    name: 'Saysettha Garden Café',
    nameLo: 'ສາຂາ ໄຊເສດຖາ (ສວນກາເຟ)',
    address: 'Phonethan Rd, Saysettha, Vientiane',
    phone: '020 5588 3344',
    openHours: '07:30 - 21:30',
    isActive: true,
  },
];

export const SEED_CATEGORIES: Category[] = [
  { id: 'cat_coffee', name: 'Coffee', nameLo: 'ກາເຟ', sortOrder: 1, isActive: true },
  { id: 'cat_tea', name: 'Tea', nameLo: 'ຊາ', sortOrder: 2, isActive: true },
  { id: 'cat_drinks', name: 'Drinks', nameLo: 'ເຄື່ອງດື່ມອື່ນໆ', sortOrder: 3, isActive: true },
  { id: 'cat_food', name: 'Food', nameLo: 'ອາຫານຈານດຽວ', sortOrder: 4, isActive: true },
  { id: 'cat_noodles', name: 'Noodles', nameLo: 'ເສັ້ນ / ພາສຕ້າ', sortOrder: 5, isActive: true },
  { id: 'cat_snacks', name: 'Snacks', nameLo: 'ຂອງກິນຫຼິ້ນ', sortOrder: 6, isActive: true },
  { id: 'cat_desserts', name: 'Desserts', nameLo: 'ເບເກີຣີ ແລະ ຂອງຫວານ', sortOrder: 7, isActive: true },
];

export const SEED_MODIFIERS: ModifierGroup[] = [
  {
    id: 'mod_size',
    name: 'Cup Size',
    nameLo: 'ຂະໜາດຈອກ',
    required: true,
    multiSelect: false,
    options: [
      { id: 'sz_s', name: 'Small (S)', nameLo: 'ນ້ອຍ (S)', priceDelta: 0 },
      { id: 'sz_m', name: 'Medium (M)', nameLo: 'ກາງ (M)', priceDelta: 5000 },
      { id: 'sz_l', name: 'Large (L)', nameLo: 'ໃຫຍ່ (L)', priceDelta: 10000 },
    ],
  },
  {
    id: 'mod_milk',
    name: 'Milk Choice',
    nameLo: 'ປະເພດນົມ',
    required: false,
    multiSelect: false,
    options: [
      { id: 'mk_fresh', name: 'Fresh Dairy Milk', nameLo: 'ນົມສົດ', priceDelta: 0 },
      { id: 'mk_oat', name: 'Oat Milk', nameLo: 'ນົມໂອ໊ດ', priceDelta: 8000 },
      { id: 'mk_soy', name: 'Soy Milk', nameLo: 'ນົມຖົ່ວເຫຼືອງ', priceDelta: 5000 },
    ],
  },
  {
    id: 'mod_shots',
    name: 'Espresso & Toppings',
    nameLo: 'ເພີ່ມ Shot / Topping',
    required: false,
    multiSelect: true,
    options: [
      { id: 'ex_shot', name: 'Extra Espresso Shot', nameLo: 'ເພີ່ມ 1 Shot', priceDelta: 8000 },
      { id: 'ex_cream', name: 'Salted Cream Foam', nameLo: 'ຟອງຄຣີມເຄັມ', priceDelta: 7000 },
      { id: 'ex_boba', name: 'Brown Sugar Jelly', nameLo: 'ວຸ້ນນ້ຳຕານດຳ', priceDelta: 6000 },
    ],
  },
  {
    id: 'mod_temp',
    name: 'Serving / Temperature',
    nameLo: 'ອຸນຫະພູມ / ການເສີບ',
    required: false,
    multiSelect: false,
    options: [
      { id: 'tmp_iced', name: 'Iced', nameLo: 'ເຢັນ (ໃສ່ນ້ຳກ້ອນ)', priceDelta: 0 },
      { id: 'tmp_hot', name: 'Hot', nameLo: 'ຮ້ອນ', priceDelta: 0 },
      { id: 'tmp_chilled', name: 'Chilled', nameLo: 'ແຊ່ເຢັນ', priceDelta: 0 },
      { id: 'tmp_room', name: 'Unchilled / Room Temp', nameLo: 'ບໍ່ແຊ່ (ທຳມະດາ)', priceDelta: 0 },
    ],
  },
  {
    id: 'mod_container',
    name: 'Serving Container',
    nameLo: 'ພາຊະນະ / ຮູບແບບ',
    required: false,
    multiSelect: false,
    options: [
      { id: 'cnt_cup', name: 'Cup', nameLo: 'ຈອກ', priceDelta: 0 },
      { id: 'cnt_bottle', name: 'Bottle', nameLo: 'ແກ້ວ (ຂວດ)', priceDelta: 0 },
      { id: 'cnt_can', name: 'Can', nameLo: 'ປ໊ອງ', priceDelta: 0 },
    ],
  },
  {
    id: 'mod_spice',
    name: 'Spice Level',
    nameLo: 'ລະດັບຄວາມເຜັດ',
    required: false,
    multiSelect: false,
    options: [
      { id: 'sp_none', name: 'No Chili', nameLo: 'ບໍ່ເຜັດ', priceDelta: 0 },
      { id: 'sp_mild', name: 'Mild', nameLo: 'ເຜັດໜ້ອຍ', priceDelta: 0 },
      { id: 'sp_hot', name: 'Spicy', nameLo: 'ເຜັດກາງ-ຫຼາຍ', priceDelta: 0 },
    ],
  },
];

export const SEED_INGREDIENTS: Ingredient[] = [
  {
    id: 'ing_arabica',
    sku: 'ING-001',
    name: 'Bolaven Arabica Beans',
    nameLo: 'ແກ່ນກາເຟອາຣາບິກ້າ ປາກຊ່ອງ',
    category: 'Coffee',
    baseUnit: 'g',
    purchaseUnit: 'kg',
    conversionFactor: 1000,
    minStock: 2000,
    wacCostPerBaseUnit: 220,
    branchStocks: { branch_vte: 8500, branch_say: 5200 },
    batches: [
      { id: 'bat_ar1', qtyBase: 8500, unitCost: 220, expiryDate: '2027-06-30', receivedAt: '2026-11-15' },
    ],
  },
  {
    id: 'ing_milk',
    sku: 'ING-002',
    name: 'Fresh Whole Milk',
    nameLo: 'ນົມສົດພາສເຈີໄຣສ໌',
    category: 'Dairy',
    baseUnit: 'ml',
    purchaseUnit: 'L',
    conversionFactor: 1000,
    minStock: 5000,
    wacCostPerBaseUnit: 28,
    branchStocks: { branch_vte: 18000, branch_say: 12000 },
    batches: [
      { id: 'bat_mk1', qtyBase: 6000, unitCost: 28, expiryDate: '2026-12-06', receivedAt: '2026-11-28' },
      { id: 'bat_mk2', qtyBase: 12000, unitCost: 28, expiryDate: '2026-12-18', receivedAt: '2026-11-30' },
    ],
  },
  {
    id: 'ing_matcha',
    sku: 'ING-003',
    name: 'Uji Ceremonial Matcha Powder',
    nameLo: 'ຜົງມັດຊະແທ້',
    category: 'Tea',
    baseUnit: 'g',
    purchaseUnit: 'bag',
    conversionFactor: 500,
    minStock: 400,
    wacCostPerBaseUnit: 950,
    branchStocks: { branch_vte: 1400, branch_say: 900 },
    batches: [
      { id: 'bat_mt1', qtyBase: 1400, unitCost: 950, expiryDate: '2027-04-15', receivedAt: '2026-11-20' },
    ],
  },
  {
    id: 'ing_cup_16oz',
    sku: 'PKG-001',
    name: '16oz Clear Cup + Lid',
    nameLo: 'ຈອກໃສ 16oz ພ້ອມຝາ',
    category: 'Packaging',
    baseUnit: 'piece',
    purchaseUnit: 'box',
    conversionFactor: 100,
    minStock: 120,
    wacCostPerBaseUnit: 1200,
    branchStocks: { branch_vte: 650, branch_say: 420 },
    batches: [],
  },
  {
    id: 'ing_chicken',
    sku: 'ING-004',
    name: 'Free-Range Chicken Thigh',
    nameLo: 'ຊີ້ນໄກ່ສົດໝັກສະໝຸນໄພ',
    category: 'Protein',
    baseUnit: 'g',
    purchaseUnit: 'kg',
    conversionFactor: 1000,
    minStock: 3000,
    wacCostPerBaseUnit: 75,
    branchStocks: { branch_vte: 9500, branch_say: 6000 },
    batches: [
      { id: 'bat_chk1', qtyBase: 9500, unitCost: 75, expiryDate: '2026-12-08', receivedAt: '2026-11-30' },
    ],
  },
  {
    id: 'ing_pasta',
    sku: 'ING-005',
    name: 'Artisanal Fettuccine & Mushroom Mix',
    nameLo: 'ເສັ້ນພາສຕ້າ ແລະ ເຫັດປ່າ',
    category: 'Dry Goods',
    baseUnit: 'g',
    purchaseUnit: 'kg',
    conversionFactor: 1000,
    minStock: 2000,
    wacCostPerBaseUnit: 110,
    branchStocks: { branch_vte: 7000, branch_say: 4500 },
    batches: [
      { id: 'bat_pas1', qtyBase: 7000, unitCost: 110, expiryDate: '2027-08-01', receivedAt: '2026-11-10' },
    ],
  },
];

export const SEED_PRODUCTS: Product[] = [
  {
    id: 'prod_iced_latte',
    sku: 'CF-01',
    name: 'Iced Caramel Oat Latte',
    nameLo: 'ລາເຕ້ຄາຣາເມລເຢັນ',
    description: 'Double-shot Bolaven espresso layered with chilled milk and house-made caramel.',
    categoryId: 'cat_coffee',
    station: 'bar',
    price: 38000,
    cost: 8520,
    imageUrl: '/src/assets/images/menu_iced_latte_1796122159389.jpg',
    modifierGroupIds: ['mod_temp', 'mod_size', 'mod_milk', 'mod_shots'],
    showOnline: true,
    isActive: true,
  },
  {
    id: 'prod_matcha_latte',
    sku: 'TE-01',
    name: 'Ceremonial Uji Matcha Latte',
    nameLo: 'ມັດຊະລາເຕ້ເຢັນ',
    description: 'Stone-ground Uji green tea whisked over silky oat milk.',
    categoryId: 'cat_tea',
    station: 'bar',
    price: 45000,
    cost: 12160,
    imageUrl: '/src/assets/images/menu_matcha_latte_1796122159965.jpg',
    modifierGroupIds: ['mod_temp', 'mod_size', 'mod_milk', 'mod_shots'],
    showOnline: true,
    isActive: true,
  },
  {
    id: 'prod_yuzu_soda',
    sku: 'DR-01',
    name: 'Botanical Yuzu Mint Sparkler',
    nameLo: 'ຢູຊຸມິ້ນໂຊດາ',
    description: 'Bright citrus yuzu puree with sparkling mineral water and garden mint.',
    categoryId: 'cat_drinks',
    station: 'bar',
    price: 34000,
    cost: 7500,
    imageUrl: '',
    modifierGroupIds: ['mod_temp', 'mod_container', 'mod_size'],
    showOnline: true,
    isActive: true,
  },
  {
    id: 'prod_herb_chicken',
    sku: 'FD-01',
    name: 'Lemongrass Herb Chicken Rice Bowl',
    nameLo: 'ເຂົ້າໄກ່ປີ້ງສະໝຸນໄພ',
    description: 'Char-grilled lemongrass chicken served with jasmine rice, crispy shallots, and jeow.',
    categoryId: 'cat_food',
    station: 'kitchen',
    price: 68000,
    cost: 16500,
    imageUrl: '/src/assets/images/menu_herb_chicken_bowl_1796122159552.jpg',
    modifierGroupIds: ['mod_spice'],
    showOnline: true,
    isActive: true,
  },
  {
    id: 'prod_mushroom_pasta',
    sku: 'ND-01',
    name: 'Wild Mushroom Cream Fettuccine',
    nameLo: 'ພາສຕ້າຄຣີມເຫັດປ່າ',
    description: 'Al dente fettuccine tossed with roasted forest mushrooms, thyme, and aged parmesan.',
    categoryId: 'cat_noodles',
    station: 'kitchen',
    price: 78000,
    cost: 19800,
    imageUrl: '/src/assets/images/menu_cream_pasta_1796122159896.jpg',
    modifierGroupIds: ['mod_spice'],
    showOnline: true,
    isActive: true,
  },
  {
    id: 'prod_truffle_fries',
    sku: 'SN-01',
    name: 'Herb Parmesan Crispy Fries',
    nameLo: 'ມັນຝຣັ່ງທອດສະໝຸນໄພ',
    description: 'Golden hand-cut fries dusted with rosemary sea salt and garlic aioli.',
    categoryId: 'cat_snacks',
    station: 'kitchen',
    price: 35000,
    cost: 9000,
    imageUrl: '',
    modifierGroupIds: ['mod_spice'],
    showOnline: true,
    isActive: true,
  },
  {
    id: 'prod_butter_croissant',
    sku: 'DS-01',
    name: 'French Butter Croissant & Tartlet',
    nameLo: 'ຄົວຊອງເນີຍສົດ & ທາສໝາກໄມ້',
    description: '27-layer laminated cultured butter croissant baked fresh every morning.',
    categoryId: 'cat_desserts',
    station: 'dessert',
    price: 36000,
    cost: 11000,
    imageUrl: '/src/assets/images/menu_butter_croissant_1796122160327.jpg',
    modifierGroupIds: [],
    showOnline: true,
    isActive: true,
  },
];

export const SEED_RECIPES: Recipe[] = [
  {
    id: 'rec_iced_latte',
    productId: 'prod_iced_latte',
    items: [
      { ingredientId: 'ing_arabica', ingredientName: 'Bolaven Arabica Beans', qtyBase: 18, baseUnit: 'g' },
      { ingredientId: 'ing_milk', ingredientName: 'Fresh Whole Milk', qtyBase: 120, baseUnit: 'ml' },
      { ingredientId: 'ing_cup_16oz', ingredientName: '16oz Clear Cup + Lid', qtyBase: 1, baseUnit: 'piece' },
    ],
    totalCost: 8520,
    note: 'Standard 16oz iced espresso ratio',
  },
  {
    id: 'rec_matcha_latte',
    productId: 'prod_matcha_latte',
    items: [
      { ingredientId: 'ing_matcha', ingredientName: 'Uji Ceremonial Matcha Powder', qtyBase: 8, baseUnit: 'g' },
      { ingredientId: 'ing_milk', ingredientName: 'Fresh Whole Milk', qtyBase: 120, baseUnit: 'ml' },
      { ingredientId: 'ing_cup_16oz', ingredientName: '16oz Clear Cup + Lid', qtyBase: 1, baseUnit: 'piece' },
    ],
    totalCost: 12160,
  },
  {
    id: 'rec_herb_chicken',
    productId: 'prod_herb_chicken',
    items: [
      { ingredientId: 'ing_chicken', ingredientName: 'Free-Range Chicken Thigh', qtyBase: 220, baseUnit: 'g' },
    ],
    totalCost: 16500,
  },
  {
    id: 'rec_mushroom_pasta',
    productId: 'prod_mushroom_pasta',
    items: [
      { ingredientId: 'ing_pasta', ingredientName: 'Artisanal Fettuccine & Mushroom Mix', qtyBase: 180, baseUnit: 'g' },
    ],
    totalCost: 19800,
  },
];

export const SEED_TABLES: DiningTable[] = [
  { id: 'tbl_vte_a1', branchId: 'branch_vte', code: 'A1', name: 'Table A1', nameLo: 'ໂຕະ A1', zone: 'Indoor Café', zoneLo: 'ໂຊນໃນຮ້ານ (ຫ້ອງແອ)', seats: 4, status: 'available', posX: 40, posY: 40 },
  { id: 'tbl_vte_a2', branchId: 'branch_vte', code: 'A2', name: 'Table A2', nameLo: 'ໂຕະ A2', zone: 'Indoor Café', zoneLo: 'ໂຊນໃນຮ້ານ (ຫ້ອງແອ)', seats: 4, status: 'available', posX: 220, posY: 40 },
  { id: 'tbl_vte_a3', branchId: 'branch_vte', code: 'A3', name: 'Table A3', nameLo: 'ໂຕະ A3', zone: 'Indoor Café', zoneLo: 'ໂຊນໃນຮ້ານ (ຫ້ອງແອ)', seats: 2, status: 'available', posX: 400, posY: 40 },
  { id: 'tbl_vte_b1', branchId: 'branch_vte', code: 'B1', name: 'Bar Counter 1', nameLo: 'ໂຕະບາ 1', zone: 'Café Bar', zoneLo: 'ບາ ກາເຟ', seats: 2, status: 'available', posX: 40, posY: 180 },
  { id: 'tbl_vte_g1', branchId: 'branch_vte', code: 'G1', name: 'Garden 1', nameLo: 'ສວນ 1', zone: 'Outdoor Garden', zoneLo: 'ໂຊນສວນນອກຮ້ານ', seats: 6, status: 'available', posX: 220, posY: 180 },
  { id: 'tbl_vte_vip', branchId: 'branch_vte', code: 'VIP1', name: 'VIP Room', nameLo: 'ຫ້ອງ VIP', zone: 'VIP Room', zoneLo: 'ຫ້ອງ VIP', seats: 8, status: 'available', posX: 400, posY: 180 },

  { id: 'tbl_say_s1', branchId: 'branch_say', code: 'S1', name: 'Garden S1', nameLo: 'ສວນ S1', zone: 'Outdoor Garden', zoneLo: 'ໂຊນສວນນອກຮ້ານ', seats: 4, status: 'available', posX: 40, posY: 40 },
  { id: 'tbl_say_s2', branchId: 'branch_say', code: 'S2', name: 'Garden S2', nameLo: 'ສວນ S2', zone: 'Outdoor Garden', zoneLo: 'ໂຊນສວນນອກຮ້ານ', seats: 4, status: 'available', posX: 220, posY: 40 },
  { id: 'tbl_say_s3', branchId: 'branch_say', code: 'S3', name: 'Lounge S3', nameLo: 'ໂຊນນັ່ງຫຼິ້ນ S3', zone: 'Indoor Café', zoneLo: 'ໂຊນໃນຮ້ານ (ຫ້ອງແອ)', seats: 6, status: 'available', posX: 40, posY: 180 },
];

export const SEED_ACCOUNTS: Account[] = [
  { id: 'acc_vte_cash', branchId: 'branch_vte', name: 'Vientiane Cash Drawer', nameLo: 'ລິ້ນຊັກເງິນສົດ (ວຽງຈັນ)', type: 'cash_drawer', currency: 'LAK', balance: 2500000 },
  { id: 'acc_vte_bank', branchId: 'branch_vte', name: 'BCEL Bank Account', nameLo: 'ບັນຊີທະນາຄານ BCEL', type: 'bank', currency: 'LAK', balance: 18500000 },
  { id: 'acc_vte_qr', branchId: 'branch_vte', name: 'OnePay QR Wallet', nameLo: 'ກະເປົາ QR OnePay', type: 'qr', currency: 'LAK', balance: 6400000 },
  { id: 'acc_vte_petty', branchId: 'branch_vte', name: 'Petty Cash (VTE)', nameLo: 'ເງິນສົດຍ່ອຍ (ວຽງຈັນ)', type: 'petty_cash', currency: 'LAK', balance: 800000 },

  { id: 'acc_say_cash', branchId: 'branch_say', name: 'Saysettha Cash Drawer', nameLo: 'ລິ້ນຊັກເງິນສົດ (ໄຊເສດຖາ)', type: 'cash_drawer', currency: 'LAK', balance: 1500000 },
  { id: 'acc_say_qr', branchId: 'branch_say', name: 'Saysettha QR Wallet', nameLo: 'ກະເປົາ QR (ໄຊເສດຖາ)', type: 'qr', currency: 'LAK', balance: 3200000 },
];

export const SEED_SUPPLIERS: Supplier[] = [
  { id: 'sup_bolaven', name: 'Bolaven Highland Roasters', phone: '020 2233 4455', address: 'Pakse, Champasak', balanceDue: 0, isActive: true },
  { id: 'sup_vte_dairy', name: 'Vientiane Fresh Farm Co.', phone: '020 5544 7788', address: 'Sikhottabong, Vientiane', balanceDue: 0, isActive: true },
];

export const SEED_EMPLOYEES: Employee[] = [
  { id: 'emp_01', branchId: 'branch_vte', name: 'ນາງ ຄຳປານ ພົມມະວົງ', position: 'Head Barista', phone: '020 5511 2233', baseSalary: 3800000, advanceBalance: 0, isActive: true },
  { id: 'emp_02', branchId: 'branch_vte', name: 'ທ້າວ ສົມຊາຍ ວົງສະຫວັນ', position: 'Head Chef', phone: '020 5522 3344', baseSalary: 4500000, advanceBalance: 0, isActive: true },
  { id: 'emp_03', branchId: 'branch_say', name: 'ນາງ ມະນີວັນ ແກ້ວມະນີ', position: 'Branch Cashier', phone: '020 5533 4455', baseSalary: 3200000, advanceBalance: 0, isActive: true },
];

export const SEED_CUSTOMERS: Customer[] = [
  {
    id: 'mem_khamphan',
    branchId: 'branch_vte',
    memberCode: 'SB-1001',
    name: 'ຄຳພັນ ວົງສະຫວັນ (Khamphan)',
    phone: '02055511001',
    tier: 'gold',
    points: 185,
    lifetimePoints: 400,
    visitCount: 28,
    totalSpent: 2800000,
    favoriteItem: 'ອາເມຣິກາໂນ່ເຢັນ',
    pointHistory: [
      {
        id: 'pt_kp_2',
        delta: 15,
        balanceAfter: 185,
        description: 'Earned from POS bill ORD-1521-402',
        reference: 'ORD-1521-402',
        createdAtMs: Date.now() - 86400000 * 2,
      },
      {
        id: 'pt_kp_1',
        delta: 20,
        balanceAfter: 20,
        description: 'Welcome Bonus · ຄະແນນຕ້ອນຮັບສະມາຊິກໃໝ່',
        createdAtMs: Date.now() - 86400000 * 60,
      },
    ],
    isActive: true,
  },
  {
    id: 'mem_soudalath',
    branchId: 'branch_vte',
    memberCode: 'SB-1002',
    name: 'ນາງ ສຸດາລັດ ແກ້ວມະນີ (Soudalath)',
    phone: '02055522002',
    tier: 'silver',
    points: 90,
    lifetimePoints: 150,
    visitCount: 14,
    totalSpent: 1150000,
    favoriteItem: 'ມັດຊະລາເຕ້',
    pointHistory: [
      {
        id: 'pt_sd_2',
        delta: 12,
        balanceAfter: 90,
        description: 'Earned from POS bill ORD-1523-118',
        reference: 'ORD-1523-118',
        createdAtMs: Date.now() - 86400000 * 3,
      },
      {
        id: 'pt_sd_1',
        delta: 20,
        balanceAfter: 20,
        description: 'Welcome Bonus · ຄະແນນຕ້ອນຮັບສະມາຊິກໃໝ່',
        createdAtMs: Date.now() - 86400000 * 30,
      },
    ],
    isActive: true,
  },
  {
    id: 'mem_noy',
    branchId: 'branch_vte',
    memberCode: 'SB-6926',
    name: 'ທ້າວ ນ້ອຍ',
    phone: '02012345678',
    tier: 'bronze',
    points: 45,
    lifetimePoints: 45,
    visitCount: 2,
    totalSpent: 260000,
    favoriteItem: 'ເຂົ້າຜັດກະເພົາ',
    pointHistory: [
      {
        id: 'pt_noy_2',
        delta: 25,
        balanceAfter: 45,
        description: 'Earned from POS bill ORD-1525-509',
        reference: 'ORD-1525-509',
        createdAtMs: Date.now() - 86400000,
      },
      {
        id: 'pt_noy_1',
        delta: 20,
        balanceAfter: 20,
        description: 'Welcome Bonus · ຄະແນນຕ້ອນຮັບສະມາຊິກໃໝ່',
        createdAtMs: Date.now() - 86400000 * 10,
      },
    ],
    isActive: true,
  },
  {
    id: 'mem_van',
    branchId: 'branch_vte',
    memberCode: 'SB-1347',
    name: 'ທ້າວ ວັນ',
    phone: '02012345678',
    tier: 'bronze',
    points: 23,
    lifetimePoints: 23,
    visitCount: 1,
    totalSpent: 39915,
    favoriteItem: 'ລາເຕ້ຫວນ',
    pointHistory: [
      {
        id: 'pt_van_2',
        delta: 3,
        balanceAfter: 23,
        description: 'Earned from POS bill ORD-1526-721',
        reference: 'ORD-1526-721',
        createdAtMs: Date.now() - 3600000,
      },
      {
        id: 'pt_van_1',
        delta: 20,
        balanceAfter: 20,
        description: 'Welcome Bonus · ຄະແນນຕ້ອນຮັບສະມາຊິກໃໝ່',
        createdAtMs: Date.now() - 7200000,
      },
    ],
    isActive: true,
  },
  {
    id: 'mem_bounmy',
    branchId: 'branch_vte',
    memberCode: 'SB-1003',
    name: 'ທ້າວ ບຸນມີ ໄຊຍະວົງ (Bounmy)',
    phone: '02055533003',
    tier: 'bronze',
    points: 20,
    lifetimePoints: 20,
    visitCount: 2,
    totalSpent: 120000,
    favoriteItem: 'ກາເຟລາວ',
    pointHistory: [
      {
        id: 'pt_bm_1',
        delta: 20,
        balanceAfter: 20,
        description: 'Welcome Bonus · ຄະແນນຕ້ອນຮັບສະມາຊິກໃໝ່',
        createdAtMs: Date.now() - 86400000 * 5,
      },
    ],
    isActive: true,
  },
];

export function t(lang: LanguageCode, lo: string, en: string): string {
  return lang === 'lo' ? lo : en;
}

const TABLE_STATUS_MAP: Record<string, { lo: string; en: string }> = {
  available: { lo: 'ຫວ່າງ', en: 'Available' },
  occupied: { lo: 'ມີລູກຄ້າ', en: 'Occupied' },
  reserved: { lo: 'ຈອງແລ້ວ', en: 'Reserved' },
  billing: { lo: 'ລໍຖ້າເກັບເງິນ', en: 'Billing' },
  cleaning: { lo: 'ກຳລັງອະນາໄມ', en: 'Cleaning' },
};

const ORDER_TYPE_MAP: Record<string, { lo: string; en: string }> = {
  dine_in: { lo: 'ກິນໃນຮ້ານ', en: 'Dine-in' },
  takeaway: { lo: 'ກັບບ້ານ', en: 'Takeaway' },
  delivery: { lo: 'ຈັດສົ່ງ', en: 'Delivery' },
  pickup: { lo: 'ມາຮັບຢູ່ຮ້ານ', en: 'Pickup' },
};

const ORDER_STATUS_MAP: Record<string, { lo: string; en: string }> = {
  open: { lo: 'ເປີດບິນ', en: 'Open' },
  sent: { lo: 'ສົ່ງຄົວແລ້ວ', en: 'Sent to KDS' },
  completed: { lo: 'ສຳເລັດ', en: 'Completed' },
  cancelled: { lo: 'ຍົກເລີກ', en: 'Cancelled' },
};

const ONLINE_STATUS_MAP: Record<string, { lo: string; en: string }> = {
  received: { lo: 'ຮັບອໍເດີໃໝ່', en: 'Received' },
  confirmed: { lo: 'ຢືນຢັນແລ້ວ', en: 'Confirmed' },
  preparing: { lo: 'ກຳລັງປຸງແຕ່ງ', en: 'Preparing' },
  ready: { lo: 'ພ້ອມຮັບ / ພ້ອມສົ່ງ', en: 'Ready' },
  delivering: { lo: 'ກຳລັງຈັດສົ່ງ', en: 'Delivering' },
  completed: { lo: 'ຈັດສົ່ງລູກຄ້າແລ້ວ', en: 'Completed / Delivered' },
  cancelled: { lo: 'ຍົກເລີກ', en: 'Cancelled' },
};

const RESERVATION_STATUS_MAP: Record<string, { lo: string; en: string }> = {
  pending: { lo: 'ລໍຖ້າຮ້ານຢືນຢັນ', en: 'Pending Confirmation' },
  confirmed: { lo: 'ຢືນຢັນຈອງແລ້ວ', en: 'Confirmed' },
  seated: { lo: 'ເຂົ້າໃຊ້ໂຕະແລ້ວ', en: 'Seated' },
  completed: { lo: 'ສຳເລັດແລ້ວ', en: 'Completed' },
  cancelled: { lo: 'ຍົກເລີກແລ້ວ', en: 'Cancelled' },
};

const STATION_MAP: Record<string, { lo: string; en: string }> = {
  bar: { lo: 'ບາກາເຟ', en: 'Bar' },
  kitchen: { lo: 'ຄົວອາຫານ', en: 'Kitchen' },
  dessert: { lo: 'ຂອງຫວານ', en: 'Dessert' },
};

const PAY_METHOD_MAP: Record<string, { lo: string; en: string }> = {
  cash: { lo: 'ເງິນສົດ', en: 'Cash' },
  bank_transfer: { lo: 'ໂອນທະນາຄານ', en: 'Bank Transfer' },
  qr: { lo: 'ສະແກນ QR', en: 'QR Scan' },
};

const PAY_STATUS_MAP: Record<string, { lo: string; en: string }> = {
  unpaid: { lo: 'ຍັງບໍ່ຊຳລະ', en: 'Unpaid' },
  partial: { lo: 'ຊຳລະບາງສ່ວນ', en: 'Partial' },
  pending_verification: { lo: 'ລໍຖ້າຢືນຢັນ', en: 'Pending Verification' },
  paid: { lo: 'ຊຳລະຄົບແລ້ວ', en: 'Paid' },
  credit: { lo: 'ຕິດໜີ້ / ຄ້າງຊຳລະ', en: 'Credit / Pay Later' },
  verified: { lo: 'ຢືນຢັນແລ້ວ', en: 'Verified' },
  refunded: { lo: 'ຄືນເງິນແລ້ວ', en: 'Refunded' },
};

const STOCK_MOVEMENT_MAP: Record<string, { lo: string; en: string }> = {
  receive: { lo: 'ຮັບເຂົ້າສາງ', en: 'Receive' },
  issue: { lo: 'ເບີກໃຊ້', en: 'Issue' },
  spoilage: { lo: 'ເສຍຫາຍ / ໝົດອາຍຸ', en: 'Spoilage' },
  count_adjust: { lo: 'ປັບຍອດນັບສາງ', en: 'Count Adjust' },
  transfer_in: { lo: 'ຮັບໂອນເຂົ້າ', en: 'Transfer In' },
  transfer_out: { lo: 'ໂອນອອກ', en: 'Transfer Out' },
  sale_deduct: { lo: 'ຫັກຈາກການຂາຍ', en: 'Sale Deduct' },
};

const PO_STATUS_MAP: Record<string, { lo: string; en: string }> = {
  draft: { lo: 'ຮ່າງ', en: 'Draft' },
  ordered: { lo: 'ສັ່ງຊື້ແລ້ວ', en: 'Ordered' },
  partial_received: { lo: 'ຮັບບາງສ່ວນ', en: 'Partial Received' },
  received: { lo: 'ຮັບຄົບແລ້ວ', en: 'Received' },
  cancelled: { lo: 'ຍົກເລີກ', en: 'Cancelled' },
};

const ACCOUNT_TYPE_MAP: Record<string, { lo: string; en: string }> = {
  cash_drawer: { lo: 'ລິ້ນຊັກເງິນສົດ', en: 'Cash Drawer' },
  bank: { lo: 'ທະນາຄານ', en: 'Bank' },
  qr: { lo: 'ກະເປົາ QR', en: 'QR Wallet' },
  petty_cash: { lo: 'ເງິນສົດຍ່ອຍ', en: 'Petty Cash' },
};

const SHIFT_STATUS_MAP: Record<string, { lo: string; en: string }> = {
  open: { lo: 'ເປີດຢູ່', en: 'Open' },
  closed: { lo: 'ປິດແລ້ວ', en: 'Closed' },
};

const EXPENSE_CAT_MAP: Record<string, { lo: string; en: string }> = {
  ingredients: { lo: 'ວັດຖຸດິບ / ສິນຄ້າ', en: 'Ingredients / Stock' },
  rent: { lo: 'ຄ່າເຊົ່າ', en: 'Rent' },
  electricity: { lo: 'ຄ່າໄຟຟ້າ', en: 'Electricity' },
  water: { lo: 'ຄ່ານ້ຳປະປາ', en: 'Water' },
  internet: { lo: 'ຄ່າອິນເຕີເນັດ', en: 'Internet' },
  repair: { lo: 'ຄ່າສ້ອມແປງ', en: 'Repair' },
  marketing: { lo: 'ການຕະຫຼາດ', en: 'Marketing' },
  payroll: { lo: 'ເງິນເດືອນ / ລ່ວງໜ້າ', en: 'Payroll' },
  other: { lo: 'ອື່ນໆ', en: 'Other' },
};

const ATTENDANCE_STATUS_MAP: Record<string, { lo: string; en: string }> = {
  present: { lo: 'ມາປົກກະຕິ', en: 'Present' },
  late: { lo: 'ມາຊ້າ', en: 'Late' },
  absent: { lo: 'ຂາດວຽກ', en: 'Absent' },
  leave: { lo: 'ລາພັກ', en: 'Leave' },
};

const PAYROLL_STATUS_MAP: Record<string, { lo: string; en: string }> = {
  draft: { lo: 'ຮ່າງ', en: 'Draft' },
  paid: { lo: 'ຈ່າຍແລ້ວ', en: 'Paid' },
};

const ING_CATEGORY_LO: Record<string, string> = {
  Coffee: 'ກາເຟ',
  Dairy: 'ນົມ ແລະ ຜະລິດຕະພັນນົມ',
  Tea: 'ຊາ',
  Packaging: 'ບັນຈຸພັນ',
  Protein: 'ຊີ້ນສັດ',
  'Dry Goods': 'ຂອງແຫ້ງ',
  General: 'ທົ່ວໄປ',
};

export const TABLE_ZONE_PRESETS: { lo: string; en: string }[] = [
  { lo: 'ບາ ກາເຟ', en: 'Café Bar' },
  { lo: 'ໂຊນໃນຮ້ານ (ຫ້ອງແອ)', en: 'Indoor Café' },
  { lo: 'ລະບຽງສ່ວນ', en: 'Garden Terrace' },
  { lo: 'ໂຊນສວນນອກຮ້ານ', en: 'Outdoor Garden' },
  { lo: 'ໜ້າບາ', en: 'Bar Front' },
  { lo: 'ຫ້ອງ VIP', en: 'VIP Room' },
  { lo: 'ຊັ້ນ 2', en: '2nd Floor' },
];

const TABLE_ZONE_LO: Record<string, string> = {
  'Indoor Hall': 'ຫ້ອງແອໃນຮ້ານ',
  'Indoor Café': 'ໂຊນໃນຮ້ານ (ຫ້ອງແອ)',
  'Café Bar': 'ບາ ກາເຟ',
  'Garden Terrace': 'ລະບຽງສ່ວນ',
  'Garden Patio': 'ສວນນອກຮ້ານ',
  'Outdoor Garden': 'ໂຊນສວນນອກຮ້ານ',
  'Bar Front': 'ໜ້າບາ',
  'VIP Room': 'ຫ້ອງ VIP',
  Private: 'ຫ້ອງສ່ວນຕົວ',
  '2nd Floor': 'ຊັ້ນ 2',
  Garden: 'ໂຊນສວນ',
  Indoor: 'ໂຊນໃນຮ້ານ',
};

const TABLE_ZONE_EN: Record<string, string> = {
  'ຫ້ອງແອໃນຮ້ານ': 'Indoor Café',
  'ໂຊນໃນຮ້ານ (ຫ້ອງແອ)': 'Indoor Café',
  'ໂຊນໃນຮ້ານ': 'Indoor Café',
  'ບາກາເຟ': 'Café Bar',
  'ບາ ກາເຟ': 'Café Bar',
  'ລະບຽງສ່ວນ': 'Garden Terrace',
  'ລະບຽງສວນ': 'Garden Terrace',
  'ສວນນອກຮ້ານ': 'Outdoor Garden',
  'ໂຊນສວນນອກຮ້ານ': 'Outdoor Garden',
  'ໂຊນສວນ': 'Outdoor Garden',
  'ໜ້າບາ': 'Bar Front',
  'ຫ້ອງ VIP': 'VIP Room',
  'ຫ້ອງສ່ວນຕົວ': 'Private Room',
  'ຊັ້ນ 2': '2nd Floor',
};

const TABLE_NAME_LO: Record<string, string> = {
  'Table A1': 'ໂຕະ A1',
  'Table A2': 'ໂຕະ A2',
  'Table A3': 'ໂຕະ A3',
  'Bar Counter 1': 'ໂຕະບາ 1',
  'Garden 1': 'ສວນ 1',
  'VIP Room': 'ຫ້ອງ VIP',
  'Garden S1': 'ສວນ S1',
  'Garden S2': 'ສວນ S2',
  'Lounge S3': 'ໂຊນນັ່ງຫຼິ້ນ S3',
};

const TABLE_NAME_EN: Record<string, string> = Object.fromEntries(
  Object.entries(TABLE_NAME_LO).map(([en, lo]) => [lo, en]),
);

const HAS_LAO_RE = /[\u0E80-\u0EFF]/;

export function autoTranslateTableName(input: string, targetLang: LanguageCode): string {
  const s = (input || '').trim();
  if (!s) return '';
  if (targetLang === 'en') {
    if (TABLE_NAME_EN[s]) return TABLE_NAME_EN[s];
    if (!HAS_LAO_RE.test(s)) return s;
    const mVip = s.match(/^ຫ້ອງ\s*VIP(?:\s+(.*))?$/i);
    if (mVip) return mVip[1] ? `VIP Room ${mVip[1].trim()}` : 'VIP Room';
    const mBar = s.match(/^(?:ໂຕະບາ|ບາ)\s*(.+)$/);
    if (mBar) return `Bar ${mBar[1].trim()}`;
    const mGarden = s.match(/^ສວນ\s*(.+)$/);
    if (mGarden) return `Garden ${mGarden[1].trim()}`;
    const mLounge = s.match(/^ໂຊນນັ່ງຫຼິ້ນ\s*(.+)$/);
    if (mLounge) return `Lounge ${mLounge[1].trim()}`;
    const mTable = s.match(/^ໂຕະ\s*(.+)$/);
    if (mTable) return `Table ${mTable[1].trim()}`;
    const mRoom = s.match(/^ຫ້ອງ\s*(.+)$/);
    if (mRoom) return `Room ${mRoom[1].trim()}`;
    return s;
  }
  if (TABLE_NAME_LO[s]) return TABLE_NAME_LO[s];
  if (HAS_LAO_RE.test(s)) return s;
  const mVip = s.match(/^VIP\s*Room(?:\s+(.*))?$/i);
  if (mVip) return mVip[1] ? `ຫ້ອງ VIP ${mVip[1].trim()}` : 'ຫ້ອງ VIP';
  const mBar = s.match(/^Bar(?:\s+Counter)?\s+(.+)$/i);
  if (mBar) return `ໂຕະບາ ${mBar[1].trim()}`;
  const mGarden = s.match(/^Garden\s+(.+)$/i);
  if (mGarden) return `ສວນ ${mGarden[1].trim()}`;
  const mLounge = s.match(/^Lounge\s+(.+)$/i);
  if (mLounge) return `ໂຊນນັ່ງຫຼິ້ນ ${mLounge[1].trim()}`;
  const mTable = s.match(/^Table\s+(.+)$/i);
  if (mTable) return `ໂຕະ ${mTable[1].trim()}`;
  const mRoom = s.match(/^Room\s+(.+)$/i);
  if (mRoom) return `ຫ້ອງ ${mRoom[1].trim()}`;
  return s;
}

export function autoTranslateTableZone(input: string, targetLang: LanguageCode): string {
  const s = (input || '').trim();
  if (!s) return '';
  if (targetLang === 'en') {
    if (TABLE_ZONE_EN[s]) return TABLE_ZONE_EN[s];
    if (!HAS_LAO_RE.test(s)) return s;
    const mFloor = s.match(/^ຊັ້ນ\s*(\d+)$/);
    if (mFloor) {
      const n = Number(mFloor[1]);
      if (n === 1) return '1st Floor';
      if (n === 2) return '2nd Floor';
      if (n === 3) return '3rd Floor';
      return `${n}th Floor`;
    }
    const mZone = s.match(/^ໂຊນ\s*(.+)$/);
    if (mZone) return `${mZone[1].trim()} Zone`;
    const mRoom = s.match(/^ຫ້ອງ\s*(.+)$/);
    if (mRoom) return `${mRoom[1].trim()} Room`;
    return s;
  }
  if (TABLE_ZONE_LO[s]) return TABLE_ZONE_LO[s];
  if (HAS_LAO_RE.test(s)) return s;
  const mFloor = s.match(/^(\d+)(?:st|nd|rd|th)?\s*Floor$/i);
  if (mFloor) return `ຊັ້ນ ${mFloor[1]}`;
  const mZone = s.match(/^(.+)\s+Zone$/i);
  if (mZone) return `ໂຊນ ${mZone[1].trim()}`;
  return s;
}

export function getCanonicalZoneKey(zone: string, zoneLo?: string): string {
  const en = autoTranslateTableZone(zone || zoneLo || '', 'en').trim().toLowerCase();
  if (en === 'indoor hall' || en === 'indoor') return 'indoor café';
  if (en === 'garden patio' || en === 'garden') return 'outdoor garden';
  if (en === 'private' || en === 'private room') return 'vip room';
  return en;
}

const POSITION_LO: Record<string, string> = {
  'Head Barista': 'ຫົວໜ້າບາຣິສຕ້າ',
  'Head Chef': 'ຫົວໜ້າຄົວ',
  'Branch Cashier': 'ພະນັກງານເກັບເງິນ',
  Barista: 'ບາຣິສຕ້າ',
};

const PRODUCT_DESC_LO: Record<string, string> = {
  prod_iced_latte: 'ເອສເປຣສໂຊ 2 ຊັອດ ປະສົມນົມສົດເຢັນ ແລະ ຄາຣາເມລສູດພິເສດຂອງຮ້ານ.',
  prod_matcha_latte: 'ຜົງມັດຊະແທ້ຈາກອຸຈິ ຕີກັບນົມໂອ໊ດເນື້ອນຸ່ມລະມຸນ.',
  prod_yuzu_soda: 'ນ້ຳສົ້ມຢູຊຸສົດຊື່ນປະສົມໂຊດາ ແລະ ໃບສະລະແໜ່ສົດ.',
  prod_herb_chicken: 'ສະໂພກໄກ່ໝັກສະໝຸນໄພປີ້ງຫອມ ເສີບພ້ອມເຂົ້າຫອມມະລິ ແລະ ແຈ່ວ.',
  prod_mushroom_pasta: 'ເສັ້ນເຟັດຕູຊິນີຜັດຊອສຄຣີມເຫັດປ່າ ແລະ ຊີສພາເມຊານ.',
  prod_truffle_fries: 'ມັນຝຣັ່ງທອດກອບໂຮຍສະໝຸນໄພ ແລະ ຊອສກະທຽມ.',
  prod_butter_croissant: 'ຄົວຊອງເນີຍແທ້ອົບສົດໃໝ່ທຸກເຊົ້າ ກອບນອກນຸ່ມໃນ.',
};

function pickMap(map: Record<string, { lo: string; en: string }>, lang: LanguageCode, key: string): string {
  const entry = map[key];
  if (!entry) return key.replace(/_/g, ' ');
  return lang === 'lo' ? entry.lo : entry.en;
}

export const labelTableStatus = (lang: LanguageCode, s: string) => pickMap(TABLE_STATUS_MAP, lang, s);
export const labelOrderType = (lang: LanguageCode, s: string) => pickMap(ORDER_TYPE_MAP, lang, s);
export const labelOrderStatus = (lang: LanguageCode, s: string) => pickMap(ORDER_STATUS_MAP, lang, s);
export const labelOnlineOrderStatus = (lang: LanguageCode, s: string) => pickMap(ONLINE_STATUS_MAP, lang, s);
export const labelReservationStatus = (lang: LanguageCode, s: string) => pickMap(RESERVATION_STATUS_MAP, lang, s);
export const labelStation = (lang: LanguageCode, s: string) => pickMap(STATION_MAP, lang, s);
export const labelPaymentMethod = (lang: LanguageCode, s: string) => pickMap(PAY_METHOD_MAP, lang, s);
export const labelPaymentStatus = (lang: LanguageCode, s: string) => pickMap(PAY_STATUS_MAP, lang, s);
export const labelStockMovementType = (lang: LanguageCode, s: string) => pickMap(STOCK_MOVEMENT_MAP, lang, s);
export const labelPoStatus = (lang: LanguageCode, s: string) => pickMap(PO_STATUS_MAP, lang, s);
export const labelAccountType = (lang: LanguageCode, s: string) => pickMap(ACCOUNT_TYPE_MAP, lang, s);
export const labelShiftStatus = (lang: LanguageCode, s: string) => pickMap(SHIFT_STATUS_MAP, lang, s);
export const labelExpenseCategory = (lang: LanguageCode, s: string) => pickMap(EXPENSE_CAT_MAP, lang, s);
export const labelAttendanceStatus = (lang: LanguageCode, s: string) => pickMap(ATTENDANCE_STATUS_MAP, lang, s);
export const labelPayrollStatus = (lang: LanguageCode, s: string) => pickMap(PAYROLL_STATUS_MAP, lang, s);

const MEMBER_TIER_MAP: Record<string, { lo: string; en: string }> = {
  bronze: { lo: 'BRONZE', en: 'BRONZE' },
  standard: { lo: 'BRONZE', en: 'BRONZE' },
  silver: { lo: 'SILVER', en: 'SILVER' },
  gold: { lo: 'GOLD', en: 'GOLD' },
  vip: { lo: 'VIP', en: 'VIP' },
};

export const labelMemberTier = (lang: LanguageCode, s: string) => pickMap(MEMBER_TIER_MAP, lang, s);

export function labelIngCategory(lang: LanguageCode, cat: string): string {
  return lang === 'lo' ? ING_CATEGORY_LO[cat] || cat : cat;
}

export function labelTableZone(lang: LanguageCode, zone: string, zoneLo?: string): string {
  if (lang === 'lo') {
    if (zoneLo && zoneLo.trim()) return zoneLo.trim();
    return autoTranslateTableZone(zone, 'lo');
  }
  if (zone && !HAS_LAO_RE.test(zone)) return zone;
  return autoTranslateTableZone(zone || zoneLo || '', 'en');
}

export function labelTableName(lang: LanguageCode, name: string, nameLo?: string): string {
  if (lang === 'lo') {
    if (nameLo && nameLo.trim()) return nameLo.trim();
    return autoTranslateTableName(name, 'lo');
  }
  if (name && !HAS_LAO_RE.test(name)) return name;
  return autoTranslateTableName(name || nameLo || '', 'en');
}

export function labelEmployeePosition(lang: LanguageCode, pos: string): string {
  return lang === 'lo' ? POSITION_LO[pos] || pos : pos;
}

export function labelProductDescription(lang: LanguageCode, prodId: string, fallback?: string): string {
  if (lang === 'lo') return PRODUCT_DESC_LO[prodId] || fallback || '';
  return fallback || '';
}

export const RECIPE_CUP_SIZES: {
  key: 'small' | 'regular' | 'large';
  ozLabel: string;
  lo: string;
  en: string;
  defaultMultiplier: number;
}[] = [
  { key: 'small', ozLabel: '12oz', lo: 'ຮ້ອນ / ນ້ອຍ 12oz', en: 'Hot / Small 12oz', defaultMultiplier: 0.85 },
  { key: 'regular', ozLabel: '16oz', lo: 'ເຢັນ / ກາງ 16oz', en: 'Iced / Regular 16oz', defaultMultiplier: 1.0 },
  { key: 'large', ozLabel: '22oz', lo: 'ໃຫຍ່ 22oz', en: 'Large 22oz', defaultMultiplier: 1.35 },
];

export function labelPromotionScope(lang: LanguageCode, scope: 'all' | 'pos' | 'online'): string {
  if (scope === 'pos') return lang === 'lo' ? 'ຂາຍໜ້າຮ້ານ POS' : 'POS Only';
  if (scope === 'online') return lang === 'lo' ? 'ສັ່ງອອນລາຍ' : 'Online Only';
  return lang === 'lo' ? 'ທັງ POS & ອອນລາຍ' : 'All Channels';
}

