# Almacenity

Sistema de gestión de inventario, pedidos, facturación interna y finanzas para una bodega. Este archivo resume todo lo acordado en la fase de análisis y diseño. Úsalo como fuente de verdad del proyecto.

## 1. Contexto del negocio

Bodega con cientos de productos, entre 20 y 30 clientes y de 30 a 60 pedidos al día. Hay internet estable en la bodega.

### Flujo actual (sin sistema)

1. Los productos ingresan y se organizan en cajas, dentro de distintos cuartos.
2. La encargada fotografía cada producto para armar un catálogo.
3. Envía las fotos a los distribuidores por WhatsApp, y ellos a los clientes.
4. El cliente reenvía las fotos de lo que quiere pedir.
5. La encargada escribe la factura a mano.
6. Los empacadores arman el pedido y los distribuidores lo entregan.

### Problemas a resolver

- El catálogo son fotos reenviadas, sin stock ni precios actualizados.
- Los pedidos no quedan registrados de forma estructurada.
- Las facturas en papel se pierden o se dañan.
- No hay contabilidad centralizada: el dueño solo conoce las ganancias yendo a la bodega.
- No hay trazabilidad del pedido ni control del efectivo que cobran los distribuidores.

## 2. Roles

| Rol | Permisos |
|---|---|
| `dueno` | Acceso total: reportes financieros, utilidad, usuarios, auditoría |
| `encargada` | Productos, fotos, entradas de mercancía, pedidos, facturas, alertas de stock, aprobar devoluciones |
| `empacador` | Asignar ubicación (cuarto y caja) a los productos, ver pedidos por empacar y marcarlos como empacados |
| `distribuidor` | Compartir catálogo, crear pedidos de clientes, marcar entregas, registrar cobros |
| `cliente` | Ver catálogo con stock disponible y hacer pedidos |

Empacadores y organizadores son el mismo rol. Los distribuidores son empleados y no ganan comisión.

## 3. Reglas de negocio

- Los precios son iguales para todos los clientes, pero cambian por temporada.
- Un producto puede tener o no variantes. Todas las variantes de un producto tienen el mismo precio.
- Cada producto está en una sola ubicación (una caja).
- Los clientes no tienen distribuidor asignado. Solo se registra quién entregó cada pedido, a qué cliente y en qué fecha.
- Formas de pago: contado o financiado.
- Medios de pago: transferencia a las cuentas del dueño, o efectivo entregado al distribuidor.
- Devoluciones por producto dañado: el cliente envía fotos y la encargada aprueba o rechaza.

## 4. Stack

| Capa | Tecnología |
|---|---|
| Backend | NestJS (TypeScript), monolito modular, API REST |
| Base de datos | PostgreSQL (pgvector cuando llegue la IA) |
| ORM | Prisma, con migraciones |
| Web | React con Vite, como PWA responsiva |
| Móvil (futuro) | React Native |
| Fotos | Cloudflare R2 (API compatible con S3) |
| Repositorio | GitHub, con GitHub Actions |
| Runtime | Node.js 24 LTS, fijado en `.nvmrc` y `engines` (`>=24.9`) |
| Pruebas | Jest 30 en api, en CommonJS |
| Calidad de código | ESLint 10 por app, Prettier único en la raíz, finales de línea LF |

Los scripts de prueba de la api usan `node --experimental-vm-modules ../../node_modules/jest/bin/jest.js` porque NestJS 12 se publica solo como ESM.

Se descartó la app de escritorio: casi todos los roles trabajan desde el celular, así que la PWA cubre el PC de la bodega y los móviles.

## 5. Arquitectura

```
almacenity/
├── apps/
│   ├── api/      NestJS
│   └── web/      React con Vite (PWA)
├── packages/
│   └── tipos/    tipos compartidos entre api y web
└── docker-compose.yml
```

Monorepo con npm workspaces. El backend se divide en cuatro módulos: `seguridad`, `inventario`, `ventas`, `finanzas`. Cada uno separa controlador, servicio y acceso a datos.

### Desarrollo local

| Servicio | Puerto | Ruta |
|---|---|---|
| API | 3000 | prefijo `/api` |
| Web | 5173 | proxy `/api` → `http://localhost:3000` |

Scripts raíz: `dev:api`, `dev:web`, `build`, `lint`, `test`, `format`, `format:check`.

### Principios

1. La lógica de negocio vive en los servicios, nunca en los controladores. Esas operaciones se expondrán después como herramientas para un chatbot.
2. Autenticación con JWT y un guard que restringe cada ruta por rol.
3. El stock solo cambia mediante un registro en `movimientos_inventario`. Nunca se edita `stock_actual` directamente.
4. La reserva de stock al crear un pedido se hace dentro de una transacción.
5. Las fotos se comprimen y redimensionan al subirlas (1200 px, WebP) y se genera una miniatura.
6. Cada acción registra su origen (persona o bot), pensando en la integración futura con IA.

## 6. Modelo de datos (16 tablas)

Todas las tablas llevan `creado_en` y `actualizado_en`.

### Seguridad

- `usuarios`: id, nombre, telefono, correo, contrasena_hash, rol [dueno | encargada | empacador | distribuidor | cliente], activo
- `clientes`: id, usuario_id (FK usuarios, opcional), nombre, telefono, direccion, activo

### Inventario

- `categorias`: id, nombre
- `ubicaciones`: id, cuarto, caja
- `productos`: id, codigo, nombre, descripcion, categoria_id (FK), ubicacion_id (FK), maneja_variantes, activo
- `variantes`: id, producto_id (FK), nombre, codigo, stock_actual, stock_reservado, stock_minimo, costo_promedio, activo
- `producto_fotos`: id, producto_id (FK), variante_id (FK, opcional), url, principal
- `precios`: id, producto_id (FK), precio, vigente_desde, usuario_id (FK)
- `movimientos_inventario`: id, variante_id (FK), usuario_id (FK), tipo [entrada | salida | ajuste | devolucion | merma], cantidad, costo_unitario, stock_resultante, motivo, pedido_id (FK, opcional), fecha

### Ventas

- `pedidos`: id, numero, cliente_id (FK), distribuidor_id (FK usuarios, opcional hasta asignar), empacador_id (FK usuarios, opcional), creado_por (FK usuarios), estado [pendiente | facturado | empacado | en_reparto | entregado | cancelado], total, fecha_empaque, fecha_entrega
- `pedido_detalles`: id, pedido_id (FK), variante_id (FK), cantidad, precio_unitario, costo_unitario
- `facturas`: id, numero, pedido_id (FK, único), fecha, forma_pago [contado | financiado], fecha_vencimiento, total, saldo, estado [pendiente | pagada | anulada]

### Finanzas

- `pagos`: id, factura_id (FK), monto, medio [efectivo | transferencia], recibido_por (FK usuarios), confirmado, confirmado_por (FK usuarios, opcional), cuadre_id (FK, opcional), fecha
- `cuadres_efectivo`: id, distribuidor_id (FK usuarios), recibido_por (FK usuarios), fecha, monto_esperado, monto_entregado, diferencia
- `devoluciones`: id, pedido_detalle_id (FK), cantidad, motivo, estado [pendiente | aprobada | rechazada], monto_credito, resuelto_por (FK usuarios, opcional), fecha_resolucion
- `devolucion_fotos`: id, devolucion_id (FK), url

### Reglas del modelo

1. Todo producto tiene al menos una variante. Si `maneja_variantes` es falso, se crea una variante única automáticamente y no se muestra en la interfaz.
2. Stock disponible = `stock_actual - stock_reservado`. Es lo que ve el cliente.
3. Las alertas de stock mínimo se calculan por variante.
4. Precio vigente = registro de `precios` con el `vigente_desde` más reciente que no supere la fecha actual.
5. `pedido_detalles` copia precio y costo al momento de la venta. Utilidad = suma de `cantidad * (precio_unitario - costo_unitario)`.
6. La factura no tiene detalles propios: usa los del pedido (relación uno a uno).
7. Saldo de la factura = `total - pagos confirmados - créditos por devoluciones aprobadas`. La cartera de un cliente es la suma de sus saldos.
8. El efectivo queda pendiente hasta incluirse en un cuadre. `diferencia = monto_entregado - monto_esperado`.
9. Una devolución aprobada genera un movimiento de tipo `merma` y descuenta `monto_credito` del saldo. El producto no vuelve al stock vendible.
10. El stock nunca puede quedar negativo.

## 7. Plan de iteraciones

0. Preparación: monorepo, entorno local, esquema de base de datos, autenticación, integración continua, despliegue de prueba.
1. Usuarios y roles, productos con foto y ubicación, entradas y salidas, alertas de stock.
2. Catálogo, pedidos con reserva de stock y factura automática.
3. Empaque, entrega, pagos, cartera y cuadre de efectivo.
4. Devoluciones y merma.
5. Panel financiero del dueño.

Futuro: app móvil nativa, chatbot (idealmente por WhatsApp Business) y predicción de demanda.

### Historias de usuario de la iteración 1

| ID | Historia | Criterio de aceptación |
|---|---|---|
| HU-01 | Como dueño, quiero crear usuarios con un rol. | Cada usuario inicia sesión y solo ve las funciones de su rol. |
| HU-02 | Como encargada, quiero registrar un producto con nombre, código, foto, costo, precio y stock mínimo. | El producto aparece en el listado y se puede buscar por nombre o código. |
| HU-03 | Como encargada, quiero cambiar el precio de un producto con fecha de inicio. | El precio anterior queda en el historial y el nuevo rige desde la fecha indicada. |
| HU-04 | Como encargada, quiero registrar una entrada de mercancía con cantidad y costo. | El stock aumenta y queda el movimiento con fecha y usuario. |
| HU-05 | Como empacador, quiero asignar cuarto y caja a un producto. | La ubicación se muestra en la ficha del producto. |
| HU-06 | Como encargada, quiero registrar salidas y ajustes con un motivo. | El stock disminuye y nunca queda negativo. |
| HU-07 | Como encargada, quiero ver los productos por debajo del stock mínimo. | La lista se actualiza con cada movimiento. |
| HU-08 | Como dueño, quiero ver el historial de movimientos de un producto. | Muestra fecha, tipo, cantidad, usuario y stock resultante. |

Orden de desarrollo: HU-01, HU-02, HU-04, HU-06 y luego el resto.

## 8. Estado actual

Iteración 0 en curso.

Hecho:

- Paso 1: `package.json` raíz con workspaces (`apps/*`, `packages/*`) y `.gitignore`.
- Paso 2: Inicializar NestJS en `apps/api` y React con Vite (TypeScript) en `apps/web`.
- Paso 5: Verificar que la API y la web levantan en local.

Pendiente, en este orden:

- Paso 3: `docker-compose.yml` con PostgreSQL y `apps/api/.env` con `DATABASE_URL` (más `.env.example`).
- Paso 4: `packages/tipos` con su `package.json` (`@almacenity/tipos`).
- Paso 6: Instalar Prisma y escribir el esquema de las 16 tablas, con migración inicial y datos semilla (usuario dueño y productos de prueba).
- Paso 7: Módulos vacíos del backend, autenticación JWT y guard de roles.
- Paso 8: Esqueleto del frontend: rutas, inicio de sesión, menú por rol, configuración de PWA.
- Paso 9: ESLint, Prettier y flujo de GitHub Actions (lint, pruebas, compilación). ESLint y Prettier ya están configurados; falta el flujo de GitHub Actions.
- Paso 10: Despliegue en un entorno de pruebas.

La iteración 0 termina cuando se puede iniciar sesión como dueño en el entorno de pruebas desde un celular y la integración continua pasa en verde.

## 9. Convenciones de código

- Nombres de variables, funciones, tablas y campos en español.
- Sintaxis clásica `function() {}` en lugar de funciones flecha.
- Sin comentarios en el código, salvo que se pidan.
- Sin validaciones adicionales, salvo que se pidan.
- JavaScript en archivos separados, nunca en línea.
- Comunicación en español.
- Respuestas directas y procedimentales, sin explicaciones innecesarias.
