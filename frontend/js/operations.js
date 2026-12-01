const cop = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const copPrecise = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const data = await response.json();
  if (!response.ok || data.success === false) throw new Error(data.message || data.result?.message || 'La operación no pudo completarse.');
  return data;
}

function showResult(id, message, details = []) {
  const target = document.getElementById(id);
  if (!target) return;
  target.replaceChildren();
  const paragraph = document.createElement('p');
  paragraph.textContent = message;
  target.appendChild(paragraph);
  details.forEach(value => {
    const line = document.createElement('p');
    line.textContent = value;
    target.appendChild(line);
  });
}

document.getElementById('split-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const participantCount = Number(document.getElementById('split-people').value);
  const sharedAmount = Number(document.getElementById('split-amount').value);
  const individualAmount = Number(document.getElementById('split-individual').value || 0);
  const assignedText = document.getElementById('split-assigned').value.trim();
  const items = [{ name: 'Consumo compartido', unitPrice: sharedAmount, quantity: 1, shared: true }];
  if (individualAmount > 0) {
    items.push({ name: 'Consumo individual', unitPrice: individualAmount, quantity: 1,
      shared: false, assignedTo: assignedText.split(',').map(value => Number(value.trim())) });
  }
  try {
    const data = await apiRequest('/api/billing/split', {
      method: 'POST', body: JSON.stringify({ participantCount, items })
    });
    showResult('split-result', `Total: ${cop.format(data.result.total)} · Suma verificada: ${cop.format(data.result.verifiedTotal)}`,
      data.result.shares.map(person => `Persona ${person.participant}: ${copPrecise.format(person.amount)}`));
  } catch (error) { showResult('split-result', error.message); }
});

document.getElementById('ingredient-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const data = await apiRequest('/api/inventory/ingredients', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('ingredient-name').value,
        unit: document.getElementById('ingredient-unit').value,
        stock: Number(document.getElementById('ingredient-stock').value)
      })
    });
    showResult('inventory-result', `Ingrediente registrado con ID ${data.ingredient.id}.`);
    event.target.reset();
  } catch (error) { showResult('inventory-result', error.message); }
});

document.getElementById('recipe-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const data = await apiRequest('/api/inventory/recipes', {
      method: 'POST',
      body: JSON.stringify({
        productId: Number(document.getElementById('recipe-product').value),
        ingredientId: Number(document.getElementById('recipe-ingredient').value),
        quantity: Number(document.getElementById('recipe-quantity').value)
      })
    });
    showResult('inventory-result', data.message);
    event.target.reset();
  } catch (error) { showResult('inventory-result', error.message); }
});

document.getElementById('inventory-forecast')?.addEventListener('click', async () => {
  try {
    const data = await apiRequest('/api/inventory/forecast');
    const details = data.forecast.map(product => product.remainingOrders == null
      ? `${product.product}: falta configurar una receta.`
      : `${product.product}: ${product.remainingOrders} pedido(s) posibles. Insumo limitante: ${product.bottleneck}.`);
    showResult('inventory-result', data.firstToRunOut
      ? `Primero se agotaría: ${data.firstToRunOut.product} (en ${data.firstToRunOut.remainingOrders} pedido(s)).`
      : 'No hay productos con recetas configuradas.', details);
  } catch (error) { showResult('inventory-result', error.message); }
});

async function refreshOrderQueue() {
  try {
    const data = await apiRequest('/api/orders/queue');
    const target = document.getElementById('order-result');
    target.replaceChildren();
    if (!data.queue.length) {
      showResult('order-result', 'No hay pedidos pendientes.');
      return;
    }
    data.queue.forEach(order => {
      const row = document.createElement('div');
      row.className = 'queue-row';
      const description = document.createElement('span');
      description.textContent = `#${order.id} · ${order.tipo} · ${order.estado} · espera ${order.waitMinutes} min`;
      const status = document.createElement('button');
      status.type = 'button';
      status.className = 'small-action';
      status.textContent = order.estado === 'pendiente' ? 'Preparar' : 'Marcar listo';
      status.addEventListener('click', async () => {
        try {
          await apiRequest(`/api/orders/${order.id}/status`, {
            method: 'PATCH', body: JSON.stringify({ status: order.estado === 'pendiente' ? 'preparando' : 'listo' })
          });
          refreshOrderQueue();
        } catch (error) { showResult('order-result', error.message); }
      });
      row.append(description, status);
      target.appendChild(row);
    });
  } catch (error) { showResult('order-result', error.message); }
}

document.getElementById('order-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const employee = document.getElementById('order-employee').value;
    const customer = document.getElementById('order-customer').value;
    const data = await apiRequest('/api/orders', {
      method: 'POST',
      body: JSON.stringify({
        type: document.getElementById('order-type').value,
        total: Number(document.getElementById('order-total').value),
        employeeId: employee ? Number(employee) : null,
        customerId: customer ? Number(customer) : null
      })
    });
    showResult('order-result', `Pedido #${data.orderId} agregado a la cola.`);
    event.target.reset();
    refreshOrderQueue();
  } catch (error) { showResult('order-result', error.message); }
});

document.getElementById('order-refresh')?.addEventListener('click', refreshOrderQueue);

document.getElementById('change-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const denominations = [...event.target.querySelectorAll('[data-denomination]')].map(input => ({
    value: Number(input.dataset.denomination), count: Number(input.value)
  }));
  try {
    const data = await apiRequest('/api/cash/change', {
      method: 'POST',
      body: JSON.stringify({
        total: Number(document.getElementById('change-total').value),
        received: Number(document.getElementById('change-received').value),
        denominations
      })
    });
    const details = data.result.breakdown.map(item => `${item.count} × ${cop.format(item.value)}`);
    showResult('change-result',
      `Cambio: ${cop.format(data.result.change)} · ${data.result.pieces} pieza(s).`, details);
  } catch (error) { showResult('change-result', error.message); }
});

document.getElementById('invoice-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const order = document.getElementById('invoice-order').value;
    const data = await apiRequest('/api/invoices', {
      method: 'POST',
      body: JSON.stringify({
        employeeId: Number(document.getElementById('invoice-employee').value),
        total: Number(document.getElementById('invoice-total').value),
        orderId: order ? Number(order) : null
      })
    });
    document.getElementById('pay-invoice-id').value = data.invoiceId;
    document.getElementById('void-invoice-id').value = data.invoiceId;
    document.getElementById('void-employee').value = document.getElementById('invoice-employee').value;
    showResult('invoice-result', `Factura #${data.invoiceId} emitida correctamente.`);
    event.target.reset();
  } catch (error) { showResult('invoice-result', error.message); }
});

document.getElementById('invoice-pay-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const id = Number(document.getElementById('pay-invoice-id').value);
    const data = await apiRequest(`/api/invoices/${id}/pay`, {
      method: 'POST', body: JSON.stringify({ method: document.getElementById('pay-method').value })
    });
    showResult('invoice-result', data.message);
  } catch (error) { showResult('invoice-result', error.message); }
});

document.getElementById('invoice-void-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const id = Number(document.getElementById('void-invoice-id').value);
    const data = await apiRequest(`/api/invoices/${id}/void`, {
      method: 'POST',
      body: JSON.stringify({
        employeeId: Number(document.getElementById('void-employee').value),
        reason: document.getElementById('void-reason').value
      })
    });
    showResult('invoice-result', data.message,
      data.alerts.map(alert => `ALERTA: ${alert.message}`));
  } catch (error) { showResult('invoice-result', error.message); }
});

document.getElementById('invoice-alerts')?.addEventListener('click', async () => {
  try {
    const data = await apiRequest('/api/invoices/alerts');
    showResult('invoice-result', `Alertas detectadas en la última hora: ${data.alerts.length}.`,
      data.alerts.map(alert => `Factura #${alert.invoiceId} · empleado #${alert.employeeId} · ${alert.paymentMethod || 'sin pago'}`));
  } catch (error) { showResult('invoice-result', error.message); }
});

refreshOrderQueue();
