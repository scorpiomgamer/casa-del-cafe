const test = require('node:test');
const assert = require('node:assert/strict');
const { splitBill, forecastInventory, prioritizeOrders, calculateChange, calculateDayPrice, chooseTables, weeklyTopProducts } = require('../src/services/operations');

test('divide una cuenta compartida entre seis y conserva exactamente el total', () => {
  const result = splitBill({
    participantCount: 6,
    items: [{ name: 'Pizza', unitPrice: 10000, quantity: 1, shared: true }]
  });
  assert.deepEqual(result.shares.map(person => person.amount), [1666.67, 1666.67, 1666.67, 1666.67, 1666.66, 1666.66]);
  assert.equal(result.verifiedTotal, 10000);
});

test('asigna consumos individuales y compartidos sin perder dinero', () => {
  const result = splitBill({
    participantCount: 6,
    items: [
      { name: 'Jarra', unitPrice: 12000, shared: true },
      { name: 'Café', unitPrice: 5000, quantity: 1, shared: false, assignedTo: [1, 2] }
    ]
  });
  assert.equal(result.verifiedTotal, 17000);
  assert.equal(result.shares.reduce((sum, item) => sum + item.amount, 0), 17000);
  assert.equal(result.shares[0].amount, 4500);
  assert.equal(result.shares[1].amount, 4500);
});

test('rechaza división entre menos de seis personas', () => {
  assert.throws(() => splitBill({ participantCount: 5, items: [{ unitPrice: 1000 }] }));
});

test('calcula cuántos pedidos pueden prepararse según el ingrediente limitante', () => {
  const result = forecastInventory(
    [{ id: 1, name: 'Café', stock: 100 }, { id: 2, name: 'Leche', stock: 30 }],
    [{ productId: 4, product: 'Latte', ingredients: [
      { ingredientId: 1, quantity: 10 }, { ingredientId: 2, quantity: 5 }
    ] }]
  );
  assert.equal(result.products[0].remainingOrders, 6);
  assert.equal(result.products[0].bottleneck, 'Leche');
});

test('prioriza domicilios, pero el envejecimiento permite que una mesa antigua avance', () => {
  const now = new Date('2026-12-01T12:00:00Z');
  const queue = prioritizeOrders([
    { id: 1, tipo: 'mesa', fecha_pedido: '2026-12-01T09:00:00Z' },
    { id: 2, tipo: 'domicilio', fecha_pedido: '2026-12-01T11:50:00Z' }
  ], now);
  assert.equal(queue[0].id, 1);
  assert.ok(queue[0].priorityScore > queue[1].priorityScore);
});

test('calcula cambio exacto usando el menor número de piezas disponibles', () => {
  const result = calculateChange({
    total: 12500, received: 20000,
    denominations: [
      { value: 2000, count: 3 }, { value: 1000, count: 2 },
      { value: 500, count: 5 }, { value: 100, count: 10 }
    ]
  });
  assert.equal(result.exact, true);
  assert.equal(result.change, 7500);
  assert.equal(result.pieces, 5);
  assert.equal(result.breakdown.reduce((sum, item) => sum + item.value * item.count, 0), 7500);
});

test('advierte cuando la caja no puede entregar el cambio exacto', () => {
  const result = calculateChange({
    total: 7000, received: 10000,
    denominations: [{ value: 2000, count: 1 }, { value: 500, count: 1 }]
  });
  assert.equal(result.exact, false);
});

test('rechaza un pago inferior al total', () => {
  assert.throws(() => calculateChange({ total: 10000, received: 9000, denominations: [{ value: 1000, count: 10 }] }));
});

test('reparte centavos sin alterar el valor original', () => {
  const result = splitBill({
    participantCount: 6,
    items: [{ name: 'Consumo', unitPrice: 10000.01, shared: true }]
  });
  assert.equal(result.total, 10000.01);
  assert.equal(result.verifiedTotal, 10000.01);
  assert.equal(result.shares.reduce((sum, person) => sum + Math.round(person.amount * 100), 0), 1000001);
});

test('encuentra el mínimo de piezas y no depende de una estrategia voraz', () => {
  const result = calculateChange({
    total: 0, received: 6,
    denominations: [{ value: 4, count: 1 }, { value: 3, count: 2 }, { value: 1, count: 10 }]
  });
  assert.equal(result.exact, true);
  assert.equal(result.pieces, 2);
  assert.deepEqual(result.breakdown, [{ value: 3, count: 2 }]);
});

test('maneja cantidades decimales de recetas sin perder pedidos por precisión flotante', () => {
  const result = forecastInventory(
    [{ id: 1, name: 'Jarabe', stock: 0.3 }],
    [{ productId: 8, product: 'Bebida', ingredients: [{ ingredientId: 1, quantity: 0.1 }] }]
  );
  assert.equal(result.products[0].remainingOrders, 3);
});

test('combina el ajuste de diciembre y la mañana entre semana', () => {
  const date = new Date(2026, 11, 2, 9, 0, 0);
  const result = calculateDayPrice(10000, date, false);
  assert.equal(result.finalPrice, 9450);
  assert.equal(result.factors.length, 2);
});

test('un festivo evita el descuento de mañana entre semana', () => {
  const date = new Date(2026, 11, 2, 9, 0, 0);
  const result = calculateDayPrice(10000, date, true);
  assert.equal(result.finalPrice, 10500);
  assert.equal(result.factors.some(factor => factor.includes('-10%')), false);
});

test('asigna a un grupo de siete dos mesas adyacentes libres sin usar mesas ocupadas', () => {
  const tables = [
    { id: 1, numero: 1, capacidad: 2, ocupada: 1 },
    { id: 2, numero: 2, capacidad: 4, ocupada: 0 },
    { id: 3, numero: 3, capacidad: 6, ocupada: 0 }
  ];
  const result = chooseTables(tables, [
    { mesa_id: 1, mesa_adyacente_id: 2 },
    { mesa_id: 2, mesa_adyacente_id: 3 }
  ], 7);
  assert.deepEqual(result.tableIds, [2, 3]);
  assert.equal(result.capacity, 10);
});

test('rechaza asignar mesas cuando solo hay mesas ocupadas o insuficientes', () => {
  const result = chooseTables(
    [{ id: 1, numero: 1, capacidad: 6, ocupada: 1 }],
    [],
    7
  );
  assert.equal(result, null);
});

test('incluye todos los productos empatados en el tercer puesto', () => {
  const result = weeklyTopProducts([
    { product: 'A', revenue: 100 },
    { product: 'B', revenue: 90 },
    { product: 'C', revenue: 80 },
    { product: 'D', revenue: 80 },
    { product: 'E', revenue: 70 }
  ]);
  assert.deepEqual(result.map(item => item.product), ['A', 'B', 'C', 'D']);
});
