import type { Category, Ingredient, Product, RecipeItem } from '../types/cafe';

export interface StandardIngredientSpec {
  key: string;
  patterns: string[];
  nameEn: string;
  nameLo: string;
  qtyBase: number;
  baseUnit: 'g' | 'ml' | 'piece';
  estimatedUnitCost: number;
}

export const STANDARD_SPECS = {
  coffeeBeans: {
    key: 'coffee_beans',
    patterns: ['coffee', 'bean', 'espresso', 'ກາເຟ', 'ເມັດກາເຟ'],
    nameEn: 'Espresso Coffee Beans',
    nameLo: 'ເມັດກາເຟສົດ',
    qtyBase: 18,
    baseUnit: 'g',
    estimatedUnitCost: 220,
  },
  matchaPowder: {
    key: 'matcha_powder',
    patterns: ['matcha', 'green tea', 'ມັດຊະ', 'ຊາຂຽວ'],
    nameEn: 'Matcha Powder',
    nameLo: 'ຜົງມັດຊະແທ້',
    qtyBase: 6,
    baseUnit: 'g',
    estimatedUnitCost: 450,
  },
  teaLeaves: {
    key: 'tea_leaves',
    patterns: ['tea', 'thai tea', 'ຊາ', 'ໃບຊາ'],
    nameEn: 'Tea Leaves',
    nameLo: 'ໃບຊາ',
    qtyBase: 8,
    baseUnit: 'g',
    estimatedUnitCost: 150,
  },
  freshMilk: {
    key: 'fresh_milk',
    patterns: ['milk', 'fresh milk', 'ນົມ', 'ນົມສົດ'],
    nameEn: 'Fresh Milk',
    nameLo: 'ນົມສົດ',
    qtyBase: 150,
    baseUnit: 'ml',
    estimatedUnitCost: 24,
  },
  syrupSugar: {
    key: 'syrup_sugar',
    patterns: ['syrup', 'sugar', 'honey', 'caramel', 'condensed', 'ນ້ຳຕານ', 'ນ້ຳເຊື່ອມ', 'ນົມຂຸ້ນ', 'ຄາຣາເມລ'],
    nameEn: 'Syrup / Condensed Milk / Sugar',
    nameLo: 'ນ້ຳເຊື່ອມ / ນົມຂຸ້ນ',
    qtyBase: 25,
    baseUnit: 'ml',
    estimatedUnitCost: 30,
  },
  cocoaChoc: {
    key: 'cocoa_choc',
    patterns: ['chocolate', 'cocoa', 'mocha', 'ຊັອກໂກແລັດ', 'ໂກໂກ້'],
    nameEn: 'Cocoa / Chocolate Sauce',
    nameLo: 'ຜົງໂກໂກ້ / ຊັອກໂກແລັດ',
    qtyBase: 18,
    baseUnit: 'g',
    estimatedUnitCost: 140,
  },
  sodaWater: {
    key: 'soda_water',
    patterns: ['soda', 'sparkling', 'ໂຊດາ'],
    nameEn: 'Soda Water',
    nameLo: 'ນ້ຳໂຊດາ',
    qtyBase: 180,
    baseUnit: 'ml',
    estimatedUnitCost: 15,
  },
  fruitPuree: {
    key: 'fruit_puree',
    patterns: ['juice', 'fruit', 'lemon', 'lime', 'passion', 'mango', 'strawberry', 'ນ້ຳໝາກ', 'ໝາກນາວ', 'ໝາກໄມ້'],
    nameEn: 'Fruit Puree / Fresh Juice',
    nameLo: 'ນ້ຳໝາກໄມ້ສົດ / ໄຊຣັບ',
    qtyBase: 45,
    baseUnit: 'ml',
    estimatedUnitCost: 75,
  },
  ice: {
    key: 'ice_cubes',
    patterns: ['ice', 'ນ້ຳກ້ອນ'],
    nameEn: 'Clean Ice Cubes',
    nameLo: 'ນ້ຳກ້ອນອະນາໄມ',
    qtyBase: 150,
    baseUnit: 'g',
    estimatedUnitCost: 3,
  },
  cupLid: {
    key: 'cup_lid_straw',
    patterns: ['cup', 'glass', 'lid', 'straw', 'ຈອກ', 'ແກ້ວ', 'ຝາ'],
    nameEn: 'Cup, Lid & Straw',
    nameLo: 'ຈອກ + ຝາ + ຫຼອດ',
    qtyBase: 1,
    baseUnit: 'piece',
    estimatedUnitCost: 1200,
  },
  flour: {
    key: 'baking_flour',
    patterns: ['flour', 'dough', 'bread', 'ແປ້ງ'],
    nameEn: 'Bakery Flour',
    nameLo: 'ແປ້ງເຄັກ / ແປ້ງເຂົ້າຈີ່',
    qtyBase: 80,
    baseUnit: 'g',
    estimatedUnitCost: 22,
  },
  butter: {
    key: 'unsalted_butter',
    patterns: ['butter', 'margarine', 'ເນີຍ'],
    nameEn: 'Unsalted Butter',
    nameLo: 'ເນີຍສົດ',
    qtyBase: 28,
    baseUnit: 'g',
    estimatedUnitCost: 110,
  },
  egg: {
    key: 'egg',
    patterns: ['egg', 'ໄຂ່'],
    nameEn: 'Fresh Egg',
    nameLo: 'ໄຂ່ໄກ່',
    qtyBase: 1,
    baseUnit: 'piece',
    estimatedUnitCost: 2500,
  },
  bakeryBox: {
    key: 'bakery_box',
    patterns: ['box', 'bag', 'packaging', 'plate', 'ກ່ອງ', 'ຖົງ', 'ຈານ'],
    nameEn: 'Bakery Box / Packaging',
    nameLo: 'ກ່ອງ / ຖົງໃສ່ຂະໜົມ',
    qtyBase: 1,
    baseUnit: 'piece',
    estimatedUnitCost: 1500,
  },
  chicken: {
    key: 'chicken_meat',
    patterns: ['chicken', 'ໄກ່'],
    nameEn: 'Chicken Meat',
    nameLo: 'ຊີ້ນໄກ່',
    qtyBase: 150,
    baseUnit: 'g',
    estimatedUnitCost: 65,
  },
  pork: {
    key: 'pork_meat',
    patterns: ['pork', 'bacon', 'ham', 'ໝູ'],
    nameEn: 'Pork Meat',
    nameLo: 'ຊີ້ນໝູ',
    qtyBase: 150,
    baseUnit: 'g',
    estimatedUnitCost: 85,
  },
  beef: {
    key: 'beef_meat',
    patterns: ['beef', 'steak', 'ງົວ'],
    nameEn: 'Beef Meat',
    nameLo: 'ຊີ້ນງົວ',
    qtyBase: 150,
    baseUnit: 'g',
    estimatedUnitCost: 130,
  },
  seafood: {
    key: 'seafood_mix',
    patterns: ['shrimp', 'prawn', 'seafood', 'fish', 'squid', 'salmon', 'ກຸ້ງ', 'ທະເລ', 'ປາ', 'ໝຶກ'],
    nameEn: 'Seafood / Fish',
    nameLo: 'ກຸ້ງ / ອາຫານທະເລ / ປາ',
    qtyBase: 140,
    baseUnit: 'g',
    estimatedUnitCost: 135,
  },
  rice: {
    key: 'jasmine_rice',
    patterns: ['rice', 'sticky', 'ເຂົ້າ'],
    nameEn: 'Jasmine / Sticky Rice',
    nameLo: 'ເຂົ້າຈ້າວ / ເຂົ້າໜຽວ',
    qtyBase: 180,
    baseUnit: 'g',
    estimatedUnitCost: 20,
  },
  pastaNoodle: {
    key: 'pasta_noodle',
    patterns: ['pasta', 'spaghetti', 'noodle', 'pho', 'ເຝີ', 'ພາສຕ້າ', 'ສະປາເກັດຕີ', 'ໝີ່', 'ເສັ້ນ'],
    nameEn: 'Pasta / Noodles',
    nameLo: 'ເສັ້ນພາສຕ້າ / ເສັ້ນເຝີ / ໝີ່',
    qtyBase: 120,
    baseUnit: 'g',
    estimatedUnitCost: 30,
  },
  creamCheese: {
    key: 'cream_cheese',
    patterns: ['cream', 'cheese', 'parmesan', 'mozzarella', 'ຄຣີມ', 'ຊີສ'],
    nameEn: 'Cooking Cream / Cheese',
    nameLo: 'ຄຣີມປຸງອາຫານ / ຊີສ',
    qtyBase: 55,
    baseUnit: 'ml',
    estimatedUnitCost: 90,
  },
  cookingOil: {
    key: 'cooking_oil',
    patterns: ['oil', 'ນ້ຳມັນ'],
    nameEn: 'Cooking Oil',
    nameLo: 'ນ້ຳມັນພືດ',
    qtyBase: 18,
    baseUnit: 'ml',
    estimatedUnitCost: 28,
  },
  seasoningSauce: {
    key: 'seasoning_sauce',
    patterns: ['sauce', 'seasoning', 'fish sauce', 'oyster', 'soy', 'padaek', 'ຊອສ', 'ເຄື່ອງປຸງ', 'ນ້ຳປາ', 'ປາແດກ'],
    nameEn: 'Seasoning & Sauces',
    nameLo: 'ເຄື່ອງປຸງ / ຊອສ / ນ້ຳປາ',
    qtyBase: 22,
    baseUnit: 'ml',
    estimatedUnitCost: 35,
  },
  chiliGarlic: {
    key: 'chili_garlic',
    patterns: ['chili', 'garlic', 'pepper', 'ໝາກເຜັດ', 'ກະທຽມ'],
    nameEn: 'Garlic & Chili',
    nameLo: 'ກະທຽມ + ໝາກເຜັດ',
    qtyBase: 15,
    baseUnit: 'g',
    estimatedUnitCost: 55,
  },
  vegetables: {
    key: 'fresh_vegetables',
    patterns: ['vegetable', 'onion', 'tomato', 'mushroom', 'lettuce', 'papaya', 'herb', 'ຜັກ', 'ເຫັດ', 'ໝາກຫຸ່ງ'],
    nameEn: 'Fresh Vegetables & Herbs',
    nameLo: 'ຜັກສົດ + ຫອມປ້ອມ / ສະໝຸນໄພ',
    qtyBase: 65,
    baseUnit: 'g',
    estimatedUnitCost: 25,
  },
} satisfies Record<string, StandardIngredientSpec>;

const SPECS = STANDARD_SPECS;

export function buildAutoRecipeDraft(
  product: Product,
  categories: Category[],
  ingredients: Ingredient[],
): { items: RecipeItem[]; totalCost: number; note: string } {
  const activeIngs = ingredients.filter((i) => !i.isArchived);
  const cat = categories.find((c) => c.id === product.categoryId);
  const text = `${product.name} ${product.nameLo} ${cat?.name || ''} ${cat?.nameLo || ''}`.toLowerCase();

  const findIng = (patterns: string[]) =>
    activeIngs.find((ing) => {
      const hay = `${ing.name} ${ing.nameLo} ${ing.category}`.toLowerCase();
      return patterns.some((p) => hay.includes(p));
    });

  const picked: RecipeItem[] = [];
  const addSpec = (spec: StandardIngredientSpec, customQty?: number) => {
    const qty = customQty ?? spec.qtyBase;
    const matched = findIng(spec.patterns);
    if (matched) {
      if (picked.some((p) => p.ingredientId === matched.id)) return;
      picked.push({
        ingredientId: matched.id,
        ingredientName: matched.name,
        qtyBase: qty,
        baseUnit: matched.baseUnit,
        isCustom: false,
      });
      return;
    }
    const customId = `custom_${spec.key}`;
    if (picked.some((p) => p.ingredientId === customId)) return;
    picked.push({
      ingredientId: customId,
      ingredientName: `${spec.nameLo} · ${spec.nameEn}`,
      qtyBase: qty,
      baseUnit: spec.baseUnit,
      isCustom: true,
      estimatedUnitCost: spec.estimatedUnitCost,
    });
  };

  if (
    product.station === 'bar' ||
    /coffee|espresso|latte|cappuccino|americano|mocha|tea|matcha|milk|juice|smoothie|soda|drink|ກາເຟ|ຊາ|ລາເຕ້|ມັດຊະ|ນົມ|ນ້ຳ|ໂຊດາ|ປັ່ນ/.test(
      text,
    )
  ) {
    const isCoffee =
      /coffee|espresso|latte|cappuccino|americano|mocha|macchiato|ກາເຟ|ລາເຕ້|ເອສເປຣສ|ຄາປູ|ອາເມຣິກາໂນ|ມັອກຄ່າ/.test(
        text,
      );
    const isMatcha = /matcha|green tea|ມັດຊະ|ຊາຂຽວ/.test(text);
    const isTea = isMatcha || /tea|thai tea|ຊາ/.test(text);
    const isChocolate = /chocolate|cocoa|mocha|ຊັອກໂກແລັດ|ໂກໂກ້|ມັອກຄ່າ/.test(text);
    const isSodaFruit = /soda|juice|smoothie|lemon|lime|passion|mango|strawberry|ໂຊດາ|ນ້ຳໝາກ|ໝາກນາວ|ປັ່ນ/.test(
      text,
    );
    const isMilkDrink =
      /latte|cappuccino|mocha|milk|matcha|thai tea|caramel|chocolate|cocoa|smoothie|ລາເຕ້|ຄາປູ|ມັອກຄ່າ|ນົມ|ມັດຊະ|ຊາເຢັນ|ໂກໂກ້/.test(
        text,
      );
    const isHotOnly = /hot|ຮ້ອນ/.test(text) && !/iced|cold|frappe|ເຢັນ|ປັ່ນ/.test(text);

    if (isCoffee) addSpec(SPECS.coffeeBeans);
    if (isMatcha) addSpec(SPECS.matchaPowder);
    else if (isTea) addSpec(SPECS.teaLeaves);
    if (isChocolate) addSpec(SPECS.cocoaChoc);
    if (isMilkDrink) addSpec(SPECS.freshMilk);
    if (isSodaFruit) {
      addSpec(SPECS.fruitPuree);
      if (/soda|ໂຊດາ/.test(text)) addSpec(SPECS.sodaWater);
    }
    if (!/americano|black coffee|espresso|ອາເມຣິກາໂນ|ກາເຟດຳ/.test(text) || /sweet|honey|caramel|syrup|latte|tea|soda|ຊາ|ນ້ຳເຊື່ອມ/.test(text)) {
      addSpec(SPECS.syrupSugar);
    }
    if (!isHotOnly) addSpec(SPECS.ice);
    addSpec(SPECS.cupLid);
  } else if (
    product.station === 'dessert' ||
    /croissant|cake|bread|pastry|bakery|muffin|brownie|toast|tart|cookie|waffle|ຄົວຊອງ|ເຄັກ|ຂະໜົມ|ເຂົ້າຈີ່|ບຣາວນີ|ຄຸກກີ້/.test(
      text,
    )
  ) {
    addSpec(SPECS.flour);
    addSpec(SPECS.butter);
    addSpec(SPECS.syrupSugar, 20);
    addSpec(SPECS.egg);
    if (/chocolate|brownie|cocoa|ຊັອກໂກແລັດ|ບຣາວນີ|ໂກໂກ້/.test(text)) {
      addSpec(SPECS.cocoaChoc, 25);
    } else {
      addSpec(SPECS.freshMilk, 35);
    }
    addSpec(SPECS.bakeryBox);
  } else {
    const isSalad = /papaya|somtum|larb|salad|ຍຳ|ຕຳ|ລາບ|ສະຫຼັດ/.test(text);
    const isPastaNoodle = /pasta|spaghetti|noodle|pho|ເຝີ|ພາສຕ້າ|ສະປາເກັດຕີ|ໝີ່|ເສັ້ນ/.test(text);
    const isRiceDish = /rice|fried rice|ເຂົ້າ/.test(text);

    if (/chicken|ໄກ່/.test(text)) addSpec(SPECS.chicken);
    else if (/pork|ໝູ|bacon/.test(text)) addSpec(SPECS.pork);
    else if (/beef|steak|ງົວ|ຊີ້ນງົວ/.test(text)) addSpec(SPECS.beef);
    else if (/shrimp|prawn|seafood|fish|squid|salmon|ກຸ້ງ|ທະເລ|ປາ|ໝຶກ/.test(text)) {
      addSpec(SPECS.seafood);
    } else if (!isSalad) {
      addSpec(SPECS.chicken, 130);
    }

    if (isRiceDish) addSpec(SPECS.rice);
    if (isPastaNoodle) addSpec(SPECS.pastaNoodle);
    if (/cream|cheese|carbonara|ຄຣີມ|ຊີສ/.test(text)) addSpec(SPECS.creamCheese);
    if (/egg|fried rice|omelet|ໄຂ່|ເຂົ້າຜັດ/.test(text)) addSpec(SPECS.egg);
    if (!isSalad) addSpec(SPECS.cookingOil);
    addSpec(SPECS.seasoningSauce);
    addSpec(SPECS.chiliGarlic);
    addSpec(SPECS.vegetables, isSalad ? 140 : 65);
  }

  const totalCost = picked.reduce((sum, item) => {
    const ing = activeIngs.find((i) => i.id === item.ingredientId);
    const unitCost = ing ? ing.wacCostPerBaseUnit : item.estimatedUnitCost || 0;
    return sum + item.qtyBase * unitCost;
  }, 0);

  return {
    items: picked,
    totalCost: Math.round(totalCost * 100) / 100,
    note: 'Real-world standard recipe (ສູດມາດຕະຖານຈິງ)',
  };
}
