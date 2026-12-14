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

Cada usuario tiene una clase (`desarrollador`, `dueno`, `empleado` o `cliente`) y, salvo el desarrollador, un rol de su empresa. Cada empresa nace con siete roles predeterminados (`ROLES_PREDETERMINADOS`), con los permisos iniciales de `PERMISOS_ROL_PREDETERMINADO`; el Administrador puede editarlos y crear otros. La entrega 1 de `docs/autenticacion-centralizada.md` (sección 8.1) agregó en el código «Empleado» (`empleado`, sin permisos: solo su propio perfil y lo que el Administrador de la empresa le asigne, D119 y D128) y «Administrador de tienda» (`administrador_tienda`, D106, D113, D120 y D127); para las empresas existentes los crea las migraciones `20270107120000_roles_administrador_tienda` y `20270108120000_permiso_clientes_gestionar`, que **no se han aplicado** en ninguna base. Nombre visible (D118 y D126): la interfaz y los mensajes de la API muestran «Administrador de la empresa» para la clase `dueno` y para el rol que conserva el nombre guardado «Dueño» (`nombreVisibleDelRol`, `apps/web/src/sesion/etiquetasRol.ts`); la clase `dueno`, la clave `dueno`, los permisos, las rutas y los datos existentes no cambian, y la plantilla de las migraciones y `roles.nombre` siguen guardando «Dueño». En este archivo, «dueño» como rol designa al Administrador; las historias de usuario y las decisiones anteriores se conservan como se escribieron. La tabla resume la clase `desarrollador` y los permisos iniciales de los roles predeterminados.

| Rol | Permisos |
|---|---|
| `desarrollador` | Clase técnica, sin rol de empresa (`rol_id` nulo): todos los permisos siempre. D152 le exige MFA antes del panel (implementada en la entrega 6, migración sin aplicar), sin hacerla administradora de empresa. D156 le prohíbe establecer contraseñas o sustituir correos de cuentas empresariales (cumplido desde la entrega 7, que retiró esos flujos) y le quita el acceso comercial por defecto (sin implementar: hoy conserva todos los permisos). Único con `permisos.administrar`. No se crea ni se le asigna rol desde una empresa |
| `dueno` (Administrador de la empresa, antes «Dueño») | Información del negocio: reportes, auditoría, usuarios y roles, pedidos (con editar, cancelar y facturar), facturas, productos, alertas, historial de movimientos y costos, y administración de cuartos y cajas (sin asignar ubicaciones a productos) |
| `encargada` | Productos, fotos, entradas de mercancía, pedidos, facturas, alertas de stock, aprobar devoluciones, asignar ubicaciones y administrar cuartos y cajas |
| `empacador` | Asignar ubicación (cuarto y caja) a los productos, ver pedidos por empacar y marcarlos como empacados |
| `distribuidor` | Compartir catálogo, crear pedidos de clientes, marcar entregas, registrar cobros |
| `cliente` | Ver catálogo con stock disponible y hacer pedidos |
| `empleado` («Empleado») | Ningún permiso por defecto: su propio perfil y las funciones que el Administrador de la empresa le asigne |
| `administrador_tienda` («Administrador de tienda», clase `empleado`) | `empleados.gestionar` (ver empleados comunes y editar su nombre y su estado), `clientes.registrar` (buscar y registrar clientes) y `clientes.gestionar` (buscar, crear y actualizar perfiles de clientes). Desde la entrega 7 invita cuentas de empleados comunes con el rol «Empleado» e inicia sus restablecimientos por enlace, sin ver ni elegir contraseñas |

La autorización es por permisos asignados a roles de cada empresa (fases 23 a 27, secciones 5.5 a 5.11 de `docs/arquitectura-multiempresa.md`). Los permisos de un rol están en `rol_permisos`; no hay ajustes por usuario. Cada permiso de `CATALOGO_PERMISOS` (`packages/tipos/src/permisos.ts`) tiene un ámbito: `permisos.administrar` es de plataforma; `usuarios.gestionar` y `roles.administrar`, del ámbito `dueno` (Administrador de la empresa); `mis_pedidos.*`, del cliente; el resto, de negocio, incluidos `empleados.gestionar` (cuentas de empleados comunes) y `clientes.gestionar` (perfiles de clientes), de la entrega 1. Un rol de clase `dueno` admite permisos de dueño y de negocio; uno de `empleado`, solo de negocio; uno de `cliente`, solo de cliente (`permisoAsignableAClase`). Permisos efectivos (`calcularPermisosDeRol`): el desarrollador tiene todos; el Administrador (clase `dueno`), los de su rol más `usuarios.gestionar` y `roles.administrar`, siempre; los demás, los de su rol admitidos por su clase. El rol Administrador (antes «Dueño», clase `dueno`) está protegido y se puede renombrar (D12); hay un único rol Cliente, protegido, con exactamente `mis_pedidos.*` (D13); `reportes.ver`, `auditoria.ver` y `costos.ver` se pueden asignar a empleados (D15). Administrar usuarios y roles está reservado a los Administradores (D15, aprobada), y la web y la API lo cumplen; D105 mantiene reservada al Administrador la administración de roles y permisos. D106 aprueba un rol explícito de administrador de tienda, que el Administrador asigna y revoca, para crear, editar y desactivar cuentas de trabajadores, iniciar sus restablecimientos sin ver ni elegir contraseñas y crear o actualizar perfiles de clientes; D113, D119 y D120 precisan que gestiona solo cuentas de empleados comunes de su empresa (no clientes, desarrolladores ni otros administradores), con permisos separados para cuentas y para perfiles de clientes, sin reutilizar `usuarios.gestionar` si permite administrar roles, y sin asignar roles ni permisos: al crear una cuenta usa el rol limitado «Empleado» y el Administrador de la empresa asigna después roles más específicos. D127 lo ubica en la clase técnica `empleado`, con permisos separados para cuentas de empleados comunes y perfiles de clientes. Implementado en parte en la entrega 1 (probado en una base desechable; migraciones sin aplicar en ninguna base real): `empleados.gestionar` (ámbito de negocio, también en el rol Administrador de la empresa por D12) habilita `GET /api/seguridad/empleados`, `GET …/:id` y `PATCH …/:id` (`seguridad/empleados/`), que exigen además la clase `dueno` o `empleado` y solo alcanzan a empleados comunes de la empresa de la sesión (clase `empleado` con un rol sin `empleados.gestionar`); el `PATCH` solo acepta `nombre` y `activo`. Los perfiles de clientes usan `clientes.gestionar` (ámbito de negocio, independiente del anterior): `POST /api/ventas/clientes` y el nuevo `PATCH /api/ventas/clientes/:id` (nombre, teléfono y dirección, con las reglas del alta), sin tocar la cuenta ni vincular perfiles; consultar y crear siguen aceptando también `clientes.registrar`. Desactivar y reactivar perfiles (HU-21, D154) usan `clientes.gestionar`: `GET /api/ventas/clientes/inactivos`, `POST …/:id/desactivar` y `POST …/:id/reactivar`; reactivar exige además la clase `dueno` (solo el Administrador de la empresa, D157; el Administrador de tienda, la Encargada con el permiso y el desarrollador reciben 403). Desactivar solo cambia `clientes.activo`: conserva perfil, historial y cuenta, que sigue iniciando sesión, no crea pedidos nuevos con ese perfil y no cancela ni modifica sus pedidos, ni los pendientes; la persona titular sigue consultando «Mis pedidos» de ese perfil (D158). Reactivar responde 409 si otro perfil activo ya usa el teléfono. Cada cambio de estado queda en `clientes_estado_historial` (quién, acción y fecha; inmutable, con RLS; D159), creada por la migración `20270109120000_clientes_estado_historial`, **sin aplicar** en ninguna base real. `clientes.gestionar` no es predeterminado de la Encargada; el Administrador de la empresa puede asignárselo a ese rol (D155). La entrega 7 (sección 8.7 de `docs/autenticacion-centralizada.md`, migración sin aplicar en ninguna base real) implementó el alta por invitación al correo, el restablecimiento por enlace y el cambio del propio correo: `POST /api/seguridad/usuarios/invitaciones` (Administrador de la empresa, cualquier rol de clase `dueno` o `empleado`) y `POST /api/seguridad/empleados/invitaciones` (`empleados.gestionar`, siempre con el rol «Empleado»), con reenvío, anulación y `…/:id/restablecimiento` en ambos alcances; nadie ve, elige ni escribe la contraseña de otra persona ni sustituye su correo. Se retiraron los flujos heredados de credenciales (crear usuarios con contraseña inicial, `PUT …/usuarios/:id/contrasena` y el cambio de correo ajeno) y la marca `@FlujoHeredado`: las rutas responden 404 para todos, también para el desarrollador (D160), y las rutas nuevas le responden 403. D107 exige autorización en la API en cada operación, con denegación por defecto: desde la entrega 1, `PermisosGuard` rechaza toda ruta autenticada sin `@Permiso`, `@PermisosTodos` o `@SoloSesion` (perfil propio y notificaciones push); D108 y D114 exigen MFA al Administrador de la empresa y al Administrador de tienda antes de acceder al panel, con passkeys preferidas, TOTP como alternativa, códigos de recuperación de un solo uso y un recuperación con otra passkey o un código de recuperación y, si se perdieron todos los factores, verificación de identidad por el soporte central con registro del caso; el Administrador de tienda no desactiva el MFA de otros y el Administrador de la empresa solo mediante ese procedimiento; D129 aplica el procedimiento de D86 y, al recuperar la cuenta, revoca el factor perdido y las sesiones y exige un factor nuevo (D121, D129). La entrega 6 implementa el MFA de D108, D114 y D152 (passkeys, TOTP, códigos de recuperación, otra passkey o un código para recuperar, reautenticación para cambiar factores y nadie quita el MFA de otro), con su migración sin aplicar; la recuperación por el soporte central sin factores (D129) no está implementada y queda bloqueada (sección 8.6 de `docs/autenticacion-centralizada.md`). Las rutas `/api/seguridad/roles` exigen `roles.administrar`. Para crear, editar y eliminar roles, crear usuarios y asignarles rol (`rolId`), la API exige además la clase `dueno` (`administracion.ts`); el desarrollador recibe 403. Permitírselo al desarrollador sería un cambio de política y requeriría revisar D15 (sección 5.10 de `docs/arquitectura-multiempresa.md`). Nadie cambia el rol de un desarrollador ni crea desarrolladores desde una empresa, y cada empresa conserva al menos un Administrador activo. La api usa `@Permiso('codigo')` y `PermisosGuard`; los permisos se leen de `rol_permisos` en cada petición (no van en el token), así que un cambio aplica desde la siguiente petición. La fase 27 retiró `usuario_permisos`, la columna `usuarios.rol` y su enum; `usuario_permisos_historial` queda como registro de solo lectura.

Ubicaciones usa dos permisos distintos: `ubicaciones.gestionar` ("Asignar ubicaciones", encargada y empacador por defecto) es el trabajo diario de asignar o quitar la ubicación de un producto; `ubicaciones.administrar` ("Crear y editar ubicaciones y cuartos", Administrador y encargada por defecto) permite crear y renombrar cuartos y crear y editar cajas. El desarrollador tiene ambos por tener todos los permisos. El empacador no tiene `ubicaciones.administrar`.

Empacadores y organizadores son el mismo rol. Los distribuidores son empleados y no ganan comisión.

## 3. Reglas de negocio

- Los precios son iguales para todos los clientes, pero cambian por temporada.
- Un producto puede tener o no variantes. Todas las variantes de un producto tienen el mismo precio.
- Cada producto está en una sola ubicación (una caja).
- Los clientes no tienen distribuidor asignado. Solo se registra quién entregó cada pedido, a qué cliente y en qué fecha.
- Formas de pago: contado o financiado.
- Medios de pago: transferencia a las cuentas del dueño, o efectivo entregado al distribuidor.
- Devoluciones por producto dañado: el cliente envía fotos y la encargada aprueba o rechaza.
- Las facturas del sistema son documentos internos de la bodega (ventas, cartera y cobros). No reemplazan la factura electrónica de la DIAN, que se emite aparte si la bodega está obligada.
- Los costos (costo promedio, costo unitario de movimientos y de pedidos, valor de reposición) y la utilidad solo los ve quien tiene el permiso `costos.ver` (por defecto Administrador, encargada y desarrollador). Ninguna otra respuesta de la api, ni el catálogo público, incluye campos de costo.

## 4. Stack

| Capa | Tecnología |
|---|---|
| Backend | NestJS (TypeScript), monolito modular, API REST |
| Base de datos | PostgreSQL (pgvector cuando llegue la IA) |
| ORM | Prisma 7.10, con migraciones; generador `prisma-client` en CommonJS hacia `apps/api/src/generated/prisma`, con `@prisma/adapter-pg` |
| Web | React con Vite, como PWA responsiva; Tailwind CSS 4, React Router 8 y Vitest |
| Diseño | Design system "Almacenity" en claude.ai (https://claude.ai/artifact/AnSvYjz7CvGHUtvRTW6jfe); íconos Lucide (`lucide-react`), fuente Public Sans |
| Móvil (futuro) | React Native |
| Fotos | Almacenamiento local en desarrollo (`/api/archivos`); Cloudflare R2 (API compatible con S3) al desplegar. Interfaz intercambiable en `apps/api/src/comun/almacenamiento` |
| Repositorio | GitHub, con GitHub Actions |
| Runtime | Node.js 24 LTS, fijado en `.nvmrc` y `engines` (`>=24.9`) |
| Pruebas | Jest 30 en api, en CommonJS; Vitest y Testing Library en web |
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

```
apps/api/src/
├── prisma/       PrismaModule global y PrismaService
├── comun/        decoradores, guards, validación, almacenamiento, imágenes, fechas (zona horaria de Bogotá), mensajes y utilidades de Prisma
├── seguridad/    <modulo>.module, .controller, .service, .repository
├── inventario/   dto/, alertas/, ubicaciones/ y movimientos/ (única vía que modifica stock_actual, principio 3)
├── ventas/
├── finanzas/
└── generated/    cliente de Prisma generado (ignorado por git)
```

Controlador → servicio → repositorio. Solo el repositorio usa PrismaService; el servicio contiene la lógica de negocio; el controlador solo delega. Los repositorios consultan solo con `this.prisma.enEmpresa`, `enEmpresaPorLotes`, `conTransaccion` o `fueraDeEmpresa` (fase 5 multiempresa); una regla de ESLint prohíbe el acceso directo, y dentro de una transacción se pasa siempre el `tx` recibido.

Multiempresa: diseño, fases y decisiones en `docs/arquitectura-multiempresa.md`. Hoy cada cuenta pertenece a una empresa y el inicio de sesión, el registro y las rutas privadas se resuelven por subdominio. Está aprobada, **sin implementar**, la autenticación con entrada central de D97 a D163 (`docs/autenticacion-centralizada.md`), que reemplaza la identidad global de D43 a D96 en todo lo que la contradice (las decisiones reemplazadas se conservan como historial): el correo electrónico verificado es el identificador y la contraseña la establece el usuario; las cuentas y credenciales son propias de cada empresa, con el correo único dentro de cada empresa y repetible entre empresas; todo el acceso usa la página central (`app.almacenity.com`) con código de empresa, correo y contraseña; el código da el contexto pero no concede acceso y el subdominio no autentica al personal; sin nombre de usuario separado; el Administrador de la empresa, o el Administrador de tienda (D106, D113), crea cuentas de trabajadores y perfiles de cliente, que se activan con un enlace en el que la persona establece su contraseña, e inicia restablecimientos con un enlace de un solo uso y con vencimiento al correo verificado, sin ver nunca la contraseña, el hash, el enlace ni el código; los clientes crean su cuenta desde el catálogo durante la compra, asociada a la empresa de la tienda; el Administrador de la empresa ve y administra los datos de cuentas y clientes de su empresa, sin credenciales ni datos de otras empresas; los roles y permisos autorizan la API y el acceso a datos de clientes, no solo la navegación, porque correos, datos de contacto y compras vinculados a personas son datos personales; autorización en la API en cada operación, con denegación por defecto (D107); MFA para las cuentas administrativas, también al ingresar con Google (D108, D109); Google como método opcional vinculado por `sub` a una cuenta de empresa ya autenticada, nunca solo por coincidir el correo (D109); el teléfono no sirve para iniciar sesión ni como identificador global, puede quedar como contacto del perfil de cliente o pedirse para una entrega, con `+57` sugerido en Colombia, otros países admitidos, formato normalizado y verificación solo si se usa para códigos o comunicaciones que la requieran (D110, D111); la auditoría 28a no se ejecutará y no se fusionan cuentas por teléfono; los teléfonos heredados quedan como contacto por empresa y se normalizan solo cuando la persona o la empresa confirma el país (D112, D115), sin inferir el país por la longitud ni agregar `+57`: al actualizarlos, la persona elige el país y confirma el número, y se guardan país, número normalizado y fecha de confirmación (D125); la invitación del primer Administrador pasa a un enlace aleatorio, de un solo uso y de 24 horas al correo dado al crear la empresa, que se verifica al aceptar, y la cuenta se activa después de configurar contraseña y MFA (D116, D122); cambiar el correo de acceso exige reautenticación, verificar el nuevo y avisar al anterior, y el correo vigente sigue hasta completar la verificación; ningún administrador sustituye el correo de otra persona: puede iniciar un restablecimiento o reenviar una invitación (D117, D123); el enlace de restablecimiento dura una hora, el de cambio de correo una hora y de un solo uso, la invitación del primer Administrador 24 horas y las de los demás empleados 72 horas (D124, D130, D131); solo la persona titular confirma el país de un teléfono heredado (D132); el código de empresa es público, corto, único, legible y estable, distinto del identificador interno (D133); la fase 28 se replanifica para cuentas por empresa, sin 28a ni identidades globales y con el proceso técnico pendiente de diseño (D134); la pérdida del correo se resuelve con sesión y factor válidos o revisión central (D135); sesiones independientes por empresa con contexto por pestaña (D136); registros de clientes sin vinculación automática (D137); términos y aviso de tratamiento antes de activar o registrarse, con promociones opcionales y desmarcadas (D138); la sexta sesión se rechaza (D139); textos legales revisados para Colombia antes de producción (D140); promociones primero por correo (D141); límites por cuenta, IP y operación (D142); código de resultado de compra de 10 minutos (D143); Colombia como alcance inicial y SMS sin proveedor (D144); la invitación es el enlace de activación (D145); el código de empresa tiene de 3 a 40 caracteres ASCII en minúsculas, letras, números y guiones, empieza y termina en letra o número, y es un campo distinto del subdominio y del identificador interno (D146); la migración es reversible, por etapas y por empresa, sin fusiones y con los casos ambiguos bloqueados (D147); solo el Administrador de la empresa y el Administrador de tienda son cuentas administrativas (D148); D80 sigue como límite inicial (D149); los textos legales requieren revisión jurídica antes de producción (D150); un perfil de cliente creado por la empresa no crea cuenta ni invitación y se reclama con confirmación y prueba de control de un contacto verificable (D151); la clase `desarrollador` también pasa MFA antes del panel, sin ser administradora de empresa (D152); el código inicial de las empresas existentes es el subdominio si cumple D146 y no está reservado por D21, cuyos nombres reservados también valen para el código (D153); un perfil de cliente desactivado conserva perfil e historial, su cuenta sigue funcionando sin poder comprar con él, el Administrador de la empresa puede reactivarlo y su teléfono puede usarse en otro perfil (D154); `clientes.gestionar` no es predeterminado de la Encargada, pero el Administrador de la empresa puede asignárselo (D155); el desarrollador no establece contraseñas ni sustituye correos de cuentas empresariales, se recupera por los flujos aprobados o el soporte central (D129, D135), mantiene el MFA de D152 y no obtiene acceso comercial por defecto (D156); solo el Administrador de la empresa reactiva perfiles de clientes, con permiso, clase y empresa verificados en la API (D157); un perfil inactivo no crea pedidos nuevos, desactivarlo no cancela ni modifica pedidos y su titular sigue consultando su historial (D158); se registra quién desactivó o reactivó cada perfil y cuándo (D159); `@FlujoHeredado` es una marca documental, no un control de acceso, D156 no está implementada mientras el desarrollador pueda usar los flujos heredados y la entrega 7 los retira con controles efectivos en la API (D160; la entrega 7 retiró las rutas y la marca); el enlace por teléfono del registro heredado de HU-12 se retiró en la entrega 8, que lo sustituye por un reclamo que solo registra casos para revisión (D161); `20270107120000_roles_administrador_tienda` y `20270108120000_permiso_clientes_gestionar` se conservan intactas y, antes de desplegar, se comprueba el historial de migraciones de cada entorno y el despliegue se detiene si alguno aplicó la versión editada de la primera, hasta acordar su reconciliación (D162); en el origen central cada empresa tiene su propia cookie de sesión, con el código de empresa en su nombre, y cada pestaña envía ese código en un encabezado que solo elige la cookie y no autoriza, con una sesión por empresa en cada navegador (D163). Siguen vigentes, entre otras, la sesión en el servidor con cookie `HttpOnly`, `Secure` y `SameSite=Lax`, máximo 12 horas, 60 minutos de inactividad y cinco sesiones (D55, D69, D81, D82), los límites en PostgreSQL (D57, D80), Argon2id (D76), los dominios (D54, D77), la compra con traspaso (D58, D73), las promociones (D79) y, como historial de la herramienta de 28a, D88 a D94. No quedan decisiones ni propuestas por aprobar; siguen las tareas operativas (umbrales, proveedor de correo y soporte central) y las condiciones que bloquean producción, y el orden recomendado de implementación está en la sección 8 de `docs/autenticacion-centralizada.md`. No asumas ese diseño como existente en el código. Excepciones: la entrega 1 de la sección 8 (autorización y roles; estado exacto en la sección 8.1 de `docs/autenticacion-centralizada.md`), implementada en parte, probada en una base desechable y con sus migraciones sin aplicar en ninguna base real; la entrega 2 (código de empresa, D133, D146 y D153; sección 8.2), implementada y probada en una base desechable, con su migración sin aplicar en ninguna base real y sin uso todavía en el inicio de sesión; la entrega 3 (correo y enlaces; sección 8.3), solo infraestructura, probada en una base desechable, con su migración sin aplicar en ninguna base real y sin ningún flujo nuevo expuesto; la entrega 4 (sesiones y límites; sección 8.4), solo infraestructura, probada en una base desechable, con su migración sin aplicar en ninguna base real y sin ningún flujo que emita sesiones salvo la entrada central de la entrega 5; la entrega 5 (entrada central con código de empresa, correo y contraseña; sección 8.5), implementada y probada en una base desechable, sin migración nueva, conviviendo con el inicio de sesión heredado y sin habilitar en un entorno mientras falten `CENTRAL_ORIGEN`, sus umbrales y las migraciones de las entregas 1 a 4; la entrega 6 (MFA de las cuentas de empresa; sección 8.6), implementada y probada en una base desechable, con su migración sin aplicar en ninguna base real, exigida en el inicio de sesión heredado y en la entrada central y sin la recuperación por el soporte central sin factores, que queda bloqueada; la entrega 7 (alta por invitación al correo, restablecimiento por enlace, cambio del propio correo y retiro de los flujos heredados de credenciales; sección 8.7), implementada y probada en una base desechable, con su migración sin aplicar en ninguna base real, sin textos legales ni proveedor de correo y con producción bloqueada por D140 y D150; la entrega 8 (compra desde el catálogo; sección 8.8), implementada en parte y probada en una base desechable, con su migración sin aplicar en ninguna base real, sin que el reclamo de perfiles pueda vincular y con producción bloqueada por D140 y D150; y la herramienta de revisión de 28a (`npm run identidades:auditar`) está preparada y cumple D91, D92 y D94 y la consulta de D93, con pruebas en un PostgreSQL desechable (`npm run test:auditoria-identidades`); no se ha ejecutado contra ninguna base y, por D112, no se ejecutará para preparar fusiones.

Excepción: AppService (endpoint de salud) usa PrismaService directamente porque es infraestructura, no negocio.

Todo cambio de stock pasa por `MovimientosService.aplicarMovimientos`, dentro de una transacción y con bloqueo de filas (`SELECT … FOR UPDATE`) sobre las variantes afectadas.

```
apps/web/src/
├── api/          cliente.ts (fetch con /api, token y ErrorApi) y un archivo por módulo
├── sesion/       token en localStorage, ContextoSesion, ProveedorSesion y useSesion
├── paginas/      una página por ruta
├── componentes/  componentes reutilizables; navegacion/ (MenuLateral, BarraNavegacion) e iconos.ts (TAMANO_ICONO)
├── rutas/        definición del enrutador y rutas protegidas
├── estilos/      global.css con los tokens del design system en @theme
├── utilidades/   fechas, formato de pesos, montos, borradores y hooks compartidos
├── pwa/          registro del service worker
└── pruebas/      configuración de Vitest
```

`apps/web/src/rutas/secciones.ts` es la fuente única del menú y de las rutas por permisos: cada sección define su ruta, etiqueta, ícono y permisos requeridos; `soloClase` reserva secciones a una clase de usuario. `enBarra` indica para qué clases se prioriza la sección en la barra inferior del celular; el resto va en "Más".

### Desarrollo local

| Servicio | Puerto | Ruta |
|---|---|---|
| API | 3000 | prefijo `/api` |
| Web | 5173 | proxy `/api` → `http://localhost:3000` |
| Web (preview del build) | 4173 | `npm run preview:web`, proxy `/api` → `http://localhost:3000` |
| PostgreSQL | 5432 (solo 127.0.0.1) | contenedor `almacenity-db`, imagen `pgvector/pgvector:pg17` |
| Inicio de sesión | 3000 | `POST /api/seguridad/iniciar-sesion` |
| Perfil del usuario autenticado | 3000 | `GET /api/seguridad/perfil` (requiere token, o cookie de sesión y `X-Almacenity-Empresa` en el origen central) |
| Entrada central | 3000 | `POST /api/seguridad/entrada` (solo en el host de `CENTRAL_ORIGEN`; web en `/entrar`) |
| Verificación en dos pasos | 3000 | `/api/seguridad/mfa/ingreso/*` con `X-Almacenity-Mfa` (web en `/verificacion-en-dos-pasos`) y gestión en `/api/seguridad/mfa` (web en `/seguridad-de-la-cuenta`) |
| Compra central | 3000 | `/api/catalogo/compra` (tienda; web en `/catalogo/resultado`), `/api/ventas/compra` y `/api/seguridad/registro-cliente` (origen central; web en `/comprar`) y `/api/seguridad/promociones` |
| Alta y credenciales | 3000 | `/api/seguridad/activacion`, `/api/seguridad/restablecimiento` y `/api/seguridad/correo-acceso/confirmar` (origen central; web en `/activar-cuenta`, `/olvide-mi-contrasena`, `/restablecer-contrasena` y `/confirmar-correo`) |

Scripts raíz: `dev:api`, `dev:web`, `build`, `lint`, `test`, `format`, `format:check`, `db:up`, `db:down`, `db:logs`, `db:seed`, `db:reset`, `dev:tipos`, `preview:web`, `db:deploy`, `db:generate`, `db:migrate`, `db:studio`, `test:e2e`, `test:auditoria-identidades`, `identidades:auditar`.

Las e2e de la api corren con `npm run test:e2e` (raíz) sobre la base `almacenity_e2e` (variable `DATABASE_URL_E2E`), que se elimina y se recrea con migraciones y semilla en cada corrida (`scripts/pruebas-e2e.mjs`). Nunca usan la base de desarrollo `almacenity`, que puede tener datos manuales del usuario. En CI corren con el mismo script sobre `almacenity_e2e`; la base `almacenity` del job solo comprueba migraciones y semilla. El script activa en la base e2e el permiso `almacenity.permitir_varias_empresas` (fase 1 multiempresa), que ninguna base real tiene.

El service worker nunca guarda en caché respuestas de /api.

### Principios

1. La lógica de negocio vive en los servicios, nunca en los controladores. Esas operaciones se expondrán después como herramientas para un chatbot.
2. Autenticación con JWT y un guard que restringe cada ruta por permiso (`@Permiso`).
3. El stock solo cambia mediante un registro en `movimientos_inventario`. Nunca se edita `stock_actual` directamente.
4. La reserva de stock al crear un pedido se hace dentro de una transacción.
5. Las fotos se comprimen y redimensionan al subirlas (1200 px, WebP) y se genera una miniatura.
6. Cada acción registra su origen (persona o bot), pensando en la integración futura con IA.

### Design system

- Los colores, tamaños de texto, radios, sombras y puntos de quiebre salen solo de los tokens de `apps/web/src/estilos/global.css`, copiados del design system. La paleta, los tamaños y los radios por defecto de Tailwind están desactivados (`--color-*: initial`): clases como `bg-slate-800` o `text-sm` no generan estilos.
- Colores semánticos: `fondo`, `superficie`, `texto`, `texto-suave`, `borde`, `borde-interactivo`, `primario` (azul del logo, con `on-primario` blanco), `peligro`, `exito`, `advertencia`, `error`, `informacion` y sus variantes `-suave` y `-texto`. `acento` y `magenta` son solo decorativos.
- Tamaños de texto: `text-cuerpo-pequeno`, `text-cuerpo`, `text-cuerpo-destacado`, `text-boton`, `text-etiqueta`, `text-precio`, `text-subtitulo`, `text-titulo`, `text-titulo-grande`.
- Botones y campos usan las clases de `componentes/formulario/estilos.ts` (`CLASES_BOTON_PRINCIPAL`, `CLASES_BOTON_SECUNDARIO`, `CLASES_BOTON_PELIGRO`, `CLASES_BOTON_TEXTO`, `CLASES_CONTROL`, `CLASES_ETIQUETA`). Toda área táctil mide al menos 48 px.
- Íconos: solo Lucide, con los tamaños de `TAMANO_ICONO` (16, 20, 24, 48), siempre junto a texto visible o con `aria-label`. Sin emojis. Cada concepto tiene un ícono fijo (tabla de Iconografía del design system); cada sección de `secciones.ts` define el suyo.
- Logo: `public/logo-completo.webp` en inicio de sesión y registro; `public/icono.png` es la fuente del favicon y los íconos de la PWA (`npm run generar-iconos -w @almacenity/web`).

### Diseño responsive y uso del espacio

Regla permanente para toda vista nueva o rediseñada:

- Diseña para el espacio realmente disponible, descontando el menú lateral, los encabezados y las barras de navegación; no calcules la distribución solo con el ancho total de la ventana.
- En pantallas medianas y grandes evita una sola columna larga cuando el contenido pueda organizarse en cuadrículas, columnas o secciones lado a lado.
- Reparte el espacio de forma útil y equilibrada: sin tarjetas estrechas agrupadas a la izquierda, sin huecos grandes sin motivo y sin bloques que dejen mucho espacio vacío debajo.
- Adapta columnas y disposición al ancho disponible. En celular prioriza la lectura y las áreas táctiles; en pantallas mayores agrega columnas de forma progresiva. Los puntos de quiebre del tema son solo `sm` (30rem), `md` (48rem) y `lg` (64rem); usa consultas de contenedor (`@container`, `@3xl`, `@6xl`, etc.) cuando el ancho del componente dependa del espacio que le deja el menú u otro contenedor.
- Mantén límites cómodos para textos y formularios cuando estirarlos perjudique la lectura: aprovechar el ancho no significa que cada campo o tarjeta sea innecesariamente ancho.
- Evita alturas fijas que recorten contenido o produzcan huecos; deja que las tarjetas crezcan con su contenido y alinea sus acciones de forma consistente (por ejemplo, al pie con `mt-auto`).
- En tablas conserva el diseño visual del sistema, limita las filas cuando corresponda, pagina las listas largas y contén el desplazamiento horizontal dentro de la tabla. Ningún elemento oculto o solo accesible (por ejemplo `sr-only`) debe alargar el documento.
- Usa los tokens y componentes del design system existentes.
- Comprueba cada vista en anchos representativos de celular, tableta y escritorio: que el contenido use el espacio disponible, que no aparezca desplazamiento sin contenido visible y que no haya desbordamientos. Si no se puede hacer una revisión visual, indícalo claramente y no afirmes que el diseño quedó comprobado.

## 6. Modelo de datos (38 tablas)

Todas las tablas llevan `creado_en` y `actualizado_en`.

### Seguridad

- `usuarios`: id, nombre, telefono (opcional; dato de contacto y acceso heredado), correo (único por empresa sin distinguir mayúsculas ni espacios), correo_verificado_en (nulo hasta verificarlo; se borra al cambiar el correo), contrasena_hash (nulo en una cuenta pendiente), clase [desarrollador | dueno | empleado | cliente], rol_id (FK roles de su empresa y de la misma clase; nulo en el desarrollador), activo, activada_en (nulo mientras la cuenta invitada está pendiente; se fija una sola vez al activarla), version_credencial (sube al cambiar contraseña, correo, estado activo a inactivo, rol o clase, y revoca las sesiones de la cuenta)
- `roles`: id, empresa_id, nombre, clase [dueno | empleado | cliente], protegido, predeterminado, rol_origen
- `rol_permisos`: id, rol_id (FK roles), permiso (código del catálogo), asignado_por (FK usuarios, opcional); único por (rol_id, permiso)
- `roles_historial`: id, rol_id, nombre_rol, accion, permiso, realizado_por (FK usuarios, opcional), por_plataforma, fecha
- `usuario_permisos_historial`: registro de solo lectura de los ajustes individuales de permisos, retirados en la fase 27 junto con `usuario_permisos`
- `clientes`: id, usuario_id (FK usuarios, opcional), nombre, telefono (opcional desde la entrega 8), direccion, activo
- `enlaces_cuenta`: id, empresa_id, usuario_id (FK usuarios de la misma empresa), proposito [invitacion_primer_administrador | invitacion_empleado | restablecimiento_contrasena | cambio_correo], correo, token_hash (solo el hash SHA-256, único), creado_en, vence_en (24 h, 72 h, 1 h y 1 h según el propósito), usado_en, invalidado_en. Un pendiente por cuenta y propósito; solo se marca una vez como usado o invalidado; RLS
- `sesiones_cuenta`: id, empresa_id, usuario_id (FK usuarios de la misma empresa), identificador_hash (solo el hash SHA-256 del identificador opaco de la cookie, único), version_credencial, descripcion (navegador y sistema genéricos, opcional), creada_en, ultima_actividad_en, vence_en (creada_en + 12 h), cerrada_en, motivo_cierre [cierre | revocacion], mfa_verificado_en (fijo al crearla; obligatorio para las cuentas que exigen MFA). Máximo cinco abiertas por cuenta (la sexta se rechaza), 60 minutos de inactividad; RLS
- `aceptaciones_cuenta`: id, empresa_id, usuario_id (FK usuarios de la misma empresa), finalidad [terminos | aviso_tratamiento], version, aceptado_en. Inmutable, con RLS (D138, entrega 7)
- `codigos_verificacion_cuenta`: id, empresa_id, usuario_id, proposito [registro_cliente], codigo_hash, intentos (máximo 5), vence_en (10 min), usado_en, invalidado_en. Uno pendiente por cuenta; RLS
- `autorizaciones_promociones`: id, empresa_id, usuario_id, canal [correo], version, otorgada_en, retirada_en. Una vigente por cuenta y canal; solo se puede retirar; RLS (D79, D141)
- `reclamos_perfil_cliente`: id, empresa_id, usuario_id, cliente_id (opcional), telefono_declarado, motivo [contacto_no_verificable | conflicto | sin_coincidencia], origen [compra | registro_heredado]. Inmutable, con RLS; registrar un caso no vincula (D137, D151)
- `clientes_estado_historial`: id, empresa_id, cliente_id (FK clientes de la misma empresa), accion [desactivado | reactivado], realizado_por (FK usuarios de la misma empresa), origen, fecha. Inmutable, con RLS (D159)
- `mfa_totp_cuenta`: id, empresa_id, usuario_id, secreto_cifrado (AES-256-GCM con `CUENTAS_CLAVE_MFA`), confirmado_en, ultimo_paso. Uno confirmado y uno pendiente por cuenta; RLS
- `mfa_passkeys_cuenta`: id, empresa_id, usuario_id, credencial_id (única por empresa), clave_publica, contador, transportes, ultimo_uso_en; RLS
- `mfa_codigos_recuperacion_cuenta`: id, empresa_id, usuario_id, codigo_hash, usado_en. Un solo uso; RLS
- `mfa_desafios_cuenta`: id, empresa_id, usuario_id, tipo [registro | autenticacion], desafio_hash, version_credencial, vence_en (5 min), usado_en; RLS
- `mfa_ingresos_cuenta`: id, empresa_id, usuario_id, identificador_hash, metodo [central | heredado], version_credencial, vence_en (10 min), completado_en. Ingreso pendiente después de la contraseña y antes del MFA; RLS. Las cinco tablas `mfa_*_cuenta` borran en cascada con la cuenta y están separadas del MFA de los operadores de plataforma

### Inventario

- `categorias`: id, nombre; índice único sobre `lower(nombre)` (SQL manual, Prisma no lo representa ni lo detecta como diferencia)
- `cuartos`: id, nombre (único exacto, `cuartos_nombre_key`)
- `ubicaciones`: id, cuarto (FK a `cuartos.nombre`), caja; único exacto por (cuarto, caja). Cada ubicación es una caja dentro de un cuarto
- `productos`: id, codigo, nombre, descripcion, categoria_id (FK), ubicacion_id (FK), maneja_variantes, activo
- `variantes`: id, producto_id (FK), nombre, codigo, stock_actual, stock_reservado, stock_minimo, costo_promedio, activo
- `producto_fotos`: id, producto_id (FK), variante_id (FK, opcional), url, url_miniatura, principal
- `precios`: id, producto_id (FK), precio, vigente_desde, usuario_id (FK), origen; único por (producto_id, vigente_desde)
- `movimientos_inventario`: id, variante_id (FK), usuario_id (FK), tipo [entrada | salida | ajuste | devolucion | merma], cantidad, costo_unitario, stock_resultante, motivo, pedido_id (FK, opcional), origen, fecha

### Ventas

- `pedidos`: id, numero, cliente_id (FK), distribuidor_id (FK usuarios, opcional hasta asignar), empacador_id (FK usuarios, opcional), creado_por (FK usuarios), estado [pendiente | facturado | empacado | en_reparto | entregado | cancelado], total, fecha_empaque, fecha_entrega, origen, nota, clave_idempotencia (única), motivo_cancelacion, cancelado_por (FK usuarios, opcional), fecha_cancelacion
- `pedido_detalles`: id, pedido_id (FK), variante_id (FK), cantidad, precio_unitario, costo_unitario
- `facturas`: id, numero (sin secuencia: se asigna como el mayor + 1 bajo `pg_advisory_xact_lock`, nunca se reutiliza), pedido_id (FK, único), fecha, forma_pago [contado | financiado], fecha_vencimiento, total, saldo, estado [pendiente | pagada | anulada]

- `traspasos_compra`: id, empresa_id, token_hash (único), lineas (variantes y cantidades, sin precios), vence_en (5 min), usado_en. Un solo uso; RLS (D58, D83)
- `codigos_resultado_compra`: id, empresa_id, pedido_id, usuario_id, codigo_hash (único), vence_en (10 min), usado_en, invalidado_en. Uno pendiente por pedido; RLS (D73, D143)

### Finanzas

- `pagos`: id, factura_id (FK), monto, medio [efectivo | transferencia], recibido_por (FK usuarios), confirmado, confirmado_por (FK usuarios, opcional), cuadre_id (FK, opcional), origen, fecha
- `cuadres_efectivo`: id, distribuidor_id (FK usuarios), recibido_por (FK usuarios), fecha, monto_esperado, monto_entregado, diferencia
- `devoluciones`: id, pedido_detalle_id (FK), cantidad, motivo, estado [pendiente | aprobada | rechazada], monto_credito, resuelto_por (FK usuarios, opcional), fecha_resolucion, origen
- `devolucion_fotos`: id, devolucion_id (FK), url
- `excepciones_pago`: id, pago_id (único), factura_id, estado [abierta | cerrada], custodia [sin_verificar | banco | persona], custodio_id (FK usuarios, solo con custodia `persona`), resultado [no_recibida | registrado_por_error | devuelta], version, abierta_en, abierta_por (FK usuarios, vacío solo en la carga inicial), carga_inicial, cerrada_en, cerrada_por. Llave compuesta (pago_id, factura_id) → pagos(id, factura_id)
- `excepciones_pago_eventos`: id, excepcion_id, tipo [abierta | recepcion_verificada | entregado_a_bodega | no_recibida | registrado_por_error | devuelta], registrado_por, entregado_por, recibido_por, custodia_resultante, custodio_resultante_id, nota, referencia, fecha_hecho, clave_idempotencia (única), origen. Inmutable
- `reembolsos_pago`: id, pago_id (único), excepcion_id (único), evento_id (único), monto, medio_salida, entregado_por, registrado_por, fecha_devolucion, referencia, origen. Inmutable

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
11. Las restricciones CHECK de integridad viven en la migración inicial (`apps/api/prisma/migrations`); toda migración futura que toque esas columnas debe conservarlas.
12. `origen` [persona | bot] (principio 6) existe en `precios`, `movimientos_inventario`, `pedidos`, `pagos`, `devoluciones`, `excepciones_pago_eventos`, `reembolsos_pago` y `clientes_estado_historial`, con `persona` por defecto.
13. Todas las fechas son `timestamptz`. Las fechas "AAAA-MM-DD" que escribe el usuario se interpretan en America/Bogota.
14. Cada ubicación pertenece a un cuarto registrado: la llave foránea `ubicaciones_cuarto_fkey` (`ON UPDATE CASCADE`, `ON DELETE RESTRICT`) hace que renombrar un cuarto renombre sus cajas y que no se pueda borrar un cuarto con cajas. Un cuarto puede existir sin cajas. La migración `20261119120000_cuartos` crea la tabla y la llena con los nombres distintos que ya existían en `ubicaciones.cuarto`. Las semillas (`semilla.ts` y `semilla-demo-inventario.ts`) registran el cuarto con `upsert` antes de crear sus ubicaciones.
15. Excepciones de pagos de facturas anuladas (migración `20261123120000_excepciones_pago`):
    - Una factura anulada nunca se vuelve a activar (trigger `facturas_anulacion_definitiva`).
    - Anular una factura con pagos responde 409: esa anulación aún no está disponible, así que anular ya no abre excepciones nuevas. Las excepciones existentes vienen de la carga inicial, con esta custodia: transferencia pendiente → `sin_verificar`; transferencia confirmada → `banco`; efectivo sin cuadre → quien recibió el pago; efectivo cuadrado → quien recibió el cuadre; datos incoherentes → `sin_verificar` con nota.
    - Una excepción, sus eventos y su reembolso nunca modifican el pago, el saldo de la factura ni el cuadre. El reembolso es siempre por el monto total del pago y puede salir por un medio distinto.
    - El trigger `excepciones_pago_validar_factura` rechaza excepciones sobre facturas vigentes y cambios de pago o factura; `historial_pagos_inmutable` impide modificar o borrar eventos y reembolsos. Que el monto del reembolso iguale el del pago lo asegura el servicio bajo bloqueo (el pago de una factura anulada ya no cambia), sin trigger.
    - La migración carga las excepciones de pagos de facturas que ya estaban anuladas, con `carga_inicial`; la custodia solo se deduce cuando los datos lo permiten.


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

### Decisiones de la iteración 2

1. Crean pedidos el cliente (desde el catálogo), el distribuidor (a nombre de un cliente) y la encargada (pedidos que llegan por WhatsApp o teléfono).
2. El catálogo tiene un enlace público, sin iniciar sesión, con fotos, precios y disponibilidad. Cualquier visitante puede añadir productos a un carrito guardado en su navegador. Al terminar puede iniciar sesión, crear su cuenta de cliente o, si no quiere, exportar el carrito a un chat de WhatsApp de la bodega con código, variante, cantidad, precio unitario y total. El stock solo se reserva cuando un cliente con sesión genera el pedido. El número de WhatsApp de la bodega es configurable (variable de entorno, nunca escrito en el código); el provisional para pruebas es +57 313 278 8496 y solo va en el `.env` local, no en `.env.example`.
3. El pedido nace `pendiente` con el stock reservado. La encargada lo revisa y lo factura; la factura se crea en ese momento y el pedido pasa a `facturado`.
4. Al facturar, quien factura elige contado o financiado y, si es financiado, digita el plazo.
5. El cliente y el distribuidor pueden cancelar un pedido mientras está `pendiente`; la encargada, hasta antes de empacarlo. Cancelar libera la reserva. Si el pedido tenía factura, la factura no se borra: pasa a `anulada` con un motivo obligatorio, quién la anuló y cuándo, y sale del listado principal de facturas a un apartado de anuladas.
6. Un pedido `pendiente` se puede editar (agregar o quitar productos y cambiar cantidades), ajustando la reserva.

### Historias de usuario de la iteración 2

| ID | Historia | Criterio de aceptación |
|---|---|---|
| HU-09 | Como visitante, quiero ver el catálogo por un enlace público sin iniciar sesión. | Muestra productos activos con foto, precio vigente y disponibilidad; se puede buscar y filtrar por categoría. |
| HU-10 | Como visitante o cliente, quiero añadir productos al carrito. | El carrito se conserva en el navegador, no supera el disponible y muestra el total. |
| HU-11 | Como visitante, quiero enviar mi carrito por WhatsApp sin crear cuenta. | Abre un chat con la bodega con código, variante, cantidad, precio unitario y total de cada línea, y el total del pedido. |
| HU-12 | Como visitante, quiero crear mi cuenta de cliente. | Con nombre, teléfono, dirección y contraseña queda creado el usuario con rol cliente y su registro en clientes, y conserva el carrito. |
| HU-13 | Como cliente, quiero convertir mi carrito en un pedido. | El pedido queda `pendiente`, con precio y costo copiados y el stock reservado en una transacción; si algo no alcanza, indica qué líneas. |
| HU-14 | Como distribuidor o encargada, quiero crear un pedido a nombre de un cliente. | El pedido queda registrado con el cliente y con quién lo creó, con la misma reserva que HU-13. |
| HU-15 | Como cliente, distribuidor o encargada, quiero editar o cancelar un pedido según su estado. | La reserva se ajusta o se libera y nunca queda stock negativo ni reservado de más. |
| HU-16 | Como encargada, quiero facturar un pedido pendiente. | Se crea la factura con número consecutivo, forma de pago, plazo si es financiada, total y saldo, y el pedido pasa a `facturado`. |
| HU-17 | Como encargada, quiero anular una factura con un motivo. | La factura queda `anulada` con motivo, usuario y fecha, sale del listado principal, aparece en el apartado de anuladas y el pedido se cancela liberando la reserva. |
| HU-18 | Como encargada, quiero ver los pedidos por estado y las facturas con su saldo. | Listados con filtros por estado, cliente y fechas. |
| HU-19 | Como cliente, quiero ver mis pedidos y su estado. | Lista solo los pedidos del cliente, con su detalle y estado. |
| HU-20 | Como encargada, quiero crear, renombrar y eliminar categorías. | Los nombres no se repiten (sin distinguir mayúsculas) y una categoría con productos no se puede eliminar hasta moverlos. |
| HU-21 | Como encargada, quiero ver y editar los clientes. | Puede buscar, corregir nombre, teléfono y dirección, y desactivar un cliente sin perder su historial. |
| HU-22 | Como cliente, quiero editar mi perfil. | Puede cambiar su dirección, su nombre y su contraseña (con la contraseña actual). |
| HU-23 | *Retirada por D117 en lo que respecta al teléfono como identificador de acceso; el cambio del correo de acceso lo define D117.* Como dueño, quiero cambiar el teléfono de un usuario. | El teléfono nuevo no puede estar en uso y el usuario inicia sesión con él desde ese momento. |

Orden de desarrollo: HU-09, HU-10, HU-11, HU-12, HU-13, HU-19, HU-14, HU-15, HU-20, HU-16, HU-17, HU-18, HU-21, HU-22 y HU-23.

### Decisiones de la iteración 3 (cobros y cuadres)

1. El distribuidor solo puede consultar y registrar pagos de facturas de los pedidos que él entregó (pedido `entregado` con él como repartidor).
2. Los pagos por transferencia quedan pendientes hasta que el dueño o la encargada los confirman. Las transferencias no se rechazan ni llevan comprobante adjunto.
3. El dueño o la encargada registran el cuadre de efectivo de un distribuidor. La diferencia queda registrada en el cuadre y no crea otra deuda.
4. Al registrar un pago, la suma de los pagos pendientes de la factura más el nuevo pago no puede superar su saldo actual.
5. Se conservan las reglas 7 y 8 del modelo: solo los pagos confirmados (y los créditos por devoluciones aprobadas) descuentan el saldo, y el efectivo queda pendiente hasta incluirse en un cuadre.
6. Excepciones aprobadas para pagos de facturas anuladas (permiso `pagos.resolver_anulados`, por defecto dueño y encargada):
   - Una transferencia pendiente de una factura anulada se puede marcar "no recibida" (excepción a la regla 2). También se puede verificar como recibida en el banco y luego devolver; `pago.confirmado` no cambia.
   - El efectivo de una factura anulada se resuelve con "entregado a la bodega" (cambia la custodia a otro usuario activo con `pagos.resolver_anulados`; no cierra), "devuelto al cliente" (reembolso) o "registrado por error; dinero no recibido" (solo mientras sigue con quien lo recibió y sin cuadre).
   - Toda acción exige nota; la referencia es opcional; la fecha del hecho no puede ser futura (tolerancia de un minuto) ni anterior a la anulación.
   - Se permiten resoluciones propias, guardando por separado quién recibió el pago, quién entrega o recibe el dinero y quién registra el evento.
   - No se aplica un pago a otra factura.

## 8. Estado actual

### Iteración 0: terminada

Monorepo, entorno local con Docker, esquema de 16 tablas con migración inicial y semilla, autenticación JWT con guard de roles, esqueleto del frontend como PWA, ESLint, Prettier y GitHub Actions en verde.

El despliegue en un entorno de pruebas (paso 10) se pospone hasta antes del uso real en la bodega. Mientras tanto, las pruebas se hacen en local y desde el celular por la red local (`http://<IP-del-PC>:5173`). Para probar la instalación de la PWA se puede usar un túnel HTTPS temporal (`cloudflared tunnel --url http://localhost:4173`).

### Iteración 1: terminada

HU-01 a HU-08 terminadas: usuarios y roles, productos con variantes, fotos, precios programados, ubicaciones, entradas, salidas y ajustes con bloqueo de filas, alertas de stock con reposición directa e historial de movimientos paginado.

### Iteración 2: en curso

Terminadas:
- HU-09: catálogo público en `/catalogo` y `/api/catalogo`, módulo `inventario/catalogo`, sin campos internos ni de costo.
- HU-10: carrito en `apps/web/src/carrito/` (localStorage `almacenity.carrito` con versión, montos en centavos, sincronización entre pestañas) y revalidación con `GET /api/catalogo/variantes?ids=`.
- HU-11: exportar el carrito a WhatsApp (`apps/web/src/carrito/whatsapp.ts`); el número sale de `GET /api/configuracion/publica` (`comun/configuracion`, variable `WHATSAPP_BODEGA`).
- HU-12: registro de clientes en `POST /api/seguridad/registro` y `/registro`; la entrega 8 retiró el enlace automático por teléfono (D137, D151, D161): siempre crea un perfil propio y, si hay perfiles activos sin cuenta con ese teléfono, registra el caso en `reclamos_perfil_cliente`. Límite de 10 registros exitosos por hora por IP (en memoria).

- HU-13 (api): `POST /api/ventas/pedidos` para el cliente, con `ReservasService` (`inventario/reservas`, única vía que modifica `stock_reservado`, mismo bloqueo ordenado que movimientos), validación de `precioEsperado`, `clave_idempotencia` única con `pg_advisory_xact_lock`, columna `nota` y límite de 30 pedidos por hora por usuario. Errores 409 estructurados con `lineas` (stock o precio).
- HU-13 (web): confirmación en `/catalogo/carrito/confirmar` y pedido recibido en `/catalogo/pedido/:numero`; clave de idempotencia en sessionStorage ligada a la firma del carrito (`apps/web/src/pedidos/claveIdempotencia.ts`), con respaldo de UUID para HTTP sin contexto seguro; `ErrorApi.datos` conserva el cuerpo de los 409.

- HU-19 (api): `GET /api/ventas/mis-pedidos` (paginado, filtro por estado, tres consultas por página) y `GET /api/ventas/mis-pedidos/:numero` (404 para pedidos ajenos, factura vigente o null).
- HU-19 (web): `/mis-pedidos` y `/mis-pedidos/:numero` con línea de tiempo y "Volver a pedir"; estados en lenguaje del cliente en `apps/web/src/pedidos/estados.ts` (las pantallas internas usan los nombres del design system).
- HU-14 (api): clientes en `ventas/clientes` (`GET/POST /api/ventas/clientes`, búsqueda por nombre o dígitos del teléfono, 409 con el cliente existente) y `POST /api/ventas/pedidos/por-cliente`. La creación de pedidos es un único `crearPedido(solicitud, autor)` compartido con HU-13; la idempotencia se compara con `creado_por`. `distribuidor_id` queda null hasta la entrega (iteración 3). Límite de 120 pedidos por hora por empleado.
- HU-14 (web): `/pedidos/nuevo` en tres pasos (cliente, productos desde el catálogo público, confirmar), borrador por usuario (`almacenity.borrador.pedido.<idUsuario>`) y clave de idempotencia propia del empleado. `/pedidos` es un índice provisional hasta HU-18. Los números se muestran como "Pedido #X" y "Factura #X" (design system).

- HU-15 (api): editar (`PUT`) y cancelar (`POST …/cancelar`) pedidos pendientes en `/api/ventas/mis-pedidos/:numero` (cliente) y `/api/ventas/pedidos/:numero` (distribuidor solo los que creó; encargada y Administrador todos). `ReservasService.ajustar` aplica aumentos y disminuciones en un solo bloqueo. Versión = `actualizado_en` (`versionEsperada`, 409 si cambió, salvo edición idéntica). Las líneas existentes conservan su precio copiado; las nuevas toman el vigente. Motivo de cancelación obligatorio para empleados. Cancelar un pedido facturado queda para HU-17.

- HU-15 (web): editar y cancelar desde `/mis-pedidos/:numero` y desde la ficha del empleado `/pedidos/:numero`, con `EditorLineasPedido`, `FormularioEdicionPedido`, `ConfirmarCancelacion` y `useGestionPedido` compartidos; `/pedidos` tiene "Ir al pedido #".

- Infraestructura: e2e sobre `almacenity_e2e` con doble protección contra la base de desarrollo (script raíz y `test/entorno-e2e.ts`).

- HU-20 (api): `GET/POST /inventario/categorias` con conteos, `PATCH /inventario/categorias/:id`, `POST …/:id/mover-productos` y `DELETE …/:id` (409 si tiene productos, también en carrera por llave foránea).
- HU-20 (web): `/categorias` para la encargada (ícono `Tags`, en "Más"), con creación, renombre en línea y "Mover y eliminar".
- HU-16 (api): `POST /api/ventas/pedidos/:numero/facturar` (encargada) en `ventas/facturas/`, con numeración sin saltos, vencimiento al final del día (hoy + plazo) en Bogotá, `plazoDias` calculado (no se guarda), reintento idéntico → 200 y versión como en HU-15. La reserva no cambia al facturar.
- Facturas (api, parcial HU-18): `GET /api/ventas/facturas`, protegido por `facturas.ver`, lista paginada por estado, clienteId y rango de fechas en hora de Bogotá; excluye anuladas por defecto. La respuesta actual reutiliza `FacturaEmpleado` e incluye teléfono/dirección del cliente; limitar el listado a campos de resumen antes de exponerlo en la web.
- Empaque: flujo completo en API y web. `GET /api/ventas/empaque/pedidos` devuelve la cola paginada de pedidos facturados con cliente, indicaciones, líneas y ubicación. `POST /api/ventas/empaque/pedidos/:numero/empacar` cambia estado bajo bloqueo, registra empacador/fecha y es idempotente en reintentos. La web presenta la cola, maneja carga/error/vacío/paginación, marca pedidos, actualiza el total y resuelve conflictos 409 con recarga verificable y reintento de consulta.
- Permisos (api; historial, reemplazado por los roles por empresa de las fases 23 a 27, sección 2): rol `desarrollador`, catálogo de permisos con valores por defecto por rol, `usuario_permisos`, `@Permiso` y `PermisosGuard`; `GET /api/seguridad/perfil` devuelve `permisos`. El dueño ya no pasa todas las rutas.
- Administración de permisos (api; historial, los ajustes individuales se retiraron en la fase 27): catálogo, permisos efectivos, historial paginado, cambio individual, restablecimiento y limpieza al cambiar de rol; historial transaccional. `PATCH /api/seguridad/usuarios/:id` revalida bajo bloqueo y serializa cambios que afectarían al último dueño o desarrollador activo. La migración de `usuario_permisos_historial` está escrita, pendiente de aplicar.
- Administración de permisos (web, preparación): `obtenerPerfil()` y el estado de sesión conservan `PerfilUsuario.permisos`; el perfil se carga después del inicio de sesión/registro antes de completar la navegación.
- Administración de permisos (web, parcial): menú, barra, inicio y rutas protegidas usan permisos efectivos. Catálogo aparece para quien puede iniciar pedidos desde él; Mis pedidos queda solo para clientes. Productos usa `productos.ver` para lista/ficha y `productos.gestionar` para crear/editar, con destinos de navegación según los permisos. La API ya permite listar categorías con cualquiera de esos dos permisos; falta que el formulario de creación use siempre esa lista completa de inventario en vez del catálogo público cuando el usuario no tiene `productos.ver`. La administración de roles y permisos en la web llegó con la fase 26 (`/usuarios/roles`, sección 5.10 de `docs/arquitectura-multiempresa.md`).

- Ubicaciones y cuartos (api): `GET /api/inventario/cuartos` (cuartos con su número de cajas, incluidos los vacíos) y `GET /api/inventario/ubicaciones`, con `ubicaciones.gestionar` o `ubicaciones.administrar`; `POST /api/inventario/cuartos` y `PATCH /api/inventario/cuartos/:id` (`{ nombre }`), y `POST /api/inventario/ubicaciones` y `PATCH /api/inventario/ubicaciones/:id` (`{ cuartoId, caja }`, editar cambia el nombre de la caja o la mueve de cuarto), con `ubicaciones.administrar`. Los nombres se normalizan (espacios recortados y colapsados) y miden de 1 a 40 caracteres; un nombre que choca con otro sin distinguir mayúsculas responde 409 (cambiar solo las mayúsculas del mismo cuarto o caja se permite); un cuarto o ubicación inexistente responde 404. No hay eliminación de cuartos ni de cajas. La asignación (`PUT /api/inventario/productos/:id/ubicacion`, `ubicaciones.gestionar`) sigue creando la ubicación y su cuarto si no existen, y reutiliza el cuarto registrado sin distinguir mayúsculas. Crear y renombrar cuartos, crear y editar cajas y asignar comparten el bloqueo `pg_advisory_xact_lock(7302, 0)` dentro de su transacción.
- Ubicaciones y cuartos (web): pestaña "Administrar" en `/ubicaciones`, visible solo con `ubicaciones.administrar`, para crear y renombrar cuartos y crear y editar cajas. La sección `/ubicaciones` se muestra con cualquiera de los dos permisos; sin `ubicaciones.gestionar` (Administrador) no aparece el botón de asignar ubicación. La migración `20261119120000_cuartos` debe aplicarse en cada base con `npm run db:deploy`.

- Excepciones de pagos anulados (api y web): migración `20261123120000_excepciones_pago`, permiso `pagos.resolver_anulados`, `GET /api/finanzas/excepciones-pago/:id` (eventos y reembolso) y `POST /api/finanzas/excepciones-pago/:id/acciones` con `versionEsperada` (409 con la versión actual) y `claveIdempotencia` (única en el evento; reintento idéntico 200, otro cuerpo 409; un rechazo no la consume). La anulación responde `excepcionesAbiertas`; el detalle de factura incluye `pagos` con su excepción. El listado global de excepciones, las bandejas `transferencias-en-revision` y `efectivo-en-revision` y el detalle de cuadres fueron retirados. Orden de bloqueos: claves de aplicación (idempotencia) → pedido → facturas → variantes → pagos → excepciones; la anulación bloquea el pedido y la factura antes de liberar la reserva. En la web, las excepciones se consultan y se resuelven desde el detalle de la factura (`/facturas/:numero`).

- Autenticación centralizada, entrega 1 (autorización y roles; sección 8.1 de `docs/autenticacion-centralizada.md`), **en parte**: permisos `empleados.gestionar` y `clientes.gestionar`, roles predeterminados «Empleado» y «Administrador de tienda», rutas `/api/seguridad/empleados` para empleados comunes (nombre y estado), `PATCH /api/ventas/clientes/:id` y desactivación y reactivación de perfiles de clientes (D154, D157 a D159: reactivar solo el Administrador de la empresa, historial de pedidos con el perfil inactivo y auditoría en `clientes_estado_historial`; con ello HU-21 queda cubierta para quien tenga `clientes.gestionar`), `clientes.gestionar` asignable a la Encargada sin ser predeterminado (D155), denegación por defecto en `PermisosGuard` con `@SoloSesion`, marca `@FlujoHeredado` (solo documental, D160; retirada en la entrega 7 junto con esos flujos), nombre visible «Administrador de la empresa» y secciones web `/empleados` (solo clase `empleado`) y `/clientes` (pestañas de activos e inactivos). Pruebas unitarias, de la web, tipos, lint, formato y la suite e2e completa en verde en un PostgreSQL desechable, después de corregir la carrera de `registrar_fallos_limites_plataforma` con la migración `20270110120000_limites_plataforma_concurrencia` (sin aplicar en ninguna base persistente; sección 8.1); sin revisión visual. Las migraciones `20270107120000_roles_administrador_tienda`, `20270108120000_permiso_clientes_gestionar` y `20270109120000_clientes_estado_historial` **no se han aplicado** en la base de desarrollo ni en ninguna base real; las dos primeras se conservan intactas y, antes de aplicarlas con `npm run db:deploy`, hay que revisar en cada entorno si aplicó la versión editada de la primera (commit `1e73ab4`) y, si es así, detener el despliegue hasta acordar su reconciliación (D162, procedimiento en la sección 8.1). La creación de cuentas y los restablecimientos por el Administrador de tienda y el retiro de los flujos heredados llegaron en la entrega 7. **D156 sigue sin implementar en el acceso comercial:** el desarrollador tiene todos los permisos. Pendiente: acceso comercial por defecto del desarrollador (D156), reversión de las tres migraciones, consulta del historial de estado de perfiles (se registra, sin ruta ni pantalla) y, sin regla aprobada, si la persona titular puede editar o cancelar un pedido pendiente de su perfil inactivo (hoy recibe 403; los empleados sí pueden según sus permisos).

- Autenticación centralizada, entrega 2 (código de empresa, D133, D146 y D153; sección 8.2 de `docs/autenticacion-centralizada.md`): columna `empresas.codigo_empresa` (nula = pendiente de asignación por un operador de plataforma), distinta de `identificador` y `subdominio`, única, con el formato de D146 y sin los nombres reservados de D21, inmutable una vez asignada; registro inmutable `codigos_empresa` de todos los códigos asignados, también los retirados al borrar una empresa (`retirado_en`), que impide reutilizarlos; código inicial desde el subdominio solo si cumple D146 y D21, en la migración y en el alta (si no, queda pendiente); asignación por operador con `PATCH /api/plataforma/empresas/:id/codigo` (`plataforma.empresas.crear`, MFA, función `asignar_codigo_empresa` con quién y cuándo) y `codigoEmpresa` en el listado y el alta de plataforma. Pruebas unitarias y e2e en una base desechable (resultados en la sección 8.2). La migración `20270111120000_codigo_empresa` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. El código todavía no se usa en el inicio de sesión (entrega 5) y no hay flujo para renombrarlo.

- Autenticación centralizada, entrega 3 (correo y enlaces; sección 8.3 de `docs/autenticacion-centralizada.md`), **solo infraestructura**: correo único por empresa después de normalizarlo y `usuarios.correo_verificado_en` (los correos existentes quedan sin verificar y cambiar el correo quita la verificación); tabla `enlaces_cuenta` con RLS; interfaz `CorreoTransaccional` (`comun/correo`) con `CORREO_CUENTAS_CANAL` vacío (sin proveedor: todo envío falla) o `buzon_local` (en memoria, solo con `NODE_ENV` `development` o `test`); `EnlacesCuentaService` (emitir y consumir), `EnvioEnlacesService` y `LimitesEnlacesService` en `seguridad/enlaces`, sin rutas. La migración `20270112120000_correo_enlaces_cuenta` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. Los flujos que la usan (invitaciones, activación, restablecimiento y cambio de correo) llegaron en la entrega 7; el proveedor de correo sigue pendiente (D84, D144).

- Autenticación centralizada, entrega 4 (sesiones y límites; sección 8.4 de `docs/autenticacion-centralizada.md`), **solo infraestructura**: decisión nueva D163 (cookie por empresa con contexto por pestaña, aprobada al implementar). `usuarios.version_credencial` y tabla `sesiones_cuenta` con RLS (solo el hash del identificador, 12 horas, 60 minutos de inactividad, cinco por cuenta con rechazo de la sexta, revocación por trigger al cambiar contraseña, correo, estado, rol o clase); `SesionesCuentaService`, `AutenticadorSesionCuenta` y `OrigenCentralService` en `seguridad/sesiones`; cookie `__Host-almacenity_sesion_<código>` (`HttpOnly`, `Secure`, `SameSite=Lax`, sin `Domain`) elegida por el encabezado `X-Almacenity-Empresa`, solo en el host de `CENTRAL_ORIGEN` (vacía: rutas desactivadas) y con `Origin` exigido en escrituras; `@SesionCuenta()` hace que `AutenticacionGuard` autentique esa ruta con la cookie y no con el JWT; rutas `GET /api/seguridad/sesiones`, `POST …/:id/cerrar`, `POST …/cerrar-otras` y `POST …/cerrar-actual`. `LimitesCuentasService` (`seguridad/limites-cuentas`): contadores en PostgreSQL (almacén de `limites_plataforma`, claves `cuentas:…`) por operación (`inicio_sesion`, `reautenticacion`, `verificacion_mfa`) y, en cada una, por cuenta (cinco fallos en 15 minutos con demoras progresivas, fijo por D80 y D149), por IP y por operación en la empresa; los umbrales de IP y operación no tienen valor por omisión (`LIMITES_CUENTAS_<OPERACION>_POR_IP` y `…_POR_OPERACION`) y sin ellos la operación responde 503. La migración `20270113120000_sesiones_cuenta` **no se ha aplicado** en la base de desarrollo ni en ninguna base real (D162 antes de desplegar). Desde la entrega 5 las emite la entrada central. Pendiente: purga de sesiones viejas y reversión de la migración.

- Autenticación centralizada, entrega 5 (entrada central, D76, D97 a D99, D136 y D163; sección 8.5 de `docs/autenticacion-centralizada.md`): `POST /api/seguridad/entrada` (`seguridad/entrada/`, `@Publico`, solo en el host de `CENTRAL_ORIGEN` y con su `Origin`) con código de empresa, correo y contraseña. El código solo elige la empresa (debe existir, estar activa y no suspendida); la cuenta debe ser de esa empresa, activa, con el correo normalizado y verificado; cualquier fallo responde el mismo 401 genérico. Contraseñas con `seguridad/contrasenas/contrasena-cuenta.ts`: Argon2id de D76 (m=19456, t=2, p=1) y rehash de bcrypt al entrar, en la misma transacción que crea la sesión; el inicio de sesión heredado y el cambio de contraseña verifican ambos formatos, pero los hashes nuevos del flujo heredado siguen en bcrypt. Crea la sesión de la entrega 4, cierra la anterior de esa empresa en el navegador, fija `__Host-almacenity_sesion_<código>` y devuelve `{ codigoEmpresa, venceEn }`; la sexta sesión responde 409 con la explicación. Límites de `LimitesCuentasService` (`inicio_sesion`, claves por código de empresa y correo) antes de consultar nada; sin `LIMITES_CUENTAS_INICIO_SESION_POR_IP` y `…_POR_OPERACION` responde 503. `AutenticacionGuard` autentica con la cookie toda ruta privada que llegue con `X-Almacenity-Empresa`, sin usar el JWT. Web: `/entrar`, `/mis-sesiones` (en el menú solo con sesión central), código en `sessionStorage` (`almacenity.empresa`) y encabezado en `api/cliente.ts`; en esa pestaña se ignora el token heredado. Sin migración nueva; sin revisión visual. Diferido: tiempo real y push con la sesión central (en esas pestañas no hay tiempo real), MFA (entrega 6), invitaciones, restablecimiento y cambio de correo (entrega 7), registro (entrega 8), Google (entrega 10) y retiro del flujo heredado (contracción).
- Autenticación centralizada, entrega 6 (MFA de las cuentas de empresa, D108, D114, D121, D129, D148 y D152; sección 8.6 de `docs/autenticacion-centralizada.md`): `requiereMfa` (`packages/tipos/src/mfa.ts`) lo exige a la clase `dueno`, a la clase `desarrollador` y a los empleados con `empleados.gestionar` (Administrador de tienda); el resto no cambia. Después de la contraseña, el inicio heredado y la entrada central de esas cuentas solo devuelven un ingreso pendiente (`{ mfa: { token, venceEn, requiere } }`, 10 minutos, un solo uso, solo el hash guardado en `mfa_ingresos_cuenta`), que en el encabezado `X-Almacenity-Mfa` abre únicamente las rutas públicas de `/api/seguridad/mfa/ingreso` (enrolamiento o verificación); la sesión central (con `mfa_verificado_en`) o el JWT heredado (con `mfa: true` y `vc`) se emiten solo al confirmar el factor. `validarSesion` rechaza los JWT de esas cuentas sin `mfa` o con `vc` distinto de `version_credencial` (los JWT administrativos anteriores dejan de valer) y `AutenticadorSesionCuenta`, las sesiones centrales sin MFA. Factores: passkeys con `@simplewebauthn/server` y `@simplewebauthn/browser` (preferidas; RP ID `DOMINIO_PUBLICO` o el host, desafíos de 5 minutos de un solo uso), TOTP reutilizando `plataforma/mfa/totp.ts` con el secreto cifrado por `CUENTAS_CLAVE_MFA` (sin ella, 503) y diez códigos de recuperación de un solo uso (solo hashes). Gestión propia en `/api/seguridad/mfa` (`@SoloSesion`): cada cambio exige reautenticación con un factor vigente, sube `version_credencial` (revoca sesiones y JWT) y renueva el acceso del cliente que lo hizo; no se quita el único factor y nadie gestiona el MFA de otra persona. Límites `verificacion_mfa` y `reautenticacion` (sin sus umbrales `LIMITES_CUENTAS_VERIFICACION_MFA_*` y `LIMITES_CUENTAS_REAUTENTICACION_*`, 503). Web: `/verificacion-en-dos-pasos` (ingreso en memoria, sin guardar nada antes de completar) y `/seguridad-de-la-cuenta`. La migración `20270114120000_mfa_cuentas` **no se ha aplicado** en la base de desarrollo ni en ninguna base real (D162 antes de desplegar). **La recuperación por el soporte central cuando se pierden todos los factores (D129) no está implementada y queda bloqueada:** no hay bypass ni recuperación automática. Sin revisión visual ni prueba de passkeys en dispositivos reales. Pendiente: esa recuperación, rotación de `CUENTAS_CLAVE_MFA`, purga de ingresos y desafíos, reversión de la migración, MFA con Google (entrega 10) (el enrolamiento al aceptar la invitación, D122, llegó en la entrega 7).
- Autenticación centralizada, entrega 7 (alta, restablecimiento y cambio de correo, D100, D101, D116, D117, D122, D123, D135, D138, D145, D156 y D160; sección 8.7 de `docs/autenticacion-centralizada.md`): cuentas pendientes (`usuarios.activada_en`; contraseña y teléfono opcionales; inactivas y sin acceso hasta activarse una sola vez con el correo verificado, una contraseña y las aceptaciones) y tabla inmutable `aceptaciones_cuenta` (D138, versión y fecha por finalidad). Invitación del primer Administrador al correo (24 horas, `invitar_primer_administrador`, `POST /api/plataforma/empresas/:id/invitaciones` con `{ nombre, correo }`; se retiraron la invitación por teléfono, `/invitacion` y `LimitesInvitacionesService`) y de empleados (72 horas; ver sección 2). Activación en `/activar-cuenta` (`POST /api/seguridad/activacion/consultar` y `POST /api/seguridad/activacion`, origen central): verifica el correo, guarda la contraseña con Argon2id, registra las aceptaciones y, si la cuenta exige MFA, devuelve el ingreso pendiente de la entrega 6 y solo la activa al configurar el factor. Restablecimiento: iniciado por un administrador o pedido por la persona (`POST /api/seguridad/restablecimiento`, siempre 202 genérico y trabajo después de responder), enlace de una hora y un solo uso al correo verificado, revoca sesiones y enlaces (`…/completar`). Cambio del propio correo: `POST /api/seguridad/perfil/correo` con contraseña (y factor si exige MFA), enlace de una hora al nuevo, aviso al anterior, el correo vigente sigue hasta confirmar (`POST /api/seguridad/correo-acceso/confirmar`); nadie cambia el correo de otra persona. Web: `/activar-cuenta`, `/olvide-mi-contrasena`, `/restablecer-contrasena`, `/confirmar-correo`, «Invitar usuario», «Invitar empleado», acciones de invitación y restablecimiento en la ficha y «Correo de acceso» (`/perfil` para clientes, `/correo-de-acceso` para el personal). Criterio de revocación: el JWT heredado solo se compara con `version_credencial` en las cuentas con MFA (como en la entrega 6), así que recibir `empleados.gestionar` invalida el token y exige MFA, y para las demás un cambio de rol o permisos sigue aplicando desde la siguiente petición; **límite conocido:** restablecer o cambiar el correo no revoca el JWT heredado de una cuenta sin MFA (sí sus sesiones centrales). Los textos legales no se redactaron: sin `CUENTAS_TERMINOS_*` y `CUENTAS_AVISO_TRATAMIENTO_*` la activación responde 503, y producción sigue bloqueada por D140, D150 y el proveedor de correo. La migración `20270115120000_alta_restablecimiento_correo` **no se ha aplicado** en la base de desarrollo ni en ninguna base real (D162 antes de desplegar). Sin revisión visual. Pendiente: textos legales, proveedor de correo, umbrales, reversión de la migración, acceso comercial del desarrollador (D156) y la recuperación sin factores (D129).
- Autenticación centralizada, entrega 8 (compra desde el catálogo, D58, D64, D73, D79, D102, D137, D138, D141, D143, D151 y D161; sección 8.8 de `docs/autenticacion-centralizada.md`), **en parte**: con `CENTRAL_ORIGEN`, el carrito del visitante ofrece «Continuar compra», que emite un traspaso de 5 minutos y un solo uso hacia `/comprar` (`ventas/compra/`); allí la persona entra o crea su cuenta de cliente de esa empresa (`seguridad/registro-clientes/`: respuesta genérica, código de 6 dígitos de 10 minutos y cinco intentos, aceptaciones versionadas), completa su perfil (nombre y dirección obligatorios, teléfono opcional), crea el pedido con `POST /api/ventas/pedidos` y vuelve con un código de resultado de 10 minutos a la tienda que calcula el servidor, nunca a una dirección recibida. Promociones opcionales, versionadas y retirables (`seguridad/promociones/`, tarjeta en `/perfil`). Ninguna ruta vincula ya perfiles por teléfono o correo. **El reclamo de perfiles (D151) solo registra casos:** los perfiles no guardan un contacto verificable y ninguna decisión define la revisión; no inventes ese procedimiento. La migración `20270116120000_compra_central` **no se ha aplicado** en la base de desarrollo ni en ninguna base real (D162 antes de desplegar). Sin textos legales o sin los umbrales `LIMITES_CUENTAS_REGISTRO_CLIENTE_*` y `LIMITES_CUENTAS_VERIFICACION_CORREO_*`, el registro responde 503. Sin revisión visual. Pendiente: lo anterior, proveedor de correo, purga de traspasos y códigos, reversión de la migración y el acceso central de los clientes heredados sin correo verificado (entrega 9).

Pendientes, en este orden: completar el acceso de solo lectura y las acciones por permiso en la web, consulta en la web de los permisos efectivos de un usuario y del historial de solo lectura de sus antiguos ajustes individuales (hoy solo en la API: `GET /api/seguridad/usuarios/:id/permisos` y `…/permisos/historial`), protección de la base contra borrados masivos, HU-16 (web), HU-17, HU-18, HU-22 (mi perfil) y HU-23 (retirada por D117 en lo que respecta al teléfono como identificador de acceso).

### Limitaciones conocidas

- Cuartos y ubicaciones se comparan sin distinguir mayúsculas en el servicio, pero la base solo exige unicidad exacta (`cuartos_nombre_key` y `ubicaciones_cuarto_caja_key`); no hay índice sobre `lower(...)`. Por la API ya no se crean duplicados que solo difieran en mayúsculas, porque todas las operaciones que crean, renombran, editan o asignan comparten el bloqueo `pg_advisory_xact_lock(7302, 0)` y buscan sin distinguir mayúsculas dentro de él. La base no lo impide en inserciones directas (scripts o semillas), y los duplicados que ya existieran antes de la migración `20261119120000_cuartos` se conservan como cuartos distintos.
- Subidas simultáneas de fotos al mismo producto pueden superar el máximo de 10 o dejar dos principales.
- Si falla el borrado de un archivo de foto después de borrar su registro, el archivo queda huérfano.
- Los límites de intentos (`@nestjs/throttler`) se guardan en memoria: se pierden al reiniciar y no se comparten entre varias instancias (haría falta Redis).
- Los límites cuentan por IP y todos los celulares del Wi-Fi de la bodega comparten una IP pública; los límites por IP deben dimensionarse para todo el personal.
- `CONFIAR_PROXY` debe coincidir con los proxies reales (1 detrás de Caddy). Un valor mayor permite falsificar la IP con `X-Forwarded-For`.
- `/api/archivos` es un middleware estático: no pasa por los guards ni por el límite de peticiones.
- Límites de plataforma en PostgreSQL: la migración `20270110120000_limites_plataforma_concurrencia` reemplaza `registrar_fallos_limites_plataforma` para tomar la hora después del bloqueo de cada fila (antes, una llamada que esperaba podía escribir `ultimo` anterior a `inicio`); hay que aplicarla con el resto de migraciones en cada base persistente.
- El conteo de inicios de sesión fallidos por IP (30 cada 15 minutos) también vive en memoria; al llegar al límite bloquea toda la IP, incluidos los intentos correctos. Bajo concurrencia puede superarse por unos pocos intentos.
- El filtro global de excepciones reconoce los mensajes del framework por patrones de texto (`PATRONES_DEL_FRAMEWORK`); si NestJS o body-parser cambian sus textos, hay que actualizarlos (las e2e de errores lo detectan).

### Mejoras técnicas pendientes

- El paquete principal de la web pesa más de 500 kB: cargar las páginas bajo demanda (`React.lazy` por ruta) antes del despliegue.
- `nest build` y Jest no revisan los tipos de las pruebas de la api: agregar un paso `tsc --noEmit` (con un tsconfig que incluya `test/` y los `.spec.ts`) al CI.
- El registro de cuentas (HU-12) exige un teléfono solo con dígitos, mientras que el registro de clientes por empleados (HU-14) acepta espacios, guiones y "+" y los normaliza: unificar cuando se toque ese formulario.
- Antes del uso real, el registro de clientes debe pedir la autorización de tratamiento de datos personales (Ley 1581 de 2012) y guardar la evidencia.

## 9. Convenciones de código

- Nombres de variables, funciones, tablas y campos en español.
- Sintaxis clásica `function() {}` en lugar de funciones flecha.
- Sin comentarios en el código, salvo que se pidan.
- Sin validaciones adicionales, salvo que se pidan.
- JavaScript en archivos separados, nunca en línea.
- Comunicación en español.
- Respuestas directas y procedimentales, sin explicaciones innecesarias.
- Claude puede preparar cambios y ejecutar pruebas, pero nunca ejecuta commits: entrega al usuario los comandos `git add` y `git commit` sugeridos para que él los ejecute. Un hook local (`.claude/hooks/bloquear-commits.cjs`) deniega cualquier `git commit`.
- Excepción: los cuerpos y parámetros de las peticiones se validan en formato (tipos, obligatorios, longitudes) con DTO y ValidationPipe. Las reglas de negocio siguen en los servicios.
- Excepción: los hooks de React conservan el prefijo técnico `use` exigido por React (`useSesion`); el resto del nombre va en español.

