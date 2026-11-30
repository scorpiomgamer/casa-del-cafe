# Casa del Café

Sistema de gestión para la cafetería Casa del Café. Proyecto académico desarrollado con HTML, CSS, JavaScript, Node.js, Express y MySQL/MariaDB.

## Requisitos

- Node.js 20 o superior
- MySQL o MariaDB (XAMPP también es válido)
- Git

## Configuración

1. Iniciar el servicio MySQL/MariaDB.
2. Ejecutar el contenido de `database/schema.sql` en el motor de base de datos.
3. Copiar `backend/.env.example` como `backend/.env` y ajustar las credenciales.
4. Entrar en la carpeta `backend` y ejecutar `npm install`.
5. Ejecutar `npm run dev`.
6. Abrir `http://localhost:3000`.

## Pruebas

Desde la carpeta `backend`, ejecutar:

```bash
npm test
```

Las pruebas automatizadas verifican las reglas de promociones y fidelización.

## Endpoints disponibles

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/health` | Comprueba el servidor |
| GET | `/api/db-health` | Comprueba la conexión a la base de datos |
| POST | `/api/promotions/quote` | Calcula promociones y total de un pedido |
| POST | `/api/customers` | Registra un cliente |
| POST | `/api/customers/:id/visits` | Registra una visita del cliente |
| GET | `/api/customers/:id/loyalty` | Consulta la elegibilidad de fidelización |

## Estado del desarrollo

La estructura inicial, la conexión con MariaDB, el cotizador de promociones y las reglas del primer día se encuentran implementadas. El avance detallado está en `docs/avance-dia-1.md`.

## Uso de IA

El uso de herramientas de IA y la validación realizada por el equipo se registra en `docs/uso-de-ia.md`.
