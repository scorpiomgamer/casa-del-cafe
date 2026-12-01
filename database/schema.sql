CREATE DATABASE IF NOT EXISTS casa_del_cafe
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE casa_del_cafe;

CREATE TABLE IF NOT EXISTS empleados (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS productos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  categoria ENUM('bebida', 'postre', 'galleta', 'otro') NOT NULL,
  precio DECIMAL(10,2) NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_productos_precio CHECK (precio >= 0)
);

CREATE TABLE IF NOT EXISTS clientes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS pedidos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cliente_id INT NULL,
  empleado_id INT NULL,
  estado ENUM('pendiente', 'preparando', 'listo', 'entregado', 'cancelado') NOT NULL DEFAULT 'pendiente',
  tipo ENUM('mesa', 'domicilio') NOT NULL DEFAULT 'mesa',
  fecha_pedido DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  subtotal DECIMAL(10,2) NOT NULL DEFAULT 0,
  descuento DECIMAL(10,2) NOT NULL DEFAULT 0,
  total DECIMAL(10,2) NOT NULL DEFAULT 0,
  FOREIGN KEY (cliente_id) REFERENCES clientes(id),
  FOREIGN KEY (empleado_id) REFERENCES empleados(id),
  INDEX idx_pedidos_cola (estado, fecha_pedido)
);

SET @pedidos_index_exists = (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'pedidos'
    AND index_name = 'idx_pedidos_cola'
);
SET @pedidos_index_sql = IF(
  @pedidos_index_exists = 0,
  'CREATE INDEX idx_pedidos_cola ON pedidos (estado, fecha_pedido)',
  'SELECT 1'
);
PREPARE pedidos_index_stmt FROM @pedidos_index_sql;
EXECUTE pedidos_index_stmt;
DEALLOCATE PREPARE pedidos_index_stmt;

CREATE TABLE IF NOT EXISTS detalle_pedido (
  id INT AUTO_INCREMENT PRIMARY KEY,
  pedido_id INT NOT NULL,
  producto_id INT NOT NULL,
  cantidad INT NOT NULL,
  precio_unitario DECIMAL(10,2) NOT NULL,
  FOREIGN KEY (pedido_id) REFERENCES pedidos(id),
  FOREIGN KEY (producto_id) REFERENCES productos(id),
  CONSTRAINT chk_detalle_cantidad CHECK (cantidad > 0)
);

CREATE TABLE IF NOT EXISTS visitas_cliente (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cliente_id INT NOT NULL,
  fecha_visita DATE NOT NULL,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_cliente_fecha_visita UNIQUE (cliente_id, fecha_visita),
  FOREIGN KEY (cliente_id) REFERENCES clientes(id)
);

CREATE TABLE IF NOT EXISTS ingredientes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL UNIQUE,
  unidad VARCHAR(30) NOT NULL,
  stock_actual DECIMAL(12,3) NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_ingrediente_stock CHECK (stock_actual >= 0)
);

CREATE TABLE IF NOT EXISTS recetas_producto (
  id INT AUTO_INCREMENT PRIMARY KEY,
  producto_id INT NOT NULL,
  ingrediente_id INT NOT NULL,
  cantidad DECIMAL(12,3) NOT NULL,
  UNIQUE KEY uq_receta_producto_ingrediente (producto_id, ingrediente_id),
  FOREIGN KEY (producto_id) REFERENCES productos(id),
  FOREIGN KEY (ingrediente_id) REFERENCES ingredientes(id),
  CONSTRAINT chk_receta_cantidad CHECK (cantidad > 0)
);

CREATE TABLE IF NOT EXISTS movimientos_inventario (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ingrediente_id INT NOT NULL,
  tipo ENUM('entrada', 'salida', 'ajuste') NOT NULL,
  cantidad DECIMAL(12,3) NOT NULL,
  motivo VARCHAR(255) NULL,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (ingrediente_id) REFERENCES ingredientes(id)
);

CREATE TABLE IF NOT EXISTS facturas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  pedido_id INT NULL,
  empleado_id INT NOT NULL,
  total DECIMAL(10,2) NOT NULL,
  estado ENUM('emitida', 'pagada', 'anulada') NOT NULL DEFAULT 'emitida',
  metodo_pago ENUM('efectivo', 'tarjeta', 'transferencia') NULL,
  creada_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  pagada_en DATETIME NULL,
  anulada_en DATETIME NULL,
  FOREIGN KEY (pedido_id) REFERENCES pedidos(id),
  FOREIGN KEY (empleado_id) REFERENCES empleados(id),
  INDEX idx_facturas_empleado_estado_fecha (empleado_id, estado, anulada_en)
);

CREATE TABLE IF NOT EXISTS auditoria_anulaciones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  factura_id INT NOT NULL,
  empleado_id INT NOT NULL,
  motivo VARCHAR(255) NULL,
  creada_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (factura_id) REFERENCES facturas(id),
  FOREIGN KEY (empleado_id) REFERENCES empleados(id),
  INDEX idx_anulaciones_empleado_fecha (empleado_id, creada_en)
);
