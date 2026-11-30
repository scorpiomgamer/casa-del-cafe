const express = require('express');
const pool = require('../config/database');
const { isLoyaltyEligible, getPreviousBusinessDays } = require('../services/promotions');

const router = express.Router();

router.post('/', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    if (name.length < 2 || name.length > 120) {
      return res.status(400).json({ success: false, message: 'El nombre debe tener entre 2 y 120 caracteres.' });
    }

    const [result] = await pool.query(
      'INSERT INTO clientes (nombre) VALUES (?)',
      [name]
    );

    res.status(201).json({
      success: true,
      customer: { id: result.insertId, name },
      message: 'Cliente registrado correctamente.'
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'No fue posible registrar el cliente.' });
  }
});

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '')
    && !Number.isNaN(new Date(`${value}T12:00:00Z`).getTime());
}

router.post('/:id/visits', async (req, res) => {
  try {
    const customerId = Number(req.params.id);
    const visitDate = req.body.date || new Date().toISOString().slice(0, 10);

    if (!Number.isInteger(customerId) || customerId < 1 || !validDate(visitDate)) {
      return res.status(400).json({ success: false, message: 'Cliente o fecha no válidos.' });
    }

    const day = new Date(`${visitDate}T12:00:00Z`).getUTCDay();
    if (day === 0) {
      return res.status(400).json({ success: false, message: 'La cafetería no abre los domingos.' });
    }

    const [customers] = await pool.query(
      'SELECT id FROM clientes WHERE id = ? LIMIT 1',
      [customerId]
    );
    if (customers.length === 0) {
      return res.status(404).json({ success: false, message: 'Cliente no encontrado.' });
    }

    const [result] = await pool.query(
      'INSERT IGNORE INTO visitas_cliente (cliente_id, fecha_visita) VALUES (?, ?)',
      [customerId, visitDate]
    );

    res.status(201).json({
      success: true,
      registered: result.affectedRows === 1,
      message: result.affectedRows === 1
        ? 'Visita registrada correctamente.'
        : 'El cliente ya tenía una visita registrada para esa fecha.'
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'No fue posible registrar la visita.' });
  }
});

router.get('/:id/loyalty', async (req, res) => {
  try {
    const customerId = Number(req.params.id);
    const currentDate = req.query.date || new Date().toISOString().slice(0, 10);

    if (!Number.isInteger(customerId) || customerId < 1 || !validDate(currentDate)) {
      return res.status(400).json({ success: false, message: 'Cliente o fecha no válidos.' });
    }

    const [customers] = await pool.query(
      'SELECT id FROM clientes WHERE id = ? LIMIT 1',
      [customerId]
    );
    if (customers.length === 0) {
      return res.status(404).json({ success: false, message: 'Cliente no encontrado.' });
    }

    const [rows] = await pool.query(
      'SELECT DATE_FORMAT(fecha_visita, "%Y-%m-%d") AS visitDate FROM visitas_cliente WHERE cliente_id = ? AND fecha_visita < ? ORDER BY fecha_visita DESC LIMIT 30',
      [customerId, currentDate]
    );
    const previousVisitDates = rows.map(row => row.visitDate);
    const eligible = isLoyaltyEligible(currentDate, previousVisitDates);

    res.json({
      success: true,
      customerId,
      eligible,
      previousBusinessDays: getPreviousBusinessDays(currentDate, 3),
      message: eligible
        ? 'Cliente elegible para un café a mitad de precio.'
        : 'Aún no cumple tres días consecutivos de visitas.'
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'No fue posible consultar la fidelización.' });
  }
});

module.exports = router;
