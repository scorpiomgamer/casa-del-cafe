const promoForm = document.getElementById('promo-item-form');
const promoItemsList = document.getElementById('promo-items');
const promoResult = document.getElementById('promo-result');
const promoItems = [];
const currency = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0
});

function localDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function renderPromoItems() {
  promoItemsList.replaceChildren();
  document.getElementById('promo-count').textContent =
    `${promoItems.length} producto(s)`;

  if (promoItems.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'muted';
    empty.textContent = 'Todavía no hay productos agregados.';
    promoItemsList.appendChild(empty);
    return;
  }

  promoItems.forEach((item, index) => {
    const row = document.createElement('li');
    const description = document.createElement('span');
    const remove = document.createElement('button');

    description.textContent =
      `${item.quantity} × ${item.name} · ${currency.format(item.unitPrice)}`;
    remove.type = 'button';
    remove.className = 'remove-item';
    remove.textContent = 'Quitar';
    remove.addEventListener('click', () => {
      promoItems.splice(index, 1);
      renderPromoItems();
    });

    row.append(description, remove);
    promoItemsList.appendChild(row);
  });
}

promoForm?.addEventListener('submit', event => {
  event.preventDefault();

  const name = document.getElementById('promo-name').value.trim();
  const category = document.getElementById('promo-category').value;
  const unitPrice = Number(document.getElementById('promo-price').value);
  const quantity = Number(document.getElementById('promo-quantity').value);

  if (!name || !Number.isFinite(unitPrice) || unitPrice < 0
      || !Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
    promoResult.textContent = 'Revisa el nombre, el precio y la cantidad del producto.';
    return;
  }

  promoItems.push({ name, category, unitPrice, quantity });
  promoForm.reset();
  document.getElementById('promo-quantity').value = 1;
  renderPromoItems();
  promoResult.textContent = 'Producto agregado. Ya puedes calcular el pedido.';
});

document.getElementById('promo-day').value = String(new Date().getDay());

document.getElementById('promo-calculate')?.addEventListener('click', async () => {
  if (promoItems.length === 0) {
    promoResult.textContent = 'Agrega al menos un producto para calcular el pedido.';
    return;
  }

  promoResult.textContent = 'Calculando promociones...';
  const customerValue = document.getElementById('promo-customer').value;
  const body = {
    items: promoItems,
    currentDate: localDate(),
    dayOfWeek: Number(document.getElementById('promo-day').value),
    discounts: {
      birthday: { percent: Number(document.getElementById('promo-birthday').value || 0) },
      employee: { percent: Number(document.getElementById('promo-employee').value || 0) },
      happyHour: { percent: Number(document.getElementById('promo-happy').value || 0) }
    }
  };

  if (customerValue) body.customerId = Number(customerValue);

  try {
    const response = await fetch('/api/promotions/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'No fue posible calcular el pedido.');
    }

    const quote = data.quote;
    const details = [
      `Subtotal: ${currency.format(quote.subtotal)}`,
      `Combos aplicados: ${quote.promotions.combos}`,
      `Descuento por combos: ${currency.format(quote.promotions.comboDiscount)}`,
      `Martes 2x1: ${currency.format(quote.promotions.tuesdayDiscount)}`,
      `Fidelización: ${currency.format(quote.promotions.loyaltyDiscount)}`,
      `Descuento seleccionado: ${quote.promotions.selectedOrderDiscount} (${currency.format(quote.promotions.orderDiscount)})`,
      `Descuento total: ${currency.format(quote.totalDiscount)}`,
      `TOTAL A PAGAR: ${currency.format(quote.total)}`
    ];

    promoResult.replaceChildren();
    details.forEach((detail, index) => {
      const line = document.createElement(index === details.length - 1 ? 'strong' : 'p');
      line.textContent = detail;
      promoResult.appendChild(line);
    });

    if (customerValue && quote.promotions.loyaltyEligible) {
      const note = document.createElement('p');
      note.className = 'promo-note';
      note.textContent = 'El cliente cumple la condición de fidelización.';
      promoResult.appendChild(note);
    }
  } catch (error) {
    promoResult.textContent = error.message;
  }
});

document.getElementById('promo-clear')?.addEventListener('click', () => {
  promoItems.length = 0;
  renderPromoItems();
  promoResult.textContent = 'El pedido fue limpiado.';
});

document.getElementById('customer-create-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const name = document.getElementById('new-customer-name').value.trim();
  const message = document.getElementById('customer-message');
  message.textContent = 'Registrando cliente...';

  try {
    const response = await fetch('/api/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.message);

    document.getElementById('promo-customer').value = data.customer.id;
    document.getElementById('new-customer-name').value = '';
    message.textContent = `Cliente creado. ID asignado: ${data.customer.id}`;
  } catch (error) {
    message.textContent = error.message || 'No fue posible crear el cliente.';
  }
});

document.getElementById('promo-register-visit')?.addEventListener('click', async () => {
  const customerId = Number(document.getElementById('promo-customer').value);
  if (!Number.isInteger(customerId) || customerId < 1) {
    promoResult.textContent = 'Primero registra un cliente o escribe un ID válido.';
    return;
  }

  try {
    const response = await fetch(`/api/customers/${customerId}/visits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: localDate() })
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.message);

    const loyaltyResponse = await fetch(`/api/customers/${customerId}/loyalty?date=${localDate()}`);
    const loyalty = await loyaltyResponse.json();
    promoResult.textContent = data.message + ' ' + (loyalty.message || '');
  } catch (error) {
    promoResult.textContent = error.message || 'No fue posible registrar la visita.';
  }
});

renderPromoItems();
