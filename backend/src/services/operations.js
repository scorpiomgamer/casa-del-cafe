function money(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) throw new Error('El valor debe ser un número positivo o cero.');
  return Math.round(amount);
}

function splitBill({ items, participantCount }) {
  const count = Number(participantCount);
  if (!Number.isInteger(count) || count < 6 || count > 100) {
    throw new Error('La cuenta compartida requiere entre 6 y 100 participantes.');
  }
  if (!Array.isArray(items) || items.length === 0) throw new Error('Agrega al menos un consumo.');
  const shares = Array(count).fill(0);
  let total = 0;

  for (const [index, item] of items.entries()) {
    const quantity = Number(item.quantity ?? 1);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
      throw new Error(`Cantidad no válida en el consumo ${index + 1}.`);
    }
    const unitAmount = Number(item.unitPrice);
    if (!Number.isFinite(unitAmount) || unitAmount < 0) throw new Error(`Precio no válido en el consumo ${index + 1}.`);
    const amount = Math.round(unitAmount * 100) * quantity;
    total += amount;
    const assigned = item.shared === false
      ? [...new Set((item.assignedTo || []).map(Number))]
      : Array.from({ length: count }, (_, i) => i + 1);
    if (!assigned.length || assigned.some(person => !Number.isInteger(person) || person < 1 || person > count)) {
      throw new Error(`Asigna correctamente el consumo ${index + 1}.`);
    }
    const base = Math.floor(amount / assigned.length);
    const remainder = amount % assigned.length;
    assigned.forEach((person, indexInGroup) => {
      shares[person - 1] += base + (indexInGroup < remainder ? 1 : 0);
    });
  }

  return {
    participantCount: count,
    total: Number((total / 100).toFixed(2)),
    shares: shares.map((amount, index) => ({ participant: index + 1, amount: Number((amount / 100).toFixed(2)) })),
    verifiedTotal: Number((shares.reduce((sum, amount) => sum + amount, 0) / 100).toFixed(2))
  };
}

function forecastInventory(ingredients, recipes) {
  const byId = new Map(ingredients.map(item => [Number(item.id), {
    id: Number(item.id), name: item.name, stock: Number(item.stock)
  }]));
  const products = recipes.map(recipe => {
    const requirements = recipe.ingredients.map(line => {
      const ingredient = byId.get(Number(line.ingredientId));
      if (!ingredient) throw new Error(`No existe el ingrediente ${line.ingredientId}.`);
      const perOrder = Number(line.quantity);
      if (!Number.isFinite(perOrder) || perOrder <= 0) throw new Error('El consumo de receta debe ser mayor que cero.');
      return { ingredientId: ingredient.id, ingredient: ingredient.name, stock: ingredient.stock, perOrder,
        possibleOrders: Math.floor(ingredient.stock / perOrder + 1e-9) };
    });
    const remainingOrders = requirements.length ? Math.min(...requirements.map(line => line.possibleOrders)) : null;
    const bottleneck = remainingOrders == null ? null : requirements.find(line => line.possibleOrders === remainingOrders);
    return { productId: recipe.productId, product: recipe.product, remainingOrders,
      runsOutFirst: remainingOrders === 0, bottleneck: bottleneck?.ingredient || null, requirements };
  }).sort((a, b) => {
    if (a.remainingOrders == null) return 1;
    if (b.remainingOrders == null) return -1;
    return a.remainingOrders - b.remainingOrders;
  });
  return { products, firstToRunOut: products.find(product => product.remainingOrders != null) || null };
}

function prioritizeOrders(orders, now = new Date(), agingFactor = 1.5) {
  const current = new Date(now).getTime();
  return orders.map(order => {
    const created = new Date(order.fecha_pedido || order.createdAt).getTime();
    if (!Number.isFinite(created)) throw new Error('Un pedido tiene una fecha inválida.');
    const waitMinutes = Math.max(0, (current - created) / 60000);
    const delivery = order.tipo === 'domicilio' || order.type === 'domicilio';
    const score = (delivery ? 100 : 0) + waitMinutes * (delivery ? 0.5 : agingFactor);
    return { ...order, waitMinutes: Math.floor(waitMinutes), priorityScore: Number(score.toFixed(2)) };
  }).sort((a, b) => b.priorityScore - a.priorityScore
    || new Date(a.fecha_pedido || a.createdAt) - new Date(b.fecha_pedido || b.createdAt));
}

function calculateChange({ total, received, denominations }) {
  const due = money(total);
  const paid = money(received);
  if (paid < due) throw new Error('El dinero recibido no cubre el total de la cuenta.');
  const change = paid - due;
  if (!Array.isArray(denominations) || !denominations.length) throw new Error('Indica las denominaciones disponibles en caja.');
  if (change > 2000000) throw new Error('El cambio supera el límite de cálculo de $2.000.000.');

  const normalized = denominations.map(item => ({
    value: money(item.value),
    count: Number(item.count)
  })).filter(item => item.value > 0 && Number.isInteger(item.count) && item.count >= 0)
    .sort((a, b) => b.value - a.value);
  if (!normalized.length) throw new Error('No hay denominaciones válidas en caja.');

  const dp = Array(change + 1).fill(Infinity);
  const solution = Array(change + 1).fill(null);
  dp[0] = 0;

  normalized.forEach(coin => {
    let remaining = coin.count;
    let bundle = 1;
    while (remaining > 0) {
      const quantity = Math.min(bundle, remaining);
      const value = coin.value * quantity;
      for (let amount = change; amount >= value; amount -= 1) {
        if (dp[amount - value] + quantity < dp[amount]) {
          dp[amount] = dp[amount - value] + quantity;
          solution[amount] = {
            previous: solution[amount - value],
            denomination: coin.value,
            quantity
          };
        }
      }
      remaining -= quantity;
      bundle *= 2;
    }
  });

  if (!Number.isFinite(dp[change])) {
    return { exact: false, total: due, received: paid, change, pieces: null,
      message: 'La caja no tiene una combinación exacta para entregar el cambio.' };
  }
  const breakdown = {};
  let node = solution[change];
  while (node) {
    breakdown[node.denomination] = (breakdown[node.denomination] || 0) + node.quantity;
    node = node.previous;
  }
  return { exact: true, total: due, received: paid, change, pieces: dp[change],
    breakdown: Object.entries(breakdown).map(([value, count]) => ({ value: Number(value), count })),
    message: 'Cambio calculado con el menor número de billetes y monedas disponibles.' };
}


function calculateDayPrice(basePrice, dateTime, isHoliday = false) {
  const base = Number(basePrice);
  const date = new Date(dateTime);
  if (!Number.isFinite(base) || base < 0 || !Number.isFinite(date.getTime())) {
    throw new Error('Precio base o fecha no válidos.');
  }
  const month = date.getMonth() + 1;
  const day = date.getDay();
  const hour = date.getHours();
  const holiday = Boolean(isHoliday);
  const factors = [];
  let multiplier = 1;
  if (month === 12) {
    multiplier *= 1.05;
    factors.push('Temporada de diciembre: +5%');
  }
  const weekdayMorning = !holiday && day >= 1 && day <= 5 && hour < 12;
  if (weekdayMorning) {
    multiplier *= 0.9;
    factors.push('Mañana entre semana: -10%');
  }
  if (holiday) factors.push('Día festivo: horario y reglas de domingo');
  return {
    basePrice: Number(base.toFixed(2)),
    finalPrice: Number((base * multiplier).toFixed(2)),
    multiplier: Number(multiplier.toFixed(4)),
    factors,
    holiday,
    fixedAt: date.toISOString()
  };
}

function chooseTables(tables, adjacency, partySize) {
  const size = Number(partySize);
  if (!Number.isInteger(size) || size < 1 || size > 20) throw new Error('El tamaño del grupo debe estar entre 1 y 20 personas.');
  const available = tables.filter(table => !Boolean(table.ocupada));
  const candidates = available.filter(table => Number(table.capacidad) >= size)
    .map(table => ({ tableIds: [Number(table.id)], tableNumbers: [Number(table.numero)], capacity: Number(table.capacidad) }));
  const freeIds = new Set(available.map(table => Number(table.id)));
  const byId = new Map(tables.map(table => [Number(table.id), table]));
  adjacency.forEach(edge => {
    const a = Number(edge.mesa_id);
    const b = Number(edge.mesa_adyacente_id);
    if (!freeIds.has(a) || !freeIds.has(b)) return;
    const first = byId.get(a);
    const second = byId.get(b);
    if (!first || !second) return;
    const capacity = Number(first.capacidad) + Number(second.capacidad);
    if (capacity >= size) candidates.push({
      tableIds: [a, b],
      tableNumbers: [Number(first.numero), Number(second.numero)],
      capacity
    });
  });
  candidates.sort((a, b) => a.capacity - b.capacity || a.tableIds.length - b.tableIds.length);
  return candidates[0] || null;
}

function weeklyTopProducts(rows, limit = 3) {
  if (!Array.isArray(rows) || !rows.length) return [];
  const ranked = rows.map(row => ({ ...row, revenue: Number(row.revenue) }))
    .sort((a, b) => b.revenue - a.revenue || String(a.product).localeCompare(String(b.product), 'es'));
  if (ranked.length <= limit) return ranked;
  const cutoff = ranked[limit - 1].revenue;
  return ranked.filter(row => row.revenue >= cutoff);
}

module.exports = { splitBill, forecastInventory, prioritizeOrders, calculateChange, calculateDayPrice, chooseTables, weeklyTopProducts };
