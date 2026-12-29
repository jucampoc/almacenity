# Arquitectura multiempresa

Estado: documento vivo de diseño y seguimiento. Empezó como propuesta (fase 0) y registra decisiones aprobadas hasta D308, además del estado de cada fase. Muchas fases ya están implementadas; el estado de cada una se indica en su sección y en la tabla de la sección 13. La autenticación centralizada (fase 28) está en el código, sin desplegar. D296 retira globalmente el inicio por teléfono y la migración de cuentas; D297 agrega acceso de empresa por correo o usuario y alta de empleados con contraseña inicial; D298 fija la URL local única; D299 a D301 dejan una sola pantalla y un solo origen para empresas y operadores, y D302 y D303 definen el operador desarrollador. Su estado, sus defectos conocidos y las comprobaciones pendientes están en las secciones 8.34 a 8.41 de `autenticacion-centralizada.md`.

**Autenticación con entrada central (D97 a D253 y D284 a D303).** Las cuentas de empresa entran con `usuario@empresa` en `/iniciar-sesion`. El nombre de usuario es único dentro de la empresa; el Administrador crea las credenciales iniciales de empleados y el correo es opcional. Google exige vínculo explícito. El operador entra en la misma pantalla con su correo, con sesión y factores separados. D296 retira el acceso por teléfono. Flujo, estado y comprobaciones pendientes en [autenticacion-centralizada.md](autenticacion-centralizada.md); resumen en la sección 5.12.

**Terminología (D118 y D126, aprobadas; nombre visible implementado en la interfaz en la entrega 1, `autenticacion-centralizada.md`, sección 8.1).** El rol antes llamado «Dueño» pasa a llamarse «Administrador» en la documentación vigente y en la interfaz, y se distingue «Administrador de la empresa» de «Administrador de tienda». Solo cambia el nombre visible: la clase `dueno`, la clave de rol predeterminado `dueno`, los permisos, las rutas y los datos existentes no cambian. La plantilla de roles de las migraciones y `roles.nombre` de cada empresa siguen guardando «Dueño»; la interfaz muestra ese rol como «Administrador de la empresa». Las decisiones anteriores se conservan como se aprobaron: en ellas, «dueño» como rol o clase designa al hoy llamado Administrador. «Dueño del producto», quien aprueba las decisiones, no cambia. D105 a D112 (sección 14) reservan al administrador la administración de roles y permisos, aprueban un rol delegado de administrador de tienda, la autorización en la API con denegación por defecto, MFA para cuentas administrativas, Google como método opcional, el teléfono solo como contacto y que la auditoría 28a no se ejecute para preparar fusiones. D113 a D118 precisan los permisos del Administrador de tienda, el MFA administrativo (passkeys o TOTP), el manejo de los teléfonos heredados, la invitación del primer Administrador por correo, el cambio del correo de acceso y el nombre visible del rol. D119 a D126 fijan el rol «Empleado», el alcance del Administrador de tienda, la recuperación del MFA, la aceptación de la invitación del primer Administrador, el correo de otra persona, las vigencias de los enlaces, los teléfonos heredados y la terminología vigente. D127 a D144 fijan la clase del Administrador de tienda, el alcance del rol «Empleado», la recuperación del MFA, las vigencias de cambio de correo e invitaciones, la confirmación del país, el código de empresa, la migración de las cuentas actuales (fase 28 replanificada), la pérdida del correo, las sesiones por pestaña, la vinculación de clientes, las aceptaciones, la sexta sesión, los textos legales, los canales de promociones, los límites, el código de resultado de compra y el país y los proveedores. D145 a D150 resuelven los últimos pendientes de decisión: la invitación como enlace de activación, el formato del código de empresa, el plan de migración por etapas, las cuentas administrativas, los límites vigentes y los textos legales como requisito de producción. D151 a D153 fijan el reclamo de perfiles de cliente creados por la empresa, el MFA de la clase `desarrollador` y el código inicial con nombres reservados. El orden recomendado de implementación está en `autenticacion-centralizada.md`, sección 8, y el estado real de las entregas 1 a 6, en las secciones 8.1 a 8.6. D163 precisa D50 y D136: una cookie de sesión por empresa en el origen central, elegida por un encabezado por pestaña con el código de empresa que no autoriza.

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
| Rutas públicas | `catalogo/*`, `configuracion/publica` (`WHATSAPP_BODEGA`), `seguridad/iniciar-sesion`, `seguridad/registro`, `salud`, `/api/archivos` (estático sin guard; desde la fase 12, `ServidorArchivos`, sección 9.1) | controladores correspondientes, `almacenamiento.module.ts` |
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
- Restaurar una empresa sola requiere un procedimiento de exportación por empresa. Con D10 (aprobada, sección 10), recuperar una empresa puede exigir restaurar una copia completa en un entorno aislado y extraer de ella solo sus datos.
- Fijar el contexto en cada consulta agrega viajes a la base; hay que medirlo (sección 7.6).

## 4. Clasificación de entidades

`empresa_id` no va en todas las tablas. Cada entidad cae en una de tres categorías.

### 4.1 Datos de empresa

Llevan `empresa_id NOT NULL`, RLS con `FORCE` y llaves foráneas compuestas hacia su padre de la misma empresa. Reciben `empresa_id` en la fase 2a, que no depende de ninguna decisión pendiente.

Son 20 tablas: `clientes`, `categorias`, `cuartos`, `ubicaciones`, `productos`, `variantes`, `producto_fotos`, `precios`, `movimientos_inventario`, `pedidos`, `pedido_detalles`, `facturas`, `factura_cuotas`, `pagos`, `cuadres_efectivo`, `excepciones_pago`, `excepciones_pago_eventos`, `reembolsos_pago`, `devoluciones`, `devolucion_fotos`.

Sus llaves hacia `usuarios` (autores, responsables, repartidores y la cuenta del cliente) están en la sección 4.4.

Las tablas hijas (`pedido_detalles`, `factura_cuotas`, eventos, fotos) también llevan `empresa_id` en vez de derivarlo del padre con un `EXISTS` en la política. Motivo: políticas simples e indexables, y la llave compuesta hacia el padre garantiza que la copia no diverja. Alternativa descartada: políticas con subconsulta al padre, más lentas y difíciles de auditar.

### 4.2 Datos de relación entre personas y empresas

Son 4 tablas. Reciben `empresa_id` en la fase 2b, que depende de **D1a** (sección 5.3), confirmada por el dueño: `usuarios` representa siempre a una persona dentro de una empresa, también si más adelante existe una identidad global separada. Con D1a confirmada, estas tablas llevan `empresa_id` con cualquiera de las dos respuestas de D1; D1 solo decide dónde viven las credenciales. D1 quedó aprobada después con la opción 1 (sección 5.3), reemplazada por D44 y D47 (sección 5.12): con ellas `usuarios` es la membresía de una cuenta global, y D1a sigue vigente. D97 reemplazó a su vez D44 y D47: las cuentas y credenciales vuelven a ser propias de cada empresa, ahora con correo verificado y entrada central.

- `usuarios`: la persona dentro de una empresa (nombre visible, rol, activo). Todas las referencias históricas (`creado_por`, `recibido_por`, `confirmado_por`, `resuelto_por`, `asignado_por` y demás) siguen apuntando a `usuarios.id`.
- `usuario_permisos` y `usuario_permisos_historial`: pertenecen a ese usuario; llevan `empresa_id` para la política. Sus columnas de autor (`asignado_por` en `usuario_permisos`, `realizado_por` en el historial) podrían referirse algún día a un operador de plataforma, según D6; por eso sus llaves foráneas compuestas `(empresa_id, …)` quedan pendientes de D6 (fase 16), aunque la columna `empresa_id` se agregue en 2b.
- `suscripciones_push`: un dispositivo registrado por un usuario de la empresa. Lleva `empresa_id`, para que una persona con cuenta en dos empresas reciba los avisos de cada una por separado.

**Agregar `empresa_id` en 2b no completa el aislamiento de estas tablas.** Tras la fase 2b, `usuario_permisos`, `usuario_permisos_historial` y `suscripciones_push` tienen una llave simple de `empresa_id` hacia `empresas` y otra, también simple, de `usuario_id` hacia `usuarios(id)`. Nada impide que una fila diga pertenecer a la empresa B mientras su `usuario_id` apunta a un usuario de la empresa A. Las llaves foráneas no pasan por RLS (sección 7.5), así que tampoco las políticas lo evitan.

Para impedirlo, la fase 6c relaciona cada fila con un usuario de su misma empresa:

| Tabla | Llave compuesta | Acciones |
|---|---|---|
| `usuarios` | Clave única nueva `(empresa_id, id)`, destino de las llaves siguientes | — |
| `usuario_permisos` | `(empresa_id, usuario_id) → usuarios(empresa_id, id)`, en reemplazo de la llave simple de `usuario_id` | `ON DELETE RESTRICT`, `ON UPDATE RESTRICT` |
| `usuario_permisos_historial` | `(empresa_id, usuario_id) → usuarios(empresa_id, id)`, en reemplazo de la llave simple de `usuario_id` | `ON DELETE RESTRICT`, `ON UPDATE RESTRICT` |
| `suscripciones_push` | `(empresa_id, usuario_id) → usuarios(empresa_id, id)`, en reemplazo de la llave simple de `usuario_id` | `ON DELETE CASCADE` (como hoy), `ON UPDATE RESTRICT` |

- En cada una de las tres tablas, un índice `(empresa_id, usuario_id)` respalda la llave compuesta. El índice simple de `empresa_id` de la fase 2b queda cubierto por ese prefijo y puede retirarse en la misma fase.
- Como `id` ya es único, la clave `(empresa_id, id)` de `usuarios` no cambia qué filas son válidas: solo permite que otras tablas exijan la pareja completa.
- `usuarios.empresa_id` no cambia después de creado el usuario, por D1a: una persona en otra empresa es otro usuario. Las llaves con `ON UPDATE RESTRICT` lo impiden mientras existan filas dependientes, y la fase 6c agrega una protección explícita para los usuarios sin ellas.
- Las llaves de autor (`asignado_por`, `realizado_por`) **no** entran en la fase 6c: siguen simples hacia `usuarios(id)` y dependen de D6 (fase 16), porque podrían referirse a un operador de plataforma.
- Las llaves de las tablas de negocio hacia `usuarios` se tratan en la sección 4.4 y en la fase 6d.
- Con una sola empresa en las bases reales, todas las filas existentes cumplen las llaves nuevas, porque `empresa_id` y el usuario son siempre de la empresa 1.

**Implementación de la fase 6c** (migración `20261202120000_empresa_usuario_relacion`, solo DDL):

- **Llaves.**
  - `usuarios_empresa_id_id_key` es la clave única `(empresa_id, id)`.
  - Las tres llaves `<tabla>_usuario_id_fkey` conservan su nombre y pasan a ser `(empresa_id, usuario_id) → usuarios(empresa_id, id)`.
  - Acciones: `ON DELETE RESTRICT ON UPDATE RESTRICT` en permisos e historial; `ON DELETE CASCADE ON UPDATE RESTRICT` en `suscripciones_push`. Antes las tres eran `ON UPDATE CASCADE`.
  - Cada tabla tiene un índice `<tabla>_empresa_id_usuario_id_idx`.
  - El índice simple de `empresa_id` de la fase 2b se conserva: la prueba de esa fase lo exige, y retirarlo puede hacerse aparte.
- **Protección de `usuarios.empresa_id`.** El trigger `usuarios_empresa_inmutable` (`BEFORE UPDATE OF empresa_id`) rechaza con `check_violation` cualquier cambio de empresa, aunque el usuario no tenga filas dependientes. Una actualización que deja la misma empresa sí pasa.
- **Fuera de alcance.**
  - Las llaves de autor `asignado_por` y `realizado_por` siguen simples hacia `usuarios(id)`, con `ON UPDATE CASCADE` (D6, fase 16).
  - La unicidad de teléfono y correo no cambia (D1).
  - Las 22 llaves de negocio hacia `usuarios` siguen simples (fase 6d).
- **Escrituras de la aplicación.** En la fase 6c, `permisos.repository` y `push.repository` todavía no pasaban `empresaId` y tomaban el 1 por defecto; lo pasan desde las fases 9e y 9f. Hasta entonces, un permiso, una entrada de historial o una suscripción de un usuario de otra empresa escrita por la API se rechaza por la llave, en vez de quedar guardada con una empresa equivocada.
- **Datos existentes.**
  - La migración valida las tres llaves sobre las filas existentes.
  - La base `_e2e`, creada solo con migraciones, coincide con `schema.prisma`.
  - La base de desarrollo aún no tiene `empresa_id`. Al aplicarlo vale 1 en usuarios y en las tres tablas, así que cada llave compuesta equivale a la simple que ya cumple.
- **Pruebas** (`apps/api/test/aislamiento-usuarios-relacion.e2e-spec.ts`, solo en la base `_e2e`, con la semilla de dos empresas y `empresa_id` explícito en cada fila de B):
  - Definiciones de llaves e índices; las llaves de autor siguen simples.
  - Cada tabla acepta usuarios de su empresa en A y en B, y rechaza una fila de B con un usuario de A y una de A con un usuario de B.
  - Cambiar `usuarios.empresa_id` se rechaza para un usuario sin filas dependientes, para uno de B con filas y para uno de A.
  - Borrar un usuario borra sus suscripciones y sigue impedido por sus permisos.
  - La migración no escribe filas, conserva las huellas de los datos al repetirse sobre filas existentes y falla sin cambiar nada si una fila de B apunta a un usuario de A.
- **Resultados:** e2e en modo estricto, 72 suites y 1736 pruebas en verde; unitarias de la api, 77 suites y 1109 pruebas en verde; build, lint, formato y tipos sin errores.

### 4.3 Datos globales de plataforma

Sin `empresa_id`. El rol de aplicación solo lee lo indispensable (por ejemplo, su propia empresa).

- `empresas`: nombre visible, `identificador` interno, estable y no reutilizable (D8, D19), `subdominio` público, distinto del identificador (D2, D19), `activa` como indicador de publicación y un estado operativo separado (D20), marca de empresa interna (D8) y datos públicos como el número de WhatsApp, que hoy es la variable `WHATSAPP_BODEGA`. Hoy `identificador` hace también de subdominio; la subfase 15d los separa (sección 10.1).
- `dominios`: pospuesta. D2 deja los dominios propios para más adelante.
- `planes` y `suscripciones` (creadas en la primera parte de la fase 18, sección 10.3), `cobros_suscripcion` (sección 10.4), `saldos_suscripcion` y `avisos_suscripcion` (sección 10.5), `terminaciones_suscripcion` y `pruebas_correo_cobros` (sección 10.6), y `eventos_facturacion` (webhooks de la pasarela, sin crear).
- `operadores_plataforma`, sus sesiones, factores de MFA y códigos de recuperación (D22 a D24, subfase 15b), y `accesos_soporte` (sección 10). El MFA de las cuentas de empresa no está aquí: usa tablas propias con `empresa_id` y RLS (`mfa_totp_cuenta`, `mfa_passkeys_cuenta`, `mfa_codigos_recuperacion_cuenta`, `mfa_desafios_cuenta` y `mfa_ingresos_cuenta`), separadas de las de los operadores (entrega 6, `autenticacion-centralizada.md`, sección 8.6).
- `identidades` e `identidad_proveedores`: cuentas globales y sus vínculos con Google (D44 a D47, sección 5.12). *Diseño histórico reemplazado por D97: no hay cuentas globales; D109 vincula Google a cuentas de empresa.*
- El catálogo de permisos sigue siendo código (`packages/tipos/src/permisos.ts`), no una tabla. Con los roles por empresa (sección 5.5, implementados en las fases 23 a 27), cada permiso declara además su ámbito, y los roles de cada empresa solo guardan códigos de ese catálogo.
- `_prisma_migrations`.

### 4.4 Referencias a usuarios desde tablas de empresa

Inventario de todas las llaves foráneas hacia `usuarios` en `apps/api/prisma/schema.prisma`. Todas salen de tablas que ya tienen `empresa_id` (fases 2a y 2b); son 27.

**Criterio.** Los operadores de plataforma viven en `operadores_plataforma` (sección 4.3), no en `usuarios`. Las acciones de negocio (vender, empacar, entregar, cobrar, confirmar, custodiar, devolver) las registra siempre un usuario de la empresa. Si D6 permitiera que el soporte actuara dentro de una empresa, lo haría con un usuario de esa empresa o quedaría registrado en una columna propia hacia `operadores_plataforma`, nunca con un usuario de otra empresa. Por eso, toda llave hacia `usuarios` es local, salvo los autores de cambios de permisos: la administración de permisos puede pasar a la plataforma al separar el rol `desarrollador` (fase 16), y en ese caso su autor sería un operador.

| Tabla | Columna | Obligatoria | Representa | Ámbito | Fase |
|---|---|---|---|---|---|
| `usuario_permisos` | `usuario_id` | sí | Usuario que recibe el ajuste | Local | 6c |
| `usuario_permisos` | `asignado_por` | sí | Quien cambió el permiso | Puede ser operador de plataforma | 16, según D6 |
| `usuario_permisos_historial` | `usuario_id` | sí | Usuario afectado | Local | 6c |
| `usuario_permisos_historial` | `realizado_por` | sí | Quien hizo el cambio | Puede ser operador de plataforma | 16, según D6 |
| `suscripciones_push` | `usuario_id` | sí | Dueño del dispositivo | Local | 6c |
| `clientes` | `usuario_id` | no | Cuenta del cliente. Con D1a, un cliente que compra en dos empresas tiene un usuario en cada una (D3, aprobada, lo mantiene) | Local | 6d |
| `precios` | `usuario_id` | sí | Quien programó el precio | Local | 6d |
| `movimientos_inventario` | `usuario_id` | sí | Quien registró el movimiento | Local | 6d |
| `pedidos` | `distribuidor_id` | no | Repartidor asignado | Local | 6d |
| `pedidos` | `empacador_id` | no | Empacador | Local | 6d |
| `pedidos` | `creado_por` | sí | Quien creó el pedido (cliente, repartidor o encargada) | Local | 6d |
| `pedidos` | `cancelado_por` | no | Quien canceló | Local | 6d |
| `pedido_detalles` | `empacada_por` | no | Quien empacó la línea | Local | 6d |
| `pagos` | `recibido_por` | sí | Quien recibió el pago | Local | 6d |
| `pagos` | `confirmado_por` | no | Quien confirmó la transferencia, o quien recibió el efectivo | Local | 6d |
| `cuadres_efectivo` | `distribuidor_id` | sí | Repartidor del cuadre histórico | Local | 6d |
| `cuadres_efectivo` | `recibido_por` | sí | Quien recibió el cuadre | Local | 6d |
| `excepciones_pago` | `custodio_id` | no | Quien tiene el dinero | Local | 6d |
| `excepciones_pago` | `abierta_por` | no (vacío en la carga inicial) | Quien abrió la excepción | Local | 6d |
| `excepciones_pago` | `cerrada_por` | no | Quien la cerró | Local | 6d |
| `excepciones_pago_eventos` | `registrado_por` | no (vacío en el evento `abierta`) | Quien registró el evento | Local | 6d |
| `excepciones_pago_eventos` | `entregado_por` | no | Quien entregó el dinero | Local | 6d |
| `excepciones_pago_eventos` | `recibido_por` | no | Quien lo recibió | Local | 6d |
| `excepciones_pago_eventos` | `custodio_resultante_id` | no | Custodio después del evento | Local | 6d |
| `reembolsos_pago` | `entregado_por` | sí | Quien entregó el reembolso | Local | 6d |
| `reembolsos_pago` | `registrado_por` | sí | Quien lo registró | Local | 6d |
| `devoluciones` | `resuelto_por` | no | Quien aprobó o rechazó | Local | 6d |

Diseño de las llaves locales (25):

- Cada una pasa de `(columna) → usuarios(id)` a `(empresa_id, columna) → usuarios(empresa_id, id)`, en reemplazo de la llave simple. El destino es la clave única `(empresa_id, id)` de `usuarios`, creada en la fase 6c.
- Conservan su acción al borrar (`RESTRICT`, salvo `suscripciones_push`, que mantiene `CASCADE`) y usan `ON UPDATE RESTRICT`.
- En las columnas opcionales, la llave compuesta usa la coincidencia simple de PostgreSQL (`MATCH SIMPLE`): si la columna de usuario es nula, la llave no se evalúa. Por eso `abierta_por` vacío en la carga inicial y `registrado_por` vacío en el evento `abierta` siguen siendo válidos, y los CHECK actuales siguen decidiendo cuándo pueden estar vacíos.
- Cada llave lleva un índice `(empresa_id, columna)`. Los índices simples que ya existen sobre esas columnas se conservan hasta que las fases 9 decidan qué consultas los usan.
- Agregarlas no cambia datos: en las bases reales, toda fila y todo usuario son de la empresa 1. `ADD CONSTRAINT` valida las filas existentes, también en `excepciones_pago_eventos` y `reembolsos_pago`, sin disparar los triggers de inmutabilidad, porque no es un `UPDATE`.

Las llaves de autor de permisos (2) siguen simples hacia `usuarios(id)` hasta la fase 16. D6 (aprobada) admite que el soporte escriba con aprobación explícita del dueño, así que la fase 16 sigue la variante de una columna separada hacia `operadores_plataforma` para los autores de plataforma, en vez de volverlas compuestas.

**Implementación de la fase 6d** (migración `20261203120000_empresa_usuario_negocio`, solo DDL, posterior a `20261202120000_empresa_usuario_relacion`):

- **Llaves.** Las 22 llaves de negocio de la tabla anterior pasan a `(empresa_id, columna) → usuarios(empresa_id, id)`. Conservan su nombre (`<tabla>_<columna>_fkey`) y usan `ON DELETE RESTRICT ON UPDATE RESTRICT`; antes eran `ON UPDATE CASCADE`.
- **Columnas opcionales.** Las 15 columnas opcionales siguen aceptando `NULL` (`MATCH SIMPLE`). Los CHECK existentes siguen decidiendo cuándo pueden estar vacías: `abierta_por` en la carga inicial, `registrado_por` en el evento `abierta` y `empacada_por` en una línea sin empacar.
- **Índices.**
  - Cada llave tiene un índice `<tabla>_empresa_id_<columna>_idx`.
  - En `clientes` el índice es único, `clientes_empresa_id_usuario_id_key`, porque Prisma lo exige en el lado hijo de la relación uno a uno. Equivale al único `clientes.usuario_id`, que se conserva.
  - Los índices simples existentes se conservan.
- **Fuera de alcance.** Las llaves de autor `asignado_por` y `realizado_por` siguen simples (D6, fase 16). Tras esta fase, las únicas llaves hacia `usuarios(id)` sin empresa son esas dos.
- **Escrituras de la aplicación.** Las filas de negocio que crea la API aún toman `empresa_id = 1` por defecto (fases 9a a 9c). Con una sola empresa no cambia nada. Hasta esas fases, una fila escrita por la API que referencie a un usuario de otra empresa se rechaza por la llave.
- **Datos existentes.**
  - La migración valida las 22 llaves sobre las filas existentes, también en las tablas inmutables, sin dispararles triggers.
  - La base `_e2e`, creada solo con migraciones, coincide con `schema.prisma`.
  - La base de desarrollo aún no tiene `empresa_id`. Al aplicarlo vale 1 en todas las filas y usuarios, así que cada llave compuesta equivale a la simple que ya cumple.
- **Pruebas** (`apps/api/test/aislamiento-usuarios-negocio.e2e-spec.ts`, solo en la base `_e2e`, con la semilla de dos empresas):
  - Las 22 llaves son compuestas, con su índice; las de autor siguen simples.
  - Para cada una de las 22 columnas, una fila de B con un usuario de A se rechaza por esa llave, la misma fila con un usuario de B se acepta y, si la columna es opcional, también con `NULL`.
  - La migración no escribe filas, conserva las huellas de los datos al repetirse sobre filas existentes de las 11 tablas y falla sin cambiar nada si una fila de B apunta a un usuario de A.
- **Pruebas anteriores ajustadas.**
  - La de la fase 6 comprueba que su migración no toca llaves hacia `usuarios`.
  - La de la fase 6c reconstruye su estado anterior con `DROP INDEX usuarios_empresa_id_id_key CASCADE`, porque ahora las 22 llaves dependen de esa clave.
- **Resultados:** e2e en modo estricto, 73 suites y 1762 pruebas en verde; unitarias de la api, 77 suites y 1109 pruebas en verde; Prisma validate, build, lint, formato y tipos sin errores.

## 5. Identidad: cuentas por empresa o identidad global

> **Diseño histórico reemplazado (secciones 5.1, 5.3 y 5.4).** La opción 1 (D1) está implementada hoy, pero D43 a D51 la reemplazaron por una cuenta global con membresías y una entrada común (sección 5.12). Después, D97 a D104 reemplazaron esa cuenta global: las cuentas vuelven a ser propias de cada empresa, con correo verificado y entrada central con código de empresa. Se conserva para explicar el código actual y la migración. La sección 5.2 sigue siendo útil como base del diseño nuevo.

### 5.1 Opción 1: cuentas independientes por empresa

`usuarios` guarda credenciales y pertenece a una empresa.

| Aspecto | Impacto |
|---|---|
| Teléfono | Único por `(empresa_id, telefono)`; la misma persona puede tener cuentas en dos empresas |
| Correo | Único por `(empresa_id, correo)` |
| Inicio de sesión | Requiere conocer la empresa antes de buscar el teléfono: sale del subdominio (D2) |
| Token | `{ sub: usuarioId, empresaId, rol }` |
| Selección de empresa | No existe dentro de la app: cada empresa es su propia URL y su propia sesión |
| Contraseñas | Una por empresa; la recuperación también es por empresa |
| RLS | `usuarios` es una tabla de empresa más; la búsqueda de inicio de sesión ya corre con el contexto de la empresa resuelta por la URL |

### 5.2 Opción 2: identidad global con membresías

`identidades` (teléfono, correo, contraseña) es global; `usuarios` pasa a ser la membresía `(identidad_id, empresa_id, rol, activo)`.

Se descarta la variante en la que `usuarios` sería la identidad global y la membresía una tabla nueva: las referencias históricas a `usuarios.id` pasarían a señalar a una persona global en vez de a quien actuó dentro de una empresa. Esa exclusión es la regla D1a.

| Aspecto | Impacto |
|---|---|
| Teléfono | Único global en `identidades` |
| Correo | Único global |
| Inicio de sesión | Primero sin empresa (búsqueda en `identidades`, fuera de RLS de empresa); después la membresía de la empresa resuelta por la URL |
| Token | `{ sub: usuarioId, identidadId, empresaId }`, con `sub` igual al `usuarios.id` de la membresía, como en la opción 1; cambiar de empresa emite un token nuevo |
| Selección de empresa | Como la empresa sale del subdominio (D2), no hace falta dentro de la empresa; solo en una entrada común, como el dominio raíz |
| Contraseñas | Una sola; la recuperación es global |
| RLS | `identidades` y la lista de membresías de una identidad se leen antes de tener empresa: requieren una política por identidad o una función `SECURITY DEFINER` acotada |

### 5.3 Decisión: opción 1 (histórica, reemplazada por D43 a D51)

**D1 (aprobada por el dueño, reemplazada después por D44 y D47): opción 1, cuentas separadas por empresa.** Una persona que trabaje con varias empresas tiene credenciales distintas en cada una: su propio usuario, teléfono, correo opcional y contraseña. La identidad global (opción 2, fase 22) queda como posible evolución futura y no está planificada.

Motivos, que eran los de la recomendación:

- Mantiene `usuarios` completamente dentro de RLS, sin consultas previas al contexto.
- No requiere pantalla de selección ni tokens de cambio de empresa.
- Las referencias históricas a `usuarios.id` no cambian en ninguna de las dos opciones, porque en ambas `usuarios` es la persona dentro de una empresa. Pasar a la opción 2 más adelante consiste en mover las credenciales a `identidades` y enlazarlas, sin tocar pedidos, pagos ni eventos.

Costo aceptado: un repartidor o cliente que trabaje con dos bodegas tiene dos cuentas y dos contraseñas, y la recuperación de contraseña es por empresa.

Estado de las dos decisiones de identidad:

- **D1a (confirmada por el dueño)**: `usuarios` representa siempre a una persona dentro de una empresa. Desbloquea la fase 2b.
- **D1 (aprobada por el dueño): opción 1.** Define la unicidad de teléfono y correo por empresa (fase 6b) y la gestión de cuentas (fase 9e). La fase 22 deja de estar planificada.

Desde la fase 6b (implementada junto con la segunda parte de la fase 13, sección 6.1), el teléfono y el correo de `usuarios` son únicos por empresa, y el inicio de sesión busca el teléfono solo en la empresa resuelta por el subdominio.

### 5.4 Orden de la fase 6b respecto de la fase 13 (histórico)

**Resuelto, y la fase 6b queda reemplazada por D44 y D45 (sección 5.12):** la fase 6b se implementó junto con la segunda parte de la fase 13 (sección 6.1). Lo que sigue describe por qué no podía adelantarse.

La fase 6b no se implementa antes que la fase 13. Antes de ellas, el código dependía de que el teléfono y el correo fueran únicos globales:

- **Inicio de sesión.** `iniciarSesion` busca con `buscarUsuarioPorTelefonoSinEmpresa('inicio-de-sesion', telefono)`, un `findUnique({ where: { telefono } })` fuera del contexto de empresa. La empresa sale después de la fila encontrada. Con `(empresa_id, telefono)` único, esa consulta ya no compila, y un `findFirst` elegiría una cuenta arbitraria cuando el teléfono existe en dos empresas. Con la opción 1, la empresa tiene que conocerse antes de buscar (sección 5.1), y eso es justamente lo que agrega la fase 13 al resolverla desde la URL.
- **Registro público.** `registrarCliente` rechaza un teléfono o un correo que ya tenga cuenta en cualquier empresa, con `buscarUsuarioPorTelefonoSinEmpresa` y `buscarUsuarioPorCorreoSinEmpresa`. Con la unicidad por empresa, esa comprobación tiene que hacerse en la empresa resuelta por la URL (fase 13). Hoy el registro usa `EMPRESA_INICIAL_ID` por el mecanismo temporal de la fase 11b.
- **Errores de unicidad.** El registro y la administración de usuarios traducen los P2002 de `usuarios_telefono_key` y `usuarios_correo_key` a 409. Los índices nuevos tienen que conservar esos nombres o actualizarse en el mismo cambio, como en la fase 6.
- **Clientes.** La comprobación de que el teléfono de un cliente no sea de un empleado sigue global (sección 8) y pasaría a ser de la empresa.

Alternativas descartadas para adelantar 6b:

- **Fijar el inicio de sesión a la empresa inicial**, con el mismo mecanismo temporal del catálogo. Dejaría sin acceso a los usuarios de B en las pruebas e2e, y ampliaría el motivo temporal más allá de lo aprobado en la fase 11b.
- **Rechazar el inicio de sesión cuando el teléfono aparezca en más de una empresa.** Funcionaría en la base actual, que tiene una sola empresa por la restricción de la fase 1. A cambio, deja un comportamiento intermedio que la fase 13 tiene que retirar, y no aporta nada mientras solo exista una empresa real.

Adelantar 6b no da ningún beneficio real: la restricción de una sola empresa (fases 1 y 15) impide que existan dos cuentas reales con el mismo teléfono. Lo que sí queda desbloqueado por D1 es la fase 9e, que puede hacerse ya con la unicidad global todavía vigente. 6b se hace junto con la fase 13 o justo después (sección 13).

### 5.5 Roles por empresa (diseño, implementado en las fases 23 a 27)

> *Terminología (D118, D126): el rol «Dueño» de esta sección y de las secciones 5.6 a 5.11 se muestra ahora como «Administrador» (Administrador de la empresa); la clase y la clave `dueno` no cambian. D105 reserva al administrador la administración de roles y permisos, y D106, D113, D120 y D127 aprueban el rol delegado de Administrador de tienda, de clase `empleado`, que gestiona solo empleados comunes y no administra ni asigna roles; D119 y D128 aprueban un rol predeterminado limitado «Empleado» (sección 14). Los dos roles se implementaron en la entrega 1 de `autenticacion-centralizada.md` (sección 8.1), con sus migraciones sin aplicar en ninguna base real.*

Cambio de producto: los roles de negocio dejan de ser fijos y pasan a pertenecer a cada empresa. Es compatible con D1 (opción 1): cada cuenta pertenece a una empresa y su rol también. También lo es con D47 (sección 5.12): el rol sigue en `usuarios`, que pasa a ser la membresía. Se implementó en las fases 23 a 27 (secciones 5.6 a 5.11); lo que sigue conserva el diseño como se aprobó.

**Decisiones aprobadas por el dueño** (sección 14):

- **D12.** El rol Dueño no se puede eliminar. Sus permisos de negocio se pueden editar, pero conserva siempre la capacidad de administrar usuarios y roles (`usuarios.gestionar` y `roles.administrar`).
- **D13.** Hay un solo rol Cliente, protegido, por empresa. Se puede cambiar su nombre, pero no su clase ni sus límites de permisos. El registro público lo asigna de forma inequívoca.
- **D14.** Se retiran los permisos individuales por usuario (`usuario_permisos`). La migración preserva los permisos efectivos actuales y crea roles derivados cuando una combinación de rol y ajustes personales lo requiere.
- **D15.** Los dueños pueden asignar permisos de reportes, auditoría y costos (`reportes.ver`, `auditoria.ver`, `costos.ver`) a roles de empleados. Quedan reservados:
  - administrar usuarios y roles, a los dueños;
  - `mis_pedidos.*`, a los clientes;
  - los permisos de plataforma, al desarrollador.

Precisiones confirmadas por el dueño, dentro de D12 y D13:

- El rol Dueño se puede renombrar. Su clase interna sigue siendo `dueno`, no se puede eliminar y siempre conserva `usuarios.gestionar` y `roles.administrar`.
- El rol Cliente conserva exactamente los permisos `mis_pedidos.crear`, `mis_pedidos.ver` y `mis_pedidos.gestionar`. Se puede renombrar, pero no cambiar su clase ni sus permisos.
- Cuando se agrega un permiso nuevo de negocio al catálogo, la migración que lo introduce lo agrega al rol Dueño de cada empresa. Después el dueño lo puede quitar.

**Modelo actual** (punto de partida):

- `usuarios.rol` es el enum `rol` [desarrollador | dueno | encargada | empacador | distribuidor | cliente], igual en todas las empresas.
- Los permisos por defecto de cada rol están en código (`PERMISOS_POR_ROL`).
- `usuario_permisos` guarda ajustes por usuario (concedido o quitado), que hoy solo administra quien tiene `permisos.administrar` (el desarrollador).
- Algunos permisos son exclusivos de un rol (`exclusivoDe`): `permisos.administrar` del desarrollador y `mis_pedidos.*` del cliente.
- El desarrollador tiene todos los permisos, y solo un desarrollador crea, cambia o asigna desarrolladores.
- `PermisosGuard` compara el permiso de la ruta con los permisos efectivos. Esos permisos se calculan en cada petición desde la base: `buscarUsuarioVigente` lee el rol y los ajustes, y `calcularPermisosEfectivos` los combina. El token lleva `sub`, `empresaId`, `nombre` y `rol`, pero no los permisos, y la sesión se valida contra la base.
- Además de los permisos, el código usa el rol en reglas propias:
  - el cliente tiene un registro en `clientes`, su propio diseño en la web y la sección `soloRol: 'cliente'`, y no puede cambiar a empleado ni al revés;
  - el último dueño activo por empresa;
  - el último desarrollador activo, global;
  - los candidatos a repartidor y a destinatario push excluyen o incluyen roles.

**Modelo propuesto.**

- **Clase y rol.** Se separan dos conceptos:
  - `usuarios.clase` [desarrollador | dueno | empleado | cliente] reemplaza al enum actual en las reglas del código (último dueño, cliente con su registro en `clientes`, desarrollador). Solo la plataforma o una migración la cambian hacia o desde `desarrollador`.
  - `usuarios.rol_id` apunta al rol de la empresa, que decide los permisos. Es nulo solo en la clase `desarrollador`.
- **`roles`** (tabla de empresa, con RLS y `FORCE` desde su creación):
  - Columnas: `id`, `empresa_id`, `nombre`, `clase` [dueno | empleado | cliente], `protegido`, `creado_en`, `actualizado_en`.
  - Únicos `(empresa_id, id)`, `(empresa_id, id, clase)` y `(empresa_id, lower(nombre))`.
  - Un índice único parcial deja un solo rol de clase `dueno` y uno de clase `cliente` por empresa (D12 y D13). Los dos son protegidos: no se pueden eliminar ni cambiar de clase. Solo se crean roles nuevos de clase `empleado`.
  - No existe una clase `desarrollador` en `roles`: ese rol no se puede crear, editar ni asignar desde una empresa.
- **`rol_permisos`** (tabla de empresa, con RLS y `FORCE`): `empresa_id`, `rol_id`, `permiso`, `asignado_por`, `creado_en`. Única por `(rol_id, permiso)`; llave `(empresa_id, rol_id) → roles(empresa_id, id)` con `ON DELETE CASCADE`.
- **Llave del usuario hacia su rol.** `(empresa_id, rol_id, clase) → roles(empresa_id, id, clase)`, con `ON DELETE RESTRICT` y `MATCH SIMPLE`, así que no se comprueba con `rol_id` nulo. Un `CHECK` exige `rol_id` nulo si y solo si `clase = 'desarrollador'`. La llave garantiza a la vez que el rol es de la misma empresa y de la misma clase que el usuario.
- **Historial de roles.** `roles_historial` (inmutable, como el de permisos) registra la creación, el cambio de nombre, cada permiso agregado o quitado, la eliminación y quién lo hizo.
- **Permisos efectivos.**
  - En la clase `desarrollador` son todos, como hoy.
  - En las demás son los permisos de `rol_permisos` del rol del usuario, filtrados por el catálogo y por el ámbito de la clase.
  - En la clase `dueno` se agregan además, siempre, `usuarios.gestionar` y `roles.administrar` (D12), aunque falte su fila.
  - En la clase `cliente` son exactamente los de ámbito `cliente` (D13).
  - Ya no hay ajustes por usuario (D14).
  - Se siguen calculando en cada petición desde la base; nunca se guardan en el token.

**Ámbito de los permisos del catálogo** (implementado en la fase 23). Cada entrada de `CATALOGO_PERMISOS` declara su `ambito`. Mientras sigan los ajustes individuales, `exclusivoDe` se conserva junto al ámbito, así que la fase 23 no cambia el comportamiento. El ámbito reemplaza a `exclusivoDe` cuando la fase 25 retira esos ajustes, y la fase 27 borra el campo (hecho, sección 5.11).

| Ámbito | Permisos | Quién lo puede tener |
|---|---|---|
| `plataforma` | `permisos.administrar` y los futuros de plataforma | Solo la clase `desarrollador`. Ningún rol de empresa lo puede guardar |
| `dueno` | `usuarios.gestionar` y un permiso nuevo `roles.administrar` | Solo el rol de clase `dueno` |
| `cliente` | `mis_pedidos.crear`, `mis_pedidos.ver` y `mis_pedidos.gestionar` | Solo el rol de clase `cliente` |
| `negocio` | Todos los demás, incluidos `reportes.ver`, `auditoria.ver` y `costos.ver` (D15) | Roles de clase `dueno` o `empleado` |

Un código nuevo solo se crea en el catálogo del código, con su ámbito. La interfaz muestra y guarda únicamente códigos que ya existen.

Reglas por clase de rol:

- **Dueño:**
  - se puede renombrar, y su clase sigue siendo `dueno`;
  - se pueden editar sus permisos de negocio;
  - `usuarios.gestionar` y `roles.administrar` no se pueden quitar: el servicio rechaza una lista sin ellos con 400 y el cálculo de permisos los agrega igual;
  - no se puede eliminar.
- **Cliente:**
  - solo se puede cambiar el nombre;
  - sus permisos son exactamente `mis_pedidos.*` y no se editan;
  - no se puede eliminar.
- **Empleado:** se crea, se edita y se elimina libremente, con permisos de ámbito `negocio`.

**Administración de roles** (solo el dueño, con `roles.administrar`):

- `GET /api/seguridad/roles`: los roles de la empresa con sus permisos y el número de usuarios activos e inactivos.
- `GET /api/seguridad/permisos/catalogo`: el catálogo con los ámbitos que el dueño puede asignar.
- `POST /api/seguridad/roles` (`{ nombre, clase: 'empleado', permisos }`).
- `PATCH /api/seguridad/roles/:id` (`{ nombre?, permisos?, versionEsperada }`). En el rol Cliente solo se acepta `nombre`. En el rol Dueño se aceptan `nombre` y `permisos`, siempre que conserve `usuarios.gestionar` y `roles.administrar`. `clase` nunca se acepta.
- `DELETE /api/seguridad/roles/:id`. Solo para roles de clase `empleado` sin usuarios asignados.
- La empresa siempre sale de la sesión. Un rol de otra empresa responde 404, igual que uno inexistente.
- Los permisos se validan en el servicio: cada código tiene que existir en el catálogo y su ámbito tiene que corresponder a la clase del rol. Si no, responde 400 con los códigos rechazados. `permisos.administrar` y cualquier permiso de ámbito `plataforma` siempre se rechazan.
- Editar los permisos de un rol reemplaza su lista completa bajo `SELECT … FOR UPDATE` del rol, con versión como en la fase 15 de pedidos (409 si cambió).

**Usuarios** (solo el dueño, con `usuarios.gestionar`, que deja de poder concederse a otros roles):

- Crear (`POST /api/seguridad/usuarios`) recibe `rolId` en lugar de `rol`. El servicio busca el rol en la empresa de la sesión. Si no existe o es de otra empresa, responde 400 «El rol no existe». La clase del usuario se toma del rol. Un rol de clase `cliente` exige dirección y crea su registro en `clientes`, como hoy.
- El registro público (fase 13) asigna siempre el único rol de clase `cliente` de la empresa resuelta, y nunca recibe `rolId` (D13).
- Editar (`PATCH /api/seguridad/usuarios/:id`) acepta `rolId`. Se conservan las reglas actuales:
  - un cliente no pasa a empleado ni al revés: el `rolId` nuevo tiene que ser de la misma clase;
  - nadie se quita a sí mismo la clase `dueno` ni se desactiva;
  - debe quedar al menos un dueño activo en la empresa, con el bloqueo de la fase 8.
- La respuesta y el perfil devuelven `rol: { id, nombre, clase }`.
- Las rutas de ajustes por usuario (`PUT /api/seguridad/usuarios/:id/permisos/:codigo` y `POST /api/seguridad/usuarios/:id/permisos/restablecer`) se retiran (D14). `GET /api/seguridad/usuarios/:id/permisos` queda como consulta de los permisos efectivos que vienen del rol. `GET /api/seguridad/usuarios/:id/permisos/historial` sigue mostrando el historial anterior, que se conserva como registro de solo lectura.
- Un usuario de clase `desarrollador` no aparece en los listados de la empresa, no se puede editar ni desactivar desde ella, y su teléfono no se puede reutilizar. Su alta queda para la plataforma (fases 15 y 16).
- Hasta entonces se crea con un script de plataforma (como `db:roles`), no por la API de la empresa.

**Valores por defecto y migración.**

1. La migración crea en cada empresa los roles actuales con los permisos de `PERMISOS_POR_ROL`, copiados como datos en el momento de la migración:
   - «Dueño» (clase `dueno`, protegido);
   - «Encargada», «Empacador» y «Distribuidor» (clase `empleado`);
   - «Cliente» (clase `cliente`, protegido).
2. Asigna `clase` y `rol_id` a cada usuario según su rol actual. La clase `desarrollador` queda con `rol_id` nulo y sus ajustes se descartan, porque hoy ya no tienen efecto: el desarrollador tiene todos los permisos.
3. `usuarios` no tiene triggers de inmutabilidad, así que el relleno con `UPDATE` está permitido. Se aplica con respaldo y con comparación de conteos por rol antes y después (sección 11).
4. **Roles derivados (D14).** Para cada usuario con filas en `usuario_permisos`, la migración calcula sus permisos efectivos actuales con las reglas de hoy (`calcularPermisosEfectivos`, copiadas como datos en la migración):
   - si coinciden con los del rol por defecto, queda en ese rol;
   - si no, los usuarios de la misma empresa y el mismo rol base con el mismo conjunto efectivo comparten un rol derivado de clase `empleado`. Se llama «<Rol> (personalizado N)», con N el menor número que deje el nombre único en la empresa, y su creación queda en `roles_historial` con origen de migración;
   - `usuario_permisos` se conserva intacta hasta la fase 27, y `usuario_permisos_historial` se conserva como registro de solo lectura.
5. **Verificación previa obligatoria.** Las reglas D12, D13 y D15 hacen imposible preservar algunas combinaciones que hoy se pueden dar. La migración corre primero una consulta de solo lectura y se detiene, sin cambiar nada, si encuentra alguno de estos casos:
   - un dueño con ajustes que cambien sus permisos efectivos, porque solo hay un rol Dueño y no se pueden crear derivados de clase `dueno`;
   - un cliente con ajustes, porque solo hay un rol Cliente y sus permisos son fijos. Hoy un permiso no exclusivo, como `productos.ver`, se puede conceder a un cliente;
   - un empleado con `usuarios.gestionar` concedido, que pasa a ser exclusivo de los dueños (D15).

   Cada caso se resuelve antes de migrar, con el dueño: retirar el ajuste o cambiar el rol del usuario. La migración no elige por él. Con el código actual, la consulta se puede ejecutar contra una copia de la base para conocer los casos antes de la fase 24 (implementada en la fase 23, sección 5.6).
6. La comparación posterior exige que cada usuario no desarrollador tenga exactamente los mismos permisos efectivos que antes de migrar.
7. Orden de expansión y contracción:
   - la columna `rol` se conserva mientras el código lee `clase` y `rol_id`;
   - después se quita en una migración aparte;
   - el token deja de llevar `rol`, o lo lleva solo como texto informativo, y el guard nunca lo usa.
8. Una empresa nueva (fase 15) recibe los mismos roles por defecto desde una plantilla versionada en el código.
9. **Permisos nuevos del catálogo** (confirmado):
   - la migración que agrega un permiso de ámbito `negocio` lo inserta en `rol_permisos` del rol Dueño de cada empresa, con origen de migración en `roles_historial`;
   - los demás roles no lo reciben;
   - después, el dueño lo puede quitar como cualquier otro permiso de negocio;
   - un permiso nuevo de ámbito `dueno`, `cliente` o `plataforma` no se inserta en ningún rol: se calcula por clase o queda fuera de las empresas;
   - una prueba de cada migración de catálogo comprueba que cada Dueño quedó con el permiso nuevo y ningún otro rol.

**Controles de seguridad.**

| Riesgo | Control |
|---|---|
| Un usuario usa un rol de otra empresa | La llave `(empresa_id, rol_id, clase) → roles(empresa_id, id, clase)` lo rechaza en la base. RLS con `FORCE` en `roles` y `rol_permisos` oculta los roles ajenos. El servicio busca el rol con `empresaExigida()` y responde 400 o 404 sin revelar el rol ajeno. La consulta de permisos efectivos une `roles` y `rol_permisos` por `empresa_id` además del id |
| Un dueño concede permisos reservados para la plataforma | El servicio rechaza códigos fuera del catálogo o de un ámbito que no corresponde a la clase. `calcularPermisosEfectivos` vuelve a filtrar al leer, así que una fila escrita a mano tampoco da el permiso. La clase `desarrollador` no existe en `roles`, y un trigger impide que el rol de aplicación ponga o quite esa clase en `usuarios` (solo el rol de migraciones o el de plataforma pueden). Opcionalmente, un `CHECK` sobre `rol_permisos.permiso` con los códigos de plataforma prohibidos |
| Borrar un rol deja usuarios sin autorización | `ON DELETE RESTRICT` desde `usuarios`, también con usuarios inactivos: el servicio responde 409 con el número de usuarios y pide reasignarlos primero. Los roles protegidos («Dueño» y «Cliente», D12 y D13) no se pueden borrar, y un trigger lo impide también en la base. `rol_id` es obligatorio fuera de la clase `desarrollador`. Borrar y asignar a la vez se serializa por el bloqueo de la llave foránea y por el `FOR UPDATE` del rol |
| Un cambio de rol o de permisos tarda en aplicarse | Los permisos no van en el token: el guard los calcula en cada petición desde la base, como hoy. El canal de tiempo real revalida la sesión en cada latido y se cierra si cambió. Los destinatarios push se calculan al enviar. La web recarga el perfil al recibir un 403 o al volver al primer plano. Un menú desactualizado no da acceso, porque la API decide |
| Un dueño se queda sin poder administrar | La clase `dueno` conserva siempre `usuarios.gestionar` y `roles.administrar` (D12): el servicio rechaza quitarlos y el cálculo de permisos los agrega igual. La regla del último dueño activo sigue por empresa |
| Un empleado obtiene permisos de dueño o de cliente | `usuarios.gestionar` y `roles.administrar` son de ámbito `dueno`, y `mis_pedidos.*` de ámbito `cliente` (D15). El servicio los rechaza en roles de empleado y el cálculo de permisos los filtra al leer |

**Pruebas necesarias.**

- **Aislamiento (A y B):**
  - listar, ver, editar y borrar roles de B con el dueño de A responde 404;
  - crear o editar un usuario de A con un `rolId` de B responde 400 sin datos de B;
  - un `INSERT` directo como `almacenity_app` con el rol de otra empresa lo rechaza la llave;
  - la huella de B no cambia.
- **Ámbitos:**
  - responden 400: un rol con `permisos.administrar`, `usuarios.gestionar` o `roles.administrar` en un rol de empleado, `mis_pedidos.*` en un empleado, un código inexistente o un código con otras mayúsculas;
  - se aceptan `reportes.ver`, `auditoria.ver` y `costos.ver` en un rol de empleado (D15);
  - una fila escrita a mano con un permiso reservado no da ese permiso.
- **Roles protegidos:**
  - renombrar el Dueño funciona y su clase sigue siendo `dueno`; enviar `clase` responde 400;
  - quitar `usuarios.gestionar` o `roles.administrar` del Dueño responde 400, y quitarle un permiso de negocio funciona;
  - editar los permisos o la clase del Cliente responde 400, y cambiar su nombre funciona;
  - borrar el Dueño o el Cliente responde 409, también con un `DELETE` directo como `almacenity_app`;
  - el registro público asigna el rol Cliente aunque haya otros roles con nombre parecido.
- **Eliminación:**
  - borrar un rol con usuarios activos o inactivos responde 409;
  - borrar a la vez que se asigna termina en un solo resultado coherente;
  - los roles protegidos no se pueden borrar.
- **Desarrollador:** no aparece ni se puede editar desde la empresa, no se puede asignar su clase, y el trigger rechaza cambiarla con el rol de aplicación.
- **Aplicación inmediata:**
  - tras quitar un permiso del rol, la siguiente petición con el mismo token responde 403;
  - tras cambiar el rol de un usuario, aplican los permisos nuevos;
  - el canal de tiempo real se cierra al revalidar.
- **Migración:**
  - cada usuario no desarrollador conserva exactamente sus permisos efectivos anteriores, incluidos los que venían de ajustes;
  - los usuarios con la misma combinación comparten un rol derivado y los nombres derivados no chocan con roles existentes;
  - la verificación previa detiene la migración sin cambios ante un dueño o un cliente con ajustes efectivos, o un empleado con `usuarios.gestionar`;
  - la migración es repetible en `_e2e` y la reversión está documentada.
- **Solo el dueño:** encargada, empacador, distribuidor y cliente reciben 403 en las rutas de roles y de usuarios, aunque la base tenga una fila manipulada.
- **Inventario de rutas:** las rutas nuevas entran en una suite `aislamiento-roles.e2e-spec.ts`.

**Fases afectadas** (sección 13):

- **23 a 27** son nuevas.
- **9e** queda como está: aisló los usuarios y permisos actuales, y sus reglas cambian en las fases 25 y 27. Los conflictos con lo implementado están en «Relación con la fase 9e».
- **11c** se simplifica cuando la empresa ya no toca desarrolladores, y deja de proteger los ajustes por usuario, que se retiran.
- **15 y 16** reciben el alta de desarrolladores y operadores.
- **D6** está aprobada (sección 10). Separa los privilegios del desarrollador dentro de su propia empresa del acceso a otras empresas, que solo tiene el soporte de plataforma, de forma temporal y aprobada por el dueño. Este diseño no da al soporte acceso a los roles ni a los usuarios de una empresa fuera de ese acceso.

**Relación con la fase 9e (implementada).** No hay conflicto de código: 9e solo filtra por empresa lo que hoy existe. Sí hay reglas de 9e que este diseño reemplaza:

- 9e conserva los ajustes por usuario que administra el desarrollador dentro de la empresa (`PUT …/permisos/:codigo`, `POST …/permisos/restablecer`) y los aísla por empresa. D14 los retira en las fases 25 y 27. Las pruebas de esas rutas en `aislamiento-seguridad.e2e-spec.ts` se reemplazan por las de roles, y el inventario de rutas se actualiza.
- 9e mantiene que un desarrollador de la empresa crea y asigna desarrolladores desde la API de usuarios, y que su conteo y su bloqueo son globales. Con este diseño, la API de la empresa no toca desarrolladores.
- 9e permite asignar cualquier rol del enum, incluido `dueno`, con `usuarios.gestionar`, que hoy un desarrollador puede conceder a cualquier rol. D15 lo reserva a los dueños, y la verificación previa de la migración detecta a quien lo tenga concedido.
- Las pruebas de 9e entran como desarrollador para administrar permisos. Las de la fase 25 entran como dueño.

### 5.6 Verificación previa de la migración de roles (fase 23, implementada)

`npm run roles:verificar` (`apps/api/prisma/verificar-roles.ts`, con la lógica en `verificacion-roles.ts`) revisa una base con el modelo actual y dice si la fase 24 puede migrarla conservando los permisos efectivos de cada usuario.

- **Solo lectura.**
  - La conexión sale únicamente de `DATABASE_URL_VERIFICACION`, que se define a mano para apuntar a la copia. Nunca usa `DATABASE_URL` ni `DATABASE_URL_MIGRACIONES`: sin esa variable termina con código 1.
  - La sesión abre con `default_transaction_read_only=on`, y la lectura corre en una transacción `REPEATABLE READ READ ONLY` que siempre termina en `ROLLBACK`.
  - Solo ejecuta `SELECT`. Postgres rechaza cualquier escritura o DDL en esa conexión (`25006`).
  - Lee `empresas`, `usuarios`, `usuario_permisos` y `usuario_permisos_historial` de todas las empresas, así que necesita un rol que salte RLS en la copia, como el de migraciones.
  - Desde la fase 27 la lógica del modelo anterior (el rol fijo, los ajustes y su cálculo) vive solo en `apps/api/prisma/modelo-anterior-roles.ts`, porque se retiró de los tipos compartidos. El comando sigue sirviendo para verificar una copia de una base que todavía no aplicó la fase 24.
- **Qué informa.** Un JSON con:
  - `baseDeDatos` (el nombre, para confirmar que es la copia);
  - `estado` («sin bloqueos» o «requiere resolución»);
  - `revisado` (conteos);
  - `bloqueos`, `rolesDerivados` y `avisos`.

  Cada caso trae solo `empresaId`, `usuarioId`, el rol actual, si está activo, sus ajustes, la diferencia frente al rol por defecto (códigos agregados y quitados) y la resolución esperada. Nunca imprime URLs, nombres, teléfonos, correos ni contraseñas. Un error de conexión muestra solo su código. El dueño encuentra al usuario por su id en la administración de usuarios.
- **Bloqueos** (código de salida 2). Los permisos efectivos se calculan con `calcularPermisosEfectivos`, igual que la API, incluidos los usuarios inactivos:
  - `dueno_con_ajustes`: un dueño cuyos ajustes cambian sus permisos efectivos (D12: un solo rol Dueño), también si perdió `usuarios.gestionar`;
  - `cliente_con_ajustes`: un cliente con cualquier ajuste, aunque no cambie nada (D13: permisos exactos `mis_pedidos.*`);
  - `empleado_con_permiso_de_dueno`: una encargada, un empacador o un distribuidor con un permiso de ámbito `dueno` (`usuarios.gestionar` o `roles.administrar`) en sus permisos efectivos (D15);
  - `rol_desconocido`: un usuario con ajustes y un rol que la migración no sabe tratar;
  - `ajuste_sin_historial` (agregado en la fase 27): un ajuste sin su acción en `usuario_permisos_historial`, que la migración de la fase 27 borraría sin registro (sección 5.11).
- **Sin bloqueo.**
  - `rolesDerivados`: los empleados cuyos ajustes cambian sus permisos, agrupados por empresa, rol base y conjunto efectivo, con los ids que compartirán cada rol derivado.
  - `avisos`:
    - `ajustes_sin_efecto_desarrollador`, que la fase 24 descarta porque el desarrollador tiene todos los permisos;
    - `permiso_desconocido`, para códigos fuera del catálogo que hoy no tienen efecto.
  - Los ajustes de empleados y dueños sin efecto no aparecen.
- **Códigos de salida:** 0 sin bloqueos, 2 requiere resolución, 1 error (sin variable o sin conexión).
- **Pruebas.**
  - `prisma/verificacion-roles.spec.ts` (14 pruebas) cubre la clasificación: el caso limpio, los ajustes sin efecto, cada clase de bloqueo (incluidos el cliente inactivo y cada rol de empleado), la agrupación de roles derivados, los avisos y que el resultado no tenga campos personales.
  - `test/verificacion-roles.e2e-spec.ts` (8 pruebas, solo contra una base `_e2e`) usa usuarios de A y B y comprueba:
    - el caso limpio y el código 0;
    - cada bloqueo con su empresa;
    - el rol derivado compartido y los avisos;
    - que la huella de `usuarios` y `usuario_permisos` no cambia, y que la conexión rechaza `UPDATE` y `CREATE TABLE`;
    - que el comando termina con código 2 sin imprimir la URL, la contraseña, nombres, teléfonos ni correos;
    - el código 1 sin variable o con una conexión fallida.
### 5.7 Ámbitos del catálogo y `roles.administrar` (fase 23, implementada)

Con esto la fase 23 queda completa. Todo vive en `packages/tipos/src/permisos.ts`, sin tablas ni rutas nuevas.

- **Ámbitos.** `AMBITOS_PERMISO` y el campo `ambito` en las 35 entradas del catálogo:

  | Ámbito | Permisos |
  |---|---|
  | `plataforma` | `permisos.administrar` |
  | `dueno` | `usuarios.gestionar` y `roles.administrar` |
  | `cliente` | `mis_pedidos.crear`, `mis_pedidos.ver` y `mis_pedidos.gestionar` |
  | `negocio` | Los otros 29, incluidos `reportes.ver`, `auditoria.ver` y `costos.ver` (D15) |

- **Clasificación.**
  - `ambitoDe(codigo)` devuelve el ámbito, o `null` si el código no existe; distingue mayúsculas.
  - `permisosDelAmbito(ambito)` devuelve los permisos de un ámbito.
  - `PERMISOS_OBLIGATORIOS_DUENO` es `usuarios.gestionar` y `roles.administrar` (D12).
  - `PERMISOS_ROL_CLIENTE` es exactamente `mis_pedidos.*` (D13).
  - `permisoAsignableAClase(codigo, clase)` usa las clases de rol de empresa (`CLASES_ROL_EMPRESA`: `dueno`, `empleado`, `cliente`):

    | Clase | Ámbitos que puede tener |
    |---|---|
    | `dueno` | `dueno` y `negocio` |
    | `empleado` | `negocio` |
    | `cliente` | `cliente` |

    Los permisos de plataforma no se pueden asignar a ninguna clase.
  - La fase 25 usará estas funciones; hoy solo las usan las pruebas y la verificación previa.
- **`roles.administrar`** («Administrar roles», grupo Usuarios, ámbito `dueno`).
  - Viene en los permisos por defecto del dueño, y el desarrollador lo tiene porque tiene todos.
  - Lleva `exclusivoDe: 'dueno'`, así que no se puede conceder con un ajuste individual a ningún otro rol.
  - Todavía no lo exige ninguna ruta; las rutas de roles llegan en la fase 25.
- **Sin cambio de comportamiento.**
  - Los ajustes individuales funcionan igual. En particular, `usuarios.gestionar` todavía se puede conceder a un empleado; D15 lo reserva desde la fase 25, y la verificación previa lo detecta antes de la fase 24.
  - El catálogo de la API (`GET /api/seguridad/permisos/catalogo`) agrega el campo `ambito` y la entrada `roles.administrar`.
  - El perfil del dueño y el del desarrollador incluyen `roles.administrar` entre sus permisos efectivos.
- **Verificación previa.** Detecta los permisos de dueño en empleados por su ámbito, ya no con una lista escrita a mano.
- **Pruebas.**
  - `apps/api/src/comun/permisos/ambitos-permisos.spec.ts` comprueba:
    - que cada entrada tiene un ámbito válido;
    - el reparto exacto por ámbito, sin repetidos ni faltantes;
    - `reportes.ver`, `auditoria.ver` y `costos.ver` asignables a empleados;
    - los códigos desconocidos o con otras mayúsculas;
    - la matriz de ámbito por clase;
    - los obligatorios del Dueño y los permisos exactos del Cliente;
    - `roles.administrar` en el catálogo, en el dueño y en el desarrollador, y no concedible a otros roles;
    - que los valores por defecto respetan los ámbitos y que `exclusivoDe` coincide con el ámbito;
    - que los ajustes actuales no cambian.
  - Se actualizaron las pruebas que comparan entradas exactas del catálogo (`permisos.spec.ts`, `permisos.service.spec.ts`, `permisos.e2e-spec.ts`).


**Cómo ejecutarla sobre una copia.**

1. Hacer la copia con el rol propietario, sin tocar la base original:
   - `createdb -T almacenity almacenity_verificacion_roles`, que exige que nadie esté conectado a `almacenity` mientras se copia;
   - o `pg_dump` de la base y restauración en una base nueva.
2. Desde la raíz, definir solo para ese comando la conexión a la copia y ejecutar:
   `DATABASE_URL_VERIFICACION='postgresql://<rol>:<clave>@127.0.0.1:5432/almacenity_verificacion_roles' npm run roles:verificar`.
   Conviene no dejar la variable en `.env`.
3. Confirmar que `baseDeDatos` es la copia y revisar `estado`. Si dice «requiere resolución», resolver cada bloqueo en la base real con el dueño, rehacer la copia y repetir hasta obtener código 0.
4. Borrar la copia (`dropdb almacenity_verificacion_roles`), porque contiene datos personales.

### 5.8 Esquema y migración de roles (fase 24, implementada)

Migración `20261207120000_roles_por_empresa`. La API y la web no cambian salvo en lo que se indica: la autorización sigue saliendo de `usuarios.rol` y de los ajustes individuales hasta la fase 25.

- **Esquema.**
  - Enums nuevos: `clase_usuario` [desarrollador | dueno | empleado | cliente] y `accion_rol` [creado | renombrado | permiso_agregado | permiso_quitado | eliminado].
  - `roles`: `empresa_id`, `nombre`, `clase`, `protegido`, `predeterminado`, `rol_origen`. Restricciones:
    - únicos `(empresa_id, id)`, `(empresa_id, id, clase)` y `(empresa_id, lower(nombre))`;
    - un solo rol de clase `dueno` y uno de clase `cliente` por empresa;
    - un solo rol predeterminado por `rol_origen`;
    - `CHECK` de que la clase no es `desarrollador`, de que `protegido` equivale a ser Dueño o Cliente, del origen y del nombre no vacío.
  - `rol_permisos`: `empresa_id`, `rol_id`, `permiso`, `asignado_por`. Único `(rol_id, permiso)`; llave `(empresa_id, rol_id) → roles(empresa_id, id)` con `ON DELETE CASCADE`.
  - `roles_historial`: `rol_id` sin llave, para sobrevivir al rol, y `nombre_rol`, `accion`, `permiso`, `realizado_por`, `por_plataforma` y `fecha`. Un `CHECK` exige un autor o `por_plataforma`.
  - `usuarios.clase` (con `DEFAULT 'empleado'`, solo para que Prisma no la exija al crear) y `usuarios.rol_id`.
    - Llave `usuarios_rol_id_fkey`: `(empresa_id, rol_id, clase) → roles(empresa_id, id, clase)`, `ON DELETE RESTRICT ON UPDATE RESTRICT`.
    - `CHECK usuarios_rol_segun_clase_check`: `rol_id` es nulo si y solo si la clase es `desarrollador`.
  - Las tres tablas tienen RLS con `ENABLE`, `FORCE` y la política `<tabla>_empresa`, igual que las de negocio.
  - Las llaves de autor (`rol_permisos.asignado_por` y `roles_historial.realizado_por`) quedan simples hacia `usuarios(id)` hasta la fase 16 (D6), como las de los permisos individuales.
- **Funciones y triggers.**
  - `es_rol_de_plataforma()`: verdadero para el rol de migraciones (BYPASSRLS) o un superusuario, falso para el rol de la API.
  - `roles_permisos_predeterminados()` y `roles_crear_predeterminados(empresa)`: la plantilla de los cinco roles con los permisos de `PERMISOS_POR_ROL` copiados como datos, y su historial con `por_plataforma`.
  - `empresas_crear_roles` (`AFTER INSERT ON empresas`): una empresa nueva nace con sus roles predeterminados.
  - `usuarios_clase_desde_rol` (transición hasta la fase 25): al insertar un usuario o cambiar su `rol`, deriva la clase y le asigna el rol predeterminado de su empresa. Si solo cambian otros datos, conserva su rol, también un rol derivado.
  - `usuarios_proteger_desarrollador`: el rol de la API no puede crear un usuario de clase `desarrollador` ni poner o quitar esa clase (`42501 usuarios_clase_desarrollador`). Sí puede editar otros datos de un desarrollador, como el nombre o si está activo.
  - `roles_proteger`: fuera de la plataforma, un rol solo cambia de nombre, y Dueño y Cliente no se borran (`roles_protegido`).
  - `rol_permisos_validar`: aplica los ámbitos de D12, D13 y D15 también en la base (`rol_permisos_ambito`):
    - nunca `permisos.administrar`;
    - `usuarios.gestionar` y `roles.administrar` solo en el Dueño;
    - `mis_pedidos.*` solo en el Cliente, y el Cliente solo con esos.
    Además, fuera de la plataforma (`rol_permisos_protegido`, `rol_permisos_inmutable`):
    - el Cliente no gana ni pierde permisos;
    - el Dueño no pierde `usuarios.gestionar` ni `roles.administrar`;
    - las filas no se actualizan, se reemplazan.
  - `roles_historial_inmutable` reutiliza `historial_pagos_inmutable()`: nadie modifica ni borra el historial.
- **Datos.**
  - Cada empresa existente recibe «Dueño», «Encargada», «Empacador», «Distribuidor» y «Cliente».
  - Cada usuario recibe su clase y el rol predeterminado de su rol actual; los desarrolladores quedan con `rol_id` nulo.
  - Los empleados cuyos ajustes cambian sus permisos efectivos, incluidos los inactivos, se agrupan por empresa, rol base y conjunto efectivo en roles derivados «<Rol> (personalizado N)», numerados por empresa y rol.
  - `usuario_permisos` y `usuario_permisos_historial` no cambian (D14: se retiran en la fase 27).
- **Verificación dentro de la migración.**
  - Antes de cualquier cambio persistente, la migración crea tablas temporales con el catálogo y los permisos por defecto, calcula los permisos efectivos con la misma regla que `calcularPermisosEfectivos` y busca los bloqueos de la fase 23: un dueño con ajustes efectivos, un cliente con cualquier ajuste o un empleado con un permiso de ámbito `dueno`.
  - Si hay alguno, se detiene con `23514 migracion_roles_requiere_resolucion`, el número de casos por tipo y hasta 50 pares «empresa N usuario M (tipo)», sin datos personales, y no crea ni modifica nada.
- **Cambio adelantado en la API.**
  - Como el trigger impide al rol de la API tocar la clase `desarrollador`, `SeguridadService` responde 403 «El rol desarrollador se asigna y se retira desde la plataforma, no desde una empresa» al crear un desarrollador o al cambiar el rol de un usuario hacia o desde desarrollador. Antes, eso lo podía hacer un desarrollador.
  - Editar otros datos de un desarrollador sigue igual, y también la regla del último desarrollador activo al desactivarlo.
  - La semilla se conecta con `DATABASE_URL_MIGRACIONES` cuando existe, porque crea el desarrollador de la semilla.
- **Pruebas.**
  - `test/migracion-roles-por-empresa.e2e-spec.ts` (8). Reconstruye el estado anterior dentro de una transacción revertida y comprueba:
    - que la verificación es lo primero que ejecuta el SQL;
    - que el catálogo copiado coincide con el del código;
    - los roles predeterminados con sus permisos en dos empresas;
    - que cada usuario conserva exactamente sus permisos efectivos, que los roles derivados se agrupan y numeran por empresa, y que los ajustes y su historial no cambian;
    - que cada tipo de bloqueo detiene la migración sin crear tablas ni cambiar usuarios, igual que la verificación de la fase 23.
  - `test/roles-empresa.e2e-spec.ts` (14) comprueba, sobre la base migrada:
    - las llaves hacia roles de otra empresa o de otra clase;
    - el `CHECK` del desarrollador, los nombres repetidos y el único Dueño y Cliente;
    - la protección de la clase `desarrollador` frente al rol de la API;
    - el renombre y el borrado de roles protegidos y de empleado, con usuarios inactivos;
    - los ámbitos de `rol_permisos`, incluidos `reportes.ver`, `auditoria.ver` y `costos.ver` en empleados;
    - el historial inmutable;
    - RLS en las tres tablas, con y sin contexto;
    - la empresa nueva y el trigger de transición.
  - Se actualizaron:
    - las pruebas del desarrollador en `permisos.e2e-spec.ts`, `bloqueos-empresa.e2e-spec.ts` y `seguridad.service.usuarios.spec.ts`;
    - los inventarios de llaves de `aislamiento-restricciones` y `aislamiento-usuarios-negocio`;
    - la limpieza de la empresa B.
- **Límites.**
  - Entre las fases 24 y 25, la autorización sigue en `usuarios.rol` y en los ajustes. Un ajuste hecho en ese intervalo no actualiza los roles, así que la fase 25 debe volver a derivar los roles antes de cambiar la fuente de los permisos, con la misma verificación previa.
  - Las reglas de ámbito de la base copian los códigos reservados del catálogo actual. Un permiso reservado nuevo exige una migración que actualice `rol_permisos_validar`.

**Despliegue en una base persistente.**

1. Respaldar la base.
2. Verificar una copia de la base real con `npm run roles:verificar` (sección 5.6) y resolver con el dueño cada bloqueo hasta obtener código 0.
3. Ejecutar `npm run db:deploy`.
4. Si la migración se detiene por bloqueos, no quedó ningún cambio de esta migración. Prisma la marca como fallida, así que hay que resolver los casos, ejecutar `npx prisma migrate resolve --rolled-back 20261207120000_roles_por_empresa` desde `apps/api` y volver a desplegar.
5. Comprobar:
   - que cada usuario no desarrollador tiene `rol_id`;
   - que hay cinco roles predeterminados por empresa;
   - que los roles derivados son los que anunció la verificación.

### 5.9 API de roles y corte de la autorización (fase 25, implementada)

- **Migración `20261208120000_roles_corte`.**
  - Primero repite, sin cambiar nada, la verificación de bloqueos con el rol antiguo y los ajustes vigentes. Se detiene con `23514 migracion_roles_requiere_resolucion` ante:
    - un cliente con ajustes;
    - un dueño o un cliente cuyos permisos efectivos ya no coinciden con su rol protegido (`rol_protegido_distinto`);
    - un empleado con un permiso de ámbito `dueno`.
  - Después vuelve a calcular los permisos efectivos de cada usuario y los compara con los de su rol actual. Así cubre los ajustes hechos entre las fases 24 y 25, y también los usuarios que salieron de un rol derivado.
  - Cada empleado que no coincide pasa al rol de su empresa con su mismo rol base y exactamente el mismo conjunto de permisos (primero el predeterminado y después el de menor id). Si no hay ninguno, se crea un rol derivado «<Rol> (personalizado N)», con N siguiente al mayor de la empresa, y su historial queda con `por_plataforma`.
  - Al final retira el trigger `usuarios_clase_desde_rol` y su función.
  - El archivo se ejecuta como un solo lote, que Postgres aplica en una sola transacción implícita. Además, la verificación va antes de cualquier cambio.
- **Autorización.**
  - El guard y la sesión leen los permisos de `rol_permisos` del rol del usuario, dentro de la empresa del token:
    - `PrismaService.enEmpresaDeSesion(empresaId, op)` abre una transacción con `app.empresa_id` fijado, porque `roles` y `rol_permisos` tienen RLS;
    - la consulta filtra el usuario y el rol por esa misma empresa.
  - `calcularPermisosDeRol(clase, permisos)`:
    - en la clase `desarrollador` devuelve todos los permisos (*desde D156, solo los de ámbito `plataforma`*);
    - en las demás, solo los asignables a su clase;
    - al Dueño le agrega siempre `usuarios.gestionar` y `roles.administrar`;
    - descarta los códigos desconocidos o reservados aunque estén guardados.
  - Los permisos no van en el token, así que un cambio de rol o de permisos aplica en la siguiente petición autenticada.
  - Push, la custodia de excepciones y los candidatos a repartidor también calculan los permisos desde el rol.
  - El perfil y las respuestas de usuarios agregan `clase` y `rolAsignado: { id, nombre, clase }`.
- **Rutas de roles** (`@Permiso('roles.administrar')`; crear, editar y eliminar exigen además la clase `dueno` (D15), con 403 «Solo el dueño de la empresa puede administrar roles y usuarios»; la regla vive en `apps/api/src/seguridad/administracion.ts`. Un cambio posterior a la fase 27 también admitía al desarrollador; esa discrepancia con D15 ya se corrigió, sección 5.10):
  - `GET /api/seguridad/roles` y `GET /api/seguridad/roles/:id`: los permisos de cada rol, los usuarios activos e inactivos y la versión (`actualizado_en`).
  - `POST /api/seguridad/roles` (`{ nombre, permisos }`): siempre clase `empleado`.
  - `PATCH /api/seguridad/roles/:id` (`{ nombre?, permisos?, versionEsperada }`): 409 con la versión actual si cambió; una edición idéntica responde 200 sin historial.
  - `DELETE /api/seguridad/roles/:id`: 204. Responde 409 si el rol es protegido o tiene usuarios asignados, activos o inactivos.
  - Validaciones de nombres y permisos:
    - los nombres se normalizan, miden de 1 a 40 caracteres y son únicos sin distinguir mayúsculas (409), bajo un bloqueo asesor por empresa;
    - los permisos se validan con el catálogo y `permisoAsignableAClase` (400 con los códigos rechazados);
    - el Dueño conserva `usuarios.gestionar` y `roles.administrar`;
    - el Cliente no acepta `permisos`;
    - `clase` nunca se acepta.
  - Cada cambio queda en `roles_historial` con su autor.
  - Un rol de otra empresa responde 404.
- **Usuarios.**
  - `POST` y `PATCH /api/seguridad/usuarios` aceptan `rolId`, o el `rol` antiguo, que asigna el rol predeterminado de ese origen mientras la web no cambie (fase 26). No aceptan los dos a la vez.
  - Solo la clase `dueno` crea usuarios y asigna roles (D15), siempre en la empresa del token y con su id como autor en `roles_historial` y `rol_permisos`. El desarrollador recibe el mismo 403, también al intentar asignar un rol a otro desarrollador o a sí mismo; conserva el resto de sus capacidades, como editar o desactivar usuarios sin cambiar su rol y la consulta de permisos.
  - Ningún actor cambia el `rolId` de un usuario de clase `desarrollador`, tampoco el propio: 403 «El rol de un desarrollador no se asigna ni se cambia desde una empresa», antes de buscar el rol y sin llegar al trigger. La clase `desarrollador` sigue sin poder crearse ni asignarse desde una empresa.
  - Un rol de otra empresa, o uno borrado mientras se asigna, responde 400 «El rol no existe».
  - La clase se toma del rol y se conservan las reglas:
    - un cliente no pasa a empleado ni al revés;
    - nadie se quita la clase `dueno`;
    - debe quedar al menos un dueño activo.
  - La columna `rol` se sigue escribiendo como dato heredado hasta la fase 27: el origen del rol, o el anterior del usuario si es un rol nuevo sin origen. No interviene en la autorización.
  - El registro público asigna el rol Cliente de la empresa.
- **Desarrollador.** La API de la empresa no lo crea, no le asigna ni le quita esa clase (403) y no lo deja crear usuarios. Conserva todos los permisos, la lectura de roles, permisos e historial, y la edición de otros datos de usuarios. *Reemplazado por D156: solo conserva `permisos.administrar`, con el catálogo y la consulta de permisos e historial de un usuario; ya no lee roles ni lista o edita usuarios (sección 8.29 de `autenticacion-centralizada.md`).*
- **Rutas retiradas.**
  - Se retiran `PUT /api/seguridad/usuarios/:id/permisos/:codigo` y `POST /api/seguridad/usuarios/:id/permisos/restablecer`.
  - `GET …/permisos` devuelve los permisos del rol, con `ajustes: []`.
  - `GET …/permisos/historial` sigue como registro de solo lectura.
  - Las tres rutas que quedan aceptan `permisos.administrar` o `roles.administrar`.
  - Las tablas `usuario_permisos` y `usuario_permisos_historial` se conservan hasta la fase 27.
- **Pruebas.**
  - `aislamiento-roles` (10) cubre las cinco rutas de roles con A y B:
    - listar, ver, editar y borrar roles de B responde 404;
    - crear con `empresaId` en el cuerpo responde 400;
    - asignar el rol de B a un usuario de A, al crearlo o al editarlo, responde 400;
    - la huella de B no cambia.
  - `roles-administracion` (23) comprueba:
    - los predeterminados;
    - los ámbitos, con `reportes.ver`, `auditoria.ver` y `costos.ver` aceptados en empleados;
    - los nombres repetidos y la versión;
    - las reglas del Dueño y del Cliente, y la eliminación impedida con usuarios activos o inactivos;
    - que solo el dueño administra;
    - que el desarrollador no se crea ni se asigna;
    - la aplicación inmediata al editar el rol o cambiar el rol de un usuario con el mismo token;
    - que un permiso reservado escrito a mano no se acepta.
  - `migracion-roles-corte` (5) cubre:
    - la nueva derivación con reutilización de roles existentes;
    - el regreso al predeterminado y el cambio de rol entre fases;
    - la conservación exacta de permisos efectivos;
    - el retiro del trigger;
    - los tres bloqueos sin cambios.
  - Se actualizaron:
    - `aislamiento-seguridad`, `permisos`, `acceso-por-rol`, `registro`, `bloqueos-empresa`, `aislamiento-usuarios-relacion`, `roles-empresa` y `migracion-roles-por-empresa`, sin las rutas retiradas;
    - las specs unitarias de seguridad, permisos, push, excepciones, guards y tiempo real.
  - Las pruebas que siembran usuarios con Prisma usan un adaptador del cliente propietario (`test/propietario.ts`):
    - asigna la clase y el rol predeterminado a partir del rol, como hacía el trigger retirado;
    - convierte los ajustes de los fixtures en un rol de prueba «Prueba usuario N» con esos permisos efectivos;
    - en un dueño de prueba, ese rol es de empleado y conserva solo los permisos de negocio;
    - en un cliente, falla, porque el rol Cliente tiene permisos fijos.
- **Límites.**
  - La pantalla web de ajustes individuales llama a rutas retiradas y queda sin función hasta la fase 26. La creación y edición de usuarios en la web sigue funcionando con el `rol` antiguo.
  - Cada petición autenticada abre una transacción corta para leer los permisos con RLS.
  - Antes de desplegar en una base persistente: respaldar, verificar una copia con `npm run roles:verificar` (sección 5.6), resolver los bloqueos y ejecutar `npm run db:deploy`. Si la migración se detiene, no deja cambios: resolver los casos, ejecutar `npx prisma migrate resolve --rolled-back 20261208120000_roles_corte` desde `apps/api` y volver a desplegar.

### 5.10 Interfaz web de roles (fase 26, implementada)

- **Rutas.** `/usuarios/roles`, `/usuarios/roles/nuevo` y `/usuarios/roles/:id` cuelgan de la sección Usuarios. El design system no define un ícono propio para roles, así que reutilizan el de Usuarios.
  - Exigen `roles.administrar` y la clase `dueno`. `RequisitoAcceso.soloClase` aplica esa restricción, con la `clase` que el perfil ya devolvía.
  - `/usuarios/nuevo` también exige la clase `dueno`.
  - En la lista de usuarios, «Nuevo usuario» y «Administrar roles» solo aparecen para el dueño.
- **Discrepancia de implementación con la API (corregida).** La política está aprobada: D15 reserva a los dueños administrar usuarios y roles. La web la cumple, porque limita a la clase `dueno` `/usuarios/roles`, `/usuarios/roles/nuevo`, `/usuarios/roles/:id` y `/usuarios/nuevo`, los botones «Nuevo usuario» y «Administrar roles» y el rol editable de un usuario. Un cambio posterior a la fase 27 hizo que la API también permitiera a la clase `desarrollador` crear, editar y eliminar roles, crear usuarios y asignarles rol. La corrección limita `administracion.ts` a la clase `dueno`, así que la API ya coincide con la web y con D15 (sección 5.9). Permitir esa administración al desarrollador sería un cambio de política y requeriría revisar D15.
- **Roles.**
  - La lista muestra la clase, los permisos, los usuarios activos e inactivos y si el rol está protegido.
  - El formulario agrupa los permisos por el grupo del catálogo y solo ofrece los asignables a la clase del rol (`permisoAsignableAClase`), con estas reglas:
    - Empleado: solo permisos de negocio, incluidos `reportes.ver`, `auditoria.ver` y `costos.ver`, con un aviso de los reservados.
    - Dueño: `usuarios.gestionar` y `roles.administrar` aparecen marcados y bloqueados, y siempre se envían.
    - Cliente: los tres `mis_pedidos.*` aparecen bloqueados y solo se envía el nombre.
  - Los permisos se envían en el orden del catálogo.
  - Eliminar pide confirmación y no se ofrece para Dueño, Cliente ni roles con usuarios asignados, aunque estén inactivos.
- **Usuarios.** Crear y editar asignan `rolId` con los roles reales de la empresa, agrupados por clase.
  - Al crear, la dirección se pide cuando el rol es de clase `cliente`.
  - Al editar solo se ofrecen roles de dueño y de empleado.
  - El rol de un cliente o de un desarrollador, y el que ve quien no es dueño, aparece de solo lectura.
  - La lista muestra el nombre del rol asignado.
- **Errores.** Ninguno descarta lo que se estaba editando.
  - Un 409 de versión permite guardar sobre la versión nueva o descartar y recargar.
  - Un 409 de nombre repetido o un 400 muestran el mensaje.
  - Un 404 al cargar o al guardar explica que el rol no existe en la empresa.
  - Un 400 «El rol no existe» al asignar vuelve a consultar los roles.
- **Ajustes individuales.** La web nunca tuvo pantalla ni llamadas a sus rutas, así que no hubo nada que retirar. La consulta de permisos y su historial siguen disponibles en la API.
- **Pruebas.**
  - Nuevas: `api/roles.test.ts`, `paginas/roles/PaginaRoles.test.tsx` y `PaginaRol.test.tsx`.
  - Actualizadas: las pruebas de las tres páginas de usuarios y `RutaProtegida.test.tsx`.
  - La sesión conserva la `clase` al actualizar el usuario en memoria.
- **Sin revisión visual.** No se revisaron las pantallas en celular, tableta ni escritorio.

### 5.11 Contracción: rol fijo y ajustes individuales retirados (fase 27, implementada)

- **Migración `20261209120000_roles_contraccion`.**
  - **Verificación previa.** Antes de cualquier cambio comprueba que cada fila de `usuario_permisos` tenga su acción (`conceder` o `quitar`) en `usuario_permisos_historial`. Si alguna no la tiene, se detiene con `23514 migracion_ajustes_sin_historial`, el número de casos y hasta 50 «empresa N usuario M permiso P», sin datos personales, y no cambia nada. Decidir si esos ajustes se registran en el historial o se aceptan sin registro es del dueño: la migración no elige.
  - Borra la tabla `usuario_permisos` y el tipo `tipo_permiso_usuario` (D14). Desde la fase 25 esas filas no daban ningún permiso.
  - Borra la columna `usuarios.rol` y el enum `rol`. Recrea `usuarios_proteger_desarrollador` sobre `clase` y `rol_id`, porque antes también vigilaba `rol`.
  - `roles.rol_origen` pasa a texto con los mismos valores. Un `CHECK` admite solo `dueno`, `encargada`, `empacador`, `distribuidor` y `cliente`, y lo exige en los roles predeterminados. `roles_permisos_predeterminados()` y `roles_crear_predeterminados()` se recrean sin el enum, con la misma plantilla (`PERMISOS_ROL_PREDETERMINADO`).
  - `usuario_permisos_historial` queda de solo lectura: el trigger `usuario_permisos_historial_solo_lectura` rechaza `UPDATE` y `DELETE` siempre, `INSERT` fuera de la plataforma y `TRUNCATE` (`42501 usuario_permisos_historial_inmutable`). La migración no toca sus filas.
- **SQL de reconstrucción del esquema anterior.** `apps/api/prisma/reversiones/20261209120000_roles_contraccion.sql` recrea el esquema de la fase 25: la columna `rol` (deducida del origen del rol de empresa y, en un rol sin origen, de la clase, con empacador para los empleados), la tabla vacía `usuario_permisos`, el enum en `rol_origen` y las funciones anteriores.
  - Los ajustes borrados no vuelven; su historial sigue intacto.
  - Las pruebas de las migraciones anteriores lo usan, dentro de una transacción revertida, para reconstruir el estado previo, así que queda probado en cada corrida.
  - No es una reversión de Prisma: no cambia `_prisma_migrations`, y la migración seguiría registrada como aplicada. Tampoco trae `BEGIN` ni `COMMIT`.
  - Por eso no se usa para deshacer la migración en una base persistente: allí se restaura el respaldo o se publica una migración compensatoria, que podría partir de este archivo (ver el procedimiento de despliegue).
- **Tipos compartidos.**
  - Se retiran `Rol`, `ROLES`, `PERMISOS_POR_ROL`, `calcularPermisosEfectivos`, `permisoConcedibleA`, `exclusivoDe`, los tipos de ajustes (`TipoPermisoUsuario`, `AjustePermisoUsuario`, `AjustePermisoDetalle`, `EstadoPermisoUsuario`, `SolicitudCambiarPermiso`) y `rolesPorDefecto`.
  - La plantilla de los roles predeterminados queda como `ROLES_PREDETERMINADOS` y `PERMISOS_ROL_PREDETERMINADO`, sin desarrollador.
  - `UsuarioSesion` es `{ id, nombre, clase }`; `PerfilUsuario` agrega `permisos` y `rolAsignado`; `CargaToken` ya no lleva `rol`.
- **API.**
  - El token se firma sin `rol`. Un token anterior que todavía lo traiga se acepta, pero ese dato se ignora.
  - El inicio de sesión y el registro devuelven `usuario: { id, nombre, clase }`. Las respuestas de usuarios y el perfil ya no traen `rol`.
  - `POST /usuarios` exige `rolId`, y `PATCH /usuarios/:id` solo acepta `rolId`. El `rol` antiguo responde 400 «La propiedad rol no está permitida».
  - `GET /usuarios` filtra por `rolId`, el rol asignado actual. `?rol=` responde 400.
  - `GET /usuarios/:id/permisos` devuelve `{ usuarioId, clase, rolAsignado, efectivos }`, sin `ajustes` ni `porDefecto`. El catálogo devuelve `{ codigo, nombre, grupo, ambito }`.
  - `GET /usuarios/:id/permisos/historial` sigue igual, como registro de solo lectura.
  - Las reglas que miraban el rol fijo miran la clase: quién puede editar a un desarrollador y si un teléfono es de un cliente al registrar clientes. Se retiró el 403 «El rol desarrollador se asigna y se retira desde la plataforma»: ya no hay forma de pedir esa clase desde la empresa, y la base la sigue protegiendo.
- **Web.**
  - El encabezado, el menú lateral y la página de inicio muestran el nombre del rol asignado (`nombreDelRol`), o el de la clase si no hay rol de empresa, como en el desarrollador.
  - El filtro de usuarios lista los roles de la empresa agrupados por clase, incluidos los nuevos, y consulta por `rolId` (`?rolId=` en la URL).
  - Las secciones y rutas usan `soloClase`; `soloRol` se retiró. `enBarra` prioriza por clase (`empleado`, `dueno`, `desarrollador`), así que un rol de empleado personalizado con muchas secciones recibe las de uso diario en la barra.
- **Pruebas.**
  - `migracion-roles-contraccion` (7): el orden de la verificación; el esquema sin `rol`, sin `usuario_permisos` ni sus tipos; la plantilla y una empresa nueva; el historial de solo lectura con el rol de migraciones y con el de la API; la migración sobre el estado de la fase 25, que conserva el historial y los permisos efectivos de cada usuario; la detención sin cambios; y la reversión.
  - `roles-empresa`, `usuarios`, `permisos`, `aislamiento-seguridad`, `bloqueos-empresa`, `registro`, `seguridad`, `perfil-propio`, `contexto-empresa` y las suites que crean usuarios de prueba se actualizaron a `rolId` y a la clase. `usuarios` comprueba el filtro con un rol nuevo, que sigue al rol asignado y no al anterior, y el 400 del filtro antiguo.
  - `test/propietario.ts` ya no intercepta `rol` ni `usuario_permisos`. `asignacionDeRol(rol, empresa)` da la clase y el rol predeterminado, y `ajustarPermisosDePrueba` da al usuario un rol propio «Prueba usuario N» con el cambio pedido, igual que hacía el adaptador.
  - Las pruebas de las migraciones de las fases 2b, 6c, 24 y 25 aplican primero la reversión de la fase 27. `verificacion-roles` corre sobre un esquema temporal con el modelo anterior y prueba el bloqueo nuevo.
  - Web: el filtro por `rolId` y por roles nuevos, el nombre del rol en el encabezado, la página de inicio y la lista, y la prioridad de la barra para un rol personalizado.
- **Despliegue en una base persistente: ventana de mantenimiento coordinada.** No hay un orden que funcione con la API encendida:
  - la API anterior (`8483b7a`) escribe `usuarios.rol` al crear usuarios y al registrar clientes, y su cliente de Prisma pide esa columna en cada lectura completa de un usuario, incluido el inicio de sesión; con el esquema nuevo falla;
  - la API nueva (`b3231b6`) no escribe `rol`, que en el esquema anterior es obligatorio y no tiene valor por defecto; con el esquema anterior no puede crear usuarios ni registrar clientes.

  Por eso la API se detiene antes de la migración y solo vuelve a iniciarse cuando el código y el esquema coinciden.

  1. **Antes de la ventana.**
     - Verificar una copia reciente de la base con `npm run roles:verificar` y resolver con el dueño cada bloqueo, también `ajuste_sin_historial`, hasta obtener código 0.
     - Preparar el código nuevo (`b3231b6`) de la API y la web, ya compilado, sin instalarlo todavía.
     - Tener a mano el código anterior (`8483b7a`) para poder volver a él.
  2. **Detener la API.** Detener todas las instancias de la API anterior; mientras tanto, la web no puede iniciar sesión ni hacer pedidos. Comprobar que ninguna instancia siga conectada a la base.
  3. **Respaldar la base** con la API ya detenida, para que el respaldo sea consistente. Es la única forma de volver atrás una vez aplicada la migración (caso B), así que hay que comprobar que se puede restaurar, no solo leer.
     - Comando: `pg_dump --format=custom --file=fase27-antes.dump "$DATABASE_URL_MIGRACIONES"`.
       - Se ejecuta con el rol de migraciones porque tiene `BYPASSRLS`. Con el rol de la API, `pg_dump` falla: no tiene acceso a `_prisma_migrations` ni puede leer sin RLS.
       - Si la URL trae parámetros que solo entiende Prisma, como `?schema=public`, se quitan para `pg_dump` y `pg_restore`.
       - El respaldo no incluye los roles, que son del servidor. Al restaurar en el mismo servidor ya existen; en otro servidor se crean antes con `npm run db:roles`.
     - Comprobar el respaldo restaurándolo en una base de prueba del mismo servidor, con `pg_restore --dbname=<base de prueba>` como administrador, y borrarla después.
  4. **Instalar el código nuevo sin iniciar la API.** `npm run db:deploy` toma las migraciones del código instalado, así que el código nuevo debe estar en su lugar antes de migrar. Instalar también la web nueva, que ya envía `rolId` y lee `clase` y `rolAsignado`.
  5. **Aplicar la migración** con `npm run db:deploy`, que usa `DATABASE_URL_MIGRACIONES`.
  6. **Ajustar los privilegios** con `npm run db:roles`, solo si el `npm run db:deploy` del paso 5 terminó correctamente. Si falló, no se ejecuta: se sigue el caso A.
     - Usa `DATABASE_URL_ADMIN`, `DATABASE_URL_MIGRACIONES` y `DATABASE_URL`, que deben apuntar a la misma base (sección 7.2).
     - Es idempotente: vuelve a dejar al rol de la API sin privilegios sobre `_prisma_migrations` y solo con `SELECT` sobre `empresas`, y reasigna los propietarios de los objetos.
     - Si falla, la API sigue detenida. La migración ya está aplicada y el esquema es el correcto, así que no se revierte por eso. Se corrige la causa (variables, credenciales o conexión) y se repite el comando hasta que termine bien.
     - Si no se puede corregir dentro de la ventana, seguir el caso B para volver a la versión anterior.
  7. **Comprobar el estado** con `npx prisma migrate status` desde `apps/api`: debe indicar que no hay migraciones pendientes ni fallidas.
  8. **Iniciar la API nueva**, solo después de que los pasos 5 a 7 hayan terminado bien. Comprobar el inicio de sesión de un dueño y de un empleado, el perfil y el listado de usuarios con el filtro por rol. Después, cerrar la ventana. Los clientes de la PWA que tengan abierta la versión anterior la reemplazan al recargar.

  **Comportamiento comprobado de Prisma.** Se probó con Prisma 7.10 y PostgreSQL 17, en una base desechable, con una migración que creaba una tabla, una columna, un tipo y una fila antes de un error intencional. El 27 de noviembre de 2026 se observó lo siguiente:
  - `prisma migrate deploy` ejecuta el archivo en una sola transacción. Ante el error no queda ningún cambio de ese archivo, y Prisma registra la migración como fallida: `finished_at` nulo y el error en `logs`.
  - Con una migración fallida, `migrate deploy` se detiene con `P3009` y `migrate status` la informa como fallida.
  - `migrate resolve --rolled-back` marca la fila fallida como revertida. El siguiente `migrate deploy` vuelve a ejecutar el archivo completo y agrega otra fila.
  - Sobre una migración ya aplicada, `migrate resolve --rolled-back` responde «marked as rolled back», pero la fila aplicada no cambia y `migrate status` sigue diciendo que el esquema está al día. No deshace nada.
  - Si se instala el código anterior, que no tiene el directorio de la migración, `migrate status` y `migrate deploy` no avisan de esa migración aplicada.
  - Restaurar un respaldo tomado antes de migrar devuelve también `_prisma_migrations` a su estado anterior. La migración vuelve a figurar como pendiente y los datos borrados reaparecen.

  **Respaldo y privilegios comprobados.** El 27 de noviembre de 2026, en un PostgreSQL 17 desechable, se tomó como origen una base con el esquema de `8483b7a`, `npm run db:roles`, `db:deploy` y `npm run db:roles`. Se respaldó con el comando del paso 3 y se compararon los privilegios efectivos del rol de la API, los propietarios, RLS y las políticas, las secuencias y los privilegios por omisión:
  - **`pg_restore --create`, reemplazando la base:** sin diferencias.
  - **Base nueva sin `npm run db:roles`:** el esquema, las tablas, las secuencias, las políticas y los privilegios por omisión quedan iguales. La base queda con el administrador como propietario, y `PUBLIC` con `CONNECT` y `TEMP`. La API anterior funciona, pero sin el aislamiento de la sección 7.2.
  - **Base nueva tras `npm run db:roles`:** sin diferencias.
  - **En los tres casos:**
    - el rol de la API tiene `SELECT`, `INSERT`, `UPDATE` y `DELETE` sobre las tablas de negocio y de relación, solo `SELECT` sobre `empresas` y nada sobre `_prisma_migrations`;
    - el rol de migraciones es propietario del esquema y de sus objetos, y `npx prisma migrate status` de `8483b7a` informa el esquema al día;
    - los roles, con sus atributos (`BYPASSRLS` del rol de migraciones y superusuario del administrador), son del servidor y no cambian al restaurar.

  **Caso A: la migración falla en el paso 5.** Queda registrada como fallida y no cambió el esquema.
  - La API sigue detenida y no se ejecuta `npm run db:roles`.
  - Confirmar en la base que el esquema no cambió: `usuarios.rol` y la tabla `usuario_permisos` existen, y el historial de permisos no tiene el trigger `usuario_permisos_historial_solo_lectura`.
  - Confirmar con `npx prisma migrate status`, desde `apps/api`, que la migración figura como fallida.
  - Registrarla como revertida con `npx prisma migrate resolve --rolled-back 20261209120000_roles_contraccion`, desde `apps/api`. Este paso solo es correcto porque la base quedó sin cambios.
  - Elegir una de dos salidas:
    - **Reintentar en la misma ventana:** si el error es `migracion_ajustes_sin_historial`, el detalle lista empresa, usuario y permiso. El dueño decide cómo resolver cada caso; luego se repiten los pasos 5 a 8. `npm run db:roles` (paso 6) solo se ejecuta si ese nuevo `db:deploy` termina bien.
    - **Cerrar la ventana sin cambios:** volver a instalar el código anterior (`8483b7a`) de la API y la web e iniciar la API, que funciona con el esquema intacto. Para el siguiente intento se abre otra ventana y se repiten los pasos 1 a 8. El paso 4, que vuelve a instalar el código nuevo (`b3231b6`), va antes de `migrate deploy`, porque el código anterior no tiene el directorio de la migración y con él `migrate deploy` no la aplicaría. Ese `migrate deploy` ejecuta la migración desde el principio.
  - Si la base no estuviera como se espera, no marcar la migración como revertida. En su lugar, restaurar el respaldo del paso 3 y seguir el mismo orden del caso B: comprobar con el código nuevo todavía instalado, y solo después instalar el código anterior.

  **Caso B: la migración queda aplicada en el paso 5, pero la API nueva no arranca en el paso 8, o `npm run db:roles` no se puede corregir en el paso 6.** La migración está registrada como aplicada y ya borró `usuarios.rol` y los ajustes individuales.
  - Mantener la API detenida y revisar primero la causa: configuración, variables de entorno, compilación o conexión. Corregirla y volver a iniciar la API nueva es la salida preferida, porque el esquema ya es el correcto.
  - `migrate resolve --rolled-back` no sirve para volver atrás: no cambia el registro de una migración aplicada.
  - Tampoco se debe ejecutar a mano el SQL de reconstrucción ni borrar la fila de `_prisma_migrations`.
    - Editar a mano el registro de Prisma no es un flujo soportado, y no se verificó que sea seguro.
    - Si se ejecuta la reconstrucción y la fila queda, Prisma sigue considerando la migración aplicada. Un despliegue posterior del código nuevo la saltaría y dejaría el esquema anterior debajo del código nuevo.
  - Para volver a la versión anterior en la misma ventana, **restaurar el respaldo del paso 3**, en este orden:
    1. Con la API detenida, restaurar el respaldo con el administrador (`DATABASE_URL_ADMIN`). `pg_restore` necesita un superusuario para asignar los propietarios. Hay dos formas, ambas comprobadas:
       - **Reemplazar la base (recomendada).**
         - Borrar la base actual con `DROP DATABASE <base>`, que exige que no quede ninguna conexión.
         - Restaurar con `pg_restore --create --dbname=postgres fase27-antes.dump`, conectado como administrador a la base `postgres`.
         - `--create` recrea la base con su nombre, su propietario, sus privilegios de base y sus ajustes. No hace falta `npm run db:roles`.
       - **Restaurar en una base nueva.**
         - Crearla con `CREATE DATABASE <nueva>` y restaurar con `pg_restore --dbname=<nueva> fase27-antes.dump`.
         - Este camino no restaura lo que pertenece a la base misma: queda con el administrador como propietario, y `PUBLIC` recupera `CONNECT` y `TEMP`.
         - Por eso hay que ejecutar `npm run db:roles` con las tres URL apuntando a la base nueva, y apuntar la API a esa base.
    2. Con el código nuevo (`b3231b6`) todavía instalado, comprobar con `npx prisma migrate status`, desde `apps/api`, que `20261209120000_roles_contraccion` figura como pendiente y ninguna como fallida. Solo ese código tiene el directorio de la migración. Con el código anterior, `migrate status` diría que el esquema está al día, aplicada o no la migración, y la comprobación no serviría.
    3. Instalar el código anterior (`8483b7a`) de la API y la web.
    4. Iniciar la API anterior sin ejecutar `migrate deploy`, porque en este camino no se aplica ninguna migración. `npm run db:roles` solo se ejecuta si se restauró en una base nueva (paso 1).
    El respaldo restaura a la vez el esquema, los datos y `_prisma_migrations`. Como la API estuvo detenida desde el paso 2, no se pierde nada escrito después del respaldo. Para volver a intentar la migración más adelante, se repiten los pasos 1 a 8: el código nuevo se instala otra vez en el paso 4 y `npm run db:roles` se ejecuta en el paso 6, después de un `db:deploy` correcto.
  - Si no se puede restaurar el respaldo y la API nueva tampoco puede arrancar, la salida soportada es una **migración compensatoria** en una versión nueva del código. Esa migración vuelve a crear lo necesario, puede partir del SQL de reconstrucción, y se despliega con un código que funcione con ese esquema. No es el código `8483b7a` tal cual: en él no existe la migración de la fase 27 ni la compensatoria.
  - **Lo que no se recupera sin el respaldo:**
    - Los ajustes individuales borrados por la migración. Ni el SQL de reconstrucción ni una migración compensatoria pueden devolverlos: solo el respaldo del paso 3 conserva esas filas. Desde la fase 25 esos ajustes no daban permisos, así que la autorización no depende de ellos.
    - El rol anterior de los usuarios de roles creados por el dueño, que no tienen origen. Una reconstrucción los deja como `empacador`.
    - El historial de permisos se conserva en todos los casos.

- **Límites.**
  - El rol de la API conserva los privilegios de tabla sobre `usuario_permisos_historial`. La solo lectura la aplica el trigger, en todas las bases, sin cambiar `scripts/roles-base.mjs`.
  - La revisión visual de las pantallas de las fases 26 y 27 sigue pendiente.

### 5.12 Autenticación centralizada (implementada, sin desplegar)

**D97 a D253 y D284 a D303** son el diseño vigente. Estado y detalle en las secciones 8.1 a 8.41 de `autenticacion-centralizada.md`:

| Parte | Estado |
|---|---|
| Entregas 1 a 10 (autorización, código de empresa, correo y enlaces, sesiones, entrada central, MFA, invitaciones, compra, migración de cuentas y Google; la 9, retirada después por D296) | Implementadas y probadas en una base desechable. La 1 tiene puntos pendientes; Google no se ha configurado ni probado con el servicio real |
| Recuperación central y dominios corporativos (D284 a D291) | Implementados, **sin probar** |
| Retiro global del acceso por teléfono y de la entrega 9 (D296) | Implementado en el código y documentado; migración sin aplicar, pruebas pendientes |
| Acceso de empresa por correo o usuario, alta de empleado con credenciales y Google explícito (D297) | Implementado en el código; suites sin ejecutar y migración sin aplicar |
| Una sola pantalla y un solo origen, Google sin empresa y operador desarrollador (D298 a D303) | Implementados, **sin probar** y con defectos conocidos: las cuentas sin nombre de usuario no pueden volver a entrar con contraseña desde la web (sección 8.41) |
| Entrada con la empresa suspendida (D293, D295) | Implementada, **sin probar** |

Nada se ha desplegado y ninguna migración desde `20270107120000_roles_administrador_tienda` consta como aplicada en una base real. Antes de desplegar hay que revisar la historia de migraciones de cada entorno y detenerse si alguno aplicó la versión editada de esa primera migración (D162).

Reglas principales:

- el correo electrónico verificado era el identificador de inicio de sesión hasta D297, que lo cambió por `usuario@empresa`; las cuentas y credenciales son propias de cada empresa, y el correo es único dentro de cada empresa y puede repetirse en empresas distintas (D97);
- todo el acceso usa la página central, con `usuario@empresa` y contraseña desde D299; la empresa identifica el contexto de la cuenta pero no concede acceso por sí sola, y el subdominio no autentica al personal (D98);
- hay un nombre de usuario por empresa (D297, que reemplaza D99);
- el dueño o administrador crea cuentas de trabajadores y perfiles de cliente de su empresa; la persona recibe un enlace de activación y establece su contraseña, que el administrador nunca ve ni elige (D100); desde D297, el Administrador de la empresa también puede crear empleados con una contraseña inicial;
- el dueño o administrador puede iniciar un restablecimiento: un enlace de un solo uso y con vencimiento llega al correo verificado y la persona elige la contraseña; el administrador nunca ve la contraseña, el hash, el enlace ni el código (D101);
- los clientes pueden crear su cuenta desde el catálogo durante la compra, asociada con su perfil a la empresa de esa tienda (D102);
- el dueño o administrador ve y administra los datos de cuentas y clientes de su empresa, sin consultar credenciales ni datos de otras empresas (D103);
- los roles y permisos autorizan las operaciones de la API y el acceso a los datos de clientes, no solo la navegación; los correos, los datos de contacto y las compras vinculados a personas son datos personales, y los permisos limitan su acceso por empresa y por función (D104).

- la administración de roles y permisos queda reservada al administrador de la empresa, el rol antes llamado «Dueño» (D105; ya implementado para la clase `dueno`);
- el administrador puede delegar en un rol explícito de administrador de tienda la creación, edición y desactivación de cuentas de trabajadores, el inicio de sus restablecimientos sin ver ni elegir contraseñas y la creación o actualización de perfiles de clientes; el administrador asigna y revoca ese rol, y los demás roles no reciben esos permisos por defecto (D106);
- toda autorización se aplica en la API, en cada operación, con denegación por defecto; la interfaz no es el control de seguridad (D107);
- las cuentas administrativas usan MFA (D108);
- Google es un método opcional que se vincula por su `sub` a una cuenta de empresa después de autenticarla, nunca solo por coincidir el correo; el administrador y el administrador de tienda usan MFA también con Google (D109; implementado y probado en una base desechable, `autenticacion-centralizada.md`, sección 8.28);
- el teléfono no sirve para iniciar sesión ni como identificador global; puede quedar como contacto del perfil de cliente en cada empresa y pedirse en el pedido para una entrega, y no es requisito universal para crear una cuenta (D110); en Colombia el formulario puede sugerir `+57`, admite otros países, guarda el número normalizado y solo lo verifica si se usa para códigos o comunicaciones que lo requieran (D111);
- la auditoría 28a no se ejecutará para preparar fusiones; una limpieza de teléfonos de contacto se hace por empresa, con un propósito definido y sin reutilizar la copia de auditoría anterior (D112).

- el Administrador de tienda gestiona cuentas de trabajadores y perfiles de clientes con permisos específicos; no administra ni asigna roles y, al crear una cuenta de trabajador, solo puede usar el rol predeterminado limitado (D113);
- el Administrador de la empresa y el Administrador de tienda pasan MFA antes de acceder al panel: passkeys preferidas, TOTP como alternativa, códigos de recuperación de un solo uso y un proceso seguro para recuperar el acceso; nadie desactiva sin verificación el MFA de otro (D114);
- los teléfonos heredados quedan como contacto separado por empresa, sin auditoría 28a ni fusiones, y se normalizan solo cuando la persona o la empresa confirma el país, sin asignar `+57` automáticamente (D115);
- la invitación del primer Administrador pasa a un enlace aleatorio y de un solo uso al correo verificado, con las 24 horas ya aprobadas, que se invalida al aceptarse o vencer (D116);
- cambiar el correo de acceso exige reautenticación, verificar el correo nuevo y avisar al anterior; mientras no se verifique, sigue el correo vigente; HU-23 se retira en lo que respecta al teléfono como identificador (D117);
- «Administrador» reemplaza a «Dueño» como nombre visible, distinguiendo «Administrador de la empresa» de «Administrador de tienda», sin renombrar claves internas (D118).
- el rol predeterminado limitado es «Empleado», con solo funciones básicas; el Administrador de la empresa asigna después roles más específicos y el Administrador de tienda no asigna roles ni permisos (D119);
- el Administrador de tienda gestiona solo cuentas de empleados comunes de su empresa, con permisos separados para cuentas y para perfiles de clientes, sin reutilizar `usuarios.gestionar` si permite administrar roles; la API verifica el permiso y la empresa del dato en cada solicitud (D120);
- el MFA se recupera con otra passkey o un código de recuperación; si se perdieron todos los factores, interviene el soporte central con verificación de identidad y registro del caso; el Administrador de tienda no desactiva el MFA de otros y el Administrador de la empresa solo mediante ese procedimiento (D121);
- el primer Administrador recibe la invitación en el correo dado al crear la empresa, demuestra controlarlo al aceptar, configura contraseña y MFA, y la cuenta se activa después (D122);
- nadie sustituye el correo de acceso de otra persona; un administrador puede iniciar un restablecimiento o reenviar una invitación, y un correo mal digitado se corrige con una invitación nueva (D123);
- restablecimiento de una hora y de un solo uso; invitaciones de alta de 24 horas; verificación de un cambio de correo de un solo uso y con vencimiento por fijar (D124);
- los teléfonos heredados no reciben país por su longitud ni `+57` automático; al actualizarlos, la persona elige el país y confirma el número, y se guardan país, número normalizado y fecha de confirmación (D125);
- «Administrador de la empresa» y «Administrador de tienda» son los nombres vigentes; las claves técnicas como `dueno` no cambian (D126).
- el Administrador de tienda es de clase `empleado`, con permisos separados para cuentas de empleados comunes y perfiles de clientes (D127); el rol «Empleado» solo da acceso a su perfil y a las funciones operativas que asigne el Administrador de la empresa, sin cuentas, roles, datos financieros ni datos de clientes por defecto (D128);
- el MFA se recupera con el procedimiento de D86 y, al recuperar la cuenta, se revocan el factor perdido y las sesiones y se configura un factor nuevo (D129);
- el enlace de cambio de correo dura una hora y es de un solo uso (D130); la invitación del primer Administrador dura 24 horas y las de los demás empleados 72 horas (D131);
- solo la persona titular confirma el país de un teléfono heredado; se registran país, número normalizado, fecha y origen (D132);
- el código de empresa es público, corto, único, legible y estable, distinto del identificador interno, no secreto (D133);
- la fase 28 se replanifica para cuentas por empresa, sin 28a ni identidades globales; el proceso técnico lo define D147 (D134);
- la pérdida del correo se resuelve con sesión y factor válidos o con la revisión central de D86 (D135); las sesiones de empresas distintas son independientes, con contexto por pestaña (D136);
- los registros de clientes no se vinculan automáticamente; la persona confirma que reclama el perfil (D137); los términos y el aviso de tratamiento se aceptan antes de activar o registrarse, y las promociones son aparte, opcionales y desmarcadas (D138);
- la sexta sesión se rechaza, con metadatos mínimos (D139); los textos legales se revisan para Colombia antes de producción (D140); las promociones empiezan por correo (D141);
- límites por cuenta, IP y operación con umbrales por fijar con métricas reales (D142); código de resultado de compra de 10 minutos y un solo uso (D143); Colombia como alcance inicial, proveedor de correo transaccional por elegir y SMS sin proveedor (D144).
- la invitación es el enlace de activación, con 24 horas para el primer Administrador y 72 horas para los empleados; la cuenta se activa después de verificar el correo y configurar la contraseña y, si corresponde, el MFA (D145);
- el código de empresa tiene de 3 a 40 caracteres ASCII en minúsculas, letras, números y guiones, empieza y termina en letra o número, es único, estable y no secreto, y es un campo distinto del subdominio y del identificador interno; un código retirado no se reutiliza (D146);
- la migración de las cuentas actuales es reversible, por etapas y por empresa, sin 28a ni fusiones, con los casos ambiguos bloqueados para revisión (D147);
- solo el Administrador de la empresa y el Administrador de tienda son cuentas administrativas de empresa; el soporte central es una función operativa restringida (D148);
- D80 sigue vigente como límite inicial, y los límites por IP y operación de D142 se calibran con métricas (D149);
- la revisión jurídica de los textos legales para Colombia es requisito de producción (D150).
- un perfil de cliente creado por la empresa no crea cuenta ni envía invitación; la persona lo reclama al iniciar sesión o registrarse, con confirmación expresa y prueba de control de un contacto verificable del perfil; sin esa prueba o con conflicto, los registros siguen separados y el caso pasa a revisión (D151); el contacto es un correo opcional del perfil, distinto del de acceso, y los conflictos pasan al soporte central, con segunda aprobación para revincular historiales distintos (D164, D165);
- la clase `desarrollador` pasa MFA antes de entrar al panel, sin ser administradora de empresa (D152);
- el subdominio actual es el código inicial solo si cumple D146 y no está reservado por D21; si no, lo asigna un operador; los nombres reservados de D21 valen también para el código (D153).
- desactivar un perfil de cliente conserva el perfil y su historial; la cuenta sigue funcionando pero no compra con ese perfil mientras esté inactivo; el Administrador de la empresa puede reactivarlo; el teléfono de un perfil inactivo puede usarse en otro perfil y no identifica ni vincula cuentas (D154);
- `clientes.gestionar` no es predeterminado del rol Encargada; el Administrador de la empresa puede asignárselo explícitamente en su empresa, y la API lo valida (D155);
- el desarrollador no establece contraseñas ni sustituye el correo de acceso de cuentas empresariales; la recuperación usa los flujos aprobados o el soporte central (D129, D135); mantiene el MFA de D152 y no obtiene acceso comercial por defecto (D156);
- solo el Administrador de la empresa reactiva un perfil de cliente; desactivarlo sigue disponible con `clientes.gestionar`, y la API verifica permiso, clase y empresa (D157);
- un perfil inactivo no crea pedidos nuevos; desactivarlo no cancela ni modifica pedidos, y la persona titular sigue consultando su historial de pedidos de ese perfil (D158);
- se registra quién desactivó o reactivó cada perfil y cuándo, sin credenciales ni datos innecesarios (D159);
- `@FlujoHeredado` es una marca documental, no un control de acceso; la entrega 7 retiró los flujos heredados y la marca (D160; sección 8.7 de `autenticacion-centralizada.md`), y con el retiro del acceso comercial D156 está implementada (sección 8.29);
- el enlace automático por teléfono del registro heredado de HU-12 se retiró en la entrega 8 y el registro nuevo no vincula; el reclamo de D151 lo sustituye (D161);
- las promociones se autorizan por empresa y perfil de cliente (D166), un teléfono duplicado se rechaza sin revelar el otro perfil (D167), un registro sin verificar no cambia contraseña ni datos (D168) y, con el dominio central configurado, no hay compra local (D169);
- el soporte central de reclamos es una función de operadores con permisos propios, sin datos comerciales (D170); si se juntan historiales distintos aprueba otra persona (D171); la evidencia es el control del contacto que ya constaba en el perfil (D172); y los rechazos por teléfono guardan un HMAC, no el número (D173; sección 8.9 de `autenticacion-centralizada.md`, migración `20270118120000_soporte_reclamos_rechazos` sin aplicar en ninguna base real);
- una cuenta de cliente tiene un solo perfil por empresa: con uno, cualquier reclamo de otro se rechaza; un vínculo equivocado solo lo separa el soporte central con una corrección aparte, sin mover pedidos y con segunda aprobación si hay historiales distintos (D174; sección 8.10 de `autenticacion-centralizada.md`, migración `20270119120000_correccion_vinculo_perfil` sin aplicar en ninguna base real);
- un perfil separado solo lo revincula el soporte central, con prueba de control del contacto y, si tiene pedidos, con la aprobación de otra persona; la cuenta vinculada puede pedir la separación con su contraseña y un código a su correo de acceso, sin entregar el perfil a nadie; y todo cambio del correo de contacto queda en un historial inmutable con correos enmascarados y, durante un reclamo, invalida el código y lleva el caso al soporte (D175 a D178; sección 8.11 de `autenticacion-centralizada.md`, migración `20270120120000_revinculacion_y_contacto_perfil` sin aplicar en ninguna base real);
- todo cambio de cuenta de un perfil con pedidos exige dos personas del soporte, también el primer vínculo (D176); la persona puede retirar una solicitud pendiente, nunca una operación ejecutada (D179); separar y revincular dejan avisos en una cola escrita en la misma transacción, que la api envía y reintenta después (D180); un perfil cuyo contacto cambió alguna vez solo se vincula con revisión del soporte (D181); y, con MFA, pedir o retirar exige también un factor (D182; sección 8.12 de `autenticacion-centralizada.md`, migración `20270121120000_retiro_avisos_y_segunda_aprobacion` sin aplicar en ninguna base real). La retención de solicitudes, evidencia y auditoría sigue sin definir y bloquea producción;
- retirar una solicitud no pide un código adicional (D183); el primer vínculo de un perfil con pedidos también deja un aviso en su misma transacción (D184); y los avisos se entregan al menos una vez, con un identificador estable (D185; sección 8.13 de `autenticacion-centralizada.md`, migración `20270122120000_avisos_primer_vinculo` sin aplicar en ninguna base real);
- los reintentos del correo no usan los límites de D80 (D186): siguen `AVISOS_VINCULO_ESPERAS_SEGUNDOS`, con un calendario inicial de 60, 300, 900, 3600 y 21600 segundos, variación aleatoria y `Retry-After` (D187); al agotarlos, el soporte puede reenviar el aviso, con auditoría y otra clave de idempotencia, sin repetir la operación de negocio (D188; sección 8.14 de `autenticacion-centralizada.md`, migración `20270123120000_reenvio_avisos_vinculo` sin aplicar en ninguna base real);
- el calendario admite como máximo cinco esperas, hasta 6 horas cada una (D189), con una variación de hasta 20 % que solo alarga (D193); y reenviar exige un permiso propio de operador (D190), con un máximo de tres reenvíos por aviso en 24 horas y 15 minutos entre ellos (D191), solo al correo de acceso verificado de la cuenta: sin él, el aviso espera bloqueado y visible (D192; sección 8.15 de `autenticacion-centralizada.md`, migración `20270124120000_limites_reenvio_avisos` sin aplicar en ninguna base real);
- un reenvío rechazado no consume ese límite, y los rechazos relevantes para seguridad se auditan con un código fijo y un tope, solo con operador, aviso y fecha (D194, D197); el permiso de reenviar sigue separado de los de empresas y nunca se concede automáticamente (D195, ya se cumple); y el límite de D189 es solo del calendario local: un `Retry-After` mayor se respeta también en los reenvíos manuales y después del último intento, y, si supera 24 horas, el aviso queda pendiente para revisión operativa (D196, D198; sección 8.17 de `autenticacion-centralizada.md`, migración `20270125120000_plazo_proveedor_y_rechazos_reenvio` sin aplicar en ninguna base real);
- los rechazos que un tope no deja registrar solo suman a un contador agregado por motivo y ventana (D199); el plazo del proveedor se comparte entre todos los avisos del mismo ámbito, de cualquier empresa, y nunca se acorta (D200); un envío sin respuesta guardada queda con resultado incierto, no se reintenta solo y reenviarlo exige aceptar el posible duplicado (D201); y el soporte ve en una sola vista los avisos en revisión de todas las empresas, sin datos de contacto (D202; sección 8.18 de `autenticacion-centralizada.md`, migración `20270126120000_resultado_incierto_y_plazo_compartido` sin aplicar en ninguna base real);
- un aviso incierto se puede cerrar sin reenviarlo, sin afirmar que llegó salvo que el proveedor lo confirme (D203); la cola que detuvo un plazo de más de 24 horas se reanuda en conjunto, con un permiso de operador propio (`plataforma.cola_correo.reanudar`) que no se combina con los de empresas, y sale poco a poco, repartida entre ellas (D204); y la pausa del proveedor vale para todos los correos del mismo ámbito, de cualquier empresa (D205; sección 8.19 de `autenticacion-centralizada.md`, migración `20270127120000_cierre_y_reanudacion_avisos` sin aplicar en ninguna base real);
- cerrar un aviso incierto exige `plataforma.avisos_vinculo.cerrar`, distinto del de reenviar e incompatible con los de empresas (D206); durante la pausa, pedir invitaciones, restablecimientos y códigos, y confirmar un cambio de correo, responde 503 con `Retry-After` sin crear, consumir ni revelar nada, en cualquier empresa (D207, D208); y los cierres y reanudaciones rechazados tienen su propia auditoría limitada (D209; sección 8.20 de `autenticacion-centralizada.md`, migración `20270128120000_permiso_cierre_y_rechazos_soporte` sin aplicar en ninguna base real);
- cada operación sensible tiene un límite por IP compartido entre instancias, en PostgreSQL y sin distinguir empresas (D210); si no se puede auditar un rechazo sale una alerta sin datos personales, y no hay auditoría duradera fuera de la base (D211); la auditoría del soporte tiene métricas agregadas (D212) y no se purga hasta aprobar una política de retención (D213; sección 8.21 de `autenticacion-centralizada.md`, migración `20270129120000_limite_operaciones_y_metricas` sin aplicar en ninguna base real; tareas pendientes en `preparacion-produccion.md`);
- las operaciones sensibles tienen además un límite por cuenta o identificador, con la empresa incluida salvo en el teléfono heredado (D215); la IP sale solo de los proxies de confianza (D216); en producción el límite general se comparte entre instancias y empresas (D217); conectarse a PostgreSQL y contar un límite tienen un tiempo máximo (D218); y hay una interfaz para un destino externo de alertas, sin ninguno configurado (D219; sección 8.22 de `autenticacion-centralizada.md`, sin migración nueva);
- la api separa la comprobación de vida de la de disponibilidad (D220), rota la clave de los límites sin reiniciar los contadores (D221, migración `20270130120000_claves_limites_versionadas` sin aplicar en ninguna base real) y pone un tiempo máximo a cada consulta, que PostgreSQL cancela (D222). No hay navegadores reconocidos que omitan límites (D223), ningún contador por empresa bloquea credenciales (D224), completar un restablecimiento con el MFA exigido quita solo el bloqueo de esa cuenta (D225) y pedir códigos no reinicia los fallos (D226). Un tercero que conozca el correo todavía puede bloquear una cuenta hasta 15 minutos y repetirlo (sección 8.24 de `autenticacion-centralizada.md`);
- los bloqueos repetidos de una cuenta se miden y alertan, sin cambiar los límites, y falta aprobar si ese riesgo se acepta antes de producción (D227); el registro de clientes se verifica con un enlace de un solo uso (D228); la capacidad de correos de cada empresa se reparte, bajo un límite global de toda la plataforma (D229); y se detectan intentos repartidos entre cuentas u orígenes sin bloquear empresas ni guardar correos o direcciones IP (D230). Las alertas no salen todavía de la api (sección 8.25 de `autenticacion-centralizada.md`, migraciones `20270131120000_proposito_enlace_registro` y `20270131130000_enlace_registro_y_detecciones` sin aplicar en ninguna base real);
- el enlace de registro dura 30 minutos (D231, migración `20270201120000_vigencia_enlace_registro`); con el cupo de una empresa agotado, cada destinatario recibe como máximo un correo excedente en 24 horas por empresa y tipo de operación (registro, restablecimiento y reclamo), hasta tres al día por empresa y sin sustituir el límite global (D232, D234); y el token de los enlaces solo sale hacia el origen central, por HTTPS, y no llega a `Referer` ni a los registros (D233). Falta validarlo con el proveedor de correo, el alojamiento de la web y navegadores reales (sección 8.26 de `autenticacion-centralizada.md`);
- las cuentas heredadas aceptan los textos vigentes en su primer acceso central, antes de crear la sesión (D235, implementada; revisión jurídica de los textos pendiente); revertir la migración de una empresa cancela las invitaciones pendientes y conserva lo que completó quien ya aceptó (D236, implementada); y las cuentas sin correo, sesión ni factores pasan por una revisión central con dos personas distintas antes de retirar el acceso por teléfono (D237), que abarca también los correos guardados sin verificar o cuyo control no se puede demostrar (D238) y cuya comprobación de identidad define D239, que no autoriza retirar el teléfono antes de resolver esos casos. D240 exige una matriz de evidencia por perfil, aprobada con D284 y D285. Esa recuperación está implementada, sin probar ni desplegar, y solo sirve a las cuentas con las pruebas de D284: no hay vía excepcional para las demás (D287). Sin factor ni contacto de recuperación verificado previamente, la cuenta sigue bloqueada para el acceso central y conserva el teléfono (D241); el código a un contacto de recuperación verificado antes puede bastar como evidencia, siempre con dos personas que aprueban (D242; el registro de ese contacto, un correo secundario con espera de 24 horas, está implementado con D245, cada dirección es de una sola cuenta dentro de la empresa y puede repetirse entre empresas (D246, implementada), las invitaciones no revelan si un correo está en uso y cada titular resuelve sus propios conflictos (D247, implementada), y las migraciones de D245 y D246 están sin aplicar), salvo en las cuentas administrativas, cuyo nivel objetivo es AAL2 y que exigen además un código de recuperación guardado (D243: códigos guardados corregidos, con un tope de 100 fallos consecutivos implementado por D244; AAL2 sin evaluar);
- el Administrador único solo se recupera si su empresa tiene un dominio corporativo verificado por DNS, distinto del de su correo de recuperación (D286, D289 a D291); clientes y la clase `desarrollador` quedan fuera de la recuperación central (D288);
- nadie entra por teléfono (D296, que reemplaza el cierre por cuenta de D292 y D294); con la empresa suspendida solo entra su Administrador, en solo lectura, y solo puede cerrar su propia sesión (D293, D295);
- `20270107120000_roles_administrador_tienda` y `20270108120000_permiso_clientes_gestionar` se conservan intactas; antes de desplegar se comprueba el historial de migraciones de cada entorno y, si alguno aplicó la versión editada de la primera, el despliegue se detiene hasta acordar su reconciliación (D162).

Pendientes: corregir los defectos de la sección 8.41 de `autenticacion-centralizada.md`, probar D284 a D303, validar las migraciones y desplegar, además de las tareas operativas y condiciones que bloquean producción (`autenticacion-centralizada.md`, secciones 7.3, 7.6 y 8.30 a 8.41). La lista priorizada está en la sección 8 de `preparacion-produccion.md`.

**Empresa suspendida (D18).** Desde el 2026-12-20, la entrada central responde `403 EMPRESA_SUSPENDIDA` a los roles distintos del Administrador solo con la contraseña correcta, sin contar un fallo; con datos incorrectos, el 401 genérico. Implementado, sin probar (`autenticacion-centralizada.md`, sección 8.33).

> **Diseño histórico reemplazado en parte por D97 a D253.** Lo que sigue describe la identidad global de D43 a D96. Cada decisión indica en la sección 14 si sigue vigente, está reemplazada, del todo o en parte, o en suspenso; el resumen está en `autenticacion-centralizada.md`, sección 7.5.

**D43 a D51 (aprobadas, sección 14)** reemplazan D1 y D3 y la parte de D2 que resuelve por subdominio el inicio de sesión, el registro y las rutas privadas. La identidad global que describen no se implementó: el código conserva cuentas por empresa, ahora con la entrada central de D97.

- Una entrada común sin subdominio de empresa (D43), con teléfono y contraseña, correo y contraseña (D45) o Google (D46).
- Una cuenta global por persona, con teléfono obligatorio y único global (D44) y correo único global cuando existe (D45).
- Cada cuenta tiene membresías en una o varias empresas, con su rol, estado y permisos (D47). Es la opción 2 de la sección 5.2: `usuarios` pasa a ser la membresía y las referencias históricas a `usuarios.id` no cambian (D1a sigue vigente).
- Con una membresía disponible se entra directamente; con varias, se elige la empresa (D48).
- La sesión del panel queda ligada a la membresía y la empresa activas, y el servidor valida esa pertenencia en cada solicitud (D49).
- Los subdominios solo sirven las páginas públicas de cada negocio y nunca autentican ni autorizan el panel (D50).
- Los operadores de plataforma siguen con su autenticación separada (D51, D22 a D42).

**D52 a D96 (aprobadas, sección 14)** precisan ese diseño. Las que siguen vigentes se implementaron con las entregas de D97 a D253; el resto no:

- teléfono en E.164, con +57 sugerido y otros países admitidos (D52);
- sin fusión automática de duplicados; la migración se detiene con casos sin resolver (D53);
- página central en `app.almacenity.com` (D54);
- sesiones revocables en el servidor, en cookie `HttpOnly`, `Secure` y `SameSite` (D55);
- el dueño administra membresías, roles y permisos, no credenciales globales (D56);
- límites por identificador normalizado, cuenta e IP, en almacenamiento compartido (D57);
- compra desde el catálogo con un traspaso temporal de un solo uso al dominio central, sin compartir tokens (D58);
- alta de membresías de empleado por invitación aceptada (D59);
- verificación del teléfono antes de usarlo como identificador global y del correo antes del inicio de sesión o la recuperación (D60);
- nombre global de la cuenta y contacto del cliente independiente por empresa, sin enlazar clientes por un teléfono no verificado (D61);
- Google vinculado explícitamente a una cuenta existente, sin conceder membresías (D62);
- también se pueden crear cuentas nuevas con Google, con teléfono obligatorio, único y verificado, y onboarding completo antes de acceder a cualquier membresía; Google no concede membresías ni acceso a datos de una empresa, y D63 no aprueba cómo se crean las membresías de cliente (D63, aclara D62);
- la tienda se explora sin sesión; para comprar hay que iniciar sesión o crear una cuenta (reutilizando la global si existe) y crear o completar, durante el flujo de compra y antes de confirmar el pedido, un perfil de cliente de esa empresa, independiente de las credenciales globales y de las membresías de empleado; ni el perfil ni la compra autorizan el envío de promociones (D64). La autorización de promociones se aprobó después en D79; siguen pendientes su texto legal y sus canales.

**D65 a D96 (aprobadas, sección 14)**, con el mismo estado, convierten en decisiones algunas recomendaciones anteriores y resuelven pendientes que estaban abiertos (la relación está en `autenticacion-centralizada.md`, sección 7.4):

- cuentas heredadas: teléfono en E.164 verificado en el primer inicio de sesión, revisión manual de duplicados sobre una copia y migración detenida ante conflictos (D65, D66);
- empleados: teléfono personal verificado; el dueño invita, ve teléfono y correo enmascarados y no fija ni restablece credenciales; recuperación sin el número con comprobación de identidad (D67, D68);
- sesiones: en el servidor, cookie `SameSite=Lax`, máximo 12 horas, 60 minutos de inactividad y cinco simultáneas por cuenta, con revocación por cambios de credenciales o de membresía; empresa activa por navegador (D69, D74, D81, D82);
- clientes: perfil con nombre y dirección de entrega y teléfono de contacto opcional, separado de la membresía laboral; registros de contacto sin cuenta creados por empleados; pedido creado en el dominio central y vuelta a la tienda con código de resultado de un solo uso (D70 a D73);
- recuperación por teléfono o correo verificados sin revelar cuentas; Argon2id con rehash de bcrypt al iniciar sesión (D75, D76);
- `almacenity.com`, `app.almacenity.com` y subdominios públicos, con nombres reservados (D77);
- onboarding de cuentas nuevas con Google y autorización de promociones opcional por empresa y canal (D78, D79);
- límites en PostgreSQL con cinco fallos por cuenta en 15 minutos; vigencias de 10 minutos, 5 minutos y 72 horas, salvo la invitación del primer dueño, que conserva sus 24 horas como excepción; proveedores de SMS y correo intercambiables, sin marca elegida (D80, D83 a D85);
- recuperación sin el teléfono anterior a cargo de un equipo central, primero con otros factores verificados o una sesión activa con reautenticación y después con revisión manual, sin documento de identidad como recurso rutinario y con registro de cada caso (D86);
- conflictos heredados resueltos solo con prueba de control de cada cuenta; sin ella el conflicto bloquea la migración de esas cuentas (D87);
- auditoría de identidades sobre una copia temporal y aislada con solo los campos necesarios y credenciales separadas de solo lectura con `BYPASSRLS`, validada antes con pruebas unitarias y en una base desechable, y con propósito, acceso, autorización y resultado registrados (D88 a D90);
- la herramienta rechaza superusuarios y exige un rol `NOSUPERUSER` con `BYPASSRLS` y solo `SELECT`, verificado al conectarse, con transacción `READ ONLY`; la copia contiene solo identificadores, clase, estado, teléfono y correo; las pruebas son unitarias y en una base desechable, nunca en bases reales, de desarrollo ni e2e (D91 a D94). La herramienta ya cumple D91, D92 y D94 y limita su consulta a los campos de D93; no se ha ejecutado contra ninguna base;
- el equipo central de D86 revisa los conflictos heredados, sin el dueño de la empresa, y volver a vincular cuentas con historiales distintos requiere una segunda aprobación interna (D95, D96).

Modelo, flujos, controles, pasos de migración (fase 28) y decisiones pendientes: [autenticacion-centralizada.md](autenticacion-centralizada.md).

## 6. Resolución de la empresa

> **Diseño histórico parcialmente reemplazado.** Con D50 (sección 5.12), el subdominio solo resuelve la empresa de las rutas públicas (catálogo o tienda, configuración, fotos y páginas de bienvenida). El inicio de sesión, el registro y las rutas privadas por subdominio de las secciones 6.1 y 6.2, y la subfase 15f, describen el acceso heredado, que convive con la entrada central ya implementada y sin desplegar (sección 5.12). De él se retiró el registro por teléfono (D249), y el inicio por teléfono se cierra cuenta por cuenta (D292, D294).

### 6.1 Rutas públicas

La empresa se resuelve antes de cualquier consulta, a partir del subdominio de la URL: `<empresa>.<dominio de Almacenity>`.

**D2 (aprobada).** Cada empresa tiene un subdominio bajo un dominio de Almacenity. Los dominios propios quedan pospuestos. El subdominio separa además `localStorage`, el registro del service worker y la instalación de la PWA por empresa. *Parcialmente reemplazada por D50: el subdominio queda para las páginas públicas; el panel y su PWA van en la entrada central (D43).*

- El subdominio se busca en la tabla `empresas`. Uno desconocido responde 404.
- En las rutas privadas, la empresa del subdominio tiene que coincidir con la del token (sección 6.2). *Histórico: D50 lo reemplaza; el panel no usará el subdominio.*
- Ni el `Host`, ni un encabezado enviado por el cliente, ni un `empresaId` en el cuerpo o en la consulta sirven como autorización: solo identifican la empresa que se va a comprobar.

**Primera parte de la fase 13 (implementada).** Cubre la configuración y el catálogo públicos.
- **Esquema.** La migración `20261210120000_empresas_publicas` agrega a `empresas` las columnas `activa` (por defecto `true`) y `whatsapp`. El subdominio es `empresas.identificador`, que ya era único y solo admite etiquetas DNS válidas.
- **Resolución.** `EmpresaPublicaService` (`apps/api/src/comun/empresa-publica`) toma `req.hostname` de Express.
  - Ese valor sale del encabezado `Host`, o de `X-Forwarded-Host` solo cuando `CONFIAR_PROXY` confía en el proxy.
  - Si el host es `<identificador>.<DOMINIO_PUBLICO>`, busca la empresa por ese identificador. La raíz del dominio o un nombre con más de una etiqueta antes del dominio no son de ninguna empresa.
  - La consulta usa `fueraDeEmpresa('resolucion-de-empresa')`.
- **Rutas públicas.** `EmpresaPublicaGuard` pone la empresa en la solicitud y los servicios la pasan a `enEmpresaPublica`.
  - Una empresa inexistente o inactiva responde 404 «La empresa no existe».
  - La configuración devuelve el `whatsapp` de la empresa. En la empresa 1, mientras esté vacío, sigue usando `WHATSAPP_BODEGA`.
- **Desarrollo local.** Para un host fuera de `DOMINIO_PUBLICO` (localhost, IP de la red local o túnel), las rutas públicas usan la empresa cuyo subdominio es `EMPRESA_PUBLICA_LOCAL` (desde 15d; antes, su identificador, con el mismo valor).
  - Esa variable es explícita y la API no arranca si está definida con `NODE_ENV=production`.
  - Nunca aplica a las rutas privadas.
- **Rutas privadas.** Si el host es un subdominio, `AutenticacionGuard` exige que su empresa sea la del token, y si no, responde 401. Un host fuera del dominio no se compara.
**Segunda parte de la fase 13 y fase 6b (implementadas; diseño histórico reemplazado por D43 a D45 y D50).** Cubren el registro y el inicio de sesión.
- **Esquema.** La migración `20261211120000_credenciales_por_empresa` reemplaza los índices únicos `usuarios_telefono_key` y `usuarios_correo_key` por `(empresa_id, telefono)` y `(empresa_id, correo)`.
  - Conservan sus nombres, así que los P2002 se siguen traduciendo a los mismos 409.
  - Crea primero los índices nuevos con un nombre temporal, borra los anteriores y los renombra, todo en la transacción de la migración.
  - La unicidad global anterior implica la nueva, así que ningún dato existente puede violarla.
  - En Prisma son `@@unique([empresaId, telefono])` y `@@unique([empresaId, correo])`. Las búsquedas usan las llaves `empresaId_telefono` y `empresaId_correo`.
- **Resolución.** `POST /api/seguridad/iniciar-sesion` y `POST /api/seguridad/registro` usan `EmpresaPublicaGuard` y `@EmpresaDelHost()`, el mismo mecanismo de la primera parte.
  - Una empresa inexistente o inactiva responde 404 «La empresa no existe» antes de buscar la cuenta.
  - Ni el cuerpo, ni la consulta, ni un encabezado eligen la empresa. Un `empresaId` en el cuerpo responde 400 por la lista blanca del DTO.
  - Fuera de `DOMINIO_PUBLICO` se usa `EMPRESA_PUBLICA_LOCAL`, con las mismas restricciones de la primera parte.
- **Inicio de sesión.**
  - Busca el teléfono solo en la empresa resuelta, con `enEmpresaPublica`, y firma el token con esa empresa.
  - Una cuenta de otra empresa responde 401 «Credenciales inválidas», igual que una inexistente, con la misma comparación contra `HASH_SIMULADO`.
  - Se retiró el motivo `inicio-de-sesion` de `MOTIVOS_SIN_EMPRESA`.
- **Registro.**
  - Las comprobaciones previas de teléfono y correo, la transacción, el rol Cliente, el usuario, el cliente nuevo y el enlace con un cliente sin cuenta usan la empresa resuelta. El usuario y el cliente se crean con `empresa_id` explícito.
  - `bloquearClienteSinUsuario` filtra `clientes.empresa_id`, además de RLS, así que el enlace por teléfono nunca toma un cliente de otra empresa.
  - Las credenciales siguen siendo teléfono y contraseña, con la normalización existente (correo en minúsculas, teléfono solo con dígitos en el registro).
- **Clientes.** La comprobación de que el teléfono de un cliente nuevo no sea de un empleado (`clientes.repository.buscarClasePorTelefono`) ahora busca solo en la empresa de la sesión.
- **Pruebas.**
  - `apps/api/test/credenciales-empresa.e2e-spec.ts` cubre:
    - el mismo teléfono y correo en A y B como cuentas distintas, con el inicio de sesión de cada subdominio;
    - duplicados dentro de una empresa, en la API y en la base;
    - que el registro en A no toque B, y al revés, incluido el enlace con un cliente sin cuenta;
    - un `empresaId` en el cuerpo o la consulta, y encabezados como `X-Forwarded-Host`, `X-Empresa` y `X-Empresa-Id`;
    - empresas inexistentes o inactivas;
    - el comportamiento sin subdominio.
  - `aislamiento-seguridad` ahora espera que A pueda usar el teléfono o el correo de B, sin cambiar B, y que el duplicado dentro de A siga respondiendo 409.
  - Las e2e fijan `DOMINIO_PUBLICO` en `almacenity.prueba` (`test/dominio-e2e.ts`), y los usuarios de B inician sesión con su subdominio (`HOST_EMPRESA_B`).
  - El inventario de rutas clasifica el registro y el inicio de sesión en `credenciales-empresa.e2e-spec.ts`.
- **Límites.** El límite de intentos de inicio de sesión sigue con la clave global `IP|teléfono`. Un mismo teléfono en dos empresas comparte ese contador desde una IP: es más estricto, no más débil.
**Tercera parte de la fase 13 (implementada).** Cubre las fotos públicas de productos.
- **Servicio de archivos.** `ServidorArchivos` recibe un resolvedor de la empresa del host, que `AlmacenamientoModule` construye con `EmpresaPublicaService.exigirPublica`, el mismo mecanismo de las demás rutas públicas.
  - `/api/archivos/empresas/{e}/productos/…` se sirve solo si `e` es la empresa resuelta desde el subdominio (o la de `EMPRESA_PUBLICA_LOCAL` fuera del dominio).
  - El `e` de la ruta no autoriza ni elige empresa: solo se compara con la del host.
  - Un subdominio desconocido o inactivo, o una ruta con el prefijo de otra empresa, responden el mismo 404 que un archivo inexistente, sin revelar si existe.
  - Un error al resolver la empresa (por ejemplo, la base caída) pasa al manejador de errores y no se convierte en 404 ni en un archivo servido.
  - La validación con `analizarClave` se hace antes que la resolución. Las rutas inválidas, las privadas firmadas y las antiguas no consultan la base. La pertenencia se comprueba comparando el prefijo con la empresa del host, sin otra consulta.
  - Se retiró `empresaDelCatalogo()`.
- **Catálogo.** `FotosPublicas.urlFotoProducto` (`comun/almacenamiento/fotos-publicas.ts`) acepta una URL de `/api/archivos/…` solo si su clave es de la empresa del catálogo y del mismo producto. Reutiliza `esFotoDeProducto` de `claves-archivos.ts`, la misma regla del borrado: una clave antigua solo vale en la empresa inicial.
  - Las URL externas o de demostración se devuelven sin cambios.
  - El listado, el detalle y el carrito omiten cualquier foto cuya URL o miniatura no cumpla esa regla, así que nunca entregan una URL que el subdominio respondería con 404.
  - Las URL siguen siendo relativas (`/api/archivos/empresas/{e}/productos/…`), así que el navegador las pide al mismo subdominio que sirvió el catálogo.
- **Rutas antiguas.** `/api/archivos/productos/…` y `/api/archivos/devoluciones/…` siguen públicas en cualquier host durante la ventana de transición (sección 9.3), como en la fase 12. No consultan la empresa del host.
- **Pruebas.**
  - `archivos-empresa.e2e-spec.ts` cubre:
    - A y B sirven sus fotos y miniaturas por sus subdominios;
    - A no sirve las de B ni B las de A, aunque el archivo exista y aunque se envíe un token;
    - la ruta ajena responde igual que un archivo inexistente;
    - los subdominios desconocidos, la raíz del dominio y la empresa inactiva responden 404;
    - encabezados y consulta no cambian la empresa;
    - el catálogo de cada subdominio entrega URLs que ese subdominio sirve;
    - las rutas antiguas responden 200 en cualquier host;
    - las rutas manipuladas responden 404 en cada host.
  - `archivos-empresa.spec.ts` cubre el servidor con hosts simulados, que las rutas inválidas, antiguas y privadas no resuelven la empresa, y el error de resolución.
  - `catalogo.service.spec.ts` cubre el filtro de URLs: otra empresa, otro producto, claves manipuladas, claves antiguas fuera de la empresa inicial y URLs externas.
- **Pendiente de la fase 13:**
  - la web en cada subdominio;
  - la configuración del proxy de producción;
  - exigir un subdominio en las rutas privadas cuando exista más de una empresa real (subfase 15f, sección 10.1; implementado en el código de la API, y reemplazado por D50).

Con D43 y D50, la web en cada subdominio se limita a las páginas públicas; el panel va en la entrada central.

Rutas afectadas:

- `GET /api/catalogo/{categorias,productos,variantes,productos/:id}`
- `GET /api/configuracion/publica` (el número de WhatsApp pasa a ser dato de la empresa)
- `POST /api/seguridad/registro` (incluido el enlace con un cliente existente por teléfono y el bloqueo `cliente-telefono:`; con D43, pasa a la entrada central)
- `POST /api/seguridad/iniciar-sesion` (opción 1, histórica; con D43 deja de resolverse por subdominio)
- fotos públicas de productos

Una empresa inexistente responde el 404 genérico, y desde la fase 13 también una no publicada (`activa` falso). Una empresa suspendida (D5, D18 y D20, sección 10.1) sigue publicada y mantiene visible su catálogo público, pero con la compra desactivada: el registro y la creación de pedidos responden `403` con un código estable, por ejemplo `EMPRESA_SUSPENDIDA` (D21). `GET /api/salud` sigue siendo global.

### 6.2 Rutas privadas

- El token lleva `empresaId`.
- El guard de autenticación valida en cada petición que el usuario existe, está activo, pertenece a esa empresa y que la empresa admite acceso según su estado operativo. Con D5 y D18, en una empresa suspendida solo el dueño entra, en modo de solo lectura; empleados y clientes quedan bloqueados, y toda operación bloqueada responde `403` con el código estable de D21. La suspensión rige para las solicitudes nuevas desde que se confirma; una operación en curso puede terminar. Actualizar la facturación y exportar los datos llegan con las fases 18 y 19 y la fase 21 (sección 10.1).
- Si la empresa también se resuelve por la URL, el guard exige que coincida con la del token. Así, un token de una empresa no sirve en el subdominio de otra. *Histórico: con D49 y D50, la empresa sale solo de la membresía validada y el host no se compara (sección 5.12).*
- Tiempo real (`/api/tiempo-real/eventos`) y push toman la empresa del token.
- Las fotos de devoluciones dejan el middleware estático y pasan por una ruta con guard o por URLs firmadas.

**Primera parte de la fase 14 (implementada).** Las rutas privadas ya no aceptan tokens sin empresa.
- `SeguridadService.validarSesion` acepta solo una carga JSON que sea un objeto con `sub` y `empresaId` enteros, positivos y de hasta 2147483647 (`sesionDeLaCarga`).
  - Un token antiguo sin `empresaId` ya no se interpreta como de la empresa inicial.
  - Un `empresaId` o un `sub` en texto, nulo, cero, negativo, decimal, fuera de rango o con otro tipo se rechaza. También se rechaza una carga que no sea un objeto.
  - Esos tokens responden el mismo 401 «La sesión no es válida o expiró» que un token vencido o con otra firma.
  - Se rechazan antes de consultar al usuario y antes de resolver el host. El guard no fija contexto de empresa ni pone el usuario en la solicitud, así que no hay consultas de negocio. El tiempo real usa la misma validación.
- Los tokens válidos de cualquier empresa siguen funcionando con las comprobaciones existentes:
  - el usuario existe, está activo y es de la empresa del token;
  - si el host es un subdominio, su empresa coincide con la del token.
- El inicio de sesión y el registro no cambian: ya emitían tokens con `sub` y `empresaId`. Un token antiguo deja de servir y el usuario tiene que volver a iniciar sesión, que es lo que la web hace ante un 401.
- **Pruebas.**
  - `seguridad.service.sesion.spec.ts`: tokens válidos de la empresa inicial y de otra empresa; tokens antiguos sin empresa, también de la empresa inicial; `empresaId` y `sub` inválidos; carga que no es objeto.
  - `autenticacion.guard.spec.ts`: con la validación real, esos tokens dan el 401 genérico sin contexto, sin usuario en la solicitud y sin consultar al usuario ni al host.
  - `contexto-empresa.e2e-spec.ts`: los tokens antiguos de A y de B y los tokens con claims inválidos responden el 401 genérico en la ruta de prueba de contexto, en el perfil y en el inventario. Los tokens válidos de A y de B funcionan, y en el subdominio de la otra empresa responden 401.
- **Segunda parte de la fase 14 (implementada):** el `DEFAULT 1` de `empresa_id` se retiró de la base en 5 lotes (sección 11). Con la primera parte, la fase 14 está completa.

### 6.3 Rutas de plataforma

Prefijo propio (por ejemplo `/api/plataforma`), autenticación de operador de plataforma separada de la de las empresas y conexión con un rol de base distinto (sección 7.2). Se sirven en un origen reservado, distinto de los subdominios de empresas; el host enruta, pero nunca autoriza (D26). Diseño y subfases en la sección 10.1. Con D51, también quedan separadas de la entrada central de las cuentas empresariales (D43).

## 7. Contexto de empresa con RLS

### 7.0 Alcance de la garantía

RLS con un parámetro de sesión (`app.empresa_id`) es una **defensa en profundidad contra errores de la aplicación**, no una frontera de seguridad independiente de ella.

- `app.empresa_id` es un parámetro personalizado de PostgreSQL. Cualquier sesión puede cambiarlo con `set_config` o `SET`, incluida la del rol de aplicación, y no hay privilegio que lo impida.
- Por eso, quien ejecute SQL arbitrario con las credenciales de la aplicación puede fijar cualquier empresa y leer o modificar sus datos. Esto incluye una inyección SQL, código malicioso en una dependencia, ejecución remota en el proceso de la API, o alguien con acceso a `DATABASE_URL`.
- Lo que sí aporta: si una consulta legítima de la aplicación olvida filtrar por empresa, si un identificador enviado por el cliente pertenece a otra empresa, o si una conexión del pool quedara sin contexto, PostgreSQL devuelve cero filas o rechaza la escritura en vez de exponer datos.

El diseño no protege frente a una aplicación comprometida. Las secciones 7.7 y 7.8 detallan los controles que reducen ese riesgo y lo que queda fuera de la garantía.

### 7.1 Políticas

En cada tabla de empresa:

```sql
ALTER TABLE pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedidos FORCE ROW LEVEL SECURITY;
CREATE POLICY pedidos_empresa ON pedidos
  USING (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::int)
  WITH CHECK (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::int);
```

- `current_setting(..., true)` devuelve vacío o nulo si no hay contexto. Con `NULLIF` la comparación da nulo, y la consulta ve cero filas y no inserta nada: falla cerrada ante un contexto ausente, no ante un contexto falso.
- `FORCE` aplica la política también al dueño de la tabla. No afecta a superusuarios ni a roles con `BYPASSRLS`.
- `WITH CHECK` impide que una sentencia de la aplicación inserte o mueva filas a una empresa distinta de la del contexto.

**Implementación de la fase 11a** (migración `20261205120000_rls_inventario`, posterior a `20261204120000_numeros_por_empresa`):

- **Tablas protegidas.** Las 8 tablas de inventario tienen `ENABLE ROW LEVEL SECURITY` y `FORCE ROW LEVEL SECURITY`: `categorias`, `cuartos`, `ubicaciones`, `productos`, `variantes`, `producto_fotos`, `precios` y `movimientos_inventario`.
  - Cada una tiene la política `<tabla>_empresa` para todos los comandos y todos los roles, con `USING` y `WITH CHECK` iguales: `empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::int`.
  - Las demás tablas siguen sin RLS hasta las fases 11b y 11c (ambas implementadas después).
- **Quién queda sujeto.**
  - El rol de la api (`almacenity_app`) queda sujeto a las políticas: no es dueño y no tiene `BYPASSRLS` (fase 10).
  - El rol de migraciones también es dueño de las tablas, pero su `BYPASSRLS` le permite ejecutar migraciones de datos.
- **Rutas de la API.**
  - Las rutas privadas ya fijan el contexto con `enEmpresa` (fase 5), así que no cambian.
  - **Catálogo público hasta la fase 13.** Con RLS forzado, `fueraDeEmpresa` ya no vería productos. Por eso el catálogo usa el nuevo `PrismaService.enEmpresaPublica`, que solo acepta el motivo `ruta-publica-hasta-fase-13` y una empresa explícita, y abre una transacción con `set_config`. El repositorio del catálogo le pasa la empresa inicial (1). Con una sola empresa real el catálogo muestra lo mismo que antes; con varias empresas solo muestra la 1, hasta que la fase 13 resuelva la empresa por la URL. ESLint permite el nuevo método.
- **Semilla.** Su transacción empieza con `set_config('app.empresa_id', '1', true)`, y el resumen final se cuenta dentro de ella.
- **Pruebas.**
  - Las preparaciones de prueba que leen o escriben datos directamente usan la conexión propietaria (`clientePropietario`, con `BYPASSRLS`). Las peticiones a la API siguen con el rol de la api y RLS activo.
  - Las esperas de bloqueo que consultan `pg_stat_activity` usan el cliente de la api, porque PostgreSQL solo muestra el evento de espera de sesiones del mismo rol.
  - `apps/api/test/rls-inventario.e2e-spec.ts` (37 pruebas, con la semilla de dos empresas y el rol de la api):
    - El estado de RLS y las políticas exactas; las tablas de ventas, finanzas y usuarios siguen sin RLS.
    - Para cada una de las 8 tablas:
      - con contexto A solo ve las filas de A;
      - modifica sus filas, pero no actualiza ni borra filas de B;
      - insertar con `empresa_id` de B o mover una fila de A a B se rechaza con `42501` por `WITH CHECK`;
      - sin contexto ve cero filas y no puede insertar.
    - Tras `COMMIT` y tras `ROLLBACK`, la misma conexión reutilizada (mismo proceso de PostgreSQL) ya no tiene contexto y ve cero productos.
    - En modo estricto, `enEmpresa` sin contexto lanza `MENSAJE_SIN_CONTEXTO`. Con el contexto de B, `enEmpresa` solo ve el producto de B.
    - El catálogo público responde con productos de la empresa inicial y sin productos de B.
  - Las suites de inventario existentes, incluida `aislamiento-inventario` (que comprueba que ninguna fila de B cambia), pasan con RLS activo.
- **Límites.**
  - Las tablas de ventas y finanzas (11b) y las de relación con usuarios (11c) siguen sin RLS. Se protegieron después en esas fases.
  - El catálogo y el registro públicos dependen de la fase 13.
  - RLS sigue sin proteger frente a SQL arbitrario con las credenciales de la API (7.0).
- **Resultados:** Prisma validate, build, lint, formato y tipos sin errores; unitarias de la api, 78 suites y 1116 pruebas en verde; e2e en modo estricto con el rol de la api y RLS activo, 83 suites y 1926 pruebas en verde.

**Implementación de la fase 11b** (migración `20261206120000_rls_ventas_finanzas`, posterior a `20261205120000_rls_inventario`):

- **Tablas protegidas.** Las 12 tablas de ventas y finanzas tienen `ENABLE` y `FORCE ROW LEVEL SECURITY` y la política `<tabla>_empresa`, igual a la de 11a: todos los comandos y roles, con `USING` y `WITH CHECK` sobre `empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::int`.
  - Las tablas son `clientes`, `pedidos`, `pedido_detalles`, `facturas`, `factura_cuotas`, `pagos`, `cuadres_efectivo`, `excepciones_pago`, `excepciones_pago_eventos`, `reembolsos_pago`, `devoluciones` y `devolucion_fotos`.
  - Con las 8 de 11a quedan protegidas las 20 tablas de negocio de 4.1.
  - Las tablas de relación con usuarios siguen sin RLS hasta la fase 11c. En ese momento eran 4; desde la fase 27 son 3, porque `usuario_permisos` se retiró.
- **Rol de la api y rol de migraciones.** El rol de la api queda sujeto a las políticas. El rol de migraciones conserva `BYPASSRLS`.
- **Registro público.**
  - Antes escribía y enlazaba el cliente sin contexto (`enTransaccionFueraDeEmpresa`) y con RLS en `clientes` habría fallado. Por decisión del dueño usa el mismo mecanismo temporal del catálogo: `SeguridadRepository.enTransaccionDeRegistroPublico` llama a `PrismaService.enEmpresaPublica` con el motivo existente `ruta-publica-hasta-fase-13` y la empresa inicial.
  - No se agregaron motivos, y el cliente no elige la empresa.
  - Desde la segunda parte de la fase 13, la empresa ya no es la inicial: es la resuelta por el subdominio (sección 6.1).
  - Las búsquedas previas de teléfono y correo leen solo `usuarios`, que no tiene RLS.
- **Claves de idempotencia con RLS.**
  - Las búsquedas de pedido, pago y evento por clave siguen sin filtrar por empresa en el código (fase 8). Con RLS, una clave usada por otra empresa ya no es visible, pero el índice único global sigue rechazando el duplicado.
  - Antes eso terminaba en 500. Ahora `VentasService`, `FinanzasService` y `ExcepcionesService` responden 409 con su mensaje de clave reutilizada cuando el duplicado no es visible para la empresa del contexto, sin revelar el registro ajeno.
  - Lo cubren `bloqueos-empresa.e2e-spec.ts` (pago y pedido de A con la clave reutilizada desde B) y una prueba unitaria de excepciones.
- **Triggers.** Corren con el rol y el contexto de la sentencia que los dispara.
  - `facturas_anulacion_definitiva` no consulta otras tablas y sigue rechazando que se reactive una factura anulada. Una factura de otra empresa no es visible, así que su `UPDATE` afecta cero filas.
  - `excepciones_pago_validar_factura` busca la factura con la política activa: solo ve las de la empresa del contexto. Una excepción sobre una factura invisible, de otra empresa o sin contexto, se rechaza con `excepciones_pago_factura_no_anulada` antes de llegar a `WITH CHECK`, así que el control queda más estricto, no más débil.
  - `historial_pagos_inmutable` (eventos y reembolsos) solo se dispara sobre filas visibles. Los eventos y reembolsos propios siguen sin poder modificarse ni borrarse; los de otra empresa no se ven y su `UPDATE` o `DELETE` afecta cero filas.
  - Las comprobaciones de llaves foráneas no pasan por RLS (7.5), así que las llaves compuestas de las fases 6 y 6d siguen validando contra la tabla completa.
- **Pruebas.**
  - `apps/api/test/rls-ventas-finanzas.e2e-spec.ts` (52 pruebas, rol de la api, semilla de dos empresas, cadenas completas de A y de B creadas con la conexión propietaria) comprueba el estado de RLS y las políticas exactas, y que las 4 tablas de usuarios siguen sin RLS.
  - Para cada una de las 12 tablas comprueba:
    - con contexto A ve sus filas y ninguna de B;
    - no actualiza ni borra filas de B;
    - modifica las propias, salvo eventos y reembolsos, que el trigger mantiene inmutables;
    - insertar con `empresa_id` de B se rechaza con `42501` (en `excepciones_pago`, con una factura anulada visible para que el trigger no responda antes);
    - mover una fila propia a B se rechaza, por `WITH CHECK` o por el trigger de inmutabilidad;
    - sin contexto ve cero filas y no puede insertar (en `excepciones_pago` responde antes el trigger de validación de factura).
  - También comprueba el trigger de anulación definitiva, y el `COMMIT` y `ROLLBACK` con reutilización de la conexión.
  - `rls-inventario.e2e-spec.ts` se ajustó: ahora exige que solo las tablas de usuarios sigan sin RLS.
  - `limpiarEmpresaB` borra también los cuadres de B.
- **Límites.**
  - Las tablas de relación con usuarios se protegen en la fase 11c (implementada a continuación).
  - El catálogo y el registro públicos usan la empresa inicial hasta la fase 13.
- **Resultados:** Prisma validate, build, lint, formato y tipos sin errores; unitarias de la api, 78 suites y 1117 pruebas en verde; e2e en modo estricto con el rol de la api y RLS en las 20 tablas de negocio, 84 suites y 1979 pruebas en verde.

**Implementación de la fase 11c** (migración `20261222120000_rls_usuarios_relacion`, posterior a `20261221120000_devoluciones_sin_omision`):

- **Tablas protegidas.** Las 3 tablas de relación con usuarios tienen `ENABLE` y `FORCE ROW LEVEL SECURITY` y la política `<tabla>_empresa`, igual a la de 11a y 11b: todos los comandos y roles, con `USING` y `WITH CHECK` sobre `empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::int`.
  - Las tablas son `usuarios`, `usuario_permisos_historial` y `suscripciones_push`. `usuario_permisos` ya no existe (fase 27).
  - Sin `app.empresa_id`, la política no deja leer ni escribir ninguna fila.
  - Con las 20 de negocio y las 3 de roles (`roles`, `rol_permisos` y `roles_historial`, fase 24), todas las tablas con `empresa_id` tienen RLS. Las políticas de roles no cambiaron.
  - Los triggers no cambian: `usuario_permisos_historial_solo_lectura` y `usuario_permisos_historial_sin_vaciar` siguen haciendo el historial de solo lectura, y `usuarios_empresa_inmutable` y `usuarios_proteger_desarrollador` siguen activos.
- **Rol de la api.** Sigue sin `BYPASSRLS`, no es superusuario ni dueño de ninguna tabla. El rol de migraciones, dueño de las tablas, conserva `BYPASSRLS`; por eso las semillas, los fixtures de prueba y las migraciones de datos no cambian.
- **Accesos de la API.** Todos fijan ya el contexto de empresa con los métodos existentes, así que no necesitaron cambios:
  - inicio de sesión y registro: `enEmpresaPublica` con la empresa del subdominio (fase 13);
  - validación de sesión, también en tiempo real: `enEmpresaDeSesion` con la empresa del token;
  - perfil, usuarios, permisos, historial, push, repartidores y destinatarios de notificaciones: `enEmpresa`.
  - La e2e completa con RLS activo y sin otros cambios solo falló en las dos aserciones que afirmaban que estas tablas seguían sin RLS.
- **Último desarrollador activo (única excepción, decidida por el dueño).** `contarDesarrolladoresActivos` contaba los desarrolladores de todas las empresas, y con RLS solo habría visto los de la empresa de la sesión. Como el rol de desarrollador es de plataforma hasta la fase 16, la regla sigue siendo global:
  - la migración crea `contar_desarrolladores_activos()`, una función `SECURITY DEFINER` con `search_path` fijo que solo devuelve el número de desarrolladores activos, sin filas ni datos;
  - se ejecuta con los privilegios de su dueño, el rol de migraciones, que salta RLS;
  - la migración revoca `EXECUTE` a `PUBLIC`, y `ajustarPrivilegiosApp` (`scripts/roles-base.mjs`, usado por `npm run db:roles` y por el script e2e) lo concede solo al rol de la api, si la función existe;
  - `SeguridadRepository.contarDesarrolladoresActivos` la llama dentro de la misma transacción. No hay otra lectura global de usuarios.
  - Por la API, el conteo global y uno por empresa darían hoy el mismo resultado: solo un desarrollador modifica a otro y nadie puede desactivarse a sí mismo, así que siempre hay al menos dos desarrolladores activos en la empresa del cambio. La función conserva la regla global tal como estaba, sin depender de esas otras reglas.
  - Hasta correr `npm run db:roles` después de `db:deploy`, el rol de la api no puede ejecutarla y cambiar o desactivar un desarrollador falla. El procedimiento de despliegue ya exige ese paso antes de arrancar la API.
- **Pruebas.**
  - `rls-usuarios.e2e-spec.ts`, con el rol de la api y datos de A y B:
    - estado y políticas exactos de las 3 tablas y de las 3 de roles; el rol de la api sin `BYPASSRLS` ni tablas propias; la función como `SECURITY DEFINER`, ejecutable por el rol de la api y no por `PUBLIC`; los triggers del historial habilitados;
    - en cada tabla, con el contexto de A: solo ve sus filas, no actualiza ni borra las de B, e insertar o mover una fila a B se rechaza (`42501`; en el historial responde antes el trigger de solo lectura, y en `usuarios` el de empresa inmutable al mover);
    - sin contexto no lee ni modifica ninguna fila ni puede insertar;
    - el contexto desaparece tras `COMMIT`, `ROLLBACK` y un error con `ROLLBACK`, al reutilizar la misma conexión;
    - flujos de la API: inicio de sesión por subdominio, perfil y carga de permisos de A y B, permisos e historial de un usuario de B desde A (404), suscripción push en la empresa de la sesión (B no puede tomarla: 409), y la regla del último desarrollador. Con el contexto de A, la función devuelve el total de todas las empresas mientras `usuarios` solo muestra los de A; por la API, un desarrollador de A desactiva a otro de A, lo que confirma que el rol de la api puede ejecutarla.
  - `rls-inventario` y `rls-ventas-finanzas` ya no exigen que las tablas de usuarios sigan sin RLS.

### 7.2 Roles de base

| Rol | Uso | Propiedades |
|---|---|---|
| `almacenity_migraciones` | `prisma migrate deploy` y migraciones de datos | Dueño de las tablas; `BYPASSRLS`. Sus credenciales solo existen en el proceso de despliegue, nunca en el entorno de la API en ejecución |
| `almacenity_app` | La API | Sin `BYPASSRLS`, no superusuario, no dueño, sin `CREATE` en el esquema ni DDL; solo `SELECT/INSERT/UPDATE/DELETE` sobre las tablas que usa y `USAGE` sobre sus secuencias; sin acceso a tablas de plataforma salvo las filas y columnas que necesita (por ejemplo, su empresa) |
| `almacenity_plataforma` | Módulo de plataforma y tareas de suscripción | Acceso a tablas de plataforma; sin `BYPASSRLS` ni escritura general sobre tablas de empresa: crea empresas y sus roles predeterminados, y las suspende o reactiva, solo con funciones `SECURITY DEFINER` acotadas (D16, sección 10.1); acceso a datos de una empresa solo durante un acceso de soporte vigente (D6, fase 16), y siempre auditado. Credenciales separadas de las de la API de empresas |
| `almacenity_operadores_admin` (rol de aprovisionamiento de operadores, `DATABASE_URL_OPERADORES_ADMIN`) | Script de alta y gestión de operadores, fuera de la API | Credencial propia, distinta de la de migraciones, de la API y de plataforma; privilegios limitados a administrar `operadores_plataforma`; sin `BYPASSRLS` ni acceso a tablas de empresa (D25) |

Hoy `DATABASE_URL` usa el superusuario de la imagen: con él ninguna política tendría efecto. El cambio de rol afecta `docker-compose.yml`, el CI, `scripts/pruebas-e2e.mjs` y `prisma.config.ts`, porque las migraciones necesitan su propia URL.

Separar roles limita lo que puede hacer el código de la API (no puede alterar el esquema, desactivar RLS ni saltarse las políticas sin cambiar el parámetro), pero no impide el cambio de `app.empresa_id` descrito en 7.0.

**Implementación de la fase 10** (sin migración; RLS sigue inactivo hasta la fase 11):

- **Roles.** `scripts/roles-base.mjs` concentra la creación y los privilegios. Lo usan `npm run db:roles` (`scripts/crear-roles.mjs`) y el script e2e.
  - `almacenity_migraciones`: `LOGIN NOSUPERUSER NOCREATEROLE NOREPLICATION BYPASSRLS CREATEDB`.
    - Es dueño de la base, del esquema `public` y de todas sus tablas, secuencias, tipos y funciones.
    - `CREATEDB` solo sirve a la base sombra de `prisma migrate dev` en desarrollo; puede retirarse en producción.
    - `BYPASSRLS` queda para las migraciones de datos con RLS forzado (fase 11).
  - `almacenity_app`: `LOGIN NOSUPERUSER NOCREATEROLE NOREPLICATION NOBYPASSRLS NOCREATEDB NOINHERIT`.
    - No es dueño de nada ni miembro del rol de migraciones.
    - En la base tiene `CONNECT`; en el esquema, `USAGE` sin `CREATE`.
    - Tiene `SELECT, INSERT, UPDATE, DELETE` sobre las 24 tablas de negocio y de relación, sin `TRUNCATE`, `REFERENCES` ni `TRIGGER`.
    - En `empresas` solo tiene `SELECT`; en `_prisma_migrations`, ningún privilegio. En las secuencias tiene `USAGE, SELECT`, sin `UPDATE`.
  - `PUBLIC` pierde `CONNECT` sobre la base y `CREATE` sobre `public`.
  - `ALTER DEFAULT PRIVILEGES FOR ROLE almacenity_migraciones` da los mismos privilegios a las tablas y secuencias que creen migraciones futuras.
  - `npm run db:roles` se repite después de cada `db:deploy` para quitar al rol de la api los privilegios sobre `_prisma_migrations` y `empresas`. Es idempotente: crea o actualiza los roles y cambia los propietarios de los objetos existentes.
- **Credenciales.** Ninguna contraseña está en archivos versionados ni se imprime.
  - `DATABASE_URL` es la URL del rol de la api, que usa la API en ejecución y la semilla.
  - `DATABASE_URL_MIGRACIONES` es la del rol de migraciones. `prisma.config.ts` la usa en `migrate deploy`, `migrate dev`, `migrate reset` y `studio`; si falta, usa `DATABASE_URL`, como antes.
  - `DATABASE_URL_ADMIN` es la de un superusuario, solo para `db:roles`.
  - `.env.example` trae marcadores de esas variables.
- **Docker Compose** no cambia. `POSTGRES_USER` sigue siendo el superusuario administrador de la imagen. Los roles se crean con `npm run db:roles`, porque sus contraseñas no deben vivir en el `docker-compose.yml` versionado y los scripts de inicio de la imagen no se ejecutan sobre un volumen ya creado.
- **CI** (`.github/workflows/ci.yml`).
  - Genera contraseñas aleatorias en cada ejecución, las enmascara y las pasa por `GITHUB_ENV`.
  - Ejecuta `db:roles`, migra con el rol de migraciones, repite `db:roles`, siembra con el rol de la api y corre las e2e.
  - `DATABASE_URL_ADMIN` y `DATABASE_URL_E2E` son el superusuario efímero del servicio de PostgreSQL del job.
- **E2E** (`scripts/pruebas-e2e.mjs`).
  - `DATABASE_URL_E2E` debe ser un superusuario; el script lo comprueba.
  - En cada corrida recrea la base `_e2e` y crea o actualiza `almacenity_migraciones_e2e` y `almacenity_app_e2e` con contraseñas aleatorias que no se imprimen. Llevan otro nombre porque los roles son del clúster: los de desarrollo no deben cambiar de contraseña en cada corrida.
  - Migra con el rol de migraciones, ajusta los privilegios y siembra y prueba con el rol de la api. El entorno de las pruebas no recibe la URL del superusuario.
  - Hasta 15g, al rol de migraciones e2e se le concedía `SET ON PARAMETER almacenity.permitir_varias_empresas`, porque la prueba de la fase 1 cambiaba ese parámetro. 15g retiró el parámetro, la concesión y la restricción.
- **Pruebas.**
  - `apps/api/test/privilegios-base.e2e-spec.ts`, conectada como el rol de la api, comprueba:
    - que no es superusuario ni tiene `BYPASSRLS`, `CREATEROLE`, `CREATEDB` ni replicación;
    - que no es dueño de objetos, esquemas ni de la base, ni miembro del rol de migraciones;
    - sus privilegios exactos por tabla, esquema y secuencia;
    - que no puede crear o borrar tablas, agregar columnas, quitar restricciones, crear índices o funciones, desactivar triggers, activar RLS, vaciar tablas, cambiar propietarios, permitir varias empresas, crear empresas, leer el historial de migraciones ni adoptar el rol de migraciones;
    - que sí puede insertar con secuencia, actualizar, leer con `FOR UPDATE`, borrar y tomar bloqueos asesores.
  - Con el rol de migraciones comprueba que es dueño de todas las tablas y secuencias y que puede ejecutar DDL.
  - Las preparaciones de prueba que necesitan DDL, `TRUNCATE` o escribir en `empresas` usan una conexión propietaria (`test/propietario.ts`): repetición de migraciones, triggers de prueba, semilla y limpieza de la empresa B, y transacciones SQL revertidas. Las peticiones a la API siguen con el rol de la api.
  - Simulación del paso de desarrollo en una base `_e2e` desechable: migrar y sembrar como superusuario, ejecutar `db:roles`, volver a migrar con el rol de migraciones, repetir `db:roles` y correr la prueba de privilegios. Todo pasó; la base y los roles de la simulación se eliminaron después.
- **Para la base de desarrollo** (no se aplicó):
  1. Respaldar la base.
  2. Agregar a `apps/api/.env` las tres URL, con contraseñas propias.
  3. Ejecutar `npm run db:roles`, `npm run db:deploy` y otra vez `npm run db:roles`.
  4. Reiniciar la API.

  Mientras no se haga, `DATABASE_URL` puede seguir apuntando al superusuario y todo funciona como antes.
- **Límites.**
  - `CREATEDB` del rol de migraciones solo hace falta en desarrollo.
  - El rol `almacenity_plataforma` y su conexión separada llegaron con la subfase 15a (sección 10.1).
  - Mientras RLS no esté activo (fase 11), el rol de la api sigue viendo todas las filas: el aislamiento depende de las consultas de las fases 9.
- **Resultados:** Prisma validate, build, lint, formato y tipos sin errores; unitarias de la api, 78 suites y 1116 pruebas en verde; e2e en modo estricto con el rol de la api, 82 suites y 1889 pruebas en verde; simulación del paso de desarrollo completa.

### 7.3 Cómo se fija y se limpia el contexto

- La empresa del contexto la determina siempre el servidor:
  - en rutas privadas, a partir del token firmado por la API y revalidada en cada petición contra el usuario o la membresía en la base (usuario activo, pertenece a esa empresa, empresa con acceso permitido);
  - en rutas públicas, a partir del host o la ruta, buscados en `empresas`.

  Nunca se toma de cabeceras, cuerpo ni parámetros enviados por el cliente.
- La empresa resuelta se guarda en un contexto asíncrono (`AsyncLocalStorage`) junto al usuario.
- Toda consulta a tablas de empresa corre dentro de una transacción cuya primera sentencia es `SELECT set_config('app.empresa_id', $1, true)`, con el valor como parámetro y no concatenado.
- El tercer argumento `true` hace el valor local a la transacción: PostgreSQL lo descarta en `COMMIT` o `ROLLBACK` y la conexión vuelve al pool sin contexto.
- Nunca se usa `SET` de sesión. Una conexión reutilizada sin `set_config` ve cero filas, por la política de 7.1.

### 7.4 Prisma y las transacciones existentes

`PrismaService` expone un cliente envuelto (extensión de Prisma) con tres comportamientos:

1. **Consultas sueltas** (`this.prisma.x.findMany`, `$queryRaw` fuera de transacción): se ejecutan como transacción por lotes `[set_config, consulta]` en la misma conexión.
2. **Transacciones interactivas** (`$transaction(async tx => …)`): el envoltorio ejecuta `set_config` como primera sentencia del `tx` antes de llamar a la función del repositorio. Las opciones existentes (`maxWait`, `timeout`, `RepeatableRead`) se conservan; `set_config` no cambia el nivel de aislamiento porque no lee datos.
3. **Transacciones por lotes** (`$transaction([...])`): el envoltorio antepone `set_config` al arreglo.

**Transacciones anidadas.** Prisma no anida transacciones interactivas. El patrón actual pasa `tx` hacia abajo (`ReservasService`, `MovimientosService.aplicarMovimientos`, repositorios con `tx: Transaccion = this.prisma`), y el contexto ya está fijado en ese `tx`. El riesgo son los 18 métodos con valor por defecto `this.prisma`: si alguno se llama dentro de una transacción sin recibir `tx`, corre en otra conexión. Con el envoltorio sigue aislado por empresa, pero queda fuera de la transacción y de sus bloqueos. Hay que revisarlos uno por uno en la fase de cada módulo.

**Consultas raw.** RLS se aplica en el servidor, así que cubre `$queryRaw`, `$executeRaw` y `SELECT … FOR UPDATE` legítimos sin cambios en el SQL. Una fila de otra empresa no aparece y no se bloquea. Esto vale mientras la consulta no cambie `app.empresa_id` ni sea construida con texto del cliente (7.7). Cada consulta agrega además `empresa_id` explícito en filtros y uniones para usar los índices `(empresa_id, …)`.

**Modo estricto en pruebas.** En pruebas unitarias y e2e, el envoltorio lanza un error si una operación sobre una tabla de empresa llega sin contexto. Así se detecta un olvido antes de activar RLS, en vez de ver resultados vacíos.

**Verificación de la fase 5** (Prisma 7.10 con `@prisma/adapter-pg`, sondeo sobre la base e2e con un pool de `pg` que registra cada sentencia y el proceso de PostgreSQL que la ejecuta):

- La extensión `query.$allOperations` intercepta operaciones de modelos, `$queryRaw`, `$executeRaw` y `$queryRawUnsafe`, también dentro de transacciones interactivas y por lotes.
- `$transaction([set_config, consulta])` y una transacción interactiva que empieza con `set_config` corren en una sola conexión, con `set_config` como primera sentencia después de `BEGIN` (y después de `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ` cuando se pide). El valor desaparece al terminar la transacción.
- **Con la API pública, el gancho no sabe si la operación ya está dentro de una transacción.** El patrón habitual (envolver cada operación en su propio `[set_config, consulta]`) parte un lote de la aplicación en varias transacciones en conexiones distintas: se pierde la atomicidad del lote.
- Prisma entrega al gancho un parámetro interno, `__internalParams.transaction`, que vale `null` fuera de transacción, `{ kind: "itx", … }` en una interactiva y `{ kind: "batch", index, … }` en un lote. Un prototipo que solo envuelve cuando vale `null`, e inicia con `set_config` las transacciones interactivas y por lotes de la aplicación, cumple los cuatro caminos en la misma conexión. Ese parámetro no está documentado y puede cambiar entre versiones de Prisma.
- Costo medido en local (300 repeticiones, media por operación): `findFirst` 0,35 → 1,18 ms; `SELECT 1` con `$queryRaw` 0,14 → 0,47 ms; `findMany` de 20 variantes con producto 1,00 → 2,12 ms.

**Decisión D11 (aprobada por el dueño): opción (c), sin extensión de Prisma ni parámetros internos.** Implementación de la fase 5 (`apps/api/src/prisma/prisma.service.ts`):

- `enEmpresa(fn, opciones)`: transacción interactiva cuya primera sentencia, después de `BEGIN` y de `SET TRANSACTION ISOLATION LEVEL` si se pide, es `SELECT set_config('app.empresa_id', $2, true)` con la empresa del contexto de la petición (fase 4). Conserva `isolationLevel`, `maxWait` y `timeout`.
- `enEmpresaPorLotes(construir, opciones)`: antepone `set_config` al lote y quita su resultado; sigue siendo una sola transacción atómica en una conexión, con `isolationLevel` si se pide.
- `conTransaccion(tx, fn)`: reutiliza el `tx` recibido o abre `enEmpresa`. Los métodos de repositorio que antes tenían `tx: Transaccion = this.prisma` lo usan.
- `fueraDeEmpresa(motivo, fn)` y `enTransaccionFueraDeEmpresa(motivo, fn, opciones)`: consultas sin empresa, solo con un motivo de la lista cerrada `MOTIVOS_SIN_EMPRESA`: `validacion-de-sesion` (guard y tiempo real), `salud`, `resolucion-de-empresa` y `ruta-publica-hasta-fase-13`. Este último lo usa `enEmpresaPublica` en el catálogo, la configuración, el registro y el inicio de sesión, siempre con la empresa resuelta por el subdominio. `inicio-de-sesion` se retiró con la fase 6b.
- **Prohibición estática:** una regla `no-restricted-syntax` de ESLint en `apps/api/src` (salvo `src/prisma` y las pruebas) rechaza cualquier `this.prisma.<x>` distinto de esos métodos y cualquier uso de `this.prisma` como valor.
- **Modo estricto** (`CONTEXTO_EMPRESA_ESTRICTO=true`, activado por `test/entorno-e2e.ts`): `enEmpresa` o un lote sin empresa en el contexto lanza `MENSAJE_SIN_CONTEXTO`; abrir `enEmpresa`, un lote o una consulta sin empresa mientras ya hay una transacción en curso lanza `MENSAJE_TRANSACCION_ANIDADA`, en vez de usar otra conexión. Fuera del modo estricto ambos casos solo registran una advertencia y conservan el comportamiento anterior. La suite completa en modo estricto encontró un caso real, la verificación de correo dentro de `actualizarUsuario`, que ahora recibe el `tx`.
- **Pruebas** (`apps/api/test/contexto-prisma.e2e-spec.ts`, solo sobre la base `_e2e`, con un pool de `pg` que registra cada sentencia y su proceso de PostgreSQL): lectura, escritura y raw parametrizado; rollback de transacción interactiva y de lote; `RepeatableRead` y `timeout`; `set_config` primero y una sola conexión y un solo `BEGIN` por transacción; el valor no sobrevive en la conexión reutilizada; reutilización del `tx`; modo estricto.
- **Costo medido** en local (media de 300 repeticiones, en ms por operación, sin y con contexto): `findFirst` 0,42 → 0,94; `$queryRaw` `SELECT 1` 0,15 → 0,72; `findMany` de 20 variantes con producto 1,04 → 1,51; lote `findMany` + `count` 0,76 → 1,72; transacción interactiva de dos consultas 0,84 → 1,11. `fueraDeEmpresa` no abre transacción (0,23 ms en `findFirst`).
- **Límites:** la detección de transacciones anidadas actúa en tiempo de ejecución, así que solo cubre los caminos que ejercitan las pruebas; las consultas sin empresa siguen sin `set_config` hasta las fases 11 y 13; sin RLS, `set_config` todavía no filtra filas.

### 7.5 Lo que RLS no cubre

| Elemento | Medida |
|---|---|
| SQL arbitrario con credenciales de la aplicación | Fuera de la garantía (7.0 y 7.8); se reduce con los controles de 7.7 |
| Llaves foráneas | Las comprobaciones de llave foránea no pasan por RLS; se usan llaves compuestas `(empresa_id, id)` hacia el padre |
| Bloqueos asesores | Clave con la empresa en las reglas por empresa: `hashtextextended('<tabla>.numero', empresa_id)` (fase 7) y `hashtextextended('usuarios.duenos_activos', empresa_id)` (fase 8). Las reglas aún globales conservan una clave global hasta su fase (inventario en la sección 8) |
| Triggers y funciones | Corren con el rol y el contexto de la sentencia que los dispara; `excepciones_pago_validar_factura` debe comparar también la empresa. Toda función `SECURITY DEFINER` futura fija `search_path` y valida la empresa por sí misma |
| Archivos | Prefijo por empresa y acceso con guard (sección 9) |
| `Subject` de tiempo real | Filtro por empresa en memoria |
| Límites de peticiones | `trackerPorIpYTelefono` incluye la empresa |
| Respaldos y réplicas | Contienen todas las empresas; su acceso se controla fuera de la base |

### 7.6 Costo

Cada consulta suelta pasa de un viaje a la base a una transacción corta (`BEGIN`, `set_config`, consulta, `COMMIT`). Con el volumen esperado (decenas de pedidos al día por empresa) es aceptable, pero se mide en la fase 5 antes de seguir.

### 7.7 Amenazas y controles

| Amenaza | Control |
|---|---|
| Consulta legítima que olvida filtrar por empresa | RLS con `FORCE` (7.1), modo estricto en pruebas (7.4) y suite de aislamiento (sección 12) |
| Cliente que envía el identificador, número o código de otra empresa | Contexto derivado del servidor (7.3); RLS oculta la fila; llaves foráneas compuestas impiden enlazarla |
| Cliente que intenta elegir la empresa (cabecera, cuerpo, parámetro) | La empresa nunca se lee de la petición: sale del token revalidado o de la empresa resuelta por la URL, y ambos deben coincidir (sección 6.2) |
| Token válido de un usuario desactivado o que ya no pertenece a la empresa | Revalidación de usuario, membresía y estado de la empresa en cada petición, como hoy hace el guard con usuario y permisos |
| Contexto que sobrevive en una conexión reutilizada del pool | Solo `set_config(..., true)` local a la transacción; prohibido `SET` de sesión; pruebas con pool de una conexión (abajo) |
| Inyección SQL | Solo `$queryRaw` y `$executeRaw` con plantillas parametrizadas; prohibidos `$queryRawUnsafe` y `$executeRawUnsafe`; `set_config` siempre con el valor como parámetro. Una comprobación en CI (regla de lint o búsqueda) falla si aparecen las variantes `Unsafe`, o `set_config`/`SET app.` fuera del envoltorio |
| SQL raw nuevo o modificado sin revisión | Inventario de las consultas raw actuales (unas 43). Cada una se revisa en la fase de su módulo con una lista: parametrizada, `empresa_id` explícito, ejecutada con el `tx` correcto y sin tocar `app.empresa_id`. Toda consulta raw nueva pasa la misma revisión en el PR |
| Privilegios excesivos del rol de aplicación | Mínimo privilegio (7.2): sin DDL, sin ser dueño, sin `BYPASSRLS`, solo las tablas y secuencias necesarias |
| Uso de credenciales de migración por la API | Rol de migraciones separado; sus credenciales solo en el despliegue y nunca en el entorno de ejecución de la API |
| Acceso de soporte o plataforma a datos de una empresa | Rol y credenciales separados; acceso temporal y registrado según D6 (sección 10) |
| Falta de trazabilidad ante un incidente | Auditoría: cada petición registra empresa, usuario y ruta; los rechazos de `WITH CHECK` y los 404 por recursos de otra empresa se registran como eventos de seguridad; los accesos de plataforma y soporte quedan en `accesos_soporte`; los registros no incluyen secretos ni datos personales innecesarios |

Pruebas de aislamiento específicas de RLS (además de las de la sección 12):

- **Conexiones reutilizadas:** con un pool de una sola conexión, una petición de la empresa A seguida de una de B (y al revés) ve solo los datos de cada una. Lo mismo después de una transacción que termina en error o `ROLLBACK`, para comprobar que el contexto no sobrevive.
- **Conexión sin contexto:** con `almacenity_app` y sin `set_config`, cada tabla de empresa devuelve cero filas y rechaza inserciones.
- **Concurrencia:** peticiones simultáneas de A y B con un pool pequeño no mezclan resultados.
- **Escrituras cruzadas:** con contexto de A, insertar o actualizar con `empresa_id` de B falla por `WITH CHECK`, y referenciar un `id` de B falla por la llave compuesta.
- **Rol efectivo:** la API en pruebas se conecta como `almacenity_app` y una prueba verifica que ese rol no es superusuario, no tiene `BYPASSRLS` y no es dueño de las tablas.

### 7.8 Fuera de la garantía y alternativa más fuerte

Este diseño **no garantiza** aislamiento frente a:

- inyección SQL o ejecución de código en el proceso de la API;
- dependencias comprometidas que corren dentro de la API;
- robo de las credenciales de la aplicación (`DATABASE_URL`), de las de migración o de plataforma;
- personas con acceso administrativo al servidor, a la base, a sus respaldos o a sus réplicas.

En todos esos casos, quien controle la sesión del rol de aplicación puede fijar cualquier `app.empresa_id`. La protección frente a ellos depende de los controles de 7.7 (reducir la probabilidad), de la gestión de secretos y de la operación de la infraestructura. RLS no la aporta.

Si un cliente exige que un fallo o compromiso de la aplicación no pueda exponer sus datos a otras empresas, la alternativa es **una base de datos y credenciales propias por empresa, servidas por una instancia de la aplicación dedicada a esa empresa**. Solo así el proceso que atiende a una empresa no tiene credenciales para leer a otra.

- Una base separada por empresa compartiendo un mismo proceso de API no basta: ese proceso guardaría las credenciales de todas las bases.
- Asignar un rol de base por empresa con `SET ROLE` desde un proceso compartido tampoco basta: el proceso necesitaría permiso para asumir todos esos roles.

Como el esquema y el código son los mismos (sección 3), esa modalidad podría ofrecerse más adelante a clientes concretos, con el costo operativo descrito en la alternativa B.

## 8. Claves únicas, numeración y llaves foráneas

| Hoy | Objetivo |
|---|---|
| `productos.codigo`, `variantes.codigo` | Únicos por `(empresa_id, codigo)` |
| `lower(categorias.nombre)` | Único por `(empresa_id, lower(nombre))` |
| `cuartos.nombre` y `ubicaciones_cuarto_fkey` por nombre | Únicos por `(empresa_id, nombre)`; llave `(empresa_id, cuarto) → cuartos(empresa_id, nombre)`, conservando `ON UPDATE CASCADE` y `ON DELETE RESTRICT` |
| `ubicaciones (cuarto, caja)` | `(empresa_id, cuarto, caja)` |
| `usuarios.telefono`, `usuarios.correo` | Por empresa desde la fase 6b (D1, opción 1), implementada con la segunda parte de la fase 13 (sección 6.1). Los índices conservan sus nombres. D44 y D45 preveían pasarlos a `identidades`, únicos globales; D97 los reemplazó y no se implementaron |
| `Pedido.numero` autoincremental global | Único por `(empresa_id, numero)`, asignado como mayor + 1 bajo bloqueo por empresa, igual que las facturas hoy |
| `Factura.numero` | Único por `(empresa_id, numero)`; bloqueo por empresa |
| Claves de idempotencia | Siguen siendo UUID únicos globales; la comparación con el reintento incluye la empresa |
| `suscripciones_push.endpoint` | Global (un dispositivo); la fila guarda la empresa del miembro |
| `usuarios (id)` como destino de llaves | Clave única adicional `(empresa_id, id)` (fase 6c, implementada) |
| `usuario_permisos.usuario_id`, `usuario_permisos_historial.usuario_id`, `suscripciones_push.usuario_id` | Llaves compuestas `(empresa_id, usuario_id) → usuarios(empresa_id, id)` en reemplazo de las simples (fase 6c, sección 4.2) |
| Las 22 llaves de tablas de negocio hacia `usuarios` (sección 4.4), incluida `clientes.usuario_id` | Llaves compuestas `(empresa_id, columna) → usuarios(empresa_id, id)` en reemplazo de las simples (fase 6d, implementada) |
| Llaves de autor `usuario_permisos.asignado_por` y `usuario_permisos_historial.realizado_por` | Simples hacia `usuarios.id` hasta la fase 16. D6 admite autores de plataforma, así que esa fase agrega una columna separada hacia `operadores_plataforma` en vez de volverlas compuestas |

Las rutas que buscan por número (`/pedidos/:numero`, `/facturas/:numero`, `/mis-pedidos/:numero`, facturar, cobro, empaque, entregas y devoluciones) buscan por empresa y número; con RLS el filtro de empresa es implícito, pero los índices únicos compuestos lo vuelven eficiente.

**Implementación de la fase 7** (migración `20261204120000_numeros_por_empresa`, solo DDL, posterior a `20261203120000_empresa_usuario_negocio`):

- **Unicidad.**
  - `pedidos_empresa_id_numero_key` y `facturas_empresa_id_numero_key` reemplazan a los únicos globales `pedidos_numero_key` y `facturas_numero_key`.
  - `pedidos.numero` deja de tener `DEFAULT nextval(...)` y se elimina la secuencia `pedidos_numero_seq`.
  - Los números existentes no cambian: la migración no escribe filas, y la empresa 1 sigue desde su máximo actual.
- **Asignación** (`apps/api/src/ventas/numeracion.ts`): mayor + 1 de la empresa, bajo `pg_advisory_xact_lock(hashtextextended('<tabla>.numero', empresa_id))`.
  - El bloqueo de cada documento es por empresa: dos empresas no se esperan entre sí, y dentro de una empresa las creaciones simultáneas se serializan.
  - El pedido toma la empresa de su cliente y la guarda de forma explícita. Su número se pide justo antes de insertarlo, después de las reservas, para mantener corto el bloqueo.
  - La factura toma la empresa del pedido bloqueado y también la guarda de forma explícita.
  - Las llaves de las fases 6 y 6d ya exigían que esas empresas coincidieran.
  - Las semillas de demostración y las de pruebas numeran igual, con la empresa 1 o con la de B.
- **Lo que se adelanta de las fases 9b y 9c.** Solo las búsquedas y bloqueos privados por número, que sin la empresa serían ambiguos. Filtran por la empresa validada de la petición con `empresaExigida()` (`comun/contexto`), que falla si no hay contexto en vez de buscar en todas las empresas:
  - `bloquearPedido`, que usan facturar, anular, editar, cancelar, empacar, las entregas y las devoluciones;
  - `buscarPedidoGestion` por número;
  - `empaque.buscarPorNumero` y `devoluciones.buscarPedidoParaDevolucion`;
  - `facturas.buscarDetalle` y `buscarParaAnular`;
  - en finanzas, `bloquearFacturaCobrable`, `bloquearFacturaConSaldo` y `buscarCobroFactura`.

  Todas responden a rutas autenticadas: las rutas públicas (salud, configuración, catálogo, inicio de sesión y registro) no buscan por número. `buscarPedidoCliente(numero, clienteId)` no cambia, porque el cliente pertenece a una sola empresa y no puede ser ambigua.
- **Lo que sigue en las fases 9b y 9c.** Listados, reportes, búsquedas por `id` o por otros identificadores, el resto de escrituras (que siguen tomando `empresa_id = 1` por defecto) y los casos de aislamiento por ruta. Por ejemplo, la búsqueda del cliente por `clienteId` sigue sin empresa: un empleado que envía el cliente de otra empresa no crea el pedido, porque la llave compuesta de `creado_por` (fase 6d) lo rechaza, pero recibe un error de la base en vez de un 404 hasta la fase 9b. (La parte de ventas, empaque, entregas y devoluciones se hizo en la fase 9b, sección 12.)
- **Pruebas** (solo en la base `_e2e`):
  - `numeracion-empresa.e2e-spec.ts`, con la semilla de dos empresas y la API real:
    - El mismo número de pedido y de factura existe en A y en B, y cada empresa ve el suyo al consultarlo.
    - Un número repetido dentro de una empresa se rechaza en la base.
    - El siguiente número sale del máximo de la empresa, aunque la otra tenga números mayores.
    - Seis pedidos y seis facturas simultáneos de A reciben números distintos y consecutivos.
    - Con el bloqueo de numeración de A tomado, B crea su pedido sin esperar y A espera; al liberarlo, A recibe su siguiente número.
    - Los pedidos y facturas previos de A conservan sus números.
  - `migracion-numeros-por-empresa.e2e-spec.ts`: la migración solo cambia índices, el valor por defecto y la secuencia. Al repetirse sobre filas existentes, en una transacción revertida, conserva números y datos.
  - Pruebas anteriores ajustadas:
    - las que crean pedidos directamente piden el número con `numeroPedidoNuevo` (`test/numeracion-prueba.ts`);
    - las que buscan por número usan `empresaId_numero` con la empresa 1;
    - las de las fases 2a, 3 y 6 ya no exigen números globales.
- **Resultados:** e2e en modo estricto, 75 suites y 1771 pruebas en verde; unitarias de la api, 77 suites y 1109 pruebas en verde; Prisma validate, build, lint, formato y tipos sin errores; la base `_e2e` coincide con `schema.prisma`.

**Implementación de la fase 8** (bloqueos asesores; sin migración):

Inventario de cada `pg_advisory_xact_lock` del código, con la regla que protege y su ámbito:

| Bloqueo y clave | Dónde | Regla que protege | Ámbito antes | Ámbito tras la fase 8 |
|---|---|---|---|---|
| `hashtextextended('pedidos.numero', empresa_id)` | `ventas/numeracion.ts` (crear pedido); `prisma/numeracion-semilla.ts` | Número de pedido = mayor + 1 sin repetir | Por empresa desde la fase 7 | Sin cambio. Empresa del cliente del pedido |
| `hashtextextended('facturas.numero', empresa_id)` | `ventas/numeracion.ts` (facturar); semillas | Número de factura = mayor + 1 sin repetir | Por empresa desde la fase 7 | Sin cambio. Empresa del pedido bloqueado |
| `hashtextextended('usuarios.duenos_activos', empresa_id)` | `seguridad.repository.bloquearDuenosActivos` | Debe quedar al menos un dueño activo | Global (`usuarios.roles_activos`) | **Por empresa**. Empresa del usuario afectado, leída de su registro y no de la solicitud (`usuarios.empresa_id` no cambia, fase 6c). El conteo de dueños activos también pasa a ser de esa empresa |
| `hashtextextended('usuarios.roles_activos', 0)` | `seguridad.repository.bloquearDesarrolladoresActivos` | Debe quedar al menos un desarrollador activo | Global | **Global**. Ahora solo se toma cuando el usuario afectado es desarrollador. El rol es de plataforma hasta D6 y la fase 16 |
| `hashtextextended(clave_idempotencia, 0)` | `ventas.repository.bloquearClave` (crear pedido) | Un reintento con la misma clave devuelve el mismo pedido | Global | **Global**. `pedidos.clave_idempotencia` es único global (sección 8) |
| `hashtextextended(clave_idempotencia, 1)` | `finanzas.repository.bloquearClave` (registrar pago) | Un reintento con la misma clave devuelve el mismo pago | Global | **Global**. `pagos.clave_idempotencia` es único global |
| `hashtextextended(clave_idempotencia, 3)` | `excepciones.repository.bloquearClave` (acción de excepción) | Un reintento con la misma clave devuelve el mismo evento | Global | **Global**. `excepciones_pago_eventos.clave_idempotencia` es único global |
| `hashtextextended('cliente-telefono:' \|\| dígitos, empresa_id)` | `clientes.repository.bloquearTelefono` (crear cliente) | No hay dos clientes activos con el mismo teléfono, y el teléfono no es de un empleado | Global | **Global** en la fase 8; **por empresa desde la fase 9b**, junto con la búsqueda de clientes por teléfono. La comprobación de que el teléfono no sea de un empleado también es por empresa desde la fase 6b (D1, opción 1) |
| `pg_advisory_xact_lock(7302, empresa_id)` | `inventario.repository.bloquearUbicaciones` (crear, renombrar y asignar cuartos y cajas) | Cuartos y cajas sin repetirse sin distinguir mayúsculas | Global | **Global** en la fase 8; **por empresa desde la fase 9a**, junto con las búsquedas sin distinguir mayúsculas, que ahora filtran por la empresa del contexto |

Decisiones:

- **Claves de idempotencia.** Siguen con bloqueo global, porque su unicidad es global y dos empresas que usaran la misma clave chocarían en el mismo índice. El aislamiento del reintento no depende del bloqueo: la comparación con la fila existente incluye a quien hace la acción (`creado_por`, `recibido_por` o `registrado_por`), que es siempre un usuario de una sola empresa (D1a). Una misma clave usada desde otra empresa responde 409, sin datos de la fila existente.
- **Último dueño activo.** Se coordina por empresa: bajas simultáneas de los dueños de una empresa se serializan, y una empresa no espera a otra. Cuenta solo los dueños activos de la empresa del usuario afectado. Esta fase adelanta así ese punto de la 9e. El resto de la gestión de usuarios, como las búsquedas por `id`, sigue global hasta la 9e.
- **Orden de bloqueos al cambiar rol o estado.** Primero el de dueños de la empresa, después la fila del usuario y, si el usuario es desarrollador, el global de desarrolladores. Nadie toma el bloqueo de una empresa mientras tiene el global, así que no hay ciclos de espera.
- **Pagos de otras empresas.** Mientras la escritura de pagos no lleve la empresa (fase 9c), un pago registrado por la API para una factura de otra empresa falla por la llave compuesta de la fase 6. La prueba de idempotencia registra el pago en la empresa 1 y usa la misma clave desde B. (Resuelto en la fase 9c: el pago guarda la empresa del contexto.)
- **Pruebas** (`apps/api/test/bloqueos-empresa.e2e-spec.ts`, solo en la base `_e2e`, con la semilla de dos empresas):
  - Dos bajas simultáneas de los dos dueños de B: una responde 200, la otra 400 con «Debe quedar al menos un dueño activo», y queda un dueño activo.
  - El único dueño de B no se puede desactivar, aunque A tenga dueños activos.
  - Con el bloqueo de dueños de A tomado, un cambio de rol en B termina y uno en A espera hasta liberarlo.
  - Con el bloqueo global de desarrolladores tomado, cambiar el rol de un desarrollador de B espera.
  - Dos registros simultáneos de un pago con la misma clave devuelven el mismo pago (201 y 200), y la misma clave usada por un distribuidor de B responde 409 sin datos de A.
  - Las pruebas existentes del último desarrollador y del último dueño dentro de la empresa 1 se conservan.
- **Resultados:** e2e en modo estricto, 76 suites y 1776 pruebas en verde; unitarias de la api, 77 suites y 1109 pruebas en verde; build, lint, formato y tipos sin errores.

**Implementación de la fase 6** (migración `20261201120000_empresa_unicos_llaves`, solo DDL):

- **Únicos por empresa.** Cada índice conserva su nombre, para que `restriccionUnica` y los mensajes 409 de los servicios lo sigan reconociendo:
  - `productos_codigo_key` y `variantes_codigo_key`: `(empresa_id, codigo)`.
  - `categorias_nombre_key`: `(empresa_id, nombre)`.
  - `categorias_nombre_minusculas_key`: `(empresa_id, lower(nombre))`. Sigue siendo SQL manual, que Prisma no representa.
  - `cuartos_nombre_key`: `(empresa_id, nombre)`.
  - `ubicaciones_cuarto_caja_key`: `(empresa_id, cuarto, caja)`.

  No cambian: teléfono y correo, números de pedido y factura (fase 7), claves de idempotencia y `variantes (producto_id, nombre)`, que ya es por producto.
- **Destinos de las llaves.**
  - `(empresa_id, id)` es única en los 12 padres referidos por `id`: clientes, categorías, ubicaciones, productos, variantes, pedidos, detalles, facturas, pagos, cuadres, excepciones y devoluciones.
  - Tres únicos pasan a incluir la empresa, con el mismo papel que antes: `pagos (empresa_id, id, factura_id)`, `excepciones_pago (empresa_id, id, pago_id)` y `excepciones_pago_eventos (empresa_id, id, excepcion_id)`.
  - En el lado hijo de las relaciones uno a uno, Prisma exige un único con las mismas columnas de la llave:
    - nuevos: `facturas (empresa_id, pedido_id)` y `reembolsos_pago (empresa_id, pago_id)`;
    - con empresa en lugar de los anteriores: `excepciones_pago (empresa_id, pago_id, factura_id)`, `reembolsos_pago (empresa_id, excepcion_id, pago_id)` y `reembolsos_pago (empresa_id, evento_id, excepcion_id)`.

    Los únicos simples `facturas.pedido_id`, `excepciones_pago.pago_id` y `reembolsos_pago.pago_id`, `excepcion_id` y `evento_id` se conservan porque el código busca por ellos.
- **24 llaves compuestas** `(empresa_id, columnas…) → padre (empresa_id, …)`, con el mismo nombre que antes:
  - Todas son `ON DELETE RESTRICT`.
  - `ubicaciones_cuarto_fkey`, ahora `(empresa_id, cuarto) → cuartos (empresa_id, nombre)`, conserva `ON UPDATE CASCADE`, así que renombrar un cuarto renombra sus cajas.
  - Las otras 23 pasan de `ON UPDATE CASCADE` a `ON UPDATE RESTRICT`. Los `id` nunca se actualizan, y en cascada un cambio de `empresa_id` en un padre arrastraría a sus hijas a otra empresa.
  - Por la cascada que conserva `ubicaciones_cuarto_fkey`, un cambio de `empresa_id` en un cuarto sí arrastraría sus cajas. Las cajas con productos lo impiden, por la llave restrictiva de `productos`. Ningún código cambia `empresa_id`.
  - Las cuatro llaves opcionales (`productos.ubicacion_id`, `producto_fotos.variante_id`, `movimientos_inventario.pedido_id` y `pagos.cuadre_id`) son `MATCH SIMPLE`: con la columna en nulo no se comprueban. Prisma 7.10 las acepta con `empresaId` obligatorio y la columna opcional.
  - Las llaves hacia `usuarios` y `empresas` no cambian (fases 6c, 6d y 16).
- **Código.**
  - `buscarProductoPorCodigo` pasa de `findUnique` a `findFirst` por código, igual de global que antes, hasta que la fase 9a agregue la empresa. (Hecho en la fase 9a: ahora filtra por la empresa del contexto.)
  - Las semillas y las pruebas que buscaban por `codigo`, `nombre` o `cuarto_caja` usan la clave compuesta con `EMPRESA_INICIAL_ID`.
  - Hasta la fase 9a, las comprobaciones previas de los servicios siguen buscando en todas las empresas: código de producto, categorías, y cuartos y cajas sin distinguir mayúsculas bajo el bloqueo `7302`. Con una sola empresa no cambia nada. En pruebas, la API todavía no deja usar en una empresa un código o nombre que solo exista en otra, aunque la base ya lo admite. (Resuelto en la fase 9a.)
- **Datos existentes.**
  - La migración no escribe filas. Cada `ADD CONSTRAINT` valida todas las filas existentes: no hay `NOT VALID`.
  - La base `_e2e`, creada solo con migraciones, coincide con `schema.prisma`: `prisma migrate diff` da una migración vacía.
  - Verificación de solo lectura sobre la base de desarrollo `almacenity`, en una transacción `READ ONLY`:
    - Su última migración aplicada es `20261127120000_cuotas_factura`, así que aún no tiene `empresa_id`. Al aplicar la fase 2a, la columna vale 1 en todas las filas.
    - Con esa empresa constante, ninguna fila incumple las 24 llaves y no hay duplicados en las 6 unicidades.
- **Pruebas** (solo en la base `_e2e`):
  - `test/aislamiento-restricciones.e2e-spec.ts`, con la semilla de dos empresas:
    - B repite el código de producto y el de variante, el nombre de categoría y el de cuarto, y la caja de A.
    - Dentro de B y dentro de A esos valores siguen sin repetirse; el nombre de categoría tampoco se repite cambiando mayúsculas. El error conserva la restricción que traduce el servicio (`productos.codigo`, `variantes.codigo`, `categorias.nombre_minusculas`, `cuartos.nombre`, `ubicaciones.cuarto_caja`).
    - Cada una de las 24 llaves rechaza una fila de B que apunta a un padre de A y acepta la misma fila con el padre de B. En `excepciones_pago_factura_id_fkey`, `reembolsos_pago_pago_id_fkey` y `reembolsos_pago_excepcion_id_pago_id_fkey`, la llave compuesta vecina puede ser la primera en rechazar.
    - `ubicaciones_cuarto_fkey` renombra en cascada solo las cajas de la misma empresa y sigue impidiendo borrar un cuarto con cajas.
  - `test/migracion-empresa-unicos-llaves.e2e-spec.ts`:
    - La migración es solo DDL.
    - Definiciones de los índices.
    - Llaves compuestas, validadas y con sus acciones.
    - Llaves hacia `usuarios` sin cambios.
    - Repetición sobre filas existentes de la empresa 1 en las 20 tablas, incluidas las inmutables: restaura el estado anterior en una transacción revertida, aplica la migración y compara huellas.
    - La migración falla, sin cambiar nada, si una fila apunta a un padre de otra empresa.
  - La prueba de la fase 2a reconstruye su estado anterior con `DROP COLUMN … CASCADE`, porque las llaves compuestas dependen de `empresa_id`. Ahora solo exige globales los números de pedido y factura.
  - La semilla de B sigue usando valores distintos de los de A. Las filas repetidas las crea la suite de colisiones mientras corre, y `limpiarEmpresaB` las borra.
- **Resultados:** e2e en modo estricto, 71 suites y 1727 pruebas en verde; unitarias de la api, 77 suites y 1109 pruebas en verde; build, lint, formato y tipos (incluidas pruebas y semillas) sin errores.

## 9. Archivos

- Claves nuevas: `empresas/{empresaId}/productos/{id}/…` y `empresas/{empresaId}/devoluciones/{id}/…`.
- Fotos de productos: públicas, servidas solo en el subdominio de su empresa (fase 13, sección 6.1).
- Fotos de devoluciones: privadas, por ruta con guard o URL firmada.
- Los archivos existentes se copian al prefijo de la primera empresa y se actualizan sus URLs en `producto_fotos.url` y `devolucion_fotos.url` (ninguna de las dos tablas tiene trigger de inmutabilidad). Las rutas antiguas se sirven durante una ventana de transición y después se retiran.
- El adaptador de R2 usa las mismas claves (`almacenamiento-r2.md`; sin probar ni desplegar).

### 9.1 Implementación (fase 12)

- **Claves.** `comun/almacenamiento/claves-archivos.ts` es la única fuente de claves y no depende del proveedor:
  - `claveDeEmpresa(empresaId, tipo, id, archivo)` arma la clave.
  - `analizarClave` acepta solo `empresas/{id}/{productos|devoluciones}/{id}/{uuid}[-miniatura].webp` y las claves antiguas `{productos|devoluciones}/{id}/{uuid}[-miniatura].webp`.
  - Los ids van de 1 a 2147483647, sin ceros a la izquierda. El uuid está en minúsculas y las devoluciones no tienen miniatura.
  - Cualquier otro texto se rechaza: `..`, `%2e`, `%2F`, barras invertidas, rutas absolutas, otras extensiones o segmentos de más.
  - El adaptador local valida la clave al guardar (además, `wx` impide sobrescribir) y al borrar (una clave inválida no borra nada). `claveDesdeUrl` devuelve `null` si la URL no es suya o no es válida. El adaptador R2 usa las mismas claves como llaves de objeto, pero rechaza las antiguas.
- **Subida y borrado.**
  - Los servicios de fotos toman la empresa de `empresaExigida()`, nunca del cliente.
  - Al borrar, solo se elimina el archivo si su clave es de la misma empresa y del mismo producto o devolución.
  - Una clave antigua solo se acepta en la empresa inicial.
  - El registro siempre se borra.
- **Servicio de archivos.** `ServidorArchivos` reemplaza el `express.static` que servía todo `/api/archivos`. Atiende solo GET y HEAD, compara la ruta sin decodificar con `analizarClave` y envía con `sendFile` (`root` fijo, `dotfiles: 'deny'`). Una ruta inválida, de otra empresa o sin archivo responde 404.

  | Ruta | Acceso | Caché |
  |---|---|---|
  | `/api/archivos/empresas/{e}/productos/{id}/{archivo}` | Pública, solo si `e` es la empresa resuelta desde el subdominio con `EmpresaPublicaService` (fase 13, sección 6.1) | `public, max-age=31536000, immutable` |
  | `/api/archivos/privados/empresas/{e}/devoluciones/{id}/{archivo}?expira=…&firma=…` | URL firmada; sin firma válida responde 403 | `private, max-age=<segundos restantes>` |
  | `/api/archivos/empresas/{e}/devoluciones/…` | Nunca (404) | — |
  | `/api/archivos/productos/…` y `/api/archivos/devoluciones/…` | Rutas antiguas, públicas como antes, solo durante la transición | como antes |

- **URL firmada.**
  - `FotosPrivadas.urlFotoDevolucion` firma la foto solo si su clave pertenece a la empresa de la petición y a la misma devolución. La devolución ya se leyó con RLS y `empresaExigida()`.
  - La firma es HMAC-SHA256 sobre `clave\nexpira`, con una llave derivada de `JWT_SECRETO` (HMAC con el contexto `almacenity:archivos-privados:v1`), así que no hay variable nueva.
  - El vencimiento se redondea a tramos de 15 minutos más una hora de vigencia. La URL es estable dentro del tramo, el navegador la puede guardar en caché y dura entre 60 y 75 minutos.
  - El servidor no consulta la base: la firma liga la clave completa (empresa, devolución y archivo). Por eso no se agregó otro motivo a `enEmpresaPublica`.
  - Cambiar `JWT_SECRETO` invalida a la vez los tokens y las URL firmadas.
  - Las URL antiguas y las de demostración (`/demo/…`) se devuelven sin firmar.
  - La web no cambia: `<img src>` y el enlace de la galería usan la URL firmada. Si la pantalla queda abierta más de la vigencia, al abrir el enlace hay que recargar el detalle.

### 9.2 Copia de los archivos existentes

`npm run archivos:copiar` (en `apps/api/prisma/copiar-archivos-empresa.ts`, con la lógica en `copia-archivos-empresa.ts`):

- **Conexión.** Usa `DATABASE_URL_MIGRACIONES`, porque el rol propietario salta RLS. Trabaja solo con la empresa inicial y el directorio `ALMACENAMIENTO_DIRECTORIO`, o `apps/api/almacenamiento` si no se define. Imprime un resumen en JSON, nunca la URL de la base, y termina con código 1 si hay problemas.
- **Modos.**
  - `-- --verificar`: no escribe nada. Cuenta las filas pendientes y las ya migradas, y reporta orígenes faltantes, destinos distintos, archivos migrados ausentes y URLs no reconocidas.
  - Sin argumentos: copia y actualiza las URLs.
  - `-- --revertir`: vuelve a las URLs antiguas.
- **Por cada fila** de `producto_fotos` (`url` y `url_miniatura`) y `devolucion_fotos` (`url`):
  1. Las URLs que no empiezan por `/api/archivos/`, como las de demostración, se cuentan como externas y no se tocan. Una URL que no pasa `analizarClave`, que apunta a otro producto o devolución, o que es de otra empresa se reporta y se omite.
  2. Cada archivo se copia con `COPYFILE_EXCL` a un temporal, se compara su SHA-256 con el origen y se publica con `link`, que falla si el destino ya existe. Si el destino existe con el mismo hash, se reutiliza: la copia anterior quedó interrumpida. Si existe con otro contenido, se reporta y no se sobrescribe. Si falta el origen, se reporta.
  3. Solo cuando todos los archivos de la fila están verificados, `UPDATE … WHERE id = $1 AND url = <anterior>`. Si la fila cambió mientras tanto, se reporta para reintentar.
- **Seguridad y reintento.** El origen nunca se borra. Reintentar es seguro: lo ya copiado se reconoce por hash, y las filas migradas solo se verifican.

### 9.3 Procedimiento de transición, verificación y reversión

1. Respaldar la base (`pg_dump`) y el directorio de almacenamiento (`tar` o copia con `cp -a`).
2. Desplegar el código de la fase 12. Desde ese momento las fotos nuevas usan las claves de empresa, y las URLs antiguas guardadas se siguen sirviendo.
3. `npm run archivos:copiar -- --verificar`. Revisar `problemas` y resolver cada origen faltante o destino distinto antes de seguir.
4. `npm run archivos:copiar`. Repetirlo hasta que no queden problemas. Las filas con problemas conservan su URL antigua y siguen funcionando.
5. Verificar:
   - `npm run archivos:copiar -- --verificar` debe dar `pendientes: 0` y `problemas: []`.
   - `SELECT count(*) FROM producto_fotos WHERE url LIKE '/api/archivos/productos/%' OR url_miniatura LIKE '/api/archivos/productos/%'` debe dar 0, y lo mismo en `devolucion_fotos` con `'/api/archivos/devoluciones/%'`.
   - Abrir una ficha de producto, el catálogo y el detalle de una devolución con fotos.
6. Ventana de transición: las rutas antiguas siguen activas hasta que se cumplan dos condiciones:
   - la verificación del paso 5 está limpia en cada base persistente;
   - pasaron al menos 30 días, el plazo de las URLs antiguas que hayan quedado en navegadores, cachés o mensajes.

   Durante la ventana, las fotos antiguas de devoluciones siguen siendo públicas por su URL antigua, igual que antes de la fase. Esto se acepta porque esas URLs ya no se entregan y contienen un uuid.
7. Retiro, en un commit aparte: quitar la rama de claves antiguas de `ServidorArchivos.manejar` y las aceptaciones de claves antiguas al borrar y en el catálogo (rama antigua de `esFotoDeProducto`), actualizar las pruebas de transición de `archivos-empresa.e2e-spec.ts` para esperar 404, y después borrar `productos/` y `devoluciones/` del directorio (con respaldo).

**Reversión.**

- Para volver a las URLs antiguas sin cambiar de código: `npm run archivos:copiar -- --revertir`. Restaura las URLs de las filas cuya copia antigua existe con el mismo contenido. Si una foto se subió después del cambio, primero la copia a la ruta antigua, sin sobrescribir. No borra los archivos nuevos.
- Para volver al código anterior a la fase 12: ejecutar primero `--revertir`, porque el código anterior solo sirve las rutas antiguas, y después desplegar la versión anterior.
- Si se restauró un respaldo de la base anterior a la copia, sus URLs antiguas siguen funcionando, porque la copia nunca borra el origen.

**Limitaciones.**

- Si se borra una foto después de la copia, el archivo antiguo queda huérfano hasta el retiro del paso 7.
- Si una fila desaparece entre la copia y su `UPDATE`, su archivo nuevo queda huérfano.
- `/api/archivos` sigue fuera de los guards y del límite de peticiones. La ruta privada se protege con la firma, no con el token.

## 10. Soporte y plataforma

- La clase `desarrollador` solo tiene los permisos de ámbito `plataforma` del catálogo, sin acceso comercial (D156). En la plataforma, administrar empresas y suscripciones es un rol de operador, fuera de las empresas y sin acceso a sus datos por defecto.
- Con los roles por empresa (sección 5.5, implementados en las fases 23 a 27), el desarrollador deja de administrarse desde las empresas: es una clase de usuario controlada por la plataforma, sin rol de empresa, y los permisos de ámbito `plataforma` no se pueden asignar a ningún rol. Las vistas de plataforma para administrar empresas y desarrolladores quedan para las fases 15 y 16.
- **Soporte (D6, aprobada).** Los privilegios del desarrollador dentro de su propia empresa se separan del acceso a otras empresas.
  - El acceso a otra empresa es solo del soporte de plataforma: temporal, vinculado a un caso, de solo lectura por defecto y aprobado por el dueño de la empresa.
  - Las escrituras requieren una aprobación explícita aparte.
  - `accesos_soporte` registra quién accedió, a qué empresa, por qué (el caso), cuándo empezó y terminó, y qué acciones realizó. El acceso fija el contexto de esa empresa como cualquier petición.
  - Se prevé un acceso de emergencia, también auditado y con notificación posterior al dueño.
  - La duración de las sesiones de soporte no está fijada: se define antes de implementar la fase 16.
- **Planes (D4, aprobada).** La oferta inicial tiene dos planes simples en pesos colombianos (COP), con cobro mensual y límites fáciles de entender: usuarios, productos activos y almacenamiento de fotos.
  - No hay cobro por pedido en la oferta inicial.
  - Los precios y los límites numéricos no están fijados: se validan con pilotos y entrevistas.
  - Los primeros cobros se gestionan a mano. La pasarela se automatiza después de validar la recurrencia (fases 18 y 19).
- **Suspensión (D5, aprobada; precisada por D18, D20 y D21 en la sección 10.1).** Una empresa con un pago vencido tiene un período de gracia de 7 días antes de suspenderse.
  - Durante la suspensión se bloquean las escrituras y los pedidos nuevos.
  - El dueño puede entrar en modo de solo lectura, actualizar la facturación y exportar los datos.
  - El catálogo público sigue visible, con la compra desactivada.
  - La suspensión por impago es un estado distinto de la cancelación (D7): no borra ni cierra datos.
- **Exportación y cancelación (D7, aprobada).** La exportación incluye tablas y reportes en CSV, la estructura completa en JSON y las fotos en un archivo ZIP, con un manifiesto y la fecha de generación.
  - Al cancelar hay un período de descarga y una política publicada de eliminación y de vencimiento de respaldos.
  - Los datos sujetos a conservación legal no se borran de forma automática.
  - El plazo exacto de descarga y de retención no está fijado: se define con revisión legal y operativa antes de la fase 21.
- **Protección de datos (D9, aprobada como punto de partida).** Los roles se documentan según la finalidad de cada tratamiento.
  - La empresa cliente decide los fines del tratamiento de los datos de sus clientes y empleados, y Almacenity los procesa para prestar el servicio, bajo sus instrucciones.
  - Almacenity es responsable de los datos que trata para sus propias cuentas, facturación, soporte y seguridad.
  - Esta clasificación no es un dictamen legal. Los términos, la política de privacidad y el acuerdo de tratamiento de datos deben revisarse con asesoría jurídica colombiana antes de vender el servicio.
- **Recuperación (D10, aprobada).** La recuperación se diseña por empresa, pero no se anuncia un plazo garantizado hasta probar el procedimiento.
  - En la base compartida, recuperar una empresa puede requerir restaurar una copia en un entorno aislado y extraer selectivamente sus datos.
  - La primera versión puede usar un procedimiento operativo probado. Los objetivos de recuperación se publican después de medirlos.
- Las tareas de suscripción (vencimientos, avisos, suspensión) corren con el rol de plataforma y un bloqueo asesor propio, para que se ejecuten una sola vez aunque haya varias instancias.

### 10.1 Diseño y estado de implementación de la fase 15

La fase 15 se divide en subfases pequeñas; cada una es una solicitud de implementación y un commit. No adelanta nada de la fase 16: el rol de plataforma y los operadores no leen ni escriben datos de negocio de ninguna empresa.

**Reglas aprobadas (D16 a D21).**

- **D16. Funciones de plataforma privilegiadas.**
  - Crear empresas y sus roles predeterminados se hace con funciones `SECURITY DEFINER` acotadas.
  - Cada función tiene propietario controlado, `search_path` fijo y seguro, referencias cualificadas con el esquema y ningún SQL dinámico.
  - `EXECUTE` se revoca a `PUBLIC` y se concede solo al rol de plataforma.
  - El rol de plataforma no tiene escritura general sobre tablas de empresa ni `BYPASSRLS`.
  - Las funciones posteriores de suspensión y reactivación pasan la misma revisión de privilegios.
- **D17. Primer dueño.**
  - Se activa con una invitación aleatoria, de un solo uso, que vence a las 24 horas y está vinculada a la empresa y al teléfono. D85 confirma esas 24 horas como excepción a las 72 horas de las demás invitaciones de empleados (D83).
  - Solo se almacena el hash del token, que nunca aparece en logs.
  - Reenviar la invitación revoca la anterior.
  - Se entrega por un canal que compruebe el control de ese teléfono.
  - El dueño establece su contraseña al aceptar. Ningún operador define ni comunica una contraseña.
  - La emisión y la aceptación tienen límites por IP, por empresa y por teléfono o invitación, con umbrales configurables.
  - Las invitaciones viven en una tabla separada, sin lectura directa para el rol de la API.
  - Aceptar consume la invitación y crea al primer dueño con el rol Dueño predeterminado en una sola operación atómica. La empresa y el rol salen de la invitación y de la plantilla, nunca del cliente. El hash de la contraseña se calcula en la API.
  - Emitir, reenviar y aceptar invocan solo funciones `SECURITY DEFINER` acotadas, con las salvaguardas de D16.
  - La integración de envío es un requisito operativo previo a habilitar el alta en producción.
- **D18. Empresa suspendida.**
  - El dueño puede iniciar sesión y consultar, en modo de solo lectura. Empleados y clientes quedan bloqueados.
  - El catálogo público sigue visible, pero se bloquean el registro y los pedidos.
  - Las credenciales incorrectas reciben siempre el mismo error genérico, sin revelar si la cuenta existe ni su estado.
  - Solo después de validar credenciales correctas, si la empresa está suspendida y la cuenta es de un empleado o un cliente, la API responde `403 EMPRESA_SUSPENDIDA` y no emite token.
  - Las escrituras nuevas se rechazan después de confirmarse la suspensión. Una operación que ya estaba iniciada puede terminar.
- **D19. Identificador y subdominio.**
  - `identificador` es interno, estable y no reutilizable.
  - `subdominio` es un campo distinto, único y validado.
  - La migración inicial copia el valor actual de `identificador` a `subdominio`, para conservar las URL.
  - Cambiar el subdominio queda reservado a operadores de plataforma y queda auditado.
- **D20. Publicación y estado operativo.**
  - `activa` se conserva e indica si la empresa está publicada.
  - Un estado operativo separado vale `activa` o `suspendida`.
  - Una empresa suspendida sigue publicada y muestra su catálogo.
  - La cancelación sigue separada, para las fases de suscripciones y cierre de datos (18 a 21).
- **D21. Errores y subdominios reservados.**
  - Las operaciones bloqueadas por suspensión responden `403` con un código estable (por ejemplo `EMPRESA_SUSPENDIDA`).
  - Una empresa desconocida conserva el `404` genérico.
  - Los subdominios se validan como etiquetas DNS normalizadas y se rechazan los nombres reservados de infraestructura, al menos `www`, `api`, `admin`, `app`, `mail` y `status`.

**Reglas aprobadas para la subfase 15b (D22 a D42).**

- **D22. Identificador del operador.** Correo verificado, normalizado y único.
- **D23. MFA.**
  - Es obligatorio antes de permitir operaciones administrativas.
  - Se prefieren passkeys (WebAuthn) y se admite TOTP como alternativa.
  - La recuperación usa códigos de un solo uso.
- **D24. Sesiones.**
  - Duran como máximo 12 horas en total y se vencen tras 30 minutos de inactividad.
  - Se mantienen en el servidor, por dispositivo, para aplicar el vencimiento, el cierre y la revocación.
  - Restablecer la contraseña o desactivar al operador invalida todas sus sesiones.
- **D25. Credencial de aprovisionamiento.**
  - El script de alta y gestión de operadores, fuera de la API, usa una credencial de base separada, con permisos limitados a administrar `operadores_plataforma`.
  - No usa el rol de migraciones.
- **D26. Host.**
  - La plataforma se sirve en un origen reservado (por ejemplo `admin.<dominio>`), distinto de los subdominios de empresas.
  - El host enruta, pero nunca autoriza.
- **D27. Contraseña.**
  - Se guarda con Argon2id.
  - Mide como mínimo 15 caracteres, y el máximo admitido es de al menos 64.
  - Se aceptan frases de contraseña, sin reglas de composición ni rotación periódica obligatoria.
  - Se bloquean las contraseñas comunes o comprometidas.
- **D28. Límites de intentos.**
  - Cinco fallos por identificador en 15 minutos, más un límite adicional por IP.
  - Demoras progresivas, sin bloqueo permanente de la cuenta.
  - Las claves de los límites de plataforma se mantienen separadas de las de empresas.
  - En producción, los contadores se comparten entre instancias.
  - El valor del límite por IP es configurable y debe ajustarse antes de producción.
- **D29. Vencimiento del token de verificación del correo.** El token vence a las 24 horas de emitirse.
- **D30. Consumo del token de verificación.**
  - Se consume mediante una función `SECURITY DEFINER` acotada.
  - Su propietario es un rol controlado.
  - Fija un `search_path` seguro y usa referencias cualificadas.
  - No usa SQL dinámico.
  - `EXECUTE` se revoca a `PUBLIC` y se concede solo al rol de plataforma.
- **D31. Canal de envío del correo de verificación.**
  - En desarrollo local se usa un buzón SMTP local de pruebas, como Mailpit.
  - Las pruebas automatizadas conservan un canal simulado.
  - No se habilita un canal de producción hasta configurar una integración real.
- **D32. Dependencias de la verificación del correo.**
  - 15b-6 depende de 15b-4d y 15b-5.
  - 15b-4e depende de 15b-6.
  - 15b-4d conserva su dependencia de la conexión de plataforma de 15a.
- **D33. Operaciones de sesión.**
  - Se realizan mediante funciones `SECURITY DEFINER` acotadas, con los mismos controles de D30.
  - El rol de plataforma solo tiene `EXECUTE` sobre ellas, sin escritura directa sobre la tabla de sesiones.
- **D34. Identificador de sesión.** 32 bytes aleatorios en base64url. Solo se guarda su hash SHA-256.
- **D35. Transporte del identificador.** Se decide e implementa en 15b-6, no en 15b-5.
- **D36. Actividad.**
  - Toda petición autenticada que valide correctamente la sesión actualiza `ultima_actividad_en`.
  - La expiración por inactividad se aplica en el servidor.
- **D37. Sesiones simultáneas.** En la primera versión no hay límite de sesiones simultáneas por operador.
- **D38. Metadatos del dispositivo.** En la primera versión no se guardan IP, user-agent ni otros metadatos del dispositivo.
- **D39. Purga.**
  - Las sesiones cerradas o vencidas se purgan automáticamente después de 30 días.
  - La revisión de D9 se mantiene como requisito previo a producción.
- **D40. Revocación desde el aprovisionamiento.**
  - El script de aprovisionamiento no tiene un comando de revocación de sesiones.
  - Restablecer la contraseña o desactivar al operador invalida sus sesiones mediante `version_credencial`.
- **D41. Versión de credencial distinta.** La sesión se rechaza sin modificar la fila.
- **D42. Rotación al completar el MFA.**
  - Al completar el MFA se rota el identificador.
  - La nueva sesión conserva el vencimiento absoluto y la versión de credencial.
  - La anterior se cierra con motivo `rotacion`.
  - La rotación se implementa en 15b-7.

Estas reglas no cambian D6 ni D16 a D21:
- El operador sigue sin acceso a datos de negocio.
- El rol de aprovisionamiento no tiene `BYPASSRLS` ni acceso a tablas de empresa.
- `admin` ya está entre los subdominios reservados de D21, así que ninguna empresa puede ocupar el origen de la plataforma.

D5 sigue vigente: actualizar la facturación llega con las fases 18 y 19, y exportar los datos con la fase 21. En la fase 15 el dueño de una empresa suspendida solo consulta.

**Subfases.** Orden: 15a → 15b → 15c → 15d → 15e → 15f → 15g, y desde 15d también 15h → 15i → 15j → 15k. El bloque de suspensión (15h a 15k) solo depende de 15c y 15d. Lo que las subfases describen más allá de D5, D8 y D16 a D42 es una propuesta de diseño, no una decisión aprobada.

| Subfase | Alcance | Depende de |
|---|---|---|
| 15a | Rol de base `almacenity_plataforma` con mínimo privilegio y conexión separada. Implementada (rol y privilegios; conexión) | 14, D16 |
| 15b | Operadores y autenticación de plataforma (tareas 15b-1 a 15b-10) | 15a, D22 a D42 |
| 15c | Permisos de plataforma. Implementada | 15b (con MFA, 15b-7) |
| 15d | `subdominio` separado de `identificador` y marca de empresa interna. Implementada | 15c, D8, D19, D21 |
| 15e | Alta de empresas con función acotada, roles predeterminados e invitación del primer dueño. Implementada en código; deshabilitada en producción hasta integrar el canal de envío (D17) | 15d, D16, D17 |
| 15f | Subdominio obligatorio en las rutas privadas. Implementada; reemplazada por D50 (fase 28) | 15d |
| 15g | Retiro de la restricción de una sola empresa. Implementada en código; usar varias empresas en producción sigue pendiente de la fase 13 (web en cada subdominio y proxy) | 15e, 15f |
| 15h | Estado operativo, suspensión y reactivación. Implementada | 15d, D16, D20 |
| 15i | Guard de suspensión en las rutas privadas. Implementada | 15h, D18, D21 |
| 15j | Rutas públicas de una empresa suspendida. Implementada | 15h, D18, D20, D21 |
| 15k | Web: aviso y modo de solo lectura (opcional). Implementada, sin revisión visual | 15i, 15j |

**15a. Rol de base de plataforma.**
- **Alcance.**
  - Crea `almacenity_plataforma` sin superusuario, sin `BYPASSRLS`, sin ser dueño de objetos y sin ser miembro de otros roles. Usa credenciales propias (`DATABASE_URL_PLATAFORMA`), que la API de empresas no recibe.
  - En las tablas de negocio y de relación con usuarios no tiene ningún privilegio. En `empresas` solo tiene `SELECT`, y escribe únicamente mediante las funciones de D16.
  - Las tablas de plataforma reciben privilegios a medida que existan.
  - El módulo de plataforma usa su propia conexión, separada de `PrismaService`.
- **Áreas.**
  - `scripts/roles-base.mjs`, `crear-roles.mjs` y `pruebas-e2e.mjs`;
  - CI y marcadores en `.env.example`;
  - conexión propia en `apps/api/src/plataforma/`.
- **Pruebas.**
  - `privilegios-base`: atributos exactos del rol; que no es dueño de nada; que no lee ni escribe tablas de empresa aunque fije `app.empresa_id`; que no inserta ni actualiza `empresas` directamente.
  - Que el rol de la API no ejecuta funciones de plataforma y que el de plataforma no ejecuta `contar_desarrolladores_activos()`.
- **Primera parte (implementada): el rol y sus privilegios.**
  - **Rol.** `scripts/roles-base.mjs` crea o actualiza el rol con `LOGIN NOSUPERUSER NOCREATEROLE NOBYPASSRLS NOREPLICATION NOCREATEDB NOINHERIT` y le retira cualquier membresía en otros roles.
  - **Privilegios.** `ajustarPrivilegiosPlataforma` primero revoca todo: base, esquema, tablas, secuencias y rutinas. Después concede `CONNECT` en la base, `USAGE` en `public` y `SELECT` sobre `empresas` si la tabla existe. `prepararBase` la llama, así que `npm run db:roles` la repite después de cada `db:deploy`. No cambia los privilegios de `almacenity_app` ni de `almacenity_migraciones`.
  - **Credenciales.** `npm run db:roles` crea el rol solo si `DATABASE_URL_PLATAFORMA` está definida; si no, lo avisa y deja los otros dos roles como antes. La URL tiene que apuntar a la misma base, con un usuario distinto y contraseña.
    - `.env.example` documenta la variable con un marcador.
    - El CI genera una contraseña aleatoria enmascarada.
    - `scripts/pruebas-e2e.mjs` crea `almacenity_plataforma_e2e` con contraseña aleatoria, ajusta sus privilegios después de migrar y pasa su URL solo a las pruebas.
    - La API todavía no usa la variable.
  - **Pruebas.** `privilegios-base`, conectada como el rol de plataforma, comprueba:
    - sus atributos y que no es dueño de objetos ni miembro de otros roles;
    - que sus privilegios concedidos son exactamente `CONNECT`, `USAGE` y `SELECT` sobre `empresas`, y sus privilegios efectivos sobre todas las tablas, secuencias, el esquema, la base y `contar_desarrolladores_activos()`;
    - que lee `empresas`, pero no inserta, actualiza, borra ni vacía empresas, no lee `_prisma_migrations`, no crea tablas permanentes ni temporales y no adopta los otros roles;
    - que no lee usuarios, historial, suscripciones, roles ni tablas de negocio, ni sin contexto ni con `app.empresa_id`;
    - que volver a ejecutar `prepararBase` dos veces deja idénticos los privilegios y las membresías de los tres roles (`test/reaplicar-privilegios.mjs`, con el rol propietario).
- **Segunda parte (implementada): la conexión separada.** Con ella la subfase 15a está completa; la fase 15 sigue en curso.
  - **Servicio.** `ConexionPlataformaService` (`apps/api/src/plataforma/conexion/`) lo exporta `ConexionPlataformaModule`, preparado para que la fase 15b lo importe. Todavía no lo importa ningún módulo de la API ni hay rutas de plataforma, así que `npm run dev:api` no necesita `DATABASE_URL_PLATAFORMA`.
  - **Conexión.** El servicio crea su propio `pg.Pool` y su propio cliente de Prisma, con `@prisma/adapter-pg`. No reutiliza `PrismaService`, `DATABASE_URL` ni `DATABASE_URL_MIGRACIONES`.
    - El pool y el cliente se crean en el primer uso de `ejecutar(operacion)`, no al construir el servicio, y se reutilizan después.
    - Sin la variable, falla con «La conexión de plataforma necesita DATABASE_URL_PLATAFORMA y no usa ninguna otra URL de base de datos», sin crear ningún pool.
    - Una URL inválida falla con un mensaje fijo que no incluye la URL. El servicio no registra la URL en logs.
  - **Cierre.** Al destruir el módulo, desconecta el cliente y termina el pool, aunque falle la desconexión. Después rechaza nuevos usos.
  - **Privilegios.** El servicio no agrega consultas ni filtros: lo que puede hacer lo decide la base con los privilegios del rol (solo `SELECT` sobre `empresas`).
  - **Pruebas.**
    - `conexion-plataforma.service.spec.ts` (unitaria):
      - no abre conexiones al construirse ni al destruirse sin uso;
      - sin la variable falla aunque existan `DATABASE_URL` y `DATABASE_URL_MIGRACIONES`, sin crear el pool;
      - con una URL inválida falla sin exponerla;
      - crea un solo pool con la URL de plataforma;
      - al destruirse llama a `$disconnect` y a `end`, y cierra el pool aunque falle la desconexión.
    - `conexion-plataforma.e2e-spec.ts`, con `almacenity_plataforma_e2e`:
      - se conecta con el rol de plataforma, distinto del de la API y del de migraciones;
      - lee `empresas`;
      - no lee usuarios, roles, clientes, productos, pedidos ni facturas, tampoco con `app.empresa_id` fijado;
      - no crea, actualiza ni borra empresas;
      - al cerrar el módulo, el pool queda terminado y sin conexiones, y el servicio rechaza nuevos usos.

**15b. Operadores y autenticación de plataforma.** Se divide en tareas; cada una es una solicitud de implementación y un commit. Solo 15b-1, 15b-2, 15b-3, 15b-4a, 15b-4b, 15b-4c, 15b-4d, 15b-5a, 15b-5b, 15b-5c, 15b-5d, 15b-6, 15b-4e, 15b-7, 15b-8, 15b-9 y 15b-10 están implementadas; 15b y la fase 15 siguen pendientes. Lo que describen más allá de D22 a D42 es una propuesta de diseño, no una decisión aprobada.

| Tarea | Alcance | Depende de |
|---|---|---|
| 15b-1 | Tabla `operadores_plataforma` y sus privilegios. Implementada | 15a, D22 |
| 15b-2 | Rol y credencial de aprovisionamiento. Implementada | 15b-1, D25 |
| 15b-3 | Script de aprovisionamiento y política de contraseñas. Implementada | 15b-2, D27 |
| 15b-4 | Verificación del correo del operador (tareas 15b-4a a 15b-4e) | 15b-3, D22, D29 a D32 |
| 15b-4a | Tabla de tokens de verificación y sus privilegios. Implementada | 15b-2, D29 |
| 15b-4b | Token y canales de envío (simulado y buzón local). Implementada | D31 |
| 15b-4c | Emisión y reenvío desde el script de aprovisionamiento. Implementada | 15b-3, 15b-4a, 15b-4b |
| 15b-4d | Consumo del token con una función `SECURITY DEFINER`, sin ruta. Implementada | 15a, 15b-4a, D30 |
| 15b-4e | Ruta de verificación en el origen reservado. Implementada (ruta y página web) | 15b-4d, 15b-6, D32 |
| 15b-5 | Sesiones por dispositivo en el servidor (tareas 15b-5a a 15b-5d) | 15b-1, D24, D33 a D42 |
| 15b-5a | Tabla de sesiones y sus privilegios. Implementada | 15b-1, D24, D34, D38 |
| 15b-5b | Funciones de sesión: crear, validar, cerrar y revocar. Implementada | 15b-5a, D24, D33, D36, D37, D40, D41 |
| 15b-5c | Servicio de sesiones sin ruta. Implementada | 15b-5b, 15a, D34 |
| 15b-5d | Purga automática de sesiones cerradas o vencidas. Implementada | 15b-5a, 15a, D33, D39 |
| 15b-6 | Inicio de sesión con contraseña, host reservado y guard exclusivo. Implementada | 15b-4d, 15b-5c, D26, D32, D35 |
| 15b-7 | MFA obligatorio con TOTP y códigos de recuperación. Implementada | 15b-6, D23, D42 |
| 15b-8 | Passkeys (WebAuthn). Implementada | 15b-7, D23 |
| 15b-9 | Límites de intentos compartidos entre instancias. Implementada, con almacén compartido en PostgreSQL | 15b-6, D28 |
| 15b-10 | Suite de separación entre sesiones de plataforma y de empresa. Implementada | 15b-8, 15b-9 |

Credenciales de base por flujo. Ningún rol tiene `BYPASSRLS` y ninguno de estos flujos accede a tablas de empresa:

| Flujo | Rol |
|---|---|
| Migraciones de las tablas de plataforma | `almacenity_migraciones` (dueño) |
| Script de aprovisionamiento | Rol de aprovisionamiento (D25): solo `operadores_plataforma` |
| Inicio de sesión, sesiones, MFA y guard | `almacenity_plataforma`, por `ConexionPlataformaService` |
| API de empresas | `almacenity_app`, sin privilegios sobre ninguna tabla de plataforma |

**15b-1. Tabla de operadores.**
- **Alcance.**
  - Migración de `operadores_plataforma`, global y sin RLS: nombre, correo normalizado y único, marca de correo verificado, hash de contraseña, activo, versión de credencial y fechas.
  - `scripts/roles-base.mjs`:
    - la tabla queda sin acceso para el rol de la API, que de otro modo la recibiría por los privilegios por omisión;
    - el rol de plataforma recibe solo `SELECT`.
- **Pruebas.**
  - Estado exacto de la tabla y unicidad del correo normalizado.
  - El rol de la API no tiene ningún privilegio sobre ella.
  - El rol de plataforma solo tiene `SELECT`.
  - Repetir `prepararBase` deja los mismos privilegios.
- **Fase 16.** El `id` del operador es estable: lo referenciarán `accesos_soporte` y las columnas de autor. En 15b no se crean esas referencias.
- **Implementación (15b-1).**
  - **Migración.** `20261223120000_operadores_plataforma` crea la tabla con `id` (serial), `nombre`, `correo`, `correo_verificado_en` (nulo hasta verificar), `contrasena_hash`, `activo` (verdadero por omisión), `version_credencial` (1 por omisión) y las fechas. No tiene `empresa_id`, RLS, políticas ni filas.
  - **Restricciones.**
    - `operadores_plataforma_correo_key` hace único el correo.
    - Un `CHECK` exige que el correo ya esté normalizado: en minúsculas, sin espacios en los extremos, de 3 a 254 caracteres y con una sola `@`.
    - El nombre va recortado y mide de 1 a 80 caracteres.
    - El hash debe ser Argon2id (`$argon2id$…`, D27).
    - `version_credencial` vale 1 o más.
    - El trigger `operadores_plataforma_id_inmutable` rechaza cambiar el `id`. La secuencia no reutiliza valores.
  - **Privilegios.**
    - La tabla y su secuencia son del rol de migraciones.
    - La migración retira los privilegios que los permisos por omisión dan a cualquier rol al crear la tabla y su secuencia, así que el rol de la API no tiene acceso ni entre `db:deploy` y `db:roles`.
    - En `scripts/roles-base.mjs`:
      - `operadores_plataforma` entra en `TABLAS_SIN_ACCESO_APP`, y `ajustarPrivilegiosApp` retira además los privilegios de la API sobre las secuencias de esas tablas;
      - el rol de plataforma recibe solo `SELECT` (`TABLAS_LECTURA_PLATAFORMA`).
    - Los privilegios de las demás tablas y del rol de migraciones no cambian.
    - En Prisma el modelo es `OperadorPlataforma`.
  - **Pruebas.**
    - `migracion-operadores-plataforma.e2e-spec.ts`, con el rol propietario y en transacciones revertidas:
      - columnas, tipos y valores por omisión exactos;
      - restricciones e índices;
      - sin RLS ni políticas, con la tabla y la secuencia del rol de migraciones;
      - un operador válido y cada dato fuera de formato o duplicado;
      - el `id` inmutable y no reutilizado;
      - al repetir la migración sobre una tabla recreada, ningún rol distinto del dueño conserva privilegios.
    - `privilegios-base.e2e-spec.ts`:
      - el rol de la API no lee, crea, actualiza ni borra operadores, ni usa su secuencia;
      - el rol de plataforma tiene exactamente `SELECT` sobre la tabla: la lee, pero no la escribe, no la vacía ni usa la secuencia;
      - repetir `prepararBase` deja los mismos privilegios en los tres roles.

**15b-2. Rol de aprovisionamiento.**
- **Alcance.**
  - Rol de base nuevo con credencial propia, creado y ajustado por `db:roles` de forma repetible.
  - Privilegios solo sobre `operadores_plataforma`: leer, crear y actualizar. Ningún privilegio sobre `empresas`, tablas de empresa ni las demás tablas de plataforma.
  - Sin `BYPASSRLS` ni pertenencia a otros roles.
  - La API nunca recibe esta credencial.
- **Pruebas.**
  - Atributos y privilegios efectivos exactos.
  - No lee tablas de empresa ni `empresas`.
  - Es distinto del rol de migraciones.
  - Repetir los scripts deja los mismos privilegios.
- **Implementación (15b-2).**
  - **Rol.** `almacenity_operadores_admin`, con la URL en `DATABASE_URL_OPERADORES_ADMIN`. Es `LOGIN`, `NOSUPERUSER`, `NOCREATEROLE`, `NOBYPASSRLS`, `NOREPLICATION`, `NOCREATEDB` y `NOINHERIT`. No es dueño de ningún objeto, y `db:roles` le retira cualquier membresía en otros roles.
  - **Privilegios** (`ajustarPrivilegiosOperadoresAdmin` en `scripts/roles-base.mjs`, que también llama `prepararBase`):
    - `CONNECT` en la base y `USAGE` en `public`;
    - sobre `operadores_plataforma`, solo privilegios por columna (`PRIVILEGIOS_OPERADORES_ADMIN`, que desde 15b-4a fija los privilegios por tabla), limitados a las consultas reales del script de 15b-3 y 15b-4c:
      - `SELECT (id, correo, correo_verificado_en, activo, version_credencial)`: buscar por correo, devolver el `id` y la versión, comprobar si está activo o verificado y bloquear la fila con `FOR UPDATE` al reenviar;
      - `INSERT (nombre, correo, contrasena_hash, actualizado_en)`: crear operadores; `correo_verificado_en` queda nulo;
      - `UPDATE (contrasena_hash, activo, version_credencial, actualizado_en)`: restablecer la contraseña y desactivar.
    - No puede escribir `correo_verificado_en` con `INSERT` (ni siquiera como nulo explícito), con `UPDATE` ni con `ON CONFLICT DO UPDATE`, así que la credencial de aprovisionamiento no puede saltarse la verificación de correo. Solo la marcará la función de 15b-4d, propiedad del rol de migraciones. Tampoco lee `contrasena_hash`, `nombre` ni `creado_en`, ni cambia `nombre`, `correo`, `id` o `creado_en`;
    - `USAGE` sobre `operadores_plataforma_id_seq`, lo mínimo para que `nextval` asigne el `id` al insertar.
    - Antes de conceder, retira todo lo demás en la base, el esquema, las tablas, las secuencias y las rutinas. No tiene `DELETE`, `TRUNCATE`, `CREATE` ni `TEMPORARY`, ni acceso a `empresas`, a las tablas de empresa ni a sus secuencias. Los privilegios por omisión no lo incluyen.
  - **`npm run db:roles`.**
    - Crea o actualiza el rol solo si `DATABASE_URL_OPERADORES_ADMIN` está definida; si no, lo avisa y no toca el rol.
    - La URL debe apuntar al mismo servidor y a la misma base que las demás, con un usuario distinto y con contraseña.
    - Nunca imprime la URL, el usuario ni la contraseña de este rol. Si falla, informa solo el código de error de PostgreSQL.
    - Cada ejecución vuelve a fijar la contraseña de la URL.
  - **Límite de PostgreSQL.** Un rol sin privilegios especiales siempre puede cambiar su propia contraseña con `ALTER ROLE`; ningún privilegio lo impide. Los demás atributos sí le están prohibidos. Si la contraseña se cambia fuera de `db:roles`, la siguiente ejecución la restablece.
  - **Uso.** La credencial no se conecta a ningún módulo de Nest. La usará el script de 15b-3.
  - **e2e y CI.**
    - `scripts/pruebas-e2e.mjs` crea `almacenity_operadores_admin_e2e` con una contraseña aleatoria y pasa su URL solo al proceso de las pruebas, no a `prisma:deploy` ni a la semilla. También descarta una `DATABASE_URL_OPERADORES_ADMIN` heredada del entorno.
    - En CI, la contraseña se genera enmascarada y la URL se pasa solo a los dos pasos de `db:roles`.
  - **Pruebas** (`privilegios-base.e2e-spec.ts`):
    - atributos, sin propiedad de objetos, sin membresías y sin miembros;
    - ACL exacta y privilegios efectivos sobre tablas, secuencias, esquema, base y funciones;
    - lee, crea y actualiza operadores en una transacción revertida;
    - no puede:
      - borrar operadores, vaciar la tabla ni leer o mover su secuencia;
      - usar las secuencias de empresa;
      - leer o escribir `empresas` ni las tablas de negocio, ni siquiera fijando `app.empresa_id`;
      - crear tablas, ni siquiera temporales;
      - cambiarse atributos (`CREATEROLE`, `BYPASSRLS`, `CREATEDB`, `SUPERUSER`, `REPLICATION`, `INHERIT`, vigencia, límite de conexiones) ni la contraseña de otro rol;
      - adoptar los roles de migraciones, de la API o de plataforma, hacerse miembro de otro rol ni suplantar la sesión;
    - ejecutar `prepararBase` tres veces deja los mismos privilegios en los cuatro roles.

**15b-3. Script de aprovisionamiento.**
- **Alcance.**
  - Script fuera de la API, con la credencial de 15b-2, para crear un operador con el correo pendiente de verificar, restablecer su contraseña y desactivarlo.
  - Restablecer y desactivar suben la versión de credencial, lo que invalida todas las sesiones (D24).
  - La contraseña se pide de forma interactiva y sin eco, nunca por argumentos ni variables.
  - Se guarda con Argon2id y se valida con D27: de 15 a 64 o más caracteres, sin reglas de composición, rechazando contraseñas comunes o comprometidas.
  - El script no imprime contraseñas, hashes ni URL.
- **Pruebas.**
  - Un duplicado por correo normalizado falla sin cambiar nada.
  - El hash es Argon2id.
  - Se rechazan las contraseñas cortas, comunes o comprometidas, y se acepta una frase larga.
  - Restablecer y desactivar suben la versión de credencial.
  - La salida no contiene secretos.
- **Implementación (15b-3).**
  - **Comando.** `npm run operadores:aprovisionar -- <comando>`, que ejecuta `apps/api/prisma/aprovisionar-operadores.ts` con ts-node, fuera de la API y sin módulos de Nest:
    - `crear --correo <correo> --nombre <nombre>`: crea el operador activo, con versión de credencial 1 y `correo_verificado_en` vacío. La verificación es de 15b-4.
    - `restablecer --correo <correo>`: guarda el hash nuevo y sube `version_credencial`.
    - `desactivar --correo <correo>`: marca `activo = false` y sube `version_credencial`. Si ya estaba inactivo, no cambia nada.
    - No hay comandos para borrar ni reactivar operadores. El rol no tiene `DELETE`.
  - **Conexión.** Usa solo `DATABASE_URL_OPERADORES_ADMIN`; sin ella falla sin conectarse y nunca recurre a `DATABASE_URL`, `DATABASE_URL_MIGRACIONES` ni `DATABASE_URL_PLATAFORMA`.
  - **Entrada.**
    - Exige que la entrada y la salida sean una terminal. Si no lo son, falla antes de pedir nada o conectarse, también al desactivar.
    - La contraseña se pide dos veces, en modo crudo y sin eco (ni asteriscos). Ctrl+C o Ctrl+D cancelan.
    - Una opción que parezca de contraseña (`--contrasena`, `--clave`, `--password`…) se rechaza, y los mensajes nunca repiten el valor de un argumento.
  - **Datos.**
    - El correo se normaliza con NFC, sin espacios en los extremos y en minúsculas, y se valida como en el `CHECK` de la tabla: de 3 a 254 caracteres, una sola `@` y sin espacios.
    - El nombre se recorta y mide de 1 a 80 caracteres.
    - Un correo duplicado responde «Ya existe un operador con ese correo. No se cambió nada.» gracias al índice único.
  - **Política de contraseñas (D27).**
    - La contraseña se normaliza con NFKC antes de validarla y de calcular el hash; el inicio de sesión de 15b-6 debe normalizarla igual.
    - Mide de 15 a 128 caracteres (no bytes), sin reglas de composición.
    - Se rechaza si, en minúsculas y sin espacios, coincide con la lista local `CONTRASENAS_COMUNES` o repite un solo carácter.
  - **Hash.** Argon2id nativo de Node (`crypto.argon2`, sin dependencias nuevas) con memoria de 19 MiB (`m=19456`), `t=2`, `p=1`, sal aleatoria de 16 bytes y 32 bytes de salida. Se guarda en formato PHC: `$argon2id$v=19$m=19456,t=2,p=1$<sal>$<hash>`.
  - **Salida.** Muestra solo el id, el correo y la versión de credencial. Nunca imprime la contraseña, el hash, la URL ni el usuario de la conexión; los errores de PostgreSQL se informan solo con su código.
  - **Pendiente.** La lista local cubre contraseñas comunes, pero no consulta una base completa de contraseñas filtradas (por ejemplo, el corpus de Have I Been Pwned por k-anonimato o descargado sin conexión). Integrarla exige decidir la fuente y si se permite el servicio externo.
  - **Pruebas.**
    - Unitarias en `apps/api/prisma/`:
      - `entrada-sin-eco.spec.ts`: lectura sin eco, retroceso, cancelación, restauración de la terminal y rechazo sin terminal;
      - `aprovisionamiento-operadores.spec.ts`: normalización, política, formato PHC y verificación del hash con NFKC, argumentos, rechazo no interactivo, conexión solo con su variable y errores sin secretos.
    - `test/aprovisionamiento-operadores.e2e-spec.ts`, con el rol `almacenity_operadores_admin_e2e`:
      - crear, restablecer y desactivar suben la versión de credencial (1, 2, 3) y dejan el correo sin verificar;
      - el duplicado por correo normalizado falla sin cambiar la fila;
      - un correo inexistente no crea ni cambia filas, y una contraseña débil no llega a la base;
      - la salida no contiene contraseñas, hashes ni credenciales.

**15b-4. Verificación del correo.**
- **Alcance.**
  - Token aleatorio de un solo uso y con vencimiento; solo se guarda su hash.
  - Un operador con el correo sin verificar no puede iniciar sesión.
  - El canal de envío es un requisito operativo previo a producción. Las pruebas usan un canal simulado.
- **Pruebas.**
  - El token es de un solo uso y vence.
  - Un correo sin verificar no inicia sesión.
  - El token no aparece en logs.
- **Precisiones aprobadas (D29 a D32).**
  - El token vence a las 24 horas (D29).
  - Se consume con una función `SECURITY DEFINER` acotada, con las salvaguardas de D30.
  - Desarrollo local usa un buzón SMTP de pruebas, como Mailpit; las pruebas automatizadas, un canal simulado. No hay canal de producción hasta configurar una integración real (D31).
  - Las reglas de uso único, vencimiento, almacenamiento exclusivo del hash e invalidación del token anterior al reenviar no cambian.
- **Tareas.** Cada una es una solicitud de implementación y un commit. Orden: 15b-4a y 15b-4b → 15b-4c; 15b-4a → 15b-4d → 15b-6 → 15b-4e (D32). No hay ciclos: 15b-6 depende de 15b-4d, no de 15b-4e.
- **Inicio de sesión.** El criterio «solo inicia sesión un operador activo con `correo_verificado_en` no nulo» queda fijado en 15b-4. Lo aplica y lo prueba 15b-6, con su 401 genérico. 15b-4e lo comprueba de punta a punta después de verificar.

**15b-4a. Tabla de tokens de verificación.**
- **Alcance.**
  - Migración de una tabla global de tokens, sin RLS ni `empresa_id`:
    - columnas: operador, hash del token (único), vencimiento, uso, revocación y fecha de creación;
    - `CHECK` del formato del hash y de un vencimiento posterior a la creación;
    - índice único parcial: como máximo un token vigente (sin usar ni revocar) por operador.
  - La migración retira los privilegios por omisión al crear la tabla, como en 15b-1.
  - `scripts/roles-base.mjs`:
    - el rol de la API no tiene acceso;
    - el rol de aprovisionamiento recibe solo lo necesario para emitir y revocar tokens;
    - el rol de plataforma no recibe privilegios directos sobre la tabla, porque consume los tokens con la función de 15b-4d (D30).
- **Pruebas.**
  - Estructura, restricciones e índice parcial: un segundo token vigente para el mismo operador falla.
  - ACL exacta y privilegios efectivos de los cuatro roles.
  - Sin `DELETE` ni `TRUNCATE` para ningún rol distinto del dueño.
  - Repetir `prepararBase` deja los mismos privilegios.
- **Implementación (15b-4a).**
  - **Migración.** `20261224120000_verificaciones_correo_operador` crea `verificaciones_correo_operador` con:
    - `id` (serial), `operador_id`, `token_hash`, `vence_en`, `usado_en` y `revocado_en` (nulos hasta usarse o revocarse) y `creado_en`;
    - sin `empresa_id`, RLS, políticas ni filas.
  - **Corrección.** La migración `20261225120000_verificaciones_correo_operador_revocacion` completa la tabla sin modificar la anterior:
    - agrega `actualizado_en`, con `CURRENT_TIMESTAMP` por omisión, según la convención de `CLAUDE.md`. En Prisma es `@default(now()) @updatedAt`;
    - el trigger `verificaciones_correo_operador_actualizado_en` lo fija en cada `UPDATE`. Por eso el rol de aprovisionamiento conserva solo `UPDATE (revocado_en)`: PostgreSQL no exige privilegio sobre las columnas que asigna un trigger;
    - el trigger `verificaciones_correo_operador_revocacion_definitiva` (`BEFORE UPDATE OF revocado_en`) rechaza con `23514` volver a nulo o cambiar una revocación ya registrada, exista o no otro token vigente. Repetir el mismo valor no es un cambio. La revocación no depende del índice parcial.
  - **Restricciones.**
    - `verificaciones_correo_operador_token_hash_key` hace único el hash.
    - Un `CHECK` exige un hash SHA-256 en hexadecimal en minúsculas (64 caracteres) y otro un `vence_en` posterior a `creado_en`. Las 24 horas de D29 las fija quien emite (15b-4c).
    - La llave foránea hacia `operadores_plataforma` es `ON DELETE RESTRICT ON UPDATE RESTRICT`.
    - El índice único parcial `verificaciones_correo_operador_vigente_key` sobre `operador_id`, con `usado_en IS NULL AND revocado_en IS NULL`, permite como máximo un token vigente por operador. Prisma no representa índices parciales: vive solo en la migración. Hay además un índice simple sobre `operador_id`.
  - **Privilegios.**
    - La tabla y su secuencia son del rol de migraciones. La migración retira los privilegios por omisión al crearlas.
    - En `scripts/roles-base.mjs`:
      - la tabla entra en `TABLAS_SIN_ACCESO_APP`, así que la API no tiene acceso a ella ni a su secuencia;
      - `PRIVILEGIOS_OPERADORES_ADMIN` pasa a fijar los privilegios por tabla: el rol de aprovisionamiento recibe `SELECT`, `INSERT` y `UPDATE (revocado_en)` sobre los tokens, y `USAGE` en su secuencia;
      - el rol de plataforma no recibe nada sobre la tabla: `ajustarPrivilegiosPlataforma` solo concede las tablas de `TABLAS_LECTURA_PLATAFORMA` y, desde 15b-4d, `EXECUTE` sobre la función de consumo.
    - Ningún rol distinto del dueño tiene `DELETE` ni `TRUNCATE`.
    - En Prisma el modelo es `VerificacionCorreoOperador`, relacionado con `OperadorPlataforma`.
  - **Pruebas.**
    - `migracion-verificaciones-correo-operador.e2e-spec.ts`, con el rol propietario y en transacciones revertidas:
      - columnas, tipos y valores por omisión exactos;
      - restricciones, llave foránea e índices, incluido el parcial;
      - sin RLS ni políticas, con la tabla y la secuencia del rol de migraciones;
      - un token válido, y cada hash fuera de formato, vencimiento no posterior, operador inexistente y hash duplicado;
      - `actualizado_en` con su valor por omisión y los dos triggers;
      - un segundo token vigente falla; uno usado o revocado deja emitir otro;
      - una revocación no se reabre ni cambia de fecha, aunque no haya otro token pendiente;
      - `actualizado_en` empieza igual a `creado_en` y cada actualización lo renueva;
      - un operador con tokens no se puede borrar;
      - al repetir la migración sobre una tabla recreada, ningún rol distinto del dueño conserva privilegios.
    - `privilegios-base.e2e-spec.ts`:
      - `privilegiosDe` incluye ahora los privilegios por columna;
      - el rol de la API no lee, crea, revoca ni borra tokens, ni usa su secuencia;
      - el rol de plataforma no lee, crea, marca como usados, revoca, borra ni vacía tokens, ni usa su secuencia;
      - el rol de aprovisionamiento tiene exactamente `SELECT`, `INSERT`, `UPDATE (revocado_en)` y `USAGE` en la secuencia: emite, lee y revoca tokens, pero no marca su uso, no cambia el hash, el vencimiento, el operador ni `actualizado_en`, y no borra ni vacía la tabla;
      - con ese rol, revocar un token y luego intentar reabrirlo o cambiar su fecha, sin otro token pendiente, falla por el trigger; después se puede emitir un token nuevo;
      - repetir `prepararBase` deja los mismos privilegios en los cuatro roles.
    - `migracion-operadores-plataforma.e2e-spec.ts` borra primero la tabla de tokens antes de recrear la de operadores, dentro de su transacción revertida.
    - `aislamiento-restricciones.e2e-spec.ts` excluye la llave foránea de los tokens del conteo de llaves entre tablas de negocio, porque es una tabla global de plataforma.

**15b-4b. Token y canales de envío.**
- **Alcance.**
  - Funciones puras para generar el token aleatorio, calcular su hash y compararlo en tiempo constante. Solo el hash se guarda.
  - Interfaz de canal de envío, fuera de Nest, con tres implementaciones:
    - canal simulado en memoria, solo para pruebas automatizadas;
    - canal SMTP para el buzón local de desarrollo (D31), configurable y sin credenciales en el repositorio;
    - canal no configurado, que falla de forma cerrada.
  - Ningún proveedor de producción (D31).
- **Pruebas.**
  - Dos tokens nunca coinciden y el hash no contiene el token.
  - El canal simulado recibe el destino y el enlace.
  - El canal no configurado rechaza sin mostrar el token.
  - Los errores de los canales no incluyen el token ni el enlace.
- **Implementación (15b-4b).** Módulos sin Nest en `apps/api/src/plataforma/verificacion-correo/`, para que los usen la CLI de 15b-4c y el servicio de 15b-4d. Ningún módulo de la API los importa todavía.
  - **Token** (`token-verificacion.ts`):
    - `generarTokenVerificacion`: 32 bytes de `crypto.randomBytes` en base64url (43 caracteres). `esFormatoDeToken` reconoce ese formato.
    - `calcularHashToken`: SHA-256 en hexadecimal en minúsculas (64 caracteres), el formato que exige el `CHECK` de 15b-4a.
    - `hashesCoinciden`: comprueba primero longitud y formato de los dos hashes y devuelve falso sin comparar si no cumplen; si cumplen, compara los 32 bytes con `crypto.timingSafeEqual`.
  - **Canales** (`canal-correo.ts` y `canal-smtp-local.ts`), con la interfaz `CanalCorreoOperadores.enviarVerificacion({ destinatario, enlace })`:
    - `CanalSimulado`: guarda en memoria el destinatario y el enlace. Solo lo crean las pruebas.
    - `CanalSmtpLocal`: cliente SMTP mínimo sobre `node:net`, sin dependencias nuevas, sin autenticación ni TLS. Solo acepta `localhost`, `127.0.0.1` o `::1`, así que no puede apuntar a un proveedor real (D31). Envía un mensaje de texto en UTF-8 codificado en base64 con el enlace, y tiene un tiempo máximo de 10 segundos.
    - `CanalNoConfigurado`: siempre rechaza, de forma cerrada.
    - `crearCanalCorreoOperadores(variables)` devuelve el canal SMTP solo si `CORREO_OPERADORES_CANAL` vale `buzon_local` y `CORREO_OPERADORES_SMTP_SERVIDOR`, `CORREO_OPERADORES_SMTP_PUERTO` y `CORREO_OPERADORES_REMITENTE` son válidos; con otro valor, o sin la variable, devuelve el canal no configurado. Una configuración local inválida falla con un mensaje que no repite los valores.
    - `.env.example` trae la configuración de un buzón local tipo Mailpit (`localhost:1025`). El repositorio no incluye Mailpit ni credenciales: el buzón se levanta aparte.
  - **Errores.** `ErrorCanalCorreo` lleva un mensaje fijo y, como mucho, un código: el código de respuesta SMTP, «conexión cerrada» o «tiempo agotado». Nunca incluye la respuesta del servidor, el destinatario, el token, el hash ni el enlace, ni encadena la causa. El destinatario y el remitente se validan antes de conectarse para impedir inyección de cabeceras o comandos SMTP.
  - **Pruebas** (unitarias, en la misma carpeta):
    - `token-verificacion.spec.ts`: 1000 tokens distintos con el formato esperado; vector conocido de SHA-256; hash determinista que no contiene el token; `timingSafeEqual` recibe dos buffers de 32 bytes; los hashes de otra longitud o fuera de formato se rechazan sin llegar a compararse.
    - `canal-correo.spec.ts`:
      - canal simulado y canal no configurado;
      - configuración desde el entorno, incluidos el servidor que no es local, el puerto inválido y el remitente con salto de línea;
      - el canal SMTP contra un servidor SMTP falso en `127.0.0.1` dentro de la prueba: comandos, cabeceras y enlace en el cuerpo;
      - rechazos `550` y `554` con el enlace en la respuesta, cierre de la conexión, tiempo agotado y ausencia de buzón: los errores no contienen secretos;
      - un destinatario con salto de línea se rechaza sin conectarse.
    - Las pruebas automatizadas no usan Mailpit. Probar el envío a un Mailpit real queda como comprobación manual de desarrollo.

**15b-4c. Emisión y reenvío.**
- **Alcance.**
  - `crear` emite un token y lo envía por el canal configurado.
  - Si el envío falla, el operador queda creado y sin verificar, y se puede reenviar.
  - Un comando de reenvío revoca el token vigente y emite uno nuevo en la misma transacción. Se niega si el operador está inactivo o ya verificado.
  - La salida no muestra el token, el enlace ni el hash.
- **Pruebas.**
  - Con el rol de aprovisionamiento y el canal simulado: la base guarda solo el hash del token enviado, con vencimiento a las 24 horas.
  - Reenviar invalida el token anterior.
  - Un operador inactivo o ya verificado no recibe token.
  - La salida y los errores no contienen secretos.
- **Implementación (15b-4c).** En `apps/api/prisma/aprovisionamiento-operadores.ts`, con la conexión de `DATABASE_URL_OPERADORES_ADMIN`.
  - **Enlace.** `<PLATAFORMA_ORIGEN>/verificar-correo#token=<token>`. Es el contrato con 15b-4e: el token va en el fragmento, que el navegador no envía al servidor ni queda en los registros de acceso; la página de 15b-4e lo lee y lo envía en el cuerpo de una petición. `PLATAFORMA_ORIGEN` es una variable nueva: un origen http o https, sin credenciales, ruta, consulta ni fragmento. `crear` y `reenviar-verificacion` la validan, junto con la configuración del canal, antes de pedir la contraseña o conectarse.
  - **Canal.** El script real usa `crearCanalCorreoOperadores(process.env)` de 15b-4b: buzón local o canal no configurado. El canal se inyecta en `ejecutarCli` mediante `crearCanal`; solo las pruebas pasan el `CanalSimulado`. Ninguna variable ni modo lo activa.
  - **`crear`.** En una transacción inserta el operador y un token con `vence_en = now() + 24 horas` (D29), del que solo se guarda el hash SHA-256. Confirma y después envía. Si el envío falla, el operador queda creado y sin verificar; el script sale con código 1 e indica que se puede reenviar.
  - **`reenviar-verificacion --correo`.** En una transacción bloquea al operador (`FOR UPDATE`) y rechaza al inexistente, al inactivo y al ya verificado sin cambiar nada; si procede, revoca el token pendiente, inserta otro con 24 horas de vigencia y confirma antes de enviar. Si el envío falla, el token anterior ya quedó revocado, el operador sigue sin verificar y el comando se puede repetir.
  - **Mensajes.** La salida y los errores no muestran el token, el enlace ni el hash. Un fallo del envío no repite el correo ni el error del canal; como mucho añade el código SMTP, «conexión cerrada» o «tiempo agotado».
  - **Pruebas.**
    - Unitarias (`aprovisionamiento-operadores.spec.ts`), con una conexión falsa: orden de las consultas; envío después del `COMMIT`; el hash guardado es el del token del enlace; vigencia de 24 horas; reenvío con bloqueo, revocación e inserción; operador inexistente, inactivo o verificado sin envío y con `ROLLBACK`; fallos del canal sin secretos; validación de `PLATAFORMA_ORIGEN` y de la configuración del canal antes de conectarse.
    - E2E (`test/aprovisionamiento-operadores.e2e-spec.ts`), con el rol de aprovisionamiento sobre `almacenity_e2e` y canales inyectados: el hash guardado corresponde al token recibido por el canal y vence a las 24 horas; reenviar revoca el anterior y deja un único token vigente; inactivo, verificado o inexistente no reciben correo ni cambian sus tokens; con el canal no configurado, el operador queda sin verificar, nada se filtra y un reenvío posterior funciona.

**15b-4d. Consumo del token.**
- **Alcance.**
  - Función `SECURITY DEFINER` acotada (D30): recibe el hash y, bajo bloqueo, comprueba que el token exista, no esté usado, revocado ni vencido, y que el operador esté activo. Marca el uso y `correo_verificado_en` en una sola transacción.
  - Servicio de plataforma que la invoca con `ConexionPlataformaService` (15a). Todo fallo da el mismo resultado genérico.
  - Ningún módulo lo importa todavía y no se agrega ninguna ruta.
- **Pruebas.**
  - Un token válido verifica el correo.
  - El segundo uso falla, también con dos consumos concurrentes: solo uno gana.
  - El token vencido, el revocado, el de un operador inactivo y uno inexistente fallan con el mismo resultado.
  - Controles de la función: propietario, `search_path`, sin SQL dinámico, sin `EXECUTE` para `PUBLIC` ni para la API, y con `EXECUTE` para el rol de plataforma.
  - El rol de plataforma sigue sin escritura directa sobre las tablas de operadores y de tokens.
  - El token no aparece en errores ni en logs.
- **Implementación (15b-4d).**
  - **Función.** La migración `20261226120000_consumir_verificacion_correo_operador` crea `public.consumir_verificacion_correo_operador(hash_token text) RETURNS boolean`. No cambia tablas ni migraciones anteriores.
    - Es `SECURITY DEFINER` y `plpgsql`, con `SET search_path = pg_catalog, pg_temp`. Solo nombra las tablas como `public."…"` y no usa `EXECUTE` ni `format`.
    - Su propietario es el rol de migraciones, dueño de las tablas; `prepararBase` ya fija ese propietario en todas las rutinas de `public`.
    - La migración retira `EXECUTE` a `PUBLIC`. `ajustarPrivilegiosPlataforma` lo concede al rol de plataforma con la lista `FUNCIONES_PLATAFORMA` (en `scripts/roles-base.mjs`), después de retirarle todas las rutinas. La API y el rol de aprovisionamiento no lo tienen.
    - Si el hash es nulo o no tiene el formato SHA-256 en hexadecimal, devuelve `false` sin consultar. Si no, busca el token, bloquea al operador activo con `FOR UPDATE` y después el token, el mismo orden que el reenvío del script, para no producir interbloqueos. Comprueba que el token no esté usado, revocado ni vencido (`vence_en > now()`), marca `usado_en`, fija `correo_verificado_en` (conserva la fecha si ya existía) y `actualizado_en`, y devuelve `true`. Cualquier otro caso devuelve `false` sin cambiar nada.
    - Dos consumos simultáneos se serializan en el bloqueo del operador: el segundo vuelve a leer el token, lo encuentra usado y devuelve `false`.
  - **Privilegios.** El rol de plataforma conserva solo `SELECT` sobre `empresas` y `operadores_plataforma`, más `EXECUTE` sobre la función; no escribe operadores ni lee o escribe tokens. El rol de aprovisionamiento conserva sus privilegios por columna, sin `correo_verificado_en`.
  - **Servicio.** `ConsumoVerificacionCorreoService.consumir(token)`, en `apps/api/src/plataforma/verificacion-correo/`, usa `ConexionPlataformaService`. Ningún módulo de Nest lo importa y no hay ruta.
    - Un token que no tiene el formato de 15b-4b devuelve el resultado genérico sin consultar la base. Si lo tiene, calcula el hash y lo pasa como parámetro a la función.
    - Todo fallo del token devuelve el mismo objeto congelado `{ verificado: false }`; el éxito devuelve `{ verificado: true }`.
    - Un fallo de la base o de la conexión lanza `ErrorVerificacionNoDisponible`, con un mensaje fijo y sin causa, para que 15b-4e lo distinga de un enlace inválido sin exponer detalles.
    - No registra nada: ni el token, ni el hash, ni los errores de la base.
  - **Pruebas.**
    - Unitarias (`consumo-verificacion-correo.service.spec.ts`): solo el hash llega a la consulta; los resultados falso, nulo o vacío son el genérico; los tokens con formato inválido o de otro tipo no consultan la base; el error de la base o de la conexión es fijo y no contiene secretos; no se escribe en Logger ni en la consola.
    - E2E (`test/consumo-verificacion-correo.e2e-spec.ts`), sobre `almacenity_e2e` con el rol de plataforma real:
      - un token válido verifica y queda usado; el segundo consumo falla sin cambios;
      - cuatro consumos simultáneos esperan el bloqueo del operador y solo uno tiene éxito;
      - los tokens vencido, revocado, inexistente o de un operador inactivo dan el mismo objeto y no cambian nada; la función rechaza hashes nulos o fuera de formato;
      - definición de la función: propietario, `SECURITY DEFINER`, `search_path`, lenguaje, firma, sin SQL dinámico y referencias cualificadas;
      - ACL exacta: solo el dueño y el rol de plataforma; la API y el aprovisionamiento reciben 42501;
      - el rol de plataforma no puede escribir operadores ni leer, crear, usar o borrar tokens directamente, y el de aprovisionamiento sigue sin poder marcar `correo_verificado_en`;
      - ni Logger, ni la consola, ni `stdout`/`stderr` ni las respuestas contienen el token o su hash.
    - `privilegios-base.e2e-spec.ts`: el rol de plataforma pasa de 4 a 5 concesiones (`EXECUTE` sobre la función) y se revisa el `EXECUTE` efectivo de cada rol; repetir `prepararBase` las conserva.

**15b-4e. Ruta de verificación.**
- **Alcance.**
  - Ruta de plataforma para verificar el correo, solo en el origen reservado y con la marca de 15b-6.
  - El token viaja en el cuerpo, no en la URL, y no queda en logs.
  - Respuesta genérica.
- **Pruebas.**
  - Funciona en el origen reservado y responde 404 en cualquier otro host.
  - Uso único y vencimiento, de punta a punta.
  - Un correo sin verificar no inicia sesión, y después de verificarlo sí.
  - El token no aparece en logs.

- **Implementación (15b-4e).**
  - **Ruta.** `POST /api/plataforma/verificacion-correo` con `{ token }`, en `VerificacionCorreoController` (`apps/api/src/plataforma/verificacion-correo/`), con la marca de plataforma y `@SinSesionPlataforma()`. Responde solo en el origen reservado (404 en cualquier otro host) y exige el `Origin` de la plataforma (403).
  - **Respuesta genérica.** `200 { verificado: true }` cuando consume el token; `200 { verificado: false }` para cualquier token usado, vencido, revocado, inexistente, de un operador inactivo o fuera de formato. Un cuerpo sin `token`, con otro tipo o con campos extra responde 400 sin consumir nada.
  - **Disponibilidad.** Un fallo de la base o de la conexión responde `503` con el mensaje fijo de `ErrorVerificacionNoDisponible`, distinto de la respuesta de token inválido y sin causas internas.
  - **Registros.** El token viaja solo en el cuerpo y la API no registra cuerpos; ni Logger ni la consola contienen el token o su hash.
  - **Página web.** `/verificar-correo` (`PaginaVerificarCorreo`, pública, fuera del diseño de la aplicación) lee `token` del fragmento, lo quita de la barra de direcciones con `history.replaceState` y, solo cuando la persona pulsa «Verificar correo», lo envía en el cuerpo con `verificarCorreoOperador` (`apps/web/src/api/plataforma.ts`). Muestra la respuesta genérica (verificado, o enlace inválido o vencido) y el mensaje del `503`, con reintento. El tipo `RespuestaVerificacionCorreo` está en `@almacenity/tipos`.
    - Decisión de implementación (reversible): la verificación exige un clic para que un programa que abra el enlace (por ejemplo, la vista previa de un cliente de correo) no consuma el token.
    - La página solo funciona servida desde `PLATAFORMA_ORIGEN`, porque la ruta responde 404 en otro host y exige ese `Origin`. Servir la web en el origen de la plataforma depende de la fase 13 (web en cada subdominio y proxy) y del despliegue.
    - Pruebas Vitest `PaginaVerificarCorreo.test.tsx`: no llama a la API sin confirmación; envía el token del fragmento; respuestas verificada e inválida; error `503` con reintento; sin token no ofrece verificar; el fragmento desaparece de la URL. No se hizo una revisión visual.
  - **Pruebas.** Unitaria `verificacion-correo.service.spec.ts` (resultado genérico y 503 fijo). E2E `test/verificacion-correo-plataforma.e2e-spec.ts`: sin verificar no inicia sesión y después de verificar sí; uso único; vencido, inexistente y fuera de formato con la misma respuesta; 400 sin consumir; 404 en un subdominio de empresa, el dominio sin subdominio y `localhost`, sin consumir el token; 403 sin `Origin`; 503 fijo con la base caída, sin consumir el token; registros sin tokens ni hashes.

**15b-5. Sesiones por dispositivo.**
- **Reglas.** D24 y D33 a D42. Cada inicio de sesión crea una sesión propia, que es lo que hace a las sesiones "por dispositivo": no se guardan metadatos del dispositivo (D38) ni hay límite de sesiones simultáneas (D37).
- **Tareas.** Cada una es una solicitud de implementación y un commit. Orden: 15b-5a → 15b-5b → 15b-5c; 15b-5d depende solo de 15b-5a y puede ir en paralelo con 15b-5b y 15b-5c. 15b-6 depende de 15b-5c, la última necesaria para crear y validar sesiones; no espera a 15b-5d, porque la purga no es un requisito funcional del inicio de sesión. Con eso se cumple la dependencia de 15b-6 sobre 15b-5 que fija D32. No hay ciclos: ninguna de estas tareas depende de 15b-4e, 15b-6 ni 15b-7.

**15b-5a. Tabla de sesiones.**
- **Alcance.**
  - Migración nueva de `sesiones_operador`, global, sin `empresa_id` ni RLS:
    - `operador_id`, con llave foránea `RESTRICT` hacia `operadores_plataforma`;
    - `identificador_hash`: hash SHA-256 en hexadecimal, único (D34);
    - `version_credencial`: la del operador al crear la sesión;
    - `creada_en`, `ultima_actividad_en` y `vence_en` (vencimiento absoluto, como máximo 12 horas después de crear la sesión original; D24 y D42);
    - `cerrada_en` y `motivo_cierre` [`cierre` | `revocacion` | `rotacion`], nulos mientras la sesión está abierta;
    - `mfa_completado_en`, nula hasta 15b-7;
    - `actualizado_en`.
  - Sin IP, user-agent ni otros metadatos del dispositivo (D38).
  - `CHECK` de formato del hash, versión positiva, coherencia entre `cerrada_en` y `motivo_cierre`, y `ultima_actividad_en` entre `creada_en` y `vence_en`.
  - Triggers: un cierre registrado no se deshace ni cambia; `operador_id`, `identificador_hash`, `version_credencial`, `creada_en` y `vence_en` son inmutables; la base mantiene `actualizado_en`.
  - Índice por operador sobre las sesiones abiertas.
  - La migración retira los privilegios por omisión. En `scripts/roles-base.mjs` la tabla entra en `TABLAS_SIN_ACCESO_APP`; el rol de aprovisionamiento no recibe nada (D40) y el de plataforma tampoco: solo tendrá `EXECUTE` sobre las funciones de 15b-5b (D33).
  - Modelo de Prisma.
- **Pruebas.**
  - Estado exacto de columnas, restricciones, índices y triggers; los `CHECK` rechazan hashes fuera de formato, motivos desconocidos y cierres incoherentes.
  - El cierre es irreversible y las columnas inmutables no cambian.
  - Los roles de la API, de aprovisionamiento y de plataforma reciben 42501 al leer o escribir la tabla y su secuencia.
  - Privilegios efectivos exactos de los cuatro roles; repetir `prepararBase` los conserva.
- **Implementación (15b-5a).**
  - **Migración.** `20261227120000_sesiones_operador` crea el tipo `motivo_cierre_sesion_operador` (`cierre`, `revocacion`, `rotacion`) y la tabla con `id` (serial), `operador_id`, `identificador_hash`, `version_credencial`, `creada_en` y `ultima_actividad_en` (fecha actual por omisión), `vence_en` (sin valor por omisión: lo fija quien crea la sesión), `cerrada_en`, `motivo_cierre`, `mfa_completado_en` y `actualizado_en`. No tiene `empresa_id`, RLS, políticas ni filas.
  - **Restricciones.**
    - `sesiones_operador_identificador_hash_key` (único) y `sesiones_operador_identificador_hash_check` (`^[0-9a-f]{64}$`);
    - `sesiones_operador_version_credencial_check` (`>= 1`);
    - `sesiones_operador_cierre_check`: `cerrada_en` y `motivo_cierre` son ambos nulos o ambos no nulos;
    - `sesiones_operador_ultima_actividad_en_check`: la actividad está entre `creada_en` y `vence_en`. No hay un `CHECK` de 12 horas sobre la misma fila, porque con la rotación de D42 la sesión nueva conserva el vencimiento de la original; el límite lo aplica quien crea la sesión (15b-5b);
    - `sesiones_operador_operador_id_fkey` hacia `operadores_plataforma`, `RESTRICT` al borrar y al actualizar.
  - **Índice.** `sesiones_operador_abiertas_idx` sobre `operador_id` con `cerrada_en IS NULL`. Prisma no representa índices parciales: vive solo en la migración.
  - **Triggers** `BEFORE UPDATE`, con error `23514`:
    - `sesiones_operador_cierre_definitivo`: un cierre registrado no se deshace ni cambia de fecha o motivo;
    - `sesiones_operador_columnas_inmutables`: `operador_id`, `identificador_hash`, `version_credencial`, `creada_en` y `vence_en` no cambian;
    - `sesiones_operador_actualizado_en` fija `actualizado_en`.
  - **Privilegios.** La tabla, su secuencia, el tipo y las funciones de los triggers son del rol de migraciones; la migración retira los privilegios por omisión. En `scripts/roles-base.mjs` la tabla entra en `TABLAS_SIN_ACCESO_APP`. Los roles de plataforma y de aprovisionamiento no la reciben porque sus ajustes retiran todo y solo conceden sus listas. Ningún rol distinto del dueño tiene acceso a la tabla ni a su secuencia.
  - **Prisma.** Modelo `SesionOperador` y enum `MotivoCierreSesionOperador`, relacionados con `OperadorPlataforma`.
  - **Pruebas.**
    - `test/migracion-sesiones-operador.e2e-spec.ts`: columnas y tipos, valores del enum, restricciones, índices, triggers, ausencia de RLS y propietario de la tabla, la secuencia, el tipo y las funciones; `CHECK` de hash, versión, cierre y actividad, unicidad, llave foránea y motivo desconocido; los tres motivos de cierre y el cierre irreversible; columnas inmutables, mientras la actividad y `mfa_completado_en` sí cambian; `actualizado_en`; un operador con sesiones no se borra ni cambia de id; la migración retira los privilegios por omisión.
    - `privilegios-base.e2e-spec.ts`: la API no tiene privilegios sobre la tabla, sus columnas ni su secuencia; la API, el rol de plataforma y el de aprovisionamiento reciben 42501 al leer, crear, actualizar, cerrar, borrar o vaciar sesiones y al usar o leer la secuencia; las listas efectivas exactas de los cuatro roles no cambian y repetir `prepararBase` las conserva.
    - `migracion-operadores-plataforma.e2e-spec.ts` borra primero `sesiones_operador` al recrear la tabla de operadores, y `aislamiento-restricciones.e2e-spec.ts` excluye su llave foránea de las llaves entre tablas de negocio.

**15b-5b. Funciones de sesión.**
- **Alcance.**
  - Migración nueva con funciones `SECURITY DEFINER` con los controles de D30 (D33): propietario controlado, `search_path` seguro con `pg_temp` al final, referencias cualificadas, sin SQL dinámico, `EXECUTE` revocado a `PUBLIC` y concedido solo al rol de plataforma con `FUNCIONES_PLATAFORMA`. Todas reciben el hash, nunca el identificador.
  - Crear: bloquea al operador, exige que esté activo y con el correo verificado, copia su `version_credencial` y fija el vencimiento absoluto a 12 horas. No verifica la contraseña: eso corresponde al inicio de sesión de 15b-6.
  - Validar: la sesión vale si existe, no está cerrada, no pasó el vencimiento absoluto ni 30 minutos sin actividad, y el operador sigue activo con la misma versión de credencial. Si vale, actualiza `ultima_actividad_en` (D36). Si no, devuelve un resultado genérico sin modificar la fila; en particular, una versión distinta rechaza la sesión sin cerrarla (D41).
  - Cerrar: cierra solo esa sesión, con motivo `cierre`.
  - Revocar: a partir de una sesión válida, cierra todas las sesiones abiertas de su operador con motivo `revocacion`. El script de aprovisionamiento no revoca sesiones (D40).
  - La rotación con motivo `rotacion` se agrega en 15b-7 (D42).
- **Concurrencia.** Las operaciones sobre una misma sesión se serializan con bloqueo de fila. Una validación que obtiene el bloqueo antes de un cierre puede tener éxito; una vez confirmado el cierre, las validaciones posteriores fallan.
- **Pruebas.**
  - Vencimiento absoluto a las 12 horas, aunque haya actividad reciente.
  - Vencimiento por inactividad a los 30 minutos, y renovación de `ultima_actividad_en` en cada validación correcta.
  - Cierre de una sesión y revocación de todas las del operador, sin afectar a otros operadores.
  - Dos sesiones del mismo operador son independientes: cerrar o dejar vencer una no afecta a la otra.
  - Restablecer la contraseña o desactivar con el script invalida todas las sesiones; la fila rechazada queda sin cambios.
  - Validación y cierre concurrentes: se serializan y, confirmado el cierre, las validaciones posteriores fallan.
  - Todos los fallos dan el mismo resultado genérico.
  - Controles de las funciones y ACL: solo el dueño y el rol de plataforma; la API y el aprovisionamiento reciben 42501; el rol de plataforma no tiene escritura directa sobre la tabla.
- **Implementación (15b-5b).**
  - **Migración.** `20261228120000_funciones_sesiones_operador` crea cuatro funciones `SECURITY DEFINER` en `plpgsql`, con `search_path = pg_catalog, pg_temp`, referencias `public."…"` y sin SQL dinámico. La migración retira `EXECUTE` a `PUBLIC`; `FUNCIONES_PLATAFORMA` lo concede solo al rol de plataforma.
    - `crear_sesion_operador(operador integer, hash_identificador text) RETURNS integer`: bloquea al operador activo y con correo verificado, copia `version_credencial` y fija `vence_en = now() + 12 horas`. Devuelve el id o `NULL` (operador no válido, hash nulo o fuera de formato, o hash repetido).
    - `validar_sesion_operador(hash_identificador text)`: devuelve `operador_id`, `version_credencial`, `mfa_completado` y `vence_en`, o ninguna fila. Bloquea solo la sesión. Vale si no está cerrada, `now() < vence_en`, `now() < ultima_actividad_en + 30 minutos`, el operador está activo y las versiones coinciden; entonces fija `ultima_actividad_en = now()` (D36). Si no, no modifica la fila (D41).
    - `cerrar_sesion_operador(hash_identificador text) RETURNS boolean`: cierra la sesión abierta con motivo `cierre`; una sesión ya cerrada o inexistente devuelve `false`.
    - `revocar_sesiones_operador(hash_identificador text) RETURNS integer`: exige una sesión vigente, bloquea al operador y luego la sesión, y cierra todas las sesiones abiertas de ese operador con motivo `revocacion`. Devuelve cuántas cerró, o 0.
  - **Bloqueos.** `crear` bloquea solo al operador; `validar` y `cerrar`, solo la sesión; `revocar`, el operador y después las sesiones. Ninguna función espera otro bloqueo mientras tiene el de una sesión, así que no hay ciclos.
  - **Decisión de implementación.** Los límites son estrictos: la sesión deja de valer al cumplir exactamente 12 horas o 30 minutos sin actividad. El reloj es el de la base (`now()`, inicio de la transacción).
  - **Pruebas.** `test/funciones-sesiones-operador.e2e-spec.ts`, con el rol de plataforma real: creación y sus rechazos; vencimiento absoluto (11 h 59 min vale, 12 h no) e inactividad (29 min vale y renueva, 30 min no, sin modificar la fila); cierre y cierre repetido; revocación de todas las sesiones del operador sin tocar las de otro, y sin efecto desde una sesión vencida; dos dispositivos independientes; restablecer y desactivar con el script real invalidan las sesiones sin modificar las filas; validación y cierre concurrentes forzados a esperar el mismo bloqueo; resultado vacío en todos los fallos; definición de las funciones, ACL exacta, 42501 para la API y el aprovisionamiento, y sin escritura directa para el rol de plataforma. `privilegios-base.e2e-spec.ts` pasa de 5 a 9 concesiones del rol de plataforma.

**15b-5c. Servicio de sesiones.**
- **Alcance.**
  - Servicio de plataforma sin ruta que usa `ConexionPlataformaService`. Ningún módulo de Nest lo importa todavía.
  - Genera el identificador de 32 bytes aleatorios en base64url, lo entrega una sola vez y solo envía su hash SHA-256 a las funciones (D34).
  - Validar, cerrar y revocar a partir del identificador. Un identificador con formato inválido no consulta la base.
  - El transporte del identificador queda para 15b-6 (D35).
  - No registra el identificador, su hash ni errores que los contengan; los fallos de la base salen con un mensaje fijo y sin causa.
- **Pruebas.**
  - El identificador es aleatorio, de 32 bytes y distinto en cada sesión; solo su hash llega a la base.
  - Ciclo completo con el rol de plataforma real: crear, validar, cerrar, revocar, dos dispositivos y cambio de versión de credencial.
  - Mismo resultado genérico en todos los fallos.
  - Ni las respuestas, ni los logs, ni la consola contienen el identificador o su hash.
- **Implementación (15b-5c).** `SesionesPlataformaService` en `apps/api/src/plataforma/sesiones/`, sin módulo ni ruta.
  - `generarIdentificadorSesion`, `esFormatoDeIdentificadorSesion` y `hashDeIdentificadorSesion` reutilizan las funciones de 15b-4b, que ya producen 32 bytes aleatorios en base64url y su SHA-256 (D34).
  - `crear(operadorId)` devuelve `{ identificador }` una sola vez, o `null`. `validar(identificador)` devuelve `{ operadorId, versionCredencial, mfaCompletado, venceEn }` o `null`. `cerrar` devuelve un booleano y `revocarTodas` cuántas sesiones cerró. Un identificador con formato inválido no consulta la base.
  - Un fallo de la base lanza `ErrorSesionesNoDisponibles`, con mensaje fijo y sin causa. No registra nada.
  - **Pruebas.** Unitarias (`sesiones-plataforma.service.spec.ts`): formato, unicidad y hash del identificador; solo el hash llega a la consulta; formatos inválidos sin consulta; resultados de cada función; errores fijos sin secretos; nada en Logger ni en la consola. E2E (`test/sesiones-plataforma.e2e-spec.ts`): ciclo completo con el rol de plataforma real, la base guarda solo los hashes, un cambio de versión invalida la sesión y nada se registra.

**15b-5d. Purga automática.**
- **Alcance.**
  - Función `SECURITY DEFINER` con los controles de D30 (D33) que borra las sesiones cerradas o vencidas hace más de 30 días (D39), en lotes acotados. `EXECUTE` revocado a `PUBLIC` y concedido solo al rol de plataforma (D30 y D33); ningún rol recibe `DELETE` directo sobre la tabla.
  - Ejecución automática periódica.
  - La revisión de D9 sigue siendo un requisito previo a producción (D39).
- **Pendiente antes de implementarla** (no aprobado como decisión de producto; resuelto como decisión de implementación reversible, ver «Implementación (15b-5d)»):
  - el instante desde el que se cuentan los 30 días de una sesión vencida por inactividad o por vencimiento absoluto (para las cerradas, `cerrada_en`);
  - el mecanismo de programación (tarea de la API, proceso aparte u otro); si exigiera ejecutar la función con un rol distinto del de plataforma, haría falta una decisión nueva;
  - el tamaño de lote y la frecuencia.
- **Pruebas.**
  - Borra las sesiones cerradas o vencidas con más de 30 días y conserva las abiertas y vigentes, y las cerradas o vencidas recientes.
  - Una sesión rechazada por versión distinta (D41) sigue abierta y solo se purga cuando además vence.
  - Repetir la purga no borra nada más.
  - Controles de la función y ACL; la API y el rol de aprovisionamiento no la ejecutan; ningún rol tiene `DELETE` directo.
- **Implementación (15b-5d).**
  - **Decisiones de implementación** (reversibles, no de producto), que resuelven los detalles pendientes de esta tarea:
    - los 30 días se cuentan desde `cerrada_en` en las sesiones cerradas, y en las abiertas desde el momento en que dejaron de valer: el menor entre `vence_en` y `ultima_actividad_en + 30 minutos`;
    - la purga la ejecuta la propia API con el rol de plataforma, sin dependencias nuevas: la primera vez un minuto después de arrancar y luego cada hora, con temporizadores que no retienen el proceso;
    - cada ejecución borra en lotes de 1000 filas, hasta 100 lotes; la función acepta como máximo 10000 por llamada y omite las filas bloqueadas.
  - **Migración.** `20261229120000_purga_sesiones_operador` crea `purgar_sesiones_operador(limite integer) RETURNS integer`, `SECURITY DEFINER` con los controles de D30. `EXECUTE` solo para el rol de plataforma (`FUNCIONES_PLATAFORMA`). Ningún rol tiene `DELETE` directo.
  - **Servicio.** `PurgaSesionesPlataformaService`, en `SesionesPlataformaModule` (`apps/api/src/plataforma/sesiones/`). Sin `DATABASE_URL_PLATAFORMA` no programa nada. Dos ejecuciones simultáneas comparten la misma. Un fallo registra solo un aviso fijo. Desde 15b-6, `PlataformaModule` importa `SesionesPlataformaModule` y la purga corre con la API. `PURGA_SESIONES_PLATAFORMA=desactivada` la apaga; solo lo usan las e2e, para que la purga de fondo no interfiera con sus datos.
  - **Pruebas.** Unitarias (`purga-sesiones-plataforma.service.spec.ts`): lotes, máximo de lotes, ejecuciones simultáneas, aviso fijo, programación con temporizadores simulados y sin conexión configurada. E2E (`test/purga-sesiones-operador.e2e-spec.ts`): cerradas, vencidas y vencidas por inactividad con más de 30 días se borran; las vigentes y las recientes se conservan; una sesión de otra versión sigue hasta vencer; límite del lote y repetición sin efecto; definición y ACL de la función; la API y el aprovisionamiento no la ejecutan y ningún rol borra directamente.

**15b-6. Inicio de sesión y guard exclusivo.**
- **Alcance.**
  - `PlataformaModule` importa `ConexionPlataformaModule`.
  - Inicio de sesión con correo y contraseña, solo en el origen reservado (D26). En cualquier otro host, las rutas de plataforma responden 404.
  - Un correo inexistente, sin verificar o inactivo, o una contraseña errónea, reciben el mismo 401 genérico, con verificación simulada contra un hash Argon2id.
  - Las rutas de plataforma llevan una marca de controlador: con ella los guards globales de empresa no corren y el guard de plataforma es obligatorio. Ninguna ruta fuera de `/api/plataforma` lleva la marca.
  - Decide e implementa el transporte del identificador de sesión (D35).
  - El guard valida la sesión del servidor en cada petición; cada validación correcta actualiza la actividad (D36).
  - Hasta completar el MFA, la sesión solo da acceso a las rutas de MFA, con denegación por defecto.
  - Cierre de sesión y consulta de la sesión actual, sin datos de empresas.
  - El inventario de rutas clasifica `/api/plataforma/*` como exclusión justificada.
- **Pruebas.**
  - Host reservado frente a subdominios de empresa y otros hosts.
  - 401 genérico en todos los casos de fallo.
  - El token de empresa no sirve en plataforma, ni el de plataforma en rutas de empresa.
  - Marca obligatoria en las rutas de plataforma.
  - Una sesión sin MFA no pasa de las rutas de MFA.

- **Implementación (15b-6).**
  - **Módulo.** `PlataformaModule` (`apps/api/src/plataforma/plataforma.module.ts`) importa `ConexionPlataformaModule` y `SesionesPlataformaModule`, y lo importa `AppModule`. Sin `DATABASE_URL_PLATAFORMA` la API arranca igual: el inicio de sesión responde 503 genérico.
  - **Origen reservado.** `PLATAFORMA_ORIGEN` fija el origen (D26). Sin la variable, toda ruta de plataforma responde 404. Un valor que no sea un origen http o https sin credenciales, ruta, consulta ni fragmento detiene el arranque; en producción además exige https. El host se compara con `solicitud.hostname`, como las rutas de empresa, así que detrás de un proxy rige `CONFIAR_PROXY`.
  - **Marca y guards.** `@ControladorPlataforma()` (`comun/decoradores/plataforma.decorator.ts`) marca los controladores de `/api/plataforma`.
    - Con la marca, `AutenticacionGuard` y `PermisosGuard` no corren: no leen el token de empresa ni fijan contexto de empresa.
    - `PlataformaGuard`, global, exige la marca en toda ruta bajo `/api/plataforma` (sin ella responde 404, y `AutenticacionGuard` también responde 404 en vez de 401) y rechaza con 404 una ruta marcada fuera de ese prefijo.
    - En cualquier host distinto del reservado responde el mismo cuerpo que una ruta inexistente.
    - Las escrituras exigen el encabezado `Origin` igual a `PLATAFORMA_ORIGEN` (403 si falta o no coincide).
    - Valida la sesión del servidor en cada petición (la validación renueva la actividad, D36) y deja la sesión en la solicitud.
    - Sin MFA completo deniega por defecto con `403` y `codigo: MFA_PENDIENTE`; solo pasan las rutas con `@AntesDeMfa()`. `@SinSesionPlataforma()` solo se usa en el inicio de sesión.
  - **Rutas.** `POST /api/plataforma/sesion/iniciar` (`{ correo, contrasena }`), `GET /api/plataforma/sesion` (operador `{ id, nombre, correo }`, `mfaCompletado` y `venceEn`, sin datos de empresas) y `POST /api/plataforma/sesion/cerrar` (204). El inventario de rutas las clasifica como exclusiones justificadas.
  - **Inicio de sesión.**
    - Correo normalizado como en el aprovisionamiento (NFC, recorte y minúsculas) y contraseña con NFKC.
    - Verificación Argon2id con `crypto.argon2` de Node, sin dependencias nuevas, leyendo los parámetros del hash PHC dentro de límites; un correo inexistente se verifica contra parámetros simulados de igual costo.
    - Correo inexistente, sin verificar o inactivo, contraseña errónea o una base que no crea la sesión responden el mismo 401 («El correo o la contraseña no son correctos.»), sin cookie.
    - Si la versión de credencial cambió entre la lectura y la creación de la sesión (un restablecimiento simultáneo), la sesión se cierra y responde 401.
    - Una cookie previa del mismo navegador se cierra al iniciar otra sesión.
    - Un fallo de la base responde 503 con un mensaje fijo.
  - **Transporte (decisión de implementación de D35).** Cookie de sesión `HttpOnly`, `SameSite=Strict`, `Path=/`, sin `Domain` y con `Max-Age` igual al vencimiento absoluto. Con https se llama `__Host-almacenity_plataforma` y lleva `Secure`; con http (solo desarrollo local) se llama `almacenity_plataforma`. El identificador nunca va en el cuerpo ni en encabezados de respuesta distintos de `Set-Cookie`, y la respuesta del inicio lleva `Cache-Control: no-store`.
    - Motivo: el JavaScript de la página no puede leer el identificador, y al no tener `Domain` el navegador no lo envía a los subdominios de empresa.
    - CSRF: `SameSite=Strict`, la comprobación de `Origin` en toda escritura y la ausencia de CORS, que obliga a una petición del mismo origen para enviar JSON.
    - Límite: un cliente que no maneje cookies (por ejemplo, la futura app nativa) no puede usar la plataforma; la plataforma es solo web.
  - **Pruebas.**
    - Unitarias: `origen-plataforma.spec.ts`, `cookie-sesion.spec.ts`, `contrasena-operador.spec.ts` (compatibilidad con el hash del script, NFKC, hashes inválidos), `plataforma.guard.spec.ts` (marca, host, `Origin`, cookie, MFA) y `autenticacion-plataforma.service.spec.ts` (401 genérico, carrera de versión, cierre de la sesión anterior, 503 sin detalles); `autenticacion.guard.spec.ts` y `permisos.guard.spec.ts` no corren con la marca.
    - E2E (`test/autenticacion-plataforma.e2e-spec.ts`):
      - inicio en el origen reservado con la cookie y solo el hash en la base;
      - sesión actual sin datos de empresas y renovación de la actividad;
      - mismo 401 para los cuatro casos de fallo, sin crear sesiones;
      - 404 idéntico al de una ruta inexistente en un subdominio de empresa, el dominio sin subdominio, `localhost` y otro dominio;
      - 403 sin `Origin` o con otro origen;
      - el token de empresa no sirve en plataforma ni la cookie de plataforma en rutas de empresa, en ningún host;
      - cierre, reemplazo de la sesión anterior e invalidez al subir la versión de credencial;
      - sin MFA solo pasan las rutas previas;
      - una ruta bajo `/api/plataforma` sin la marca responde 404;
      - la marca está en todos los controladores de `/api/plataforma` y en ningún otro.

**15b-7. MFA con TOTP y códigos de recuperación.**
- **Alcance.**
  - Registro obligatorio de un factor antes de cualquier operación administrativa.
  - TOTP con su secreto protegido.
  - Códigos de recuperación de un solo uso, entregados una vez y guardados como hash.
  - Verificar el segundo factor marca la sesión como completa y rota el identificador: la nueva sesión conserva el vencimiento absoluto y la versión de credencial, y la anterior se cierra con motivo `rotacion` (D42).
  - Tablas de factores y de códigos, con privilegios solo para el rol de plataforma.
- **Pruebas.**
  - Sin factor no hay operaciones administrativas.
  - TOTP válido, inválido y repetido.
  - Cada código de recuperación sirve una sola vez.
  - Los secretos y códigos no aparecen en logs ni en respuestas posteriores.
  - Restablecer la contraseña invalida las sesiones completas.

- **Implementación (15b-7).**
  - **Migración.** `20261230120000_mfa_operador` crea `factores_totp_operador` (un TOTP por operador; secreto cifrado, `confirmado_en`, `ultimo_paso`) y `codigos_recuperacion_operador` (hash SHA-256 único, `usado_en`, `revocado_en`), globales, sin `empresa_id` ni RLS, con llaves foráneas `RESTRICT` y los privilegios por omisión retirados.
    - `CHECK`: formato del secreto cifrado (`v1.<iv>.<etiqueta>.<cifrado>`, nunca el secreto en claro), formato del hash, un factor pendiente sin paso y un código no puede estar usado y revocado a la vez.
    - Triggers: un factor confirmado no cambia de secreto, no vuelve a pendiente ni retrocede su último paso; un código usado o revocado no se reactiva ni cambia.
  - **Privilegios.** Ningún rol tiene privilegios sobre las tablas (entran en `TABLAS_SIN_ACCESO_APP`). El rol de plataforma solo ejecuta siete funciones `SECURITY DEFINER` con los controles de D30/D33 (`FUNCIONES_PLATAFORMA`): `estado_mfa_operador`, `registrar_totp_operador`, `totp_operador`, `confirmar_totp_operador`, `verificar_totp_operador`, `usar_codigo_recuperacion_operador` y `regenerar_codigos_recuperacion_operador`. Tres funciones internas (`sesion_operador_para_mfa`, `rotar_sesion_operador_mfa` y `codigos_recuperacion_validos`) no son `SECURITY DEFINER` y solo las ejecuta el dueño.
  - **Reglas en la base.**
    - Toda función recibe el hash de la sesión y la valida como `validar_sesion_operador`, bloqueando operador y después sesión.
    - Antes de completar el MFA solo se registra un TOTP si el operador no tiene ningún factor confirmado, para que la contraseña sola no agregue factores. Un TOTP confirmado no se reemplaza.
    - El TOTP exige un paso de tiempo posterior al último aceptado: un código no se repite, tampoco en verificaciones simultáneas.
    - Confirmar el TOTP reemplaza los códigos de recuperación disponibles por diez nuevos; regenerarlos exige el MFA completo.
    - Rotación (D42): al completar el MFA se crea una sesión nueva con el mismo operador, versión de credencial y vencimiento absoluto, con `mfa_completado_en`, y la anterior se cierra con motivo `rotacion`, en la misma transacción que consume el paso o el código.
  - **Decisiones de implementación.**
    - TOTP según RFC 6238 (SHA-1, 6 dígitos, 30 segundos, un paso de tolerancia a cada lado) con `node:crypto`, sin dependencias nuevas; secreto aleatorio de 160 bits en base32.
    - El secreto se cifra en la API con AES-256-GCM, IV aleatorio y el operador como dato autenticado, con la clave `PLATAFORMA_CLAVE_MFA` (32 bytes en base64). La base nunca recibe el secreto en claro. Sin la clave, el MFA responde 503; en producción, con `PLATAFORMA_ORIGEN` definido y sin la clave, la API no arranca. La rotación de esta clave no está implementada (el prefijo `v1` la prevé).
    - Códigos de recuperación de 80 bits en base32 (`XXXX-XXXX-XXXX-XXXX`), normalizados sin guiones, espacios ni minúsculas antes del hash.
  - **Rutas** (`/api/plataforma/mfa`, todas con la marca de plataforma; `codigos-recuperacion` exige MFA completo y las demás son previas al MFA):
    - `GET` → `{ mfaCompletado, totp: 'confirmado' | 'pendiente' | 'sin_registrar', codigosRecuperacionDisponibles }`, sin secretos;
    - `POST totp` → `{ secreto, uri }` (`otpauth://`), entregados una sola vez, con `Cache-Control: no-store`; 409 si ya hay un TOTP confirmado;
    - `POST totp/confirmar` `{ codigo }` → `{ mfaCompletado, codigosRecuperacion }`, una sola vez, y la cookie de la sesión rotada;
    - `POST totp/verificar` y `POST recuperacion` `{ codigo }` → `{ mfaCompletado: true }` y la cookie rotada; 409 si la sesión ya tenía el MFA completo;
    - `POST codigos-recuperacion` → `{ codigosRecuperacion }`.
    - Un código erróneo, repetido o ya usado responde 400 con un mensaje genérico.
  - **Sin implementar (requiere decisión).** El procedimiento cuando un operador pierde todos sus factores y códigos sigue sin decidir (ver «Detalles por fijar»): no hay recuperación total de factores ni reemplazo de un TOTP confirmado.
  - **Pruebas.**
    - Unitarias: `totp.spec.ts` (vectores del RFC 6238, base32, ventana, formatos), `cifrado-secretos.spec.ts` (IV distinto, otro operador, otra clave o texto alterado no descifran, validación de la clave), `codigos-recuperacion.spec.ts` y `mfa-plataforma.service.spec.ts` (paso exacto, rotación, 400/409/503 sin llegar a la base, secreto guardado solo cifrado, arranque en producción sin clave).
    - E2E `test/mfa-plataforma.e2e-spec.ts`: sin factor confirmado no hay operaciones administrativas; registro, confirmación y rotación (la sesión anterior queda cerrada con `rotacion`, la nueva conserva vencimiento y versión); TOTP repetido o inválido rechazado y paso posterior aceptado; dos verificaciones simultáneas con el mismo código, solo una tiene éxito; cada código de recuperación sirve una vez y no sirve para otro operador; regenerar exige MFA y revoca los anteriores; con un factor confirmado no se registra otro; subir la versión de credencial invalida las sesiones completas; secretos y códigos fuera de registros, respuestas y la base; definición y ACL de las funciones; funciones internas sin `EXECUTE` ajeno; la API, el aprovisionamiento y la plataforma no leen ni escriben las tablas directamente; sesiones cerradas o inexistentes rechazadas sin cambios; restricciones y triggers aun con el rol propietario.
    - `privilegios-base.e2e-spec.ts`: el rol de plataforma pasa a 17 concesiones y la API no tiene acceso a las tablas ni a sus secuencias.

**15b-8. Passkeys.**
- **Alcance.**
  - Registro y verificación de passkeys (WebAuthn) ligadas al origen reservado, como factor preferido.
  - TOTP queda como alternativa.
- **Pruebas.**
  - Registro y verificación.
  - Un desafío es de un solo uso.
  - Una passkey no sirve en otro origen.
  - Un operador con passkey y TOTP puede usar cualquiera de los dos.

- **Implementación (15b-8).**
  - **Migración.** `20261231120000_passkeys_operador` crea, globales y sin `empresa_id` ni RLS:
    - `passkeys_operador`: identificador de la credencial (base64url, único entre todos los operadores), clave pública COSE, contador de firmas, transportes y último uso. Un trigger impide cambiar la credencial, la clave o el operador y que el contador retroceda.
    - `desafios_webauthn_operador`: un desafío por sesión y tipo (`registro` o `autenticacion`), guardado como hash SHA-256, con vencimiento de cinco minutos y `usado_en`; se borra en cascada con su sesión.
    - Cambia `estado_mfa_operador` (agrega `passkeys`), `registrar_totp_operador` y `regenerar_codigos_recuperacion_operador` para contar cualquier factor confirmado (TOTP o passkey).
  - **Privilegios.** Ningún rol tiene privilegios sobre las tablas (`TABLAS_SIN_ACCESO_APP`). El rol de plataforma ejecuta cuatro funciones `SECURITY DEFINER` nuevas con los controles de D30/D33: `crear_desafio_webauthn_operador`, `passkeys_operador_sesion`, `registrar_passkey_operador` y `verificar_passkey_operador` (21 concesiones en total). `operador_tiene_factor` y `consumir_desafio_webauthn_operador` son internas, sin `SECURITY DEFINER` y solo del dueño.
  - **Reglas en la base.**
    - Antes de completar el MFA solo se registra una passkey si el operador no tiene ningún factor confirmado; con el MFA completo se agregan más.
    - El desafío se consume en la misma transacción que registra la passkey o completa el MFA: es de un solo uso, ligado a la sesión que lo pidió y vence a los cinco minutos.
    - La verificación exige que la passkey sea del operador de la sesión y que el contador avance cuando el autenticador lo usa (posible clon).
    - Registrar la primera passkey o verificar con una passkey rota la sesión como en D42. Registrar la primera passkey entrega diez códigos de recuperación, igual que el TOTP; agregar otra con el MFA completo no rota ni cambia los códigos.
  - **Decisiones de implementación.**
    - Biblioteca `@simplewebauthn/server` 14 (licencia MIT, mantenida, publicada en noviembre de 2026, exige Node 22 o superior). Valida la firma, el origen, el rpId, la verificación de usuario y el formato; la API solo pasa el hash del desafío recibido a la base, que decide si es el vigente.
    - rpId = host de `PLATAFORMA_ORIGEN` y origen esperado = `PLATAFORMA_ORIGEN`: una passkey del origen reservado no sirve en otro host.
    - `userVerification: 'required'`, atestación `none`, identificador de usuario `operador-plataforma:<id>` (sin correo). El correo solo va como nombre visible en el autenticador.
  - **Rutas** (`/api/plataforma/mfa/passkeys`, previas al MFA, todas `POST`):
    - `opciones-registro` y `opciones-verificacion` → opciones de WebAuthn con `Cache-Control: no-store`; 409 si la sesión no puede usarlas;
    - `registro` `{ respuesta }` → `{ mfaCompletado: true, codigosRecuperacion }` (`null` si ya había MFA) y, si era el primer factor, la cookie rotada;
    - `verificacion` `{ respuesta }` → `{ mfaCompletado: true }` y la cookie rotada;
    - una respuesta inválida, de otro origen, con un desafío usado, vencido o de otra sesión, o con el contador sin avanzar responde 400 con un mensaje genérico.
    - `GET /api/plataforma/mfa` incluye `passkeys`.
  - **Pruebas.**
    - Unitarias: `passkeys-plataforma.service.spec.ts` (opciones, hash del desafío, 400/409/503 sin escribir en la base).
    - E2E `test/passkeys-plataforma.e2e-spec.ts` con un autenticador por software (`test/autenticador-webauthn.ts`, ES256 y CBOR propios): primer factor con passkey y rotación; verificación y desafío de un solo uso; otro origen, otro rpId, sin verificación de usuario o con otro desafío rechazados sin consumir el desafío; desafío de otra sesión o vencido; contador que no avanza; con TOTP y passkey sirve cualquiera; credencial duplicada o de otro operador; definición y ACL de las funciones; la API, el aprovisionamiento y la plataforma no leen ni escriben las tablas; triggers aun con el rol propietario.
    - `privilegios-base.e2e-spec.ts` pasa a 21 concesiones y `aislamiento-restricciones.e2e-spec.ts` excluye las tablas de plataforma de las llaves foráneas por empresa (las de 15b-7 tampoco eran de negocio).

**15b-9. Límites de intentos compartidos.**
- **Alcance.**
  - Cinco fallos por correo en 15 minutos y un límite configurable por IP.
  - Demoras progresivas, sin bloqueo permanente.
  - Claves con un prefijo propio de plataforma.
  - Contadores en un almacén compartido entre instancias, detrás de una interfaz con implementación en memoria para pruebas y desarrollo. Producción no habilita el inicio de sesión de plataforma sin el almacén compartido.
  - Cubre el inicio de sesión, la verificación del segundo factor y el uso de códigos de recuperación.
- **Pruebas.**
  - El sexto fallo dentro de la ventana se demora o se rechaza con `Retry-After`.
  - La cuenta se libera al pasar la ventana.
  - Los fallos de plataforma no afectan los límites de empresa desde la misma IP, ni al revés.
  - Dos instancias que comparten el almacén ven el mismo contador.

- **Implementación (15b-9).**
  - **Alcance cubierto.** `POST /api/plataforma/sesion/iniciar` (clave por correo normalizado), `POST /api/plataforma/mfa/totp/verificar`, `POST /api/plataforma/mfa/recuperacion` y `POST /api/plataforma/mfa/passkeys/verificacion` (clave por operador de la sesión), cada una además con la clave por IP. Un interceptor de plataforma (`LimitarFallosPlataforma`) consulta antes de ejecutar la ruta y registra el fallo después: 401 en el inicio de sesión y 400 en el segundo factor. Un éxito limpia la clave del identificador, no la de la IP.
  - **Reglas.** Ventana fija de 15 minutos desde el primer fallo. Por identificador: sin demora en los dos primeros fallos, 1 s tras el tercero, 2 s tras el cuarto y, desde el quinto, rechazo hasta el fin de la ventana. Por IP: `PLATAFORMA_FALLOS_POR_IP` (30 por omisión, entero no menor que 5), rechazo hasta el fin de la ventana al llegar al límite. Al pasar la ventana la cuenta se libera; no hay bloqueo permanente. El rechazo responde 429 con `Retry-After` y el mismo mensaje que los límites de empresa, sin revelar si el correo existe.
  - **Claves separadas.** Prefijo `plataforma:correo:`, `plataforma:operador:` y `plataforma:ip:` en un almacén propio; los contadores de empresa (`RegistroFallos` y el throttler) no se comparten ni se consultan.
  - **Almacén.** Interfaz `AlmacenLimitesPlataforma` (`ALMACEN_LIMITES_PLATAFORMA`): `consultar(claves, ventanaMs)` devuelve los registros de varias claves y la hora de referencia en una sola llamada, `registrarFallos(claves, ventanaMs)` suma un fallo a varias claves a la vez y `borrar(clave)` limpia una. Dos implementaciones: `AlmacenLimitesPostgresql` (por omisión y la única admitida en producción) y `AlmacenLimitesMemoria` (desarrollo y pruebas). Un error del almacén responde 503.
  - **Almacén compartido en PostgreSQL (aprobado).** Migración `20270106120000_limites_plataforma`:
    - Tabla `limites_plataforma` (`clave_hash` como llave, `fallos`, `inicio`, `ultimo`, `vence_en`), sin privilegios para ningún rol de la aplicación (`TABLAS_SIN_ACCESO_APP`) y con restricciones de formato del hash, fallos positivos y tiempos coherentes.
    - Cuatro funciones `SECURITY DEFINER` del dueño, con `search_path = pg_catalog, pg_temp`, referencias calificadas, `EXECUTE` revocado a `PUBLIC` y concedido solo al rol de plataforma (`FUNCIONES_PLATAFORMA`): `consultar_limites_plataforma(text[])`, `registrar_fallos_limites_plataforma(text[], integer)`, `borrar_limite_plataforma(text)` y `purgar_limites_plataforma(integer)`.
    - Las claves viajan y se guardan solo como hash SHA-256 hexadecimal calculado en la API: ni correos, ni IP, ni teléfonos llegan a la base. Es seudonimización, no anonimización. Las funciones aceptan de 1 a 8 hashes válidos y ventanas de 1 segundo a 1 día; otro valor responde `22023` sin leer ni escribir.
    - El reloj es el de la base, así que todas las instancias ven la misma ventana. La consulta y la purga usan `now()`; la consulta devuelve también esa hora.
    - El registro procesa las claves sin repetidas y en orden, para no perder incrementos ni bloquearse en ciclo con llamadas concurrentes. Una clave cuya ventana terminó empieza una nueva.
    - **Corrección de concurrencia (migración `20270110120000_limites_plataforma_concurrencia`, sin aplicar en ninguna base persistente).** La versión de `20270106120000` tomaba `now()`, la hora de inicio de la transacción: una llamada que esperaba el bloqueo de una fila creada o reiniciada por otra transacción iniciada después escribía un `ultimo` anterior a `inicio` y violaba `limites_plataforma_tiempos_check` (falla intermitente de la e2e de concurrencia). La migración nueva reemplaza la función con `CREATE OR REPLACE`, que conserva el dueño, los permisos, `SECURITY DEFINER`, el `search_path`, la firma, las validaciones y el resultado. Para cada clave, en orden, bloquea la fila (`FOR UPDATE`) y solo entonces toma la hora (`clock_timestamp()`, nunca anterior al `ultimo` guardado); si la fila no existe, la inserta con `ON CONFLICT DO NOTHING` y, si otra transacción la creó mientras tanto, vuelve a bloquearla y la actualiza. Los límites, la ventana y las reglas no cambian. `20270106120000` no se modificó.
    - La API usa la conexión de plataforma (`ConexionPlataformaService`, `DATABASE_URL_PLATAFORMA`); `LimitesPlataformaModule` importa `ConexionPlataformaModule`. Sin esa URL, las rutas limitadas responden 503.
  - **Selección.** `LIMITES_PLATAFORMA_ALMACEN`: `postgresql` (por omisión) o `memoria`. Otro valor, o `memoria` con `NODE_ENV=production`, impide arrancar la API. Las e2e usan `memoria` por omisión para que los contadores no se acumulen entre suites; `limites-plataforma-postgresql.e2e-spec.ts` usa PostgreSQL.
  - **Purga.** `PurgaLimitesPlataformaService`, en `LimitesPlataformaModule`, igual que la de sesiones: primera ejecución al minuto y luego cada hora, lotes de 1000 y como máximo 100 lotes por ejecución (la función acota cada lote a 10000), filas bloqueadas por un registro concurrente se saltan, dos ejecuciones simultáneas comparten la misma y un fallo solo registra un aviso fijo. Borra los contadores cuya ventana ya terminó. No se programa sin `DATABASE_URL_PLATAFORMA`, con el almacén en memoria o con `PURGA_LIMITES_PLATAFORMA=desactivada` (solo lo usan las e2e). La cola de avisos de correcciones (D180) tampoco se programa con `AVISOS_VINCULO=desactivados`, también solo para las e2e.
  - **Límites de invitaciones (15e).** Comparten el almacén, así que también quedan en PostgreSQL con su propio prefijo de clave. La aceptación de invitaciones, aunque es una ruta de empresa, usa la conexión de plataforma solo para estas funciones.
  - **Limitación conocida (sin cambios).** La consulta y el registro siguen siendo dos pasos: bajo concurrencia, varias peticiones simultáneas pueden superar el límite en unos pocos intentos antes de que el contador lo refleje.
  - **Decisiones de implementación.** Los valores de las demoras previas al límite (1 s y 2 s), la ventana fija y el mínimo de 5 para el límite por IP. El valor de producción del límite por IP sigue por fijar (D28).
  - **Pruebas.**
    - Unitarias: `reglas-limites.spec.ts` (prefijos, demoras, fin de ventana, almacén en memoria, configuración del límite por IP), `limites-plataforma.service.spec.ts` (503 sin almacén o con error, identificador e IP por separado, el éxito solo limpia el identificador), `almacen-limites.provider.spec.ts` (PostgreSQL por omisión, memoria rechazada en producción, valor desconocido), `almacen-limites-postgresql.spec.ts` (solo hashes, una llamada por operación, hora de la base) y `purga-limites-plataforma.service.spec.ts`.
    - E2E `test/limites-plataforma-postgresql.e2e-spec.ts`: propiedades de las funciones; `EXECUTE` solo para el dueño y el rol de plataforma (la API y el aprovisionamiento reciben 42501); ningún rol con privilegios sobre la tabla (42501 al leer, insertar, actualizar o borrar); entradas inválidas responden 22023; solo se guardan hashes; dos instancias de la API comparten el contador por IP; la ventana termina según el reloj de la base; registros concurrentes en órdenes opuestos sin pérdidas ni bloqueos en ciclo; purga por lotes que conserva los vigentes; los fallos de empresa no usan el almacén; las claves de invitaciones no cuentan para plataforma. `privilegios-base.e2e-spec.ts` incluye la tabla y las cuatro funciones.
    - E2E `test/limites-plataforma.e2e-spec.ts` con un reloj controlado: el sexto intento por correo responde 429 con `Retry-After` aun con la contraseña correcta y se libera al pasar la ventana; demoras progresivas; límite por IP configurable con correos distintos; los fallos de plataforma no afectan el límite de empresa desde la misma IP ni al revés; dos instancias con el mismo almacén ven el mismo contador; TOTP, códigos de recuperación y passkeys comparten la clave del operador; sin almacén responde 503 sin crear sesión.

**15b-10. Suite de separación.**
- **Alcance.** Una suite que reúne los cruces entre plataforma y empresas.
- **Pruebas.**
  - Tokens y sesiones de un lado no sirven en el otro, con y sin subdominio.
  - El host nunca autoriza: ni el origen reservado da acceso sin sesión, ni un subdominio de empresa da acceso a plataforma.
  - El rol de la API no lee ninguna tabla de plataforma.
  - El rol de plataforma no lee tablas de empresa.
  - Ninguna ruta de plataforma devuelve datos de negocio.

- **Implementación (15b-10).** `test/separacion-plataforma.e2e-spec.ts` reúne los cruces; complementa las pruebas de 15b-6 a 15b-9.
  - **Sesiones y tokens.** El token de empresa (dueño y desarrollador) no sirve en ninguna ruta de plataforma, ni como `Authorization` ni como cookie: 401 en el origen reservado y 404 en un subdominio de empresa o en el dominio sin subdominio. Una sesión de plataforma con MFA completo no sirve en rutas de empresa en ningún host, ni como cookie ni como `Authorization`. Con las dos credenciales a la vez cada lado usa solo la suya.
  - **Host.** El origen reservado sin sesión responde 401 en plataforma y en empresas; un subdominio de empresa, `admin.<empresa>` o un host que solo termina igual responden 404 aun con una sesión de plataforma válida; sin MFA completo no hay operaciones administrativas.
  - **Roles.** Las tablas de operadores son exactamente las conocidas (una tabla nueva obliga a revisar la suite). El rol de la API no tiene privilegios de tabla ni de columna sobre ellas ni ejecuta funciones `SECURITY DEFINER` de plataforma. El rol de plataforma no tiene privilegios sobre ninguna tabla salvo `SELECT` en `empresas` y `operadores_plataforma`, no es superusuario, no salta RLS y no es dueño de objetos.
  - **Rutas.** Las rutas con la marca de plataforma son exactamente una lista revisada; las de consulta, con MFA completo, solo devuelven campos del operador y del MFA.
  - La regla «denegación por defecto» se cumple con el guard exclusivo (15b-6): una ruta bajo `/api/plataforma` sin la marca responde 404 y las rutas marcadas exigen sesión salvo `@SinSesionPlataforma`. Los permisos por operador llegan en 15c.

**Detalles por fijar antes de producción** (no aprobados):
- el canal de envío de la verificación de correo;
- el almacén compartido de los límites;
- la fuente de contraseñas comprometidas;
- el valor del límite por IP;
- el procedimiento cuando un operador pierde todos sus factores y sus códigos de recuperación;
- la biblioteca de WebAuthn: 15b-8 usa `@simplewebauthn/server` como decisión de implementación reversible, pendiente de confirmar (Argon2id y TOTP usan `node:crypto`, sin dependencias, desde 15b-3 y 15b-7);
- la clave `PLATAFORMA_CLAVE_MFA` de producción, su custodia y su rotación.

**15c. Permisos de plataforma.**
- **Alcance.**
  - Catálogo de permisos de operador, separado del catálogo de empresas, y guard propio con denegación por defecto.
  - Primera ruta de solo lectura sobre `empresas`, que no devuelve datos de negocio.
  - `permisos.administrar` sigue siendo de la clase `desarrollador` hasta la fase 16.
  - Toda operación administrativa exige una sesión con MFA completo (D23).
- **Pruebas.**
  - Operador sin el permiso → 403.
  - Una ruta de plataforma sin permiso declarado se rechaza.
  - Ningún permiso de operador aparece en los permisos efectivos de una empresa.

- **Implementación (15c).**
  - **Catálogo.** `apps/api/src/plataforma/permisos/catalogo-permisos-plataforma.ts`, separado de `CATALOGO_PERMISOS` de empresas y sin códigos en común: `plataforma.empresas.ver` (15c), `plataforma.empresas.crear` (15e), `plataforma.empresas.subdominio` (15d) y `plataforma.empresas.suspender` (15h). D170 y D173 agregan `plataforma.reclamos.ver`, `plataforma.reclamos.revisar`, `plataforma.reclamos.aprobar` y `plataforma.rechazos_telefono.ver`; un operador no puede tener a la vez permisos de reclamos y de empresas. D190 agrega `plataforma.avisos_vinculo.reenviar`, con la misma separación, que D195 confirma. `plataforma.empresas.crear` autoriza también la asignación inicial del código de empresa a las empresas que lo tienen pendiente (`PATCH /api/plataforma/empresas/:id/codigo`, entrega 2 de `autenticacion-centralizada.md`, sección 8.2). `permisos.administrar` no está en él y sigue siendo de la clase `desarrollador` hasta la fase 16.
  - **Asignación (decisión de implementación, reversible).** Columna `operadores_plataforma.permisos` (`TEXT[]`, vacía por omisión) con un `CHECK` que solo admite códigos del catálogo (migración `20270101120000_permisos_operador`). La administra el script de aprovisionamiento con `permisos --correo <correo> --permisos <lista | ninguno>`, que reemplaza la lista completa; el rol de aprovisionamiento recibe `SELECT` y `UPDATE` solo sobre esa columna, dentro de D25. Cambiar permisos no sube la versión de credencial: se leen en cada petición y aplican de inmediato. No hay historial de cambios de permisos de operador. Antes de ejecutarlo hay que comparar la lista actual con la nueva, según el procedimiento de la sección 8.16 de `autenticacion-centralizada.md`.
  - **Guard.** `PlataformaGuard`, después de validar la sesión y el MFA, deniega por defecto: pasa una ruta marcada `@CuentaPropiaPlataforma()` (opera solo sobre la cuenta del operador, como regenerar sus códigos) o una con `@PermisoPlataforma(codigo)` cuyo código esté en el catálogo y en los permisos vigentes del operador (activo y con la misma versión de credencial). Una ruta sin ninguna de las dos marcas, o con un código fuera del catálogo, responde 403. Las rutas previas al MFA (`@AntesDeMfa`) y sin sesión no cambian.
  - **Primera ruta.** `GET /api/plataforma/empresas` con `plataforma.empresas.ver`: `id`, `nombre`, `identificador`, `activa` y `creadoEn` de todas las empresas, leídos con el `SELECT` que el rol de plataforma ya tenía; ningún dato de negocio ni configuración (`whatsapp`).
  - **Pruebas.**
    - Unitarias: `plataforma.guard.spec.ts` (cuenta propia sin consultar permisos; sin permiso declarado, fuera del catálogo, sin el permiso o sin permisos → 403; sin MFA no consulta permisos; con el permiso pasa; un error al leerlos no deja pasar) y `aprovisionamiento-operadores.spec.ts` (análisis de `permisos`).
    - E2E `test/permisos-plataforma.e2e-spec.ts`: operador sin el permiso → 403 aun con MFA; con él, la lista solo trae los cinco campos y todas las empresas; sin MFA → `MFA_PENDIENTE`; ruta sin permiso declarado o con uno de empresa → 403; retirar el permiso aplica en la siguiente petición; catálogos disjuntos y ningún código de operador en `rol_permisos`; la base rechaza códigos ajenos aun con el rol propietario; el rol de plataforma no actualiza permisos y el de la API no los lee.
    - `aprovisionamiento-operadores.e2e-spec.ts` (asignar, deduplicar, rechazar códigos ajenos sin cambios, operador inexistente, retirar; la versión de credencial no cambia), `separacion-plataforma`, `privilegios-base` y `migracion-operadores-plataforma` actualizadas con la columna nueva.

**15d. Subdominio, identificador y marca interna.**
- **Alcance.**
  - Migración que agrega `subdominio` único, copia el valor de `identificador` y valida etiquetas DNS normalizadas y los nombres reservados de D21. Si un valor existente no cumple, la migración se detiene sin cambiar nada.
  - `identificador` queda inmutable. Las empresas no se borran, así que nunca se reasigna; una fase que permita borrar empresas debe mantenerlo reservado.
  - Marca de empresa interna, activada solo en la bodega (D8). Un trigger impide quitarla, ponerla en otra empresa o cambiar el identificador de la interna.
  - Las rutas públicas y la comparación del host privado (sección 6.1) pasan a resolver la empresa por `subdominio`.
  - Cambio de subdominio por operadores con una función acotada (D16) y un registro de auditoría inmutable (quién, cuándo, valor anterior y nuevo).
- **Pruebas.**
  - Estado exacto tras la migración y repetición sobre una base con datos.
  - Las URL existentes siguen resolviendo.
  - Subdominios inválidos, reservados y duplicados se rechazan.
  - `identificador` no cambia.
  - El cambio de subdominio solo lo hace un operador y deja auditoría.
  - La marca interna está protegida frente al rol de plataforma y al de la API.
- **Fuera de alcance.** «No facturable y fuera de los límites comerciales» se aplica en la fase 18. La demo es otra empresa (fase 17).

- **Implementación (15d).**
  - **Migración** `20270102120000_subdominio_empresas`:
    - Primero comprueba que todo `identificador` sirva como subdominio (etiqueta DNS en minúsculas de 1 a 63 caracteres y no reservada); si no, se detiene con `check_violation` antes de cambiar nada.
    - Agrega `subdominio` (copia de `identificador`, `NOT NULL`, único, `CHECK` de etiqueta DNS y de los reservados de D21: `www`, `api`, `admin`, `app`, `mail` y `status`) e `interna` (falsa por omisión, verdadera solo en la empresa 1, índice único parcial: a lo sumo una interna).
    - Trigger `empresas_proteger_identidad`: `identificador` no cambia en ninguna empresa; `interna` no se quita, no se pone en otra empresa ni nace verdadera en una nueva. Sin subdominio explícito, una empresa nueva toma su identificador (decisión de implementación para que las altas existentes sigan funcionando; 15e siempre lo envía).
    - Tabla `cambios_subdominio_empresa` (empresa, operador, anterior, nuevo, fecha), inmutable por trigger, sin privilegios para ningún rol (`TABLAS_SIN_ACCESO_APP`). Desde D306, el autor es un operador o el Administrador de la empresa (`usuario_id`), que usa la función `cambiar_subdominio_propio`.
    - Función interna `operador_con_permiso(hash_sesion, permiso)` (sin `SECURITY DEFINER`, solo del dueño): devuelve el operador de una sesión válida con MFA completo y el permiso, o `NULL`. La reutilizan las funciones de plataforma siguientes.
    - Función `cambiar_subdominio_empresa(hash_sesion, empresa, nuevo)` con los controles de D16: comprueba en la base la sesión, el MFA y `plataforma.empresas.subdominio`; bloquea la empresa, valida el valor y escribe el cambio y su auditoría en la misma transacción. Devuelve `cambiado`, `sin_cambios` (sin auditoría), `invalido`, `ocupado` (también en carrera, por la unicidad), `inexistente` o `NULL`.
  - **Resolución.** Las rutas públicas y la comparación del host privado buscan la empresa por `subdominio`; `EMPRESA_PUBLICA_LOCAL` también nombra un subdominio. Con los valores copiados, las URL existentes no cambian.
  - **Ruta.** `PATCH /api/plataforma/empresas/:id/subdominio` `{ subdominio }` con `plataforma.empresas.subdominio`: normaliza (NFC, espacios, minúsculas) y responde `{ id, subdominio, cambiado }`, 400 inválido o reservado, 409 ocupado y 404 empresa inexistente. `GET /api/plataforma/empresas` agrega `subdominio` e `interna`.
  - **Sin borrado.** Las empresas siguen sin borrarse desde la API ni desde la plataforma; no se agregó un trigger que impida borrarlas porque las pruebas e2e limpian sus empresas de prueba. Una fase que permita borrar empresas debe mantener reservado su identificador.
  - **Pruebas.** E2E `test/subdominio-empresas.e2e-spec.ts`: estado tras la migración; repetición sobre la base con datos; la migración se detiene sin cambios con un identificador reservado; las URL existentes resuelven y un cambio mueve la empresa (rutas públicas y token privado) sin tocar `identificador`; solo un operador con el permiso y MFA cambia el subdominio, y queda auditado una vez; inválidos, reservados, ocupados, carrera de dos cambios y empresa inexistente; la función directa rechaza sesiones sin MFA, sin permiso o inexistentes; el propietario no cambia `identificador` ni la marca interna ni usa reservados o duplicados; una empresa nueva no nace interna; la auditoría es inmutable; la API, la plataforma y el aprovisionamiento no escriben `empresas` ni leen la auditoría; propiedades de las funciones. Se actualizaron `privilegios-base` (22 funciones), `separacion-plataforma`, `permisos-plataforma`, `aislamiento-restricciones`, `migracion-operadores-plataforma` y la unitaria de `empresa-publica`.

**15e. Alta de empresas e invitación del primer dueño.**
- **Alcance.**
  - Función acotada (D16) que crea la empresa con nombre, identificador y subdominio, sin la marca interna.
  - Dentro de ella, el trigger existente `empresas_crear_roles` crea los roles predeterminados desde la plantilla (sección 5.5, punto 8), sin debilitar los triggers de roles protegidos.
  - Invitación del primer dueño según D17:
    - una tabla separada de invitaciones, sin lectura directa para el rol de la API;
    - token aleatorio generado con un generador criptográfico; solo se guarda su hash;
    - vence a las 24 horas, es de un solo uso y está vinculada a la empresa y al teléfono;
    - reenviarla revoca la anterior.
  - Emitir, reenviar y aceptar pasan solo por funciones `SECURITY DEFINER` acotadas, con las salvaguardas de D16.
  - La aceptación ocurre en el subdominio de la empresa. El dueño fija su contraseña, y la API calcula el hash. Una sola operación atómica consume la invitación y crea al primer dueño con el rol Dueño predeterminado. La empresa y el rol salen de la invitación y de la plantilla, nunca de la solicitud del cliente.
  - Una invitación vencida, usada, revocada, de otra empresa o de otro teléfono responde un error genérico.
  - La emisión y la aceptación tienen límites por IP, por empresa y por teléfono o invitación, con umbrales configurables.
  - Ni el token ni la contraseña aparecen en logs, respuestas de error ni auditoría.
  - Requisito operativo: el alta queda deshabilitada en producción hasta integrar un canal de envío que compruebe el control del teléfono. Las pruebas usan un canal simulado.
- **Pruebas.**
  - La empresa nace con los cinco roles y los permisos de `PERMISOS_ROL_PREDETERMINADO`.
  - Sus números de pedido y de factura empiezan en 1.
  - La empresa nueva no ve A ni B, y A y B no la ven.
  - El rol de plataforma no lee datos de la empresa creada.
  - Propiedades de la función: propietario, `search_path`, `prosecdef`, `EXECUTE` sin `PUBLIC`.
  - Invitación:
    - un solo uso y aceptaciones concurrentes;
    - vencimiento a las 24 horas;
    - un reenvío revoca la anterior;
    - se rechaza con otro teléfono o en otra empresa;
    - la base guarda solo el hash del token, y el token no aparece en logs;
    - el rol de la API no lee la tabla de invitaciones;
    - una empresa o un rol enviados por el cliente se ignoran o se rechazan;
    - si algo falla al aceptar, no queda ni la invitación consumida ni un usuario a medias;
    - los límites por IP, empresa y teléfono o invitación se aplican.
  - Mientras siga la restricción de una sola empresa, el alta solo funciona en bases e2e.

- **Implementación (15e).**
  - **Migración** `20270103120000_alta_empresas`:
    - Tabla `invitaciones_dueno` (empresa, teléfono, `token_hash` único en hex de 64, `vence_en`, `usada_en`, `revocada_en`, usuario creado, operador emisor y fecha). `CHECK` de teléfono, hash, estado (usada o revocada, no ambas; usada si y solo si tiene usuario) y vigencia de a lo sumo 24 horas. Índice único parcial: una sola invitación pendiente por empresa. La llave del usuario es compuesta hacia `usuarios(empresa_id, id)`. Trigger `invitaciones_dueno_inmutables`: una invitación solo pasa una vez de pendiente a usada o revocada; nada más cambia y no se borra. Sin privilegios para ningún rol (`TABLAS_SIN_ACCESO_APP`).
    - `crear_empresa(hash_sesion, nombre, identificador, subdominio)`: comprueba en la base la sesión, el MFA y `plataforma.empresas.crear` con `operador_con_permiso`; inserta la empresa sin marca interna, y el trigger `empresas_crear_roles` crea los cinco roles predeterminados desde la plantilla. Devuelve `creada` con el id, `invalida`, `ocupada`, `una_sola_empresa` (mientras siga `empresas_ranura_unica`) o ninguna fila.
    - `emitir_invitacion_dueno(hash_sesion, empresa, telefono, token_hash)`: mismo permiso; bloquea la empresa, rechaza la interna o una con dueño (`con_dueno`), revoca la pendiente e inserta la nueva con 24 horas. Devuelve `emitida` con el vencimiento y el subdominio, `inexistente`, `con_dueno`, `invalida` o ninguna fila.
    - `aceptar_invitacion_dueno(token_hash, empresa, telefono, nombre, contrasena_hash)`: solo para el rol de la API (`FUNCIONES_APP`). Bloquea la invitación vigente, exige que coincidan la empresa del host y el teléfono, toma el rol Dueño predeterminado de la empresa de la invitación, rechaza si ya hay dueño o el teléfono está en uso, crea al usuario y consume la invitación en la misma transacción. Cualquier otro caso devuelve `invalida`.
    - Las tres funciones siguen D16 (`SECURITY DEFINER`, propietario de migraciones, `search_path = pg_catalog, pg_temp`, referencias cualificadas, sin SQL dinámico, `EXECUTE` revocado a `PUBLIC`).
    - **Decisión de implementación.** Las funciones de trigger y auxiliares que alcanza la creación (`empresas_crear_roles`, `empresas_ranura_unica`, `roles_crear_predeterminados`, `roles_permisos_predeterminados`, `roles_proteger`, `rol_permisos_validar`, `historial_pagos_inmutable`, `usuarios_empresa_inmutable` y `usuarios_proteger_desarrollador`) usaban nombres sin esquema y fallaban bajo el `search_path` seguro de D16. La migración les fija `search_path = public, pg_temp` con `ALTER FUNCTION` (sin cambiar su cuerpo; `public` no admite `CREATE` para `PUBLIC`). Un `CREATE OR REPLACE` futuro de esas funciones debe conservar el `SET`.
  - **Rutas de plataforma** (`plataforma.empresas.crear`):
    - `POST /api/plataforma/empresas` `{ nombre, identificador, subdominio? }`: normaliza (NFC, espacios y minúsculas en identificador y subdominio; sin subdominio usa el identificador) y responde 201 `{ id, nombre, identificador, subdominio }`, 400 inválido o reservado, 409 ocupado o con la restricción de una sola empresa. Un campo extra (por ejemplo `interna`) responde 400.
    - `POST /api/plataforma/empresas/:id/invitaciones` `{ telefono }`: genera el token con `crypto.randomBytes` (32 bytes, base64url), guarda solo su SHA-256 y entrega el enlace `<esquema>//<subdominio>.<DOMINIO_PUBLICO>/invitacion#<token>` por el canal de invitaciones. Responde 201 `{ empresaId, venceEn }`, sin token; 404 empresa inexistente; 409 empresa interna o con dueño.
  - **Ruta de empresa.** `POST /api/seguridad/invitaciones/aceptar` (pública, resuelve la empresa por el host como el registro) con `{ token, nombre, telefono, contrasena }`; la API calcula el bcrypt (costo 10) y llama a `aceptar_invitacion_dueno` con la empresa del host. Responde 204; el dueño inicia sesión después con su teléfono y contraseña. Una invitación vencida, usada, revocada, de otra empresa, de otro teléfono o un token mal formado responden el mismo 400 genérico. Cualquier campo extra (empresa, rol, clase) responde 400 por la validación.
  - **Reemplazada en la entrega 7** (`autenticacion-centralizada.md`, sección 8.7; migración `20270115120000_alta_restablecimiento_correo`, sin aplicar en ninguna base real): la invitación del primer Administrador va al correo (D116, D122, D145) con `invitar_primer_administrador` y `POST /api/plataforma/empresas/:id/invitaciones` con `{ nombre, correo }`, y se acepta en `/activar-cuenta` del origen central con contraseña, aceptaciones y MFA. Se retiraron `emitir_invitacion_dueno`, `aceptar_invitacion_dueno`, `POST /api/seguridad/invitaciones/aceptar`, `LimitesInvitacionesService` y sus variables `INVITACIONES_*`; `invitaciones_dueno` queda como historial sin acceso de la API. Lo descrito arriba sobre 15e se conserva como historial.
  - **Web.** `/invitacion` (`PaginaInvitacion`, pública) lee el token del fragmento del enlace (nunca llega al servidor web ni a sus logs), pide nombre, teléfono y contraseña con confirmación, llama a la ruta de aceptación y lleva al inicio de sesión con el teléfono. Sin token muestra «Enlace incompleto». Prueba `PaginaInvitacion.test.tsx`. Revisión visual no realizada.
  - **Canal de invitaciones** (`src/plataforma/invitaciones/canal-invitaciones.ts`): interfaz `enviar(telefono, enlace)`. Fuera de producción usa `CanalInvitacionesSimulado` (en memoria, no escribe en logs). En producción no hay canal: crear empresas e invitar responden 503 sin tocar la base (requisito operativo de D17).
  - **Límites** (`LimitesInvitacionesService`, en el `LimitesPlataformaModule` compartido con 15b-9 y con el mismo almacén en PostgreSQL; sin almacén o sin `DATABASE_URL_PLATAFORMA` responde 503). Emisión: por IP, empresa y teléfono, ventana de 1 hora; cada intento que llega al servicio cuenta. Aceptación: fallos por IP, empresa, teléfono e invitación (hash del token recibido), ventana de 15 minutos. Umbrales configurables, enteros mayores o iguales a 1: `INVITACIONES_EMISIONES_POR_IP` (20 por omisión), `INVITACIONES_EMISIONES_POR_EMPRESA` (5), `INVITACIONES_EMISIONES_POR_TELEFONO` (5), `INVITACIONES_FALLOS_ACEPTACION_POR_IP` (30), `…_POR_EMPRESA` (10), `…_POR_TELEFONO` (5) y `…_POR_INVITACION` (5). Los valores por omisión son decisiones de implementación reversibles. Al superarlos responde 429.
  - **Pruebas.**
    - E2E `test/alta-empresas.e2e-spec.ts` (22): permiso; cinco roles con `PERMISOS_ROL_PREDETERMINADO` y sin usuarios; números de pedido y factura desde 1; normalización y subdominio propio; inválidos, reservados, ocupados y campo `interna` sin crear nada; aislamiento en los dos sentidos entre dos empresas nuevas y la principal (listados, tokens cruzados por host, inicio de sesión en otra empresa) y el rol de plataforma sin lectura de tablas de empresa; enlace, respuesta sin token y solo el hash guardado con 24 horas; aceptación con el rol Dueño, bcrypt y permisos del dueño; un solo uso y tres aceptaciones simultáneas; reenvío que revoca; otro teléfono, otra empresa, la principal, token inventado, mal formado o vencido con el mismo mensaje y sin consumir; empresa o rol enviados por el cliente; fallo a mitad (trigger temporal) sin invitación consumida ni usuario; interna, inexistente y teléfono inválido; token y contraseña ausentes de stdout y stderr; límites de emisión por empresa, teléfono e IP y de aceptación por invitación, teléfono, empresa e IP; privilegios de la tabla y de las funciones por rol; sesiones inexistentes; inmutabilidad; propiedades de las funciones.
    - Unitarias: `limites-invitaciones.service.spec.ts`, `empresas-plataforma.service.spec.ts` (enlace, 503 sin canal, traducción de resultados, `una_sola_empresa`, token solo por el canal) e `invitaciones.service.spec.ts`.
    - Actualizadas: `privilegios-base` (24 funciones del rol de plataforma; tabla y secuencia nuevas sin privilegios), `separacion-plataforma`, `aislamiento-restricciones`, `aislamiento-usuarios-negocio` (llave compuesta nueva), `migracion-operadores-plataforma`, el inventario de rutas y `borrar-empresa-de-prueba.ts`.
    - `una_sola_empresa` solo se probó en la unitaria: la e2e corría con varias empresas permitidas. 15g retiró la restricción y ese resultado.
  - **Pendiente para producción.** Integrar un canal de envío que compruebe el control del teléfono (SMS o WhatsApp; decisión del dueño del producto). El almacén compartido de límites (15b-9) ya existe.

**15f. Subdominio obligatorio en las rutas privadas.** *Implementada; diseño histórico reemplazado por D50: se retira en la contracción de la fase 28 (sección 5.12).*
- **Alcance.** Con más de una empresa, una ruta privada sin subdominio se rechaza; cierra el pendiente de la fase 13. `EMPRESA_PUBLICA_LOCAL` sigue siendo solo para rutas públicas.
- **Pruebas.**
  - Token válido sin subdominio → rechazo; con su subdominio → acceso.
  - Subdominio de otra empresa → 401.
  - Tiempo real y push siguen la misma regla.
- **Implementación (15f).**
  - `AutenticacionGuard`: después de validar el token, si el host no tiene subdominio de `DOMINIO_PUBLICO` (otro dominio, IP o `DOMINIO_PUBLICO` vacío) y existe más de una empresa, responde el 401 genérico sin fijar el contexto. Un subdominio de otra empresa, uno desconocido o la raíz del dominio siguen respondiendo 401 como desde la fase 13. Con una sola empresa, una petición sin subdominio sigue pasando, así que el despliegue actual no cambia.
  - «Más de una empresa» cuenta todas las filas de `empresas` (activas o no, interna incluida), con una consulta acotada (`take: 2`) solo cuando la petición llega sin subdominio. Decisión de implementación reversible.
  - `EMPRESA_PUBLICA_LOCAL` sigue resolviendo solo las rutas públicas. En desarrollo local con varias empresas hay que usar `DOMINIO_PUBLICO` y subdominios (por ejemplo `*.localhost`).
  - El tiempo real (`GET /api/tiempo-real/eventos`) y push pasan por el mismo guard, así que siguen la regla sin código propio.
  - **Pruebas.** E2E `test/subdominio-obligatorio.e2e-spec.ts` (6): con una empresa el token sirve con o sin subdominio; con dos, sin subdominio, con IP o con otro dominio responde 401 y en su subdominio 200; subdominio de otra empresa, desconocido, raíz o con dos etiquetas → 401; tiempo real y push con la misma regla; `EMPRESA_PUBLICA_LOCAL` solo en rutas públicas; al volver a una empresa la petición sin subdominio vuelve a pasar. Unitaria del guard ampliada. Las suites que conviven con la empresa B ahora envían el host de la empresa del token (`hostDeToken` en `test/dominio-e2e.ts`), y `empresas-publicas` cambia la expectativa de «sin subdominio responde igual» a 401.

**15g. Retiro de la restricción de una sola empresa.**
- **Alcance.**
  - Migración que elimina el trigger y la función `empresas_ranura_unica` y la columna `ranura_unica`.
  - Retira el parámetro `almacenity.permitir_varias_empresas` de los scripts y de las pruebas.
  - La reversión solo es posible con una sola empresa.
  - Usar varias empresas en producción requiere además la web en cada subdominio y el proxy, pendientes de la fase 13.
- **Pruebas.**
  - Las repeticiones de migraciones históricas siguen pasando.
  - El estado final no tiene ese trigger ni esa columna.
  - El rol de la API sigue sin poder crear empresas.
  - E2E completa.
- **Implementación (15g).**
  - **Migración** `20270104120000_varias_empresas`: borra el trigger y la función `empresas_ranura_unica` y la columna `ranura_unica` (con su índice único y su `CHECK`). `crear_empresa` se reemplaza con `CREATE OR REPLACE` (conserva propietario, `SECURITY DEFINER`, `search_path` y `EXECUTE`) y ya no devuelve `una_sola_empresa`; el servicio, sus tipos y su unitaria dejan de manejarlo. `schema.prisma` quita `ranuraUnica`.
  - **Reversión** `apps/api/prisma/reversiones/20270104120000_varias_empresas.sql` (como la de la fase 27: no es de Prisma ni trae `BEGIN`/`COMMIT`): con más de una empresa se detiene con `check_violation` sin cambios; con una, recrea la columna, el índice, el `CHECK`, la función (con el `search_path` de 15e) y el trigger, marca la fila existente y restaura la versión de 15e de `crear_empresa`.
  - **Scripts y pruebas.** `scripts/pruebas-e2e.mjs` ya no fija `almacenity.permitir_varias_empresas` ni concede `SET ON PARAMETER`; la semilla de la empresa B solo comprueba el sufijo `_e2e`; `privilegios-base` quita la prueba de ese parámetro.
  - El nombre de la empresa en `POST /api/plataforma/empresas` pasa a admitir hasta 80 caracteres, como el `CHECK` de la base (antes 100 en el DTO, que la base rechazaba).
  - **Pruebas.** `migracion-empresas.e2e-spec.ts` (7): la empresa inicial; el estado final sin trigger, función ni columna y `crear_empresa` intacta; varias empresas sin parámetro de base y el identificador único; identificadores y nombres inválidos; el rol de la API sin `INSERT` en `empresas` ni `EXECUTE` de `crear_empresa`; la reversión detenida con dos empresas; con una, la reversión restaura la restricción (una segunda empresa choca con `empresas_ranura_unica_key`) y la migración vuelve a aplicarse. E2E completa.
  - **Producción.** La base ya admite varias empresas, pero usarlas requiere la web en cada subdominio y el proxy (pendientes de la fase 13), y el alta sigue deshabilitada sin canal de invitaciones (15e).

**15h. Estado operativo, suspensión y reactivación.**
- **Alcance.**
  - Estado operativo (`activa` o `suspendida`) separado de `activa` (D20).
  - Suspender y reactivar con funciones acotadas (D16), motivo, versión e idempotencia.
  - Eventos de estado inmutables: quién, cuándo y por qué.
  - La empresa interna no se suspende.
  - La suspensión automática por impago es de la fase 20.
- **Pruebas.**
  - Transiciones válidas e inválidas y suspensiones concurrentes.
  - La interna → rechazo en el servicio y en la base.
  - Los eventos no se modifican ni se borran.
  - Propiedades de las funciones, como en 15e.
- **Implementación (15h).**
  - **Migración** `20270105120000_estado_operativo_empresas`:
    - `empresas.estado_operativo` (`activa` o `suspendida`, por omisión `activa`) y `empresas.version_estado` (entero desde 0), separados de `activa` (publicada, D20). `CHECK`: la interna no puede estar suspendida.
    - Trigger `empresas_proteger_estado`: una empresa nace activa con versión 0; cambiar el estado exige subir la versión exactamente en uno, y la versión no cambia sin cambio de estado (también para el rol propietario).
    - Tabla `eventos_estado_empresa` (empresa, operador, acción `suspendida` o `reactivada`, motivo de 1 a 500 caracteres sin espacios sobrantes, estados anterior y nuevo, versión resultante, clave de idempotencia única y fecha). Única por `(empresa_id, version)`. Inmutable por trigger (sin `UPDATE`, `DELETE` ni `TRUNCATE`) y sin privilegios para ningún rol (`TABLAS_SIN_ACCESO_APP`).
    - `cambiar_estado_empresa(hash_sesion, empresa, nuevo, motivo, version_esperada, clave)` con los controles de D16 y `plataforma.empresas.suspender`. Valida los datos (`invalido`), bloquea la empresa (`inexistente`), resuelve la idempotencia (misma clave con la misma empresa, el mismo estado y el mismo motivo → `repetido` con el resultado del evento; si no, `clave_en_uso`), rechaza la interna (`interna`), una versión distinta (`version`, con el estado y la versión vigentes) y una transición que no cambia nada (`transicion`), y escribe el estado y el evento en la misma transacción (`cambiado`). Sin sesión válida, MFA o permiso no devuelve filas.
  - **Rutas** (`plataforma.empresas.suspender`): `POST /api/plataforma/empresas/:id/suspender` y `POST /api/plataforma/empresas/:id/reactivar` con `{ motivo, versionEsperada, claveIdempotencia (UUID v4) }`. Responden 200 `{ id, estadoOperativo, versionEstado, repetido }`; 400 datos inválidos; 404 empresa inexistente; 409 interna (el servicio la rechaza antes de llamar a la función, y la función y la base también), versión vieja (con `estadoOperativo` y `versionEstado` vigentes), transición inválida o clave usada con otro cuerpo. `GET /api/plataforma/empresas` agrega `estadoOperativo` y `versionEstado`.
  - **Decisiones de implementación** (reversibles): estado como texto con `CHECK` en vez de enum; la clave de idempotencia es global y el reintento compara empresa, estado pedido y motivo; la consulta de eventos por la plataforma no se expone todavía (la tabla no tiene `SELECT` para ningún rol).
  - **Pruebas.** E2E `test/estado-empresas.e2e-spec.ts` (12): nacen activas y el listado muestra el estado; suspender y reactivar con eventos (quién, motivo, estados, versión, clave) sin cambiar `activa`; transiciones inválidas y versión vieja con el estado vigente; reintento idempotente sin otro evento y clave reutilizada con otro cuerpo, otra acción u otra empresa; tres suspensiones simultáneas con la misma versión (una 200, dos 409); la interna rechazada por el servicio, la función y la base; permiso, 404 y validación; la función con sesión inexistente o datos inválidos; el trigger de versión y las empresas que nacen suspendidas; eventos inmutables; la API y la plataforma sin escritura directa ni lectura de eventos; propiedades de la función. Unitarias del servicio. Actualizadas `privilegios-base` (25 funciones del rol de plataforma), `separacion-plataforma`, `permisos-plataforma`, `aislamiento-restricciones`, `migracion-operadores-plataforma`, el inventario de rutas y `borrar-empresa-de-prueba.ts`.

**15i. Guard de suspensión en las rutas privadas.**
- **Alcance.**
  - La validación de la sesión lee también el estado operativo de la empresa.
  - Con la empresa suspendida, el dueño solo puede hacer lecturas. Empleados y clientes quedan bloqueados en toda ruta, incluido el inicio de sesión.
  - Los rechazos responden `403` con el código estable de D21.
  - Inicio de sesión (D18):
    - las credenciales incorrectas reciben siempre el mismo error genérico, sin revelar si la cuenta existe ni su estado;
    - solo con credenciales correctas de un empleado o un cliente de una empresa suspendida la API responde `403 EMPRESA_SUSPENDIDA`, y no emite token.
  - La comprobación es por solicitud (D18): las escrituras nuevas se rechazan desde que la suspensión se confirma, y una operación ya iniciada puede terminar.
- **Pruebas.**
  - Recorrido del inventario de rutas con B suspendida: el dueño lee y cada escritura responde `403`; empleados y clientes reciben `403` en toda ruta.
  - Inicio de sesión con B suspendida:
    - con una contraseña incorrecta o un teléfono inexistente, el mismo error genérico que con B activa;
    - con credenciales correctas de un empleado o un cliente, `403 EMPRESA_SUSPENDIDA` sin token;
    - el dueño recibe su token.
  - A no se ve afectada.
  - La reactivación restablece el acceso en la siguiente solicitud.
  - Unitarias del guard.
- **Implementación (15i).**
  - **Lectura del estado.** `buscarUsuarioVigente` une `empresas` y devuelve `empresaSuspendida`; `UsuarioAutenticado.empresaSuspendida` lo lleva en cada solicitud. `EmpresaPublica` agrega `estadoOperativo` para el inicio de sesión. No hay caché: el estado se lee de la base en cada solicitud.
  - **Regla** (`comun/suspension/empresa-suspendida.ts`): con la empresa suspendida, solo la clase `dueno` entra, y solo con `GET` o `HEAD`. Toda otra combinación responde `403 { statusCode, message, error, codigo: 'EMPRESA_SUSPENDIDA' }` (`CODIGO_EMPRESA_SUSPENDIDA` y `MENSAJE_EMPRESA_SUSPENDIDA` en `@almacenity/tipos`).
  - **Guard.** `AutenticacionGuard` aplica la regla después de validar la sesión y el subdominio, y antes de fijar el contexto de la petición; las rutas públicas y las de plataforma no pasan por esta comprobación (las públicas son de 15j).
  - **Inicio de sesión.** `iniciarSesion` verifica primero las credenciales con el mismo error genérico de siempre; solo con credenciales correctas de una clase distinta de `dueno` en una empresa suspendida responde `403 EMPRESA_SUSPENDIDA` sin emitir token.
  - **Tiempo real.** `sigueVigente` aplica la misma regla: la conexión de un empleado o cliente se rechaza con 403 al abrirla y la que ya estaba abierta se cierra en la siguiente revisión de vigencia; la del dueño sigue abierta.
  - **Decisiones de implementación** (reversibles):
    - la clase `desarrollador` de la empresa también queda bloqueada con la empresa suspendida: D18 solo autoriza al dueño y la regla es de denegación por defecto;
    - las lecturas del dueño son los métodos `GET` y `HEAD`; cualquier otro método se trata como escritura, aunque la ruta no modifique datos;
    - las URL firmadas de fotos privadas emitidas antes de la suspensión siguen sirviendo hasta que vencen; `/api/archivos` es un middleware estático y no consulta el estado.
  - **Pruebas.** E2E `test/suspension-empresa.e2e-spec.ts` (8): recorrido de todas las rutas privadas registradas fuera de plataforma con B suspendida (el dueño nunca recibe `EMPRESA_SUSPENDIDA` en lecturas y cada escritura responde `403` con el código; encargada, empacador, distribuidor y cliente reciben `403` con el código en toda ruta); el tiempo real del dueño abre y el de un empleado se rechaza; credenciales incorrectas con el mismo cuerpo `401` con B activa y suspendida; credenciales correctas de empleados y cliente → `403` sin token, el dueño entra y su escritura del perfil no cambia la base; A no se ve afectada; la reactivación restablece el acceso en la siguiente solicitud. Unitarias del guard (dueño en `GET`/`HEAD`; dueño en escrituras, empleado, cliente y desarrollador → `403` sin fijar el contexto) y del inicio de sesión.

**15j. Rutas públicas de una empresa suspendida.**
- **Alcance.**
  - El catálogo, sus fotos y la configuración siguen visibles.
  - El registro y la creación de pedidos responden `403` con el código de D21.
  - Una empresa desconocida o no publicada conserva el `404` genérico.
- **Pruebas.**
  - Catálogo y fotos de B suspendida → 200; registro → `403`.
  - Subdominio desconocido → 404 sin cambios.
- **Implementación (15j).**
  - **Catálogo, fotos y configuración.** `EmpresaPublicaGuard` y el servidor de archivos siguen resolviendo la empresa solo por publicación (`activa`, D20), sin mirar el estado operativo: con la empresa suspendida responden igual que con la empresa activa.
  - **`GET /api/configuracion/publica`** agrega `comprasDisponibles` (`false` con la empresa suspendida) para que la web desactive la compra (15k). `whatsappBodega` no cambia.
  - **Registro** (`POST /api/seguridad/registro`) y **aceptación de invitaciones** (`POST /api/seguridad/invitaciones/aceptar`): el servicio responde `403 EMPRESA_SUSPENDIDA` antes de consultar la base, sin crear usuario ni cliente, sin consumir la invitación y sin contar un fallo en los límites de 15e. La validación de formato del DTO corre antes, así que un cuerpo inválido sigue respondiendo 400.
  - **Pedidos.** Toda creación de pedidos exige sesión; con la empresa suspendida el guard de 15i ya rechaza al cliente y a los empleados con `403 EMPRESA_SUSPENDIDA`, y el inicio de sesión del cliente tampoco emite token.
  - **Empresa desconocida o no publicada.** Conserva el `404` genérico de `EmpresaPublicaGuard`, sin el código de suspensión, aunque la empresa no publicada esté además suspendida.
  - **Decisiones de implementación** (reversibles):
    - aceptar una invitación de dueño se trata como una escritura nueva y se bloquea durante la suspensión; la invitación sigue pendiente y puede aceptarse al reactivar si no venció;
    - el `403` del registro no revela nada adicional: el estado ya es público por `comprasDisponibles`;
    - la web ya no ofrece exportar el carrito a WhatsApp, así que no hay otra vía de compra que ocultar.
  - **Pruebas.** E2E `test/suspension-publica.e2e-spec.ts` (8): el catálogo de B suspendida (categorías, productos, ficha y variantes del carrito) responde 200 con el mismo contenido que activa; la configuración cambia solo `comprasDisponibles`; registro → `403` sin usuario ni cliente y vuelve a funcionar al reactivar; invitación → `403` suspendida y el `400` genérico activa; el cliente no crea pedidos; subdominio desconocido y empresa no publicada → mismo `404` sin código; A no se ve afectada. `archivos-empresa` comprueba que las fotos públicas de B suspendida se siguen sirviendo. Unitarias del registro, de las invitaciones y de la configuración; `configuracion` y `empresas-publicas` actualizadas por el campo nuevo.

**15k (opcional). Web en solo lectura.** Aviso de empresa suspendida y acciones de escritura ocultas para el dueño. Es la única subfase con interfaz.
- **Implementación (15k).**
  - **API.** `GET /api/seguridad/perfil` agrega `empresaSuspendida` (`PerfilUsuario.empresaSuspendida`, opcional en el tipo para no romper perfiles anteriores; la API siempre lo envía).
  - **Sesión web.** `enSoloLectura` (`apps/web/src/sesion/soloLectura.ts`) deja en el perfil de la sesión solo los permisos de `PERMISOS_DE_LECTURA` (`productos.ver`, `costos.ver`, `movimientos.historial`, `alertas.ver`, `mis_pedidos.ver`, `pedidos.ver_propios`, `pedidos.ver_todos`, `facturas.ver`, `cobros.ver_todos`, `reportes.ver`, `auditoria.ver`) cuando la empresa está suspendida. `ProveedorSesion` lo aplica al restaurar, iniciar, refrescar y actualizar la sesión. Como el menú, las rutas y las acciones ya dependen de los permisos efectivos, desaparecen las secciones y los botones de escritura.
  - **Aviso.** `AvisoEmpresaSuspendida` en `DisenoAplicacion`, con los colores de advertencia del design system: «Empresa suspendida: modo de solo lectura».
  - **Errores.** `solicitar` reconoce `403 EMPRESA_SUSPENDIDA` (`esErrorEmpresaSuspendida`) y, con sesión y fuera de las rutas públicas, avisa a `ProveedorSesion` (`alEmpresaSuspendida`), que vuelve a leer el perfil: el dueño pasa a solo lectura sin recargar, y a un empleado o cliente, cuyo perfil ya no se puede leer, se le cierra la sesión. El inicio de sesión muestra el mensaje de la API.
  - **Catálogo público.** `useComprasDisponibles` lee `comprasDisponibles` de la configuración pública (15j). Con `false`, `AvisoComprasSuspendidas` aparece en el diseño del catálogo; el carrito no ofrece generar pedido, iniciar sesión ni crear cuenta; la confirmación del pedido vuelve al carrito; el registro muestra el aviso en lugar del formulario. El catálogo, las fichas y el carrito local siguen funcionando.
  - **Decisiones de implementación** (reversibles):
    - las secciones a las que el dueño solo llega con un permiso de gestión (por ejemplo usuarios, roles, ubicaciones y categorías) se ocultan durante la suspensión aunque la API le permita sus lecturas: la web prefiere ocultar de más a mostrar acciones que fallarían;
    - mientras la configuración pública carga o si falla, la web supone que las compras están disponibles; la API rechaza igual la compra;
    - la página de perfil es solo para clientes, que no pueden tener sesión con la empresa suspendida, así que no cambia.
  - **Pruebas.** Vitest: `soloLectura.test.ts`; `cliente.test.ts` (el código dispara el aviso solo con sesión y fuera de las rutas públicas); `ProveedorSesion.test.tsx` (permisos filtrados y cierre de sesión tras un `403 EMPRESA_SUSPENDIDA` con perfil ilegible); `DisenoAplicacion.test.tsx` (aviso); `PaginaCarrito.test.tsx` (sin acciones de compra, con y sin sesión); `PaginaRegistro.test.tsx` (aviso sin formulario); `PaginaIniciarSesion.test.tsx` (mensaje de la API). E2E: `suspension-empresa` comprueba `empresaSuspendida` en el perfil. No se hizo una revisión visual en navegador: el aviso y los estados del catálogo solo están comprobados por pruebas.

**Estado de la fase 15.** El código de 15a a 15k está implementado y probado, incluido el almacén compartido de 15b-9 en PostgreSQL. La fase no está completa: faltan requisitos operativos y decisiones.
- **Requisitos antes de producción.**
  - Canal de envío que compruebe el control del teléfono (D17). Sin él, el alta y las invitaciones responden 503 en producción (15e).
  - Proveedor y credenciales del correo de verificación de operadores (15b-4d).
  - Custodia de `PLATAFORMA_CLAVE_MFA`.
  - Aplicar las migraciones (`db:deploy`) y los roles (`db:roles`) en cada base persistente, incluidas `20270106120000_limites_plataforma` de 15b-9 y su corrección `20270110120000_limites_plataforma_concurrencia`.
  - Servir la web en cada subdominio y en `PLATAFORMA_ORIGEN` (fase 13) para usar varias empresas y la página `/verificar-correo`.
- **Decisiones pendientes.**
  - Política de recuperación cuando un operador pierde su MFA.
  - Valores de producción de los límites de plataforma y de invitaciones.
  - Las decisiones de implementación reversibles anotadas en cada subfase, si se quieren cambiar.
- **Fuera de la fase 15.** D5 también prevé que el dueño actualice la facturación y exporte sus datos durante la suspensión; eso corresponde a la fase 20.

**Relación con la fase 16.**
- `accesos_soporte`, el acceso de emergencia y las columnas de autor hacia `operadores_plataforma` son de la fase 16.
- En la fase 15 ningún operador ni el rol de plataforma accede a datos de negocio.
- `es_rol_de_plataforma()`, `contar_desarrolladores_activos()` y el alta de desarrolladores no cambian.

**Referencias.**
- PostgreSQL, seguridad de las funciones `SECURITY DEFINER`: https://www.postgresql.org/docs/current/sql-createfunction.html
- OWASP, tokens de un solo uso y expiración: https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html
- OWASP, autorización con denegación por defecto y mínimo privilegio: https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html
- NIST SP 800-63B-4: https://pages.nist.gov/800-63-4/sp800-63b.html
- NIST, autenticación multifactor y reautenticación: https://pages.nist.gov/800-63-4/sp800-63b/aal/
- OWASP, MFA: https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html
- OWASP, almacenamiento de contraseñas: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- OWASP, autenticación y límites de intentos: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html

### 10.2 Panel de empresas de la plataforma

Implementado sobre la fase 15, sin decisiones nuevas, sin migración y sin permisos nuevos. No adelanta la fase 16.

**Quién lo usa.** Un operador de plataforma (`operadores_plataforma`), con su propia sesión y MFA (15b), en `PLATAFORMA_ORIGEN`. No es el Administrador de una empresa (clase `dueno`) ni la clase `desarrollador`, que conserva solo `permisos.administrar` (D156): sus cuentas reciben 401 en estas rutas. «Administrador de plataforma» no es una clase ni un rol del sistema: es un operador con permisos `plataforma.empresas.*`, que se asignan con `operadores:aprovisionar`. Ese operador no puede tener a la vez permisos del soporte central (D170, D195).

**Qué existía y qué se agregó.**

| Operación | Ruta | Permiso | Estado |
|---|---|---|---|
| Listar empresas | `GET /api/plataforma/empresas` | `plataforma.empresas.ver` | Existía (15c). Ahora admite `nombre` y `estado` |
| Ver una empresa | `GET /api/plataforma/empresas/:id` | `plataforma.empresas.ver` | Nueva |
| Crear una empresa | `POST /api/plataforma/empresas` | `plataforma.empresas.crear` | Existía (15e); ahora con interfaz |
| Invitar al primer Administrador | `POST …/:id/invitaciones` | `plataforma.empresas.crear` | Existía (D116); ahora con interfaz |
| Asignar el código pendiente | `PATCH …/:id/codigo` | `plataforma.empresas.crear` | Existía (D133, D146); ahora con interfaz |
| Cambiar el subdominio | `PATCH …/:id/subdominio` | `plataforma.empresas.subdominio` | Existía (D19); ahora con interfaz |
| Suspender y reactivar | `POST …/:id/suspender` y `…/:id/reactivar` | `plataforma.empresas.suspender` | Existía (15h); ahora con interfaz |
| Listar planes y registrar la suscripción | Sección 10.3 | Sección 10.3 | Nuevas (fase 18, primera parte) |

**API.**
- `nombre` (hasta 80 caracteres) busca por coincidencia parcial sin distinguir mayúsculas; sí distingue tildes. `%` y `_` se tratan como texto. `estado` es `activa` o `suspendida`, el estado operativo de D20. Otro valor o un parámetro desconocido responde 400.
- El listado sigue siendo un arreglo completo, ordenado por `id`.
- La ficha devuelve los mismos campos del listado: identificación, publicación, estado, versión y fecha de creación. Una empresa inexistente responde 404. Las dos lecturas llevan `Cache-Control: no-store`.
- El rol de base de la plataforma sigue leyendo solo `empresas` y `operadores_plataforma`.

**Web.** `/plataforma/empresas` (tarjetas con búsqueda, filtro y 24 por página), `/plataforma/empresas/:id` y `/plataforma/empresas/nueva`. Cada acción aparece solo con su permiso; la autorización la decide la API. La empresa interna no ofrece suspensión ni invitación. Un cambio de estado exige motivo y usa versión e idempotencia: un reintento tras un fallo de red conserva la clave, y un 409 recarga el estado y borra el motivo. El encabezado y el acceso de `/plataforma` pasan de «Soporte central» a «Plataforma de Almacenity», porque ya no son solo del soporte.

**Bloqueado: datos internos de una empresa.** El panel no muestra pedidos, clientes, productos, facturas, usuarios ni totales, con una excepción que pidió el propietario: el espacio y el número de fotos de cada empresa (`/plataforma/almacenamiento`, `almacenamiento-r2.md`), sin acceso a las fotos. D6 solo los permite con un acceso de soporte temporal, vinculado a un caso, de solo lectura por defecto, aprobado por el dueño y auditado en `accesos_soporte`, y nada de eso existe (fase 16). Antes de implementarlo falta decidir la duración de esas sesiones (pendiente en la sección 14) y diseñar cómo aprueba el Administrador de la empresa, qué datos abarca cada acceso y el acceso de emergencia.

**Límites.**
- Muestra todas las empresas registradas. La sección 10.3 agrega la suscripción y su filtro; no hay filtro por pago, porque no se registran pagos.
- No hay estado «cancelada» (fase 21), ni rutas para renombrar una empresa, publicarla o retirarla, ni para consultar los eventos de suspensión.
- La API no informa si una empresa ya tiene Administrador: invitar responde 409 en ese caso.
- Suspender, cambiar el subdominio, crear e invitar exigen sesión con MFA, pero no una reautenticación reciente como las decisiones del soporte central. Exigirla sería una decisión nueva.

**Pruebas.** E2E `test/panel-empresas-plataforma.e2e-spec.ts` (búsqueda, filtro, validación, ficha, aislamiento entre empresas, permisos con llamadas directas, MFA y cuentas de empresa), `separacion-plataforma` y el inventario de rutas actualizados; unitarias del servicio; web `empresas.test.tsx`. Sin revisión visual.

**Resultados (2026-12-18, PostgreSQL desechable con datos ficticios).** E2E: 147 suites y 3339 pruebas. Unitarias de la API: 166 y 2530. Web: 150 archivos y 2186 pruebas. Compilación, lint, tipos y formato sin errores.

### 10.3 Planes y suscripciones (fases 18 a 20)

> **Precisada por la sección 10.4 (D254 a D262, 2026-12-18).** Lo que sigue describe la primera parte como se entregó. Los puntos 2 a 9 de «Decisiones que faltan» ya están decididos; siguen abiertos el 1 y el 10.

**Estado (primera parte).** De la fase 18 está implementada la primera parte: el modelo de planes y el registro de qué empresa contrató qué plan. El resto de la 18 y las fases 19 y 20 estaban **bloqueadas** por las decisiones de más abajo. No hay decisiones nuevas. La migración no se ha aplicado en la base de desarrollo ni en ninguna base real.

**Lo aprobado y lo que falta.**

| Tema | Aprobado | Sin definir |
|---|---|---|
| Planes (D4) | Dos, en COP, con cobro mensual, límites de usuarios, productos activos y almacenamiento de fotos, sin cobro por pedido | Nombres, precios, valores de los límites, impuestos y periodo de prueba |
| Cobros (D4) | Los primeros se registran a mano; la pasarela, después de validar la recurrencia | Qué se registra, periodo que cubre un pago, pagos parciales, correcciones y qué cuenta como recurrencia validada |
| Impago (D5) | 7 días de gracia desde un pago vencido y después suspensión, distinta de la cancelación | Cuándo vence un pago, cuándo se reactiva y los avisos |
| Empresa interna (D8) | No facturable y fuera de los límites | Nada |

**Implementado.**
- **Migración** `20270210120000_planes_suscripciones`, aditiva, con reversión en `apps/api/prisma/reversiones/` que se detiene si hay planes, suscripciones u operadores con el permiso nuevo.
  - `planes`: nombre, precio mensual en COP y los tres límites, todos obligatorios y mayores que cero. Nace **vacía**. No hay ruta para crear ni editar planes: los aprobados entrarán con una migración propia.
  - `suscripciones`: empresa (única), plan, operador que la registró y fecha. Un trigger rechaza a la empresa interna e impide cambiarla, borrarla o vaciar la tabla, porque cambiar de plan y cancelar no están definidos. No guarda estado, periodo, precio pactado ni vencimiento.
  - `registrar_suscripcion_empresa(hash_sesion, empresa, plan)`, acotada según D16. El rol de plataforma solo lee las dos tablas; el de la API no tiene acceso.
  - Permiso `plataforma.empresas.suscripcion`, que la migración no concede a nadie y que no se combina con los del soporte central (D170, D195). Es una decisión de implementación reversible, como los permisos de 15c a 15h.
- **API.**
  - `GET /api/plataforma/planes` (`plataforma.empresas.ver`).
  - `POST /api/plataforma/empresas/:id/suscripcion` con `{ planId }` (`plataforma.empresas.suscripcion`). Repetir el mismo plan responde 200 sin duplicar; otro plan o la empresa interna, 409; un plan inexistente, 400; una empresa inexistente, 404.
  - El listado y la ficha agregan `suscripcion` (plan y fecha, o nulo) y `situacionSuscripcion`; el listado admite `?suscripcion=`.
- **Situación de suscripción.** `con_suscripcion`, `sin_suscripcion` o `no_facturable` (la interna). Se calcula al consultar, según exista o no el registro. **No son estados comerciales**: «con suscripción» no significa que la empresa esté al día.
- **Estado operativo aparte.** `estado_operativo` no cambia al registrar una suscripción, y suspender no toca la suscripción. Una empresa sin suscripción funciona igual que antes.
- **Web.** En `/plataforma/empresas`, filtros separados de «Estado operativo» y «Suscripción», y el plan en cada tarjeta. En la ficha, los dos datos por separado y el registro, solo con su permiso. Sin planes lo explica y no deja registrar.

**Efecto actual.** Mientras no haya planes aprobados, ninguna empresa puede quedar con suscripción: el filtro muestra todas como «Sin suscripción», salvo la interna.

**Decisiones que faltan y recomendación.** Son propuestas, no decisiones aprobadas.

1. **Nombres, precios y límites de los dos planes** (bloquea el uso de lo implementado). Opciones: fijar valores definitivos o valores de piloto. Recomendación: valores de piloto aprobados por escrito, cargados con una migración.
2. **Precio para quien ya contrató, si el plan cambia.** Opciones: que siga el precio del plan o que conserve el pactado. Recomendación: guardar el precio pactado en la suscripción. Debe decidirse antes de editar cualquier plan.
3. **Cambiar de plan, cancelar y corregir un registro equivocado.** Opciones: permitirlo con historial o reemplazar la suscripción por otra. Recomendación: cerrar la vigente con motivo y fecha y abrir otra, sin borrar nada. Hasta decidirlo, un registro equivocado no se puede corregir desde el panel.
4. **Periodo y vencimiento.** Opciones: mes calendario, o aniversario desde la contratación, por adelantado o vencido. Recomendación: aniversario y por adelantado, para no prorratear.
5. **Cobro manual.** Recomendación: monto, fecha, referencia, periodo cubierto y operador, inmutable y con anulación registrada; sin pagos parciales al principio.
6. **Estados comerciales.** Dependen de 3 a 5. Recomendación: derivarlos de los vencimientos y pagos en vez de guardarlos a mano.
7. **Superar un límite.** Opciones: avisar, impedir crear más o bloquear. Recomendación: impedir crear más, sin tocar lo existente. Hoy los límites no se aplican.
8. **Orden de las fases 19 y 20: hay un conflicto.** La tabla de fases hace depender la 20 (gracia y suspensión) de la 19 (pasarela), y D4 aplaza la pasarela hasta validar la recurrencia con cobros manuales. Así, la gracia de D5 no podría aplicarse a los primeros clientes. Recomendación: que la 20 dependa solo de la 18.
9. **Suspensión automática.** `eventos_estado_empresa` exige un operador y una empresa suspendida no guarda si fue por impago. Falta decidir cómo se registra una suspensión del sistema y si un pago reactiva. Recomendación: registrar el origen y la causa, y reactivar por pago solo las suspendidas por impago.
10. **Pasarela (fase 19).** Faltan el proveedor y el criterio para dar por validada la recurrencia.

**Riesgos.**
- El listado y la ficha leen las tablas nuevas: hay que aplicar la migración y `db:roles` **antes** de desplegar esta versión de la API. Si no, las dos responden 503.
- Una suscripción equivocada queda fija (punto 3).

**Pruebas.** E2E `test/suscripciones-plataforma.e2e-spec.ts` (registro, repetición, carrera, filtros, independencia del estado operativo, empresa interna, validación, permisos con llamadas directas, privilegios de los roles de base, inmutabilidad y reversión) y las suites de separación, privilegios e inventario de rutas actualizadas; unitarias del servicio; web `empresas.test.tsx`. Los planes de las pruebas son ficticios. Sin revisión visual.

**Resultados (2026-12-18, PostgreSQL desechable con datos ficticios).** E2E: 148 suites y 3364 pruebas. Unitarias de la API: 166 y 2536. Web: 150 archivos y 2190 pruebas. Compilación, lint, tipos y formato sin errores.

### 10.4 Cobros manuales, estado comercial, límites y suspensión por impago (fases 18 y 20)

> **Precisada por la sección 10.5 (D263 a D273, 2026-12-18).** Lo que sigue describe esa entrega como se hizo. Ya no rigen estas interpretaciones: los límites leídos del plan, los 7 días desde el registro, la espera a la revisión después de anular un cobro, la acumulación de periodos durante la suspensión y la exigencia del límite de almacenamiento. De las decisiones abiertas quedaron resueltas la 2, la 3 (salvo cómo se liquida un saldo), la 4 (salvo D7), la 7 y la 8; las demás siguen en la lista de la sección 10.5.

**Estado.** Implementadas en el código y probadas en una base desechable las reglas D254 a D262. La migración `20270211120000_cobros_y_suspension_impago` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. No hay planes cargados, así que hoy ninguna empresa puede tener suscripción, límites, vencimientos ni suspensión automática. La pasarela (fase 19) sigue fuera de alcance.

**Comparación previa con D4, D5 y D8.** No hay contradicciones. D254 a D259 precisan D4; D261 y D262 precisan D5; la empresa interna sigue no facturable y sin límites (D8). El único cambio es el orden de las fases: la 20 dependía de la 19 y ahora depende de la 18 (D260). El texto de D4, D5 y D8 se conserva.

**Cómo funciona.**

| Tema | Regla implementada |
|---|---|
| Precio (D254) | La suscripción copia el precio del plan al contratar. Cambiar el plan no la toca. La web envía el precio que vio el operador y, si cambió, la API responde 409 |
| Cambio o corrección (D255) | `POST …/suscripcion/reemplazo` cierra la abierta con motivo, operador y fecha y crea otra, en una transacción. Nada se borra y los cobros quedan en la suscripción en la que se registraron |
| Periodo (D256) | Mensual desde la fecha de contratación, calculado siempre desde la fecha original: una contratada el 31 empieza el último día de los meses cortos y vuelve al 31 |
| Cobro (D257) | Cubre un periodo completo, el primero sin pagar, por el precio pactado exacto. Guarda monto, fecha, referencia, periodo, operador y clave de idempotencia. Solo se corrige con una anulación única con motivo, operador y fecha |
| Estado comercial (D258) | `al_dia` hasta el día en que empieza el primer periodo sin pagar, inclusive; `en_gracia` los 7 días siguientes; después, `vencida`. Se calcula al consultar: no hay columna ni campo que lo acepte |
| Límites (D259) | Rechazan con 409 el alta o la activación que los supere. Lo existente se conserva y se administra, aunque ya esté por encima |
| Suspensión automática (D261) | Cada hora se suspenden las empresas activas con la suscripción vencida. El evento queda con `origen = sistema`, `causa = impago` y su suscripción, sin operador |
| Reactivación por pago (D262) | El cobro que saca de vencida a una empresa la reactiva en la misma transacción, con `causa = pago` y el cobro, solo si su último cambio fue una suspensión automática. Una suspensión manual nunca se levanta con un pago |

**Interpretaciones de implementación, reversibles.** No son decisiones de negocio aprobadas:
- «Usuarios» cuenta las cuentas activas del personal (clases `dueno` y `empleado`). No cuentan los clientes, el desarrollador ni las invitaciones pendientes. Una invitación se rechaza antes de mirar el correo, para no revelar nada (D247); si el límite se alcanza después, se rechaza la activación.
- Los límites se leen del plan vigente, no se pactan como el precio.
- El almacenamiento suma el tamaño guardado de las fotos de productos, con sus miniaturas, y de devoluciones. Las fotos anteriores a la migración no tienen tamaño y cuentan como cero.
- Una suscripción registrada con una fecha de contratación anterior no suspende hasta 7 días después de registrarla, para dar tiempo de registrar los cobros ya hechos. Su estado sí se muestra vencido.
- Una empresa suspendida por impago no se reactiva a mano mientras siga vencida (409): la siguiente revisión la volvería a suspender.
- Los periodos siguientes se pueden pagar por adelantado, uno por uno. No se registran cobros en una suscripción cerrada; sí se pueden anular los que ya tenía.
- Anular un cobro no suspende en el acto: lo hace la siguiente revisión si la suscripción queda vencida.

**Base de datos.**
- `suscripciones` agrega `contratada_el`, `precio_pactado_cop`, `cerrada_en`, `cerrada_por` y `motivo_cierre`, con una sola abierta por empresa. Si existiera alguna fila anterior, toma como fecha el día de su registro en Bogotá y como precio el del plan.
- `cobros_suscripcion` es nueva. Un trigger calcula las fechas del periodo y exige el monto exacto, una suscripción abierta y una fecha de pago no futura.
- `eventos_estado_empresa` agrega `origen`, `causa`, `suscripcion_id` y `cobro_id`; `operador_id` solo es nulo en los del sistema.
- `producto_fotos.bytes` y `devolucion_fotos.bytes`, opcionales.
- Los límites los aplican triggers con un bloqueo por empresa y recurso, para que dos altas simultáneas no los superen.
- La reversión se detiene si hay suscripciones o eventos del sistema.
- Ninguna migración concede `plataforma.empresas.suscripcion` ni crea planes.

**API** (`plataforma/suscripciones/`, todas con `plataforma.empresas.suscripcion`): `GET /api/plataforma/empresas/:id/suscripciones` (historial con cobros), `POST …/:id/suscripcion`, `POST …/:id/suscripcion/reemplazo`, `POST …/:id/cobros` y `POST …/:id/cobros/:cobroId/anulacion`. El listado y la ficha agregan el precio pactado, el estado comercial, el periodo pendiente, el fin de la gracia y `suspendidaPorImpago`; `?suscripcion=` admite además `al_dia`, `en_gracia` y `vencida`.

**Revisión automática.** `SuspensionImpagoService` revisa un minuto después de arrancar y luego cada hora, solo con la conexión de plataforma configurada. `SUSPENSION_IMPAGO=desactivada` la apaga; vacía, queda activa. Con varias instancias no se duplica: cada empresa se bloquea y se vuelve a comprobar.

**Web.** En la ficha de la empresa: precio pactado, estado comercial, próximo pago y fin de la gracia; registro y reemplazo con fecha y motivo; cobro con el periodo y el monto fijos, e historial con anulación, estas acciones solo con su permiso. El listado muestra y filtra el estado comercial.

**Decisiones abiertas.**
1. Nombres, precios, límites, impuestos y periodo de prueba de los dos planes. Hasta aprobarlos no se carga ningún plan.
2. Si «usuarios» debe contar también a los clientes o las invitaciones pendientes, y si un cambio de límites aplica a quien ya contrató.
3. Qué pasa con lo pagado o lo adeudado al cambiar de plan. Hoy no hay abonos ni prorrateo, y los cobros no pasan a la nueva suscripción.
4. Cómo terminar una suscripción sin reemplazarla: cancelación (D7, fase 21) o empresa registrada por error.
5. Si se pueden conceder prórrogas, y si se cobran los periodos transcurridos durante la suspensión. Hoy se acumulan: con varios vencidos, hay que registrar los cobros hasta salir de vencida.
6. Si una empresa suspendida por impago puede pasar a suspensión manual.
7. Los avisos de vencimiento, gracia y suspensión, y lo que ve el Administrador de la empresa. Hoy no se avisa a nadie ni hay pantalla para la empresa.
8. Cómo medir las fotos anteriores antes de activar un límite de almacenamiento.
9. El criterio para dar por validada la recurrencia y el proveedor de la pasarela (fase 19).

**Riesgos.**
- La migración y `db:roles` van **antes** que esta versión de la API: sin ellas fallan el panel de empresas y la subida de fotos. Antes de aplicarlas, seguir D162.
- Cargar un plan activa sus límites para quien lo contrate y, si no se registran los cobros a tiempo, la suspensión a los 7 días. Conviene definir antes los avisos (punto 7).
- Un cobro no registrado o anulado por error puede suspender a una empresa que sí pagó.

**Pruebas.** E2E `test/cobros-suspension-impago.e2e-spec.ts` (periodos, estados, cobros, anulación, reemplazo, suspensión, reactivación, concurrencia y límites) y `test/suscripciones-plataforma.e2e-spec.ts`, más las de privilegios, separación, aislamiento e inventario de rutas; unitarias de la API y web `empresas.test.tsx`. Los planes de las pruebas son ficticios. Sin revisión visual.

**Resultados (2026-12-18, PostgreSQL desechable con datos ficticios).** E2E: 149 suites y 3397 pruebas. Unitarias de la API: 169 y 2572. Web: 150 archivos y 2195 pruebas. Compilación, lint, tipos y formato sin errores. `prisma migrate diff` solo muestra la diferencia previa y ajena del nombre de una llave foránea de `invitaciones_dueno`.

### 10.5 Ciclos, saldos, terminación y avisos (fases 18 y 20)

> **Precisada por la sección 10.6 (D274 a D283, 2026-12-18).** Lo que sigue describe esa entrega como se hizo. Ya no rigen: la fecha efectiva escrita al terminar, que la terminación cierre siempre en el acto, que un saldo solo se pueda anular, que los avisos solo salgan por correo y que una suspensión por impago no pueda pasar a manual. Las decisiones abiertas 2, 4, 6 y 11 quedaron resueltas, y las 5, 7, 8, 9 y 10, en la parte que indica la sección 10.6.

**Estado.** Implementadas en el código y probadas en una base desechable las reglas D263 a D273. La migración `20270212120000_ciclos_saldos_y_avisos_suscripcion` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. Siguen sin cargarse planes y sin proveedor de correo, así que hoy nada de esto actúa sobre ninguna empresa.

**Comparación previa con D4, D5, D8 y D254 a D262.** No hay contradicciones. Cambian varias interpretaciones de la sección 10.4, marcadas allí.

| Tema | Regla implementada |
|---|---|
| Planes (D263) | La tabla sigue vacía. Ninguna migración carga nombres, precios, límites, impuestos ni periodo de prueba |
| Usuarios (D264) | Cuentan las cuentas activas del personal (clases `dueno` y `empleado`). No cuentan los clientes, las invitaciones pendientes ni la clase `desarrollador` |
| Límites contratados (D265) | La suscripción copia los tres límites del plan al contratar, junto al precio. Editar el plan no cambia las suscripciones existentes |
| Cambio de plan (D266) | Cierra la suscripción en la fecha efectiva y abre otra ese día. Los cobros y las deudas no pasan a la nueva. Un saldo, a favor o a cargo, se registra aparte, con motivo, operador y fecha, solo en una suscripción cerrada; se puede anular una vez y nunca se borra |
| Terminación (D267) | `POST …/suscripcion/terminacion` cierra la suscripción con motivo y fecha efectiva, sin abrir otra. Conserva cobros, saldos y avisos |
| Periodos suspendidos (D268) | Un pago hecho durante la suspensión inicia un periodo nuevo el día en que se registra y reactiva. Lo anterior no se cobra |
| Suspensión manual y automática (D269) | Son eventos distintos. Un pago solo levanta la automática por impago |
| Avisos (D270) | A cada Administrador activo, a su correo de acceso verificado: vencimiento, inicio y fin de la gracia, suspensión y pago confirmado |
| Almacenamiento (D271) | `npm run fotos:medir` mide los archivos reales. El límite se guarda en la suscripción, pero ya no se exige: se retiraron sus triggers |
| Pasarela (D272) | Sin implementar y fuera de alcance |
| Gracia y anulación (D273) | Los 7 días cuentan desde el vencimiento real, sin importar cuándo se registró la suscripción. Anular un cobro recalcula el estado y, si la suscripción queda vencida, suspende en la misma transacción |

**Interpretaciones de implementación, reversibles.** No son decisiones de negocio aprobadas:
- **Qué periodo cubre un pago.** Depende de la fecha del pago. Cubre el primer periodo sin pagar, salvo que la suscripción esté vencida y el pago se haya hecho con la empresa suspendida, o después de una suspensión que terminó pasada la gracia: entonces empieza un ciclo nuevo. Un pago con fecha anterior a la suspensión cubre el periodo que se debía, para poder registrar tarde un pago hecho a tiempo.
- **Inicio del ciclo nuevo.** Es el día en que se registra el pago si la empresa sigue suspendida, o el día en que se reactivó si ya lo estaba. Los 7 días de gracia con servicio tampoco se cobran.
- **Anular el pago que inició un ciclo** vuelve al ciclo anterior, que queda vencido, y suspende.
- **Reactivación a mano.** Una empresa suspendida por impago con una suscripción abierta no se puede reactivar a mano (409), tampoco después de cambiar de plan. Sin suscripción abierta, sí.
- **Suspensión manual de una empresa vencida.** Se puede reactivar a mano, pero la revisión siguiente la suspende por impago si sigue sin pagar.
- **Fechas efectivas.** No admiten fechas futuras. Si la suscripción nueva empieza antes que la anterior, que solo pasa al corregir una fecha, la anterior se cierra el día en que empezó.
- **Terminar** no suspende ni reactiva la empresa y deja de aplicarle límites y vencimientos. Lo que deba pasar después es de D7 y la fase 21.
- **Cuándo salen los avisos.** El mismo día de cada hecho, sin avisos previos. No se programan para una empresa suspendida, salvo el de suspensión y el de pago. Uno que ya no es cierto se descarta; uno para una cuenta sin correo verificado espera.
- **Entrega.** Usa los reintentos y el ritmo de `AVISOS_VINCULO_ESPERAS_SEGUNDOS` y `AVISOS_VINCULO_POR_MINUTO`. Un intento sin respuesta queda `incierto` y no se repite. Si se agotan los reintentos, o el proveedor pide esperar más de 24 horas, queda `no_entregado`.
- **La suspensión no espera a los avisos:** ocurre aunque no se hayan entregado.

**Base de datos.**
- `suscripciones` agrega `limite_usuarios`, `limite_productos_activos`, `limite_almacenamiento_bytes`, `cerrada_el` y `tipo_cierre` (`reemplazo` o `terminacion`). Si existieran filas anteriores, toman los límites actuales de su plan.
- `cobros_suscripcion` agrega `ancla`, el día en que empieza su ciclo. Hay un cobro vigente por suscripción, ciclo y periodo.
- `saldos_suscripcion` y `avisos_suscripcion` son nuevas. La api no las lee: toma y resuelve avisos con dos funciones. Un aviso guarda la cuenta y el tipo, nunca el correo ni el texto.
- `anular_cobro_suscripcion` devuelve además si suspendió la empresa.
- La reversión se detiene si hay suscripciones, y vuelve a exigir el límite de almacenamiento.
- Ninguna migración crea planes ni concede permisos.

**API** (con `plataforma.empresas.suscripcion`): `POST /api/plataforma/empresas/:id/suscripcion/terminacion`, `POST …/:id/suscripciones/:suscripcionId/saldos`, `POST …/:id/saldos/:saldoId/anulacion` y `GET …/:id/cobros/periodo?fechaPago=`, que dice qué periodo cubriría un pago. La anulación de un cobro responde además `empresaSuspendida`. El historial agrega límites, fecha y tipo de cierre, saldos y avisos.

**Interruptores.** `SUSPENSION_IMPAGO=desactivada` detiene la revisión de impago de cada hora y los avisos que esta programa, pero no la suspensión inmediata al anular un cobro. `AVISOS_SUSCRIPCION=desactivados` detiene el envío: los avisos quedan pendientes y, al reactivarlo, se descartan los que ya no sean ciertos.

**Medición de fotos.** `npm run fotos:medir -- --base <nombre>` compara, por empresa, el tamaño de los archivos (fotos y miniaturas) con el guardado, sin cambiar nada. Con `--guardar` completa solo los tamaños que faltan. Termina con código 2 si algún archivo no se puede medir. Lee el almacenamiento local y usa `DATABASE_URL_MIGRACIONES`. **No se ha ejecutado** en ninguna base real ni de desarrollo. Con R2 habrá que adaptarla.

**Web.** La ficha de la empresa permite terminar la suscripción, muestra los límites contratados y consulta el periodo que cubre cada pago según su fecha. El historial muestra cierres, saldos y avisos, y permite registrar y anular saldos.

**Decisiones abiertas.**
1. Nombres, precios, límites, impuestos y periodo de prueba de los dos planes (D263).
2. Qué pasa con el tiempo ya pagado durante una suspensión manual. Hoy sigue corriendo: D268 solo cubre la deuda.
3. Si los 7 días de gracia con servicio deben cobrarse a quien vuelve después de una suspensión por impago.
4. Cómo y cuándo se liquida un saldo registrado.
5. Qué pasa con la empresa al terminar su suscripción: suspensión, cancelación o exportación (D7, fase 21).
6. Si hacen falta cambios de plan o terminaciones con fecha futura.
7. Avisos: días de anticipación, hora de envío, si también se muestran dentro de la aplicación, si el soporte puede reenviarlos y si la suspensión debe esperar a que se entreguen.
8. Cuándo y con qué valor se exige el límite de almacenamiento, después de medir (D271).
9. Los clientes piloto y el criterio que valida los cobros manuales (D272).
10. Prórrogas, pagos parciales y prorrateo: siguen sin existir.
11. Si una empresa suspendida por impago puede pasar a suspensión manual.

**Riesgos.**
- La migración y `db:roles` van **antes** que esta versión de la API: sin ellas fallan el panel de empresas y los cobros. Antes de aplicarlas, seguir D162.
- **Sin proveedor de correo (D84, D144) no sale ningún aviso.** No conviene cargar planes antes: una empresa podría suspenderse sin haber sido avisada.
- Una suscripción registrada tarde, con una fecha que ya pasó la gracia, se suspende en la revisión siguiente, hasta una hora después. Hay que registrar enseguida los cobros ya hechos, con su fecha real.
- La fecha del pago decide si se cobra lo anterior: un error al escribirla puede iniciar un ciclo nuevo o cubrir uno viejo. La web muestra el periodo antes de registrar.
- Anular un cobro por error puede suspender a la empresa en el acto. Registrar el cobro correcto con su fecha la reactiva.

**Pruebas.** E2E `test/cobros-suspension-impago.e2e-spec.ts` y `test/suscripciones-plataforma.e2e-spec.ts`, más las de privilegios, separación, aislamiento e inventario de rutas; unitarias del servicio, la revisión, los avisos y la medición; web `empresas.test.tsx`. Los planes de las pruebas son ficticios y los correos quedan en un buzón en memoria. Sin revisión visual.

**Resultados (2026-12-18, PostgreSQL desechable con datos ficticios).** E2E: 149 suites y 3416 pruebas. Unitarias de la API: 171 y 2607. Web: 150 archivos y 2200 pruebas. Compilación, lint, tipos y formato sin errores. `prisma migrate diff` solo muestra la diferencia previa y ajena del nombre de una llave foránea de `invitaciones_dueno`.

### 10.6 Cierre de las fases 18 y 20

**Estado.** Implementadas en el código y probadas en una base desechable las reglas D274 a D283, salvo el piloto (D283), que solo se documenta. La migración `20270213120000_cierre_cobros_manuales` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. No hay planes cargados ni proveedor de correo: hoy no se puede contratar ni cobrar.

**Comparación previa con D4, D5, D7, D8 y D254 a D273.** No hay contradicciones que bloqueen. Dos puntos se precisan:
- **D267 pedía una fecha efectiva al terminar; D276 la fija al final del periodo pagado y D277 rechaza fechas futuras.** Se cumplen las tres si nadie escribe la fecha: el sistema la calcula y la solicitud que envíe una responde 400.
- **D268 y D274 no se oponen.** D268 evita cobrar lo que no se pagó mientras el servicio estuvo suspendido. D274 dice que lo ya pagado no se devuelve ni se corre.

| Tema | Regla implementada |
|---|---|
| Suspensión manual (D274) | El periodo pagado sigue corriendo. Sin cambios en el cálculo: ahora tiene prueba propia |
| Saldos (D275) | `POST …/saldos/:saldoId/liquidacion` deja motivo, operador y fecha, una sola vez. No crea cobros ni cambia suscripciones. Un saldo anulado no se liquida; uno liquidado por error se puede anular y conserva ambos registros |
| Terminación (D276) | La solicitud queda registrada. Si no hay periodo pagado por delante, cierra en el acto; si lo hay, una revisión propia de cada hora cierra la suscripción al acabarse, sin depender de `SUSPENSION_IMPAGO` (sección 10.7). No cambia el estado operativo de la empresa |
| Correcciones (D277) | Una terminación pendiente se anula con motivo. Los cobros, saldos y suscripciones ya tenían la suya (D255, D257, D266). Las fechas futuras y los montos distintos del pactado se rechazan |
| Avisos (D278) | El Administrador de la empresa ve en su panel el vencimiento, la gracia y la suspensión por impago, aunque el correo no haya salido |
| Correo (D279) | Registrar o reemplazar una suscripción y registrar un cobro responden 409 (`correo_sin_probar`) hasta que haya canal, calendario de reintentos y una prueba confirmada |
| Almacenamiento (D280) | Sin cambios: se guarda en la suscripción y no se exige |
| De impago a manual (D281) | `POST …/suspension-manual` con `plataforma.empresas.suspender`, motivo, versión y clave. La empresa no deja de estar suspendida y queda un evento `convertida_manual`. Desde ahí ningún pago la reactiva |
| Planes (D282) | La tabla sigue vacía |

**Interpretaciones de implementación, reversibles.** No son decisiones de negocio aprobadas:
- **Final del periodo pagado.** La suscripción cierra el día siguiente al último que cubre un cobro vigente. Si nunca se pagó, la fecha del cierre es la de contratación.
- **Durante una terminación pendiente** todo sigue igual: límites, cobros y reemplazo. Otro pago aplaza el cierre al final del periodo que cubra. No se avisa del vencimiento siguiente.
- **Anular un cobro con una terminación pendiente** recalcula el final. Si ya pasó, cierra la suscripción en vez de suspender la empresa.
- **Una empresa suspendida por impago que termina su suscripción** sigue suspendida. Desde entonces se puede reactivar a mano, como antes.
- **Convertida en manual y reactivada a mano**, la revisión siguiente la vuelve a suspender por impago si sigue vencida.
- **Prueba del correo.** Un operador con `plataforma.empresas.suscripcion` pide un código, que llega solo a su propio correo verificado, y lo confirma antes de 10 minutos. Solo se guarda la huella del código. La prueba vale para la cuenta, credencial o instancia del proveedor usado: si cambia, hay que repetirla. No caduca.
- **Qué no bloquea el correo.** Consultar, anular, terminar, liquidar y suspender, para poder corregir aunque el proveedor falle.
- **Aviso del panel.** Solo lo ve la clase `dueno`, también con la empresa suspendida. Se calcula en el momento y no marca lectura. No aparece con una suspensión manual ni con una terminación pendiente.

**Base de datos.**
- Nuevas: `terminaciones_suscripcion` y `pruebas_correo_cobros`. La api no las lee.
- `saldos_suscripcion` agrega `liquidado_en`, `liquidado_por` y `motivo_liquidacion`.
- `eventos_estado_empresa` admite la acción `convertida_manual`, la única que sube la versión sin cambiar el estado, y solo en una empresa suspendida.
- `terminar_suscripcion_empresa` ya no recibe fecha. Funciones nuevas para anular una terminación, liquidar, convertir, probar el correo y consultar el aviso del panel.
- La reversión se detiene si hay suscripciones o suspensiones convertidas.
- Ninguna migración crea planes ni concede permisos.

**API.** Con `plataforma.empresas.suscripcion`: `POST …/:id/suscripcion/terminacion` (sin fecha; responde `cierraEl` y `cerrada`), `POST …/suscripcion/terminacion/anulacion`, `POST …/saldos/:saldoId/liquidacion`, `GET /api/plataforma/correo-cobros`, `POST …/correo-cobros/prueba` y `POST …/prueba/confirmacion`. Con `plataforma.empresas.suspender`: `POST …/:id/suspension-manual`. Para la empresa: `GET /api/seguridad/aviso-suscripcion`.

**Piloto, antes de una pasarela (D283).** Sin ejecutar. Quien decide debe dejar por escrito:
1. Qué empresas participan, con su aceptación. **Sin elegir.** La empresa interna no puede ser una de ellas (D8).
2. Qué evidencia validará los cobros manuales. **Sin definir.** Tampoco están definidos cuántos ciclos ni cuánto tiempo.
3. Quién revisa esa evidencia y aprueba el paso a la pasarela. **Sin designar.**

El historial ya registra cobros, anulaciones, suspensiones, terminaciones, saldos y avisos, y puede servir de evidencia. Cuál cuenta y con qué umbral es parte de la decisión.

**Decisiones abiertas.**
1. Nombres, precios, límites, impuestos y periodo de prueba de los dos planes (D282).
2. Qué pasa con una empresa después de terminar: hoy queda activa, sin plan ni límites, hasta que alguien actúe. La cancelación y la exportación son de D7 y la fase 21.
3. Si los 7 días de gracia con servicio deben cobrarse a quien vuelve después de una suspensión por impago.
4. Días de anticipación de los avisos, hora de envío, si el soporte puede reenviarlos y si la suspensión debe esperar a que se entreguen.
5. El límite de almacenamiento y desde cuándo se exige, después de medir (D280).
6. Empresas, evidencia y responsable del piloto (D283).
7. Si la prueba del correo debe repetirse cada cierto tiempo.

**Riesgos.**
- La migración y `db:roles` van **antes** que esta versión de la API: sin ellas fallan el panel de empresas, las suscripciones y los cobros. La API anterior tampoco puede terminar suscripciones con la migración aplicada. Antes de aplicarla, seguir D162.
- **El requisito del correo está en la API, no en la base.** Una migración o una orden directa pueden cargar planes sin la prueba; con planes cargados, la API sigue sin dejar contratar.
- La prueba confirma que el correo llega a un operador, no que llegue a cada Administrador. Tampoco impide apagar después el envío con `AVISOS_SUSCRIPCION=desactivados`.
- *Corregido en la sección 10.7:* con `SUSPENSION_IMPAGO=desactivada` las terminaciones pendientes no se cerraban solas.
- Si el proveedor deja de funcionar o cambia, no se pueden registrar cobros hasta repetir la prueba, mientras la revisión sigue suspendiendo por impago.
- Convertir una suspensión en manual deja a la empresa suspendida aunque pague: alguien debe reactivarla.

**Pruebas.** E2E `test/cobros-suspension-impago.e2e-spec.ts` y `test/suscripciones-plataforma.e2e-spec.ts`, que aplica y revierte la migración, más las de privilegios, separación, aislamiento e inventario de rutas; unitarias de los servicios; web `empresas.test.tsx` y `AvisoSuscripcion.test.tsx`. Los planes de las pruebas son ficticios y los correos quedan en un buzón en memoria. Sin revisión visual.

**Resultados (2026-12-18 y 2026-12-19, PostgreSQL desechable con datos ficticios).** E2E: 149 suites y 3429 pruebas; en la corrida completa pasaron 3425 y cuatro, de `codigos-recuperacion-cuentas` y `soporte-reclamos`, agotaron su tiempo con otras tareas en paralelo. Repetidas, `codigos-recuperacion-cuentas` pasó y `soporte-reclamos` volvió a agotar los 5 segundos en una prueba, lo que hizo fallar a la siguiente. Esa prueba tarda lo mismo en la versión anterior (2,8 s y 2,7 s, medidas seguidas) y ahora declara 30 segundos, como las demás pruebas largas de la suite, que terminó con sus 146 en verde. La corrida completa no se repitió después. Unitarias de la API: 172 y 2627. Web: 151 archivos y 2210 pruebas. Compilación, lint, tipos y formato sin errores. `prisma migrate diff` solo muestra la diferencia previa y ajena del nombre de una llave foránea de `invitaciones_dueno`.

### 10.7 Cierre de terminaciones, aparte de la suspensión por impago

**Estado.** Implementada y probada en una base desechable. Corrige D267 y D276 sin cambiar sus reglas ni agregar decisiones. La migración `20270214120000_cierre_terminaciones_programadas` **no se ha aplicado** en la base de desarrollo ni en ninguna base real.

**Problema.** La revisión de impago era la única que cerraba las terminaciones al acabar el periodo pagado. Con `SUSPENSION_IMPAGO=desactivada` esa revisión no corría y las suscripciones seguían abiertas.

| Proceso | Qué hace | Interruptor |
|---|---|---|
| `CierreTerminacionesService` | Cierra las suscripciones con una terminación vigente cuyo periodo pagado acabó, también de empresas suspendidas. No suspende, no reactiva y no avisa | Ninguno |
| `SuspensionImpagoService` | Programa los avisos de vencimiento y de gracia, y suspende a las empresas vencidas | `SUSPENSION_IMPAGO` |

Los dos corren un minuto después de arrancar y luego cada hora, solo con la conexión de plataforma configurada. Cada uno bloquea la empresa y vuelve a comprobar, así que no importa cuál llegue primero ni cuántas instancias haya.

**Base de datos.** Función nueva `cerrar_terminaciones_programadas()`, solo para el rol de plataforma. `suspender_empresas_por_impago()` vuelve a buscar solo suscripciones vencidas. `suspender_si_vencida` no cambia: si la empresa vencida tiene una terminación que ya corresponde, la cierra en vez de suspenderla. Así, terminar nunca acaba en suspensión aunque el otro proceso falle.

**Lo que no cambia.**
- La fecha de cierre se sigue calculando con los pagos vigentes, y nadie la escribe.
- Una terminación se anula mientras no se haya cumplido. Si ya se cumplió, anular responde 409 y la suscripción queda cerrada.
- Un pago nuevo mueve el cierre al final del periodo que cubre.
- Anular un cobro sigue suspendiendo de inmediato si la suscripción queda vencida, también con la revisión apagada (D273).
- Los avisos de vencimiento y de gracia siguen con `SUSPENSION_IMPAGO`, porque anuncian la suspensión.

**Despliegue.** La migración y `db:roles` van antes que esta versión de la API. Sin ellas, el cierre falla y deja un aviso en el registro cada hora, sin cambiar nada. La versión anterior de la API, con la migración aplicada, solo cierra las terminaciones de las empresas que ya pasaron la gracia.

**Pruebas.** Unitarias de los dos servicios y e2e en `test/cobros-suspension-impago.e2e-spec.ts` con la variable activa y desactivada: cierre, suspensión, anulación, pago nuevo, empresa suspendida a mano y procesos simultáneos. `test/suscripciones-plataforma.e2e-spec.ts` revierte y vuelve a aplicar la migración.

**Resultados (2026-12-19, PostgreSQL desechable con datos ficticios).** E2E completa en una sola corrida: 149 suites y 3437 pruebas en verde, con la base desechable sin sincronización a disco (`fsync=off`). Una corrida completa anterior, con `fsync` activo, dejó 3435 en verde y dos cortadas a los 5 segundos, en `soporte-reclamos` y `separacion-plataforma`. La causa es la escritura a disco del equipo, no este cambio: las mismas 69 pruebas suman entre 134 y 168 s en esta versión, entre 142 y 148 s en la anterior y 15 s sin `fsync`. No se cambiaron esas pruebas ni sus límites, así que pueden volver a cortarse en un disco lento. Unitarias de la API: 173 suites y 2633 pruebas. Compilación, lint, tipos y formato sin errores. `prisma migrate diff` solo muestra la diferencia previa y ajena del nombre de una llave foránea de `invitaciones_dueno`. La web no cambió y sus pruebas no se repitieron.

## 11. Migración de la bodega actual

- Se crea `empresas` con una fila para la bodega actual.
- **D8 (aprobada).** La bodega actual es una empresa interna protegida, no facturable y fuera de los límites comerciales.
  - Su identificador interno es estable y está separado del nombre visible y del subdominio (D19). Su subdominio sigue D2.
  - La demostración es una empresa separada, con datos sintéticos que se pueden restablecer. Nunca usa los datos de la bodega (fase 17).
- `empresa_id` se agrega con `NOT NULL DEFAULT <id de la bodega>`. En PostgreSQL agregar una columna con valor constante por defecto no reescribe filas ni dispara triggers de `UPDATE`, así que no choca con `historial_pagos_inmutable` ni con `facturas_anulacion_definitiva`. Está prohibido rellenar con `UPDATE` las tablas inmutables.
- Los `id`, números de pedido y de factura, fechas, autores y `origen` existentes no cambian. Los números de la bodega continúan desde su máximo actual; una empresa nueva empieza en 1.
- El valor por defecto se retira solo cuando todo el código pase la empresa de forma explícita. La segunda parte de la fase 14 lo retiró por lotes de tablas, y está completa: ninguna de las 23 columnas `empresa_id` que lo tenían (las 20 de negocio y las 3 de relación con usuarios; `usuario_permisos` se retiró en la fase 27) conserva un valor por defecto, y `schema.prisma` ya no tiene `@default(1)` en `empresaId`. Cada lote hace explícitas las escrituras de sus semillas y pruebas, agrega una migración `ALTER COLUMN "empresa_id" DROP DEFAULT` solo para sus tablas y quita `@default(1)` de sus modelos, así `tsc` detecta cualquier `create` o `upsert` sin `empresaId`. Las escrituras de producción ya pasaban la empresa en las 24 tablas.

  | Lote | Tablas | Estado |
  |---|---|---|
  | 1 | `usuarios`, `suscripciones_push`, `usuario_permisos_historial` | Implementado |
  | 2a | `categorias`, `cuartos`, `ubicaciones` | Implementado |
  | 2b | `productos`, `variantes`, `producto_fotos` | Implementado |
  | 2c | `precios`, `movimientos_inventario` | Implementado |
  | 3a | `clientes` | Implementado |
  | 3b | `pedidos`, `pedido_detalles` | Implementado |
  | 3c | `facturas`, `factura_cuotas` | Implementado |
  | 4a | `pagos`, `cuadres_efectivo` | Implementado |
  | 4b | `excepciones_pago`, `excepciones_pago_eventos`, `reembolsos_pago` | Implementado |
  | 5 | `devoluciones`, `devolucion_fotos` | Implementado |

  **Lote 1 (implementado).** Son las únicas tablas con `empresa_id` sin RLS (hasta la fase 11c), así que el valor predeterminado podía dejar una fila en la empresa 1 sin ningún error.
  - **Migración.** `20261212120000_empresa_relacion_sin_omision` ejecuta `ALTER COLUMN "empresa_id" DROP DEFAULT` en las 3 tablas. Solo cambia el catálogo: no reescribe filas y toma un bloqueo breve. Se revierte con `SET DEFAULT 1` en las mismas columnas. En `schema.prisma` se quitó `@default(1)` de `Usuario`, `SuscripcionPush` y `UsuarioPermisoHistorial`.
  - **Producción.** Sin cambios: el registro, la creación de usuarios y las suscripciones push ya pasaban la empresa; nada escribe en `usuario_permisos_historial`.
  - **Semilla.** `prisma/semilla.ts` pasa `EMPRESA_INICIAL_ID` en el usuario y, aunque `clientes` es del lote 3, también en el cliente del usuario de prueba y en los clientes sin usuario.
  - **Pruebas.**
    - `asignacionDeRol` (`test/propietario.ts`) devuelve también `empresaId`, y cubre los 37 `create` y `createMany` de usuarios que mezclan su resultado. `asignacionPredeterminada` no cambia, porque también se usa en un `update`.
    - Los fixtures de suscripciones push (`notificaciones-empaque`, `notificaciones-pedidos`) y de historial de permisos (`permisos`, `migracion-roles-contraccion`) pasan `empresaId`.
    - Los `INSERT` SQL de `roles-empresa` pasan `empresa_id` y siguen llegando a `usuarios_clase_desarrollador` y a `usuarios_rol_segun_clase_check`.
    - `migracion-empresa-relacion`:
      - comprueba que la migración nueva solo contiene esas 3 sentencias y que las 3 columnas quedan sin valor por defecto;
      - en la repetición de la fase 2b, el historial y la suscripción se siembran con `empresa_id` explícito;
      - `usuario_permisos` no cambia: la reconstrucción de la fase 27 (`prisma/reversiones/20261209120000_roles_contraccion.sql`) la vuelve a crear con su definición anterior, que conserva `DEFAULT 1`, y esa tabla no existe en el esquema actual.
  - **Reversión de la fase 27.** Ese script restaura `usuario_permisos` con `DEFAULT 1` y no toca los valores predeterminados del lote 1. Volver a una versión anterior de la API no exige restaurar los valores, porque ya pasaba la empresa; solo la semilla y las pruebas anteriores los necesitan (`SET DEFAULT 1`).

  **Lote 2a (implementado): categorías, cuartos y ubicaciones.** Primer sublote del lote de inventario.
  - **Migración.** `20261213120000_categorias_ubicaciones_sin_omision` ejecuta `ALTER COLUMN "empresa_id" DROP DEFAULT` en `categorias`, `cuartos` y `ubicaciones`. Solo cambia el catálogo y se revierte con `SET DEFAULT 1`. En `schema.prisma` se quitó `@default(1)` de `Categoria`, `Cuarto` y `Ubicacion`.
  - **Producción.** Sin cambios. `inventario.repository` ya creaba categorías, cuartos y ubicaciones con `empresaExigida()`, incluida la creación al asignar una ubicación. No se encontró ninguna escritura sin empresa.
  - **Semillas.** `prisma/semilla.ts` (categorías, cuartos y ubicaciones del catálogo base) y `prisma/semilla-demo-inventario.ts` (categorías, cuartos y ubicaciones de la demostración) pasan `EMPRESA_INICIAL_ID`.
  - **Pruebas.**
    - Pasan `empresaId` los fixtures de `contexto-prisma` (categorías dentro de `enEmpresa` y `enEmpresaPorLotes`) y de `empaque` (cuarto y ubicación). `privilegios-base` agrega `empresa_id` al `INSERT` SQL de la categoría.
    - `migracion-empresa-negocio`:
      - comprueba que la migración nueva solo contiene esas 3 sentencias;
      - espera el valor por defecto `null` en las 3 tablas y `1` en las otras 17;
      - con el rol propietario, que salta RLS, un `INSERT` sin `empresa_id` en cada una de las 3 tablas falla con `23502` en `empresa_id`, y la misma sentencia con `empresa_id` funciona.

  **Lote 2b (implementado): productos, variantes y fotos de productos.**
  - **Migración.** `20261214120000_productos_variantes_fotos_sin_omision` ejecuta `ALTER COLUMN "empresa_id" DROP DEFAULT` en `productos`, `variantes` y `producto_fotos`. Solo cambia el catálogo y se revierte con `SET DEFAULT 1`. En `schema.prisma` se quitó `@default(1)` de `Producto`, `Variante` y `ProductoFoto`.
  - **Producción.** Sin cambios: `tsc` no marcó ninguna escritura en `src`. `inventario.repository` crea productos y fotos con `empresaExigida()`, y las variantes nacen anidadas en el producto, cuya relación compuesta les pasa la empresa.
  - **Semillas.** Pasan `EMPRESA_INICIAL_ID` en productos y variantes:
    - `prisma/semilla.ts`: upserts del catálogo base;
    - `semilla-demo.ts`, `semilla-demo-inventario.ts`, `semilla-demo-devoluciones.ts` y `semilla-demo-cobros.ts`.
    Las specs de las semillas de inventario y devoluciones comprueban la empresa en cada producto y variante creados.
  - **Pruebas.**
    - Pasan `empresaId` los fixtures de `aislamiento-inventario`, `aislamiento-notificaciones`, `numeracion-empresa` y `reportes-productos` (productos con sus variantes anidadas), y los de `archivos-empresa` (fotos de productos).
    - También `migracion-empresa-negocio`, que crea una foto antes de repetir la migración de la fase 2a.
    - `migracion-empresa-negocio`:
      - comprueba que cada migración de la fase 14 contiene solo los `DROP DEFAULT` de sus tablas;
      - espera el valor por defecto `null` en las 6 tablas de los lotes 2a y 2b y `1` en las otras 14, incluidas `precios` y `movimientos_inventario`;
      - con el rol propietario, en dependencia (cuarto, categoría, ubicación, producto, variante y foto), un `INSERT` sin `empresa_id` falla con `23502` en `empresa_id`, y el mismo con `empresa_id` funciona y queda en la empresa 1.

  **Lote 2c (implementado): precios y movimientos de inventario.** Con él termina el lote de inventario.
  - **Migración.** `20261215120000_precios_movimientos_sin_omision` ejecuta `ALTER COLUMN "empresa_id" DROP DEFAULT` en `precios` y `movimientos_inventario`. Solo cambia el catálogo y se revierte con `SET DEFAULT 1`. En `schema.prisma` se quitó `@default(1)` de `Precio` y `MovimientoInventario`.
  - **Producción.** Sin cambios: `tsc` no marcó ninguna escritura en `src`. `inventario.repository` crea los precios programados con `empresaExigida()` y el precio inicial anidado en el producto; `MovimientosService` registra cada movimiento con `empresaExigida()` en `movimientos.repository`.
  - **Semillas.** Pasan `EMPRESA_INICIAL_ID` en precios y movimientos: `prisma/semilla.ts`, `semilla-demo.ts`, `semilla-demo-inventario.ts`, `semilla-demo-devoluciones.ts` y `semilla-demo-cobros.ts`. Las specs de las semillas de inventario y devoluciones comprueban la empresa también en cada precio y movimiento creados.
  - **Pruebas.**
    - Pasan `empresaId` los precios programados de `descuentos`, `editar-cancelar-pedidos`, `mis-pedidos`, `pedidos-cliente` y `pedidos-por-cliente`, y el movimiento que `migracion-empresa-negocio` crea antes de repetir la migración de la fase 2a.
    - `migracion-empresa-negocio`:
      - comprueba que la migración nueva solo contiene los `DROP DEFAULT` de sus 2 tablas;
      - espera el valor por defecto `null` en las 8 tablas de inventario y `1` en las 12 de ventas, finanzas y devoluciones;
      - la prueba de `NOT NULL` agrega un precio y un movimiento, con un usuario de la empresa 1: sin `empresa_id` fallan con `23502`, y con `empresa_id` funcionan.

  **Lote 3a (implementado): clientes.** Primer sublote del lote de ventas.
  - **Migración.** `20261216120000_clientes_sin_omision` ejecuta `ALTER COLUMN "empresa_id" DROP DEFAULT` en `clientes`. Solo cambia el catálogo y se revierte con `SET DEFAULT 1`. En `schema.prisma` se quitó `@default(1)` de `Cliente`.
  - **Producción.** Sin cambios: `tsc` no marcó ninguna escritura en `src`. Los clientes se crean con la empresa explícita en el registro público (empresa resuelta por el subdominio), en el alta de un usuario cliente (empresa del usuario) y en `clientes.repository` (`empresaExigida()`).
  - **Semillas.** `prisma/semilla.ts` ya pasaba `EMPRESA_INICIAL_ID` en sus clientes desde el lote 1. `semilla-demo.ts` lo pasa ahora en los clientes de la demostración.
  - **Pruebas.**
    - Pasan `empresaId` los clientes creados directamente en `devoluciones-buscar-pedido`, `entregas-consulta`, `facturas-consulta`, `finanzas-cobros-facturas`, `finanzas-motivo-pago`, `finanzas-pagos-en-revision`, `mis-pedidos-cuotas`, `pedidos-clientes`, `pedidos-por-cliente`, `perfil-propio` y `registro`. Todos eran clientes de la empresa 1.
    - `migracion-empresa-negocio`:
      - comprueba que la migración nueva solo contiene el `DROP DEFAULT` de `clientes`;
      - espera el valor por defecto `null` en `clientes` y en las 8 tablas de inventario, y `1` en las otras 11;
      - la prueba de `NOT NULL` agrega un cliente: con el rol propietario, sin `empresa_id` falla con `23502` en `empresa_id`, y con `empresa_id` funciona y queda en la empresa 1.

  **Lote 3b (implementado): pedidos y sus detalles.**
  - **Migración.** `20261217120000_pedidos_detalles_sin_omision` ejecuta `ALTER COLUMN "empresa_id" DROP DEFAULT` en `pedidos` y `pedido_detalles`. Solo cambia el catálogo y se revierte con `SET DEFAULT 1`. En `schema.prisma` se quitó `@default(1)` de `Pedido` y `PedidoDetalle`.
  - **Producción.** Sin cambios: `tsc` no marcó ninguna escritura en `src`. `ventas.repository` crea el pedido con `datos.empresaId` y sus detalles anidados (al crear y al editar), que reciben la empresa por la relación compuesta.
  - **Semillas.** `semilla-demo.ts`, `semilla-demo-devoluciones.ts` y `semilla-demo-cobros.ts` pasan `EMPRESA_INICIAL_ID` en sus pedidos; los detalles van anidados.
  - **Pruebas.**
    - Pasan `empresaId` 37 creaciones de pedidos y una de detalle (`migracion-efectivo-sin-cuadre`) en 31 archivos de pruebas, además del pedido que `migracion-empresa-negocio` crea antes de repetir la migración de la fase 2a.
    - **Empresa de cada fixture.** Todos los que fallaron por la falta de `empresaId` eran de la empresa 1, y llevan `EMPRESA_INICIAL_ID`. Con el valor predeterminado quedaban en la empresa 1, y la llave compuesta `(empresa_id, cliente_id)` impide que un pedido de la empresa 1 apunte a un cliente de B. Los fixtures de B (`semilla-empresa-b`, `numeracion-empresa`, `aislamiento-reportes`, `aislamiento-ventas` y `sql-revertido`) ya pasaban `semilla.empresaId` o la empresa de su cadena, y no cambiaron.
    - `migracion-empresa-negocio`:
      - comprueba que la migración nueva solo contiene los `DROP DEFAULT` de sus 2 tablas;
      - espera el valor por defecto `null` en `clientes`, `pedidos`, `pedido_detalles` y las 8 tablas de inventario, y `1` en las otras 9;
      - la prueba de `NOT NULL` agrega un pedido (con el cliente, el usuario y el número siguiente de la empresa 1) y su detalle: sin `empresa_id` fallan con `23502`, y con `empresa_id` funcionan, en una transacción revertida.

  **Lote 3c (implementado): facturas y cuotas.** Con él termina el lote de ventas.
  - **Migración.** `20261218120000_facturas_cuotas_sin_omision` ejecuta `ALTER COLUMN "empresa_id" DROP DEFAULT` en `facturas` y `factura_cuotas`. Solo cambia el catálogo y se revierte con `SET DEFAULT 1`. No toca triggers. En `schema.prisma` se quitó `@default(1)` de `Factura` y `FacturaCuota`.
  - **Producción.** Sin cambios: `tsc` no marcó ninguna escritura en `src`. `facturas.repository` crea la factura con `datos.empresaId` (la del pedido bloqueado) y sus cuotas anidadas, que reciben la empresa por la relación compuesta.
  - **Semillas.** `semilla-demo.ts`, `semilla-demo-devoluciones.ts` y `semilla-demo-cobros.ts` pasan `EMPRESA_INICIAL_ID` en sus facturas.
  - **Pruebas.**
    - Pasan `empresaId` 20 creaciones de facturas y 2 de cuotas en 20 archivos de pruebas, incluidas `migracion-empresa-negocio` y `migracion-cuotas-factura`. Todas eran de la empresa 1: cada factura apunta a su pedido por `(empresa_id, pedido_id)` y esos pedidos ya eran de la empresa 1 (lote 3b). Los fixtures de B ya pasaban su empresa y no cambiaron.
    - `migracion-cuotas-factura` repite la carga de cuotas de la migración histórica `20261127120000_cuotas_factura`, cuyo `INSERT` no incluye `empresa_id` porque la columna todavía no existía. La migración no cambia. Dentro de su transacción revertida, la prueba restaura `DEFAULT 1` en `factura_cuotas.empresa_id` antes de la carga, que es el estado con el que esas filas quedaron en la empresa 1 al aplicar la fase 2a. El `ROLLBACK` lo descarta; las e2e corren en serie (`maxWorkers: 1`).
    - `migracion-empresa-negocio`:
      - comprueba que la migración nueva solo contiene los `DROP DEFAULT` de sus 2 tablas;
      - espera el valor por defecto `null` en las 13 tablas de los lotes 2 y 3, y `1` en las 7 de finanzas y devoluciones;
      - la prueba de `NOT NULL` agrega una factura de contado sobre el pedido creado, con el número siguiente de la empresa 1, y una cuota válida (vencimiento posterior a la fecha). Sin `empresa_id` fallan con `23502`, y con `empresa_id` funcionan, en una transacción revertida.

  **Lote 4a (implementado): pagos y cuadres de efectivo.** Primer sublote del lote de finanzas.
  - **Migración.** `20261219120000_pagos_cuadres_sin_omision` ejecuta `ALTER COLUMN "empresa_id" DROP DEFAULT` en `pagos` y `cuadres_efectivo`. Solo cambia el catálogo y se revierte con `SET DEFAULT 1`. No toca triggers. En `schema.prisma` se quitó `@default(1)` de `Pago` y `CuadreEfectivo`.
  - **Producción.** Sin cambios: `tsc` no marcó ninguna escritura en `src`. `finanzas.repository` crea los pagos con `empresaExigida()`, y ningún código de producción crea cuadres.
  - **Migraciones históricas.** Ninguna inserta en `pagos` ni en `cuadres_efectivo`, así que las pruebas que las repiten no necesitaron ajustes.
  - **Semillas.** `semilla-demo.ts`, `semilla-demo-devoluciones.ts` y `semilla-demo-cobros.ts` pasan `EMPRESA_INICIAL_ID` en sus pagos, y `semilla-demo-cobros.ts` también en sus cuadres.
  - **Pruebas.**
    - Pasan `empresaId` 33 creaciones de pagos y cuadres en 15 archivos de pruebas, y en `mis-pedidos-cuotas` la empresa va en el objeto base que mezclan sus 4 pagos. Todas eran de la empresa 1: cada pago apunta a su factura por `(empresa_id, factura_id)` y cada cuadre a sus usuarios por llaves compuestas, así que sin `empresaId` no podían referirse a filas de B. Los fixtures de B (`sql-revertido`, `semilla-empresa-b`, `aislamiento-finanzas` para B) ya pasaban su empresa.
    - `migracion-empresa-negocio`:
      - comprueba que la migración nueva solo contiene los `DROP DEFAULT` de sus 2 tablas;
      - espera el valor por defecto `null` en las 15 tablas de los lotes 2, 3 y 4a, y `1` en excepciones, eventos, reembolsos, devoluciones y fotos de devolución;
      - la prueba de `NOT NULL` agrega un cuadre (con la diferencia calculada) y un pago en efectivo de ese cuadre sobre la factura creada. Sin `empresa_id` fallan con `23502`, y con `empresa_id` funcionan, en una transacción revertida.

  **Lote 4b (implementado): excepciones de pagos, sus eventos y reembolsos.** Con él termina el lote de finanzas.
  - **Migración.** `20261220120000_excepciones_reembolsos_sin_omision` ejecuta `ALTER COLUMN "empresa_id" DROP DEFAULT` en `excepciones_pago`, `excepciones_pago_eventos` y `reembolsos_pago`. Solo cambia el catálogo y se revierte con `SET DEFAULT 1`. Los triggers de validación de factura y de inmutabilidad no cambian. En `schema.prisma` se quitó `@default(1)` de `ExcepcionPago`, `ExcepcionPagoEvento` y `ReembolsoPago`.
  - **Producción.** Sin cambios: `tsc` no marcó ninguna escritura en `src`. `facturas.repository` abre las excepciones y su evento con la empresa de la factura bloqueada, y `excepciones.repository` registra eventos y reembolsos con `empresaExigida()`.
  - **Semillas.** Ninguna crea estas filas.
  - **Carga histórica.** `test/excepciones-prueba.ts` (`cargarExcepcionesHistoricas`, usada por `excepciones-pago` y `finanzas-pagos-en-revision`) repite la carga inicial de la migración histórica `20261123120000_excepciones_pago`, cuyos `INSERT` no incluyen `empresa_id`. La migración no cambia.
    - El helper ejecuta la carga en una transacción que pone `DEFAULT 1` en `excepciones_pago` y `excepciones_pago_eventos`, inserta y vuelve a quitar el valor antes de confirmar.
    - Las filas quedan en la empresa 1, como al aplicar la fase 2a, y el catálogo confirmado no cambia. Si la carga falla, la transacción revierte todo. Las e2e corren en serie (`maxWorkers: 1`).
  - **Pruebas.**
    - Pasan `empresaId` 3 excepciones, 2 eventos y 1 reembolso: la excepción y el evento de `crearExcepcionA` en `aislamiento-finanzas` (empresa A), el intento sobre una factura vigente de `excepciones-pago`, que sigue llegando al trigger `excepciones_pago_factura_no_anulada`, y la excepción, el evento y el reembolso que `migracion-empresa-negocio` crea antes de repetir la migración de la fase 2a. Todos eran de la empresa 1, y los fixtures de B ya pasaban su empresa.
    - `migracion-empresa-negocio`:
      - comprueba que la migración nueva solo contiene los `DROP DEFAULT` de sus 3 tablas;
      - espera el valor por defecto `null` en 18 tablas y `1` solo en `devoluciones` y `devolucion_fotos`;
      - la prueba de `NOT NULL` agrega una excepción, su evento de apertura y un reembolso. Sin `empresa_id` fallan con `23502`, y con `empresa_id` funcionan, en una transacción revertida.
    - **Ajustes de la prueba de `NOT NULL` por RLS y triggers:**
      - la factura de la prueba se crea anulada: el trigger `excepciones_pago_validar_factura` es `BEFORE INSERT` y se ejecuta antes que `NOT NULL`, así que con una factura vigente rechazaría la excepción antes de llegar a `23502`;
      - la prueba usa el rol propietario porque, con el rol de la API, el `WITH CHECK` de RLS se evalúa antes que `NOT NULL` y una empresa nula fallaría con `42501`;
      - los triggers de inmutabilidad de eventos y reembolsos solo actúan en `UPDATE` y `DELETE`, así que no afectan las inserciones ni el `ROLLBACK`.

  **Lote 5 (implementado): devoluciones y sus fotos.** Último lote: con él termina la fase 14.
  - **Migración.** `20261221120000_devoluciones_sin_omision` ejecuta `ALTER COLUMN "empresa_id" DROP DEFAULT` en `devoluciones` y `devolucion_fotos`. Solo cambia el catálogo y se revierte con `SET DEFAULT 1`. En `schema.prisma` se quitó `@default(1)` de `Devolucion` y `DevolucionFoto`.
  - **Producción.** Sin cambios: `tsc` no marcó ninguna escritura en `src`. `devoluciones.repository` crea las devoluciones y sus fotos con `empresaExigida()`.
  - **Migraciones históricas.** Ninguna inserta en estas tablas, así que las pruebas que las repiten no necesitaron ajustes.
  - **Semillas.** `semilla-demo-devoluciones.ts` pasa `EMPRESA_INICIAL_ID` en sus devoluciones; sus fotos van anidadas y heredan la empresa. Su spec comprueba la empresa en cada devolución creada.
  - **Pruebas.**
    - Pasan `empresaId` 19 creaciones de devoluciones y fotos en 12 archivos de pruebas. Todas eran de la empresa 1: cada devolución apunta a su detalle de pedido por `(empresa_id, pedido_detalle_id)` y cada foto a su devolución por `(empresa_id, devolucion_id)`.
    - Los fixtures de B no cambiaron: en `archivos-empresa`, `crearDevolucionB` y la foto de `devolucionB` ya pasaban `semilla.empresaId`, igual que `aislamiento-ventas` y `aislamiento-reportes`.
    - `migracion-empresa-negocio`:
      - comprueba que las migraciones de la fase 14 cubren exactamente las 20 tablas de negocio, cada una una sola vez, y que cada migración solo contiene los `DROP DEFAULT` de sus tablas;
      - espera el valor por defecto `null` en las 20 tablas;
      - la prueba de `NOT NULL` agrega una devolución sobre el detalle de pedido creado y su foto. Sin `empresa_id` fallan con `23502`, y con `empresa_id` funcionan, en una transacción revertida. Usa el rol propietario porque, con el rol de la API, RLS rechazaría la empresa nula con `42501` antes de comprobar `NOT NULL`. Estas tablas no tienen triggers.
- Cada migración que cambie datos se aplica con respaldo previo, `prisma migrate status`, comparación de conteos y totales (pedidos, facturas, saldos, pagos) antes y después, y procedimiento de restauración probado.

### Regla de transición

No se crea una segunda empresa real en una base con datos reales hasta que:

1. todos los módulos pasen la suite de aislamiento,
2. RLS con `FORCE` esté activo en todas las tablas de empresa, y
3. la API use el rol `almacenity_app`.

Mientras exista una sola empresa, ninguna consulta puede devolver datos de otra. Para hacerlo comprobable, la tabla `empresas` tiene una restricción temporal que impide una segunda fila fuera de las bases de prueba. Cómo distinguir las bases de prueba (rol, variable o configuración de la base) se define en la fase 1. La restricción se retiró en la subfase 15g (sección 10.1).

## 12. Controles tempranos de aislamiento

La suite de aislamiento no se escribe al final: aparece en cuanto existe `empresa_id` y crece con cada módulo.

- **Semilla de dos empresas** (fase 3, solo en bases de prueba con el permiso de varias empresas de la fase 1): empresa A con los datos actuales de prueba y empresa B con datos propios. Mientras una restricción siga siendo global, B usa valores distintos de A en ese campo. Hasta la fase 6 eso incluye:
  - `usuarios.telefono` y `usuarios.correo` (globales hasta la fase 6b);
  - `productos.codigo` y `variantes.codigo`;
  - `lower(categorias.nombre)`, `cuartos.nombre` y `ubicaciones (cuarto, caja)`;
  - `suscripciones_push.endpoint`, que sigue global siempre.

  Desde la fase 7, el pedido y la factura de B empiezan en 1, como en cualquier empresa nueva; las claves de idempotencia siguen siendo UUID distintos.
- **Pruebas de colisiones entre empresas**: se agregan en la fase que vuelve cada restricción por empresa, y solo entonces B repite a propósito valores de A:
  - fase 6 (implementada, sección 8): códigos de productos y variantes, nombres de categorías y cuartos, y cajas;
  - fase 7 (implementada, sección 8): números de pedido y factura, que empiezan en 1 en cada empresa;
  - fase 6b (D1, opción 1, implementada en `credenciales-empresa.e2e-spec.ts`, sección 6.1): teléfono y correo repetidos en dos empresas, cada uno con su propia cuenta y contraseña, y el inicio de sesión resuelto por la empresa de la URL.
- **Pruebas de referencias cruzadas hacia usuarios en tablas de negocio** (fase 6d, implementada en `aislamiento-usuarios-negocio.e2e-spec.ts`, sección 4.4): para cada una de las 22 columnas de la sección 4.4, una fila de B que apunte a un usuario de A se rechaza; las columnas opcionales aceptan el valor nulo. En la semilla de la fase 3, las filas de negocio de B solo referencian usuarios de B.
- **Pruebas de referencias cruzadas en las tablas de relación** (fase 6c, implementada en `aislamiento-usuarios-relacion.e2e-spec.ts`, sección 4.2): un permiso, una entrada de historial o una suscripción push con `empresa_id` de B y `usuario_id` de un usuario de A se rechazan, y cambiar `usuarios.empresa_id` también. En la semilla de la fase 3, las filas de relación de los usuarios de B llevan `empresa_id` de B de forma explícita; el valor por defecto las dejaría en la empresa 1.
- **Suite de aislamiento** (`apps/api/test/aislamiento-*.e2e-spec.ts`): con un token de A, cada ruta del módulo recibe identificadores, números, códigos y búsquedas que pertenecen a B. Espera 404 o listas sin datos de B, y verifica en la base que B no cambió.
- **Inventario de rutas**: una prueba recorre las rutas registradas en Nest y falla si una ruta nueva no tiene caso de aislamiento o una exclusión justificada (`salud`, plataforma).

Implementación de la fase 3:

- El script e2e (`scripts/pruebas-e2e.mjs`) activa el permiso de varias empresas en la base `_e2e` que recrea; el CI corre las e2e con ese mismo script.
- La empresa B la crea `sembrarEmpresaB` (`apps/api/test/aislamiento/semilla-empresa-b.ts`) al iniciar cada suite de aislamiento, y `limpiarEmpresaB` la elimina al terminar. No queda sembrada de forma permanente porque, hasta las fases 9, las rutas no filtran por empresa y sus datos aparecerían en las aserciones de las demás suites. La semilla se niega a correr si la base no termina en `_e2e` o no tiene el permiso.
- `apps/api/test/aislamiento/inventario-rutas.ts` clasifica cada ruta como caso de aislamiento (archivo de pruebas existente), pendiente de una fase (9a–9f, 12 o 13) o exclusión con motivo. Desde la fase 11c no queda ninguna ruta pendiente: las de catálogo y configuración públicos apuntan a `empresas-publicas.e2e-spec.ts`; `aislamiento-rutas.e2e-spec.ts` lo compara con las rutas registradas en Nest.
- **Modo estricto** (sección 7.4) activo en pruebas desde la fase 5.

Implementación de la fase 9a (inventario):

- **Repositorios con empresa.** `inventario.repository`, `movimientos.repository`, `alertas-stock.repository` y `reservas.repository` toman la empresa del contexto validado de la petición con `empresaExigida()`. Nunca la toman de la solicitud, y la función falla si no hay contexto.
  - Cada lectura, actualización y borrado filtra por `empresa_id`, también las búsquedas por `id` (`where: { id, empresaId }`).
  - Cada escritura lo guarda explícitamente: categorías, cuartos, ubicaciones, productos (con sus variantes y su primer precio anidados), precios, fotos y movimientos.
  - Las consultas raw lo filtran en el `WHERE` y en las uniones: conteo de categorías, bloqueo de categorías (`FOR UPDATE`), alertas y resumen de alertas, y bloqueo de variantes (`FOR UPDATE`).
  - Los métodos que reciben `tx` lo siguen usando dentro de la misma transacción.
- **Bloqueo de ubicaciones.** Pasa de `pg_advisory_xact_lock(7302, 0)` a `pg_advisory_xact_lock(7302, empresa_id)`, coordinado con las búsquedas de cuartos y cajas sin distinguir mayúsculas, que ahora son de la misma empresa. Dos empresas pueden crear a la vez el cuarto «Bodega» sin esperarse.
- **Ids de otra empresa.**
  - En la ruta responden 404, igual que un id inexistente.
  - En el cuerpo (categoría de un producto o categoría destino) responden lo mismo que un id inexistente.
  - Los códigos, nombres y cajas de otra empresa ya no chocan con las comprobaciones previas: A puede crear el código o el nombre que solo tiene B.
- **Efecto en ventas, sin cambiar su código.** `ReservasService` y `MovimientosService` bloquean variantes con la empresa del contexto. Un pedido, edición, cancelación o devolución que intente reservar o mover variantes de otra empresa no las encuentra.
- **Pruebas.**
  - `apps/api/test/aislamiento-inventario.e2e-spec.ts` tiene un caso para cada una de las 30 rutas de inventario, que el inventario de rutas ya no marca como pendientes de 9a. Con la encargada de A usa ids, códigos, nombres, cajas y búsquedas de B: rutas por id, ids en el cuerpo, listados, búsquedas por código y por categoría, alertas, resumen de alertas, movimientos, precios, fotos y ubicaciones.
  - Después de cada caso comprueba que las filas de inventario de B no cambiaron (huella de las 8 tablas).
  - Una prueba compara sus casos con las rutas que el inventario asigna al archivo.
  - Sin los cambios de los repositorios, 30 de sus 31 pruebas fallan.
- **Límites de la fase 9a.**
  - El catálogo público (`/api/catalogo/*`) sigue mostrando productos de todas las empresas hasta la fase 13.
  - Las URL y los archivos de fotos no llevan empresa hasta la fase 12.
  - Ventas, finanzas, reportes, seguridad y permisos siguen pendientes de sus fases 9.
  - Las semillas siguen escribiendo directamente con `EMPRESA_INICIAL_ID`.
- **Resultados:** e2e en modo estricto, 77 suites y 1807 pruebas en verde; unitarias de la api, 77 suites y 1109 pruebas en verde; build, lint, formato y tipos sin errores.

Implementación de la fase 9b (ventas, empaque, entregas y devoluciones):

- **Repositorios con empresa.** `ventas`, `clientes`, `empaque`, `entregas`, `devoluciones` y `facturas` (lo que usa ventas) toman la empresa del contexto validado con `empresaExigida()`. Nunca la toman de la solicitud.
  - Cada lectura, conteo, agrupación, actualización y borrado filtra por `empresa_id`, también las búsquedas por `id` (pedido, cliente, devolución, foto, factura, usuario repartidor).
  - Cada escritura lo guarda explícitamente: clientes, devoluciones, fotos de devolución y las excepciones que abre la anulación. Pedidos y facturas ya lo hacían desde la fase 7.
  - Las consultas raw lo filtran en el `WHERE` y en las uniones: clientes con pedidos, clientes de facturas, listado y búsqueda de clientes por teléfono, pedidos entregados para devolución, y los bloqueos `FOR UPDATE` de devolución, factura por pedido, factura por id y pagos de la anulación.
  - La numeración y las búsquedas privadas por número quedan como en la fase 7. Los métodos que reciben `tx` lo siguen usando.
- **Bloqueo de clientes por teléfono.** `hashtextextended('cliente-telefono:' || dígitos, empresa_id)`, coordinado con la búsqueda de clientes activos por teléfono, que ahora es de la empresa. La comprobación de que el teléfono no sea de un empleado fue global hasta la fase 6b; ahora es de la empresa.
- **Referencias en el cuerpo.**
  - Un `clienteId` de otra empresa al crear un pedido responde lo mismo que un cliente inexistente (400 «cliente no disponible»), sin error de base.
  - Una variante de otra empresa responde lo mismo que una variante inexistente (409 de stock, fase 9a).
  - Un repartidor de otra empresa en la asignación responde lo mismo que un usuario inexistente.
- **Claves de idempotencia.** `buscarPedidoPorClave` sigue global, como decidió la fase 8. El aislamiento lo da la comparación con `creado_por`.
- **Pruebas.**
  - `apps/api/test/aislamiento-ventas.e2e-spec.ts` tiene un caso para cada una de las 39 rutas de ventas, empaque, entregas y devoluciones, que el inventario de rutas ya no marca como pendientes de 9b.
  - Con la encargada, el empacador, el distribuidor y el cliente de A intenta leer, editar, cancelar, facturar, anular, empacar, asignar, iniciar, entregar y devolver pedidos de B en cada estado. Usa números de B que no existen en A, ids de B (cliente, devolución, foto) y referencias de B en el cuerpo (cliente, variante, repartidor).
  - Comprueba que no aparecen datos de B y que las filas de ventas de B no cambian (huella de 10 tablas tras cada caso).
  - Sin los cambios de los repositorios, 20 de sus 40 pruebas fallan. Las otras 20 ya estaban protegidas por las búsquedas por número de la fase 7.
  - `limpiarEmpresaB` también borra las devoluciones y sus fotos.
- **Límites de la fase 9b.**
  - Los avisos en tiempo real y las notificaciones push (fase 9f) y las URL de fotos de devolución (fase 12) siguen sin empresa.
  - Finanzas, cobros, excepciones (9c) y reportes (9d) siguen pendientes.
  - La búsqueda del usuario que registra un pedido o una acción no se toca: viene del token validado, cuyo usuario es de la empresa del contexto (fase 4).
- **Ajuste de compatibilidad.** `excepciones-pago.e2e-spec.ts` llama a `FacturasRepository.abrirExcepciones` fuera de una petición. Ahora lo hace dentro del contexto de la empresa 1 (`ejecutarConContexto` y `fijarSesionEnContexto`).
- **Resultados:** e2e en modo estricto, 78 suites y 1847 pruebas en verde; unitarias de la api, 77 suites y 1109 pruebas en verde; build, lint, formato y tipos sin errores.

Implementación de la fase 9c (finanzas, cobros y excepciones):

- **Repositorios con empresa.** `finanzas.repository` y `excepciones.repository` toman la empresa del contexto validado con `empresaExigida()`. Nunca la toman de la solicitud.
  - Lecturas por id y por número, listados, conteos, agregaciones (`groupBy`, `aggregate`) y actualizaciones filtran por `empresa_id`: facturas por cobrar y completadas, historial de cobros, búsqueda de clientes, pagos pendientes, estado de cuotas, factura de un pago, confirmación, saldo, detalle de excepción, usuario elegible y actualización de la excepción.
  - Los bloqueos `FOR UPDATE` también: factura por id, pago por id, excepción y factura cobrable por número.
  - La consulta raw de antigüedad promedio y la búsqueda de clientes por nombre o teléfono filtran en el `WHERE` y en las uniones.
  - Pagos, eventos y reembolsos guardan la empresa explícitamente. Así se corrige el caso de la fase 8: un pago registrado por un distribuidor de otra empresa en su propia factura ya no falla con 500, sino que queda en su empresa.
- **Claves de idempotencia.** `buscarPagoPorClave` y `buscarEventoPorClave`, con sus bloqueos, siguen globales como decidió la fase 8. El aislamiento lo da la comparación con `recibido_por` y `registrado_por`.
- **Respuestas con datos de otra empresa.**
  - Una factura de otra empresa responde 404 al consultar su cobro y al registrar un pago, igual que una inexistente. También un pago de otra empresa al confirmarlo y una excepción de otra empresa al consultarla o aplicarle una acción.
  - Un usuario de otra empresa como receptor de una entrega a bodega responde igual que un usuario inexistente.
- **Pruebas.**
  - `apps/api/test/aislamiento-finanzas.e2e-spec.ts` tiene un caso para cada una de las 8 rutas de finanzas y excepciones, que el inventario de rutas ya no marca como pendientes de 9c.
  - Con la encargada y el distribuidor de A usa facturas, pagos, transferencias y excepciones de B, con números que no existen en A, y un receptor de B en el cuerpo de una acción.
  - Comprueba que no aparecen datos de B y que sus filas de finanzas no cambian (huella de 8 tablas tras cada caso).
  - Una prueba aparte confirma que el distribuidor de B registra el pago de su factura con respuesta 201 y `empresa_id` de B.
  - Sin los cambios de los repositorios, 7 de sus 10 pruebas fallan.
  - `limpiarEmpresaB` borra también las excepciones de B con `borrarExcepcionesDeFacturas`. Esa función desactiva los triggers de inmutabilidad solo dentro de su transacción de prueba, para borrar únicamente las filas de esas facturas en vez de vaciar las tablas.
- **Límites de la fase 9c.**
  - Los reportes agregados (cartera, ventas, productos, utilidad) siguen pendientes de la fase 9d.
  - Los permisos y la búsqueda de usuarios para elegir custodios en la interfaz siguen en la fase 9e.
- **Resultados:** e2e en modo estricto, 79 suites y 1857 pruebas en verde; unitarias de la api, 77 suites y 1109 pruebas en verde; build, lint, formato y tipos sin errores.

Implementación de la fase 9d (reportes agregados):

- **Consultas raw con empresa.** Las cinco consultas de `reportes.repository` filtran por la empresa del contexto validado (`empresaExigida()`). Nunca la toman de la solicitud.
  - Ventas por día: `facturas.empresa_id`.
  - Ventas entregadas y costo por día: `pedidos.empresa_id`, con uniones a facturas y detalles de la misma empresa.
  - Créditos aprobados por día: `devoluciones.empresa_id`, con uniones a detalles, pedidos y facturas de la misma empresa.
  - Cartera por tramo: `facturas.empresa_id`.
  - Productos entregados: `pedidos.empresa_id`, con uniones a facturas, detalles, variantes y productos de la misma empresa.

  Los filtros, cálculos, el orden, el límite y la forma de respuesta no cambian.
- **Pruebas.**
  - `apps/api/test/aislamiento-reportes.e2e-spec.ts` tiene un caso para cada una de las 4 rutas de reportes, que el inventario de rutas ya no marca como pendientes de 9d.
  - Con el dueño de A toma una línea base de cada reporte en el rango de hoy. Después agrega a B un pedido entregado y facturado del mismo día, con montos identificables, cartera vencida y un crédito aprobado, y vuelve a consultar.
  - Cada reporte debe ser idéntico a su línea base y no contener marcas, montos ni códigos de B. Los datos de A y de B no deben cambiar (huella de 8 tablas por empresa).
  - Sin los cambios del repositorio, los 4 casos fallan.
- **Límites de la fase 9d.** Solo cambian estos reportes. Seguridad, usuarios y permisos (9e), y notificaciones y tiempo real (9f) siguen pendientes.
- **Resultados:** e2e en modo estricto, 80 suites y 1863 pruebas en verde; unitarias de la api, 77 suites y 1109 pruebas en verde; build, lint, formato y tipos sin errores.

Implementación de la fase 9f (push, tiempo real y límites):

- **Productores y consumidores.**
  - El único productor de eventos y avisos push es `AvisosPedidosService` (`ventas/avisos`). Lo llaman la creación, edición y cancelación de pedidos, la facturación y la anulación.
  - Los consumidores son el canal SSE `GET /api/tiempo-real/eventos` (`TiempoRealService`) y el envío push (`PushService`).
  - La empresa sale del contexto validado (`empresaExigida()`) al publicar, y del usuario autenticado al conectar. Nunca de encabezados, consulta o cuerpo enviados por el cliente.
- **Eventos de tiempo real.**
  - `CambioPedidos` lleva `empresaId`. Cada conexión solo recibe cambios de la empresa de su sesión, además de su filtro por permiso o creador.
  - La revalidación periódica cierra el canal si la sesión ya no es de esa empresa.
  - Un `X-Empresa-Id` o un `empresaId` en la consulta no cambian lo que recibe la conexión.
- **Suscripciones push.**
  - `DestinatariosPush` lleva la empresa. Los candidatos, sus suscripciones y la limpieza de suscripciones expiradas se buscan en esa empresa.
  - Registrar una suscripción la guarda con la empresa del usuario, según las llaves de la fase 6c.
  - El endpoint sigue siendo único global. Si ya pertenece a otra empresa, el registro responde 409 (`MENSAJE_SUSCRIPCION_AJENA`) y no modifica ni revela la fila ajena: el `upsert` exige la misma empresa y la transacción comprueba a quién quedó el endpoint.
  - Borrar una suscripción solo afecta filas de la empresa y el usuario de la sesión.
- **Límites de peticiones.**
  - Los contadores por usuario de pedidos (cliente y empleado) usan la clave `empresa:<id>|usuario:<id>`, con la empresa de la sesión validada.
  - Se conservan globales, por IP o por IP y teléfono, los límites que protegen recursos compartidos o rutas públicas: el general, los intentos de inicio de sesión, los fallos por IP, las altas por IP y el público del catálogo. Desde la fase 6b el teléfono es por empresa, pero el contador de intentos de inicio de sesión sigue con la clave `IP|teléfono`, compartida entre empresas (sección 6.1).
- **Pruebas.**
  - `apps/api/test/aislamiento-notificaciones.e2e-spec.ts` cubre las 3 rutas de push y tiempo real, que el inventario de rutas ya no marca como pendientes de 9f. Usa sesiones de A y B y un proveedor push simulado.
  - Suscripciones: se guardan con la empresa del usuario aunque el cliente declare otra (encabezado, consulta o `empresaId` en el cuerpo, que responde 400). A no puede tomar ni borrar la suscripción de B, ni B la de A.
  - Notificaciones: un pedido de B solo notifica el dispositivo de B, y uno de A solo el de A.
  - Tiempo real: con conexiones simultáneas de A, de B y de A declarando la empresa B, cada una recibe solo los cambios de su empresa.
  - Límites: con un límite de 2 pedidos por hora, el tercer pedido del cliente de B responde 429 aunque declare la empresa A, y el cliente de A no queda bloqueado.
  - Sin los cambios fallan 5 de sus 7 pruebas. La de límites también pasa sin ellos, porque los ids de usuario ya son únicos entre empresas; la clave con empresa lo vuelve explícito.
  - `src/comun/limites/pedidos-por-cliente.spec.ts` comprueba la clave con empresa, que ignora una empresa declarada por el cliente y que los contadores no se comparten. Las specs de avisos, push y tiempo real cubren la empresa en eventos y destinatarios, y que sin contexto no se publica.
- **Límites de la fase 9f.**
  - Los contadores siguen en memoria por proceso (sección «Limitaciones conocidas» de `CLAUDE.md`).
  - Seguridad, usuarios y permisos quedaron para la fase 9e (implementada a continuación).
- **Resultados:** e2e en modo estricto, 81 suites y 1870 pruebas en verde; unitarias de la api, 78 suites y 1116 pruebas en verde; build, lint, formato y tipos sin errores.
Implementación de la fase 9e (seguridad, usuarios y permisos):

- **Empresa de la petición.** `seguridad.repository` y `permisos.repository` toman la empresa de `empresaExigida()`, nunca del cliente. Un `empresaId` en el cuerpo responde 400 por la lista blanca de los DTO.
- **Usuarios.**
  - El listado, la búsqueda por nombre o teléfono, el filtro por rol y la consulta por id solo ven usuarios de la empresa. Lo mismo vale para el bloqueo `FOR UPDATE` del perfil, los cambios, el restablecimiento de contraseña y la búsqueda de la empresa de un usuario antes de bloquear a los dueños.
  - Un id de otra empresa responde 404 «El usuario no existe», igual que uno inexistente, sin datos ni efectos sobre esa empresa. Como `buscarEmpresaDeUsuario` ya no encuentra a un usuario ajeno, tampoco se toma el bloqueo de dueños de otra empresa.
  - Crear un usuario (y el cliente de un usuario cliente) guarda la empresa de la sesión de forma explícita. Cambiar el teléfono del perfil actualiza solo los clientes de la empresa.
- **Teléfono y correo.** Siguen con unicidad global (D1, opción 1: la fase 6b va con la 13 o después, sección 5.4). Las comprobaciones previas buscan en la empresa. Un teléfono o correo de otra empresa llega a la restricción única y se traduce en el mismo 409 («El teléfono ya está registrado» o «El correo ya está registrado»), sin datos del otro usuario. Ese 409 revela que el valor existe en alguna empresa; es inherente a la unicidad global. **Desde la fase 6b** ya no hay 409 entre empresas: A puede usar el teléfono o el correo de B, y solo el duplicado dentro de la misma empresa responde 409.
- **Permisos e historial.** La consulta de permisos efectivos, el historial y su conteo, el bloqueo del usuario y las lecturas y borrados de ajustes filtran por la empresa. Los ajustes (`upsert`) y las entradas de historial (individuales y en lote, también la limpieza al cambiar de rol) se escriben con la empresa de la sesión. Como el usuario se bloqueó antes en esa misma empresa, esa es también la empresa del usuario, como exigen las llaves de la fase 6c. La validación de sesión une `usuario_permisos` solo con la empresa del usuario.
- **Sin cambios.**
  - Inicio de sesión y registro (fase 13).
  - El conteo del último dueño activo por empresa y su bloqueo (fase 8).
  - El conteo y el bloqueo del último desarrollador, que siguen globales.
- **Pruebas.**
  - `apps/api/test/aislamiento-seguridad.e2e-spec.ts` cubre las 12 rutas de seguridad, usuarios, permisos y perfil que el inventario marcaba como pendientes de 9e. Usa sesiones de A (dueño y desarrollador) y de B (encargada).
  - Usuarios: el listado de A, también buscando nombres y teléfonos de B, no incluye a B, y el de B solo incluye a B. Consultar, cambiar, desactivar al dueño de B o cambiar la contraseña de un usuario de B responde 404 y deja B sin cambios (huella de `usuarios`, `usuario_permisos`, `usuario_permisos_historial` y `clientes`). Un usuario nuevo queda en la empresa de la sesión, una empresa en el cuerpo responde 400, y el teléfono o el correo de B responden 409 sin datos de B.
  - Permisos: consultar, cambiar o restablecer los permisos de un usuario de B responde 404 sin crear ni borrar ajustes ni historial. Los ajustes y el historial de A, incluida la limpieza por cambio de rol, quedan con la empresa de A.
  - Perfil: cada sesión ve su perfil, el teléfono o el correo de B responden 409, y cambiar la contraseña solo afecta al usuario de la sesión. Desde D253 ese último caso está en `cambio-contrasena.e2e-spec.ts`, porque la ruta exige la sesión central.
  - Sin los cambios fallan 10 de sus 19 pruebas.
- **Cambio posterior.** Las fases 25 y 27 (roles por empresa, sección 5.5) reemplazan la asignación por enum y retiran los ajustes por usuario que administra el desarrollador (D14). Los filtros por empresa de 9e se conservan en usuarios y en el historial de permisos, que queda como registro de solo lectura.
- **Límites de la fase 9e.**
  - `usuarios` y sus tablas de relación aún no tenían RLS. Desde la fase 11c (sección 7.1) el aislamiento también lo impone la base.
  - El conteo global de desarrolladores leía todas las empresas. La fase 11c lo resolvió con la función acotada `contar_desarrolladores_activos()` (sección 7.1).
- **Resultados:** e2e en modo estricto, 86 suites y 2026 pruebas en verde; unitarias de la api, 79 suites y 1179 pruebas en verde; build, lint, formato y tipos sin errores.

- **Pruebas a nivel de base** tras activar RLS: con `almacenity_app` y contexto de A, un `SELECT` directo sobre cada tabla de empresa no devuelve filas de B; sin contexto, devuelve cero filas.

## 13. Fases

Cada fase es un commit independiente, deja las pruebas en verde y no cambia el comportamiento para la bodega actual salvo donde se indica.

| Fase | Alcance | Depende de | Commit sugerido |
|---|---|---|---|
| 0 | Este documento | — | `docs: add multi-tenant architecture design` |
| 1 | Tabla `empresas` con la fila de la bodega y restricción de una sola empresa fuera de pruebas. Con D8, la bodega es una empresa interna con identificador estable; marcarla como no facturable y fuera de los límites comerciales corresponde a las fases 15 y 18 | D2, D8 | `feat(db): add companies table with current warehouse` |
| 2a | `empresa_id NOT NULL DEFAULT` en las 20 tablas de negocio (sección 4.1), con índices `(empresa_id, …)` | 1 | `feat(db): add company id to business tables` |
| 2b | `empresa_id NOT NULL DEFAULT` en `usuarios`, `usuario_permisos`, `usuario_permisos_historial` y `suscripciones_push`, con índices; sin cambiar la unicidad de teléfono y correo | 1, D1a | `feat(db): add company id to user relation tables` |
| 3 | Semilla e2e de dos empresas con valores distintos en todo campo de unicidad global (sección 12), y esqueleto de la suite de aislamiento con el inventario de rutas | 2a, 2b | `test(api): seed two companies for isolation tests` |
| 4 | Contexto de empresa por petición y `empresaId` en el token, con `sub` igual a `usuarios.id`; el inicio de sesión sigue buscando por teléfono global; los tokens sin empresa se aceptaban solo como de la bodega actual hasta su vencimiento (retirado en la fase 14, sección 6.2) | 2b | `feat(auth): carry company context in requests` |
| 5 | Métodos explícitos `enEmpresa`, `enEmpresaPorLotes`, `conTransaccion` y `fueraDeEmpresa` con `set_config` local, regla de ESLint contra consultas directas, modo estricto en pruebas y medición de costo (sección 7.4, D11) | 4, D11 | `feat(api): set company context on every database call` |
| 6 | Únicos y llaves foráneas compuestas por empresa en las tablas de negocio, incluida `ubicaciones_cuarto_fkey`; pruebas de colisiones de códigos y nombres. Excluye teléfono, correo y todas las llaves hacia `usuarios` (fases 6c, 6d y 16) | 2a, 3 | `refactor(db): scope unique keys and foreign keys by company` |
| 6b | (D1, opción 1, aprobada) Teléfono y correo únicos por empresa; inicio de sesión y registro buscan en la empresa resuelta por la URL; pruebas de colisiones de credenciales. Implementada con la segunda parte de la fase 13 (sección 6.1). Reemplazada por D44 y D45: se revierte en la fase 28 | 2b, 3, 13, D1 | `refactor(auth): scope user credentials by company` |
| 6c | Clave única `(empresa_id, id)` en `usuarios`; llaves compuestas `(empresa_id, usuario_id)` en `usuario_permisos`, `usuario_permisos_historial` y `suscripciones_push`, con sus índices; protección de `usuarios.empresa_id` contra cambios; pruebas de referencias cruzadas. Excluye las llaves de autor (fase 16) | 2b, 3 | `refactor(db): bind user relation rows to their company` |
| 6d | Llaves compuestas `(empresa_id, columna) → usuarios(empresa_id, id)` en las 22 columnas de negocio de la sección 4.4, con sus índices; pruebas de referencias cruzadas | 2a, 3, 6c | `refactor(db): bind business user references to their company` |
| 7 | Numeración de pedidos y facturas por empresa; pruebas de números repetidos entre empresas. Adelanta de 9b y 9c solo las búsquedas y bloqueos privados por número (sección 8) | 6 | `refactor(sales): number orders and invoices per company` |
| 8 | Bloqueos asesores con la empresa en la clave (inventario en la sección 8). Adelanta de 9e el conteo del último dueño activo por empresa | 5 | `refactor(api): scope advisory locks by company` |
| 9a | Inventario: consultas y raw con empresa; casos de aislamiento (implementada, sección 12) | 5, 6, 6d | `refactor(inventory): scope data access by company` |
| 9b | Ventas, empaque, entregas y devoluciones (implementada, sección 12) | 5, 6d, 7 | `refactor(sales): scope data access by company` |
| 9c | Finanzas, cobros y excepciones (implementada, sección 12) | 5, 6d, 7 | `refactor(finance): scope data access by company` |
| 9d | Reportes (implementada, sección 12) | 9c | `refactor(reports): scope reports by company` |
| 9e | Seguridad, usuarios y permisos, incluido el último dueño activo por empresa; alta de usuarios y contraseñas por empresa (D1, opción 1); los permisos y su historial se escriben con la empresa del usuario (implementada, sección 12) | 2b, 5, 6c, 8, D1 | `refactor(auth): scope users and permissions by company` |
| 9f | Push, tiempo real y límites de peticiones; las suscripciones se guardan con la empresa del usuario (implementada, sección 12) | 4, 6c | `refactor(api): scope notifications and events by company` |
| 10 | Roles de base (`migraciones`, `app`) en Docker, CI, e2e y Prisma (implementada, sección 7.2) | 5 | `chore(db): separate migration and application roles` |
| 11a–11b | RLS con `FORCE` por grupo de tablas de negocio (inventario; ventas y finanzas), cada grupo después de su fase 9. 11a (inventario) y 11b (ventas y finanzas) implementadas, sección 7.1 | 6d, 9a–9d, 10 | `feat(db): enforce row level security on inventory tables` (y uno por grupo) |
| 11c | RLS con `FORCE` en las 3 tablas de relación con usuarios (`usuarios`, `usuario_permisos_historial` y `suscripciones_push`; `usuario_permisos` se retiró en la fase 27). El conteo global de desarrolladores usa la función acotada `contar_desarrolladores_activos()`. Implementada (sección 7.1) | 6c, 9e, 9f, 10 | `feat(db): enforce row level security on user relation tables` |
| 12 | Archivos por empresa: prefijo, copia de los existentes, URLs y fotos privadas con URL firmada (implementada, sección 9.1 a 9.3) | 9a, 9b | `feat(storage): isolate files per company` |
| 13 | Rutas públicas por empresa (API y web), resueltas por subdominio (D2): catálogo, configuración, registro e inicio de sesión; el subdominio se busca en `empresas` y nunca se usa como autorización. Implementadas en la API la configuración y el catálogo (primera parte) y el registro y el inicio de sesión con la fase 6b (segunda parte), sección 6.1. Con D43 y D50, el registro y el inicio de sesión salen del subdominio en la fase 28 | 9a, 9e, D2 | `feat(catalog): resolve public routes by company` |
| 14 | Retirar el `DEFAULT` de `empresa_id` y la aceptación de tokens sin empresa. Primera parte implementada: las rutas privadas rechazan los tokens sin `empresaId` válido (sección 6.2). Segunda parte implementada por lotes (sección 11): 1 (tablas de relación con usuarios), 2 (inventario), 3 (ventas), 4 (finanzas) y 5 (devoluciones). Fase completa | 9, 11, 13 | `refactor(db): require explicit company id` |
| 15 | Plataforma: operadores, alta, suspensión y reactivación de empresas, guard de estado con el modo de solo lectura de D5 (catálogo visible sin compra); marca de empresa interna no facturable para la bodega (D8); retirar la restricción de una sola empresa. Diseño y subfases 15a a 15k en la sección 10.1 (D16 a D42); sin acceso de soporte ni acceso del operador a datos de negocio | 14, D5, D8, D16–D42 | `feat(platform): manage companies and their status` |
| 16 | Acceso de soporte auditado y separación del rol `desarrollador` (con los roles por empresa, también el alta de desarrolladores desde la plataforma, sección 5.5; con D6, la clase `desarrollador` conserva sus privilegios solo dentro de su empresa y el acceso a otras empresas queda para operadores de plataforma con `accesos_soporte`: temporal, vinculado a un caso, de solo lectura por defecto, aprobado por el dueño, con escrituras aprobadas aparte y acceso de emergencia auditado; definir la duración de las sesiones antes de implementarla); llaves de autor también en `rol_permisos.asignado_por` y `roles_historial`, con columna hacia `operadores_plataforma` para los autores de plataforma | 15, D6 | `feat(platform): add audited support access` |
| 17 | Semillas de demo por empresa: una empresa de demostración separada, con datos sintéticos restablecibles (D8) | 15, D8 | `chore(db): seed demo data per company` |
| 18 | (Implementada sin planes cargados ni migraciones aplicadas; faltan nombres, precios y límites: secciones 10.3 a 10.6) Planes y suscripciones (modelo y estados): dos planes mensuales en COP con límites de usuarios, productos activos y almacenamiento de fotos, sin cobro por pedido; cobros iniciales registrados a mano; la bodega interna queda fuera (D4, D8) | 15, D4, D8, D254 a D259, D263 a D268, D271, D273 a D277, D279, D280, D282 | `feat(billing): add plans and subscriptions` |
| 19 | (Fuera de alcance hasta validar la recurrencia con cobros manuales y clientes piloto, D260, D272 y D283) Pasarela, webhooks idempotentes y fallos de pago; se implementa después de validar la recurrencia con los cobros manuales (D4) | 18, D4 | `feat(billing): integrate recurring payments` |
| 20 | (Implementada sin migraciones aplicadas; los avisos no salen hasta tener proveedor de correo: secciones 10.4 a 10.6) Tareas programadas: vencimientos, gracia de 7 días y suspensión por impago, distinta de la cancelación (D5) | 18, D5, D260 a D262, D268 a D270, D273, D274, D278, D279, D281 | `feat(billing): schedule subscription lifecycle` |
| 21 | Exportación y cierre de datos al cancelar: CSV, JSON completo y ZIP de fotos con manifiesto; período de descarga y política de eliminación sin borrar datos con conservación legal; fijar los plazos con revisión legal y operativa antes de implementarla (D7, D9) | 15, D7, D9 | `feat(platform): export and close company data` |
| 23 | (Sección 5.5) Ámbito de cada permiso del catálogo (`plataforma`, `dueno`, `cliente`, `negocio`), junto a `exclusivoDe` hasta la fase 25, y permiso nuevo `roles.administrar` (sección 5.7); verificación previa de la migración, de solo lectura y ejecutable sobre una copia de la base (sección 5.6); sin cambio de comportamiento. Implementada | 9e, D12–D15 | `refactor(auth): classify permissions by scope` |
| 24 | Tablas `roles`, `rol_permisos` y `roles_historial` con RLS y `FORCE`; `usuarios.clase` y `usuarios.rol_id` con su llave compuesta, su `CHECK` y los triggers de la clase `desarrollador` y de los roles protegidos; roles por defecto en cada empresa, roles derivados de los ajustes (D14) y relleno de los usuarios, detenido si la verificación previa encuentra casos. Implementada (sección 5.8); adelanta el 403 al asignar o retirar la clase `desarrollador` desde la API | 6c, 10, 23 | `feat(db): add company roles` |
| 25 | API: permisos efectivos desde el rol de la empresa, administración de roles por el dueño con las reglas de Dueño y Cliente (D12, D13) y validación por ámbito con `permisoAsignableAClase` en lugar de `exclusivoDe` (sección 5.7), `rolId` al crear y editar usuarios, `usuarios.gestionar` y `roles.administrar` reservados al dueño (D15), retiro de las rutas de ajustes por usuario (D14), desarrollador fuera de la API de la empresa; suite `aislamiento-roles` y actualización de `aislamiento-seguridad`; antes de cambiar la fuente de los permisos, volver a derivar los roles de los ajustes hechos después de la fase 24, con la misma verificación; retirar el trigger de transición `usuarios_clase_desde_rol`. Implementada (sección 5.9) | 24 | `feat(auth): manage roles per company` |
| 26 | Web: administración de roles y selector de rol en usuarios; retiro de la pantalla de ajustes por usuario; secciones por permiso y por clase en vez de `soloRol`. Implementada (sección 5.10) | 25 | `feat(web): manage company roles` |
| 27 | Contracción: retirar `usuarios.rol`, la tabla `usuario_permisos` (D14; `usuario_permisos_historial` se conserva como registro de solo lectura), el campo `exclusivoDe` del catálogo y `rol` del token. Implementada (sección 5.11) | 26 | `refactor(db): drop fixed user roles` |
| 22 | (Histórica: evolución no planificada mientras rigió D1, opción 1) identidades globales con membresías. Crea una identidad por cada usuario actual y la enlaza. Reemplazada por la fase 28 | 2b, 9e, 13, D1 | `feat(auth): add global identities with company memberships` |
| 28 | (Replanificada por D134 y D147. Entregas 1 a 10 implementadas y probadas en una base desechable; D284 a D303, implementadas sin probar; nada desplegado ni migrado en un entorno real; la entrega 9 y el acceso por teléfono, retirados por D296: sección 5.12 y secciones 8.1 a 8.41 de `autenticacion-centralizada.md`) *Plan vigente (D134, D147): migración al modelo de cuentas por empresa, sin 28a, sin identidades globales y sin fusiones por teléfono; cuentas, relaciones, pedidos e historial siguen en su empresa; despliegue reversible por etapas con copia de seguridad restaurable, ensayo en entorno aislado con datos ficticios, migración por empresa, comprobación de conteos y relaciones, registro de resultados y reversión; los casos ambiguos se bloquean para revisión. Orden recomendado de implementación en `autenticacion-centralizada.md`, sección 8. El alcance que sigue, con los pasos 28a a 28g, es el diseño histórico de D43 a D96 y no está vigente (`autenticacion-centralizada.md`, sección 6).* Autenticación centralizada según D43 a D96: dominios (`almacenity.com`, `app.almacenity.com` y subdominios solo públicos, con nombres reservados); cuentas globales con nombre global, teléfono obligatorio, único, en E.164 y verificado, y correo opcional, único y verificado; Argon2id con rehash de bcrypt; recuperación sin revelar cuentas y comprobación de identidad sin el número; Google para vincular o crear cuentas, con onboarding; membresías laborales por invitación aceptada, con el dueño sin poder modificar credenciales y con teléfono y correo enmascarados; perfil de cliente por empresa, separado de la membresía laboral, y registros de contacto sin cuenta; compra desde la tienda con traspaso, pedido en el dominio central y código de resultado; autorización de promociones por empresa y canal; selección de empresa y empresa activa por navegador; sesión en el servidor con cookie, duración, inactividad, máximo de cinco sesiones y revocación; límites en PostgreSQL; vigencias de códigos, traspasos e invitaciones; proveedores de SMS y correo intercambiables; migración de cuentas heredadas sin fusión automática; y retiro de 6b, de la resolución por subdominio del inicio de sesión y el registro y de 15f. La invitación del primer dueño conserva sus 24 horas (D17) como excepción a las 72 horas de las demás invitaciones de empleados (D83, D85). Pasos 28a a 28g y pendientes en `autenticacion-centralizada.md` (secciones 6 y 7) | 15, 27, D43–D153 | `feat(auth): centralize sign-in with company memberships` (y uno por paso) |

## 14. Decisiones

D1a está confirmada por el dueño, y D1 a D308 están aprobadas. D43 a D96 (autenticación centralizada con identidad global, que no se implementó como tal) reemplazan D1 y D3 y la parte de D2 que usa el subdominio para el inicio de sesión, el registro y las rutas privadas. D97 a D253 y D284 a D303 reemplazan a su vez las decisiones de D43 a D96 que las contradicen; cada fila lo indica al principio. El «sin implementar» de las filas D43 a D153 es el estado con que se aprobaron; el actual está en la sección 7.5 de `autenticacion-centralizada.md` y en sus secciones 8.1 a 8.41. La nota de terminología del principio del documento (D118) se aplica a todas las filas: «dueño» como rol o clase designa al hoy llamado Administrador. Las filas reemplazadas se conservan como **diseño histórico reemplazado**. Algunas dejan detalles para definir antes de su fase, sin cambiar la decisión:

- la duración de las sesiones de soporte (D6, antes de la fase 16);
- los nombres, los precios, los límites numéricos, los impuestos y el periodo de prueba de los planes (D4, con pilotos); hasta aprobarlos no hay planes ni límites activos (D259);
- los plazos de descarga y retención (D7, con revisión legal y operativa antes de la fase 21);
- la revisión jurídica de los términos, la política de privacidad y el acuerdo de tratamiento (D9, antes de vender);
- los objetivos de recuperación (D10, después de medirlos);
- el valor del límite por IP y el almacén compartido de los límites de plataforma (D28, antes de producción);
- la integración real de envío del correo de verificación de operadores (D31, antes de producción);
- las decisiones de la autenticación con entrada central que siguen abiertas, listadas en la sección 8 de `preparacion-produccion.md`;
- los umbrales por IP y por identificador, la vigencia del código de resultado de la compra y los países y proveedores de SMS y correo de las cuentas (D73, D80, D84, antes de producción), listados en `autenticacion-centralizada.md`, sección 7.3.

D15 no tiene detalles abiertos. La discrepancia de implementación por la que la API permitía al desarrollador administrar usuarios y roles ya se corrigió (sección 5.10).

| ID | Decisión | Afecta |
|---|---|---|
| D1a | ¿`usuarios` representa siempre a una persona dentro de una empresa, también si después existe una identidad global separada? **Confirmada por el dueño: sí.** | Fase 2b y, por ella, las fases 3 y 4 |
| D1 | *Diseño histórico reemplazado por D44 y D47, que a su vez quedaron reemplazadas por D97: las cuentas y credenciales vuelven a ser propias de cada empresa, con correo verificado y entrada central.* ¿Una persona entra a varias empresas con una sola cuenta (identidad global) o con cuentas separadas? **Aprobada: opción 1, cuentas separadas por empresa**, con credenciales distintas en cada una; la identidad global queda como posible evolución futura (sección 5.3) | Unicidad de teléfono y correo, gestión de cuentas e inicio de sesión: fases 6b y 9e; la fase 22 queda sin planificar |
| D2 | *Parcialmente reemplazada por D43 y D50: el subdominio queda solo para las páginas públicas y ya no se compara con la sesión del panel.* ¿Empresa por subdominio o por ruta? ¿Se admiten dominios propios? **Aprobada: un subdominio por empresa bajo un dominio de Almacenity; los dominios propios se posponen.** El subdominio se resuelve contra `empresas` y tiene que coincidir con la empresa del token; el `Host`, un encabezado del cliente o un `empresaId` del cuerpo nunca autorizan (sección 6.1) | Rutas públicas, PWA, certificados, fases 1 y 13 |
| D3 | *Diseño histórico reemplazado por D44 y D47: un cliente usa una sola cuenta con una membresía de cliente en cada empresa; perfiles e historiales siguen siendo de cada empresa. D97 y D102 reemplazaron después D44 y D47: la cuenta del cliente pertenece a la empresa de la tienda.* ¿Puede un cliente final (tienda) comprar a varias empresas con la misma cuenta? **Aprobada: cuentas separadas por empresa, en coherencia con D1.** No se unifican cuentas, perfiles ni historiales; una identidad global queda como evolución futura explícita (fase 22) | Registro público; una cuenta compartida exigiría la evolución de la fase 22 |
| D4 | Planes: precio, moneda, límites, periodo de prueba y pasarela. **Aprobada: dos planes simples en COP con cobro mensual y límites por usuarios, productos activos y almacenamiento de fotos, sin cobro por pedido.** Precios validados con pilotos y entrevistas; primeros cobros manuales y pasarela automatizada después de validar la recurrencia. Los precios, los límites numéricos y el periodo de prueba no están fijados (sección 10) | Fases 18 y 19 |
| D5 | Qué hace una empresa suspendida (solo lectura o bloqueo total), si su catálogo sigue público y cuántos días de gracia hay. **Aprobada: 7 días de gracia por falta de pago; durante la suspensión se bloquean las escrituras y los pedidos nuevos, el dueño entra en solo lectura, actualiza la facturación y exporta sus datos, y el catálogo público sigue visible sin compra.** La suspensión por impago es distinta de la cancelación (secciones 6.1, 6.2 y 10) | Guard de estado, fases 15 y 20 |
| D6 | ¿El soporte puede ver datos de una empresa o cambiar permisos? ¿Con autorización del dueño, por cuánto tiempo y cómo queda registrado? **Aprobada: los privilegios del desarrollador dentro de su empresa se separan del acceso a otras empresas.** El soporte tiene acceso temporal, vinculado a un caso, de solo lectura por defecto y aprobado por el dueño; las escrituras requieren aprobación explícita; se registra quién accedió, a qué empresa, por qué, cuándo y qué hizo; hay acceso de emergencia auditado con notificación posterior. La duración de las sesiones se define antes de la fase 16 (sección 10) | Fase 16, rol de plataforma, llaves de `asignado_por` y `realizado_por` (sección 4.4) y de `rol_permisos.asignado_por` |
| D7 | Retención y formato de exportación de los datos de una empresa que cancela. **Aprobada: tablas y reportes en CSV, estructura completa en JSON y fotos en ZIP, con manifiesto y fecha de generación; período de descarga y política publicada de eliminación y de vencimiento de respaldos; sin borrar automáticamente datos sujetos a conservación legal.** Los plazos se definen con revisión legal y operativa antes de la fase 21 (sección 10) | Fase 21 |
| D8 | Nombre e identificador público de la bodega actual; si será cliente de pago, empresa interna o demo. **Aprobada: la bodega actual es una empresa interna protegida, no facturable y fuera de los límites comerciales, con un identificador interno estable separado del nombre visible; la demostración es una empresa separada con datos sintéticos restablecibles** (sección 11) | Fases 1, 15, 17 y 18 |
| D9 | *Precisada por D140: revisión jurídica para Colombia antes de producción.* Responsabilidad sobre datos personales entre la plataforma y cada empresa (Ley 1581) y términos de servicio. **Aprobada como punto de partida:** la empresa cliente decide los fines del tratamiento de los datos de sus clientes y empleados, y Almacenity los procesa bajo sus instrucciones para prestar el servicio; Almacenity es responsable de los datos de sus propias cuentas, facturación, soporte y seguridad. No es un dictamen legal: los términos, la política de privacidad y el acuerdo de tratamiento se revisan con asesoría jurídica colombiana antes de vender (sección 10) | Registro, soporte, cancelación, fase 21 |
| D10 | ¿Se ofrece restaurar una sola empresa? ¿En qué plazo? **Aprobada: la recuperación se diseña por empresa, sin anunciar un plazo garantizado hasta probar el procedimiento.** En la base compartida puede requerir restaurar una copia en un entorno aislado y extraer selectivamente la empresa; la primera versión usa un procedimiento operativo probado y los objetivos se publican después de medirlos (secciones 3 y 10) | Procedimiento de respaldos |
| D12 | *Terminología (D118): el rol «Dueño» pasa a llamarse «Administrador» (Administrador de la empresa) como nombre visible; su clase sigue siendo `dueno`.* Rol «Dueño». **Aprobada:** no se puede eliminar; se puede renombrar y su clase sigue siendo `dueno`; sus permisos de negocio se pueden editar, pero conserva siempre `usuarios.gestionar` y `roles.administrar`; un permiso nuevo de negocio del catálogo se le agrega en la migración que lo introduce y después lo puede quitar | Fases 23, 24 y 25, y toda migración futura del catálogo |
| D13 | Rol «Cliente». **Aprobada:** uno solo y protegido por empresa; se puede cambiar su nombre, pero no su clase ni sus permisos, que son exactamente `mis_pedidos.*`; el registro público lo asigna de forma inequívoca | Fases 13, 24 y 25 |
| D14 | Ajustes por usuario (`usuario_permisos`). **Aprobada:** se retiran; la migración preserva los permisos efectivos actuales con roles derivados cuando una combinación de rol y ajustes lo requiere (sección 5.5, pasos 4 y 5) | Fases 24, 25 y 27 |
| D15 | *Reemplazada en parte por D106: la gestión de cuentas de trabajadores, el inicio de sus restablecimientos y los perfiles de clientes pueden delegarse en un rol Administrador de tienda, que no asigna roles (D113); la administración de roles y permisos sigue reservada al Administrador de la empresa (D105). Terminología: «dueños» corresponde al rol hoy llamado Administrador.* Permisos reservados. **Aprobada:** los dueños pueden asignar `reportes.ver`, `auditoria.ver` y `costos.ver` a roles de empleados; administrar usuarios y roles queda reservado a dueños, `mis_pedidos.*` a clientes y los permisos de plataforma al desarrollador | Fases 23 y 25 |
| D16 | Funciones de plataforma privilegiadas. **Aprobada:** crear empresas y sus roles predeterminados con funciones `SECURITY DEFINER` acotadas, con propietario controlado, `search_path` fijo y seguro, referencias cualificadas, sin SQL dinámico, `EXECUTE` revocado a `PUBLIC` y concedido solo al rol de plataforma; el rol de plataforma no tiene escritura general sobre tablas de empresa ni `BYPASSRLS`; las funciones de suspensión y reactivación pasan la misma revisión (sección 10.1) | Fase 15 (15a, 15d, 15e y 15h) |
| D17 | Primer dueño de una empresa nueva. **Aprobada:** invitación aleatoria, de un solo uso, que vence a las 24 horas y está vinculada a la empresa y al teléfono; solo se guarda el hash del token, que nunca aparece en logs; reenviarla revoca la anterior; se entrega por un canal que compruebe el control del teléfono; el dueño establece su contraseña al aceptar y ningún operador la define ni la comunica; límites configurables de emisión y aceptación por IP, empresa y teléfono o invitación; tabla de invitaciones separada, sin lectura directa para el rol de la API; aceptar consume la invitación y crea atómicamente al primer dueño con el rol Dueño predeterminado, con la empresa y el rol tomados de la invitación y de la plantilla, nunca del cliente, y el hash de la contraseña calculado en la API; solo funciones `SECURITY DEFINER` acotadas, con las salvaguardas de D16. La integración de envío es un requisito operativo previo a habilitar el alta en producción (sección 10.1). D85 confirma que esta invitación conserva sus 24 horas como excepción a las 72 horas que D83 fija para las demás invitaciones de empleados. *Reemplazada en parte por D116 (aprobada, sin implementar): el vínculo con el teléfono y el canal que comprueba su control se sustituyen por un enlace aleatorio y de un solo uso al correo verificado, que se invalida al aceptarse o vencer; las 24 horas se mantienen. D122 precisa que el correo es el proporcionado al crear la empresa, que se verifica al aceptar el enlace, y que la persona configura su contraseña y su MFA antes de que la cuenta se active. Lo implementado hoy (15e) sigue siendo la invitación ligada al teléfono.* | Fase 15 (15e) |
| D18 | *Precisada por D293 y D295.* *La entrada central la cumple desde el 2026-12-20: implementada, sin probar (sección 5.12).* Acceso a una empresa suspendida. **Aprobada:** el dueño inicia sesión y consulta en solo lectura; empleados y clientes quedan bloqueados; el catálogo público sigue visible y se bloquean registro y pedidos; las credenciales incorrectas reciben siempre el mismo error genérico, sin revelar si la cuenta existe ni su estado; solo con credenciales correctas de un empleado o un cliente de una empresa suspendida la API responde `403 EMPRESA_SUSPENDIDA` y no emite token; las escrituras nuevas se rechazan después de confirmarse la suspensión y una operación ya iniciada puede terminar. Precisa D5 | Fase 15 (15i y 15j) y fase 20 |
| D19 | *D146: el código de empresa es un campo distinto de `identificador` y de `subdominio`.* Identificador y subdominio. **Aprobada:** `identificador` interno, estable y no reutilizable; `subdominio` como campo distinto, único y validado; la migración inicial copia `identificador` a `subdominio` para conservar las URL; cambiar el subdominio queda reservado a operadores de plataforma y auditado. Precisa D2 y D8 | Fase 15 (15d) |
| D20 | Publicación y estado operativo. **Aprobada:** `activa` se conserva como indicador de publicación; un estado operativo separado vale `activa` o `suspendida`; una empresa suspendida sigue publicada y muestra su catálogo; la cancelación sigue separada para las fases de suscripciones y cierre de datos | Fase 15 (15h a 15j), fases 18 a 21 |
| D21 | *D153 aplica esta lista de nombres reservados también al código de empresa.* Errores y subdominios reservados. **Aprobada:** las operaciones bloqueadas por suspensión responden `403` con un código estable (por ejemplo `EMPRESA_SUSPENDIDA`); una empresa desconocida conserva el `404` genérico; los subdominios se validan como etiquetas DNS normalizadas y se rechazan los nombres reservados de infraestructura, al menos `www`, `api`, `admin`, `app`, `mail` y `status` | Fase 15 (15d, 15i y 15j) |
| D22 | Identificador del operador de plataforma. **Aprobada:** correo verificado, normalizado y único | Fase 15 (15b-1, 15b-3, 15b-4 y 15b-6) |
| D23 | MFA de operadores. **Aprobada:** obligatorio antes de permitir operaciones administrativas; se prefieren passkeys (WebAuthn) y se admite TOTP como alternativa; la recuperación usa códigos de un solo uso | Fase 15 (15b-6 a 15b-8 y 15c) |
| D24 | Sesiones de operador. **Aprobada:** máximo absoluto de 12 horas e inactividad máxima de 30 minutos; sesiones por dispositivo en el servidor para aplicar vencimiento, cierre y revocación; restablecer la contraseña o desactivar al operador invalida todas sus sesiones | Fase 15 (15b-3, 15b-5 y 15b-6) |
| D25 | Credencial de aprovisionamiento de operadores. **Aprobada:** credencial de base separada, solo para el script fuera de la API, con permisos limitados a administrar `operadores_plataforma`; no se usa el rol de migraciones | Fase 15 (15b-2 y 15b-3) |
| D26 | Host de la plataforma. **Aprobada:** origen reservado (por ejemplo `admin.<dominio>`), distinto de los subdominios de empresas; el host enruta, pero nunca autoriza. Coherente con los nombres reservados de D21 | Fase 15 (15b-6, 15b-8 y 15b-10) |
| D27 | Contraseñas de operadores. **Aprobada:** Argon2id; mínimo 15 caracteres y máximo de al menos 64; se aceptan frases de contraseña, sin reglas de composición ni rotación periódica obligatoria; se bloquean contraseñas comunes o comprometidas | Fase 15 (15b-3 y 15b-6) |
| D28 | Límites de intentos de plataforma. **Aprobada:** cinco fallos por identificador en 15 minutos y un límite adicional por IP; demoras progresivas sin bloqueo permanente de la cuenta; claves separadas de las de empresas; contadores compartidos entre instancias en producción; el límite por IP es configurable y se ajusta antes de producción | Fase 15 (15b-9 y 15b-10) |
| D29 | Vencimiento del token de verificación del correo de operadores. **Aprobada:** 24 horas desde su emisión | Fase 15 (15b-4a, 15b-4c y 15b-4d) |
| D30 | Consumo del token de verificación. **Aprobada:** función `SECURITY DEFINER` acotada, con propietario controlado, `search_path` seguro, referencias cualificadas, sin SQL dinámico, `EXECUTE` revocado a `PUBLIC` y concedido solo al rol de plataforma | Fase 15 (15b-4a y 15b-4d) |
| D31 | Canal de envío del correo de verificación. **Aprobada:** buzón SMTP local de pruebas (por ejemplo Mailpit) en desarrollo; canal simulado en las pruebas automatizadas; ningún canal de producción hasta configurar una integración real | Fase 15 (15b-4b y 15b-4c) |
| D32 | Dependencias de la verificación del correo. **Aprobada:** 15b-6 depende de 15b-4d y 15b-5; 15b-4e depende de 15b-6; 15b-4d conserva su dependencia de la conexión de plataforma de 15a | Fase 15 (15b-4d, 15b-4e y 15b-6) |
| D33 | Operaciones de sesión de operadores. **Aprobada:** funciones `SECURITY DEFINER` acotadas con los controles de D30; el rol de plataforma solo tiene `EXECUTE`, sin escritura directa sobre la tabla | Fase 15 (15b-5a, 15b-5b y 15b-5d) |
| D34 | Identificador de sesión. **Aprobada:** 32 bytes aleatorios en base64url; solo se guarda su hash SHA-256 | Fase 15 (15b-5a y 15b-5c) |
| D35 | Transporte del identificador de sesión. **Aprobada:** se decide e implementa en 15b-6, no en 15b-5 | Fase 15 (15b-5c y 15b-6) |
| D36 | Actividad de la sesión. **Aprobada:** toda petición autenticada que valide correctamente la sesión actualiza `ultima_actividad_en`; la expiración por inactividad se aplica en el servidor | Fase 15 (15b-5b y 15b-6) |
| D37 | Sesiones simultáneas. **Aprobada:** sin límite en la primera versión | Fase 15 (15b-5b) |
| D38 | Metadatos del dispositivo. **Aprobada:** no se guardan IP, user-agent ni otros metadatos en la primera versión | Fase 15 (15b-5a) |
| D39 | Purga de sesiones. **Aprobada:** las sesiones cerradas o vencidas se purgan automáticamente después de 30 días; la revisión de D9 sigue siendo requisito previo a producción | Fase 15 (15b-5d) |
| D40 | Revocación desde el aprovisionamiento. **Aprobada:** el script no tiene comando de revocación; restablecer la contraseña o desactivar invalida las sesiones mediante `version_credencial` | Fase 15 (15b-3, 15b-5a y 15b-5b) |
| D41 | Versión de credencial distinta. **Aprobada:** la sesión se rechaza sin modificar la fila | Fase 15 (15b-5b y 15b-5d) |
| D42 | Rotación del identificador al completar el MFA. **Aprobada:** la nueva sesión conserva el vencimiento absoluto y la versión de credencial; la anterior se cierra con motivo `rotacion`; se implementa en 15b-7 | Fase 15 (15b-5a y 15b-7) |
| D11 | ¿Cómo se fija el contexto de empresa en Prisma? **Aprobada: método explícito `enEmpresa(fn)` sin extensión de Prisma ni parámetros internos** (sección 7.4) | Fase 5 y, por ella, las fases 8 a 11 |
| D43 | *Precisada por D98: la entrada común pide código de empresa, correo y contraseña.* Entrada común. **Aprobada, sin implementar:** todos los usuarios de Almacenity entran desde una página central común, sin subdominio de empresa. Reemplaza el inicio de sesión por subdominio de D2 y de la fase 13 (sección 5.12) | Fase 28 |
| D44 | *Diseño histórico reemplazado por D97: el teléfono deja de ser identificador obligatorio y único global; su uso como dato de contacto lo fijan D110 y D111.* Teléfono de la cuenta. **Aprobada, sin implementar:** obligatorio y único globalmente entre las cuentas. Reemplaza la unicidad por empresa de D1 y de la fase 6b | Fase 28 |
| D45 | *Diseño histórico reemplazado por D97: el correo verificado es el identificador y es único dentro de cada empresa, no globalmente.* Correo de la cuenta. **Aprobada, sin implementar:** se puede iniciar sesión con correo y contraseña; cuando una cuenta tiene correo, es único globalmente | Fase 28 |
| D46 | *Suspensión resuelta por D109, que registra la regla vigente de Google para cuentas de empresa. Esta fila se conserva como historial.* Google. **Aprobada, sin implementar:** se puede continuar con Google y vincularlo a la misma cuenta de Almacenity; nunca se vinculan cuentas automáticamente solo por una dirección no verificada | Fase 28 (28f) |
| D47 | *Diseño histórico reemplazado por D97: las cuentas y credenciales son propias de cada empresa; no hay una cuenta global con membresías en varias empresas.* Membresías. **Aprobada, sin implementar:** una cuenta puede tener membresías en una o varias empresas, cada una con su rol, estado y permisos en esa empresa. Reemplaza D1 y D3; D1a sigue vigente (`usuarios` es la membresía) | Fase 28 |
| D48 | *Diseño histórico reemplazado por D98: el código de empresa indica el contexto de la cuenta; no hay selección entre membresías de una cuenta global.* Selección de empresa. **Aprobada, sin implementar:** tras autenticar, con una sola membresía disponible se entra directamente; con varias, se elige la empresa | Fase 28 (28c y 28d) |
| D49 | *Reemplazada en parte por D97 y D98: la sesión queda ligada a la cuenta de la empresa, no a una membresía de una cuenta global; sigue vigente que el servidor valida la cuenta y la empresa en cada solicitud.* Sesión del panel. **Aprobada, sin implementar:** queda asociada a la membresía y la empresa activas, y el servidor valida esa pertenencia en cada solicitud | Fase 28 (28c) |
| D50 | *Precisada por D98: el subdominio tampoco autentica al personal.* Subdominios. **Aprobada, sin implementar:** se reservan para las páginas públicas de cada negocio (catálogo o tienda, bienvenida o información); no autentican ni autorizan el acceso al panel. Reemplaza en parte D2 y la subfase 15f | Fase 28 |
| D51 | Operadores de plataforma. **Aprobada:** su autenticación sigue separada de las cuentas empresariales (D22 a D42, D26) | Fase 28 y sección 10.1 |
| D52 | *Diseño histórico reemplazado por D97: el teléfono deja de ser identificador; el formato del teléfono de contacto lo fija D111.* Formato del teléfono. **Aprobada, sin implementar:** E.164, con +57 sugerido por defecto y soporte para otros países | Fase 28 (28a en adelante) |
| D53 | *Diseño histórico reemplazado por D97: sin identidad global no hay identidades que unificar.* Duplicados heredados. **Aprobada, sin implementar:** no se fusionan identidades automáticamente; cada caso se revisa y la migración se detiene si queda alguno sin resolver | Fase 28 (28a y 28b) |
| D54 | Host de la entrada central. **Aprobada, sin implementar:** `app.almacenity.com`. Precisa D43; `app` ya era un nombre reservado (D21) | Fase 28 (28c y 28d) |
| D55 | Sesiones de cuentas. **Aprobada, sin implementar:** revocables en el servidor y transportadas en cookie `HttpOnly`, `Secure` y `SameSite`. Precisa D49; precisada por D69, D81 y D82 | Fase 28 (28c) |
| D56 | *Reemplazada en parte por D100, D101 y D103: el dueño o administrador crea cuentas, inicia restablecimientos y administra los datos de cuentas y clientes de su empresa; sigue sin ver ni elegir credenciales.* Alcance del dueño. **Aprobada, sin implementar:** administra membresías, roles y permisos de su empresa, pero no credenciales globales (teléfono, correo, contraseña ni vínculos de Google) | Fase 28 (28c) |
| D57 | *Con D98, el identificador es el correo dentro de la empresa del código.* Límites de intentos de cuentas. **Aprobada, sin implementar:** por identificador normalizado, por cuenta y por IP, con almacenamiento compartido; precisada por D80 | Fase 28 (28c) |
| D58 | *Precisada por D169.* Compra desde el catálogo. **Aprobada; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real; sección 8.8 de `autenticacion-centralizada.md`):** traspaso temporal de un solo uso del subdominio al dominio central, sin compartir tokens de sesión. Precisa D50 | Fase 28 (28d) |
| D59 | *Diseño histórico reemplazado por D100: el dueño o administrador crea la cuenta y la persona la activa con un enlace y establece su contraseña.* Alta en una empresa. **Aprobada, sin implementar:** mediante invitación aceptada por la persona. Alcance aclarado por el dueño del producto: membresías de empleado; no decide cómo se crean las membresías de cliente. Las membresías de cliente y el registro desde una tienda, pendientes cuando se aclaró este alcance, se decidieron después mediante D64 y D70 a D72 | Fase 28 (28e) |
| D60 | *Reemplazada en parte por D97: el teléfono ya no es identificador; sigue vigente que el correo se verifica antes de usarse para iniciar sesión o recuperar el acceso.* Verificación. **Aprobada, sin implementar:** el teléfono se verifica antes de usarse como identificador global; el correo, antes de habilitar el inicio de sesión o la recuperación con él. D84 aprobó después los criterios de los proveedores de SMS y correo (cubrir los países donde opere Almacenity y conectarse mediante interfaces intercambiables); siguen pendientes los países y los proveedores concretos | Fase 28 (28c y 28e) |
| D61 | *Reemplazada en parte por D97: no hay nombre global de cuenta; siguen vigentes el contacto del cliente por empresa y no enlazar clientes por un teléfono no verificado.* Nombre y contacto. **Aprobada, sin implementar:** nombre global de la cuenta; datos de contacto del cliente independientes por empresa; no se enlazan clientes solo por coincidencia de un teléfono no verificado | Fase 28 (28e) |
| D62 | *Suspensión resuelta por D109, que registra la regla vigente de Google para cuentas de empresa. Esta fila se conserva como historial.* Google. **Aprobada, sin implementar:** se vincula explícitamente a una cuenta existente y no concede membresías empresariales por sí solo. Precisa D46; aclarada por D63 | Fase 28 (28f) |
| D63 | *Reemplazada por D97 en lo que la contradice (cuentas nuevas con Google sin contraseña y con teléfono obligatorio). D109 aprueba Google como método opcional que se vincula a una cuenta de empresa ya autenticada; no aprueba crear cuentas con Google.* Cuentas nuevas con Google. **Aprobada, sin implementar:** se puede crear una cuenta nueva de Almacenity con Google, además de vincularlo a una cuenta existente. El teléfono sigue siendo obligatorio, único global y verificado antes de usarse como identificador (D44, D52, D60); la cuenta nueva completa los requisitos de onboarding antes de acceder a cualquier membresía; Google por sí solo no concede membresías ni acceso a datos de una empresa, y esta decisión no aprueba cómo se crean las membresías de cliente. Aclara D62 y corrige la interpretación anterior, según la cual no se podían crear cuentas con Google. Los requisitos de onboarding, pendientes cuando se aprobó D63, quedaron decididos después por D78; el registro como cliente desde una tienda, por D64 | Fase 28 (28c y 28f) |
| D64 | *Reemplazada en parte por D97 y D102: no hay cuenta global que reutilizar; la cuenta creada durante la compra y su perfil de cliente quedan asociados a la empresa de la tienda. El resto sigue vigente.* Compra y perfil de cliente. **Aprobada; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real; sección 8.8 de `autenticacion-centralizada.md`):** se puede explorar una tienda sin iniciar sesión; para comprar es obligatorio iniciar sesión o crear una cuenta y completar un perfil de cliente asociado a esa empresa; el perfil es independiente de las credenciales globales y de las membresías de empleado; si la cuenta global ya existe, se reutiliza y se completa o crea su perfil de cliente para la empresa de la tienda; el perfil se crea durante el flujo de compra, antes de permitir confirmar el pedido. Crear el perfil o comprar no autoriza el envío de promociones; cómo se recoge y registra esa autorización, los datos exigidos al perfil y el alta de clientes desde el panel, pendientes cuando se aprobó D64, quedaron decididos después por D79, D70 y D72 | Fase 28 (28d y 28e) |
| D65 | *D134 fija los criterios de migración de las cuentas actuales.* *Diseño histórico reemplazado por D97: el teléfono deja de ser identificador. Cómo pasan las cuentas actuales a correo verificado y contraseña está pendiente.* Cuentas heredadas. **Aprobada, sin implementar:** verifican el teléfono en el primer inicio de sesión antes de obtener acceso completo; mientras tanto solo pueden completar la verificación; si ya no controlan el número, pasan por recuperación con comprobación de identidad, precisada por D86 (equipo central, orden de los métodos y registro; detalles de evidencia y retención pendientes) | Fase 28 (28c) |
| D66 | *Diseño histórico reemplazado por D97: sin identidad global, los teléfonos y correos repetidos entre empresas no son conflictos. D112: la auditoría 28a no se ejecuta para preparar fusiones. D125 deja de inferir el país por la longitud (criterio de 10 dígitos).* Teléfonos y duplicados heredados. **Aprobada, sin implementar:** los teléfonos se normalizan a E.164; los duplicados se revisan sobre una copia de la base y se resuelven manualmente; la migración de identidades se detiene si queda algún conflicto; no se fusionan cuentas automáticamente. Precisa D52 y D53. En los teléfonos heredados, +57 es solo un candidato para los números nacionales, que la auditoría identifica con un criterio heurístico de 10 dígitos aceptado por el usuario. El criterio no confirma el país, no convierte a E.164 ni autoriza asignar +57: cada caso se confirma antes de migrar (`autenticacion-centralizada.md`, sección 4.5). D87 fija la prueba de titularidad, D95 quién revisa y D96 la revinculación; D88 a D94 fijan la copia, la validación previa y el manejo de la auditoría. Siguen pendientes cómo se confirma el país y qué se hace con los formatos no reconocidos | Fase 28 (28a y 28b) |
| D67 | *Diseño histórico reemplazado por D100 y D101: la cuenta del trabajador la crea el dueño o administrador y se activa con un enlace; el teléfono deja de ser requisito de activación; el dueño o administrador puede iniciar un restablecimiento sin ver la contraseña.* Empleados. **Aprobada, sin implementar:** necesitan un teléfono personal verificado para activar su cuenta; el dueño puede invitarlos, pero no establecer ni restablecer sus credenciales; si pierden el número, recuperan el acceso mediante comprobación de identidad, precisada por D86 | Fase 28 (28c y 28e) |
| D68 | *Diseño histórico reemplazado por D103: el dueño o administrador ve y administra los datos de las cuentas y clientes de su empresa, sin consultar credenciales.* Lo que ve el dueño. **Aprobada, sin implementar:** nombre, membresía, rol y estado; teléfono y correo enmascarados y no modificables | Fase 28 (28c) |
| D69 | Sesión del panel. **Aprobada, sin implementar:** revocable y guardada en el servidor; cookie `HttpOnly`, `Secure` y `SameSite=Lax`; se revocan sesiones al cambiar credenciales, desactivar la cuenta o retirar una membresía. Precisa D55; el máximo de sesiones está en D82 | Fase 28 (28c) |
| D70 | *Reemplazada en parte por D97: no hay teléfono de acceso; siguen vigentes el nombre y la dirección de entrega obligatorios y el teléfono de contacto opcional del perfil.* Perfil de cliente. **Aprobada, sin implementar:** exige nombre y dirección de entrega; el teléfono de acceso verificado es el de la cuenta, y se permite otro teléfono de contacto opcional, propio del perfil | Fase 28 (28d) |
| D71 | Empleado y cliente a la vez. **Aprobada, sin implementar:** una cuenta puede ser empleado y cliente de la misma empresa, con el perfil de cliente separado de la membresía laboral | Fase 28 (28b) |
| D72 | *Precisada por D151: reclamo con confirmación y prueba de control de un contacto verificable.* *Precisada por D137.* *Reemplazada en parte por D97: la vinculación mediante verificación del teléfono queda sin efecto y su reemplazo está pendiente; sigue vigente que el registro de contacto no crea cuenta ni acceso.* Registros de contacto de clientes. **Aprobada, sin implementar:** los empleados pueden crearlos desde el panel sin crear cuenta ni acceso; vincular un registro existente requiere confirmación del cliente y verificación del teléfono | Fase 28 (28e) |
| D73 | *Precisada por D143: código de resultado de 10 minutos, de un solo uso.* Resultado de la compra. **Aprobada; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real; sección 8.8 de `autenticacion-centralizada.md`):** el pedido se crea en el dominio central; después se vuelve a la tienda de origen con un código de resultado de un solo uso; no se comparte la sesión con el subdominio ni se cambia automáticamente la empresa activa | Fase 28 (28d) |
| D74 | *Reemplazada también por D136: contexto de empresa por pestaña.* *Diseño histórico reemplazado por D97 y D98: sin membresías en varias empresas no hay empresa activa que cambiar; el uso de cuentas de varias empresas en un mismo navegador está pendiente.* Empresa activa. **Aprobada, sin implementar:** es por navegador; al cambiarla, las demás pestañas se actualizan | Fase 28 (28d) |
| D75 | *Reemplazada en parte por D97: la recuperación por teléfono queda sin efecto; sigue vigente la recuperación por correo verificado sin revelar si la cuenta existe.* Recuperación de contraseña. **Aprobada, sin implementar:** por teléfono verificado y, si existe, por correo verificado; las respuestas no revelan si una cuenta existe | Fase 28 (28c) |
| D76 | Contraseñas de cuentas. **Aprobada, sin implementar:** las nuevas usan Argon2id; los hashes bcrypt existentes se actualizan a Argon2id después de un inicio de sesión exitoso, sin restablecimiento masivo | Fase 28 (28c) |
| D77 | Dominios. **Aprobada, sin implementar:** `almacenity.com` para información general, `app.almacenity.com` para el acceso central y los subdominios de empresa para páginas públicas; se reservan nombres como `app`, `api` y `admin` (coherente con D21) | Fase 28 |
| D78 | *Diseño histórico reemplazado por D97: no se crean cuentas sin contraseña ni con teléfono obligatorio. D109 fija el uso de Google; qué se acepta al activar o registrar una cuenta está pendiente.* Onboarding de cuentas nuevas con Google. **Aprobada, sin implementar:** no se exige contraseña; el nombre se presenta para confirmación; el correo cuenta como verificado solo si Google informa `email_verified`; el teléfono sigue siendo obligatorio, único y verificado antes del acceso completo; aceptar términos y tratamiento de datos es requisito; la autorización de promociones es separada y opcional; antes de completarlo, el acceso se limita a esas tareas; si el teléfono ya pertenece a otra cuenta, respuesta genérica que sugiere iniciar sesión o recuperar el acceso. Precisa D63; si aplica también a cuentas creadas con teléfono y a las heredadas, y el texto legal final, siguen pendientes | Fase 28 (28c y 28f) |
| D79 | *Precisada por D166.* *Precisada por D138, D140 y D141.* Promociones. **Aprobada; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real; sección 8.8 de `autenticacion-centralizada.md`):** autorización opcional, registrada por empresa y canal, con fecha y texto o versión aceptada, y retirable; crear el perfil o comprar no la activa. Canales y texto legal pendientes | Fase 28 (28e) |
| D80 | *Precisada por D227: los bloqueos repetidos se miden.* *Precisada por D223 a D226: se mantiene, con una salida para el titular.* *D149: sigue vigente como límite inicial.* *Precisada por D142: límites por cuenta, IP y operación; los umbrales numéricos se fijan con métricas reales.* Límites de cuentas. **Aprobada, sin implementar:** contadores compartidos y atómicos en PostgreSQL, por IP e identificador normalizado; umbral inicial de cinco fallos por cuenta en 15 minutos, con demoras progresivas y sin bloqueo indefinido por intentos ajenos. Precisa D57; umbrales por IP y por identificador pendientes | Fase 28 (28c) |
| D81 | Duración de la sesión. **Aprobada, sin implementar:** máximo 12 horas y 60 minutos de inactividad; se revoca ante cambios de credenciales o de membresía | Fase 28 (28c) |
| D82 | *Precisada por D139: se rechaza la sexta sesión.* Sesiones simultáneas. **Aprobada, sin implementar:** máximo de cinco por cuenta | Fase 28 (28c) |
| D83 | *D131: las invitaciones de los demás empleados duran 72 horas, conforme a esta decisión.* *Reemplazada en parte por D100 y D101: las 72 horas eran para invitaciones; la vigencia de los enlaces de activación y de restablecimiento está pendiente. Siguen vigentes los 10 minutos de los códigos de verificación y los 5 minutos del traspaso.* Vigencias. **Aprobada, sin implementar:** 10 minutos para los códigos de verificación, 5 minutos para el traspaso del carrito y 72 horas para las invitaciones; todos de un solo uso. D85 precisa que las 72 horas son para las invitaciones de empleados distintas de la del primer dueño, que conserva sus 24 horas (D17) | Fase 28 (28c a 28e) |
| D84 | *Precisada por D144: Colombia como alcance inicial; SMS sin proveedor.* Proveedores de SMS y correo. **Aprobada, sin implementar:** deben cubrir los países donde opere Almacenity y conectarse mediante interfaces intercambiables; no se elige ninguna marca ni proveedor sin aprobación. Países y proveedores pendientes | Fase 28 (28c y 28e) |
| D85 | *D131 confirma: primer Administrador, 24 horas; demás empleados, 72 horas.* *Reemplazada en parte por D100: las invitaciones de empleados pasan a enlaces de activación con vigencia pendiente. D116 sustituye la invitación del primer Administrador (D17) por un enlace al correo verificado y conserva sus 24 horas.* Vigencia de las invitaciones. **Aprobada:** la invitación del primer dueño de una empresa nueva (D17) vence en 24 horas; las demás invitaciones de empleados (D83) vencen en 72 horas. El primer dueño es una excepción explícita a las 72 horas de D83. Las 24 horas ya están implementadas (15e); las 72 horas se implementaron en la entrega 7 (`autenticacion-centralizada.md`, sección 8.7) | Fase 15 (15e) y fase 28 (28e) |
| D86 | *Precisada por D237 y D239.* *Precisada por D172.* *D129 y D135 retoman su procedimiento de revisión manual central para recuperar el MFA y el acceso sin correo.* *Diseño histórico reemplazado por D97 y D101: la recuperación ya no depende del teléfono; qué pasa si la persona pierde el acceso a su correo está pendiente.* Recuperación sin el teléfono anterior. **Aprobada, sin implementar:** la recuperación sin el teléfono anterior la atiende un equipo central designado de soporte o seguridad, nunca el dueño de la empresa. Primero se intentan otros factores ya verificados o una sesión activa con reautenticación; si no hay ninguno, se hace una revisión manual central. No se pide documento de identidad como recurso rutinario; si excepcionalmente hace falta evidencia adicional, se limitan su recopilación, su acceso y su retención. Se registra quién revisó el caso, el método, el resultado y la fecha, sin conservar más evidencia de la necesaria. D95 le asigna también la revisión de los conflictos heredados. Detalles de evidencia, retención y designación del equipo pendientes | Fase 28 (28a a 28c) |
| D87 | *Diseño histórico reemplazado por D97: sin identidad global no hay conflictos heredados entre empresas que resolver.* Prueba de titularidad en conflictos heredados. **Aprobada, sin implementar:** para resolver una coincidencia heredada se requiere prueba de control de cada cuenta afectada; compartir o controlar un teléfono repetido no basta para demostrar que las cuentas pertenecen a la misma persona. No se fusionan cuentas automáticamente. Si no se puede probar la titularidad, el conflicto queda pendiente y bloquea la migración de esas cuentas, que conservan sus membresías e historial. Precisada por D95 (quién revisa) y D96 (revinculación) | Fase 28 (28a y 28b) |
| D88 | *Reglas de la herramienta de 28a, conservadas como historial con D89 a D94. Con D112, la auditoría no se ejecuta para preparar fusiones y su copia no se reutiliza para limpiar teléfonos de contacto.* Copia para la auditoría de identidades. **Aprobada, sin implementar:** la auditoría de identidades se ejecuta sobre una copia temporal y aislada que contiene solo los campos necesarios, con credenciales separadas, de solo lectura y con `BYPASSRLS`; ni la API ni otros procesos se conectan a esa copia. La copia se elimina al terminar la revisión, según una política de retención pendiente de concretar. Precisada por D91 a D93 | Fase 28 (28a) |
| D89 | Validación de la auditoría. **Aprobada; pruebas implementadas en la herramienta de 28a, que no se ha ejecutado:** antes de ejecutar la auditoría: pruebas unitarias de la clasificación y el enmascarado, y pruebas de la consulta y de sus protecciones en una base desechable con datos ficticios. Deben comprobar que la herramienta no escribe, que rechaza conexiones equivocadas y que falla si RLS oculta registros. Estos requisitos no autorizan ejecutar pruebas contra bases reales ni contra la base de desarrollo. Precisada por D94 | Fase 28 (28a) |
| D90 | Manejo de la copia de auditoría. **Aprobada, sin implementar:** cada copia para la auditoría documenta su propósito, limita quién accede y registra la autorización y el resultado. La revisión jurídica del procedimiento y de los textos de privacidad sigue pendiente. La autorización expresa para una copia concreta sigue pendiente | Fase 28 (28a) |
| D91 | Rol de la auditoría. **Aprobada e implementada en la herramienta de 28a, sin ejecutar:** la herramienta de auditoría rechaza las conexiones de superusuario y exige un rol separado `NOSUPERUSER`, con `BYPASSRLS` y solo permisos `SELECT` | Fase 28 (28a) |
| D92 | Verificación al conectarse. **Aprobada e implementada en la herramienta de 28a, sin ejecutar:** al conectarse, la herramienta verifica las propiedades del rol; conserva la transacción `READ ONLY` y el aislamiento de la copia | Fase 28 (28a) |
| D93 | Contenido de la copia de auditoría. **Aprobada; la consulta de la herramienta se limita a esos campos y el procedimiento está documentado (`autenticacion-centralizada.md`, sección 6.2), sin ninguna copia creada:** la copia es temporal y contiene solo los identificadores de usuario y de empresa, la clase, el estado, el teléfono y el correo; excluye nombres, hashes de contraseña y datos de pedidos; se documentan su propósito, su autorización y su acceso limitado. El plazo exacto de retención sigue pendiente | Fase 28 (28a) |
| D94 | Alcance de las pruebas de la auditoría. **Aprobada e implementada (`npm run test:auditoria-identidades`):** las pruebas de D89 son unitarias y en una base desechable con datos ficticios, y cubren la agrupación, la clasificación, el enmascarado, las conexiones prohibidas, el rol superusuario, las filas ocultas por RLS y el bloqueo de escrituras. No autorizan usar bases reales, de desarrollo ni e2e | Fase 28 (28a) |
| D95 | *Diseño histórico reemplazado por D97: sin identidad global no hay conflictos heredados entre empresas que revisar.* Revisión de conflictos heredados. **Aprobada, sin implementar:** el equipo central de soporte o seguridad designado en D86 también revisa los conflictos heredados de D87; el dueño de la empresa no participa en esa revisión | Fase 28 (28a y 28b) |
| D96 | *Precisada por D176.* *Precisada por D174.* *Precisada por D171.* *Su segunda aprobación interna se retoma en D165.* *Diseño histórico reemplazado por D97: sin cuentas globales no hay revinculación entre historiales.* Revinculación de cuentas. **Aprobada, sin implementar:** volver a vincular cuentas con historiales distintos requiere una segunda aprobación interna | Fase 28 (28b en adelante) |
| D97 | *Precisada por D117: cambio del correo de acceso.* Identificador y cuentas por empresa. **Aprobada, sin implementar:** el correo electrónico verificado es el identificador de inicio de sesión y la contraseña la establece el usuario. Las cuentas y credenciales son propias de cada empresa: el correo es único dentro de cada empresa y puede repetirse en empresas distintas. Reemplaza D44, D45, D47, D52, D53, D65, D66, D78, D87, D95 y D96, y en parte D49, D60, D61, D64, D70, D72 y D75 | Fase 28 (por replanificar) |
| D98 | *Precisada por D153.* *Precisada por D133: código público, corto, único, legible y estable.* Acceso central. **Aprobada, sin implementar:** todo el acceso usa la página central, con código de empresa, correo y contraseña. El código identifica el contexto de la cuenta, pero no concede acceso por sí solo. No se usa el subdominio para autenticar al personal. Precisa D43 y D50; reemplaza D48 y D74 | Fase 28 (por replanificar) |
| D99 | Sin nombre de usuario. **Aprobada, sin implementar:** no hace falta un nombre de usuario separado para iniciar sesión. Si se conserva como alias visible, no sustituye al correo | Fase 28 (por replanificar) |
| D100 | *Precisada por D151: crear un perfil de cliente no crea cuenta ni envía invitación.* *D145: la invitación es el enlace de activación; no hay un enlace separado.* *D131: invitaciones de empleados de 72 horas; la vigencia de un enlace de activación distinto de una invitación sigue pendiente. D138: aceptaciones antes de activar.* *Precisada por D119 (rol «Empleado» al crear cuentas de empleados) y D123 (corrección de un correo mal digitado).* *Precisada por D105 y D106: con el cambio de terminología, «dueño o administrador» designa al rol Administrador (antes «Dueño»); la delegación en el administrador de tienda la registra D106.* Alta de trabajadores y clientes. **Aprobada; implementada en la entrega 7 para las cuentas de trabajadores, probada en una base desechable (migración sin aplicar en ninguna base real; las cuentas de clientes son de la entrega 8):** el dueño o administrador puede crear cuentas de trabajadores y perfiles de cliente dentro de su empresa. La persona recibe un enlace de activación y establece su contraseña; el administrador nunca la ve ni la elige. Reemplaza D59 y D67, y en parte D56, D83 y D85 | Fase 28 (por replanificar) |
| D101 | *Precisada por D156: el desarrollador no establece contraseñas de cuentas empresariales.* *Precisada por D124: el enlace de restablecimiento dura una hora.* *Precisada por D105 y D106: con el cambio de terminología, «dueño o administrador» designa al rol Administrador (antes «Dueño»); la delegación en el administrador de tienda la registra D106.* Restablecimiento iniciado por el administrador. **Aprobada; implementada en la entrega 7, probada en una base desechable (migración sin aplicar en ninguna base real; proveedor de correo pendiente):** el dueño o administrador puede iniciar un restablecimiento de contraseña para una cuenta de su empresa. Se envía al correo verificado un enlace de un solo uso y con vencimiento, y la persona elige la nueva contraseña. El administrador nunca ve la contraseña, el hash, el enlace ni el código. Reemplaza D86 y, con D100, D67 | Fase 28 (por replanificar) |
| D102 | *Precisada por D228: se verifica con un enlace.* *Precisada por D168 y D169.* *Precisada por D151.* *Precisada por D138.* Registro desde el catálogo. **Aprobada; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real; sección 8.8 de `autenticacion-centralizada.md`):** los clientes pueden crear su cuenta desde el catálogo durante la compra. La cuenta y el perfil de cliente quedan asociados a la empresa de esa tienda. Precisa D64 | Fase 28 (por replanificar) |
| D103 | *Precisada por D123: ningún administrador sustituye el correo de acceso de otra persona.* *Precisada por D105 y D106: con el cambio de terminología, «dueño o administrador» designa al rol Administrador (antes «Dueño»); la delegación en el administrador de tienda la registra D106.* Datos que administra la empresa. **Aprobada, sin implementar:** el dueño o administrador puede ver y administrar los datos de cuentas y clientes de su empresa. No puede consultar credenciales ni acceder a datos de otras empresas. Reemplaza D68 y, en parte, D56 | Fase 28 (por replanificar) |
| D104 | *Precisada por D107: denegación por defecto en cada operación de la API.* Autorización por permisos. **Aprobada; implementada en parte en la entrega 1 (sección 8.1 de `autenticacion-centralizada.md`), probada en una base desechable:** los roles y permisos autorizan las operaciones de la API y el acceso a los datos de clientes; no son solo controles de navegación de la interfaz. Los correos, los datos de contacto y las compras vinculados a personas son datos personales: los permisos limitan su acceso por empresa y por función | Fase 28 (por replanificar) |
| D105 | *Complementada por D113.* Administración de roles y permisos. **Aprobada; implementada para la clase `dueno`; nombre visible implementado en la interfaz en la entrega 1, probada en una base desechable:** la administración de roles y permisos queda reservada al administrador de la empresa (el rol antes llamado «Dueño», clase interna `dueno`). La API y la web ya la reservan a la clase `dueno` (D15, secciones 5.9 y 5.10); el nombre visible «Administrador» no estaba implementado al aprobarla. Precisa D15 | Fases 25 y 26 (implementado); fase 28 para el nombre visible |
| D106 | *Precisada por D155: `clientes.gestionar` no es predeterminado de la Encargada.* *Precisada por D113, D120 y D127.* Administrador de tienda. **Aprobada; implementada en las entregas 1 y 7, probada en una base desechable (rol, permisos, edición y desactivación de empleados comunes, alta y actualización de perfiles de clientes en la entrega 1; invitación de cuentas con el rol «Empleado» y restablecimientos por enlace en la entrega 7; migraciones sin aplicar en ninguna base real):** el administrador puede delegar tareas mediante un rol explícito de administrador de tienda. Dentro de su empresa, este rol puede crear, editar y desactivar cuentas de trabajadores; iniciar el restablecimiento de sus contraseñas sin verlas ni elegirlas; y crear o actualizar perfiles de clientes. El administrador de la empresa asigna y revoca este rol. Los demás roles no reciben estos permisos por defecto. Reemplaza en parte D15 (administrar usuarios ya no queda reservado solo al administrador en lo que se refiere a las cuentas de trabajadores) y amplía D100, D101 y D103 | Fase 28 (por replanificar) |
| D107 | *Precisada por D155: `clientes.gestionar` se valida en la API también cuando se asigna a la Encargada.* *Precisada por D153: el código de empresa no concede acceso.* Autorización en la API. **Aprobada; implementada en la entrega 1, probada en una base desechable (`PermisosGuard` deniega las rutas autenticadas sin marca de permiso o `@SoloSesion`):** toda autorización se aplica en la API, en cada operación, con denegación por defecto. La interfaz no es el control de seguridad. La API ya autoriza por permisos (`@Permiso` y `PermisosGuard`), pero la documentación no demuestra que todas las operaciones denieguen por defecto. Precisa D104 | Fase 28 (por replanificar) |
| D108 | *Precisada por D152: el MFA también se exige a la clase `desarrollador`, que no es administradora de empresa.* *Precisada por D114 y D148: solo el Administrador de la empresa y el Administrador de tienda son cuentas administrativas de empresa.* MFA de cuentas administrativas. **Aprobada, sin implementar:** las cuentas administrativas deben usar autenticación multifactor. D109 incluye en ellas al administrador y al administrador de tienda | Fase 28 (por replanificar) |
| D109 | Google. **Aprobada; implementada y probada en una base desechable, sin configurar ni probar con Google real y con su migración sin aplicar (`autenticacion-centralizada.md`, sección 8.28):** Google es un método de inicio de sesión opcional, además del correo y la contraseña. La identidad de Google se vincula a una cuenta de empresa después de que la persona autentique esa cuenta; no se vinculan cuentas automáticamente solo porque coincida el correo. La vinculación usa el identificador estable `sub` de OpenID Connect. El administrador y el administrador de tienda deben usar MFA también al ingresar con Google. Resuelve la suspensión de D46 y D62 | Fase 28 (por replanificar) |
| D110 | *Precisada por D167.* *Precisada por D154: el teléfono de un perfil inactivo puede usarse en otro perfil.* Teléfono. **Aprobada, sin implementar:** el teléfono no se usa para iniciar sesión ni como identificador global compartido entre empresas. Puede conservarse como dato de contacto del perfil de cliente dentro de cada empresa. Para una entrega puede solicitarse en el pedido cuando sea necesario; no es un requisito universal para crear una cuenta | Fase 28 (por replanificar) |
| D111 | *Precisada por D154.* Formato del teléfono de contacto. **Aprobada, sin implementar:** en Colombia, el formulario puede sugerir `+57`, admitir otros países y guardar el teléfono en formato normalizado. Solo se verifica si se utiliza para códigos o comunicaciones que requieran confirmar el número | Fase 28 (por replanificar) |
| D112 | *Complementada por D115, que define cómo se manejan los teléfonos heredados. D147 separa el diseño de la migración de esta herramienta, que queda sin uso.* Auditoría 28a. **Aprobada:** la auditoría 28a existente, diseñada para colisiones de identidades globales por teléfono, no se ejecutará para preparar fusiones entre cuentas. Si se necesita limpiar teléfonos de contacto, debe hacerse dentro del alcance de cada empresa y con un propósito definido; no se reutiliza para ello la copia de auditoría anterior. La herramienta no se ha ejecutado y nunca se creó una copia | Fase 28a |
| D113 | *Precisada por D119, D120, D127 y D128.* Permisos del administrador de tienda. **Aprobada; implementada en las entregas 1 y 7, probada en una base desechable (la creación con el rol «Empleado» llegó en la entrega 7):** puede gestionar cuentas de trabajadores y perfiles de clientes dentro de su empresa, con permisos específicos. La administración y la asignación de roles siguen reservadas al Administrador de la empresa. Al crear una cuenta de trabajador, el administrador de tienda puede usar el rol predeterminado limitado, pero no elegir ni cambiar roles. Complementa D105 y precisa D106 | Fase 28 (por replanificar) |
| D114 | *Ampliada por D152 a la clase `desarrollador`.* *Precisada por D121.* MFA administrativo. **Aprobada, sin implementar:** se exige MFA antes de permitir el acceso al panel a los roles Administrador de la empresa y Administrador de tienda. Se prefieren las passkeys y se ofrece TOTP como alternativa. Se entregan códigos de recuperación de un solo uso y se define un proceso seguro para recuperar el acceso si se pierde el segundo factor. Ningún usuario puede desactivar sin verificación el MFA de otro. Precisa D108 y D109 | Fase 28 (por replanificar) |
| D115 | *Precisada por D125; reemplazada en parte por D132: solo la persona titular confirma el país.* Teléfonos heredados. **Aprobada, sin implementar:** no se ejecuta la auditoría 28a ni se fusionan cuentas por coincidencias de teléfono. Los teléfonos se conservan como datos de contacto separados por empresa. No se asigna automáticamente `+57` a los números heredados; se normalizan solo después de que la persona o la empresa confirme el país. Mantiene D112 y define cómo se manejan esos datos heredados; precisa D110 y D111 | Fase 28 (por replanificar) |
| D116 | *Precisada por D122.* Invitación del primer Administrador. **Aprobada; implementada en la entrega 7, probada en una base desechable (migración sin aplicar en ninguna base real; producción bloqueada por textos legales y proveedor de correo, sección 8.7 de `autenticacion-centralizada.md`):** la invitación ligada al teléfono se sustituye por un enlace enviado al correo verificado. Se mantiene la vigencia aprobada de 24 horas (D17, D85). El enlace es aleatorio, de un solo uso y queda invalidado al aceptarse o al vencer. Reemplaza en parte D17 (vínculo con el teléfono y canal que comprueba su control); se relaciona con D97 y D100 | Fase 15 (15e) y fase 28 (por replanificar) |
| D117 | *Precisada por D156.* *Precisada por D123, D124, D130 y D135.* Cambio del correo de acceso. **Aprobada; implementada en la entrega 7, probada en una base desechable (migración sin aplicar en ninguna base real; producción bloqueada por textos legales y proveedor de correo, sección 8.7 de `autenticacion-centralizada.md`):** HU-23 se retira en lo que respecta a cambiar el teléfono como identificador de acceso. Para cambiar el correo de acceso se exige reautenticación, se verifica el correo nuevo y se notifica al correo anterior. Hasta completar la verificación, el correo vigente sigue siendo el identificador; si la verificación falla o vence, no se cambia. Precisa D97 y D100 y aplica D60 (el correo se verifica antes de usarse para iniciar sesión) | HU-23 y fase 28 (por replanificar) |
| D118 | *Confirmada por D126.* Nombre visible del rol. **Aprobada; implementada en la interfaz en la entrega 1, probada en una base desechable y sin cambiar datos guardados:** en la interfaz y en la documentación vigente se usa «Administrador» para el rol antes llamado «Dueño», y se distingue «Administrador de la empresa» de «Administrador de tienda». No se renombran claves internas, como la clase `dueno`, la clave de rol predeterminado `dueno`, el ámbito de permisos `dueno`, los permisos, las rutas, los identificadores de base de datos ni las referencias históricas; cualquier cambio técnico de esos elementos requiere una decisión de implementación aparte. Formaliza la nota de terminología del 2026-12-02 | Interfaz y documentación; fase 28 para el nombre guardado |
| D119 | *Precisada por D128.* Rol predeterminado «Empleado». **Aprobada; rol creado en la entrega 1 (migración sin aplicar), probada en una base desechable:** se crea un rol limitado «Empleado», con solo las funciones básicas. El Administrador de la empresa asigna después cualquier rol más específico. El Administrador de tienda no asigna roles ni permisos. Es el rol predeterminado limitado de D113 | Fase 28 (por replanificar) |
| D120 | *Precisada por D127.* Alcance del Administrador de tienda. **Aprobada; implementada en la entrega 1 para consultar, editar y desactivar, probada en una base desechable:** su gestión de cuentas se limita a empleados comunes de su empresa; no incluye clientes, desarrolladores ni otros administradores. Sus permisos para gestionar cuentas y para gestionar perfiles de clientes están separados, y no se reutiliza `usuarios.gestionar` si permite administrar roles. La API verifica el permiso y la empresa propietaria del dato en cada solicitud. Precisa D106 y D113 | Fase 28 (por replanificar) |
| D121 | *Precisada por D237 y D239.* *Precisada por D129.* Recuperación del MFA. **Aprobada, sin implementar:** primero se intenta recuperar el acceso con otra passkey registrada o con un código de recuperación de un solo uso. Si la persona perdió todos sus factores, interviene el soporte central mediante verificación de identidad y registro del caso. El Administrador de tienda no puede desactivar el MFA de otra persona; el Administrador de la empresa tampoco puede hacerlo sin pasar por el procedimiento de verificación. Precisa D114 | Fase 28 (por replanificar) |
| D122 | Aceptación de la invitación del primer Administrador. **Aprobada; implementada en la entrega 7, probada en una base desechable (migración sin aplicar en ninguna base real; producción bloqueada por textos legales y proveedor de correo, sección 8.7 de `autenticacion-centralizada.md`):** la invitación se envía al correo proporcionado al crear la empresa. La persona demuestra que controla ese correo al aceptar el enlace; al aceptarlo configura su contraseña y su MFA, y la cuenta se activa después de completar esos pasos. El enlace sigue siendo aleatorio, de un solo uso y con vigencia de 24 horas. En D116, «correo verificado» significa verificado durante la aceptación, no antes de que exista la cuenta. Precisa D116 y D17 | Fase 15 (15e) y fase 28 (por replanificar) |
| D123 | *Precisada por D156: tampoco el desarrollador sustituye el correo de acceso de otra persona.* Correo de acceso de otra persona. **Aprobada; implementada en la entrega 7, probada en una base desechable (migración sin aplicar en ninguna base real; producción bloqueada por textos legales y proveedor de correo, sección 8.7 de `autenticacion-centralizada.md`):** cada usuario cambia su propio correo tras reautenticarse y verificar la nueva dirección. Un administrador puede iniciar un restablecimiento o reenviar una invitación, pero no sustituir el correo de acceso de otra persona. Si se digitó mal el correo y la persona no puede acceder, se revoca la invitación y se envía otra a la dirección corregida. El correo vigente permanece hasta que se confirme el nuevo. Precisa D103 y D117 | Fase 28 (por replanificar) |
| D124 | *Reemplazada en parte por D131: las 24 horas valen solo para la invitación del primer Administrador; las demás invitaciones de empleados duran 72 horas. Precisada por D130.* Vigencia de enlaces. **Aprobada, sin implementar:** los enlaces de restablecimiento de contraseña duran una hora, son de un solo uso y quedan invalidados después de usarse o vencer. Las invitaciones de alta conservan las 24 horas aprobadas. El enlace para verificar un cambio de correo es de un solo uso y tiene vencimiento; el valor de esa vigencia sigue pendiente. Precisa D101 y D117 | Fase 28 (por replanificar) |
| D125 | *Precisada por D132.* Teléfonos de contacto heredados. **Aprobada, sin implementar:** no se infiere el país por la longitud ni se agrega `+57` automáticamente. Cuando sea necesario actualizar un teléfono de contacto, se pide a la persona que seleccione el país y confirme el número. Se guardan el país confirmado, el número normalizado y cuándo se confirmó. El teléfono sigue siendo un contacto propio de cada empresa y no sirve para identificar ni fusionar cuentas. No se ejecuta la auditoría 28a. Precisa D115 y reemplaza, para cualquier uso, el criterio heurístico de 10 dígitos de la auditoría | Fase 28 (por replanificar) |
| D126 | Terminología vigente. **Aprobada; implementada en la entrega 1, probada en una base desechable:** se usan «Administrador de la empresa» y «Administrador de tienda» para distinguir los dos roles. Se mantienen las decisiones históricas y las claves técnicas como `dueno`. No se cambian nombres técnicos ni identificadores; cualquier cambio técnico requiere una decisión y una implementación separadas. Confirma D118 | Interfaz y documentación |
| D127 | *Precisada por D155.* Clase y permisos del Administrador de tienda. **Aprobada; implementada en parte en la entrega 1, probada en una base desechable (`empleados.gestionar` y `clientes.gestionar`):** pertenece a la clase técnica `empleado`. Tiene permisos separados para gestionar cuentas de empleados comunes y perfiles de clientes de su empresa. No puede administrar ni asignar roles. No incluye clientes, desarrolladores ni otros administradores. La API valida permisos y empresa en cada solicitud; no se reutiliza `usuarios.gestionar` si permite administrar roles. Precisa D106, D113 y D120 | Fase 28 (replanificada) |
| D128 | Rol «Empleado». **Aprobada; implementada en la entrega 1 (rol sin permisos por defecto; migración sin aplicar), probada en una base desechable:** da acceso a su propio perfil y a las funciones operativas que le asigne el Administrador de la empresa. No recibe por defecto acceso a cuentas, roles, datos financieros ni datos de clientes. El Administrador de la empresa asigna roles. Precisa D119 | Fase 28 (replanificada) |
| D129 | *Precisada por D237 y D239.* *Precisada por D156.* Recuperación del MFA. **Aprobada, sin implementar:** sigue el procedimiento de D86: primero otra passkey, un código de recuperación o una sesión activa con reautenticación. Si no hay ningún factor disponible, interviene el soporte central con revisión manual, verificación de identidad y registro de quién atendió, el método, el resultado y la fecha. No se pide documento de identidad rutinariamente. Al recuperar la cuenta se revocan el factor perdido y las sesiones activas, y se exige configurar un factor nuevo. El Administrador de tienda no desactiva el MFA de otra persona, y el Administrador de la empresa no lo hace sin verificación. Precisa D121 y retoma D86 para el MFA | Fase 28 (replanificada) |
| D130 | Vigencia del cambio de correo. **Aprobada, sin implementar:** el enlace de verificación dura una hora y es de un solo uso. Una nueva solicitud invalida el enlace anterior. El correo vigente no cambia hasta verificar el nuevo. Precisa D117 y D124 | Fase 28 (replanificada) |
| D131 | *Precisada por D145: no hay enlace de activación separado.* Vigencia de invitaciones. **Aprobada, sin implementar:** la invitación del primer Administrador conserva 24 horas. Las invitaciones de los demás empleados duran 72 horas, conforme a D83. Las 24 horas no se extienden a todas las invitaciones. Si existe un enlace de activación distinto de una invitación, su vigencia queda pendiente hasta que se defina. Reemplaza en parte D124 y confirma D83 y D85 | Fase 28 (replanificada) |
| D132 | Confirmación del país de teléfonos heredados. **Aprobada, sin implementar:** solo la persona titular confirma el país. La empresa puede sugerir o precargar uno, pero no confirmarlo en nombre de la persona. Se registran el país, el número normalizado, la fecha y el origen de la confirmación. Reemplaza en parte D115 (confirmación por la empresa) y precisa D125 | Fase 28 (replanificada) |
| D133 | *Precisada por D153.* *Precisada por D146: formato canónico.* Código de empresa. **Aprobada; el campo, su formato, su unicidad y su estabilidad están implementados en la entrega 2 (`autenticacion-centralizada.md`, sección 8.2; migración sin aplicar en ninguna base real); su uso en la entrada central se implementó en la entrega 5 (sección 8.5):** es un código público, corto, único, legible y estable, distinto del identificador interno de base de datos. Puede seguir un formato como `super-toys`; no es secreto ni sustituye la contraseña. La persona puede reutilizar empresas recientes sin omitir la autenticación ni la validación de su membresía. Las reglas de formato y longitud siguen pendientes. Precisa D98 | Fase 28 (replanificada) |
| D134 | *Precisada por D292.* *Precisada por D236.* *Precisada por D147: plan de migración por etapas.* Migración de las cuentas actuales. **Aprobada; implementada en la entrega 9 y probada en una base desechable, sin ejecutar en ningún entorno (sección 8.27 de `autenticacion-centralizada.md`):** la fase 28 se replanifica para el modelo de cuentas por empresa. No se ejecuta 28a ni se migra a identidades globales. Compras, membresías e historial siguen ligados a su empresa. Las cuentas con correo conocido usan verificación y activación; las que no tienen correo se resuelven con una sesión válida o mediante revisión central, sin inferir identidad por teléfono. El proceso técnico lo define D147 | Fase 28 (replanificada) |
| D135 | *Precisada por D237 y D239.* *Precisada por D156.* Pérdida del acceso al correo. **Aprobada, sin implementar:** si la persona conserva una sesión y un factor válido, puede cambiar el correo con reautenticación y verificación del nuevo. Si perdió el correo y todos los factores, se usa la revisión manual central de D86; el Administrador de tienda no cambia el identificador de acceso. Se notifica el cambio al correo anterior cuando sea posible y se revocan las sesiones después de una recuperación de alto riesgo. Precisa D117 y D123 | Fase 28 (replanificada) |
| D136 | Varias empresas en el navegador. **Aprobada, sin implementar:** se permiten sesiones independientes para empresas distintas. El contexto de empresa se separa por pestaña y la membresía se valida en cada solicitud. No se usa un estado compartido del navegador que pueda cambiar la empresa activa en otras pestañas. Reemplaza D74 | Fase 28 (replanificada) |
| D137 | *Precisada por D164, D165 y D167.* *Precisada por D161: el enlace heredado por teléfono de HU-12 se sustituye antes de habilitar el registro nuevo.* *Precisada por D154: desactivar un perfil no vincula ni desvincula cuentas.* *Precisada por D151.* Vinculación de registros de clientes. **Aprobada; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real; sección 8.8 de `autenticacion-centralizada.md`); ninguna ruta vincula por coincidencia y los casos quedan registrados, sin procedimiento de revisión:** no se vincula automáticamente por coincidencia de teléfono o de correo guardado. La persona inicia sesión en la cuenta de esa empresa y confirma que reclama el perfil. Si el registro solo tiene un teléfono no verificado o hay una colisión, queda sin vincular hasta una revisión. No se fusionan historiales automáticamente. Precisa D72 | Fase 28 (replanificada) |
| D138 | *Precisada por D235.* *Precisada por D166 y D168.* Aceptaciones durante la activación y el registro. **Aprobada; implementada en la entrega 7 para la activación de cuentas (aceptaciones versionadas en `aceptaciones_cuenta`; y en la entrega 8 para el registro de clientes; textos sin redactar y producción bloqueada por D140 y D150):** se exige aceptar los términos y el aviso de tratamiento de datos antes de activar la cuenta o completar el registro de compra, y se confirma el nombre cuando corresponda. La autorización de promociones es independiente, opcional, desmarcada por defecto y no condiciona la compra. Se registran la versión del texto, la fecha, la empresa y la finalidad. Los textos finales siguen sujetos a revisión jurídica. Precisa D79, D100 y D102 | Fase 28 (replanificada) |
| D139 | Sexta sesión. **Aprobada, sin implementar:** al alcanzar el máximo aprobado de cinco sesiones se rechaza la nueva y se indica cómo cerrar una existente; no se cierra silenciosamente la más antigua. Se guardan solo metadatos mínimos para reconocer y revocar sesiones, sin huellas persistentes del dispositivo. Precisa D82 | Fase 28 (replanificada) |
| D140 | *Precisada por D150.* Revisión de textos legales. **Aprobada, sin implementar:** los términos, el aviso y la política de tratamiento y los textos de promociones se revisan jurídicamente para Colombia antes de producción. La autorización de promociones identifica finalidades y canales y conserva evidencia de aceptación y retiro. Ningún texto legal se da por definitivo ni se afirma cumplimiento jurídico. Precisa D9 y D79 | Antes de producción |
| D141 | *Precisada por D166.* Canales de promociones. **Aprobada; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real; sección 8.8 de `autenticacion-centralizada.md`):** se empieza con correo. WhatsApp o SMS se añaden solo con autorización separada para el canal y la empresa. Esa autorización se puede retirar sin cerrar la cuenta ni impedir compras. Precisa D79 | Fase 28 (replanificada) |
| D142 | *Precisada por D224: «por operación» no es un total por empresa que bloquee credenciales.* *Precisada por D168.* *Precisada por D149: D80 se conserva como límite inicial.* Límites de intentos. **Aprobada, sin implementar:** límites separados por cuenta, IP y operación, con demoras progresivas y respuestas que no revelan si el correo está registrado. Se evitan los bloqueos largos basados solo en IP. Los umbrales numéricos se fijan con métricas reales y siguen pendientes. Precisa D57 y D80 | Fase 28 (replanificada) |
| D143 | Código de resultado de compra. **Aprobada; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real; sección 8.8 de `autenticacion-centralizada.md`):** vigencia de 10 minutos, de un solo uso y asociado a la tienda y al pedido. Al vencer, se puede emitir otro sin duplicar el pedido. Precisa D73 | Fase 28 (replanificada) |
| D144 | *Precisada por D164.* País y proveedores. **Aprobada, sin implementar:** Colombia es el alcance inicial de operación. Para el correo transaccional se elige un proveedor con gestión de entregabilidad, rebotes y notificaciones de seguridad. SMS queda sin proveedor mientras el teléfono no sea método de acceso ni de recuperación. Los proveedores concretos y cualquier expansión a otros países siguen pendientes. Precisa D84 | Antes de producción |
| D145 | Invitación y activación. **Aprobada; implementada en la entrega 7, probada en una base desechable (migración sin aplicar en ninguna base real; producción bloqueada por textos legales y proveedor de correo, sección 8.7 de `autenticacion-centralizada.md`):** no hay un enlace de activación separado: la invitación es el enlace de activación. Su vigencia es la existente: 24 horas para el primer Administrador y 72 horas para las invitaciones de empleados (D131). Al aceptarla se verifica el control del correo, y la persona configura su contraseña y, si corresponde, su MFA; la cuenta no se activa antes de completar esos pasos. Estos plazos no se extienden a otros tipos de enlace. Precisa D100, D122 y D131 | Fase 28 (replanificada) |
| D146 | *Precisada por D153: código inicial de las empresas existentes y nombres reservados.* Formato del código de empresa. **Aprobada; implementada en la entrega 2 (`autenticacion-centralizada.md`, sección 8.2), probada en una base desechable, con la migración `20270111120000_codigo_empresa` sin aplicar en ninguna base real:** el formato canónico es de 3 a 40 caracteres ASCII en minúsculas, con letras, números y guiones, que empieza y termina en letra o número. Es único y estable, no es secreto ni factor de autenticación y no es el ID interno de base de datos. Al crear una empresa puede usarse el mismo valor inicial para el subdominio y el código, pero son conceptos separados: cambiar el subdominio no cambia el código de acceso. Un código retirado no se reutiliza por otra empresa. Precisa D98 y D133 | Fase 28 (replanificada) |
| D147 | *Precisada por D292.* *Precisada por D235, D236 y D237.* Plan de migración de las cuentas actuales. **Aprobada; implementada en la entrega 9 y probada en una base desechable, sin ejecutar en ningún entorno (sección 8.27 de `autenticacion-centralizada.md`):** reemplaza el plan técnico anterior de la fase 28 por una migración al modelo de cuentas por empresa, sin ejecutar 28a, sin identidades globales y sin fusionar cuentas por teléfono; cuentas, relaciones, pedidos e historial se conservan dentro de cada empresa. Las cuentas con correo comprobable reciben una invitación y verifican el correo antes de activar el acceso nuevo; las cuentas sin correo se actualizan con una sesión válida y reautenticación, y sin sesión ni factores pasan a soporte central (D86, D129, D135). Ningún administrador sustituye el correo de acceso de otra persona. El despliegue es reversible y por etapas: copia de seguridad restaurable, validación previa en un entorno aislado con datos ficticios, migración por empresa, comprobación de conteos y relaciones, registro de resultados y procedimiento de reversión. Los casos ambiguos se bloquean para revisión, sin adivinar identidades ni fusionar historiales. El diseño de la migración es independiente de la herramienta de auditoría antigua, que queda sin uso (D112, D115). Precisa D134 | Fase 28 (replanificada) |
| D148 | *Precisada por D239.* *Precisada por D170.* *Precisada por D165.* *Precisada por D156: el desarrollador no obtiene acceso comercial por defecto.* *Precisada por D152: el MFA se exige también a los desarrolladores, sin hacerlos administradores de empresa.* Cuentas administrativas. **Aprobada, sin implementar:** las únicas cuentas administrativas de empresa son el Administrador de la empresa y el Administrador de tienda. El desarrollador de plataforma pertenece a un ámbito separado y no cuenta como administrador de empresa. El soporte central es una función operativa restringida, no un rol con acceso a los datos comerciales de las empresas. Precisa D108 y D114 | Fase 28 (replanificada) |
| D149 | *Precisada por D223 a D225 y D227: se mantiene.* Límites de intentos vigentes. **Aprobada, sin implementar:** D80 se conserva como límite vigente inicial: cinco fallos por cuenta en 15 minutos, con demoras progresivas. D142 añade límites separados por IP y por operación, cuyos umbrales numéricos se calibran con métricas. Las protecciones de D80 no se reducen sin evidencia y una decisión aprobada. Precisa D80 y D142 | Fase 28 (replanificada) |
| D150 | Textos legales como requisito de producción. **Aprobada, sin implementar:** los términos, el aviso y la política de tratamiento y la autorización de promociones requieren revisión jurídica para Colombia antes de producción. No se redactan ni se declaran definitivos en esta documentación. La autorización de promociones sigue separada, opcional, desmarcada por defecto y con evidencia de versión, aceptación y retiro. Precisa D138 y D140 | Antes de producción |
| D151 | *Precisada por D176 y D181: un perfil con pedidos, o cuyo contacto cambió alguna vez, solo lo vincula el soporte.* *Precisada por D175 y D178.* *Precisada por D174.* *Precisada por D172.* *Precisada por D164 y D165.* *Precisada por D161: requisito previo del registro nuevo de clientes.* *Precisada por D154: perfiles inactivos.* Reclamo de perfiles de cliente creados por la empresa. **Aprobada; implementada en la entrega 8 (sección 8.8 de `autenticacion-centralizada.md`), probada en una base desechable (migraciones sin aplicar en ninguna base real): el reclamo con un código enviado al correo de contacto vincula el perfil; la resolución de los casos en revisión sigue bloqueada (D165):** crear el perfil no crea una cuenta ni envía invitación. La persona puede reclamarlo al iniciar sesión o registrarse, si confirma expresamente que lo reclama y demuestra control de un contacto que ya estaba registrado y es verificable en ese perfil, por ejemplo mediante un código de un solo uso enviado al correo registrado. La coincidencia de datos por sí sola no basta. Si el contacto no estaba verificado, no puede verificarse o existe un conflicto, los registros se mantienen separados y el caso pasa a revisión; no se vinculan automáticamente. Precisa D72, D100, D102 y D137 | Fase 28 (replanificada) |
| D152 | *Precisada por D156.* MFA de la clase `desarrollador`. **Aprobada, sin implementar:** se exige MFA antes de permitir que una cuenta de esa clase entre al panel, por sus privilegios elevados. La clase y el ámbito de desarrollador siguen separados de los administradores de empresa (D148): esta decisión amplía el requisito de MFA a los desarrolladores sin convertirlos en administradores de empresa. Precisa D108, D114 y D148 | Fase 28 (replanificada) |
| D153 | Código inicial y nombres reservados. **Aprobada; implementada en la entrega 2 (`autenticacion-centralizada.md`, sección 8.2), probada en una base desechable, con la migración `20270111120000_codigo_empresa` sin aplicar en ninguna base real:** el subdominio actual se usa como código inicial solo si cumple D146 y no está reservado por D21; en caso contrario, un operador asigna un código válido, único y estable. Al código se le aplica la lista de nombres reservados de D21. El código sigue siendo público, no secreto y no concede acceso; cada solicitud valida la membresía y los permisos correspondientes. Precisa D21, D98, D107, D133 y D146 | Fase 28 (replanificada) y plataforma |
| D154 | *Precisada por D167.* *Precisada por D157, D158 y D159.* Perfiles de clientes inactivos. **Aprobada; implementada en la entrega 1 y probada en una base desechable (desactivar con `clientes.gestionar`, reactivar solo el Administrador de la empresa, historial de pedidos con el perfil inactivo y auditoría; migración del historial sin aplicar en ninguna base real; puntos que ninguna decisión fija en `autenticacion-centralizada.md`, sección 8.1):** desactivar un perfil de cliente conserva el perfil y su historial de pedidos; no borra datos. La cuenta de acceso vinculada sigue funcionando, pero no puede comprar usando ese perfil mientras esté inactivo. El Administrador de la empresa puede reactivarlo. Un teléfono de contacto asociado a un perfil inactivo puede reutilizarse en otro perfil; el teléfono no identifica ni vincula cuentas. El reclamo de perfiles sigue D151. Precisa D110, D111, D137 y D151 y HU-21 | Entrega 1 de `autenticacion-centralizada.md` (sección 8.1) y fase 28 |
| D155 | *Precisada por D157: con el permiso, la Encargada desactiva perfiles, pero no los reactiva.* `clientes.gestionar` y el rol Encargada. **Aprobada; cumplida en la entrega 1 y probada en una base desechable:** el permiso no se asigna por defecto al rol Encargada. El Administrador de la empresa puede asignarlo explícitamente a ese rol en su empresa. El permiso sigue limitado a la empresa y se valida en la API. Precisa D106, D107 y D127 y HU-21 | Entrega 1 de `autenticacion-centralizada.md` (sección 8.1) |
| D156 | *Precisada por D160.* Desarrollador y credenciales de cuentas empresariales. **Aprobada e implementada: la entrega 7 retiró los flujos heredados de credenciales y después se retiró el acceso comercial por defecto; el desarrollador solo conserva los permisos de ámbito `plataforma` (sección 8.29 de `autenticacion-centralizada.md`):** el desarrollador no puede establecer contraseñas ni sustituir el correo de acceso de cuentas empresariales. La recuperación se hace por los flujos aprobados o, si no hay factores disponibles, por el soporte central conforme a D129 y D135. La clase `desarrollador` mantiene el MFA de D152 y no obtiene acceso comercial por defecto. Precisa D101, D117, D123, D129, D135, D148 y D152 | Entregas 6 y 7 y sección 8.29 de `autenticacion-centralizada.md` |
| D157 | Reactivación de perfiles de clientes. **Aprobada; implementada en la entrega 1 y probada en una base desechable:** `POST /api/ventas/clientes/:id/reactivar` queda reservada al Administrador de la empresa. La desactivación sigue disponible para quien tenga `clientes.gestionar`. La API verifica el permiso, la clase de quien actúa y la empresa propietaria del perfil. Precisa D154 y D155 | Entrega 1 de `autenticacion-centralizada.md` (sección 8.1) |
| D158 | Pedidos e historial de un perfil inactivo. **Aprobada; implementada en la entrega 1 y probada en una base desechable:** el perfil no puede usarse para crear pedidos nuevos. Desactivarlo no cancela ni modifica pedidos existentes ni pendientes. La persona que conserva acceso a la cuenta puede consultar su historial de pedidos asociado a ese perfil, aunque esté inactivo. Precisa D154 y HU-19 | Entrega 1 de `autenticacion-centralizada.md` (sección 8.1) |
| D159 | Auditoría del estado de los perfiles. **Aprobada; implementada en la entrega 1 y probada en una base desechable, con la migración `20270109120000_clientes_estado_historial` sin aplicar en ninguna base real:** se registra quién desactivó o reactivó cada perfil y cuándo, sin credenciales ni datos innecesarios. Precisa D154 | Entrega 1 de `autenticacion-centralizada.md` (sección 8.1) |
| D160 | Marca de flujos heredados. **Aprobada; implementada en la entrega 7 (probada en una base desechable, migración sin aplicar en ninguna base real): los flujos heredados y la marca se retiraron de la API:** `@FlujoHeredado` es solo una marca documental, no un control de acceso. D156 no se declara implementada mientras el desarrollador pueda usar esos flujos. La entrega 7 debe retirar esa capacidad mediante controles efectivos en la API cuando estén disponibles los flujos de reemplazo. No se crea un mecanismo alternativo de credenciales. Precisa D156 | Entrega 7 de `autenticacion-centralizada.md` (sección 8) |
| D161 | *Precisada por D169.* Enlace heredado de HU-12. **Aprobada; implementada en la entrega 8 (sección 8.8 de `autenticacion-centralizada.md`): se retiró el enlace automático del registro heredado, lo sustituye el reclamo de D151 y ninguna ruta vincula por coincidencia:** el enlace automático por teléfono se conserva como código heredado solo mientras esté vigente el flujo anterior, y el registro nuevo no puede usarlo. La entrega 8 lo sustituye por el reclamo confirmado de D151; esa sustitución es requisito previo para habilitar el registro nuevo de clientes. Precisa D137, D151 y HU-12 | Entrega 8 de `autenticacion-centralizada.md` (sección 8) |
| D162 | Historia de migraciones de la entrega 1. **Aprobada; procedimiento en `autenticacion-centralizada.md`, sección 8.1:** `20270107120000_roles_administrador_tienda` y `20270108120000_permiso_clientes_gestionar` se conservan intactas. Antes de desplegar se comprueba el historial de migraciones de cada entorno, y el despliegue se detiene si alguno aplicó la versión editada de la primera migración, hasta acordar su reconciliación | Despliegue de la entrega 1 |
| D163 | Cookie de sesión por empresa y contexto por pestaña. **Aprobada el 2026-12-03; implementada como infraestructura en la entrega 4 (`autenticacion-centralizada.md`, sección 8.4) y usada por la entrada central de la entrega 5 (sección 8.5):** en el origen central, cada empresa tiene su propia cookie de sesión `HttpOnly`, `Secure` y `SameSite=Lax`, sin `Domain`, con el código público de la empresa en su nombre. Cada pestaña guarda solo el código en `sessionStorage` y lo envía en un encabezado para elegir cuál de sus cookies usa. El encabezado no autoriza: la API valida en cada solicitud la sesión, la cuenta, la membresía, la empresa y los permisos. Límite: una sesión por empresa en cada navegador. Precisa D50 y D136 | Entrega 4 |
| D164 | *Precisada por D181.* Contacto verificable del perfil de cliente. **Aprobada el 2026-12-14; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real); sección 8.8 de `autenticacion-centralizada.md`:** el perfil puede guardar un correo de contacto opcional, separado del correo de acceso. Un correo ingresado por la empresa no cuenta como verificado hasta que la persona demuestre control mediante un código de un solo uso. Un perfil sin contacto verificable no se puede reclamar automáticamente. Precisa D137, D144 y D151 | Entrega 8 de `autenticacion-centralizada.md` (sección 8) |
| D165 | *Precisada por D175 y D178.* *Precisada por D174: el reclamo ordinario ya no separa perfiles de otra cuenta.* *Precisada por D170 a D172.* Revisión de reclamos conflictivos. **Aprobada el 2026-12-14; implementada, probada en una base desechable (migración `20270118120000_soporte_reclamos_rechazos` sin aplicar en ninguna base real); falta designar a las personas del soporte central; sección 8.9 de `autenticacion-centralizada.md`:** los casos no resolubles automáticamente se mantienen separados y pasan al soporte central de seguridad. Se registran responsable, evidencia revisada, decisión y fecha. Si se pretende volver a vincular cuentas con historiales distintos, se exige una segunda aprobación interna, de acuerdo con D96. La empresa no decide y el sistema no fusiona perfiles ni historiales automáticamente. Precisa D137, D148 y D151 y retoma la segunda aprobación de D96 | Entrega 8 de `autenticacion-centralizada.md` (sección 8) |
| D166 | Alcance de la autorización de promociones. **Aprobada el 2026-12-14; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real); no existe ningún envío de promociones; sección 8.8 de `autenticacion-centralizada.md`:** la autorización es opcional y corresponde a la persona como cliente de una empresa y un perfil específicos. Es independiente de los términos necesarios para comprar, se puede retirar y no se concede por ser empleado, registrarse o comprar. Precisa D79, D138 y D141 | Entrega 8 de `autenticacion-centralizada.md` (sección 8) |
| D167 | *Precisada por D173.* Teléfono duplicado. **Aprobada el 2026-12-14; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real); el registro interno se consulta con un permiso propio de operador; secciones 8.8 y 8.9 de `autenticacion-centralizada.md`:** el alta o la actualización de un perfil de cliente con un teléfono en uso se rechaza con una respuesta genérica que no revela la identidad ni los datos del otro perfil. El detalle queda disponible solo en registros internos autorizados. Precisa D110, D137 y D154 | Entrega 8 de `autenticacion-centralizada.md` (sección 8) |
| D168 | *Precisada por D226 y D228: el registro usa un enlace.* Registro pendiente repetido. **Aprobada el 2026-12-14; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real); sección 8.8 de `autenticacion-centralizada.md`:** una solicitud no verificada no puede cambiar la contraseña ni sustituir datos de acceso. Se mantiene como máximo un registro pendiente por empresa y correo normalizado, la respuesta es genérica y el reenvío del código está limitado. La persona fija o cambia la contraseña solo después de demostrar control del correo. Precisa D102, D138 y D142 | Entrega 8 de `autenticacion-centralizada.md` (sección 8) |
| D169 | Dominio central disponible. **Aprobada el 2026-12-14; implementada en la entrega 8 y probada en una base desechable; sección 8.8 de `autenticacion-centralizada.md`:** con el dominio central configurado, toda compra usa ese flujo. Si el flujo central no está disponible o falta una dependencia requerida, la compra falla de forma cerrada y se explica que se debe intentar después. No se vuelve a HU-12 ni a una compra local. Precisa D58, D102 y D161 | Entrega 8 de `autenticacion-centralizada.md` (sección 8) |
| D170 | Soporte central restringido. **Aprobada el 2026-12-14; implementada, probada en una base desechable (migración `20270118120000_soporte_reclamos_rechazos` sin aplicar en ninguna base real); sección 8.9 de `autenticacion-centralizada.md`:** la revisión de los reclamos conflictivos corresponde a una función central de seguridad, separada de las empresas y del desarrollador. Solo accede a los reclamos y a los datos mínimos para resolverlos; no obtiene acceso general a pedidos ni a datos comerciales. Precisa D148 y D165 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.9) |
| D171 | *Su alcance lo amplía D176: todo perfil con pedidos exige otra persona, también en el primer vínculo.* *Precisada por D176.* *Precisada por D174.* Separación de revisiones. **Aprobada el 2026-12-14; implementada, probada en una base desechable (migración `20270118120000_soporte_reclamos_rechazos` sin aplicar en ninguna base real); sección 8.9 de `autenticacion-centralizada.md`:** una persona revisa el caso y, cuando la vinculación implica historiales distintos, otra persona debe aprobarla. No puede aprobar quien hizo la revisión inicial. Precisa D96 y D165 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.9) |
| D172 | Evidencia de los reclamos. **Aprobada el 2026-12-14; implementada, probada en una base desechable (migración `20270118120000_soporte_reclamos_rechazos` sin aplicar en ninguna base real); sección 8.9 de `autenticacion-centralizada.md`:** se prioriza demostrar control del contacto verificable que ya constaba en el perfil. Sin evidencia suficiente, el caso permanece pendiente y los perfiles siguen separados. No se solicitan documentos de identidad como requisito rutinario. Precisa D86, D151 y D165 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.9) |
| D173 | Minimización de los rechazos telefónicos. **Aprobada el 2026-12-14; implementada, probada en una base desechable (migración `20270118120000_soporte_reclamos_rechazos` sin aplicar en ninguna base real); sección 8.9 de `autenticacion-centralizada.md`:** el registro interno no conserva el teléfono completo. Usa un HMAC con clave para correlacionar eventos sin revelar el número, con la empresa y la versión de la clave. El periodo de retención queda pendiente y debe definirse antes de producción. Precisa D167 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.9) |
| D174 | *Precisada por D175 a D178.* Un perfil por cuenta. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270119120000_correccion_vinculo_perfil` sin aplicar en ninguna base real); sección 8.10 de `autenticacion-centralizada.md`:** una cuenta de cliente solo puede tener un perfil por empresa. Si ya tiene uno, se rechaza cualquier reclamo ordinario de otro: la cuenta conserva su perfil, el otro sigue separado y sin vincular, y ni pedidos ni historiales cambian o se fusionan. El flujo ordinario de reclamos no puede separar un perfil de su cuenta. Un vínculo actual equivocado se corrige solo con una operación excepcional del soporte central, aparte del reclamo, que registra evidencia, responsable, motivo y fecha; si implica cuentas con historiales distintos, exige la segunda aprobación de D96. La empresa no puede ordenar ni ejecutar esa corrección. Precisa D96, D151, D165 y D171 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.10) |
| D175 | *Precisada por D180.* Revinculación solo por soporte. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270120120000_revinculacion_y_contacto_perfil` sin aplicar en ninguna base real); sección 8.11 de `autenticacion-centralizada.md`:** un perfil separado solo puede volver a vincularse mediante el soporte central; nunca por el reclamo normal ni por la empresa. Precisa D151, D165 y D174 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.11) |
| D176 | *Precisada por D184: su primer vínculo también se avisa.* *Se aplica sin excepciones, también al primer vínculo y con el contacto cambiado (sección 8.12).* Perfil con pedidos. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270120120000_revinculacion_y_contacto_perfil` sin aplicar en ninguna base real); sección 8.11 de `autenticacion-centralizada.md`:** toda revinculación de un perfil que tenga pedidos requiere la aprobación de una segunda persona, distinta de quien propone la corrección. Precisa D96, D171 y D174 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.11) |
| D177 | *Precisada por D179, D180 y D182.* Separación a solicitud de la cuenta vinculada. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270120120000_revinculacion_y_contacto_perfil` sin aplicar en ninguna base real); sección 8.11 de `autenticacion-centralizada.md`:** para separar un vínculo sin transferir el perfil, la cuenta actualmente vinculada debe solicitarlo explícitamente, reautenticarse y confirmar la solicitud usando su correo de acceso verificado. El soporte ejecuta la separación y, si el perfil tiene pedidos, se requiere una segunda aprobación. Esto no otorga el perfil a otra cuenta ni mueve pedidos. Sin esa confirmación, el vínculo no cambia. Precisa D172 y D174 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.11) |
| D178 | *Precisada por D181.* Cambios del contacto del perfil. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270120120000_revinculacion_y_contacto_perfil` sin aplicar en ninguna base real); sección 8.11 de `autenticacion-centralizada.md`:** se registra de forma inmutable quién cambió el correo de contacto y cuándo, sin exponer el correo completo al soporte. Un cambio del contacto durante un reclamo invalida el código pendiente y requiere revisión del soporte; no produce una vinculación automática. Precisa D151, D164, D165 y D172 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.11) |
| D179 | *Precisada por D183.* Retiro de una solicitud. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270121120000_retiro_avisos_y_segunda_aprobacion` sin aplicar en ninguna base real); sección 8.12 de `autenticacion-centralizada.md`:** la persona puede retirar una solicitud de separación mientras siga pendiente. Se reautentica como en D182, sin un código adicional al correo (D183). Una operación ya ejecutada no se cancela; cualquier cambio posterior requiere una nueva corrección por soporte. Precisa D177 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.12) |
| D180 | *Precisada por D184 y D185.* Notificaciones. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270121120000_retiro_avisos_y_segunda_aprobacion` sin aplicar en ninguna base real); sección 8.12 de `autenticacion-centralizada.md`:** al separar o revincular un perfil, se notifica al correo de acceso verificado de la cuenta afectada y, cuando corresponda, al de la cuenta que lo recibe. También se avisa a la cuenta que recibe un perfil con pedidos en su primer vínculo por el soporte (D184), y la entrega es al menos una vez (D185). El aviso no incluye detalles de pedidos. Precisa D175 y D177 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.12) |
| D181 | Cambios previos del contacto. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270121120000_retiro_avisos_y_segunda_aprobacion` sin aplicar en ninguna base real); sección 8.12 de `autenticacion-centralizada.md`:** si el correo de contacto del perfil cambió desde que se creó el perfil, el reclamo requiere revisión de soporte y no puede completarse por el flujo automático. Precisa D151, D164 y D178 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.12) |
| D182 | Reautenticación reforzada. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270121120000_retiro_avisos_y_segunda_aprobacion` sin aplicar en ninguna base real); sección 8.12 de `autenticacion-centralizada.md`:** para separar un perfil, la cuenta vinculada debe reautenticarse con contraseña y confirmar con el código al correo de acceso verificado; si la cuenta tiene MFA, también debe presentar un factor vigente. Precisa D177 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.12) |
| D183 | Retiro de una solicitud pendiente. **Aprobada el 2026-12-15; implementada, sin migración: ya lo cumplía la entrega anterior; probada en una base desechable; sección 8.13 de `autenticacion-centralizada.md`:** la cuenta que la inició puede retirarla mientras esté pendiente, con la reautenticación de D182. No requiere un código adicional al correo porque el vínculo no cambia. Una corrección ya ejecutada no se puede retirar; requiere un nuevo caso. Precisa D179 y D182 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.13) |
| D184 | Aviso de primer vínculo con pedidos. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270122120000_avisos_primer_vinculo` sin aplicar en ninguna base real); sección 8.13 de `autenticacion-centralizada.md`:** cuando el soporte complete el primer vínculo de un perfil que tiene pedidos, se envía un aviso al correo de acceso verificado de la cuenta que recibe el perfil. No incluye datos de pedidos. Precisa D176 y D180 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.13) |
| D185 | *Precisada por D201.* *Precisada por D186 a D188.* Entrega de notificaciones. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270122120000_avisos_primer_vinculo` sin aplicar en ninguna base real); sección 8.13 de `autenticacion-centralizada.md`:** el envío mediante outbox se trata como entrega al menos una vez, con un identificador estable por aviso e idempotencia del proveedor cuando exista. Un duplicado de correo puede ocurrir; nunca debe repetir la corrección del vínculo. Precisa D180 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.13) |
| D186 | Límites de personas y reintentos de correo. **Aprobada el 2026-12-15; implementada, probada en una base desechable; sección 8.14 de `autenticacion-centralizada.md`:** D80 limita los fallos de verificación de personas. No determina la cantidad de reintentos de entrega del correo: son contadores y políticas separados. Precisa D80, D142 y D185 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.14) |
| D187 | *Precisada por D189 y D193.* Calendario de reintentos. **Aprobada el 2026-12-15; implementada, probada en una base desechable; sección 8.14 de `autenticacion-centralizada.md`:** los avisos usan reintentos finitos con espera progresiva y variación aleatoria. Los valores iniciales son 60, 300, 900, 3600 y 21600 segundos; se respeta `Retry-After` del proveedor si es mayor. Son valores operativos ajustables con métricas, no una retención ni una regla legal. Precisa D142 y D185 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.14) |
| D188 | *Precisada por D190 a D192.* Reenvío por el soporte. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270123120000_reenvio_avisos_vinculo` sin aplicar en ninguna base real); sección 8.14 de `autenticacion-centralizada.md`:** al agotar los reintentos automáticos, el aviso queda recuperable por el soporte, con registro de quién solicitó el reenvío y cuándo. Reenviar un aviso no repite la operación de negocio. Precisa D180 y D185 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.14) |
| D189 | *Precisada por D196.* Calendario de entrega. **Aprobada el 2026-12-15; implementada, probada en una base desechable; sección 8.15 de `autenticacion-centralizada.md`:** como máximo cinco esperas automáticas, con los tiempos iniciales de D187. No se permiten calendarios de hasta diez esperas de 24 horas. La configuración puede ajustarse con métricas, dentro de los límites de D187. Precisa D187 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.15) |
| D190 | *Precisada por D195.* Permiso para reenviar. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270124120000_limites_reenvio_avisos` sin aplicar en ninguna base real); sección 8.15 de `autenticacion-centralizada.md`:** reenviar avisos de vínculo exige un permiso de operador específico, separado del permiso general para revisar casos. Precisa D170 y D188 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.15) |
| D191 | *Precisada por D194.* Reenvío manual limitado. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270124120000_limites_reenvio_avisos` sin aplicar en ninguna base real); sección 8.15 de `autenticacion-centralizada.md`:** hasta tres reenvíos manuales por aviso en una ventana móvil de 24 horas, con al menos 15 minutos entre reenvíos. Se registra quién y cuándo solicitó cada intento. Precisa D188 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.15) |
| D192 | Destinatario verificado. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270124120000_limites_reenvio_avisos` sin aplicar en ninguna base real); sección 8.15 de `autenticacion-centralizada.md`:** se reenvía únicamente al correo de acceso verificado de la cuenta destinataria. El soporte no puede escribir ni sustituir la dirección. Si no hay correo verificado, el aviso permanece bloqueado y visible hasta que exista uno. Precisa D180 y D188 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.15) |
| D193 | *Precisada por D196.* Variación de espera. **Aprobada el 2026-12-15; implementada, probada en una base desechable; sección 8.15 de `autenticacion-centralizada.md`:** se añade una variación aleatoria de hasta 20 % a cada espera de D187, que solo puede alargar el tiempo. Se respeta `Retry-After` cuando sea mayor. Precisa D187 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.15) |
| D194 | *Precisada por D197.* Auditoría de reenvíos rechazados. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270125120000_plazo_proveedor_y_rechazos_reenvio` sin aplicar en ninguna base real); sección 8.17 de `autenticacion-centralizada.md`:** un reenvío rechazado no consume el límite de reenvíos aceptados ni se cuenta como uno. Los rechazos relevantes para seguridad se registran en una auditoría limitada: operador, aviso, fecha y motivo. No se registran direcciones de correo, códigos, factores ni secretos. Estos registros se limitan para que solicitudes repetidas no saturen la auditoría. Precisa D191 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.16) |
| D195 | Separación del permiso de reenvío. **Aprobada el 2026-12-15; ya la cumple el código de D190, probado en una base desechable (migración `20270124120000_limites_reenvio_avisos` sin aplicar en ninguna base real); sección 8.16 de `autenticacion-centralizada.md`:** `plataforma.avisos_vinculo.reenviar` permanece separado de los permisos de administración de empresas. Se conservan las comprobaciones de MFA, segundo factor y límites de reenvío. Ningún permiso se concede ni se combina automáticamente. Precisa D170 y D190 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.16) |
| D196 | *Precisada por D198, que aprueba el máximo.* Alcance de `Retry-After`. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270125120000_plazo_proveedor_y_rechazos_reenvio` sin aplicar en ninguna base real); sección 8.17 de `autenticacion-centralizada.md`:** se respeta el tiempo indicado por un `Retry-After` válido y nunca se reintenta antes de ese plazo. El límite de D189 aplica al calendario local, no al plazo que pide el proveedor. Si `Retry-After` supera el máximo aprobado para reintentos automáticos, el aviso queda pendiente y señalado para revisión operativa, sin acortar la espera. El valor de ese máximo no está aprobado. Precisa D187, D189 y D193 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.17) |
| D197 | *Precisada por D199.* Detalle de la auditoría de rechazos. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270125120000_plazo_proveedor_y_rechazos_reenvio` sin aplicar en ninguna base real); sección 8.17 de `autenticacion-centralizada.md`:** los reenvíos rechazados relevantes para seguridad se registran con códigos fijos, solo con operador, aviso, fecha y código de motivo. No se guardan texto libre, correos, códigos de verificación, factores ni secretos. El registro tiene límites para que los rechazos no saturen la auditoría, y un rechazo no consume el límite de reenvíos aceptados. La retención queda pendiente de revisión jurídica. Precisa D194 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.17) |
| D198 | *Precisada por D204: la salida de la revisión puede ser conjunta.* *Precisada por D200.* Umbral y alcance del plazo del proveedor. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270125120000_plazo_proveedor_y_rechazos_reenvio` sin aplicar en ninguna base real); sección 8.17 de `autenticacion-centralizada.md`:** el máximo inicial para la programación automática es de 24 horas. Nunca se reintenta antes del plazo válido que indique el proveedor. Si el plazo supera 24 horas, el aviso pasa a revisión operativa, sin acortar el plazo ni reintentar antes: las 24 horas son un umbral para revisión, no un permiso para ignorarlo. El mismo plazo bloquea los reenvíos manuales. La fecha límite se guarda en la base y sobrevive al último intento automático y a los reinicios. El calendario de D189 y su variación no cambian. Precisa D189, D191, D193 y D196 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.17) |
| D199 | Contador de rechazos suprimidos. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270126120000_resultado_incierto_y_plazo_compartido` sin aplicar en ninguna base real); sección 8.18 de `autenticacion-centralizada.md`:** se conservan los topes de la auditoría de rechazos: un registro por operador, aviso y código cada 15 minutos, y 20 por operador y código en 24 horas. Al alcanzar un tope no se guardan eventos, datos sensibles ni texto libre: solo aumenta un contador agregado por motivo y ventana de tiempo, sin correos, códigos, factores ni secretos, y con un número acotado de filas. Los rechazos siguen fuera de la cuota de reenvíos aceptados y la retención queda pendiente de revisión jurídica. Precisa D194 y D197 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.18) |
| D200 | *Precisada por D204 y D205.* Plazo compartido del proveedor. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270126120000_resultado_incierto_y_plazo_compartido` sin aplicar en ninguna base real); sección 8.18 de `autenticacion-centralizada.md`:** la fecha de reanudación de un `Retry-After` válido se guarda en el ámbito real que limita el proveedor (cuenta, credencial o instancia), y la respetan todos los avisos que usan ese ámbito. Se actualiza de forma atómica ante respuestas concurrentes y nunca se acorta. Se conserva D198: hasta 24 horas se programa solo, por encima queda en revisión operativa, y el reenvío manual tampoco se adelanta. Precisa D196 y D198 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.18) |
| D201 | *Precisada por D203.* Resultado incierto de un envío. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270126120000_resultado_incierto_y_plazo_compartido` sin aplicar en ninguna base real); sección 8.18 de `autenticacion-centralizada.md`:** el intento se registra de forma durable antes de llamar al proveedor, con una clave de idempotencia estable si el proveedor la admite. Si no se puede guardar la respuesta, el intento queda con resultado incierto y no se reintenta solo. Si el proveedor permite consultar el resultado, se reconcilia sin duplicar el correo; si no, el aviso queda en revisión operativa con la incertidumbre a la vista, y reenviarlo exige una acción explícita y auditada del soporte. Precisa D185, D187 y D188 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.18) |
| D202 | *Precisada por D203.* Vista general de avisos en revisión. **Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270126120000_resultado_incierto_y_plazo_compartido` sin aplicar en ninguna base real); sección 8.18 de `autenticacion-centralizada.md`:** el soporte encuentra en una sola vista todos los avisos en revisión, además de verlos en cada caso, con el motivo, la fecha límite aplicable y el estado del último intento, sin datos de contacto completos. Usa los permisos existentes del soporte, las acciones que cambian el estado se registran, y ningún permiso se concede automáticamente ni se combina con los de administración de empresas. Precisa D190, D195 y D198 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.18) |
| D203 | *Precisada por D206 y D209.* Cierre de un aviso incierto. **Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270127120000_cierre_y_reanudacion_avisos` sin aplicar en ninguna base real); sección 8.19 de `autenticacion-centralizada.md`:** el soporte puede cerrar sin reenviarlo un aviso con resultado incierto. Solo dice «entrega confirmada» si hay evidencia verificable del proveedor; sin ella dice «cerrado sin reenvío; entrega no confirmada» y nunca afirma que llegó. Exige motivo y guarda de forma inmutable quién, cuándo y la evidencia mínima, sin datos sensibles. No cambia el vínculo, el perfil, la cuenta ni los pedidos. Precisa D188, D201 y D202 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.19) |
| D204 | *Precisada por D209.* Reanudación conjunta de una cola. **Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270127120000_cierre_y_reanudacion_avisos` sin aplicar en ninguna base real); sección 8.19 de `autenticacion-centralizada.md`:** cuando un plazo del proveedor de más de 24 horas deja avisos en revisión, el soporte reanuda en conjunto la cola del ámbito afectado al confirmar que el proveedor volvió a funcionar, sin ir aviso por aviso. Nunca se envía antes del `Retry-After` y la cola sale poco a poco, con la capacidad configurada. Se registra quién, cuándo, el ámbito, el motivo y cuántos avisos. Exige un permiso de operador propio, que no se concede ni se combina con los de empresas, con MFA y segundo factor. Precisa D170, D195, D198 y D200 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.19) |
| D205 | *Precisada por D207 y D208.* Alcance de la pausa compartida. **Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270127120000_cierre_y_reanudacion_avisos` sin aplicar en ninguna base real); sección 8.19 de `autenticacion-centralizada.md`:** todos los correos que usan la misma cuenta, credencial o instancia del proveedor respetan la pausa: avisos, invitaciones, restablecimientos y códigos. La comprobación está en el servicio común de correo y cada ámbito es independiente. No se envía nada vencido: los enlaces y códigos conservan su vencimiento y, si hace falta, se piden de nuevo con los límites existentes. Precisa D80, D131, D196 y D200 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.19) |
| D206 | Permiso para cerrar avisos inciertos. **Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270128120000_permiso_cierre_y_rechazos_soporte` sin aplicar en ninguna base real); sección 8.20 de `autenticacion-centralizada.md`:** cerrar un aviso incierto sin reenviarlo exige el permiso de operador `plataforma.avisos_vinculo.cerrar`, distinto del de reenviar y separado de los de administración de empresas. No se concede automáticamente, conserva MFA y segundo factor, y respeta D203: sin confirmación verificable del proveedor solo cabe «cerrado sin reenvío; entrega no confirmada». Los cierres aceptados quedan en auditoría inmutable. Precisa D190, D195 y D203 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.20) |
| D207 | Respuesta durante la pausa. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.20 de `autenticacion-centralizada.md`:** mientras el proveedor está en pausa, pedir invitaciones, restablecimientos y códigos responde `503` con `Retry-After`, igual al plazo real de reanudación. El estado y el cuerpo son los mismos exista o no la cuenta. No se crea nada ni se gastan los límites propios de esas operaciones, y la limitación general de tráfico sigue vigente y es independiente. Precisa D57 y D205 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.20) |
| D208 | Confirmación del cambio de correo durante la pausa. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.20 de `autenticacion-centralizada.md`:** con el proveedor en pausa no se cambia el correo ni se consume el enlace: responde `503` con `Retry-After`, sin revelar datos de la cuenta. El enlace conserva su hora de vigencia, sin prórroga; si vence durante la pausa, la persona empieza de nuevo el cambio. Precisa D117, D130 y D205 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.20) |
| D209 | *Precisada por D211 a D213.* Auditoría de cierres y reanudaciones rechazados. **Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270128120000_permiso_cierre_y_rechazos_soporte` sin aplicar en ninguna base real); sección 8.20 de `autenticacion-centralizada.md`:** los intentos relevantes rechazados de cerrar avisos o reanudar colas se registran con códigos fijos, sin texto libre, nombres, direcciones, correos, enlaces, códigos ni factores. Tienen límites propios, que son configuración operativa y no heredan los de D197 y D199, y lo suprimido se cuenta de forma agregada. La retención queda pendiente de revisión jurídica. Precisa D197, D199, D203 y D204 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.20) |
| D210 | *Precisada por D215 a D218.* Límite compartido por operación sensible. **Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270129120000_limite_operaciones_y_metricas` sin aplicar en ninguna base real); sección 8.21 de `autenticacion-centralizada.md`:** cada operación sensible tiene su propio límite de solicitudes por IP, guardado en PostgreSQL y compartido entre las instancias de la api, sin servicios externos nuevos. El límite general en memoria se conserva. Los valores de producción son configuración obligatoria, pendiente de calibrar con métricas. Si el almacén no responde, la operación responde 503. Precisa D57, D80 y D207 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.21) |
| D211 | *Precisada por D219.* Alerta por auditoría no registrada. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.21 de `autenticacion-centralizada.md`:** si no se puede registrar el rechazo de una acción del soporte, la api emite una alerta estructurada sin datos personales, correos, códigos ni factores. No se afirma que haya auditoría duradera fuera de PostgreSQL mientras no exista un destino externo configurado y probado. Precisa D197 y D209 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.21) |
| D212 | Métricas de la auditoría. **Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270129120000_limite_operaciones_y_metricas` sin aplicar en ninguna base real); sección 8.21 de `autenticacion-centralizada.md`:** los eventos aceptados, rechazados y suprimidos se cuentan de forma agregada, sin datos sensibles, para calibrar los topes. Los valores iniciales se conservan y no se consideran calibrados. Precisa D199 y D209 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.21) |
| D213 | Sin purga de auditoría antes de la política de retención. **Aprobada el 2026-12-16; cumplida: el código no purga ninguna auditoría; sin código nuevo; sección 8.21 de `autenticacion-centralizada.md`:** no se implementa ninguna purga de auditoría ni se proponen plazos hasta que haya una política de retención con revisión jurídica aprobada, que es requisito de producción. Precisa D173, D197, D199 y D209 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.21) |
| D214 | Copia antes de migrar. **Aprobada el 2026-12-16; regla de despliegue, sin código; sección 8.21 de `autenticacion-centralizada.md`:** un entorno con datos reales exige una copia restaurable y probada antes de migrar. Las bases locales con datos ficticios o de migraciones no la necesitan. La revisión de D162 y `npm run db:roles` después de `npm run db:deploy` valen para todos. Precisa D147 y D162 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.21) |
| D215 | *Precisada por D221, D223 y D224: los dos límites se exigen siempre.* Límite por cuenta o identificador. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.22 de `autenticacion-centralizada.md`:** las operaciones sensibles tienen, además del límite por IP, otro independiente por cuenta, operador o identificador normalizado. Se deben cumplir los dos y nunca se usa una clave combinada. Las claves se guardan protegidas con un secreto propio, la respuesta no revela si la cuenta existe y los umbrales de producción son configuración obligatoria por calibrar. Precisa D80, D142 y D210 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.22) |
| D216 | IP solo desde proxies de confianza. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.22 de `autenticacion-centralizada.md`:** la IP sale únicamente de la cadena de proxies configurados como confiables. En producción hay que indicar sus direcciones, o que no hay proxy: un número de saltos no basta. Precisa D57 y D210 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.22) |
| D217 | *Precisada por D220.* Límite general compartido. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.22 de `autenticacion-centralizada.md`:** en producción el límite general se cuenta en PostgreSQL y se comparte entre las instancias. Conserva 1000 solicitudes por minuto, pendiente de calibrar, y el desarrollo sigue en memoria. Si el almacén no responde, la api responde 503. Precisa D207 y D210 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.22) |
| D218 | *Precisada por D222.* Esperas finitas de PostgreSQL. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.22 de `autenticacion-centralizada.md`:** conectarse, esperar una conexión libre y contar un límite tienen un tiempo máximo, obligatorio en producción. No hay un corte global para las demás consultas. Precisa D57 y D210 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.22) |
| D219 | Interfaz para un destino externo de alertas. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.22 de `autenticacion-centralizada.md`:** las alertas de D211 se pueden entregar a un destino externo mediante una interfaz desacoplada. Sin un destino configurado la api lo dice al arrancar y no se afirma que la entrega sea duradera. Elegirlo es una tarea operativa. Precisa D211 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.22) |
| D220 | Vida y disponibilidad separadas. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.23 de `autenticacion-centralizada.md`:** la api tiene una comprobación de vida, que no depende de PostgreSQL, y otra de disponibilidad, que verifica la base y el almacén de los límites. Solo la de vida puede decidir un reinicio. Sin sus dependencias, la api responde 503. Precisa D210 y D217 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.23) |
| D221 | Rotación de la clave de los límites. **Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270130120000_claves_limites_versionadas` sin aplicar en ninguna base real); sección 8.23 de `autenticacion-centralizada.md`:** la clave que protege los contadores se rota con una activa y hasta tres anteriores. Durante el solapamiento se comprueban los contadores de todas y los intentos nuevos se registran con la activa. Una anterior se retira cuando vencen sus contadores; en producción la api no arranca si se retira antes. Precisa D215 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.23) |
| D222 | Tiempo máximo de las consultas. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.23 de `autenticacion-centralizada.md`:** cada consulta de la api tiene un tiempo máximo por operación, que PostgreSQL cancela, y una red que deja de responder cierra la conexión. No hay un corte global: una operación puede pedir más tiempo. Los valores son técnicos y obligatorios en producción. Precisa D218 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.23) |
| D223 | Sin navegador reconocido. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.24 de `autenticacion-centralizada.md`:** no se crea una cookie ni otro dato del dispositivo que omita límites por IP, identificador o empresa: reconocer un navegador no sustituye la autenticación ni el MFA. D149 (cinco fallos por cuenta en 15 minutos) y D215 (límites independientes por IP e identificador, ambos exigidos) se mantienen. Rechaza la propuesta de la sección 8.23. Precisa D80, D149 y D215 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.24) |
| D224 | *Precisada por D229 y D230.* Los límites por empresa son de capacidad. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.24 de `autenticacion-centralizada.md`:** ningún contador compartido por empresa bloquea credenciales: el inicio de sesión, la reautenticación, la verificación de MFA y de códigos y el consumo de enlaces se limitan por cuenta, cuando se conoce, y por IP. Los límites por empresa quedan para la capacidad (registros, reclamos y emisión de enlaces), en contadores aparte. Precisa D142, D149 y D215 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.24) |
| D225 | Salida del titular. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.24 de `autenticacion-centralizada.md`:** completar un restablecimiento, con el enlace enviado al correo verificado y el MFA que exija la cuenta, quita solo el bloqueo por fallos de inicio de sesión de esa cuenta. Pedirlo no quita nada. No cambia los contadores por IP, los límites generales ni los del propio restablecimiento, y las respuestas siguen siendo genéricas. Precisa D80, D101 y D149 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.24) |
| D226 | *Precisada por D228.* Los códigos nuevos no reinician los fallos. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.24 de `autenticacion-centralizada.md`:** pedir un código invalida el anterior y gasta su límite de emisión, pero los fallos de verificación de la cuenta y de la IP siguen acumulándose en su ventana. Precisa D80 y D168 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.24) |
| D227 | Bloqueos repetidos medidos, sin cambiar los límites. **Aprobada el 2026-12-16; implementada, probada en una base desechable (migraciones sin aplicar en ninguna base real); sección 8.25 de `autenticacion-centralizada.md`:** D80, D149 y D215 se conservan y nada los omite. Los bloqueos por cinco fallos y los bloqueos repetidos de la misma cuenta se miden y generan alertas, con la cuenta protegida por el HMAC de los límites y sin guardar el correo. La salida del titular sigue siendo D225. Aceptar este riesgo temporal o adoptar otro factor alternativo es una decisión operativa **pendiente**, que hace falta antes de producción. Precisa D80, D149 y D225 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.25) |
| D228 | *Precisada por D231 (30 minutos) y D233.* El registro se verifica con un enlace. **Aprobada el 2026-12-16; implementada, probada en una base desechable (migraciones sin aplicar en ninguna base real); sección 8.25 de `autenticacion-centralizada.md`:** el registro de clientes se verifica con un enlace aleatorio de un solo uso, ligado al propósito, la cuenta y la empresa, con vencimiento y guardando solo su hash, en lugar de un código de baja entropía. Emitir otro invalida el anterior sin reiniciar fallos ni límites. Se conservan los límites de emisión por IP, destinatario e identificador, y la respuesta genérica. Precisa D138, D168 y D226 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.25) |
| D229 | *Precisada por D232 y D234.* Capacidad de correo repartida. **Aprobada el 2026-12-16; implementada, probada en una base desechable (migraciones sin aplicar en ninguna base real); sección 8.25 de `autenticacion-centralizada.md`:** unas pocas solicitudes no deben consumir la capacidad de una empresa: se limita por origen y por destinatario, la capacidad compartida se reparte con justicia y un límite global protege al proveedor y al sistema. Los valores son configuración operativa pendiente de calibrar. Precisa D142 y D224 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.25) |
| D230 | Detección de intentos repartidos. **Aprobada el 2026-12-16; implementada, probada en una base desechable (migraciones sin aplicar en ninguna base real); sección 8.25 de `autenticacion-centralizada.md`:** la api detecta y mide muchos identificadores desde una IP y muchos orígenes contra una empresa, con huellas HMAC o totales, sin correos ni direcciones IP en claro. Detectar no bloquea: no hay un bloqueo de autenticación por empresa. Las alertas usan la interfaz de D219. Precisa D219 y D224 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.25) |
| D231 | Vigencia del enlace de registro. **Aprobada el 2026-12-16; implementada, probada en una base desechable; migración `20270201120000_vigencia_enlace_registro`; sección 8.26 de `autenticacion-centralizada.md`:** el enlace de registro de clientes, aleatorio de 256 bits, de un solo uso y guardado como hash, vence a los 30 minutos. Emitir otro invalida el anterior y conserva los límites de emisión e intentos. No cambia la vigencia de invitaciones, restablecimientos ni otros enlaces. Precisa D228 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.26) |
| D232 | *Precisada por D234: el cupo es independiente por empresa y por tipo de operación.* Un excedente por destinatario en 24 horas. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.26 de `autenticacion-centralizada.md`:** cuando se agota el cupo ordinario de una empresa, cada destinatario normalizado usa como máximo una emisión excedente en una ventana móvil de 24 horas, contada de forma atómica y con su correo protegido por HMAC. El excedente sigue sujeto a los límites por IP y al global por hora, y reutiliza las reglas por operación de D229. Precisa D229 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.26) |
| D233 | Protección del token en la URL. **Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración; sección 8.26 de `autenticacion-centralizada.md`:** los enlaces se envían solo por HTTPS, con un origen tomado de los dominios permitidos y nunca de un `Host` sin validar. El token no llega a `Referer`, registros, analítica ni recursos externos: la web usa `Referrer-Policy: no-referrer`, la página de confirmación no carga scripts ni recursos de terceros y la URL se limpia. Se conservan el uso único, el vencimiento, el hash y los límites de consumo de D228. Precisa D124 y D228 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.26) |
| D234 | Excedente por empresa, destinatario y operación. **Aprobada el 2026-12-16; implementada, probada por HTTP con dos empresas en una base desechable; sin migración; sección 8.26 de `autenticacion-centralizada.md`:** el cupo excedente de correos es independiente por empresa, destinatario y tipo de operación: un correo excedente por destinatario cada 24 horas para cada tipo (registro, restablecimiento y reclamo). Los contadores usan HMAC, no guardan el correo en claro y no sustituyen el límite global de correos. Por tanto, el destinatario puede recibir hasta tres correos excedentes al día por empresa, uno por cada tipo. Precisa D229 y D232 | Entrega 8 de `autenticacion-centralizada.md` (sección 8.26) |
| D235 | *Precisada por D293.* Aceptación en el primer acceso central. **Aprobada el 2026-12-16; implementada y probada en una base desechable; revisión jurídica de los textos pendiente; sección 8.27 de `autenticacion-centralizada.md`:** las cuentas heredadas aceptan los términos y el aviso de tratamiento vigentes en su primer acceso central, antes de crear la sesión central o permitir el acceso al panel. Se registran la empresa, la versión y la fecha. Si ya existe una aceptación de la versión vigente, no se pide otra vez. Los textos siguen sujetos a revisión jurídica (D140, D150). Precisa D138 y D147 | Entrega 9 de `autenticacion-centralizada.md` (sección 8.27) |
| D236 | *Precisada por D292.* Reversión después de la aceptación. **Aprobada el 2026-12-16; implementada en la entrega 9 y probada en una base desechable, sin ejecutar en ningún entorno; sección 8.27 de `autenticacion-centralizada.md`:** revertir la migración de una empresa cancela las invitaciones pendientes y cierra esa migración. Quien ya aceptó conserva su correo verificado, la contraseña que estableció, sus aceptaciones, sus datos y su historial. El hash de la contraseña anterior no se guarda ni se restaura. Precisa D134 y D147 | Entrega 9 de `autenticacion-centralizada.md` (sección 8.27) |
| D237 | *Precisada por D292.* *Precisada por D284, D287 y D288.* *Precisada por D238 y D239.* Cuentas sin correo, sesión ni factores. **Aprobada el 2026-12-16; implementada en parte, sin probar ni desplegar: solo para cuentas con las pruebas de D284; para las demás no hay vía (D287); sección 8.30 de `autenticacion-centralizada.md`:** antes de retirar el acceso por teléfono, las cuentas sin correo, sesión ni factores pasan a revisión central (D86, D121, D129, D135). Cada caso exige la revisión y la aprobación de dos personas autorizadas distintas, y registra responsables, evidencia, motivo, decisión y fecha. No se pide documento de identidad como requisito rutinario. La cuenta no obtiene acceso central hasta completar la revisión. La retención y la designación del equipo son tareas operativas. Precisa D86, D121, D129, D135 y D147 | Contracción de `autenticacion-centralizada.md` (sección 8.27) |
| D238 | *Precisada por D284 y D287.* *Precisada por D239.* Correo sin verificar o sin control demostrable. **Aprobada el 2026-12-16; implementada en parte, sin probar ni desplegar: solo para cuentas con las pruebas de D284; para las demás no hay vía (D287); sección 8.30 de `autenticacion-centralizada.md`:** la revisión central de D237 abarca también las cuentas cuyo correo está guardado pero no está verificado, o cuando no puede demostrarse que la persona lo controla. Rigen las mismas dos personas autorizadas distintas, y la identidad se comprueba conforme a D86, D121, D129 y D135, sin documento de identidad como medio rutinario. Se registran solo el método de comprobación, el resultado, el motivo necesario, las personas responsables y las fechas: nunca archivos de identidad, secretos, códigos ni evidencia personal en claro. Si se aprueba una dirección nueva, la persona debe demostrar que la controla antes de tener acceso central. El acceso central sigue bloqueado hasta completar la revisión y verificar el correo. El proceso no cambia ni fusiona perfiles, cuentas o historiales. Precisa D237 | Contracción de `autenticacion-centralizada.md` (sección 8.27) |
| D239 | *Precisada por D292.* *Precisada por D284, D285 y D287.* Comprobación de identidad en recuperaciones centrales. **Aprobada el 2026-12-16; implementada en parte, sin probar ni desplegar: permisos, auditoría y dos aprobaciones, solo con las pruebas de D284; ningún documento, llamada ni confirmación permite aprobar (D285, D287); equipo sin designar; sección 8.30 de `autenticacion-centralizada.md`:** el soporte central es un equipo de Almacenity, separado de los Administradores de las empresas, con permisos limitados y auditoría, sin acceso general a datos comerciales. Si existe una sesión activa o un factor previamente verificado, se intenta usar primero. Sin sesión ni factores, dos personas autorizadas y distintas del soporte central revisan y aprueban el caso con evidencia independiente que ya existía antes de la solicitud. Una llamada al teléfono heredado o la confirmación de un Administrador de la empresa son solo evidencia corroborativa: ni por separado ni juntas bastan para aprobar, porque el teléfono nunca se verificó y la empresa no puede decidir la recuperación. Como último recurso, y solo si es necesario, el soporte puede revisar presencialmente un documento de identidad: no se exige de forma rutinaria ni se conserva copia, y se registran únicamente el método y el resultado de la comprobación. Verificar un correo nuevo demuestra control de ese correo, pero no demuestra por sí solo la titularidad de la cuenta. Si la identidad no se puede comprobar con esos medios, la recuperación no se aprueba: la cuenta conserva el acceso heredado mientras exista, no se habilita su acceso central y no se retira el teléfono para esa cuenta hasta resolver el caso. La designación del equipo, los límites de acceso y la revisión jurídica de la retención son tareas operativas pendientes. Precisa D86, D121, D129, D135, D148, D237 y D238 | Contracción de `autenticacion-centralizada.md` (sección 8.27) |
| D240 | *Precisada por D284 a D288.* Matriz de evidencia para recuperaciones centrales. **Aprobada el 2026-12-16; cumplida con la matriz de D284 a D288, implementada, sin probar ni desplegar; sección 8.30 de `autenticacion-centralizada.md`:** no se aprueban recuperaciones con criterios improvisados caso por caso. La recuperación requiere una matriz de evidencia aprobada, con criterios distintos para empleados, Administradores de tienda, Administradores de la empresa y Administradores únicos. La evidencia admisible debe ser independiente, verificable y anterior a la solicitud. La llamada al teléfono heredado y la confirmación de la empresa solo corroboran y no bastan por sí solas. Dos personas autorizadas y distintas del soporte revisan y aprueban. Si no hay evidencia admisible, no se concede acceso central ni se retira el acceso heredado por teléfono hasta resolver el caso. El documento de identidad solo puede considerarse como recurso excepcional, sin guardar una copia, y no es un requisito rutinario. Precisa D237, D238 y D239 | Contracción de `autenticacion-centralizada.md` (sección 8.27) |
| D241 | *Precisada por D284 a D287.* Contacto de recuperación y evidencia corroborativa. **Aprobada el 2026-12-16; implementada, sin probar ni desplegar; matriz aprobada con D284 y D285, y sin vía excepcional (D287); sección 8.30 de `autenticacion-centralizada.md`:** un código enviado a un contacto de recuperación puede servir como vía de recuperación únicamente si ese contacto se registró y verificó antes de la solicitud y no es el mismo que se intenta cambiar. Para el Administrador único, ese contacto debe ser independiente de la empresa. P2, P4, P6 y P8 de la propuesta (documentos laborales, historial de asignación de rol, registros del responsable y registros públicos) son corroborativas: por sí solas no demuestran que quien solicita sea titular de la cuenta y no bastan para aprobar. Una cuenta heredada sin factor ni contacto de recuperación verificado previamente permanece bloqueada para el acceso central, y no se retira su acceso heredado por teléfono mientras no exista una vía alternativa aprobada y comprobable. La aprobación de dos personas de soporte no sustituye la evidencia. La matriz sigue siendo una propuesta pendiente de aprobación, y P1 a P8 no están aprobadas. La vía excepcional para cuentas sin factores ni contactos previos sigue pendiente, incluidas su evaluación de riesgos y su revisión jurídica. Precisa D239 y D240 | Contracción de `autenticacion-centralizada.md` (sección 8.27) |
| D242 | *Precisada por D284 a D288.* Registro y uso del contacto de recuperación. **Aprobada el 2026-12-16; registro y cambio del contacto implementados con D245 y probados en una base desechable (sección 8.27); su uso para recuperar, implementado sin probar ni desplegar; matriz aprobada con D284; sección 8.30 de `autenticacion-centralizada.md`:** en el alcance de D240 (empleados, Administradores de tienda, Administradores de la empresa y Administradores únicos), un código enviado a un contacto de recuperación puede ser evidencia suficiente para recuperar la cuenta si el contacto se registró y verificó antes de la solicitud y no es el que se intenta cambiar. El contacto se registra mientras la persona todavía tiene acceso a la cuenta, con reautenticación y verificación del contacto. Cambiarlo exige reautenticación y verificar el nuevo, y se notifica el cambio a los contactos pertinentes; un período de espera u otros factores quedan por decidir si no están en las decisiones existentes. El contacto del Administrador único debe ser independiente de la empresa. La recuperación sigue requiriendo la revisión y aprobación de dos personas autorizadas y distintas del soporte. Los registros laborales, las asignaciones de rol, las confirmaciones de la empresa y los registros públicos solo corroboran: no sustituyen el contacto verificado ni bastan por sí solos. Las cuentas heredadas sin factor ni contacto de recuperación verificado previamente siguen bloqueadas para el acceso central y conservan el acceso heredado por teléfono hasta que se apruebe otra vía, sin excepciones caso por caso. No incluye las cuentas de clientes ni la clase `desarrollador`, que siguen pendientes. Precisa D240 y D241 | Contracción de `autenticacion-centralizada.md` (sección 8.27) |
| D243 | *Precisada por D284, D286 y D288.* AAL2 como objetivo de las cuentas administrativas. **Aprobada el 2026-12-17; códigos guardados corregidos, con el tope de fallos seguidos de D244 (sección 8.27); recuperación con dos pruebas implementada, sin probar ni desplegar; AAL2 sin evaluar; sección 8.30 de `autenticacion-centralizada.md`:** Almacenity adopta AAL2 de NIST SP 800-63B como nivel objetivo para las cuentas del Administrador de la empresa, el Administrador de tienda y el Administrador único. No significa que ya lo cumpla: hay que evaluar e implementar todos los controles aplicables, no solo la recuperación. Recuperar una de esas cuentas requiere dos pruebas obtenidas por métodos distintos: el código al contacto de recuperación de D242 y un código de recuperación guardado, de un solo uso, que cumpla los requisitos aplicables de NIST. La aprobación de dos personas autorizadas y distintas del soporte es adicional y no reemplaza ninguna de las dos pruebas. No se da por hecho que los códigos actuales califiquen: antes de usarlos en este flujo se comprueba que cumplen los requisitos de NIST, incluidos entropía suficiente, almacenamiento seguro, uso único y reemplazo y aviso después de usarlos; si no califican, se corrigen antes de habilitar la recuperación AAL2. Así limita D242: en estas cuentas, el código al contacto es necesario, pero ya no basta. Las demás cuentas cubiertas por D240 conservan D242 tal como está. No incluye las cuentas de clientes ni la clase `desarrollador`. Siguen pendientes los tipos de contacto, el período de espera, los contactos que reciben avisos y el registro desde una sesión heredada. Precisa D240 y D242 | Contracción de `autenticacion-centralizada.md` (sección 8.27) |
| D244 | Límite de fallos consecutivos de los códigos guardados. **Aprobada el 2026-12-17; implementada y probada en una base desechable; migración sin aplicar en ninguna base real; sección 8.27 de `autenticacion-centralizada.md`:** el conjunto de códigos de recuperación de cada cuenta admite como máximo 100 intentos fallidos consecutivos. Los fallos cuentan en conjunto para todos los códigos de esa cuenta; esperar 15 minutos o generar códigos nuevos no reinicia el contador. Al alcanzar 100 fallos se deshabilita únicamente el conjunto de códigos de recuperación: no se bloquea la cuenta ni se deshabilitan las passkeys, el TOTP u otros autenticadores. Un código válido reinicia el contador; un código utilizado se consume una sola vez y recibe su reemplazo como ya se diseñó. Generar un conjunto nuevo después de reautenticarse con otro factor válido reinicia el contador. Se conserva el límite vigente de cinco fallos por cuenta en 15 minutos como freno temporal, independiente del contador consecutivo. Un conjunto deshabilitado no se reactiva manualmente ni se eluden las pruebas exigidas por D243. Si la persona no conserva otro factor válido, su acceso central permanece bloqueado hasta que exista una vía aprobada que permita verificarla; esa vía sigue sin definir. Precisa D243 | Contracción de `autenticacion-centralizada.md` (sección 8.27) |
| D245 | *Precisada por D286.* Correos de recuperación. **Aprobada el 2026-12-17; registro, verificación, cambio y espera implementados y probados en una base desechable; migración sin aplicar en ninguna base real; la recuperación que los usa, implementada sin probar (sección 8.30); la unicidad de las direcciones la fija D246; sección 8.27 de `autenticacion-centralizada.md`:** el canal inicial de recuperación es un correo electrónico secundario, distinto del correo de acceso; no se implementan SMS ni otros canales hasta que haya una decisión y un proveedor configurado. Las cuentas administrativas admiten al menos dos direcciones de recuperación verificadas y pueden recibir avisos en al menos dos direcciones verificadas. Agregar o cambiar una dirección requiere sesión central, reautenticación y verificar la dirección; en las cuentas administrativas exige también MFA reciente, y una sesión heredada que solo se autenticó con teléfono no permite registrar ni cambiar estos contactos. Una dirección nueva o cambiada no puede usarse para recuperar la cuenta durante las 24 horas siguientes a su verificación, y la anterior sigue disponible hasta que la nueva pueda usarse, siempre que exista una anterior verificada. Al agregar o cambiar una dirección se avisa a las direcciones verificadas anteriores y a la nueva, sin códigos ni secretos. El contacto usado en una recuperación de D242 debe estar verificado, ser anterior a la solicitud y haber superado la espera; en las cuentas administrativas se aplican además el código guardado de D243 y las dos aprobaciones independientes del soporte. Los clientes y la clase `desarrollador` siguen fuera del alcance de D242 y D243. No significa que el sistema cumpla AAL2. Precisa D242 y D243 | Contracción de `autenticacion-centralizada.md` (sección 8.27) |
| D246 | Unicidad de las direcciones de recuperación. **Aprobada el 2026-12-17; implementada y probada en una base desechable; migración sin aplicar en ninguna base real; sección 8.27 de `autenticacion-centralizada.md`:** dentro de una empresa, una dirección de recuperación solo puede pertenecer a una cuenta, y no puede coincidir con el correo de acceso de ninguna cuenta de esa misma empresa, incluida la cuenta que intenta registrarla. Se permiten coincidencias entre empresas: no se consulta ni se impone unicidad entre ellas. Si una dirección ya está en uso, la API responde de forma genérica y no revela qué cuenta la registró. No se aceptan duplicados, tampoco por carreras de solicitudes concurrentes. Precisa D245 | Contracción de `autenticacion-centralizada.md` (sección 8.27) |
| D247 | Invitaciones y conflictos de direcciones. **Aprobada el 2026-12-17; invitaciones implementadas y probadas en una base desechable, sin migración nueva; la recuperación central de quien no pueda autenticarse, implementada sin probar y solo con las pruebas de D284 (sección 8.30); sección 8.27 de `autenticacion-centralizada.md`:** la ruta de invitación responde con el mismo código HTTP y el mismo cuerpo genérico si el correo está libre o ya está en uso dentro de la empresa, sin revelar si está en uso ni por qué cuenta. A una dirección en uso no se le crea una invitación ni se le envía un enlace; se conservan los límites de solicitudes, las validaciones y los controles de autorización, y se evitan diferencias de tiempo evidentes. La interfaz tampoco revela el resultado interno. Cada titular resuelve sus propios conflictos cambiando su correo con el flujo autenticado y verificado que corresponda: el del correo de recuperación o el del correo de acceso. Ni el Administrador de la empresa ni el soporte pueden reasignar, liberar o cambiar manualmente el correo de otra persona para superar el conflicto. La migración sigue deteniéndose si detecta conflictos: no se elige un titular automáticamente ni se alteran los datos para continuar. Si un titular no puede autenticarse, el caso queda bloqueado hasta que esté disponible el proceso de recuperación aprobado. Precisa D246 | Contracción de `autenticacion-centralizada.md` (sección 8.27) |
| D248 | Invitaciones y registro heredado sin revelar correos. **Aprobada el 2026-12-17; implementada y probada en una base desechable, sin migración nueva; precisada por D249 a D251; sección 8.27 de `autenticacion-centralizada.md`:** ni la lista de cuentas, sus fichas, búsquedas, filtros y contadores, ni las acciones sobre invitaciones permiten deducir si un correo pedido en una invitación ya pertenece a una cuenta. Para quien invita, toda solicitud válida queda en el mismo estado genérico, genere o no una invitación, sin exponer el resultado en campos auxiliares, filtros, contadores, mensajes, tiempos claramente distintos ni errores de entrega, y las invitaciones legítimas siguen funcionando hasta completar el alta. Los errores técnicos de entrega quedan observables para la operación autorizada, sin correos completos, titularidad de cuentas ni el motivo del conflicto para el personal de la empresa. El registro heredado de clientes responde igual con un correo libre o en uso (mismo código HTTP, cuerpo genérico y tiempo razonablemente uniforme), no crea una cuenta duplicada para ese correo, no revela la cuenta existente ni cambia el vínculo de un perfil, y mantiene un canal seguro por el correo para que quien lo controla siga con el flujo correcto. Se usan los registros existentes en vez de guardar datos personales nuevos. Precisa D247 | Contracción de `autenticacion-centralizada.md` (sección 8.27) |
| D249 | Registro de clientes solo por correo. **Aprobada el 2026-12-17; implementada y probada en una base desechable, sin migración nueva; sección 8.27 de `autenticacion-centralizada.md`:** registro de clientes solo por correo: un cliente crea su cuenta de acceso con su correo electrónico; el teléfono es un dato de contacto y no crea por sí solo una cuenta de acceso. El registro usa el flujo central por correo, con su verificación y las aceptaciones legales que exige el diseño. Si el correo ya pertenece a una cuenta de la empresa, no se crea otra cuenta ni se alteran cuentas o perfiles existentes, y la persona puede seguir por el inicio de sesión seguro y completar su perfil. La respuesta pública es indistinguible con un correo libre o en uso (mismo código HTTP, mismo cuerpo y comportamiento razonablemente uniforme), y los mensajes laterales son neutros: no revelan si existe una cuenta, qué empresa la tiene ni sus datos. Se conservan los límites existentes y no se envían enlaces ni códigos que permitan controlar una cuenta ajena. Precisa D248 en el registro heredado, que creaba una cuenta por teléfono y descartaba el correo | Contracción de `autenticacion-centralizada.md` (sección 8.27) |
| D250 | Solicitudes de invitación. **Aprobada el 2026-12-17; implementada y probada en una base desechable, con la migración `20270207120000_solicitudes_invitacion` sin aplicar en ninguna base real; sección 8.27 de `autenticacion-centralizada.md`:** seguimiento de solicitudes de invitación sin revelar su resultado: el personal autorizado puede seguir, reintentar, anular y corregir sus solicitudes de invitación, sin que la presencia, ausencia, estado o resultado de entrega permita deducir si el correo ya pertenece a una cuenta fuera de su alcance. Toda solicitud válida muestra un estado genérico equivalente, se haya generado o no una invitación, sin el motivo interno, la ocupación, la cuenta propietaria ni los errores de entrega. La gestión usa identificadores opacos y las respuestas a anular, corregir o reintentar son genéricas. Solo se guardan los datos necesarios para ofrecer la función. Los errores técnicos de entrega siguen observables para la operación autorizada, sin correos completos ni el estado de ocupación para el personal de la empresa. Precisa D248, que había dejado sin seguimiento las invitaciones | Contracción de `autenticacion-centralizada.md` (sección 8.27) |
| D251 | Rol de las invitaciones. **Aprobada el 2026-12-17; implementada y probada en una base desechable; sección 8.27 de `autenticacion-centralizada.md`:** integridad del rol al reintentar invitaciones: un Administrador de tienda no puede modificar, degradar, reemplazar ni invalidar una invitación creada por un Administrador de la empresa con un rol de mayor acceso. Reintentar una invitación no cambia el rol ni otros permisos y respeta la autorización de quien actúa sobre esa invitación. Si no puede operar sobre ella, la respuesta es genérica, sin el motivo ni el rol existente. Precisa D248, con la que repetir una invitación desde la tienda la dejaba con el rol «Empleado» | Contracción de `autenticacion-centralizada.md` (sección 8.27) |
| D252 | Administración del vínculo con Google. **Aprobada el 2026-12-18; implementada y probada en una base desechable con un Google simulado, con la migración `20270209120000_version_minima_token` sin aplicar en ninguna base real; sección 8.28 de `autenticacion-centralizada.md`:** la persona titular puede vincular o desvincular Google desde su cuenta autenticada. Ambas acciones exigen reautenticación reciente con las credenciales de Almacenity y, si la cuenta requiere MFA, un factor MFA vigente; la sesión de Google que se vincula o se quita no sirve como única reautenticación. Cada vínculo o desvínculo invalida las sesiones existentes de esa cuenta y genera un aviso por los canales verificados disponibles. Al completar un restablecimiento de contraseña se elimina el vínculo de Google y se revocan las sesiones existentes; la persona puede volver a vincular Google después de recuperar el acceso. La contraseña se conserva como método de acceso y el vínculo con Google no sustituye las credenciales propias de la cuenta. La operación es atómica respecto a vínculos, versión de credenciales y sesiones: una vinculación concurrente con el restablecimiento no puede dejar un vínculo no autorizado activo. Precisa D109 y D225, cuyos textos se conservan | Entrega 10 de `autenticacion-centralizada.md` (sección 8.28) |
| D253 | Google al cambiar la contraseña. **Aprobada el 2026-12-18; implementada y probada en una base desechable con un Google simulado, sin migración nueva; sección 8.28 de `autenticacion-centralizada.md`:** cuando la persona cambia y confirma correctamente su contraseña desde su perfil, también se desvincula Google. Ocurre únicamente al completar el cambio: si la solicitud falla, se rechaza o no cambia la contraseña, el vínculo se conserva. Al completarlo se elimina el vínculo, se revocan todas las sesiones y los JWT heredados de la cuenta y se envía un aviso a los correos verificados disponibles, sin datos de Google. Después, la persona puede vincular Google otra vez con el flujo aprobado. El restablecimiento de D252 no cambia. Amplía D252, cuyo texto se conserva | Entrega 10 de `autenticacion-centralizada.md` (sección 8.28) |
| D254 | Precio pactado. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.4:** cada suscripción conserva el precio pactado por la empresa, aunque cambie el precio del plan. Los dos planes siguen siendo mensuales y en COP, con límites de usuarios, productos activos y almacenamiento de fotos. Precisa D4 | Fase 18 |
| D255 | Cambio de plan y corrección de una suscripción. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.4:** se cierra la suscripción anterior con motivo y fecha y se crea otra. Se conserva el historial y no se borran registros. Precisa D4 | Fase 18 |
| D256 | Periodo de la suscripción. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.4:** es mensual, desde el aniversario de contratación y pagado por adelantado. Precisa D4 | Fases 18 y 20 |
| D257 | Cobros manuales. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.4:** se registran con monto, fecha, referencia, periodo cubierto y operador. No hay pagos parciales al inicio. Se corrigen con una anulación auditada. Precisa D4 | Fase 18 |
| D258 | Estado comercial. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.4:** se deriva de los pagos y los vencimientos, y no se puede cambiar a mano. Es distinto del estado operativo (D20) | Fases 18 y 20 |
| D259 | Límites del plan. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.4:** al alcanzar un límite no se pueden crear recursos nuevos, pero los existentes se conservan y se administran. Ningún límite numérico se activa hasta aprobarlo: los planes siguen vacíos y sin nombres, precios, límites, impuestos ni periodo de prueba inventados. Precisa D4 | Fase 18 |
| D260 | Orden de las fases 19 y 20. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.4:** la fase 20 depende de la 18, no de la 19, para que la gracia y la suspensión por impago funcionen con cobros manuales. La pasarela queda fuera de alcance hasta validar la recurrencia con esos cobros. Cambia la dependencia de la tabla de fases; no cambia D4 ni D5 | Fases 19 y 20 |
| D261 | Suspensión automática por impago. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.4:** cada suspensión automática registra su origen y su causa. Precisa D5 | Fase 20 |
| D262 | Reactivación por pago. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.4:** un pago solo puede reactivar una empresa suspendida automáticamente por impago, nunca una suspendida a mano. Precisa D5 | Fase 20 |
| D263 | Planes sin cargar. **Aprobada el 2026-12-18; se cumple, sección 10.5:** la lista de planes sigue vacía hasta aprobar sus nombres, precios, límites, impuestos y periodo de prueba. No se cargan valores ficticios ni se activan restricciones comerciales con valores sin aprobar. Precisa D4 y D259 | Fase 18 |
| D264 | Qué cuenta como usuario. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.5:** solo las cuentas activas del personal. No cuentan los clientes ni las invitaciones pendientes. Precisa D259 | Fase 18 |
| D265 | Límites contratados. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.5:** cada suscripción guarda los límites contratados, además del precio pactado. Cambiar el plan no altera los de una suscripción vigente. Precisa D254 y D259 | Fase 18 |
| D266 | Cambio de plan. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.5:** cierra el ciclo anterior y abre otro en la fecha efectiva. Los pagos y las deudas no se transfieren automáticamente; cualquier saldo se registra de forma explícita y auditable. Precisa D255 | Fase 18 |
| D267 | Terminación de una suscripción. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.5:** se puede terminar con motivo y fecha efectiva, conservando el historial y sin borrarla. No define qué pasa después con la empresa (D7). Precisa D255 | Fase 18 |
| D268 | Periodos suspendidos. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.5:** no se acumula deuda por los periodos en que el servicio estuvo suspendido. Al reactivar empieza un periodo nuevo pagado, salvo que una decisión aprobada disponga otra cosa. Precisa D5, D256 y D262 | Fases 18 y 20 |
| D269 | Suspensiones manuales y automáticas. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.5:** se mantienen diferenciadas, y un pago solo revierte la automática por impago. Reafirma D261 y D262 | Fase 20 |
| D270 | Avisos de la suscripción. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar y sin proveedor de correo; sección 10.5:** antes de activar cobros, el Administrador de la empresa recibe avisos de vencimiento, inicio y fin de la gracia, suspensión y confirmación del pago. Precisa D5 | Fase 20 |
| D271 | Límite de almacenamiento. **Aprobada el 2026-12-18; herramienta de medición implementada y probada en una base desechable, sin ejecutar en ninguna base real; sección 10.5:** primero se mide el almacenamiento real de las fotos y, hasta entonces, ese límite no se exige. Precisa D259 | Fase 18 |
| D272 | Pasarela. **Aprobada el 2026-12-18; sin implementar:** sigue fuera de alcance hasta validar los cobros manuales con clientes piloto y definir el criterio aprobado de validación. Precisa D260 | Fase 19 |
| D273 | Gracia y anulación de cobros. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.5:** los siete días de gracia cuentan desde el vencimiento real, no desde que se registró la suscripción. Al anular un cobro se recalcula de inmediato el estado comercial y se aplica la suspensión que corresponda, sin esperar la revisión de cada hora. Precisa D5, D257 y D261 | Fases 18 y 20 |
| D274 | Suspensión manual y tiempo pagado. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.6:** una suspensión manual no pausa ni extiende el tiempo ya pagado. Precisa D256 y D269. No cambia D268: los periodos suspendidos no acumulan deuda | Fases 18 y 20 |
| D275 | Liquidación de saldos. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.6:** los saldos son informativos. Solo se liquidan con una acción explícita y auditada del operador, y nunca se aplican automáticamente a pagos o suscripciones. Precisa D266 | Fase 18 |
| D276 | Cuándo cierra una terminación. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.6:** terminar una suscripción la cierra al final del periodo pagado. Por sí sola, la terminación no suspende ni elimina la empresa. Precisa D267: la fecha efectiva es esa y nadie la escribe | Fase 18 |
| D277 | Fechas futuras, pagos parciales y correcciones. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.6:** en la primera versión se rechazan las fechas efectivas futuras y los pagos parciales. Se permiten correcciones con motivo, operador y auditoría. Reafirma D255 y D257 | Fase 18 |
| D278 | Dónde se ven los avisos. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar y sin proveedor de correo; sección 10.6:** los avisos de vencimiento y suspensión se muestran en el panel y se envían por correo. Precisa D270 | Fase 20 |
| D279 | Correo antes de cobrar. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar y sin proveedor de correo; sección 10.6:** no se pueden activar planes ni cobros hasta configurar y probar el proveedor de correo. Precisa D270 | Fases 18 y 20 |
| D280 | Límite de almacenamiento. **Aprobada el 2026-12-18; se cumple, sección 10.6:** sigue sin aplicarse hasta medir las fotos y aprobar el valor. Reafirma D271 | Fase 18 |
| D281 | De suspensión por impago a manual. **Aprobada el 2026-12-18; implementada y probada en una base desechable, con la migración sin aplicar; sección 10.6:** una suspensión automática por impago solo se puede cambiar a manual con motivo, operador y auditoría. Registrar un pago nunca reactiva automáticamente una empresa con suspensión manual. Precisa D261, D262 y D269 | Fase 20 |
| D282 | Planes vacíos. **Aprobada el 2026-12-18; se cumple, sección 10.6:** los nombres, precios, límites, impuestos y periodo de prueba quedan pendientes de la definición comercial y no se inventan. Reafirma D263 | Fase 18 |
| D283 | Piloto de los cobros manuales. **Aprobada el 2026-12-18; sin ejecutar; sección 10.6:** antes de integrar una pasarela debe elegirse explícitamente qué empresas participan en el piloto y qué evidencia validará los cobros manuales. La lista de empresas y el número de ciclos no están definidos. Precisa D272 | Fase 19 |
| D284 | Matriz de evidencia aprobada por perfil. **Aprobada el 2026-12-19; implementada, sin probar; migraciones sin aplicar; sección 8.30 de `autenticacion-centralizada.md`:** queda aprobada la matriz de evidencia que exige D240. Para un empleado basta el código enviado a un correo de recuperación registrado y verificado antes de la solicitud, con la revisión y la aprobación de dos personas autorizadas y distintas del soporte. Para el Administrador de tienda, el Administrador de la empresa y el Administrador único se exige ese código y, además, un código de recuperación guardado, de un solo uso, con las mismas dos aprobaciones. Las aprobaciones no reemplazan ninguna prueba. Precisa D237 a D243 | Contracción de `autenticacion-centralizada.md` (sección 8.30) |
| D285 | Evidencia que solo corrobora. **Aprobada el 2026-12-19; implementada, sin probar: ninguna sustituye una prueba; migraciones sin aplicar; sección 8.30 de `autenticacion-centralizada.md`:** P2, P4, P6 y P8 de la propuesta, el teléfono heredado y la confirmación de la empresa son solo corroboración: no prueban la titularidad por sí solos. Precisa D239 a D242 | Contracción de `autenticacion-centralizada.md` (sección 8.30) |
| D286 | *Precisada por D289 y D290.* Independencia del correo del Administrador único. **Aprobada el 2026-12-19; cómo se comprueba lo fijan D289 y D290; sección 8.31 de `autenticacion-centralizada.md`:** el correo de recuperación de un Administrador único debe ser independiente de la empresa y esa independencia debe poder comprobarse. No se asume que un dominio personal baste. Precisa D241 a D243 y D245 | Contracción de `autenticacion-centralizada.md` (sección 8.30) |
| D287 | *Precisada por D292.* Sin contacto verificado previamente. **Aprobada el 2026-12-19; se cumple: no existe ninguna vía alternativa; sección 8.30 de `autenticacion-centralizada.md`:** a quien perdió sus factores y no tiene un contacto de recuperación verificado previamente no se le concede acceso central con solo un documento de identidad, una llamada telefónica o la aprobación del soporte. Conserva temporalmente el acceso heredado por teléfono y no recibe acceso central hasta acreditar la titularidad por un método aprobado. No hay otra vía y no se inventa ninguna para eludir este límite. Precisa D237 a D242 | Contracción de `autenticacion-centralizada.md` (sección 8.30) |
| D288 | Alcance de la recuperación central. **Aprobada el 2026-12-19; implementada, sin probar, también el Administrador único desde D290; migraciones sin aplicar; sección 8.30 de `autenticacion-centralizada.md`:** la recuperación y su revisión por dos personas distintas cubren los perfiles de D240 y D243: empleado, Administrador de tienda, Administrador de la empresa y Administrador único. Las cuentas de clientes y la clase `desarrollador` quedan fuera y no se habilitan por analogía. Precisa D240, D242 y D243 | Contracción de `autenticacion-centralizada.md` (sección 8.30) |
| D289 | *Precisada por D290.* Criterio de independencia del correo del Administrador único. **Aprobada el 2026-12-19; implementada, sin probar; migración sin aplicar; sección 8.31 de `autenticacion-centralizada.md`:** el correo de recuperación del Administrador único se registra y se verifica mientras la persona todavía tiene acceso a la cuenta, con la espera de 24 horas de D245. Debe ser distinto del correo de acceso y pertenecer a un dominio diferente del dominio corporativo registrado para la empresa. No puede cambiarse mientras haya una recuperación pendiente; si se cambia, debe verificarse de nuevo y cumplir la espera de D245. Si no cumple los criterios, no se habilita la recuperación central y la cuenta conserva el acceso heredado por teléfono. Se mantienen las dos aprobaciones del soporte, y la confirmación de la empresa no sustituye la comprobación del contacto. El dominio corporativo no se sustituye por el subdominio ni por el código de empresa, ni se infiere de los correos de usuarios. Un dominio distinto no demuestra por sí solo quién controla el buzón. Precisa D286 | Contracción de `autenticacion-centralizada.md` (sección 8.31) |
| D290 | *Precisada por D291.* Dominios corporativos verificados por DNS. **Aprobada el 2026-12-19; implementada, sin probar; migración sin aplicar; sección 8.31 de `autenticacion-centralizada.md`:** una empresa puede tener varios dominios corporativos verificados. Un dominio se verifica con un desafío aleatorio publicado como TXT en su DNS y solo queda verificado después de comprobar que el valor publicado coincide. El desafío es de un solo uso, vence, está ligado a la empresa y al dominio exactos y no revela datos de recuperación. Lo inicia un operador de plataforma con un permiso explícito, que no se combina con permisos de soporte ni comerciales; se registra quién lo inició y quién y cuándo lo verificó, y se conserva un historial auditable de altas, cambios y retiros. Los subdominios de un dominio verificado son parte de él, y los dominios se normalizan para evitar comparaciones ambiguas. El correo de recuperación del Administrador único debe ser distinto del de acceso, y su dominio no puede ser un dominio verificado de la empresa ni uno de sus subdominios. Sin un dominio verificable, su recuperación central sigue bloqueada y conserva el acceso heredado por teléfono. No sirven como sustitutos el dominio de Almacenity, el código de empresa, el subdominio asignado por Almacenity ni los correos de usuarios. Un dominio diferente no demuestra quién controla el buzón ni que este sea independiente de la empresa, y la verificación DNS no es prueba de control del correo. Se mantienen las dos aprobaciones del soporte. Precisa D289 | Contracción de `autenticacion-centralizada.md` (sección 8.31) |
| D291 | Vigencia del desafío DNS. **Aprobada el 2026-12-19; implementada, sin probar; migración sin aplicar; sección 8.31 de `autenticacion-centralizada.md`:** el desafío DNS para verificar un dominio corporativo vence a las 72 horas de iniciarse. Vencido, no sirve para verificar y hay que iniciar otro. Precisa D290 | Contracción de `autenticacion-centralizada.md` (sección 8.31) |
| D292 | *Precisada por D293 y D294.* Contracción por cuenta del acceso por teléfono. **Aprobada el 2026-12-19; implementada, sin probar; sin migración propia; sección 8.32 de `autenticacion-centralizada.md`:** completar la migración o la recuperación central de una cuenta cierra su inicio de sesión por teléfono y subdominio, también con las sesiones heredadas abiertas. Las demás cuentas lo conservan hasta resolver su caso, y no se retira de forma global. La API lo rechaza con la misma respuesta que unas credenciales inválidas, sin revelar si la cuenta migró. El teléfono se conserva como dato de contacto y el catálogo público sigue resolviendo la tienda por subdominio. Precisa D134, D147, D236, D237, D239 y D287 | Contracción de `autenticacion-centralizada.md` (sección 8.32) |
| D293 | *Precisada por D295.* Solo lectura central con la empresa suspendida. **Aprobada el 2026-12-19; implementada, sin probar; sin migración propia; sección 8.33 de `autenticacion-centralizada.md`:** el Administrador de una empresa suspendida puede entrar por el acceso central con su contraseña, después de completar el MFA y aceptar los textos vigentes, y obtiene una sesión de solo lectura: la API rechaza toda escritura. Administradores de tienda, empleados y clientes siguen sin acceso, y no se reabre el teléfono de ninguna cuenta. Precisa D18, D235 y D292 | Contracción de `autenticacion-centralizada.md` (sección 8.33) |
| D294 | Cierre del teléfono en el primer acceso central. **Aprobada el 2026-12-19; implementada, sin probar; migración sin aplicar; sección 8.33 de `autenticacion-centralizada.md`:** el primer acceso central plenamente exitoso de una cuenta cierra su inicio por teléfono, aunque no tenga enlace de migración. Es exitoso solo después de verificar el correo y la contraseña, aceptar los textos vigentes y completar el MFA que corresponda; verificar solo el correo o dejar el flujo pendiente no lo cierra. El teléfono se conserva como contacto. Precisa D292 | Contracción de `autenticacion-centralizada.md` (sección 8.33) |
| D295 | Cierre de la propia sesión con la empresa suspendida. **Aprobada el 2026-12-19; implementada, sin probar; sin migración propia; sección 8.33 de `autenticacion-centralizada.md`:** el Administrador de una empresa suspendida puede cerrar en el servidor su propia sesión central actual. Es la única escritura permitida con esa sesión: no puede cerrar sus otras sesiones ni hacer ningún otro cambio. Los demás roles siguen sin acceso. Precisa D18 y D293 | Contracción de `autenticacion-centralizada.md` (sección 8.33) |
| D296 | *Precisada por D298 y D301.* Retiro global del inicio telefónico heredado y la migración de cuentas. **Aprobada el 2026-12-21; código implementado, despliegue y comprobaciones pendientes; sección 8.34 de `autenticacion-centralizada.md`:** `/iniciar-sesion` decide el flujo por host, con sesiones y factores separados; se retiran los artefactos de acceso telefónico y migración, conservando teléfono de contacto y Google explícito. Reemplaza la transición por cuenta de D292; D237, D239 y D287 ya no mantienen ni recuperan acceso telefónico. |
| D297 | *Precisada por D299 y D301.* Acceso de empresa por correo o usuario compuesto `nombreUsuario@identificadorEmpresa`, alta de empleado con contraseña inicial y Google explícito para cuentas de empresa. **Aprobada el 2026-12-21; implementación sin probar; sección 8.35 de `autenticacion-centralizada.md`:** nombre de usuario normalizado y único por empresa, correo opcional y controles de rol conservados. |
| D298 | *Precisada por D301.* Origen y ruta únicos de entrada en desarrollo. **Aprobada el 2026-12-21; rutas y ejemplos actualizados, variable local pendiente; sección 8.36 de `autenticacion-centralizada.md`:** usar `http://localhost:5173/iniciar-sesion`; quitar `/entrar` y `/verificacion-en-dos-pasos`. MFA forma parte de la ruta canónica; la plataforma usa el mismo pathname en su host independiente. |
| D299 | *Precisada por D300 y D301.* Un solo campo de identificador. **Aprobada el 2026-12-21; implementada, sin probar; sección 8.37 de `autenticacion-centralizada.md`:** la pantalla pide `usuario@empresa` y contraseña, sin código de empresa aparte. |
| D300 | *Precisada por D303.* Google sin indicar empresa. **Aprobada el 2026-12-21; implementada, sin probar; sección 8.39 de `autenticacion-centralizada.md`:** se busca el `sub` exacto entre los vínculos explícitos; sin ninguno, se llega a una página provisional de suscripción que no crea cuenta, empresa ni vínculo. Nunca se vincula por coincidencia de correo. |
| D301 | *Reemplazada en parte por D303.* Un solo origen y una sola ruta para empresas y operadores. **Aprobada el 2026-12-21; implementada, sin probar; sección 8.41 de `autenticacion-centralizada.md`:** la pantalla distingue `usuario@empresa` del correo de un operador; cookies, sesiones y factores siguen separados, y `/plataforma` se sirve desde el origen central. |
| D302 | Permiso `plataforma.desarrollador`. **Aprobada el 2026-12-21; implementada, sin probar; secciones 8.40 y 8.41 de `autenticacion-centralizada.md`:** concede todos los permisos de plataforma presentes y futuros; se asigna solo y a mano, y ninguna migración lo concede. Las demás cuentas mantienen sus separaciones. |
| D303 | Google para el operador desarrollador. **Aprobada el 2026-12-22; implementada, sin probar; sección 8.41 de `autenticacion-centralizada.md`:** solo con el correo de Google verificado e igual al configurado en el entorno, un operador activo y verificado con `plataforma.desarrollador`, y su MFA. No vincula cuentas de empresa por correo. |
| D304 | Página de bienvenida por empresa. **Aprobada el 2026-12-28; implementada y probada en una base desechable, sin desplegar:** cada empresa tiene una página pública en `/bienvenida` de su subdominio, con su logo, el color que elija el Administrador de la empresa y los enlaces que él agregue (WhatsApp, Facebook, Instagram, TikTok, YouTube u otro). |
| D305 | Catálogo mayorista. **Aprobada el 2026-12-28 (precios) y el 2026-12-29 (acceso y compra mínima); implementada y probada en una base desechable, sin desplegar:** tiene precios distintos, que el Administrador de la empresa define por producto o con un porcentaje de descuento para todos los productos. Cambia la regla de precio único. Se abre sin iniciar sesión, pero solo con un enlace secreto que el Administrador de la empresa comparte con quien quiera; no aparece en el catálogo público. No hay compra mínima, salvo que el Administrador de la empresa la agregue. |
| D306 | Precisa D2. Subdominio cambiado por la propia empresa. **Aprobada el 2026-12-28; implementada y probada en una base desechable, sin desplegar:** el Administrador de la empresa cambia su subdominio con las reglas de D21, además del operador de plataforma. Los enlaces y códigos QR anteriores dejan de funcionar, sin redirección. Un subdominio que usó antes otra empresa no se le entrega a una distinta por esta vía. Cada cambio queda registrado con su autor. |
| D307 | Precisa D2. Dominios propios. **Aprobada el 2026-12-28:** quedan para después del lanzamiento; hasta entonces cada empresa publica todas sus páginas en su subdominio de Almacenity. |
| D308 | Precisa D297 a D301. Entrada de quien no tiene nombre de usuario y elección del usuario al activar. **Aprobada el 2026-12-29:** quien llega a `/iniciar-sesion` desde una tienda (`?empresa=<código>`) entra en esa empresa con su correo; el navegador recuerda la última tienda del cliente. Sin tienda, un correo completo sigue siendo de un operador. Toda persona invitada elige su nombre de usuario al activar su cuenta. Implementada (sección 8.41 de `autenticacion-centralizada.md`). |
