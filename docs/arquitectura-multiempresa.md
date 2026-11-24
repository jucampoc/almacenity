# Arquitectura multiempresa

Estado: propuesta (fase 0). Nada de este documento está implementado ni aprobado. Las decisiones marcadas como **pendientes** requieren confirmación antes de la fase que las usa.

## 1. Objetivo

Varias empresas usan la misma aplicación y la misma base de datos. Los usuarios, clientes, productos, inventario, pedidos, facturas, pagos, fotos, reportes y permisos de una empresa no pueden ser vistos ni modificados por otra. La plataforma puede crear empresas y suspenderlas según el estado de su suscripción.

La bodega actual se convierte en la primera empresa sin perder ni reescribir sus registros históricos.

## 2. Punto de partida

Lo que el código hace hoy y condiciona el diseño:

| Aspecto | Estado actual | Archivo |
|---|---|---|
| Acceso a datos | 16 repositorios usan `PrismaService`; unas 35 llamadas `$queryRaw` y 8 `$executeRaw` | `apps/api/src/**/**.repository.ts` |
| Transacciones | Interactivas (`$transaction(async tx)`) y por lotes (`$transaction([...])`), 6 de ellas con `RepeatableRead`; 18 métodos reciben `tx: Transaccion = this.prisma` | `finanzas.repository.ts`, `ventas.repository.ts`, `movimientos.repository.ts` y otros |
| Bloqueos de aplicación | Siete `pg_advisory_xact_lock`, con claves globales: `7302` (ubicaciones), `'facturas.numero'`, `'usuarios.roles_activos'`, `cliente-telefono:<dígitos>` y tres de idempotencia | `inventario.repository.ts:69`, `facturas.repository.ts:19`, `seguridad.repository.ts:16` |
| Numeración | `Pedido.numero` autoincremental global; `Factura.numero` = mayor + 1 bajo bloqueo global | `schema.prisma:390,452` |
| Únicos globales | `usuarios.telefono`, `usuarios.correo`, `productos.codigo`, `variantes.codigo`, `lower(categorias.nombre)`, `cuartos.nombre`, `ubicaciones (cuarto, caja)` y la llave foránea por nombre `ubicaciones_cuarto_fkey` | `schema.prisma`, migraciones |
| Triggers | `facturas_anulacion_definitiva`, `excepciones_pago_validar_factura` y `historial_pagos_inmutable` (eventos y reembolsos no admiten `UPDATE` ni `DELETE`) | `prisma/migrations` |
| Token | `{ sub, nombre, rol }`, sin empresa; el guard relee usuario y permisos en cada petición | `seguridad.service.ts:210`, `comun/guards/autenticacion.guard.ts` |
| Rutas públicas | `catalogo/*`, `configuracion/publica` (`WHATSAPP_BODEGA`), `seguridad/iniciar-sesion`, `seguridad/registro`, `salud`, `/api/archivos` (estático sin guard) | controladores correspondientes, `almacenamiento.module.ts` |
| Archivos | Claves `productos/{id}/…` y `devoluciones/{id}/…`; URLs guardadas en `producto_fotos.url` y `devolucion_fotos.url` | `fotos-producto.service.ts:52`, `fotos-devolucion.service.ts:107` |
| Tiempo real y push | Un `Subject` en memoria para todos; destinatarios de push elegidos solo por permiso | `comun/tiempo-real/eventos-pedidos.ts`, `comun/push/push.repository.ts` |
| Rol de base | El usuario creado por la imagen de PostgreSQL (`POSTGRES_USER`) es superusuario: hoy ninguna política RLS lo afectaría | `docker-compose.yml`, `.github/workflows/ci.yml` |

## 3. Alternativas de aislamiento

| | A. Base compartida con `empresa_id` y RLS | B. Una base por empresa |
|---|---|---|
| Aislamiento | Lógico, con PostgreSQL rechazando filas ajenas aunque la aplicación olvide un filtro | Físico |
| Cambios de código | Esquema, únicos, numeración, bloqueos, contexto por petición y consultas | Ruteo de conexiones por empresa, base de plataforma, inicio de sesión con empresa |
| Migraciones | Una por despliegue | Una por empresa y por despliegue; una migración de datos que falle en una empresa la deja sin servicio con la versión nueva |
| Respaldos | Uno; restaurar una sola empresa exige extraerla | N; cada empresa se restaura sola |
| Conexiones | Un pool | Un pool por empresa en el mismo proceso |
| Alta de empresa | Insertar filas | Crear, migrar y registrar una base |

**Recomendación: A.** Para bodegas pequeñas operadas por una sola persona, el costo operativo de B (N migraciones, N respaldos, N pools, despliegues frenados por la base más atrasada) es el mayor riesgo. A obliga a cambios de código que, en buena parte, también exige B (numeración, únicos, rutas públicas). Con RLS, un filtro olvidado produce cero filas en vez de una fuga. Como el esquema es el mismo, una empresa que exija aislamiento físico podría moverse más adelante a su propia base.

Riesgos de A y mitigación:

- RLS no se aplica a superusuarios ni a roles con `BYPASSRLS`: la aplicación debe usar un rol propio (sección 7).
- Las llaves foráneas no pasan por RLS: un `cliente_id` de otra empresa sería aceptado. Se exigen llaves foráneas compuestas `(empresa_id, id)` (sección 8).
- Los bloqueos asesores no pasan por RLS: sus claves deben incluir la empresa.
- Restaurar una empresa sola requiere un procedimiento de exportación por empresa.
- Fijar el contexto en cada consulta agrega viajes a la base; hay que medirlo (sección 7.6).

## 4. Clasificación de entidades

`empresa_id` no va en todas las tablas. Cada entidad cae en una de tres categorías.

### 4.1 Datos de empresa

Llevan `empresa_id NOT NULL`, RLS con `FORCE` y llaves foráneas compuestas hacia su padre de la misma empresa.

`clientes`, `categorias`, `cuartos`, `ubicaciones`, `productos`, `variantes`, `producto_fotos`, `precios`, `movimientos_inventario`, `pedidos`, `pedido_detalles`, `facturas`, `factura_cuotas`, `pagos`, `cuadres_efectivo`, `excepciones_pago`, `excepciones_pago_eventos`, `reembolsos_pago`, `devoluciones`, `devolucion_fotos`.

Las tablas hijas (`pedido_detalles`, `factura_cuotas`, eventos, fotos) también llevan `empresa_id` en vez de derivarlo del padre con un `EXISTS` en la política. Motivo: políticas simples e indexables, y la llave compuesta hacia el padre garantiza que la copia no diverja. Alternativa descartada: políticas con subconsulta al padre, más lentas y difíciles de auditar.

### 4.2 Datos de relación entre personas y empresas

Dependen de la decisión de identidad (sección 5):

- `usuarios`: en la opción recomendada es el **miembro de una empresa** (nombre visible, rol, activo) y lleva `empresa_id`. Todas las referencias históricas (`creado_por`, `recibido_por`, `confirmado_por`, `resuelto_por`, `asignado_por` y demás) siguen apuntando a `usuarios.id`, que identifica a una persona dentro de una empresa.
- `usuario_permisos` y `usuario_permisos_historial`: pertenecen al miembro; llevan `empresa_id` para la política.
- `suscripciones_push`: un dispositivo registrado por un miembro. Lleva `empresa_id`, para que una persona con cuenta en dos empresas reciba los avisos de cada una por separado.

### 4.3 Datos globales de plataforma

Sin `empresa_id`. El rol de aplicación solo lee lo indispensable (por ejemplo, su propia empresa).

- `empresas`: nombre, identificador público (subdominio o ruta), estado, datos públicos como el número de WhatsApp, que hoy es la variable `WHATSAPP_BODEGA`.
- `dominios` (si se admiten dominios propios).
- `planes`, `suscripciones`, `eventos_facturacion` (webhooks de la pasarela).
- `operadores_plataforma` y `accesos_soporte` (sección 10).
- `identidades`, solo si se elige la opción de identidad global (sección 5).
- El catálogo de permisos sigue siendo código (`packages/tipos/src/permisos.ts`), no una tabla.
- `_prisma_migrations`.

## 5. Identidad: cuentas por empresa o identidad global

### 5.1 Opción 1: cuentas independientes por empresa

`usuarios` guarda credenciales y pertenece a una empresa.

| Aspecto | Impacto |
|---|---|
| Teléfono | Único por `(empresa_id, telefono)`; la misma persona puede tener cuentas en dos empresas |
| Correo | Único por `(empresa_id, correo)` |
| Inicio de sesión | Requiere conocer la empresa antes de buscar el teléfono: sale del subdominio o de la ruta |
| Token | `{ sub: usuarioId, empresaId, rol }` |
| Selección de empresa | No existe dentro de la app: cada empresa es su propia URL y su propia sesión |
| Contraseñas | Una por empresa; la recuperación también es por empresa |
| RLS | `usuarios` es una tabla de empresa más; la búsqueda de inicio de sesión ya corre con el contexto de la empresa resuelta por la URL |

### 5.2 Opción 2: identidad global con membresías

`identidades` (teléfono, correo, contraseña) es global; `usuarios` pasa a ser la membresía `(identidad_id, empresa_id, rol, activo)`.

| Aspecto | Impacto |
|---|---|
| Teléfono | Único global en `identidades` |
| Correo | Único global |
| Inicio de sesión | Primero sin empresa (búsqueda en `identidades`, fuera de RLS de empresa); después se elige la membresía |
| Token | `{ sub: identidadId, usuarioId, empresaId }`; cambiar de empresa emite un token nuevo |
| Selección de empresa | Pantalla de elección cuando hay más de una membresía |
| Contraseñas | Una sola; la recuperación es global |
| RLS | `identidades` y la lista de membresías de una identidad se leen antes de tener empresa: requieren una política por identidad o una función `SECURITY DEFINER` acotada |

### 5.3 Recomendación

Empezar con la **opción 1**, estructurada para poder evolucionar a la 2:

- Mantiene `usuarios` completamente dentro de RLS, sin consultas previas al contexto.
- No requiere pantalla de selección ni tokens de cambio de empresa.
- Las referencias históricas a `usuarios.id` no cambian en ninguna de las dos opciones, porque en ambas `usuarios` es la persona dentro de una empresa. Pasar a la opción 2 más adelante consiste en mover las credenciales a `identidades` y enlazarlas, sin tocar pedidos, pagos ni eventos.

Costo de la opción 1: un repartidor o cliente que trabaje con dos bodegas tendrá dos cuentas y dos contraseñas.

**Decisión pendiente D1**: si una misma persona debe poder entrar a varias empresas con una sola cuenta.

## 6. Resolución de la empresa

### 6.1 Rutas públicas

La empresa se resuelve antes de cualquier consulta, a partir de la URL:

- por subdominio (`<empresa>.<dominio>`), o
- por un segmento de ruta (`/e/<empresa>/…`).

**Decisión pendiente D2**: subdominio o ruta. El subdominio separa además `localStorage`, el registro del service worker y la instalación de la PWA por empresa; la ruta requiere un solo certificado y un solo origen.

Rutas afectadas:

- `GET /api/catalogo/{categorias,productos,variantes,productos/:id}`
- `GET /api/configuracion/publica` (el número de WhatsApp pasa a ser dato de la empresa)
- `POST /api/seguridad/registro` (incluido el enlace con un cliente existente por teléfono y el bloqueo `cliente-telefono:`)
- `POST /api/seguridad/iniciar-sesion` (opción 1)
- fotos públicas de productos

Una empresa inexistente responde 404. El comportamiento de una empresa suspendida depende de la decisión D5. `GET /api/salud` sigue siendo global.

### 6.2 Rutas privadas

- El token lleva `empresaId`.
- El guard de autenticación valida en cada petición que el usuario existe, está activo, pertenece a esa empresa y que la empresa admite acceso según su estado.
- Si la empresa también se resuelve por la URL, el guard exige que coincida con la del token. Así, un token de una empresa no sirve en el subdominio de otra.
- Tiempo real (`/api/tiempo-real/eventos`) y push toman la empresa del token.
- Las fotos de devoluciones dejan el middleware estático y pasan por una ruta con guard o por URLs firmadas.

### 6.3 Rutas de plataforma

Prefijo propio (por ejemplo `/api/plataforma`), autenticación de operador de plataforma separada de la de las empresas y conexión con un rol de base distinto (sección 7.2).

## 7. Contexto de empresa con RLS

### 7.1 Políticas

En cada tabla de empresa:

```sql
ALTER TABLE pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedidos FORCE ROW LEVEL SECURITY;
CREATE POLICY pedidos_empresa ON pedidos
  USING (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::int);
```

- `current_setting(..., true)` devuelve vacío o nulo si no hay contexto. Con `NULLIF` la comparación da nulo y la consulta ve cero filas e inserta nada: falla cerrada.
- `FORCE` aplica la política también al dueño de la tabla.
- `WITH CHECK` impide insertar o mover filas a otra empresa.

### 7.2 Roles de base

| Rol | Uso | Propiedades |
|---|---|---|
| `almacenity_migraciones` | `prisma migrate deploy` y migraciones de datos | Dueño de las tablas; `BYPASSRLS` para poder migrar datos de todas las empresas |
| `almacenity_app` | La API | Sin `BYPASSRLS`, no superusuario, no dueño; solo `SELECT/INSERT/UPDATE/DELETE` y uso de secuencias |
| `almacenity_plataforma` | Módulo de plataforma y tareas de suscripción | Acceso a tablas de plataforma; acceso a datos de empresa solo si se decide (D6), y siempre auditado |

Hoy `DATABASE_URL` usa el superusuario de la imagen: con él ninguna política tendría efecto. El cambio de rol afecta `docker-compose.yml`, el CI, `scripts/pruebas-e2e.mjs` y `prisma.config.ts` (las migraciones necesitan su propia URL).

### 7.3 Cómo se fija y se limpia el contexto

- Al inicio de cada petición autenticada o pública ya resuelta, la empresa se guarda en un contexto asíncrono (`AsyncLocalStorage`) junto al usuario.
- Toda consulta a tablas de empresa corre dentro de una transacción cuya primera sentencia es `SELECT set_config('app.empresa_id', $1, true)`.
- El tercer argumento `true` hace el valor local a la transacción: PostgreSQL lo descarta en `COMMIT` o `ROLLBACK`, y la conexión vuelve al pool sin contexto.
- Nunca se usa `SET` de sesión. Una conexión reutilizada sin `set_config` ve cero filas, por la política de 7.1.

### 7.4 Prisma y las transacciones existentes

`PrismaService` expone un cliente envuelto (extensión de Prisma) con tres comportamientos:

1. **Consultas sueltas** (`this.prisma.x.findMany`, `$queryRaw` fuera de transacción): se ejecutan como transacción por lotes `[set_config, consulta]` en la misma conexión.
2. **Transacciones interactivas** (`$transaction(async tx => …)`): el envoltorio ejecuta `set_config` como primera sentencia del `tx` antes de llamar a la función del repositorio. Las opciones existentes (`maxWait`, `timeout`, `RepeatableRead`) se conservan; `set_config` no cambia el nivel de aislamiento porque no lee datos.
3. **Transacciones por lotes** (`$transaction([...])`): el envoltorio antepone `set_config` al arreglo.

**Transacciones anidadas.** Prisma no anida transacciones interactivas. El patrón actual pasa `tx` hacia abajo (`ReservasService`, `MovimientosService.aplicarMovimientos`, repositorios con `tx: Transaccion = this.prisma`), y el contexto ya está fijado en ese `tx`. El riesgo son los 18 métodos con valor por defecto `this.prisma`: si alguno se llama dentro de una transacción sin recibir `tx`, corre en otra conexión. Con el envoltorio sigue aislado por empresa, pero queda fuera de la transacción y de sus bloqueos. Hay que revisarlos uno por uno en la fase de cada módulo.

**Consultas raw.** RLS se aplica en el servidor, así que cubre `$queryRaw`, `$executeRaw` y `SELECT … FOR UPDATE` sin cambios en el SQL. Una fila de otra empresa simplemente no aparece y no se bloquea. Aun así, cada consulta agrega `empresa_id` explícito en sus filtros y uniones para usar los índices `(empresa_id, …)`.

**Modo estricto en pruebas.** En pruebas unitarias y e2e, el envoltorio lanza un error si una operación sobre una tabla de empresa llega sin contexto. Así se detecta un olvido antes de activar RLS, en vez de ver resultados vacíos.

**A verificar antes de comprometerse** (fase 5): que las extensiones de Prisma 7.10 con `@prisma/adapter-pg` intercepten también `$queryRaw`, `$executeRaw` y las transacciones por lotes, y que `set_config` quede en la misma conexión que la consulta. Si alguna no lo cumple, la alternativa es exponer en los repositorios solo un método `enEmpresa(fn)` que abra la transacción, y prohibir el uso directo de `this.prisma`.

### 7.5 Lo que RLS no cubre

| Elemento | Medida |
|---|---|
| Llaves foráneas | Compuestas `(empresa_id, id)` hacia el padre |
| Bloqueos asesores | Clave con la empresa: `hashtextextended('facturas.numero:' || empresa, 0)` y equivalentes; `'usuarios.roles_activos'` pasa a ser por empresa (último dueño activo de esa empresa) |
| Triggers | Corren con el rol y el contexto de la sentencia que los dispara; `excepciones_pago_validar_factura` debe comparar también la empresa |
| Archivos | Prefijo por empresa y acceso con guard (sección 9) |
| `Subject` de tiempo real | Filtro por empresa en memoria |
| Límites de peticiones | `trackerPorIpYTelefono` incluye la empresa |

### 7.6 Costo

Cada consulta suelta pasa de un viaje a la base a una transacción corta (`BEGIN`, `set_config`, consulta, `COMMIT`). Con el volumen esperado (decenas de pedidos al día por empresa) es aceptable, pero se mide en la fase 5 antes de seguir.

## 8. Claves únicas, numeración y llaves foráneas

| Hoy | Objetivo |
|---|---|
| `productos.codigo`, `variantes.codigo` | Únicos por `(empresa_id, codigo)` |
| `lower(categorias.nombre)` | Único por `(empresa_id, lower(nombre))` |
| `cuartos.nombre` y `ubicaciones_cuarto_fkey` por nombre | Únicos por `(empresa_id, nombre)`; llave `(empresa_id, cuarto) → cuartos(empresa_id, nombre)`, conservando `ON UPDATE CASCADE` y `ON DELETE RESTRICT` |
| `ubicaciones (cuarto, caja)` | `(empresa_id, cuarto, caja)` |
| `usuarios.telefono`, `usuarios.correo` | Según D1 (sección 5) |
| `Pedido.numero` autoincremental global | Único por `(empresa_id, numero)`, asignado como mayor + 1 bajo bloqueo por empresa, igual que las facturas hoy |
| `Factura.numero` | Único por `(empresa_id, numero)`; bloqueo por empresa |
| Claves de idempotencia | Siguen siendo UUID únicos globales; la comparación con el reintento incluye la empresa |
| `suscripciones_push.endpoint` | Global (un dispositivo); la fila guarda la empresa del miembro |

Las rutas que buscan por número (`/pedidos/:numero`, `/facturas/:numero`, `/mis-pedidos/:numero`, facturar, cobro, empaque, entregas y devoluciones) buscan por empresa y número; con RLS el filtro de empresa es implícito, pero los índices únicos compuestos lo vuelven eficiente.

## 9. Archivos

- Claves nuevas: `empresas/{empresaId}/productos/{id}/…` y `empresas/{empresaId}/devoluciones/{id}/…`.
- Fotos de productos: públicas, servidas bajo la empresa del catálogo.
- Fotos de devoluciones: privadas, por ruta con guard o URL firmada.
- Los archivos existentes se copian al prefijo de la primera empresa y se actualizan sus URLs en `producto_fotos.url` y `devolucion_fotos.url` (ninguna de las dos tablas tiene trigger de inmutabilidad). Las rutas antiguas se sirven durante una ventana de transición y después se retiran.
- El adaptador futuro de R2 usa las mismas claves.

## 10. Soporte y plataforma

- Hoy el rol `desarrollador` tiene todos los permisos dentro del negocio. En la plataforma, administrar empresas y suscripciones es un rol de operador, fuera de las empresas y sin acceso a sus datos por defecto.
- El acceso de soporte a una empresa, si se aprueba (D6), es temporal, queda registrado en `accesos_soporte` (quién, empresa, motivo, inicio, fin) y fija el contexto de esa empresa como cualquier petición.
- Las tareas de suscripción (vencimientos, avisos, suspensión) corren con el rol de plataforma y un bloqueo asesor propio, para que se ejecuten una sola vez aunque haya varias instancias.

## 11. Migración de la bodega actual

- Se crea `empresas` con una fila para la bodega actual. Su nombre e identificador público dependen de D2 y D8.
- `empresa_id` se agrega con `NOT NULL DEFAULT <id de la bodega>`. En PostgreSQL agregar una columna con valor constante por defecto no reescribe filas ni dispara triggers de `UPDATE`, así que no choca con `historial_pagos_inmutable` ni con `facturas_anulacion_definitiva`. Está prohibido rellenar con `UPDATE` las tablas inmutables.
- Los `id`, números de pedido y de factura, fechas, autores y `origen` existentes no cambian. Los números de la bodega continúan desde su máximo actual; una empresa nueva empieza en 1.
- El valor por defecto se retira solo cuando todo el código pase la empresa de forma explícita.
- Cada migración que cambie datos se aplica con respaldo previo, `prisma migrate status`, comparación de conteos y totales (pedidos, facturas, saldos, pagos) antes y después, y procedimiento de restauración probado.

### Regla de transición

No se crea una segunda empresa real en una base con datos reales hasta que:

1. todos los módulos pasen la suite de aislamiento,
2. RLS con `FORCE` esté activo en todas las tablas de empresa, y
3. la API use el rol `almacenity_app`.

Mientras exista una sola empresa, ninguna consulta puede devolver datos de otra. Para hacerlo comprobable, la tabla `empresas` tiene una restricción temporal que impide una segunda fila fuera de las bases de prueba. Cómo distinguir las bases de prueba (rol, variable o configuración de la base) se define en la fase 1.

## 12. Controles tempranos de aislamiento

La suite de aislamiento no se escribe al final: aparece en cuanto existe `empresa_id` y crece con cada módulo.

- **Semilla de dos empresas** (solo en `almacenity_e2e`): empresa A con los datos actuales de prueba y empresa B con datos propios cuyos códigos, teléfonos y nombres coinciden a propósito con los de A, para detectar colisiones de únicos.
- **Suite de aislamiento** (`apps/api/test/aislamiento-*.e2e-spec.ts`): con un token de A, cada ruta del módulo recibe identificadores, números, códigos y búsquedas que pertenecen a B. Espera 404 o listas sin datos de B, y verifica en la base que B no cambió.
- **Inventario de rutas**: una prueba recorre las rutas registradas en Nest y falla si una ruta nueva no tiene caso de aislamiento o una exclusión justificada (`salud`, plataforma).
- **Modo estricto** (sección 7.4) activo en pruebas desde la fase 5.
- **Pruebas a nivel de base** tras activar RLS: con `almacenity_app` y contexto de A, un `SELECT` directo sobre cada tabla de empresa no devuelve filas de B; sin contexto, devuelve cero filas.

## 13. Fases

Cada fase es un commit independiente, deja las pruebas en verde y no cambia el comportamiento para la bodega actual salvo donde se indica.

| Fase | Alcance | Depende de | Commit sugerido |
|---|---|---|---|
| 0 | Este documento | — | `docs: add multi-tenant architecture design` |
| 1 | Tabla `empresas` con la fila de la bodega y restricción de una sola empresa fuera de pruebas | D2, D8 | `feat(db): add companies table with current warehouse` |
| 2 | `empresa_id NOT NULL DEFAULT` en las tablas de empresa y de relación, con índices `(empresa_id, …)` | 1 | `feat(db): add company id to tenant tables` |
| 3 | Semilla e2e de dos empresas y esqueleto de la suite de aislamiento, con el inventario de rutas | 2 | `test(api): seed two companies for isolation tests` |
| 4 | Contexto de empresa por petición y `empresaId` en el token; los tokens sin empresa se aceptan solo como de la bodega actual hasta su vencimiento | 2, D1 | `feat(auth): carry company context in requests` |
| 5 | Envoltorio de Prisma con `set_config` local, modo estricto en pruebas y medición de costo; verificación de raw y lotes | 4 | `feat(api): set company context on every database call` |
| 6 | Únicos y llaves foráneas compuestas por empresa, incluida `ubicaciones_cuarto_fkey` | 2 | `refactor(db): scope unique keys and foreign keys by company` |
| 7 | Numeración de pedidos y facturas por empresa | 6 | `refactor(sales): number orders and invoices per company` |
| 8 | Bloqueos asesores con la empresa en la clave | 5 | `refactor(api): scope advisory locks by company` |
| 9a | Inventario: consultas y raw con empresa; casos de aislamiento | 5, 6 | `refactor(inventory): scope data access by company` |
| 9b | Ventas, empaque, entregas y devoluciones | 5, 7 | `refactor(sales): scope data access by company` |
| 9c | Finanzas, cobros y excepciones | 5, 7 | `refactor(finance): scope data access by company` |
| 9d | Reportes | 9c | `refactor(reports): scope reports by company` |
| 9e | Seguridad, usuarios y permisos, incluido el último dueño activo por empresa | 5, 8 | `refactor(auth): scope users and permissions by company` |
| 9f | Push, tiempo real y límites de peticiones | 4 | `refactor(api): scope notifications and events by company` |
| 10 | Roles de base (`migraciones`, `app`) en Docker, CI, e2e y Prisma | 5 | `chore(db): separate migration and application roles` |
| 11a–11c | RLS con `FORCE` por grupo de tablas (inventario, ventas, finanzas y relación), cada grupo después de su fase 9 | 9, 10 | `feat(db): enforce row level security on inventory tables` (y uno por grupo) |
| 12 | Archivos por empresa: prefijo, copia de los existentes, URLs y fotos privadas con guard | 9a, 9b | `feat(storage): isolate files per company` |
| 13 | Rutas públicas por empresa (API y web): catálogo, configuración, registro e inicio de sesión | 9a, 9e, D2 | `feat(catalog): resolve public routes by company` |
| 14 | Retirar el `DEFAULT` de `empresa_id` y la aceptación de tokens sin empresa | 9, 11, 13 | `refactor(db): require explicit company id` |
| 15 | Plataforma: operadores, alta, suspensión y reactivación de empresas, guard de estado; retirar la restricción de una sola empresa | 14, D5 | `feat(platform): manage companies and their status` |
| 16 | Acceso de soporte auditado y separación del rol `desarrollador` | 15, D6 | `feat(platform): add audited support access` |
| 17 | Semillas de demo por empresa | 15 | `chore(db): seed demo data per company` |
| 18 | Planes y suscripciones (modelo y estados) | 15, D4 | `feat(billing): add plans and subscriptions` |
| 19 | Pasarela, webhooks idempotentes y fallos de pago | 18, D4 | `feat(billing): integrate recurring payments` |
| 20 | Tareas programadas: vencimientos, gracia y suspensión | 19, D5 | `feat(billing): schedule subscription lifecycle` |
| 21 | Exportación y cierre de datos al cancelar | 15, D7 | `feat(platform): export and close company data` |
| 22 | (Si D1 lo pide) identidades globales con membresías | 15 | `feat(auth): add global identities with company memberships` |

## 14. Decisiones pendientes

| ID | Decisión | Afecta |
|---|---|---|
| D1 | ¿Una persona entra a varias empresas con una sola cuenta (identidad global) o con cuentas separadas? | Únicos de teléfono y correo, inicio de sesión, token, fases 4, 9e y 22 |
| D2 | ¿Empresa por subdominio o por ruta? ¿Se admiten dominios propios? | Rutas públicas, PWA, certificados, fases 1 y 13 |
| D3 | ¿Puede un cliente final (tienda) comprar a varias empresas con la misma cuenta? | D1 y registro público |
| D4 | Planes: precio, moneda, límites (usuarios, productos, fotos, pedidos), periodo de prueba y pasarela | Fases 18 y 19 |
| D5 | Qué hace una empresa suspendida (solo lectura o bloqueo total), si su catálogo sigue público y cuántos días de gracia hay | Guard de estado, fases 15 y 20 |
| D6 | ¿El soporte puede ver datos de una empresa? ¿Con autorización del dueño, por cuánto tiempo y cómo queda registrado? | Fase 16, rol de plataforma |
| D7 | Retención y formato de exportación de los datos de una empresa que cancela | Fase 21 |
| D8 | Nombre e identificador público de la bodega actual; si será cliente de pago, empresa interna o demo | Fase 1 |
| D9 | Responsabilidad sobre datos personales entre la plataforma y cada empresa (Ley 1581) y términos de servicio | Registro, soporte, cancelación |
| D10 | ¿Se ofrece restaurar una sola empresa? ¿En qué plazo? | Procedimiento de respaldos |
