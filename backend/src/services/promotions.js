const MONEY_LIMIT = 3000000;
const COMBO_PRICE = 1200000;

function toCents(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error('El precio debe ser un número positivo o cero.');
  }
  return Math.round(amount * 100);
}

function fromCents(value) {
  return Number((value / 100).toFixed(2));
}

function normalizeItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Debes enviar al menos un producto.');
  }

  const units = [];
  items.forEach((item, index) => {
    const quantity = Number(item.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      throw new Error(`La cantidad del producto ${index + 1} no es válida.`);
    }

    const category = String(item.category || '').toLowerCase();
    if (!['bebida', 'postre', 'galleta', 'otro'].includes(category)) {
      throw new Error(`La categoría del producto ${index + 1} no es válida.`);
    }

    const unitPrice = toCents(item.unitPrice);
    for (let i = 0; i < quantity; i += 1) {
      units.push({
        name: String(item.name || 'Producto'),
        category,
        unitPrice,
        isCoffee: item.isCoffee === true || /caf[eé]|coffee/i.test(String(item.name || ''))
      });
    }
  });

  return units;
}

function getPreviousBusinessDays(dateString, count) {
  const date = new Date(`${dateString}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new Error('La fecha no es válida.');

  const days = [];
  while (days.length < count) {
    date.setUTCDate(date.getUTCDate() - 1);
    if (date.getUTCDay() !== 0) {
      days.push(date.toISOString().slice(0, 10));
    }
  }
  return days;
}

function isLoyaltyEligible(currentDate, previousVisitDates = []) {
  const current = new Date(`${currentDate}T12:00:00Z`);
  if (Number.isNaN(current.getTime()) || current.getUTCDay() === 0) return false;

  const visits = new Set(previousVisitDates);
  return getPreviousBusinessDays(currentDate, 3).every(day => visits.has(day));
}

function applyCombo(units) {
  const beverages = units
    .filter(unit => unit.category === 'bebida')
    .sort((a, b) => a.unitPrice - b.unitPrice);
  const desserts = units
    .filter(unit => unit.category === 'postre')
    .sort((a, b) => b.unitPrice - a.unitPrice);

  const used = new Set();
  let discount = 0;
  let combos = 0;
  let beverageIndex = 0;
  let dessertIndex = 0;

  while (beverageIndex < beverages.length && dessertIndex < desserts.length) {
    const beverage = beverages[beverageIndex];
    const dessert = desserts[dessertIndex];
    const combined = beverage.unitPrice + dessert.unitPrice;

    if (combined > COMBO_PRICE) {
      used.add(beverage);
      used.add(dessert);
      discount += combined - COMBO_PRICE;
      combos += 1;
      beverageIndex += 1;
      dessertIndex += 1;
    } else {
      beverageIndex += 1;
    }
  }

  return { used, discount, combos };
}

function calculateQuote(input) {
  const units = normalizeItems(input.items);
  const subtotal = units.reduce((sum, unit) => sum + unit.unitPrice, 0);
  const hasCookie = units.some(unit => unit.category === 'galleta');
  const hasOtherProduct = units.some(unit => unit.category !== 'galleta');
  const cookieEligible = subtotal > MONEY_LIMIT && hasCookie && hasOtherProduct;

  const combo = applyCombo(units);
  const discountedUnits = new Set(combo.used);
  let tuesdayDiscount = 0;
  let loyaltyDiscount = 0;

  const orderDate = input.currentDate || new Date().toISOString().slice(0, 10);
  const dayOfWeek = input.dayOfWeek == null
    ? new Date(`${orderDate}T12:00:00Z`).getUTCDay()
    : Number(input.dayOfWeek);

  if (dayOfWeek === 2) {
    const remainingBeverages = units
      .filter(unit => unit.category === 'bebida' && !discountedUnits.has(unit))
      .sort((a, b) => a.unitPrice - b.unitPrice);
    const freeHalfCount = Math.floor(remainingBeverages.length / 2);
    for (const unit of remainingBeverages.slice(0, freeHalfCount)) {
      tuesdayDiscount += Math.round(unit.unitPrice / 2);
      discountedUnits.add(unit);
    }
  }

  const loyaltyEligible = input.customerId != null
    && isLoyaltyEligible(input.currentDate, input.previousVisitDates || []);

  if (loyaltyEligible) {
    const eligibleCoffee = units
      .filter(unit => unit.category === 'bebida' && unit.isCoffee && !discountedUnits.has(unit))
      .sort((a, b) => a.unitPrice - b.unitPrice)[0];
    if (eligibleCoffee) {
      loyaltyDiscount = Math.round(eligibleCoffee.unitPrice / 2);
      discountedUnits.add(eligibleCoffee);
    }
  }

  const calculatedItemDiscount = combo.discount + tuesdayDiscount + loyaltyDiscount;
  const amountAfterItemPromos = Math.max(0, subtotal - calculatedItemDiscount);

  const cookieDiscount = cookieEligible ? Math.round(amountAfterItemPromos * 0.15) : 0;
  const birthdayPercent = Number(input.discounts?.birthday?.percent || 0);
  const employeePercent = Number(input.discounts?.employee?.percent || 0);
  const happyHourPercent = Number(input.discounts?.happyHour?.percent || 0);

  for (const percent of [birthdayPercent, employeePercent, happyHourPercent]) {
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      throw new Error('Los porcentajes deben estar entre 0 y 100.');
    }
  }

  const birthdayDiscount = Math.round(subtotal * birthdayPercent / 100);
  const employeeHappyPercent = Math.min(25, employeePercent + happyHourPercent);
  const employeeHappyDiscount = Math.round(amountAfterItemPromos * employeeHappyPercent / 100);

  const regularOptions = [
    { name: 'Ninguno', amount: 0 },
    { name: 'Compra de galletas', amount: cookieDiscount },
    { name: 'Empleado + hora feliz', amount: employeeHappyDiscount }
  ];
  regularOptions.sort((a, b) => b.amount - a.amount);
  const bestRegularOption = regularOptions[0];

  const birthdayIsBest = birthdayDiscount > calculatedItemDiscount + bestRegularOption.amount;
  const selected = birthdayIsBest
    ? { name: 'Cumpleaños', amount: birthdayDiscount }
    : bestRegularOption;
  const appliedItemDiscount = birthdayIsBest ? 0 : calculatedItemDiscount;
  const totalDiscount = appliedItemDiscount + selected.amount;
  const total = Math.max(0, subtotal - totalDiscount);

  return {
    subtotal: fromCents(subtotal),
    promotions: {
      combos: birthdayIsBest ? 0 : combo.combos,
      comboDiscount: fromCents(birthdayIsBest ? 0 : combo.discount),
      tuesdayDiscount: fromCents(birthdayIsBest ? 0 : tuesdayDiscount),
      loyaltyDiscount: fromCents(birthdayIsBest ? 0 : loyaltyDiscount),
      loyaltyEligible,
      cookieEligible,
      selectedOrderDiscount: selected.name,
      orderDiscount: fromCents(selected.amount)
    },
    totalDiscount: fromCents(totalDiscount),
    total: fromCents(total)
  };
}

module.exports = {
  calculateQuote,
  isLoyaltyEligible,
  getPreviousBusinessDays
};
