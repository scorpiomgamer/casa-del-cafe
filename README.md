# Casa del Café

Sistema de gestión para la cafetería Casa del Café. Proyecto académico desarrollado con HTML, CSS, JavaScript, Node.js, Express y MySQL/MariaDB.

## Requisitos

- Node.js 20 o superior
- MySQL o MariaDB (XAMPP también es válido)
- Git

## Configuración

1. Iniciar el servicio MySQL/MariaDB.
2. Ejecutar el contenido de **database/schema.sql** en el motor de base de datos.
3. Copiar **backend/.env.example** como **backend/.env** y ajustar las credenciales.
4. Entrar en la carpeta **backend** y ejecutar **npm install**.
5. Ejecutar **npm run dev**.
6. Abrir **http://localhost:3000**.

## Pruebas

Desde la carpeta **backend**, ejecutar:

```bash
npm test
```

Las pruebas automatizadas cubren promociones, fidelización, división de cuentas, inventario, priorización de pedidos y cálculo de cambio.

## Endpoints disponibles

| Método | Ruta | Descripción |
|---|---|---|
| GET | /api/health | Comprueba el servidor |
| GET | /api/db-health | Comprueba la conexión a la base de datos |
| POST | /api/promotions/quote | Calcula promociones y total de un pedido |
| POST | /api/customers | Registra un cliente |
| POST | /api/customers/:id/visits | Registra una visita del cliente |
| GET | /api/customers/:id/loyalty | Consulta la elegibilidad de fidelización |
| POST | /api/billing/split | Divide una cuenta entre seis o más personas |
| POST | /api/cash/change | Calcula el cambio óptimo con el efectivo disponible |
| POST | /api/inventory/ingredients | Registra un ingrediente |
| POST | /api/inventory/ingredients/:id/stock | Registra entrada, salida o ajuste de inventario |
| POST | /api/inventory/recipes | Configura el consumo de ingrediente por producto |
| GET | /api/inventory/forecast | Calcula pedidos restantes y producto que se agota primero |
| POST | /api/orders | Registra un pedido de mesa o domicilio |
| GET | /api/orders/queue | Consulta la cola ordenada por prioridad |
| PATCH | /api/orders/:id/status | Actualiza el estado de un pedido |
| POST | /api/invoices | Emite una factura |
| POST | /api/invoices/:id/pay | Registra el pago de una factura |
| POST | /api/invoices/:id/void | Anula una factura y registra auditoría |
| GET | /api/invoices/alerts | Consulta alertas de anulaciones |

## Consideraciones de uso

- Los importes de los formularios se expresan en pesos colombianos.
- Para configurar recetas se requiere que el producto ya exista en la tabla **productos**.
- Para emitir facturas se requiere que el empleado ya exista en la tabla **empleados**.
- La caja debe recibir las denominaciones y cantidades reales disponibles para que el cálculo de cambio sea correcto.
- El pronóstico de inventario utiliza las recetas registradas y el stock actual.
- La prioridad de los pedidos se calcula dinámicamente con el tiempo de espera.

## Estado del desarrollo

- Día 1: estructura, conexión MariaDB y promociones/fidelización.
- Día 2: división de cuentas, inventario, cola de pedidos, cambio y auditoría de facturas.
- Día 3: mesas, precios por día/hora, ranking semanal, integración y documentación final.

El detalle de cada etapa está en **docs/avance-dia-1.md** y **docs/avance-dia-2.md**.

## Uso de IA

El uso de herramientas de IA y la validación realizada por el equipo se registra en **docs/uso-de-ia.md**.
