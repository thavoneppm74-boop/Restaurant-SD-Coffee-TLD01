// Deterministic, instant bidirectional Lao <-> English translator for Café, Restaurant, Inventory, Accounts, Branches, and Promotions.

const EXACT_PHRASES: Record<string, string> = {
  // Brand & Business
  'ຮ້ານອາຫານ ແລະ ກາເຟ': 'Restaurant and Coffee Shop',
  'ຮ້ານກາເຟ': 'Coffee Shop',
  'ຮ້ານອາຫານ': 'Restaurant',

  // Seeded & Signature Menu Items
  'ລາເຕ້ຄາຣາເມລເຢັນ': 'Iced Caramel Oat Latte',
  'ມັດຊະລາເຕ້ເຢັນ': 'Ceremonial Uji Matcha Latte',
  'ຢູຊຸມິ້ນໂຊດາ': 'Botanical Yuzu Mint Sparkler',
  'ເຂົ້າໄກ່ປີ້ງສະໝຸນໄພ': 'Lemongrass Herb Chicken Rice Bowl',
  'ພາສຕ້າຄຣີມເຫັດປ່າ': 'Wild Mushroom Cream Fettuccine',
  'ມັນຝຣັ່ງທອດສະໝຸນໄພ': 'Herb Parmesan Crispy Fries',
  'ຄົວຊອງເນີຍສົດ & ທາສໝາກໄມ້': 'French Butter Croissant & Tartlet',

  // Categories & Modifiers
  'ກາເຟ': 'Coffee',
  'ຊາ': 'Tea',
  'ເຄື່ອງດື່ມອື່ນໆ': 'Drinks',
  'ເຄື່ອງດື່ມ': 'Drinks',
  'ອາຫານຈານດຽວ': 'Food',
  'ອາຫານ': 'Food',
  'ເສັ້ນ / ພາສຕ້າ': 'Noodles',
  'ຂອງກິນຫຼິ້ນ': 'Snacks',
  'ເບເກີຣີ ແລະ ຂອງຫວານ': 'Desserts',
  'ຂອງຫວານ': 'Desserts',
  'ຂະໜາດຈອກ': 'Cup Size',
  'ຂະໜາດ': 'Size',
  'ປະເພດນົມ': 'Milk Choice',
  'ລະດັບຄວາມເຜັດ': 'Spice Level',
  'ລະດັບຄວາມຫວານ': 'Sweetness Level',
  'ນ້ອຍ (S)': 'Small (S)',
  'ກາງ (M)': 'Medium (M)',
  'ໃຫຍ່ (L)': 'Large (L)',
  'ນົມສົດ': 'Fresh Milk',
  'ນົມໂອ໊ດ': 'Oat Milk',
  'ນົມຖົ່ວເຫຼືອງ': 'Soy Milk',
  'ບໍ່ເຜັດ': 'No Chili',
  'ເຜັດໜ້ອຍ': 'Mild',
  'ເຜັດກາງ': 'Medium Spicy',
  'ເຜັດຫຼາຍ': 'Extra Spicy',
  'ເຜັດກາງ-ຫຼາຍ': 'Spicy',
  'ປົກກະຕິ': 'Standard',
  'ຫວານໜ້ອຍ': 'Less Sweet',
  'ບໍ່ຫວານ': 'Unsweetened',
  'ຫວານປົກກະຕິ': 'Normal Sweet',
  'ຫວານຫຼາຍ': 'Extra Sweet',
  'ອຸນຫະພູມ / ການເສີບ': 'Serving / Temperature',
  'ພາຊະນະ / ຮູບແບບ': 'Serving Container',
  'ເຢັນ (ໃສ່ນ້ຳກ້ອນ)': 'Iced',
  'ຮ້ອນ': 'Hot',
  'ເຢັນ': 'Iced',
  'ແຊ່ເຢັນ': 'Chilled',
  'ບໍ່ແຊ່ (ທຳມະດາ)': 'Unchilled / Room Temp',
  'ບໍ່ແຊ່': 'Unchilled',
  'ຈອກ': 'Cup',
  'ແກ້ວ (ຂວດ)': 'Bottle',
  'ແກ້ວ': 'Bottle',
  'ປ໊ອງ': 'Can',
  'ເບຍລາວ': 'Beerlao',
  'ເບຍ': 'Beer',
  'ເບຍແຊ່ເຢັນ': 'Chilled Beer',
  'ເບຍບໍ່ແຊ່': 'Unchilled Beer',
  'ຄົກແກ້ວ': 'Coke Bottle',
  'ຄົກປ໊ອງ': 'Coke Can',
  'ໂຄກແກ້ວ': 'Coke Bottle',
  'ໂຄກປ໊ອງ': 'Coke Can',
  'ຄົກ': 'Coke',
  'ໂຄກ': 'Coke',

  // Popular Café Drinks
  'ກາເຟເຢັນ': 'Iced Coffee',
  'ກາເຟຮ້ອນ': 'Hot Coffee',
  'ກາເຟດຳເຢັນ': 'Iced Black Coffee',
  'ກາເຟດຳ': 'Black Coffee',
  'ກາເຟນົມເຢັນ': 'Iced Milk Coffee',
  'ເອສເປຣສໂຊ': 'Espresso',
  'ເອສເປຣສໂຊເຢັນ': 'Iced Espresso',
  'ອາເມຣິກາໂນ່ເຢັນ': 'Iced Americano',
  'ອາເມລິກາໂນເຢັນ': 'Iced Americano',
  'ອາເມຣິກາໂນ່ຮ້ອນ': 'Hot Americano',
  'ອາເມຣິກາໂນ່': 'Americano',
  'ອາເມຣິກາໂນ່ສົ້ມ': 'Orange Americano',
  'ອາເມຣິກາໂນ່ນ້ຳເຜິ້ງ': 'Honey Americano',
  'ລາເຕ້ເຢັນ': 'Iced Latte',
  'ລາເຕ້ຮ້ອນ': 'Hot Latte',
  'ລາເຕ້': 'Latte',
  'ຄາປູຊິໂນ່ເຢັນ': 'Iced Cappuccino',
  'ຄາປູຊິໂນ່ຮ້ອນ': 'Hot Cappuccino',
  'ຄາປູຊິໂນ່': 'Cappuccino',
  'ມັອກຄ່າເຢັນ': 'Iced Mocha',
  'ມັອກຄ່າຮ້ອນ': 'Hot Mocha',
  'ມັອກຄ່າ': 'Mocha',
  'ມັດຊະລາເຕ້ຮ້ອນ': 'Hot Matcha Latte',
  'ມັດຊະ': 'Matcha',
  'ມັດຊະໝາກພ້າວ': 'Coconut Matcha',
  'ຊາຂຽວເຢັນ': 'Iced Green Tea',
  'ຊາຂຽວນົມເຢັນ': 'Iced Green Milk Tea',
  'ຊາຂຽວ': 'Green Tea',
  'ຊາໄທເຢັນ': 'Iced Thai Tea',
  'ຊາໄທ': 'Thai Milk Tea',
  'ຊາດຳເຢັນ': 'Iced Black Tea',
  'ຊາໝາກນາວເຢັນ': 'Iced Lemon Tea',
  'ຊາໝາກນາວ': 'Lemon Tea',
  'ຊາພີຊ': 'Peach Tea',
  'ຊານົມໄຂ່ມຸກ': 'Bubble Milk Tea',
  'ຊານົມ': 'Milk Tea',
  'ໂກໂກ້ເຢັນ': 'Iced Cocoa',
  'ໂກໂກ້ຮ້ອນ': 'Hot Cocoa',
  'ໂກໂກ້': 'Cocoa',
  'ຊັອກໂກແລັດເຢັນ': 'Iced Chocolate',
  'ຊັອກໂກແລັດຮ້ອນ': 'Hot Chocolate',
  'ນົມສົດຄາຣາເມລ': 'Caramel Fresh Milk',
  'ນົມສົດເຢັນ': 'Iced Fresh Milk',
  'ນ້ຳໝາກນາວໂຊດາ': 'Lemon Soda',
  'ນ້ຳໝາກນາວ': 'Fresh Lime Juice',
  'ນ້ຳໝາກມ່ວງປັ່ນ': 'Mango Smoothie',
  'ສະຕໍເບີຣີໂຊດາ': 'Strawberry Soda',
  'ສະຕໍເບີຣີປັ່ນ': 'Strawberry Smoothie',
  'ນ້ຳສົ້ມຄັ້ນສົດ': 'Fresh Orange Juice',
  'ນ້ຳໝາກພ້າວ': 'Coconut Water',
  'ນ້ຳດື່ມ': 'Drinking Water',

  // Popular Lao & Cafe Food
  'ເຂົ້າຜັດກຸ້ງ': 'Shrimp Fried Rice',
  'ເຂົ້າຜັດໄກ່': 'Chicken Fried Rice',
  'ເຂົ້າຜັດໝູ': 'Pork Fried Rice',
  'ເຂົ້າຜັດງົວ': 'Beef Fried Rice',
  'ເຂົ້າຜັດທະເລ': 'Seafood Fried Rice',
  'ເຂົ້າຜັດ': 'Fried Rice',
  'ຜັດກະເພົາໄກ່': 'Stir-fried Basil Chicken',
  'ຜັດກະເພົາໝູ': 'Stir-fried Basil Pork',
  'ຜັດກະເພົາງົວ': 'Stir-fried Basil Beef',
  'ຜັດກະເພົາທະເລ': 'Stir-fried Basil Seafood',
  'ຜັດໄທກຸ້ງສົດ': 'Pad Thai with Fresh Shrimp',
  'ຜັດໄທ': 'Pad Thai',
  'ຜັດຊີອິ້ວ': 'Stir-fried Soy Sauce Noodles',
  'ຕຳໝາກຫຸ່ງ': 'Lao Papaya Salad',
  'ຕຳແຕງ': 'Cucumber Salad',
  'ຕຳເສັ້ນລ້ອນ': 'Glass Noodle Salad',
  'ລາບໝູ': 'Pork Laab',
  'ລາບງົວ': 'Beef Laab',
  'ລາບໄກ່': 'Chicken Laab',
  'ລາບປາ': 'Fish Laab',
  'ເຝີງົວ': 'Beef Pho',
  'ເຝີໄກ່': 'Chicken Pho',
  'ເຝີໝູ': 'Pork Pho',
  'ເຝີ': 'Pho Noodle Soup',
  'ເຂົ້າປຽກໄກ່': 'Chicken Rice Noodle Soup',
  'ເຂົ້າປຽກໝູ': 'Pork Rice Noodle Soup',
  'ເຂົ້າຊອຍ': 'Khao Soi',
  'ຕົ້ມຍຳກຸ້ງ': 'Tom Yum Goong',
  'ຕົ້ມຍຳທະເລ': 'Seafood Tom Yum',
  'ປີ້ງໄກ່': 'Grilled Chicken',
  'ປີ້ງໝູ': 'Grilled Pork',
  'ຊີ້ນດາດ': 'Lao BBQ',
  'ໄຂ່ດາວ': 'Fried Egg',
  'ໄຂ່ຈຽວ': 'Omelette',
  'ເຂົ້າໜຽວ': 'Sticky Rice',
  'ເຂົ້າຈ້າວ': 'Steamed Jasmine Rice',
  'ເຂົ້າສວຍ': 'Steamed Rice',
  'ສະລັດໄກ່': 'Chicken Salad',
  'ສະລັດຜັກ': 'Garden Salad',
  'ສະປາເກັດຕີ້ຄາໂບນາຣ່າ': 'Spaghetti Carbonara',
  'ສະປາເກັດຕີ້': 'Spaghetti',
  'ເບີເກີ້ໄກ່': 'Chicken Burger',
  'ເບີເກີ້ງົວ': 'Beef Burger',
  'ແຊນວິດ': 'Sandwich',
  'ມັນຝຣັ່ງທອດ': 'French Fries',
  'ປີກໄກ່ທອດ': 'Crispy Chicken Wings',
  'ຄົວຊອງເນີຍສົດ': 'Butter Croissant',
  'ຄົວຊອງ': 'Croissant',
  'ເຄັກຊັອກໂກແລັດ': 'Chocolate Cake',
  'ຊີສເຄັກ': 'Cheesecake',
  'ບຣາວນີ່': 'Chocolate Brownie',
  'ຄຸກກີ້': 'Cookie',
  'ຂະໜົມປັງປີ້ງ': 'Buttered Toast',
  'ປັງປີ້ງ': 'Toast',

  // Inventory & Ingredients
  'ແກ່ນກາເຟ': 'Coffee Beans',
  'ແກ່ນກາເຟຂົ້ວ': 'Roasted Coffee Beans',
  'ຜົງມັດຊະ': 'Matcha Powder',
  'ຜົງໂກໂກ້': 'Cocoa Powder',
  'ນົມຂຸ້ນຫວານ': 'Condensed Milk',
  'ນົມຂຸ້ນຈືດ': 'Evaporated Milk',
  'ນ້ຳເຊື່ອມ': 'Syrup',
  'ນ້ຳເຊື່ອມຄາຣາເມລ': 'Caramel Syrup',
  'ນ້ຳຕານ': 'Sugar',
  'ນ້ຳກ້ອນ': 'Ice',
  'ໄຂ່ໄກ່': 'Chicken Egg',
  'ເນີຍສົດ': 'Fresh Butter',
  'ແປ້ງສາລີ': 'Wheat Flour',
  'ແປ້ງ': 'Flour',
  'ຊີ້ນໄກ່': 'Chicken Meat',
  'ຊີ້ນໝູ': 'Pork Meat',
  'ຊີ້ນງົວ': 'Beef',
  'ກຸ້ງສົດ': 'Fresh Shrimp',
  'ນ້ຳມັນພືດ': 'Cooking Oil',
  'ນ້ຳປາ': 'Fish Sauce',
  'ເກືອ': 'Salt',

  // Branches, Accounts & Promotions
  'ສາຂາຫຼັກ': 'Main Branch',
  'ສາຂາ ວຽງຈັນ': 'Vientiane Branch',
  'ສາຂາ ໄຊເສດຖາ': 'Saysettha Branch',
  'ຕູ້ເງິນສົດ': 'Cash Drawer',
  'ຕູ້ເງິນສົດຫຼັກ': 'Main Cash Drawer',
  'ເງິນສົດຍ່ອຍ': 'Petty Cash',
  'ບັນຊີທະນາຄານ': 'Bank Account',
  'ທະນາຄານການຄ້າຕ່າງປະເທດ (BCEL)': 'BCEL Bank Account',
  'ບັນຊີ QR / OnePay': 'QR / OnePay Account',
  'ສ່ວນຫຼຸດສະມາຊິກໃໝ່': 'New Member Discount',
  'ໂປຣໂມຊັ້ນທ້າຍອາທິດ': 'Weekend Promotion',
  'ໂປຣໂມຊັ້ນສຸກສັນ': 'Happy Hour Promotion',
  'ຊື້ 1 ແຖມ 1': 'Buy 1 Get 1',
};

interface TokenRule {
  lo: string;
  en: string;
  role?: 'prefix' | 'suffix' | 'noun';
}

const RAW_TOKEN_RULES: TokenRule[] = [
  // Multi-word / Longer tokens first
  { lo: 'ສະໝຸນໄພ', en: 'Herb', role: 'prefix' },
  { lo: 'ຄາຣາເມລ', en: 'Caramel', role: 'noun' },
  { lo: 'ຊັອກໂກແລັດ', en: 'Chocolate', role: 'noun' },
  { lo: 'ສະຕໍເບີຣີ', en: 'Strawberry', role: 'noun' },
  { lo: 'ອາເມຣິກາໂນ່', en: 'Americano', role: 'noun' },
  { lo: 'ອາເມລິກາໂນ', en: 'Americano', role: 'noun' },
  { lo: 'ຄາປູຊິໂນ່', en: 'Cappuccino', role: 'noun' },
  { lo: 'ເອສເປຣສໂຊ', en: 'Espresso', role: 'noun' },
  { lo: 'ສະປາເກັດຕີ້', en: 'Spaghetti', role: 'noun' },
  { lo: 'ເຟັດຕູຊິນີ', en: 'Fettuccine', role: 'noun' },
  { lo: 'ຄາໂບນາຣ່າ', en: 'Carbonara', role: 'noun' },
  { lo: 'ມັນຝຣັ່ງທອດ', en: 'French Fries', role: 'noun' },
  { lo: 'ຂະໜົມປັງ', en: 'Bread', role: 'noun' },
  { lo: 'ຜັດກະເພົາ', en: 'Stir-fried Basil', role: 'prefix' },
  { lo: 'ຕຳໝາກຫຸ່ງ', en: 'Papaya Salad', role: 'noun' },
  { lo: 'ເຂົ້າໜຽວ', en: 'Sticky Rice', role: 'noun' },
  { lo: 'ເຂົ້າຈ້າວ', en: 'Jasmine Rice', role: 'noun' },
  { lo: 'ເຂົ້າຜັດ', en: 'Fried Rice', role: 'noun' },
  { lo: 'ເຂົ້າປຽກ', en: 'Rice Noodle Soup', role: 'noun' },
  { lo: 'ນ້ຳເຜິ້ງ', en: 'Honey', role: 'noun' },
  { lo: 'ໝາກນາວ', en: 'Lemon', role: 'noun' },
  { lo: 'ໝາກມ່ວງ', en: 'Mango', role: 'noun' },
  { lo: 'ໝາກພ້າວ', en: 'Coconut', role: 'noun' },
  { lo: 'ໝາກກ້ຽງ', en: 'Orange', role: 'noun' },
  { lo: 'ໝາກໂມ', en: 'Watermelon', role: 'noun' },
  { lo: 'ນົມໂອ໊ດ', en: 'Oat Milk', role: 'noun' },
  { lo: 'ນົມສົດ', en: 'Fresh Milk', role: 'noun' },
  { lo: 'ໄຂ່ມຸກ', en: 'Boba', role: 'noun' },
  { lo: 'ໄຂ່ດາວ', en: 'Fried Egg', role: 'noun' },
  { lo: 'ໄຂ່ຈຽວ', en: 'Omelette', role: 'noun' },
  { lo: 'ວານິລາ', en: 'Vanilla', role: 'noun' },
  { lo: 'ບຣາວນີ່', en: 'Brownie', role: 'noun' },
  { lo: 'ຄົວຊອງ', en: 'Croissant', role: 'noun' },
  { lo: 'ພາສຕ້າ', en: 'Pasta', role: 'noun' },
  { lo: 'ເບີເກີ້', en: 'Burger', role: 'noun' },
  { lo: 'ແຊນວິດ', en: 'Sandwich', role: 'noun' },
  { lo: 'ຊາຂຽວ', en: 'Green Tea', role: 'noun' },
  { lo: 'ຊາໄທ', en: 'Thai Tea', role: 'noun' },
  { lo: 'ຊານົມ', en: 'Milk Tea', role: 'noun' },
  { lo: 'ຊາດຳ', en: 'Black Tea', role: 'noun' },
  { lo: 'ກາເຟ', en: 'Coffee', role: 'noun' },
  { lo: 'ລາເຕ້', en: 'Latte', role: 'noun' },
  { lo: 'ມັອກຄ່າ', en: 'Mocha', role: 'noun' },
  { lo: 'ມັດຊະ', en: 'Matcha', role: 'noun' },
  { lo: 'ໂກໂກ້', en: 'Cocoa', role: 'noun' },
  { lo: 'ໂຊດາ', en: 'Soda', role: 'noun' },
  { lo: 'ຢູຊຸ', en: 'Yuzu', role: 'noun' },
  { lo: 'ມິ້ນ', en: 'Mint', role: 'noun' },
  { lo: 'ພີຊ', en: 'Peach', role: 'noun' },
  { lo: 'ລີ້ນຈີ່', en: 'Lychee', role: 'noun' },
  { lo: 'ຄຣີມ', en: 'Cream', role: 'noun' },
  { lo: 'ຊີສ', en: 'Cheese', role: 'noun' },
  { lo: 'ເນີຍ', en: 'Butter', role: 'noun' },
  { lo: 'ເຄັກ', en: 'Cake', role: 'noun' },
  { lo: 'ຄຸກກີ້', en: 'Cookie', role: 'noun' },
  { lo: 'ສະລັດ', en: 'Salad', role: 'noun' },
  { lo: 'ຕົ້ມຍຳ', en: 'Tom Yum', role: 'noun' },
  { lo: 'ຜັດໄທ', en: 'Pad Thai', role: 'noun' },
  { lo: 'ລາບ', en: 'Laab', role: 'noun' },
  { lo: 'ເຝີ', en: 'Pho', role: 'noun' },
  { lo: 'ຊາ', en: 'Tea', role: 'noun' },
  { lo: 'ນົມ', en: 'Milk', role: 'noun' },
  { lo: 'ເຂົ້າ', en: 'Rice', role: 'noun' },
  { lo: 'ເສັ້ນ', en: 'Noodles', role: 'noun' },
  { lo: 'ຊີ້ນ', en: 'Beef', role: 'noun' },
  { lo: 'ໄກ່', en: 'Chicken', role: 'noun' },
  { lo: 'ໝູ', en: 'Pork', role: 'noun' },
  { lo: 'ງົວ', en: 'Beef', role: 'noun' },
  { lo: 'ກຸ້ງ', en: 'Shrimp', role: 'noun' },
  { lo: 'ປາ', en: 'Fish', role: 'noun' },
  { lo: 'ທະເລ', en: 'Seafood', role: 'noun' },
  { lo: 'ໄຂ່', en: 'Egg', role: 'noun' },
  { lo: 'ຜັກ', en: 'Vegetable', role: 'noun' },
  { lo: 'ເຫັດ', en: 'Mushroom', role: 'noun' },
  { lo: 'ໝາກໄມ້', en: 'Fruit', role: 'noun' },
  { lo: 'ນ້ຳຕານ', en: 'Sugar', role: 'noun' },
  { lo: 'ນ້ຳເຊື່ອມ', en: 'Syrup', role: 'noun' },
  { lo: 'ນ້ຳກ້ອນ', en: 'Ice', role: 'noun' },
  { lo: 'ນ້ຳ', en: 'Juice', role: 'noun' },
  { lo: 'ຊອສ', en: 'Sauce', role: 'noun' },
  { lo: 'ແກງ', en: 'Soup', role: 'noun' },
  { lo: 'ຕົ້ມ', en: 'Boiled', role: 'prefix' },
  { lo: 'ຜັດ', en: 'Stir-fried', role: 'prefix' },
  { lo: 'ປີ້ງ', en: 'Grilled', role: 'prefix' },
  { lo: 'ຈືນ', en: 'Crispy', role: 'prefix' },
  { lo: 'ທອດ', en: 'Fried', role: 'prefix' },
  { lo: 'ໜຶ້ງ', en: 'Steamed', role: 'prefix' },
  { lo: 'ຕຳ', en: 'Spicy Salad', role: 'noun' },
  { lo: 'ແຊ່ເຢັນ', en: 'Chilled', role: 'prefix' },
  { lo: 'ບໍ່ແຊ່', en: 'Unchilled', role: 'prefix' },
  { lo: 'ເບຍ', en: 'Beer', role: 'noun' },
  { lo: 'ໂຄກ', en: 'Coke', role: 'noun' },
  { lo: 'ຄົກ', en: 'Coke', role: 'noun' },
  { lo: 'ແກ້ວ', en: 'Bottle', role: 'suffix' },
  { lo: 'ປ໊ອງ', en: 'Can', role: 'suffix' },
  { lo: 'ຈອກ', en: 'Cup', role: 'suffix' },
  { lo: 'ເຢັນ', en: 'Iced', role: 'prefix' },
  { lo: 'ຮ້ອນ', en: 'Hot', role: 'prefix' },
  { lo: 'ປັ່ນ', en: 'Frappe', role: 'suffix' },
  { lo: 'ສົດ', en: 'Fresh', role: 'prefix' },
  { lo: 'ພິເສດ', en: 'Special', role: 'prefix' },
  { lo: 'ເພີ່ມ', en: 'Extra', role: 'prefix' },
  { lo: 'ບໍ່', en: 'No', role: 'prefix' },
  { lo: 'ຫວານ', en: 'Sweet', role: 'noun' },
  { lo: 'ເຜັດ', en: 'Spicy', role: 'prefix' },
  { lo: 'ໜ້ອຍ', en: 'Less', role: 'prefix' },
  { lo: 'ຫຼາຍ', en: 'Extra', role: 'prefix' },
  { lo: 'ນ້ອຍ', en: 'Small', role: 'prefix' },
  { lo: 'ກາງ', en: 'Medium', role: 'prefix' },
  { lo: 'ໃຫຍ່', en: 'Large', role: 'prefix' },
  { lo: 'ແລະ', en: '&', role: 'noun' },

  // Business / Branch / Account / Promo tokens
  { lo: 'ວຽງຈັນ', en: 'Vientiane', role: 'noun' },
  { lo: 'ໄຊເສດຖາ', en: 'Saysettha', role: 'noun' },
  { lo: 'ຈັນທະບູລີ', en: 'Chanthabouly', role: 'noun' },
  { lo: 'ສີສັດຕະນາກ', en: 'Sisattanak', role: 'noun' },
  { lo: 'ສີໂຄດຕະບອງ', en: 'Sikhottabong', role: 'noun' },
  { lo: 'ຫຼວງພະບາງ', en: 'Luang Prabang', role: 'noun' },
  { lo: 'ປາກເຊ', en: 'Pakse', role: 'noun' },
  { lo: 'ສະຫວັນນະເຂດ', en: 'Savannakhet', role: 'noun' },
  { lo: 'ວັງວຽງ', en: 'Vang Vieng', role: 'noun' },
  { lo: 'ສາຂາ', en: 'Branch', role: 'noun' },
  { lo: 'ຫຼັກ', en: 'Main', role: 'prefix' },
  { lo: 'ຮ້ານ', en: 'Shop', role: 'noun' },
  { lo: 'ຕູ້ເງິນສົດ', en: 'Cash Drawer', role: 'noun' },
  { lo: 'ເງິນສົດ', en: 'Cash', role: 'noun' },
  { lo: 'ທະນາຄານ', en: 'Bank', role: 'noun' },
  { lo: 'ບັນຊີ', en: 'Account', role: 'noun' },
  { lo: 'ສ່ວນຫຼຸດ', en: 'Discount', role: 'noun' },
  { lo: 'ໂປຣໂມຊັ້ນ', en: 'Promotion', role: 'noun' },
  { lo: 'ສະມາຊິກ', en: 'Member', role: 'noun' },
  { lo: 'ໃໝ່', en: 'New', role: 'prefix' },
  { lo: 'ທ້າຍອາທິດ', en: 'Weekend', role: 'noun' },
  { lo: 'ຟຣີ', en: 'Free', role: 'noun' },
  { lo: 'ແກ່ນ', en: 'Beans', role: 'suffix' },
  { lo: 'ຜົງ', en: 'Powder', role: 'suffix' },
  { lo: 'ແປ້ງ', en: 'Flour', role: 'noun' },
];

const TOKEN_RULES: TokenRule[] = [...RAW_TOKEN_RULES].sort((a, b) => b.lo.length - a.lo.length);

// Build reverse English -> Lao lookup maps (first/best match wins)
const REVERSE_EXACT_PHRASES: Record<string, string> = {};
for (const [lo, en] of Object.entries(EXACT_PHRASES)) {
  const key = en.trim().toLowerCase();
  if (!REVERSE_EXACT_PHRASES[key]) {
    REVERSE_EXACT_PHRASES[key] = lo;
  }
}

const EN_TO_LO_TOKENS: { enLower: string; lo: string; role?: TokenRule['role'] }[] = [];
const seenEnTokens = new Set<string>();
for (const rule of RAW_TOKEN_RULES) {
  const enLower = rule.en.trim().toLowerCase();
  if (!enLower || seenEnTokens.has(enLower)) continue;
  seenEnTokens.add(enLower);
  EN_TO_LO_TOKENS.push({ enLower, lo: rule.lo, role: rule.role });
}
EN_TO_LO_TOKENS.sort((a, b) => b.enLower.length - a.enLower.length);

const LAO_CHAR_MAP: Record<string, string> = {
  'ກ': 'k', 'ຂ': 'kh', 'ຄ': 'kh', 'ງ': 'ng',
  'ຈ': 'ch', 'ສ': 's', 'ຊ': 's', 'ຍ': 'ny',
  'ດ': 'd', 'ຕ': 't', 'ຖ': 'th', 'ທ': 'th', 'ນ': 'n',
  'ບ': 'b', 'ປ': 'p', 'ຜ': 'ph', 'ຝ': 'f', 'ພ': 'ph', 'ຟ': 'f', 'ມ': 'm',
  'ຢ': 'y', 'ຣ': 'r', 'ລ': 'l', 'ວ': 'v',
  'ຫ': 'h', 'ອ': 'o', 'ຮ': 'h',
  'ໜ': 'n', 'ໝ': 'm', 'ຫຼ': 'l',
  'ະ': 'a', 'ັ': 'a', 'າ': 'a', 'ຳ': 'am',
  'ິ': 'i', 'ີ': 'i', 'ຶ': 'eu', 'ື': 'eu',
  'ຸ': 'u', 'ູ': 'u', 'ເ': 'e', 'ແ': 'ae',
  'ໂ': 'o', 'ໃ': 'ai', 'ໄ': 'ai', 'ົ': 'o', 'ໍ': 'o', 'ຽ': 'ia',
  '່': '', '້': '', '໊': '', '໋': '', '໌': '', 'ໆ': '',
};

function transliterateLaoChunk(chunk: string): string {
  const out: string[] = [];
  for (const ch of chunk) {
    if (LAO_CHAR_MAP[ch] !== undefined) {
      out.push(LAO_CHAR_MAP[ch]);
    } else if (/[a-zA-Z0-9&\-/()]/.test(ch)) {
      out.push(ch);
    }
  }
  const joined = out.join('').trim();
  if (!joined) return '';
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}

export function translateLaoToEnglish(
  rawLao: string,
  catalogLookup?: { name: string; nameLo: string }[],
): string {
  const input = rawLao.trim();
  if (!input) return '';

  const normalized = input.replace(/\s+/g, ' ');
  if (EXACT_PHRASES[normalized]) {
    return EXACT_PHRASES[normalized];
  }
  const compact = normalized.replace(/\s+/g, '');
  if (EXACT_PHRASES[compact]) {
    return EXACT_PHRASES[compact];
  }

  if (catalogLookup) {
    const matched = catalogLookup.find(
      (item) => item.nameLo.trim() === normalized && item.name.trim(),
    );
    if (matched) return matched.name.trim();
  }

  // If user typed mostly ASCII/English characters, preserve nicely formatted English
  if (!/[\u0E80-\u0EFF]/.test(normalized)) {
    return normalized;
  }

  // Greedy longest-match tokenization across input
  const prefixes: string[] = [];
  const nouns: string[] = [];
  const suffixes: string[] = [];

  let idx = 0;
  let unknownBuf = '';
  const flushUnknown = () => {
    const trimmed = unknownBuf.trim();
    if (trimmed) {
      const tr = transliterateLaoChunk(trimmed);
      if (tr) nouns.push(tr);
    }
    unknownBuf = '';
  };

  while (idx < normalized.length) {
    const ch = normalized[idx];
    if (ch === ' ') {
      flushUnknown();
      idx++;
      continue;
    }

    let matchedRule: TokenRule | null = null;
    for (const rule of TOKEN_RULES) {
      if (normalized.startsWith(rule.lo, idx)) {
        matchedRule = rule;
        break;
      }
    }

    if (matchedRule) {
      flushUnknown();
      if (matchedRule.role === 'prefix') prefixes.push(matchedRule.en);
      else if (matchedRule.role === 'suffix') suffixes.push(matchedRule.en);
      else nouns.push(matchedRule.en);
      idx += matchedRule.lo.length;
    } else {
      unknownBuf += ch;
      idx++;
    }
  }
  flushUnknown();

  const combined = [...prefixes, ...nouns, ...suffixes]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  return combined;
}

export function translateEnglishToLao(
  rawEn: string,
  catalogLookup?: { name: string; nameLo: string }[],
): string {
  const input = rawEn.trim();
  if (!input) return '';

  const normalized = input.replace(/\s+/g, ' ');
  const lower = normalized.toLowerCase();

  if (REVERSE_EXACT_PHRASES[lower]) {
    return REVERSE_EXACT_PHRASES[lower];
  }

  if (catalogLookup) {
    const matched = catalogLookup.find(
      (item) => item.name.trim().toLowerCase() === lower && item.nameLo.trim(),
    );
    if (matched) return matched.nameLo.trim();
  }

  // If user already typed Lao characters, preserve as-is
  if (/[\u0E80-\u0EFF]/.test(normalized)) {
    return normalized;
  }

  // Greedy token replacement (English phrase -> Lao)
  let remaining = normalized;
  const resultParts: string[] = [];

  while (remaining.length > 0) {
    remaining = remaining.trimStart();
    if (!remaining) break;
    const remLower = remaining.toLowerCase();

    let matched: (typeof EN_TO_LO_TOKENS)[number] | null = null;
    for (const tok of EN_TO_LO_TOKENS) {
      if (remLower.startsWith(tok.enLower)) {
        const nextChar = remLower[tok.enLower.length];
        if (!nextChar || /[\s&,/()-]/.test(nextChar)) {
          matched = tok;
          break;
        }
      }
    }

    if (matched) {
      resultParts.push(matched.lo);
      remaining = remaining.slice(matched.enLower.length);
    } else {
      const spaceIdx = remaining.search(/\s/);
      const word = spaceIdx === -1 ? remaining : remaining.slice(0, spaceIdx);
      resultParts.push(word);
      remaining = spaceIdx === -1 ? '' : remaining.slice(spaceIdx + 1);
    }
  }

  return resultParts.join(' ').replace(/\s+/g, ' ').trim();
}
