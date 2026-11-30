const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateQuote, isLoyaltyEligible, getPreviousBusinessDays } = require('../src/services/promotions');

test('aplica 15% a toda la cuenta cuando supera $30.000 y contiene galletas', () => {
  const result = calculateQuote({ items: [
    { name: 'Latte', category: 'bebida', quantity: 1, unitPrice: 20000 },
    { name: 'Galleta', category: 'galleta', quantity: 1, unitPrice: 12000 }
  ] });
  assert.equal(result.promotions.cookieEligible, true);
  assert.equal(result.promotions.orderDiscount, 4800);
  assert.equal(result.total, 27200);
});

test('no aplica descuento si el consumo es exactamente $30.000', () => {
  const result = calculateQuote({ items: [
    { name: 'Latte', category: 'bebida', quantity: 1, unitPrice: 20000 },
    { name: 'Galleta', category: 'galleta', quantity: 1, unitPrice: 10000 }
  ] });
  assert.equal(result.promotions.cookieEligible, false);
  assert.equal(result.total, 30000);
});

test('comprar solamente galletas no activa la promoción', () => {
  const result = calculateQuote({ items: [
    { name: 'Galleta', category: 'galleta', quantity: 3, unitPrice: 12000 }
  ] });
  assert.equal(result.promotions.cookieEligible, false);
  assert.equal(result.total, 36000);
});

test('reconoce viernes, sábado y lunes como días hábiles consecutivos', () => {
  assert.deepEqual(getPreviousBusinessDays('2026-12-01', 3),
    ['2026-11-30', '2026-11-28', '2026-11-27']);
  assert.equal(isLoyaltyEligible('2026-12-01',
    ['2026-11-27', '2026-11-28', '2026-11-30']), true);
});

test('reinicia fidelización cuando falta una visita', () => {
  assert.equal(isLoyaltyEligible('2026-12-01',
    ['2026-11-27', '2026-11-28']), false);
});

test('domingo no cuenta como día de visita', () => {
  assert.equal(isLoyaltyEligible('2026-11-29',
    ['2026-11-26', '2026-11-27', '2026-11-28']), false);
});

test('cobra el combo a $12.000 y maximiza el ahorro', () => {
  const result = calculateQuote({ items: [
    { name: 'Capuchino', category: 'bebida', quantity: 1, unitPrice: 9000 },
    { name: 'Torta', category: 'postre', quantity: 1, unitPrice: 8000 }
  ] });
  assert.equal(result.promotions.combos, 1);
  assert.equal(result.promotions.comboDiscount, 5000);
  assert.equal(result.total, 12000);
});

test('maximiza la cantidad de combos posibles', () => {
  const result = calculateQuote({ items: [
    { name: 'Bebida premium', category: 'bebida', quantity: 1, unitPrice: 15000 },
    { name: 'Bebida sencilla', category: 'bebida', quantity: 1, unitPrice: 8000 },
    { name: 'Postre grande', category: 'postre', quantity: 1, unitPrice: 8000 },
    { name: 'Postre pequeño', category: 'postre', quantity: 1, unitPrice: 4000 }
  ] });
  assert.equal(result.promotions.combos, 2);
  assert.equal(result.promotions.comboDiscount, 11000);
  assert.equal(result.total, 24000);
});

test('no usa el combo cuando el precio normal es menor', () => {
  const result = calculateQuote({ items: [
    { name: 'Tinto', category: 'bebida', quantity: 1, unitPrice: 5000 },
    { name: 'Postre', category: 'postre', quantity: 1, unitPrice: 6000 }
  ] });
  assert.equal(result.promotions.combos, 0);
  assert.equal(result.total, 11000);
});

test('martes descuenta la mitad de las dos bebidas más baratas entre cuatro', () => {
  const result = calculateQuote({ dayOfWeek: 2, items: [
    { name: 'Bebida A', category: 'bebida', quantity: 1, unitPrice: 10000 },
    { name: 'Bebida B', category: 'bebida', quantity: 1, unitPrice: 8000 },
    { name: 'Bebida C', category: 'bebida', quantity: 1, unitPrice: 6000 },
    { name: 'Bebida D', category: 'bebida', quantity: 1, unitPrice: 4000 }
  ] });
  assert.equal(result.promotions.tuesdayDiscount, 5000);
  assert.equal(result.total, 23000);
});

test('no aplica martes 2x1 a postres', () => {
  const result = calculateQuote({ dayOfWeek: 2, items: [
    { name: 'Torta', category: 'postre', quantity: 2, unitPrice: 8000 }
  ] });
  assert.equal(result.promotions.tuesdayDiscount, 0);
  assert.equal(result.total, 16000);
});

test('combina empleado y hora feliz hasta un máximo del 25%', () => {
  const result = calculateQuote({
    items: [{ name: 'Latte', category: 'bebida', quantity: 1, unitPrice: 20000 }],
    discounts: { employee: { percent: 15 }, happyHour: { percent: 15 } }
  });
  assert.equal(result.promotions.selectedOrderDiscount, 'Empleado + hora feliz');
  assert.equal(result.promotions.orderDiscount, 5000);
  assert.equal(result.total, 15000);
});

test('elige cumpleaños si es el descuento más favorable, sin sumarlo con otros', () => {
  const result = calculateQuote({
    items: [{ name: 'Latte', category: 'bebida', quantity: 1, unitPrice: 20000 }],
    discounts: {
      birthday: { percent: 25 },
      employee: { percent: 10 },
      happyHour: { percent: 10 }
    }
  });
  assert.equal(result.promotions.selectedOrderDiscount, 'Cumpleaños');
  assert.equal(result.promotions.orderDiscount, 5000);
  assert.equal(result.total, 15000);
});

test('el descuento de cumpleaños no se combina con promociones de producto', () => {
  const result = calculateQuote({
    dayOfWeek: 2,
    discounts: { birthday: { percent: 50 } },
    items: [
      { name: 'Bebida A', category: 'bebida', quantity: 1, unitPrice: 10000 },
      { name: 'Bebida B', category: 'bebida', quantity: 1, unitPrice: 8000 }
    ]
  });
  assert.equal(result.promotions.selectedOrderDiscount, 'Cumpleaños');
  assert.equal(result.promotions.tuesdayDiscount, 0);
  assert.equal(result.totalDiscount, 9000);
  assert.equal(result.total, 9000);
});

test('aplica el café de fidelización a mitad de precio', () => {
  const result = calculateQuote({
    customerId: 7,
    currentDate: '2026-12-01',
    previousVisitDates: ['2026-11-27', '2026-11-28', '2026-11-30'],
    items: [{ name: 'Café americano', category: 'bebida', quantity: 1, unitPrice: 8000 }]
  });
  assert.equal(result.promotions.loyaltyEligible, true);
  assert.equal(result.promotions.loyaltyDiscount, 4000);
  assert.equal(result.total, 4000);
});
