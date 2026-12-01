const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const pool = require('./config/database');
const promotionsRoutes = require('./routes/promotions.routes');
const customersRoutes = require('./routes/customers.routes');
const operationsRoutes = require('./routes/operations.routes');

const app = express();

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));
app.use(express.static(path.join(__dirname, '../../frontend')));

app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'API de Casa del Cafe funcionando correctamente',
    timestamp: new Date().toISOString()
  });
});

app.get('/api/db-health', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT 1 AS connected');
    res.status(200).json({
      success: true,
      message: 'Conexion con la base de datos establecida',
      database: rows[0].connected === 1
    });
  } catch (error) {
    res.status(503).json({
      success: false,
      message: 'No fue posible conectar con la base de datos'
    });
  }
});

app.use('/api/promotions', promotionsRoutes);
app.use('/api/customers', customersRoutes);
app.use('/api', operationsRoutes);

app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Ruta no encontrada' });
});

module.exports = app;
