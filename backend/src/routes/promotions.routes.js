const express = require('express');
const pool = require('../config/database');
const { calculateQuote } = require('../services/promotions');

const router = express.Router();

router.post('/quote', async (req, res) => {
  try {
    let previousVisitDates = [];

    if (req.body.customerId != null) {
      const customerId = Number(req.body.customerId);
      if (!Number.isInteger(customerId) || customerId < 1) {
        return res.status(400).json({ success: false, message: 'El cliente no es válido.' });
      }

      const currentDate = req.body.currentDate || new Date().toISOString().slice(0, 10);
      const [rows] = await pool.query(
        'SELECT DATE_FORMAT(fecha_visita, "%Y-%m-%d") AS visitDate FROM visitas_cliente WHERE cliente_id = ? AND fecha_visita < ? ORDER BY fecha_visita DESC LIMIT 30',
        [customerId, currentDate]
      );
      previousVisitDates = rows.map(row => row.visitDate);
    }

    const quote = calculateQuote({ ...req.body, previousVisitDates });
    res.status(200).json({ success: true, quote });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

module.exports = router;
