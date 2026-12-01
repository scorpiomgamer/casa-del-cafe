# Avance del día 2

## Objetivo

Implementar los requerimientos funcionales 4, 6, 7, 8 y 10 de Casa del Café, conectarlos con MariaDB y habilitarlos desde el panel web.

## 1. División de cuenta compartida

- La API **POST /api/billing/split** recibe el número de participantes y una lista de consumos.
- Se exige un mínimo de seis participantes.
- Cada consumo puede marcarse como compartido por todos o asignarse a un grupo concreto de participantes.
- Los importes se convierten internamente a centavos para evitar errores de redondeo.
- Los centavos sobrantes se distribuyen de forma determinista entre los primeros participantes del grupo.
- La respuesta incluye el total original, el valor asignado a cada persona y una suma de verificación.

## 2. Inventario y recetas

Se añadieron las tablas **ingredientes**, **recetas_producto** y **movimientos_inventario**.

Rutas principales:

- **POST /api/inventory/ingredients**: registrar ingrediente y stock inicial.
- **POST /api/inventory/ingredients/:id/stock**: registrar entrada, salida o ajuste.
- **POST /api/inventory/recipes**: crear o actualizar una línea de receta.
- **GET /api/inventory/forecast**: calcular cuántos pedidos completos pueden prepararse por producto.

El pronóstico identifica el ingrediente limitante de cada receta, ordena los productos por disponibilidad y muestra cuál se agotaría primero. El inventario se actualiza mediante movimientos registrados; el descuento automático de ingredientes al completar pedidos queda para la integración del flujo completo de ventas.

## 3. Priorización de pedidos

- **POST /api/orders** registra pedidos de mesa o domicilio.
- **GET /api/orders/queue** devuelve los pedidos pendientes y en preparación ordenados por prioridad.
- Los domicilios reciben una prioridad inicial superior.
- La prioridad de las mesas crece con el tiempo de espera a una tasa mayor, para impedir que un pedido de mesa quede postergado indefinidamente.
- **PATCH /api/orders/:id/status** permite avanzar el pedido entre pendiente, preparando, listo, entregado o cancelado.

La prioridad se recalcula al consultar la cola; no se almacena como un valor fijo.

## 4. Cálculo de cambio

- **POST /api/cash/change** recibe el total, el dinero recibido y las denominaciones con sus cantidades disponibles.
- Se valida que el dinero recibido cubra la cuenta.
- Se utiliza programación dinámica con cantidades limitadas para encontrar la combinación exacta que emplea el menor número de billetes y monedas.
- Si no existe una combinación exacta con el efectivo disponible, la API devuelve una respuesta de conflicto y un mensaje de alerta.
- Se limita el importe máximo de cambio procesado a $2.000.000 para mantener acotado el cálculo.

## 5. Auditoría de anulaciones

Se añadieron las tablas **facturas** y **auditoria_anulaciones**.

Flujo:

1. **POST /api/invoices** emite una factura asociada a un empleado y, opcionalmente, a un pedido.
2. **POST /api/invoices/:id/pay** registra el pago y el medio utilizado.
3. **POST /api/invoices/:id/void** registra la anulación y el empleado responsable.
4. **GET /api/invoices/alerts** consulta las alertas de la última hora.

Se genera una alerta si un empleado supera tres anulaciones dentro de una hora o si se anula una factura pagada en efectivo. Las anulaciones se registran en auditoría y no se eliminan del historial.

Para emitir facturas debe existir previamente el empleado correspondiente en la tabla **empleados**.

## Interfaz web

Se agregó el panel “Herramientas del Día 2” con formularios para repartir consumos, registrar ingredientes y recetas, consultar pronósticos, crear y priorizar pedidos, calcular cambio, emitir/pagar/anular facturas y consultar alertas. Los resultados se muestran en la misma página y se comunican con la API mediante fetch.

## Base de datos

El archivo **database/schema.sql** ahora incluye las tablas nuevas y los índices de apoyo para consultar pedidos y auditoría. Se ejecutó sobre la base **casa_del_cafe** existente usando CREATE TABLE IF NOT EXISTS, sin borrar los registros previos.

## Pruebas y validación

- Las pruebas automatizadas de promociones y operaciones se ejecutan con **npm test**.
- Se probaron divisiones exactas, reparto de centavos, consumos individuales y compartidos.
- Se probó el ingrediente limitante y el cálculo de pedidos posibles.
- Se probó la prioridad dinámica de domicilios y el envejecimiento de pedidos de mesa.
- Se probó cambio exacto, caja insuficiente y optimización del número de piezas.
- Se probaron las alertas por factura pagada en efectivo y por más de tres anulaciones en una hora.
- Se verificaron las conexiones reales con MariaDB y las rutas HTTP.
- Los registros temporales usados para pruebas de integración fueron eliminados al finalizar.

## Consideraciones para la siguiente etapa

- Completar mesas y unión de mesas adyacentes para grupos.
- Implementar precios por fecha, día y hora.
- Implementar el ranking semanal de productos.
- Integrar el consumo automático de ingredientes con la confirmación de pedidos.
- Completar la integración general y la documentación final.
