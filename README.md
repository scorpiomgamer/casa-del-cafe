# Casa del Café

Sistema web de gestión para una cafetería, desarrollado como proyecto académico con HTML, CSS, JavaScript, Node.js, Express y MariaDB.

## Estado del proyecto

- 13 de 13 requerimientos funcionales implementados.
- 31 pruebas automatizadas aprobadas.
- Backend conectado a MariaDB.
- Interfaz web servida desde Express.
- Desarrollo organizado en tres etapas, documentadas en `docs/`.

## Requisitos

- Windows, Linux o macOS.
- Node.js 20 o superior y npm.
- MySQL 8 o MariaDB 10.4 o superior. XAMPP es válido.
- Git (opcional, para clonar y versionar el proyecto).

## Instalación

1. Instalar Node.js y MySQL/MariaDB. En Windows puede utilizarse XAMPP.
2. Iniciar el servicio MySQL/MariaDB.
3. Abrir una terminal en la carpeta del proyecto.
4. Ejecutar el script `database/schema.sql` en MariaDB. El script crea la base, tablas, campos complementarios y seis mesas iniciales. Puede volver a ejecutarse para aplicar las tablas y campos faltantes.
5. Copiar `backend/.env.example` como `backend/.env`.
6. Configurar las credenciales de la base de datos en `backend/.env`.
7. Instalar dependencias:

   ```bash
   cd backend
   npm install
   ```

8. Iniciar el servidor:

   ```bash
   npm run dev
   ```

9. Abrir **http://localhost:3000** en el navegador.

Para ejecutar en modo normal, utilizar `npm start`.

## Variables de entorno

Ejemplo de `backend/.env`:

```env
PORT=3000
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=casa_del_cafe
```

No se debe subir el archivo `.env` a Git. El repositorio incluye `.env.example` como plantilla.

## Pruebas

Desde la carpeta `backend`:

```bash
npm test
```

La suite contiene 31 pruebas automatizadas para promociones, fidelización, división de cuentas, inventario, cola de pedidos, cambio, precios, asignación de mesas y ranking.

## Requerimientos implementados

1. Descuento del 15% sobre la cuenta cuando supera $30.000 y contiene al menos una galleta junto con otro producto.
2. Fidelización por cuatro visitas consecutivas, sin contar domingos y reiniciando la secuencia cuando se falta un día hábil.
3. Combo de bebida y postre a $12.000, maximizando combinaciones sin cobrar más que el precio normal.
4. División de cuenta entre seis o más personas, con consumos compartidos o individuales y distribución exacta de centavos.
5. Reglas de descuentos de cumpleaños, empleado y hora feliz, con exclusiones y límite combinado.
6. Pronóstico de inventario por recetas, ingrediente limitante y pedidos posibles.
7. Cola de pedidos con prioridad inicial de domicilios y envejecimiento para evitar que las mesas queden esperando indefinidamente.
8. Cálculo de cambio con denominaciones y cantidades limitadas, minimizando billetes y monedas.
9. Promoción de martes para bebidas, aplicando el descuento a las bebidas más económicas.
10. Auditoría de anulaciones y alertas por más de tres anulaciones por empleado en una hora o por anular una factura pagada en efectivo.
11. Asignación de mesas de 2, 4 y 6 puestos; combinación de dos mesas adyacentes libres para grupos grandes. No se desplazan clientes sentados.
12. Ajuste de precios por fecha y hora: +5% en diciembre y -10% en mañanas de lunes a viernes. Los festivos se tratan como domingo. Si coinciden los ajustes de diciembre y mañana entre semana, se aplican multiplicativamente. El precio se guarda en el detalle del pedido al iniciar la venta.
13. Ranking semanal de los tres productos con mayores ingresos. Los empates en el tercer puesto se incluyen completos.

## API principal

| Método | Ruta | Función |
|---|---|---|
| GET | `/api/health` | Estado del servidor |
| GET | `/api/db-health` | Estado de MariaDB |
| POST | `/api/promotions/quote` | Cotización de promociones |
| POST | `/api/customers` | Crear cliente |
| POST | `/api/customers/:id/visits` | Registrar visita |
| GET | `/api/customers/:id/loyalty` | Consultar fidelización |
| POST | `/api/billing/split` | Dividir cuenta |
| POST | `/api/cash/change` | Calcular cambio |
| POST | `/api/inventory/ingredients` | Crear ingrediente |
| POST | `/api/inventory/ingredients/:id/stock` | Registrar movimiento de inventario |
| POST | `/api/inventory/recipes` | Configurar receta |
| GET | `/api/inventory/forecast` | Pronóstico de existencias |
| POST | `/api/orders` | Crear pedido sencillo para la cola |
| POST | `/api/orders/sale` | Crear venta con productos y precios fijados |
| GET | `/api/orders/queue` | Consultar cola priorizada |
| PATCH | `/api/orders/:id/status` | Cambiar estado; al entregar descuenta inventario una sola vez |
| GET | `/api/tables` | Consultar disponibilidad |
| POST | `/api/tables/assign` | Asignar mesa o pareja adyacente |
| POST | `/api/tables/release` | Liberar mesas |
| POST | `/api/pricing/quote` | Cotizar precio por fecha y hora |
| POST | `/api/holidays` | Registrar día festivo |
| GET | `/api/reports/weekly-ranking` | Ranking semanal por ingresos |
| POST | `/api/invoices` | Emitir factura |
| POST | `/api/invoices/:id/pay` | Registrar pago |
| POST | `/api/invoices/:id/void` | Anular factura con auditoría |
| GET | `/api/invoices/alerts` | Consultar alertas de auditoría |

### Ejemplo de venta con precios fijados

```json
{
  "type": "mesa",
  "dateTime": "2026-12-02T09:00:00",
  "partySize": 7,
  "tableIds": [3, 4],
  "items": [
    { "productId": 1, "quantity": 2 }
  ]
}
```

Los IDs de mesas se obtienen desde `POST /api/tables/assign`. El precio unitario se almacena en `detalle_pedido` al crear la venta y no cambia si se factura más tarde. Al marcar el pedido como `entregado`, el backend descuenta los ingredientes de las recetas en una transacción. El indicador evita descontar dos veces el mismo pedido.

## Estructura

- `frontend/`: interfaz, estilos y lógica del navegador.
- `backend/src/routes/`: endpoints HTTP.
- `backend/src/services/`: reglas de negocio y cálculos.
- `backend/src/config/`: conexión a MariaDB.
- `backend/tests/`: pruebas automatizadas.
- `database/schema.sql`: base de datos, tablas, índices y mesas iniciales.
- `docs/`: avances diarios, uso de IA y manual técnico.

## Consideraciones de operación

- Los valores monetarios de la interfaz están expresados en pesos colombianos (COP).
- Los productos deben existir en `productos` antes de configurar sus recetas o registrar una venta.
- Los ingredientes y recetas deben configurarse para que el pronóstico y el descuento automático de inventario funcionen.
- Los días festivos se registran desde el módulo de precios.
- El ranking usa ingresos por ventas entregadas, no margen de utilidad, porque el modelo actual no almacena el costo unitario de cada producto.
- Las mesas se liberan al entregar o cancelar un pedido vinculado; también existe la liberación manual.
- Las mesas iniciales y su adyacencia se insertan desde el esquema SQL. Ajustar esa relación si cambia la distribución física de la cafetería.

## Documentación adicional

- `docs/avance-dia-1.md`: promociones y fidelización.
- `docs/avance-dia-2.md`: operaciones, inventario y auditoría.
- `docs/avance-dia-3.md`: mesas, precios, ranking e integración.
- `docs/uso-de-ia.md`: registro del apoyo de IA y validación humana.
- `docs/Manual_Tecnico_Casa_del_Cafe.docx` y `docs/Manual_Tecnico_Casa_del_Cafe.pdf`: manual técnico para instalación, uso y mantenimiento.

## Uso de inteligencia artificial

ChatGPT se utilizó como apoyo de planificación, explicación de reglas, revisión de código, generación de pruebas y documentación. Las reglas se contrastaron con los requerimientos y se validaron mediante pruebas automatizadas y solicitudes HTTP contra MariaDB. El detalle se encuentra en `docs/uso-de-ia.md`.
