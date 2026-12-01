const express = require('express');
const pool = require('../config/database');
const { splitBill, prioritizeOrders, calculateChange } = require('../services/operations');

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
  try {
    const id = Number(req.params.id);
    const status = req.body.status;
    if (!Number.isInteger(id) || id < 1 || !['pendiente', 'preparando', 'listo', 'entregado', 'cancelado'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Pedido o estado no válido.' });
    }
    const [result] = await pool.query('UPDATE pedidos SET estado = ? WHERE id = ?', [status, id]);
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Pedido no encontrado.' });
    res.json({ success: true, message: 'Estado del pedido actualizado.' });
  } catch (error) { res.status(500).json({ success: false, message: 'No fue posible actualizar el pedido.' }); }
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

module.exports = router;
