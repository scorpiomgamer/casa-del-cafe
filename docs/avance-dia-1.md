# Avance del día 1

## Objetivo

Dejar preparada la estructura del sistema, conectar el backend con MariaDB y desarrollar las primeras reglas comerciales de Casa del Café.

## Componentes implementados

### 1. Infraestructura

- Proyecto organizado en frontend, backend, base de datos y documentación.
- Servidor Node.js con Express.
- Middleware de seguridad, CORS, registro de solicitudes y archivos estáticos.
- Pool de conexiones con mysql2.
- Endpoint de salud del servidor y endpoint de comprobación de base de datos.
- Base de datos `casa_del_cafe` creada con tablas para empleados, productos, clientes, pedidos, detalles de pedido y visitas de clientes.

### 2. Promoción por compra de galletas

- Se exige un consumo superior a $30.000.
- El pedido debe contener al menos una galleta y otro producto distinto de galleta.
- El 15% se calcula sobre el valor de la cuenta después de las promociones aplicables por producto.
- La compra exclusiva de galletas no activa el beneficio.
- Un consumo de exactamente $30.000 tampoco lo activa.

### 3. Fidelización

- Se pueden registrar clientes desde la interfaz y se asigna un identificador.
- Se registra una visita por cliente y fecha.
- No se permiten visitas duplicadas para el mismo cliente en el mismo día.
- El domingo se excluye porque la cafetería permanece cerrada.
- Se consideran consecutivos viernes, sábado y lunes.
- Cuando existen visitas en los tres días hábiles anteriores, el siguiente café puede recibir el 50% de descuento.
- La cotización consulta las visitas guardadas en la base de datos.

### 4. Combo de bebida y postre

- Cada pareja elegible se cobra a $12.000.
- Se busca maximizar el número de combos posibles.
- Si el precio normal de una pareja es igual o inferior a $12.000, se conserva el precio normal.
- Los productos que no formen pareja se cobran normalmente.

### 5. Descuentos excluyentes y combinables

- El descuento de cumpleaños se compara contra las demás alternativas y no se acumula con promociones de producto.
- Los descuentos de empleado y hora feliz se suman, con un máximo conjunto del 25%.
- Entre cumpleaños, compra de galletas y empleado más hora feliz se selecciona la alternativa que más ahorra al cliente.
- Los porcentajes recibidos deben estar entre 0 y 100.

### 6. Martes 2x1

- Por cada pareja de bebidas, la bebida más barata recibe el 50% de descuento.
- Con cuatro bebidas se aplica a las dos más baratas.
- Los postres no participan.
- Una bebida que ya forma parte de un combo no recibe otro descuento por martes.

## Interfaz

El panel principal incluye un cotizador para agregar productos, indicar cantidades y categorías, elegir el día, incluir un cliente y simular descuentos. El resultado se calcula en el backend mediante la API.

## Rutas de la API

- `GET /api/health`
- `GET /api/db-health`
- `POST /api/promotions/quote`
- `POST /api/customers`
- `POST /api/customers/:id/visits`
- `GET /api/customers/:id/loyalty`

## Ejemplo de cotización

```json
{
  "dayOfWeek": 2,
  "items": [
    {
      "name": "Latte",
      "category": "bebida",
      "quantity": 1,
      "unitPrice": 20000
    },
    {
      "name": "Galleta",
      "category": "galleta",
      "quantity": 1,
      "unitPrice": 12000
    }
  ]
}
```

## Pruebas y validación

- Se ejecuta `npm test` desde la carpeta backend.
- Se verifican casos límite de la promoción de galletas.
- Se verifican las fechas consecutivas con domingo excluido.
- Se verifican combos, martes 2x1 y reglas de descuentos.
- Se comprueba la conexión real con MariaDB.
- Se comprueba la API de cotización mediante una solicitud HTTP.
- Se probó el registro de visitas y la elegibilidad de fidelización con un cliente temporal; los datos de prueba fueron eliminados después.

## Pendientes

- Completar los módulos funcionales de pedidos, clientes, productos e inventario.
- Integrar el registro de visitas con la confirmación de pedidos.
- Implementar los requerimientos programados para los días 2 y 3.
- Completar pruebas de integración y documentación final.
