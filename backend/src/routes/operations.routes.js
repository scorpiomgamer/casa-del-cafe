const express = require('express');
const pool = require('../config/database');
const { splitBill, prioritizeOrders, calculateChange, calculateDayPrice, chooseTables, weeklyTopProducts } = require('../services/operations');

const router = express.Router();

router.post('/billing/split', (req, res) => {
  try {
    res.json({ success: true, result: splitBill(req.body) });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.post('/cash/change', (req, res) => {
  try {
    const result = calculateChange(req.body);
    res.status(result.exact ? 200 : 409).json({ success: result.exact, result });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.get('/inventory/forecast', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT p.id AS productId, p.nombre AS product,
        i.id AS ingredientId, i.nombre AS ingredient, i.stock_actual AS stock,
        i.unidad AS unit, rp.cantidad AS perOrder
      FROM productos p
      LEFT JOIN recetas_producto rp ON rp.producto_id = p.id
      LEFT JOIN ingredientes i ON i.id = rp.ingrediente_id AND i.activo = TRUE
      WHERE p.activo = TRUE
      ORDER BY p.nombre, i.nombre
    `);
    const products = new Map();
    rows.forEach(row => {
      if (!products.has(row.productId)) products.set(row.productId, {
        productId: row.productId, product: row.product, ingredients: []
      });
      if (row.ingredientId != null) products.get(row.productId).ingredients.push({
        ingredientId: row.ingredientId, name: row.ingredient, stock: Number(row.stock),
        unit: row.unit, perOrder: Number(row.perOrder)
      });
    });
    const forecast = [...products.values()].map(product => {
      const limits = product.ingredients.map(line => ({
        ...line, possibleOrders: Math.floor(line.stock / line.perOrder + 1e-9)
      }));
      const remainingOrders = limits.length ? Math.min(...limits.map(line => line.possibleOrders)) : null;
      const bottleneck = limits.find(line => line.possibleOrders === remainingOrders);
      return { ...product, remainingOrders, runsOutFirst: remainingOrders === 0,
        bottleneck: bottleneck?.name || null, requirements: limits };
    }).sort((a, b) => {
      if (a.remainingOrders == null) return 1;
      if (b.remainingOrders == null) return -1;
      return a.remainingOrders - b.remainingOrders;
    });
    res.json({ success: true, forecast, firstToRunOut: forecast.find(item => item.remainingOrders != null) || null });
  } catch (error) {
    res.status(500).json({ success: false, message: 'No fue posible calcular el inventario.' });
  }
});

router.post('/inventory/ingredients', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const unit = String(req.body.unit || '').trim();
    const stock = Number(req.body.stock);
    if (name.length < 2 || !unit || !Number.isFinite(stock) || stock < 0) {
      return res.status(400).json({ success: false, message: 'Nombre, unidad y stock inicial válidos son obligatorios.' });
    }
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.query(
        'INSERT INTO ingredientes (nombre, unidad, stock_actual) VALUES (?, ?, ?)',
        [name, unit, stock]
      );
      if (stock > 0) await connection.query(
        'INSERT INTO movimientos_inventario (ingrediente_id, tipo, cantidad, motivo) VALUES (?, ?, ?, ?)',
        [result.insertId, 'entrada', stock, 'Stock inicial']
      );
      await connection.commit();
      res.status(201).json({ success: true, ingredient: { id: result.insertId, name, unit, stock } });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
  } catch (error) {
    res.status(400).json({ success: false, message: error.code === 'ER_DUP_ENTRY' ? 'Ya existe un ingrediente con ese nombre.' : error.message });
  }
});

router.post('/inventory/ingredients/:id/stock', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const quantity = Number(req.body.quantity);
    const type = req.body.type;
    if (!Number.isInteger(id) || id < 1 || !Number.isFinite(quantity) || quantity <= 0
        || !['entrada', 'salida', 'ajuste'].includes(type)) {
      return res.status(400).json({ success: false, message: 'Movimiento de inventario no válido.' });
    }
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.query('SELECT stock_actual FROM ingredientes WHERE id = ? FOR UPDATE', [id]);
      if (!rows.length) { await connection.rollback(); return res.status(404).json({ success: false, message: 'Ingrediente no encontrado.' }); }
      const current = Number(rows[0].stock_actual);
      const next = type === 'entrada' ? current + quantity : type === 'salida' ? current - quantity : quantity;
      if (next < 0) { await connection.rollback(); return res.status(409).json({ success: false, message: 'El movimiento dejaría el inventario en negativo.' }); }
      await connection.query('UPDATE ingredientes SET stock_actual = ? WHERE id = ?', [next, id]);
      await connection.query(
        'INSERT INTO movimientos_inventario (ingrediente_id, tipo, cantidad, motivo) VALUES (?, ?, ?, ?)',
        [id, type, quantity, String(req.body.reason || '').slice(0, 255) || null]
      );
      await connection.commit();
      res.json({ success: true, ingredientId: id, previousStock: current, stock: next });
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  } catch (error) { res.status(500).json({ success: false, message: 'No fue posible actualizar el inventario.' }); }
});

router.post('/inventory/recipes', async (req, res) => {
  try {
    const productId = Number(req.body.productId);
    const ingredientId = Number(req.body.ingredientId);
    const quantity = Number(req.body.quantity);
    if (!Number.isInteger(productId) || productId < 1 || !Number.isInteger(ingredientId)
        || ingredientId < 1 || !Number.isFinite(quantity) || quantity <= 0) {
      return res.status(400).json({ success: false, message: 'Datos de receta no válidos.' });
    }
    await pool.query(
      'INSERT INTO recetas_producto (producto_id, ingrediente_id, cantidad) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE cantidad = VALUES(cantidad)',
      [productId, ingredientId, quantity]
    );
    res.status(201).json({ success: true, message: 'Receta guardada correctamente.' });
  } catch (error) { res.status(400).json({ success: false, message: 'No fue posible guardar la receta. Verifica los IDs.' }); }
});

router.get('/orders/queue', async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT id, tipo, estado, fecha_pedido, total FROM pedidos WHERE estado IN ('pendiente', 'preparando') ORDER BY fecha_pedido ASC"
    );
    res.json({ success: true, queue: prioritizeOrders(rows, new Date()) });
  } catch (error) { res.status(500).json({ success: false, message: 'No fue posible consultar la cola de pedidos.' }); }
});

router.post('/orders', async (req, res) => {
  try {
    const type = req.body.type;
    const employeeId = req.body.employeeId == null ? null : Number(req.body.employeeId);
    const customerId = req.body.customerId == null ? null : Number(req.body.customerId);
    const total = Number(req.body.total || 0);
    if (!['mesa', 'domicilio'].includes(type) || !Number.isFinite(total) || total < 0) {
      return res.status(400).json({ success: false, message: 'Tipo de pedido o total no válido.' });
    }
    const [result] = await pool.query(
      'INSERT INTO pedidos (tipo, empleado_id, cliente_id, subtotal, total) VALUES (?, ?, ?, ?, ?)',
      [type, employeeId, customerId, total, total]
    );
    res.status(201).json({ success: true, orderId: result.insertId, message: 'Pedido agregado a la cola.' });
  } catch (error) { res.status(400).json({ success: false, message: 'No fue posible registrar el pedido. Verifica cliente y empleado.' }); }
});

router.patch('/orders/:id/status', async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const id = Number(req.params.id);
    const status = req.body.status;
    if (!Number.isInteger(id) || id < 1 || !['pendiente', 'preparando', 'listo', 'entregado', 'cancelado'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Pedido o estado no válido.' });
    }
    await connection.beginTransaction();
    const [orders] = await connection.query('SELECT id, mesa_id, inventario_descontado FROM pedidos WHERE id = ? FOR UPDATE', [id]);
    if (!orders.length) { await connection.rollback(); return res.status(404).json({ success: false, message: 'Pedido no encontrado.' }); }
    let consumed = false;
    if (status === 'entregado' && !orders[0].inventario_descontado) {
      const [lines] = await connection.query(
        'SELECT dp.producto_id AS productId, dp.cantidad AS quantity, rp.ingrediente_id AS ingredientId, rp.cantidad AS perUnit FROM detalle_pedido dp JOIN recetas_producto rp ON rp.producto_id = dp.producto_id WHERE dp.pedido_id = ?',
        [id]
      );
      const requirements = new Map();
      lines.forEach(line => {
        const key = Number(line.ingredientId);
        requirements.set(key, (requirements.get(key) || 0) + Number(line.quantity) * Number(line.perUnit));
      });
      for (const [ingredientId, amount] of requirements) {
        const [stockRows] = await connection.query('SELECT nombre, stock_actual FROM ingredientes WHERE id = ? AND activo = TRUE FOR UPDATE', [ingredientId]);
        if (!stockRows.length || Number(stockRows[0].stock_actual) + 1e-9 < amount) {
          await connection.rollback();
          return res.status(409).json({ success: false, message: `Inventario insuficiente para ${stockRows[0]?.nombre || 'un ingrediente'}; el pedido no se puede entregar.` });
        }
      }
      for (const [ingredientId, amount] of requirements) {
        await connection.query('UPDATE ingredientes SET stock_actual = stock_actual - ? WHERE id = ?', [amount, ingredientId]);
        await connection.query(
          'INSERT INTO movimientos_inventario (ingrediente_id, tipo, cantidad, motivo) VALUES (?, ?, ?, ?)',
          [ingredientId, 'salida', amount, `Consumo automático del pedido #${id}`]
        );
      }
      await connection.query('UPDATE pedidos SET inventario_descontado = TRUE WHERE id = ?', [id]);
      consumed = requirements.size > 0;
    }
    await connection.query('UPDATE pedidos SET estado = ? WHERE id = ?', [status, id]);
    if (status === 'entregado' || status === 'cancelado') {
      const [assignedTables] = await connection.query('SELECT mesa_id FROM pedido_mesas WHERE pedido_id = ?', [id]);
      const tableIds = assignedTables.map(row => Number(row.mesa_id));
      if (orders[0].mesa_id && !tableIds.includes(Number(orders[0].mesa_id))) tableIds.push(Number(orders[0].mesa_id));
      if (tableIds.length) {
        await connection.query(`UPDATE mesas SET ocupada = FALSE WHERE id IN (${tableIds.map(() => '?').join(',')})`, tableIds);
      }
      await connection.query('DELETE FROM pedido_mesas WHERE pedido_id = ?', [id]);
    }
    await connection.commit();
    res.json({ success: true, inventoryConsumed: consumed, message: consumed ? 'Pedido actualizado e inventario descontado.' : 'Estado del pedido actualizado.' });
  } catch (error) {
    await connection.rollback();
    res.status(500).json({ success: false, message: 'No fue posible actualizar el pedido.' });
  } finally { connection.release(); }
});

router.post('/invoices', async (req, res) => {
  try {
    const employeeId = Number(req.body.employeeId);
    const total = Number(req.body.total);
    const orderId = req.body.orderId == null ? null : Number(req.body.orderId);
    if (!Number.isInteger(employeeId) || employeeId < 1 || !Number.isFinite(total) || total < 0) {
      return res.status(400).json({ success: false, message: 'Empleado y total válidos son obligatorios.' });
    }
    const [result] = await pool.query(
      'INSERT INTO facturas (pedido_id, empleado_id, total) VALUES (?, ?, ?)',
      [orderId, employeeId, total]
    );
    res.status(201).json({ success: true, invoiceId: result.insertId });
  } catch (error) { res.status(400).json({ success: false, message: 'No fue posible emitir la factura. Verifica los datos relacionados.' }); }
});

router.post('/invoices/:id/pay', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const method = req.body.method;
    if (!Number.isInteger(id) || id < 1 || !['efectivo', 'tarjeta', 'transferencia'].includes(method)) {
      return res.status(400).json({ success: false, message: 'Factura o método de pago no válido.' });
    }
    const [result] = await pool.query(
      "UPDATE facturas SET estado = 'pagada', metodo_pago = ?, pagada_en = NOW() WHERE id = ? AND estado = 'emitida'",
      [method, id]
    );
    if (!result.affectedRows) return res.status(409).json({ success: false, message: 'La factura no existe o ya fue procesada.' });
    res.json({ success: true, message: 'Pago registrado.' });
  } catch (error) { res.status(500).json({ success: false, message: 'No fue posible registrar el pago.' }); }
});

router.post('/invoices/:id/void', async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const id = Number(req.params.id);
    const employeeId = Number(req.body.employeeId);
    if (!Number.isInteger(id) || id < 1 || !Number.isInteger(employeeId) || employeeId < 1) {
      return res.status(400).json({ success: false, message: 'Factura y empleado son obligatorios.' });
    }
    await connection.beginTransaction();
    const [rows] = await connection.query('SELECT * FROM facturas WHERE id = ? FOR UPDATE', [id]);
    if (!rows.length) { await connection.rollback(); return res.status(404).json({ success: false, message: 'Factura no encontrada.' }); }
    const invoice = rows[0];
    if (invoice.estado === 'anulada') { await connection.rollback(); return res.status(409).json({ success: false, message: 'La factura ya está anulada.' }); }
    const paidCash = invoice.estado === 'pagada' && invoice.metodo_pago === 'efectivo';
    await connection.query(
      "UPDATE facturas SET estado = 'anulada', anulada_en = NOW() WHERE id = ?", [id]
    );
    await connection.query(
      'INSERT INTO auditoria_anulaciones (factura_id, empleado_id, motivo) VALUES (?, ?, ?)',
      [id, employeeId, String(req.body.reason || '').slice(0, 255) || null]
    );
    const [countRows] = await connection.query(
      'SELECT COUNT(*) AS total FROM auditoria_anulaciones WHERE empleado_id = ? AND creada_en >= DATE_SUB(NOW(), INTERVAL 1 HOUR)',
      [employeeId]
    );
    const voidCount = Number(countRows[0].total);
    const alerts = [];
    if (voidCount > 3) alerts.push({ code: 'EXCESSIVE_VOIDING', message: 'El empleado ha anulado más de 3 facturas en la última hora.', count: voidCount });
    if (paidCash) alerts.push({ code: 'VOID_PAID_CASH', message: 'Se anuló una factura que ya había sido pagada en efectivo.' });
    await connection.commit();
    res.json({ success: true, voidCountLastHour: voidCount, alerts,
      message: alerts.length ? 'Anulación registrada con alertas de auditoría.' : 'Anulación registrada.' });
  } catch (error) {
    await connection.rollback();
    res.status(500).json({ success: false, message: 'No fue posible registrar la anulación.' });
  } finally { connection.release(); }
});

router.get('/invoices/alerts', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT a.id, a.factura_id AS invoiceId, a.empleado_id AS employeeId, a.motivo AS reason,
        a.creada_en AS createdAt, f.estado AS invoiceStatus, f.metodo_pago AS paymentMethod
       FROM auditoria_anulaciones a JOIN facturas f ON f.id = a.factura_id
       WHERE a.creada_en >= DATE_SUB(NOW(), INTERVAL 1 HOUR)
         AND (f.metodo_pago = 'efectivo' AND f.estado = 'anulada'
           OR (SELECT COUNT(*) FROM auditoria_anulaciones x
               WHERE x.empleado_id = a.empleado_id AND x.creada_en >= DATE_SUB(NOW(), INTERVAL 1 HOUR)) > 3)
       ORDER BY a.creada_en DESC`
    );
    res.json({ success: true, alerts: rows });
  } catch (error) { res.status(500).json({ success: false, message: 'No fue posible consultar las alertas.' }); }
});


router.get('/tables', async (req, res) => {
  try {
    const [tables] = await pool.query('SELECT id, numero, capacidad, ocupada FROM mesas ORDER BY numero');
    res.json({ success: true, tables });
  } catch (error) { res.status(500).json({ success: false, message: 'No fue posible consultar las mesas.' }); }
});

router.post('/tables/assign', async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [tables] = await connection.query('SELECT id, numero, capacidad, ocupada FROM mesas ORDER BY numero FOR UPDATE');
    const [adjacency] = await connection.query('SELECT mesa_id, mesa_adyacente_id FROM mesas_adyacentes');
    const assignment = chooseTables(tables, adjacency, req.body.partySize);
    if (!assignment) {
      await connection.rollback();
      return res.status(409).json({ success: false, message: 'No hay una mesa libre ni una pareja de mesas adyacentes con capacidad suficiente. No se moverán clientes sentados.' });
    }
    await connection.query(`UPDATE mesas SET ocupada = TRUE WHERE id IN (${assignment.tableIds.map(() => '?').join(',')})`, assignment.tableIds);
    await connection.commit();
    res.json({ success: true, assignment, message: 'Mesa asignada sin desplazar clientes.' });
  } catch (error) {
    await connection.rollback();
    res.status(400).json({ success: false, message: error.message || 'No fue posible asignar la mesa.' });
  } finally { connection.release(); }
});

router.post('/tables/release', async (req, res) => {
  try {
    const ids = [...new Set((req.body.tableIds || []).map(Number))];
    if (!ids.length || ids.some(id => !Number.isInteger(id) || id < 1)) {
      return res.status(400).json({ success: false, message: 'Indica los IDs de las mesas que se van a liberar.' });
    }
    const [result] = await pool.query(`UPDATE mesas SET ocupada = FALSE WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
    res.json({ success: true, released: result.affectedRows });
  } catch (error) { res.status(500).json({ success: false, message: 'No fue posible liberar las mesas.' }); }
});

router.post('/holidays', async (req, res) => {
  try {
    const date = String(req.body.date || '');
    const description = String(req.body.description || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !description) {
      return res.status(400).json({ success: false, message: 'Fecha (AAAA-MM-DD) y descripción son obligatorias.' });
    }
    await pool.query('INSERT INTO festivos (fecha, descripcion) VALUES (?, ?) ON DUPLICATE KEY UPDATE descripcion = VALUES(descripcion)', [date, description]);
    res.status(201).json({ success: true, message: 'Día festivo registrado.' });
  } catch (error) { res.status(500).json({ success: false, message: 'No fue posible registrar el festivo.' }); }
});

router.post('/pricing/quote', async (req, res) => {
  try {
    const productId = Number(req.body.productId);
    const basePrice = req.body.basePrice == null ? null : Number(req.body.basePrice);
    const dateTime = req.body.dateTime || new Date().toISOString();
    let price = basePrice;
    let product = null;
    if (Number.isInteger(productId) && productId > 0) {
      const [rows] = await pool.query('SELECT id, nombre, precio FROM productos WHERE id = ? AND activo = TRUE', [productId]);
      if (!rows.length) return res.status(404).json({ success: false, message: 'Producto no encontrado o inactivo.' });
      product = rows[0].nombre;
      price = Number(rows[0].precio);
    }
    if (!Number.isFinite(price) || price < 0) return res.status(400).json({ success: false, message: 'Indica un ID de producto o un precio base válido.' });
    const holidayDate = String(dateTime).slice(0, 10);
    const [holidays] = await pool.query('SELECT fecha FROM festivos WHERE fecha = ?', [holidayDate]);
    const result = calculateDayPrice(price, dateTime, holidays.length > 0);
    res.json({ success: true, product, pricing: result });
  } catch (error) { res.status(400).json({ success: false, message: error.message }); }
});

router.post('/orders/sale', async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const items = req.body.items;
    const dateTime = req.body.dateTime || new Date().toISOString();
    const type = req.body.type || 'mesa';
    if (!Array.isArray(items) || !items.length || !['mesa', 'domicilio'].includes(type)) {
      return res.status(400).json({ success: false, message: 'Agrega productos válidos y un tipo de pedido.' });
    }
    await connection.beginTransaction();
    const holidayDate = String(dateTime).slice(0, 10);
    const [holidays] = await connection.query('SELECT fecha FROM festivos WHERE fecha = ?', [holidayDate]);
    const lines = [];
    let subtotal = 0;
    for (const item of items) {
      const productId = Number(item.productId);
      const quantity = Number(item.quantity);
      if (!Number.isInteger(productId) || productId < 1 || !Number.isInteger(quantity) || quantity < 1 || quantity > 500) {
        await connection.rollback();
        return res.status(400).json({ success: false, message: 'Producto o cantidad no válidos.' });
      }
      const [products] = await connection.query('SELECT id, nombre, precio FROM productos WHERE id = ? AND activo = TRUE', [productId]);
      if (!products.length) { await connection.rollback(); return res.status(404).json({ success: false, message: `Producto #${productId} no encontrado.` }); }
      const pricing = calculateDayPrice(Number(products[0].precio), dateTime, holidays.length > 0);
      lines.push({ productId, quantity, unitPrice: pricing.finalPrice });
      subtotal += pricing.finalPrice * quantity;
    }
    subtotal = Number(subtotal.toFixed(2));
    const employeeId = req.body.employeeId == null ? null : Number(req.body.employeeId);
    const customerId = req.body.customerId == null ? null : Number(req.body.customerId);
    const requestedTableIds = Array.isArray(req.body.tableIds)
      ? [...new Set(req.body.tableIds.map(Number))]
      : req.body.tableId == null ? [] : [Number(req.body.tableId)];
    const partySize = req.body.partySize == null ? null : Number(req.body.partySize);
    if (requestedTableIds.length > 2 || requestedTableIds.some(id => !Number.isInteger(id) || id < 1)
        || (partySize != null && (!Number.isInteger(partySize) || partySize < 1 || partySize > 20))) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: 'IDs de mesas o tamaño del grupo no válidos.' });
    }
    if (requestedTableIds.length) {
      const [occupiedTables] = await connection.query(
        `SELECT id, capacidad FROM mesas WHERE ocupada = TRUE AND id IN (${requestedTableIds.map(() => '?').join(',')}) FOR UPDATE`,
        requestedTableIds
      );
      if (occupiedTables.length !== requestedTableIds.length) {
        await connection.rollback();
        return res.status(409).json({ success: false, message: 'Una o más mesas no están asignadas u ocupadas.' });
      }
      const capacity = occupiedTables.reduce((sum, table) => sum + Number(table.capacidad), 0);
      if (partySize != null && capacity < partySize) {
        await connection.rollback();
        return res.status(409).json({ success: false, message: 'La capacidad de las mesas no alcanza para el grupo.' });
      }
      if (requestedTableIds.length === 2) {
        const [adjacent] = await connection.query(
          'SELECT 1 FROM mesas_adyacentes WHERE mesa_id = ? AND mesa_adyacente_id = ? LIMIT 1',
          requestedTableIds
        );
        if (!adjacent.length) {
          await connection.rollback();
          return res.status(409).json({ success: false, message: 'Las dos mesas seleccionadas no son adyacentes.' });
        }
      }
    }
    const mesaId = requestedTableIds[0] || null;
    const [order] = await connection.query(
      'INSERT INTO pedidos (tipo, empleado_id, cliente_id, mesa_id, personas, subtotal, total, precios_fijados_en) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [type, employeeId, customerId, mesaId, partySize, subtotal, subtotal, new Date(dateTime)]
    );
    for (const tableId of requestedTableIds) {
      await connection.query('INSERT INTO pedido_mesas (pedido_id, mesa_id) VALUES (?, ?)', [order.insertId, tableId]);
    }
    for (const line of lines) {
      await connection.query(
        'INSERT INTO detalle_pedido (pedido_id, producto_id, cantidad, precio_unitario) VALUES (?, ?, ?, ?)',
        [order.insertId, line.productId, line.quantity, line.unitPrice]
      );
    }
    await connection.commit();
    res.status(201).json({ success: true, orderId: order.insertId, subtotal, total: subtotal, pricesFixedAt: dateTime, items: lines, message: 'Pedido creado con precios fijados al inicio. El inventario se descontará al marcarlo como entregado.' });
  } catch (error) {
    await connection.rollback();
    res.status(400).json({ success: false, message: 'No fue posible crear la venta. Verifica cliente, empleado, mesa y productos.' });
  } finally { connection.release(); }
});

router.get('/reports/weekly-ranking', async (req, res) => {
  try {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const monday = new Date(today);
    const day = today.getDay();
    monday.setDate(today.getDate() - ((day + 6) % 7));
    if (day === 1) monday.setDate(monday.getDate() - 7);
    const end = new Date(today);
    if (day !== 1) end.setDate(end.getDate() + 1);
    const formatDate = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
    const startSql = formatDate(monday);
    const endSql = formatDate(end);
    const [rows] = await pool.query(
      `SELECT p.id AS productId, p.nombre AS product, p.categoria AS category,
        SUM(dp.cantidad * dp.precio_unitario) AS revenue, SUM(dp.cantidad) AS units
       FROM detalle_pedido dp
       JOIN pedidos pe ON pe.id = dp.pedido_id
       JOIN productos p ON p.id = dp.producto_id
       WHERE pe.estado = 'entregado' AND DATE(pe.fecha_pedido) >= ? AND DATE(pe.fecha_pedido) < ?
       GROUP BY p.id, p.nombre, p.categoria
       ORDER BY revenue DESC`,
      [startSql, endSql]
    );
    const ranking = weeklyTopProducts(rows);
    res.json({ success: true, period: { from: startSql, toExclusive: endSql }, metric: 'ingresos por ventas registradas', ranking });
  } catch (error) { res.status(500).json({ success: false, message: 'No fue posible generar el ranking semanal.' }); }
});

module.exports = router;
