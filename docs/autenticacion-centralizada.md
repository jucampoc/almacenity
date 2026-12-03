# Autenticación centralizada

Estado: **diseño aprobado, sin implementar.** Nada de este documento existe todavía en el código, el esquema ni la configuración. Las decisiones aprobadas son D43 a D96 (sección 7.1; su texto de referencia también está en la sección 14 de [arquitectura-multiempresa.md](arquitectura-multiempresa.md)).

Cómo leer este documento:

- **Aprobado:** solo D43 a D96 y lo que se deriva directamente de ellas.
- **Recomendación:** propuesta técnica sin aprobar (detalles del modelo, de los flujos, de los controles y del orden de migración). Puede cambiar.
- **Pendiente:** decisión que necesita respuesta del dueño del producto (sección 7.2) o valor operativo por fijar antes de producción (sección 7.3).
- **Hecho comprobado:** comportamiento del código actual revisado en la auditoría del 2026-12-02 (sección 4), con el archivo donde se comprobó.

## 1. Qué cambia

Hoy (D1, opción 1, implementada con las fases 6b, 13 y 15f):

- cada cuenta (`usuarios`) pertenece a una sola empresa y guarda su teléfono, correo y contraseña (bcrypt);
- teléfono y correo son únicos por empresa (`(empresa_id, telefono)`, `(empresa_id, correo)`);
- el inicio de sesión y el registro se hacen en el subdominio de la empresa, que la resuelve antes de buscar la cuenta (`EmpresaPublicaGuard`);
- el token lleva `{ sub, empresaId }` y, con más de una empresa, las rutas privadas exigen el subdominio de la empresa del token (15f).

Con el diseño aprobado:

| Aspecto | Antes (histórico) | Ahora (aprobado, sin implementar) | Decisión |
|---|---|---|---|
| Dominios | Un subdominio por empresa para todo | `almacenity.com` para información general, `app.almacenity.com` para el acceso central y los subdominios de empresa solo para páginas públicas; `app`, `api` y `admin`, entre otros, reservados | D43, D50, D54, D77 |
| Cuenta | Una por empresa | Una cuenta global por persona, con nombre global | D44, D47, D61 |
| Teléfono | Obligatorio, único por empresa, solo dígitos | Obligatorio, único global, en E.164 (+57 sugerido, otros países admitidos), verificado antes del acceso completo | D44, D52, D60, D65, D66 |
| Correo | Opcional, único por empresa; no sirve para iniciar sesión | Opcional, único global cuando existe; habilita inicio de sesión y recuperación solo después de verificarse | D45, D60 |
| Contraseñas | bcrypt | Argon2id; los hashes bcrypt se actualizan tras un inicio de sesión exitoso, sin restablecimiento masivo | D76 |
| Recuperación | El dueño restablece la contraseña | La persona, por teléfono verificado o correo verificado; sin el número, recuperación con comprobación de identidad; respuestas que no revelan si la cuenta existe | D65, D67, D75 |
| Google | No existe | Vincular a una cuenta existente o crear una cuenta nueva sin contraseña, con onboarding; no concede membresías ni acceso a datos de una empresa | D46, D62, D63, D78 |
| Empleados | El dueño los crea con contraseña | Invitación aceptada; teléfono personal verificado para activar la cuenta; el dueño no fija ni restablece credenciales | D56, D59, D67 |
| Lo que ve el dueño | Teléfono y correo completos, editables | Nombre, membresía, rol y estado; teléfono y correo enmascarados y no editables | D68 |
| Selección de empresa | No existe: cada empresa es su URL | Directa con una membresía disponible; selector con varias; empresa activa por navegador | D48, D74 |
| Sesión del panel | JWT `{ sub, empresaId }` en `localStorage`, 12 horas, sin revocación | En el servidor, revocable, en cookie `HttpOnly`, `Secure` y `SameSite=Lax`; máximo 12 horas, 60 minutos de inactividad y cinco sesiones simultáneas por cuenta | D49, D55, D69, D81, D82 |
| Límites de intentos | En memoria, por `IP|teléfono` | Contadores compartidos y atómicos en PostgreSQL, por IP, identificador normalizado y cuenta; cinco fallos por cuenta en 15 minutos con demoras progresivas | D57, D80 |
| Compra desde el catálogo | En el mismo origen, con el token del panel | Explorar sin sesión; traspaso de un solo uso al dominio central; pedido creado allí con perfil de cliente completo; vuelta a la tienda con código de resultado de un solo uso | D58, D64, D73 |
| Perfil de cliente | Se copia y se actualiza desde el usuario; enlace por teléfono | Nombre y dirección de entrega obligatorios, teléfono de contacto opcional propio; independiente de la cuenta y de la membresía laboral | D61, D64, D70, D71 |
| Clientes registrados por empleados | Contacto sin cuenta; enlace automático por teléfono al registrarse | Registro de contacto sin cuenta ni acceso; vincularlo exige confirmación del cliente y teléfono verificado | D72 |
| Promociones | Sin registro de autorización | Autorización opcional, por empresa y canal, con fecha y texto o versión, retirable | D79 |
| Cuentas duplicadas heredadas | No aplica (unicidad por empresa) | Revisión manual sobre una copia; sin fusión automática; la migración se detiene si queda algún conflicto | D53, D66 |
| Operadores de plataforma | Autenticación propia en el origen reservado | Sin cambios: siguen separados de las cuentas empresariales | D51 |

Quedan reemplazadas D1 y D3 y la parte de D2 que usa el subdominio para el inicio de sesión, el registro y las rutas privadas. D1a sigue vigente: `usuarios` sigue siendo la persona dentro de una empresa, ahora como membresía (sección 2). Es la opción 2 de la sección 5.2 de `arquitectura-multiempresa.md`, con la entrada común, el correo como credencial y Google.

## 2. Modelo

Aprobado: los niveles de datos y quién los cambia (D56, D61, D64, D68, D70, D71, D72). La forma de las tablas es recomendación.

| Nivel | Qué guarda | Quién lo cambia | Decisión |
|---|---|---|---|
| Cuenta (identidad) | Nombre global, teléfono y correo de acceso, contraseña, vínculos con Google, aceptaciones del onboarding y estado | Solo la persona, por flujos verificados. El dueño ve teléfono y correo enmascarados y no los modifica | D56, D60, D61, D68, D78 |
| Membresía laboral | Empresa, clase, rol, permisos y estado | El dueño de esa empresa | D47, D56, D59, D67 |
| Perfil de cliente | Nombre y dirección de entrega obligatorios; teléfono de contacto opcional, propio del perfil | La persona en el flujo de compra, y la empresa, de forma independiente en cada una | D64, D70, D71 |
| Registro de contacto de cliente sin cuenta | Datos de contacto que la empresa registra desde el panel | Los empleados con permiso; no crea cuenta ni acceso | D72 |
| Autorización de promociones | Por empresa y canal: fecha, texto o versión aceptada y retiro | La persona; opcional | D79 |

Una misma cuenta puede tener en la misma empresa una membresía laboral y un perfil de cliente, separados (D71).

Recomendación de tablas:

- **`identidades`** (la cuenta de Almacenity), global, sin `empresa_id`:
  - `nombre` global (D61);
  - `telefono` obligatorio, único global, en E.164 (D52, D66), con la fecha de verificación (D60, D65);
  - `correo` opcional, único global sobre su forma normalizada, con la fecha de verificación (D60). Con Google, solo se marca verificado si Google informa `email_verified` (D78);
  - `contrasena_hash` opcional (una cuenta creada con Google puede no tener contraseña, D78), con el algoritmo para el rehash de D76;
  - `activa`, `version_credencial` (como los operadores, D40 y D41) y fechas;
  - aceptación de términos y de tratamiento de datos con fecha y versión del texto (D78).
- **`identidad_proveedores`**: un vínculo explícito con un proveedor externo (`google`), con el `sub` de OpenID Connect, único por `(proveedor, sujeto)`. El correo que informa Google se guarda solo como dato descriptivo, nunca como llave.
- **`usuarios`** pasa a ser la **membresía laboral**: agrega `identidad_id`, con único `(identidad_id, empresa_id)` entre las membresías laborales. Conserva `empresa_id`, `clase`, `rol_id`, `activo` y todas las referencias históricas hacia `usuarios.id` (D1a), que no cambian. Teléfono, correo y contraseña salen de `usuarios` en la contracción (sección 6). Conservar `usuarios.nombre` como copia histórica o retirarlo se define al implementar.
- **Perfil de cliente** (D64, D70, D71): separado de la membresía laboral. Hoy un cliente con cuenta es una fila de `usuarios` de clase cliente más su registro en `clientes`. Con D71, la llave del perfil no puede ser la misma única de la membresía laboral; puede seguir siendo una fila de `usuarios` de clase cliente con su propia llave, o asociar `clientes` directamente a la cuenta. Las referencias históricas de pedidos a `clientes.id` no cambian.
- **`clientes`**: un registro de contacto sin cuenta creado por empleados (D72) queda con `usuario_id` vacío hasta que el cliente confirme la vinculación con teléfono verificado.
- **`invitaciones`** a una empresa (D59, D67): generalizan `invitaciones_dueno` para las membresías laborales, de un solo uso y con vigencia de 72 horas (D83). La invitación del primer dueño es una excepción y vence en 24 horas (D17, D85).
- **`autorizaciones_promociones`** (D79): una fila por cuenta, empresa y canal, con fecha, texto o versión aceptada y fecha de retiro. Es un historial: retirar no borra la aceptación anterior.
- **Sesiones de cuenta** en el servidor (D55, D69, D81, D82): hash del identificador, identidad, membresía activa (vacía en la sesión de identidad), vencimiento absoluto, última actividad y versión de credencial, como las de operadores (D33 a D42) pero en tablas separadas (D51).
- **Traspasos de carrito y códigos de resultado** (D58, D73): de un solo uso, ligados a la empresa del subdominio de origen.
- **Códigos de verificación** (D60, D83): de un solo uso, con hash y 10 minutos de vigencia.
- **Contadores de límites** (D80): en PostgreSQL, atómicos y compartidos, separados de los de plataforma.

Las tablas globales (`identidades`, `identidad_proveedores`, sesiones, traspasos, códigos y contadores) se leen antes de conocer la empresa, así que no tienen política por empresa. Recomendación: el rol de la API no las lee ni escribe directamente; las búsquedas por teléfono, correo o proveedor, la lista de membresías disponibles, el cambio de credenciales, las operaciones de sesión y el consumo de traspasos y códigos pasan por funciones `SECURITY DEFINER` acotadas, con las salvaguardas de D16 y D30. `usuarios` y `clientes` siguen con RLS y `FORCE`; la lista de membresías de una identidad es la única lectura entre empresas, y solo devuelve empresa, nombre visible de la empresa, rol y estado.

## 3. Flujos

Lo que no está en D43 a D96 es recomendación.

### 3.1 Dominios y entrada

Aprobado (D43, D50, D54, D77):

- `almacenity.com`: información general de Almacenity.
- `app.almacenity.com`: inicio de sesión, onboarding, panel y compra.
- Subdominios de empresa: solo páginas públicas (tienda y bienvenida o información).
- Se reservan nombres de infraestructura, al menos `app`, `api` y `admin`, que no puede ocupar ninguna empresa. D21 ya reservaba `www`, `api`, `admin`, `app`, `mail` y `status`.

Métodos de inicio de sesión (aprobados):

- teléfono y contraseña (D44, D52);
- correo y contraseña, solo con el correo verificado (D45, D60);
- Google vinculado a una cuenta (D46, D62).

Las credenciales incorrectas responden siempre el mismo error genérico, sin revelar si la cuenta existe, qué método tiene ni el estado de sus empresas (como D18). Límites en la sección 4.4.

### 3.2 Acceso limitado, membresías disponibles y selección

Antes del acceso completo, la cuenta solo puede hacer tareas acotadas (aprobado):

- una cuenta heredada cuyo teléfono no está verificado solo puede completar la verificación en su primer inicio de sesión (D65);
- una cuenta nueva solo puede completar el onboarding (D78).

Después, el servidor calcula las membresías **disponibles**: membresía activa, empresa publicada y estado operativo que admita su acceso (D18: en una empresa suspendida solo entra el dueño, en solo lectura).

- **Ninguna:** no se emite sesión de panel; la página lo informa sin datos de empresas no disponibles.
- **Una:** se entra directamente con ella (D48).
- **Varias:** la página muestra el selector (nombre de la empresa y rol) y se entra con la elegida (D48).

Aprobado (D74): la empresa activa es por navegador. Al cambiarla, las demás pestañas del mismo navegador se actualizan. Recomendación: la sesión del servidor guarda la empresa activa; las pestañas se enteran del cambio por un aviso local del navegador (`BroadcastChannel` o el evento `storage`) y recargan su estado desde el servidor, sin guardar datos de sesión en el almacenamiento del navegador.

Recomendación: hasta elegir, la persona tiene solo una **sesión de identidad**, que permite listar membresías, elegir una, aceptar invitaciones y gestionar sus credenciales. No pasa por `PermisosGuard` ni fija contexto de empresa.

### 3.3 Sesión del panel

Aprobado (D49, D55, D69, D81, D82):

- La sesión vive en el servidor, es revocable y se transporta en una cookie `HttpOnly`, `Secure` y `SameSite=Lax` del origen central, sin atributo `Domain`.
- Duración inicial: máximo 12 horas desde el inicio de sesión y 60 minutos de inactividad.
- Máximo cinco sesiones simultáneas por cuenta.
- Se revocan las sesiones al cambiar credenciales, al desactivar la cuenta y al retirar una membresía o cambiar sus condiciones.

En cada solicitud, el servidor valida:

1. que la sesión exista, no haya vencido por tiempo ni por inactividad y no esté revocada;
2. que la identidad siga activa y con la misma versión de credencial;
3. que la membresía pertenezca a esa identidad, siga activa y sea de esa empresa;
4. que la empresa admita el acceso según su estado operativo (D18).

Los permisos salen del rol de la membresía, como hoy. El contexto de RLS se fija con la empresa de la membresía validada. El `Host`, un encabezado, un `empresaId` del cuerpo o de la consulta y el subdominio no eligen ni autorizan la empresa (D50).

Recomendación:

- Credenciales: incrementar `version_credencial` revoca todas las sesiones de la cuenta.
- Membresía retirada o cambiada: se revocan las sesiones cuya membresía activa es esa.
- Cambiar de empresa crea una sesión nueva y cierra la anterior.
- Además de `SameSite=Lax`, las escrituras verifican el origen o llevan un token contra CSRF, porque `Lax` envía la cookie en navegaciones de nivel superior.

### 3.4 Google

Aprobado (D46, D62, D63, D78):

- Google se vincula explícitamente a una cuenta existente, nunca por coincidir una dirección no verificada.
- También se puede crear una cuenta nueva con Google. No se le exige contraseña. El nombre que informa Google se presenta para que la persona lo confirme. El correo cuenta como verificado solo si Google informa `email_verified`.
- El teléfono sigue siendo obligatorio, único global y verificado antes del acceso completo.
- Google por sí solo no concede membresías ni acceso a datos de una empresa.

Historial: una versión anterior de este documento interpretaba D62 como si no se pudieran crear cuentas con Google; D63 la corrigió.

Recomendación:

- OpenID Connect con flujo de código, PKCE, `state` y `nonce`; se valida la firma, el emisor, la audiencia y el vencimiento del token de identidad. La cuenta de Google se identifica por su `sub`.
- Si `(google, sub)` no está vinculado, se ofrece crear una cuenta nueva o iniciar sesión con teléfono o correo para vincular. Nunca se vincula ni se crea nada sin una acción explícita.
- **Vincular:** desde una sesión autenticada y con reautenticación reciente; un `sub` ya vinculado a otra cuenta se rechaza.
- **Desvincular:** solo si la cuenta conserva otro método de acceso. Para una cuenta creada con Google sin contraseña, eso exige definir antes una contraseña o mantener el vínculo.

### 3.5 Onboarding de cuentas nuevas

Aprobado (D63, D78), tal como se confirmó para las cuentas nuevas con Google:

- verificar el teléfono, obligatorio y único;
- confirmar el nombre;
- aceptar los términos y el tratamiento de datos personales (requisito);
- autorizar promociones, de forma separada y opcional (D79);
- hasta completarlo, el acceso se limita a esas tareas;
- si el teléfono ya pertenece a otra cuenta, la respuesta es genérica y sugiere iniciar sesión o recuperar el acceso, sin confirmar que la cuenta existe.

Si los mismos requisitos (términos, tratamiento de datos y confirmación del nombre) se aplican a las cuentas nuevas creadas con teléfono y a las cuentas heredadas está pendiente (sección 7.2). El texto legal final también está pendiente.

### 3.6 Empleados

Aprobado (D56, D59, D67, D68):

- El dueño invita a la persona a una membresía laboral; la persona la acepta con su cuenta existente o crea una nueva.
- Para activar su cuenta, el empleado necesita un teléfono personal verificado.
- El dueño no establece ni restablece credenciales. Si el empleado pierde el número, recupera el acceso mediante comprobación de identidad, que atiende un equipo central (D86, sección 3.8).
- El dueño ve nombre, membresía, rol y estado; teléfono y correo, enmascarados. No puede modificarlos.

Alcance de D59 (historial): su texto aprobado dice "alta en una empresa mediante invitación aceptada por la persona". El dueño del producto aclaró que se aplica a las membresías laborales y no decide el perfil de cliente. Una versión anterior de este documento la aplicaba a cualquier membresía; esa lectura quedó corregida.

Primer dueño de una empresa nueva (D17, 15e): aceptar la invitación crea la membresía Dueño en la cuenta del teléfono si ya existe, sin cambiar sus credenciales. Esa invitación vence en 24 horas (D17): es una excepción a las 72 horas que D83 fija para las demás invitaciones de empleados (D85).

Recomendación: la respuesta al dueño al invitar es la misma exista o no la cuenta; el enmascaramiento deja visibles solo unos pocos caracteres.

### 3.7 Clientes y compra desde una tienda

Aprobado (D58, D64, D70 a D73, D79):

1. Se puede explorar la tienda del subdominio sin iniciar sesión.
2. Para comprar, la compra pasa a `app.almacenity.com` por un traspaso temporal de un solo uso (5 minutos, D83), sin compartir tokens de sesión. La empresa de origen no autoriza nada por sí misma (D50).
3. Es obligatorio iniciar sesión o crear una cuenta. Si la cuenta global ya existe, se reutiliza.
4. Una cuenta nueva completa antes el onboarding (sección 3.5).
5. Durante el flujo de compra se crea, o se completa si ya existe, el perfil de cliente de la cuenta para la empresa de la tienda. Exige nombre y dirección de entrega. El teléfono de acceso verificado es el de la cuenta; el perfil puede tener otro teléfono de contacto opcional.
6. Solo con el perfil completo se permite confirmar el pedido. El pedido se crea en el dominio central.
7. Después se vuelve a la tienda de origen con un código de resultado de un solo uso. No se comparte la sesión con el subdominio ni se cambia automáticamente la empresa activa del panel (D73, D74).

Además (aprobado):

- El perfil de cliente es independiente de las credenciales globales y de las membresías laborales; una cuenta puede ser empleado y cliente de la misma empresa (D64, D71).
- Los empleados pueden crear registros de contacto de clientes desde el panel. Eso no crea cuenta ni acceso. Vincular un registro existente con una cuenta requiere confirmación del cliente y verificación del teléfono (D61, D72).
- Crear el perfil o comprar no activa la autorización de promociones (D64, D79).

Recomendación:

- La confirmación del pedido se autoriza con la sesión de la cuenta y el perfil de cliente de la empresa del traspaso, validados en el servidor, sin cambiar la membresía activa del panel.
- El servidor revalida precios y stock como hoy (`precioEsperado`, errores 409 por línea) y conserva la idempotencia.
- La vuelta solo admite hosts de `empresas.subdominio` activos, nunca una URL libre. El código de resultado solo permite a la tienda mostrar el resultado de ese pedido.
- La exportación a WhatsApp sin cuenta no cambia.

### 3.8 Recuperación del acceso

Aprobado (D65, D67, D75):

- La contraseña se recupera por el teléfono verificado y, si existe, por el correo verificado.
- Las respuestas no revelan si una cuenta existe.
- Quien ya no controla su número (cuenta heredada o empleado) recupera el acceso con comprobación de identidad.

Recomendación:

- La recuperación incrementa `version_credencial` y revoca todas las sesiones.
- Los códigos son de un solo uso y vigencia de 10 minutos (D83), con límites (D80).

**Aprobado, sin implementar (D86): comprobación de identidad sin el teléfono anterior.**

- **Quién la atiende:** un equipo central designado de soporte o seguridad, nunca el dueño de la empresa (D56, D67).
- **Orden:**
  1. otros factores ya verificados, o una sesión activa con reautenticación;
  2. si no hay ninguno, una revisión manual central.
- **Evidencia:**
  - no se pide documento de identidad como recurso rutinario;
  - si excepcionalmente hace falta evidencia adicional, se limitan su recopilación, su acceso y su retención.
- **Registro:** quién revisó el caso, el método, el resultado y la fecha, sin conservar más evidencia de la necesaria.

Siguen pendientes los detalles operativos de evidencia y retención, y la designación concreta del equipo (sección 7.3).

### 3.9 Contraseñas

Aprobado (D76): las contraseñas nuevas usan Argon2id. Un hash bcrypt existente se reemplaza por Argon2id después de un inicio de sesión exitoso, sin restablecimiento masivo. Recomendación: parámetros alineados con los de los operadores (D27).

### 3.10 Operadores de plataforma

Sin cambios (D51): siguen en el origen reservado de D26, con sus propias credenciales, MFA, sesiones de servidor y límites (D22 a D42). Una cuenta de Almacenity no es un operador ni se vincula con uno, aunque compartan correo. Recomendación: los operadores tampoco cambian credenciales de cuentas empresariales (coherente con D6, D51 y D56).

## 4. Seguridad y riesgos de la auditoría

La auditoría del 2026-12-02 comparó este diseño con el código. Cada riesgo separa el hecho comprobado, lo aprobado, la recomendación y lo que queda pendiente.

### 4.1 Credenciales globales frente a los dueños de empresa

**Hecho comprobado** (`apps/api/src/seguridad/seguridad.service.ts`):

- `crearUsuario` crea el usuario con teléfono, correo y contraseña.
- `actualizarUsuario` permite al dueño cambiar el correo.
- `restablecerContrasena` permite al dueño fijar la contraseña.
- `listarUsuarios` y `obtenerUsuario` devuelven teléfono y correo completos.

**Riesgo.** Con cuentas globales, el dueño de la empresa A podría tomar la cuenta de alguien que también está en la empresa B.

**Aprobado (D56, D67, D68):** el dueño administra membresías, roles y permisos, invita, y ve nombre, membresía, rol y estado con teléfono y correo enmascarados. No establece, restablece ni modifica credenciales.

**Recomendación:** aplicar la misma regla a la clase `desarrollador` dentro de una empresa y a los operadores de plataforma, con una prueba de aislamiento: un dueño de A no puede cambiar ni ver completa ninguna credencial de una cuenta con membresía en B.

### 4.2 Compra iniciada desde el catálogo en un subdominio

**Hecho comprobado:**

- La web es una sola aplicación en un solo origen.
- `/catalogo/carrito/confirmar` crea el pedido con `POST /api/ventas/pedidos` (`apps/web/src/api/ventas.ts`), una ruta privada, usando el token Bearer guardado en `localStorage` del mismo origen (`apps/web/src/sesion/almacenamiento.ts`).
- El carrito (`almacenity.carrito`) vive en `localStorage` y la clave de idempotencia en `sessionStorage` (`apps/web/src/pedidos/claveIdempotencia.ts`), ambos del origen.

**Riesgo.** Con D50 y D54, el subdominio no puede crear pedidos ni leer el carrito desde el otro origen.

**Aprobado (D58, D64, D73, D83):** flujo de la sección 3.7: traspaso de un solo uso de 5 minutos, pedido creado en el dominio central y vuelta con código de resultado de un solo uso, sin compartir la sesión ni cambiar la empresa activa.

**Pendiente:** vigencia del código de resultado (operativo, sección 7.3).

### 4.3 Revocación de sesiones

**Hecho comprobado:**

- `emitirSesion` firma un JWT `{ sub, nombre, empresaId }` con `JWT_EXPIRACION="12h"` (`apps/api/.env.example`).
- No existe versión de credencial ni registro de sesiones en el servidor.
- `cambiarContrasena` y `restablecerContrasena` solo cambian el hash, y cerrar sesión en la web solo borra `almacenity.token` del navegador.
- En cada solicitud se revalida que el usuario esté activo y el estado de la empresa (`validarSesion`, `AutenticacionGuard`, tiempo real).

**Riesgo.** Un token filtrado sigue sirviendo hasta 12 horas en todas las empresas de la cuenta. El token en `localStorage` es legible por cualquier XSS.

**Aprobado (D55, D69, D81, D82):** sesión en el servidor, revocable, cookie `HttpOnly`, `Secure` y `SameSite=Lax`; máximo 12 horas y 60 minutos de inactividad; cinco sesiones simultáneas por cuenta; revocación al cambiar credenciales, desactivar la cuenta o retirar una membresía.

**Recomendación** (sección 3.3): identificador aleatorio de 32 bytes con solo su hash guardado (D34), `version_credencial`, cerrar sesión revoca en el servidor, "cerrar todas mis sesiones", verificación de origen contra CSRF, y tiempo real y push validados con la misma sesión.

**Pendiente** (sección 7.2): qué pasa al abrir una sexta sesión y si se guardan metadatos del dispositivo.

### 4.4 Límites de intentos

**Hecho comprobado:**

- Los límites de las cuentas de empresa usan `@nestjs/throttler` sin almacén configurado, es decir, en memoria (`apps/api/src/comun/limites/limites.module.ts`).
- La clave por identidad es `IP|teléfono` (`trackerPorIpYTelefono`, `apps/api/src/comun/limites/limites.ts`), y el conteo de fallos por IP también vive en memoria (`fallos-por-ip.ts`).
- Solo los límites de plataforma están en PostgreSQL (D28, 15b-9).

**Riesgo.** Los intentos por correo compartirían la clave `IP|`, alternar teléfono y correo duplicaría los intentos, y los contadores se pierden al reiniciar.

**Aprobado (D57, D80):**

- contadores compartidos y atómicos en PostgreSQL, por IP e identificador normalizado, además del límite por cuenta;
- umbral inicial de cinco fallos por cuenta en 15 minutos;
- demoras progresivas, sin bloqueo indefinido por intentos ajenos.

**Recomendación:**

- Claves tipadas (`tel:<E.164>` o `correo:<normalizado>`), contadas igual con cualquier método.
- El contador por cuenta no cambia la respuesta genérica ni el tiempo de respuesta.
- Almacén separado del de plataforma.
- Límites propios para el registro, la recuperación, la verificación, las invitaciones, los traspasos y el retorno de Google.
- Dimensionar el límite por IP para IP compartidas, como el Wi-Fi de la bodega.

**Pendiente:** umbrales por IP y por identificador, y escalones de las demoras (operativo, sección 7.3).

### 4.5 Duplicados heredados

**Hecho comprobado:**

- Desde la fase 6b, teléfono y correo son únicos solo por empresa (migración `20261211120000_credenciales_por_empresa`).
- `usuarios.telefono` exige de 7 a 15 dígitos en el registro, el alta y las invitaciones (`ReglasTelefono`, `invitaciones_dueno_telefono_check`), sin prefijo de país; el inicio de sesión no lo normaliza.
- `clientes.telefono` admite otros formatos y se compara por dígitos.
- La semilla e2e de la empresa B repite a propósito teléfonos y correos de A.
- La base real no se consultó: no se sabe si tiene duplicados.

**Riesgo.** Pasar a E.164 y a unicidad global puede revelar o crear choques; una fusión automática uniría a personas distintas.

**Aprobado (D53, D66):**

- los teléfonos heredados se normalizan a E.164;
- los duplicados se revisan sobre una copia de la base y se resuelven manualmente;
- la migración de identidades se detiene si queda algún conflicto;
- no se fusionan cuentas automáticamente.

**Aplicación de D52 a los teléfonos heredados** (indicada por el dueño del producto). D52 sugiere +57 por defecto y admite otros países. En los datos heredados, «sugerido» no significa asignado:

- Un teléfono que ya incluye un prefijo internacional («+» y código de país) se convierte a E.164 sin inferir el país. Solo se quitan espacios, guiones, puntos y paréntesis.
- Un teléfono nacional (10 dígitos sin prefijo) tiene +57 como candidato, pero no se convierte automáticamente. Su país debe confirmarse antes de migrar, porque un número de 10 dígitos también puede ser de otro país.
- **Criterio de 10 dígitos (aceptado por el usuario).** La auditoría usa una heurística para marcar un teléfono como candidato a número nacional colombiano: exactamente 10 dígitos sin «+», después de quitar espacios, guiones, puntos y paréntesis. Ese criterio solo clasifica:
  - no confirma el país;
  - no convierte el teléfono a E.164;
  - no autoriza asignarle +57.

  Cada caso requiere confirmación antes de migrar.
- Cualquier otro valor tiene formato no reconocido y se revisa a mano. Por ejemplo, un número con un código de país sin «+», o uno de otra longitud.
- Solo cuentan como conflicto confirmado los teléfonos con prefijo internacional que coinciden en E.164, y los correos que coinciden después de normalizarlos. Una coincidencia que dependa del candidato +57 o de un formato no reconocido es un posible conflicto: requiere revisión manual y no se resuelve ni se descarta automáticamente.
- 28b no empieza mientras quede algún teléfono sin país confirmado, algún formato no reconocido o algún conflicto sin resolver (D66).

**Recomendación:**

- La cuenta que no se conserva queda como membresía de la cuenta elegida, conservando su `usuarios.id` e historial (D1a).
- Un correo duplicado puede quitarse de una de las cuentas (D45).
- La semilla e2e pasa a una misma cuenta con membresías en A y en B.

**Aprobado, sin implementar (D87): prueba de titularidad.**

- Para resolver una coincidencia se requiere prueba de control de cada cuenta afectada.
- Compartir o controlar un teléfono repetido no basta para demostrar que las cuentas pertenecen a la misma persona.
- No se fusionan cuentas automáticamente.
- Si no se puede probar la titularidad, el conflicto queda pendiente y bloquea la migración de esas cuentas. Sus membresías y su historial se conservan.

**Aprobado, sin implementar (D95, D96): quién revisa y revinculación.**

- Los conflictos heredados los revisa el equipo central de soporte o seguridad designado en D86. El dueño de la empresa no participa en esa revisión.
- Volver a vincular cuentas con historiales distintos requiere una segunda aprobación interna.

**Pendiente** (sección 7.2): cómo se confirma el país de los teléfonos nacionales candidatos a +57 y qué se hace con los formatos no reconocidos.

### 4.6 Datos de la cuenta frente al perfil y al contacto del cliente

**Hecho comprobado:**

- `actualizarPerfil` cambia teléfono y correo del usuario y copia el teléfono a `clientes` solo en la empresa actual (`actualizarTelefonoCliente`).
- `crearClienteDeUsuario` copia el teléfono del usuario al cliente.
- `registrarCliente` enlaza un cliente sin cuenta con el mismo teléfono (`bloquearClienteSinUsuario`), sin verificarlo.
- `clientes.repository.buscarClasePorTelefono` compara con `usuarios.telefono` de la empresa.

**Riesgo.** El contacto de cada empresa diverge o se sobrescribe, y una cuenta nueva puede quedar enlazada con el historial de otra persona.

**Aprobado (D61, D70, D71, D72):** nombre global de la cuenta; perfil de cliente propio de cada empresa con nombre y dirección de entrega y teléfono de contacto opcional; separado de la membresía laboral; registros de contacto sin cuenta creados por empleados; vinculación solo con confirmación del cliente y teléfono verificado.

**Recomendación:**

- Cambiar el teléfono de acceso no cambia los perfiles ni los registros de contacto.
- La comprobación de que el teléfono de un cliente no sea de un empleado pasa a mirar las cuentas con membresía laboral en la empresa.

**Pendiente** (sección 7.2): si la empresa ve el teléfono de acceso del cliente para la entrega cuando el perfil no tiene teléfono de contacto.

### 4.7 Verificación de teléfono y correo

**Hecho comprobado:** las cuentas de empresa no tienen verificación de teléfono ni de correo, ni canal de envío. Solo los operadores verifican su correo, con un buzón local en desarrollo y sin canal de producción (D31). La invitación del primer dueño tampoco tiene canal de producción (15e).

**Aprobado (D60, D65, D67, D83, D84):**

- el teléfono se verifica antes del acceso completo y antes de activar una cuenta de empleado;
- el correo se verifica antes de habilitar el inicio de sesión o la recuperación con él;
- las cuentas heredadas verifican en su primer inicio de sesión;
- los códigos duran 10 minutos y son de un solo uso;
- los proveedores de SMS y correo cubren los países donde opere Almacenity y se conectan por interfaces intercambiables.

**Recomendación:** los códigos se guardan con hash, con límites (D80), y nunca aparecen en logs, como los tokens de operadores. Las interfaces siguen el patrón del canal de verificación de operadores (`CanalSmtpLocal` y el canal simulado).

**Pendiente** (sección 7.3): países de operación y proveedores concretos.

### 4.8 Resumen de controles

| Amenaza | Control | Estado |
|---|---|---|
| Usar la membresía de otra persona o de otra empresa | La sesión liga identidad, membresía y empresa; el servidor valida las tres en cada solicitud | Aprobado (D49) |
| Elegir la empresa desde el cliente o el host | La empresa sale solo de la membresía validada | Aprobado (D49, D50) |
| Dueño que cambia o ve credenciales de una cuenta compartida | Solo administra membresías, roles y permisos; datos enmascarados | Aprobado (D56, D67, D68) |
| Compra desde el subdominio sin sesión | Traspaso de un solo uso, pedido en el dominio central, código de resultado de un solo uso | Aprobado (D58, D73) |
| Pedido confirmado sin cuenta o sin perfil de cliente | Inicio de sesión o cuenta nueva y perfil completo antes de confirmar | Aprobado (D64, D70) |
| Promociones enviadas sin autorización | Autorización opcional, por empresa y canal, con evidencia y retiro | Aprobado (D79); texto legal pendiente |
| Token filtrado o credencial cambiada | Sesión en servidor, cookie `HttpOnly`, `Secure`, `SameSite=Lax`, duración, inactividad, máximo de sesiones y revocación | Aprobado (D55, D69, D81, D82) |
| Fuerza bruta por teléfono o correo | Contadores atómicos en PostgreSQL por IP, identificador y cuenta; cinco fallos en 15 minutos con demoras progresivas | Aprobado (D57, D80); umbrales por IP pendientes |
| Bloqueo de la cuenta por intentos ajenos | Sin bloqueo indefinido | Aprobado (D80) |
| Fusión indebida de cuentas heredadas | Revisión manual; migración detenida con conflictos | Aprobado (D53, D66) |
| Teléfono o correo ajeno | Verificación antes del acceso completo, del inicio de sesión o de la recuperación | Aprobado (D60, D65) |
| Enumeración de cuentas | Error genérico al iniciar sesión, al recuperar y en el onboarding con teléfono ocupado | Aprobado (D75, D78); en invitaciones, recomendación |
| Contacto de cliente enlazado a otra persona | Vinculación con confirmación del cliente y teléfono verificado | Aprobado (D72) |
| Robo de cuenta por Google | Vínculo explícito por `sub`; correo verificado solo con `email_verified`; sin membresías por sí solo | Aprobado (D46, D62, D63, D78) |
| Recuperación por suplantación | Comprobación de identidad sin el número, por un equipo central y con registro de cada caso | Aprobado (D65, D67, D86); detalles operativos de evidencia y retención pendientes |
| Hashes débiles heredados | Argon2id y rehash tras inicio de sesión exitoso | Aprobado (D76) |
| Membresía desactivada o empresa suspendida con sesión abierta | Validación por solicitud y revocación al retirar la membresía | Aprobado (D69); la validación por solicitud ya existe |
| Lectura de cuentas sin contexto de empresa | Funciones `SECURITY DEFINER` acotadas | Recomendación |
| Confusión con la plataforma | Orígenes, tablas, sesiones y límites separados | Aprobado (D51) |

## 5. Lo que deja de valer al implementarlo

- La segunda parte de la fase 13 y la fase 6b (sección 6.1 de `arquitectura-multiempresa.md`): inicio de sesión y registro por subdominio y unicidad por empresa.
- La comparación de la empresa del subdominio con la del token en `AutenticacionGuard` (fase 13) y la subfase 15f.
- El JWT en `localStorage` y la separación de `localStorage`, service worker y PWA del panel por subdominio (D2); el panel y su PWA viven en `app.almacenity.com`.
- La confirmación de pedidos dentro del catálogo del mismo origen (D58, D73).
- La creación de usuarios con contraseña, el cambio de correo, el restablecimiento de contraseña por el dueño y las respuestas con teléfono y correo completos (D56, D67, D68).
- La copia del teléfono del usuario a `clientes` y el enlace de clientes por teléfono sin verificar (D61, D72).
- Los límites en memoria (D80) y bcrypt para contraseñas nuevas (D76).
- Las suites que prueban ese comportamiento se reescriben con el comportamiento nuevo:
  - e2e de la api: `credenciales-empresa`, `subdominio-obligatorio`, `subdominio-empresas`, `empresas-publicas`, `contexto-empresa`, `aislamiento-seguridad` y `seguridad`;
  - unitarias del guard, del servicio de seguridad, de límites y de invitaciones;
  - pruebas web de inicio de sesión, registro, invitación y sesión.

Las fases que siguen vigentes: RLS, llaves compuestas, numeración, archivos, roles por empresa, suspensión y plataforma.

## 6. Migración

Aprobado: los teléfonos heredados se normalizan a E.164; los duplicados se revisan sobre una copia y se resuelven a mano; la migración de identidades se detiene ante cualquier conflicto; no hay fusión automática (D53, D66). Las cuentas heredadas verifican el teléfono en su primer inicio de sesión (D65) y sus hashes bcrypt se actualizan al iniciar sesión (D76). El orden de pasos es recomendación. Mismo método que las fases anteriores: expandir, cambiar el código, contraer, con pruebas en verde en cada paso y sin cambiar los registros históricos.

| Paso | Alcance |
|---|---|
| 28a | Revisión de solo lectura sobre una copia temporal y aislada, con autorización expresa para esa copia: conversión a E.164 y teléfonos y correos repetidos entre empresas (D66, D88, D90). La copia contiene solo identificadores de usuario y de empresa, clase, estado, teléfono y correo (D93). La conexión usa un rol `NOSUPERUSER` con `BYPASSRLS` y solo `SELECT`, verificado al conectarse (D91, D92). Antes de ejecutarla se cumplen las pruebas de D89 y D94. Los hallazgos los revisa el equipo central (D95). Herramienta preparada: `npm run identidades:auditar` (sección 6.1); procedimiento de la copia en la sección 6.2 |
| 28b | Esquema: `identidades`, `identidad_proveedores`, sesiones, invitaciones, perfil de cliente separado (D71), autorizaciones de promociones (D79), traspasos, códigos de resultado y de verificación, contadores (D80) y `usuarios.identidad_id`; una cuenta por cada usuario actual, con teléfono en E.164 sin verificar; se detiene sin cambios si queda algún conflicto (D66) |
| 28c | API: entrada central, límites (D80), verificación en el primer inicio de sesión (D65), onboarding (D78), recuperación (D75), Argon2id con rehash (D76), membresías disponibles, selección, sesión revocable en cookie (D69, D81, D82) y retiro de la gestión de credenciales por el dueño con datos enmascarados (D56, D67, D68); los tokens anteriores dejan de servir y la web vuelve a pedir el inicio de sesión |
| 28d | Web en `app.almacenity.com`: página central, onboarding, selector y empresa activa por navegador (D74), enlaces de las páginas públicas y compra desde la tienda con traspaso, perfil de cliente y código de resultado (D58, D64, D70, D73) |
| 28e | Invitaciones laborales (D59, D67), invitación del primer dueño sobre una cuenta existente, registros de contacto de clientes y su vinculación (D72) y autorizaciones de promociones (D79) |
| 28f | Google: vínculo explícito, inicio de sesión con cuenta vinculada y creación de cuenta nueva con onboarding (D62, D63, D78) |
| 28g | Contracción: retirar teléfono, correo y contraseña de `usuarios`, los índices por empresa de la fase 6b, la resolución por subdominio del inicio de sesión y del registro, la regla de 15f, el JWT anterior y los límites en memoria |

No se sabe si la base real tiene duplicados: no se consultó. La base `_e2e` los tiene a propósito (fase 6b).

### 6.1 Herramienta de revisión de 28a

Preparada; no se ha ejecutado contra ninguna base. Cumple en código y pruebas D89, D91, D92 y D94, y limita su consulta a los campos de D93. Ejecutarla sigue sujeto a D88, D90 y D93: la autorización expresa para una copia concreta, la revisión jurídica del procedimiento y el plazo de retención siguen pendientes (secciones 7.2 y 7.3). `npm run identidades:auditar` (`apps/api/prisma/auditar-identidades.ts`, con la lógica en `auditoria-identidades.ts` y la validación de la conexión en `conexion-auditoria-identidades.ts`) revisa una copia autorizada. Solo reporta: no fusiona, modifica ni elimina cuentas.

- **Conexión.**
  - La única conexión que usa es `DATABASE_URL_AUDITORIA_IDENTIDADES`, que se escribe en el propio comando; no se lee del `.env`.
  - Se niega si apunta a la misma base que otra conexión del proyecto (`DATABASE_URL`, `DATABASE_URL_E2E`, `DATABASE_URL_MIGRACIONES`, `DATABASE_URL_PLATAFORMA`, `DATABASE_URL_ADMIN`, `DATABASE_URL_OPERADORES_ADMIN` o `DATABASE_URL_VERIFICACION`), definida en el entorno o en el `.env`.
  - Abre la sesión con `default_transaction_read_only=on` y `row_security=off`. Con `row_security=off`, PostgreSQL responde con error en lugar de filtrar filas cuando una política RLS se aplicaría, así que la auditoría nunca trabaja sobre una parte de las cuentas.
  - Lee en una transacción `REPEATABLE READ READ ONLY` y siempre termina en `ROLLBACK`.
  - No imprime la conexión ni las credenciales; ante un error de PostgreSQL solo muestra su código.
- **Verificación del rol (D91, D92).** Antes de leer datos, dentro de la transacción, la herramienta se detiene con un mensaje y sin leer filas si:
  - el rol es superusuario, aunque también tenga `BYPASSRLS`;
  - el rol no tiene `BYPASSRLS`;
  - no existe `public.usuarios` o el rol no tiene `SELECT` sobre ella;
  - el rol tiene sobre `public.usuarios` algún permiso distinto de leer (`INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES` o `TRIGGER`, en la tabla o en alguna columna) o es su propietario o miembro del rol propietario;
  - la transacción no es de solo lectura.
- **Consulta (D93).** Lee solo `empresa_id`, `id`, `clase`, `activo`, `telefono` y `correo` de `public.usuarios`. No consulta `empresas` ni otra tabla: el número de empresas revisadas es el de valores distintos de `empresa_id`.
- **Clasificación de teléfonos** (sección 4.5): `internacional`, `nacional_candidato_57` o `formato_no_reconocido`.
  - `nacional_candidato_57` aplica el criterio heurístico de 10 dígitos aceptado por el usuario.
  - El candidato `+57…` solo se informa: la herramienta no lo guarda ni lo trata como E.164.
  - Esas cuentas aparecen en `revisionManual.confirmarPais`.
  - Sus coincidencias aparecen como posibles conflictos, nunca como confirmados.
- **Informe.** Un JSON con `baseDeDatos`, `estado` («sin hallazgos» o «requiere revisión»), `revisado`, `resumen` y estas secciones:
  - `telefonos.conflictosConfirmados`: teléfonos con prefijo internacional que coinciden en E.164.
  - `telefonos.posiblesConflictos`: coincidencias que dependen de confirmar +57 en un teléfono nacional.
  - `telefonos.coincidenciasConFormatoNoReconocido`: grupos de cuentas con los mismos dígitos en los que al menos una tiene formato no reconocido.
  - `telefonos.revisionManual.confirmarPais` y `telefonos.revisionManual.formatoNoReconocido`: las cuentas pendientes de revisión.
  - `correos.conflictosConfirmados`: correos repetidos después de quitar espacios y pasar a minúsculas, la misma regla que aplica la API.
- **Datos de cada caso.** Solo `empresaId`, `usuarioId`, `clase`, `activo` y el valor enmascarado; un teléfono nacional lleva además su candidato enmascarado, como `+57***67`.
- **Códigos de salida:** 0 sin hallazgos, 2 requiere revisión y 1 error.
- **Pruebas (D89, D94).**
  - Unitarias, con la suite de la api (`npm test -w @almacenity/api`): `auditoria-identidades.spec.ts` (clasificación, agrupación, enmascarado, conteo de empresas por `empresa_id`, consulta limitada a `usuarios` y rechazo de superusuario, de rol sin `BYPASSRLS`, sin `SELECT` o con escritura y de transacción que no es de solo lectura, siempre con `ROLLBACK`) y `conexion-auditoria-identidades.spec.ts` (conexiones prohibidas, variable propia obligatoria y mensajes sin credenciales).
  - De integración: `npm run test:auditoria-identidades` (raíz, `scripts/pruebas-auditoria-identidades.mjs`) crea un contenedor PostgreSQL propio y desechable, escuchando solo en `127.0.0.1` en un puerto aleatorio, con clave aleatoria y datos en memoria, y lo elimina al terminar, también si la prueba falla. No usa `DATABASE_URL`, `DATABASE_URL_E2E`, la base de desarrollo ni el contenedor `almacenity-db`, y la prueba se detiene si su servidor coincide con el de alguna conexión del proyecto. `auditoria-identidades.integracion-spec.ts` crea una tabla mínima con datos ficticios, RLS forzado y una política que oculta filas, y comprueba que: el rol válido lee todas las filas sin modificar la tabla; se rechazan el superusuario, el rol con escritura, el rol sin `SELECT` y el rol sin `BYPASSRLS`; con las opciones de la sesión, RLS produce un error en vez de ocultar filas; y la sesión bloquea `INSERT`, `UPDATE` y `CREATE` aunque el rol tenga esos permisos.
- **Con los datos actuales,** que guardan solo dígitos, se espera que casi todas las cuentas queden pendientes de confirmar el país.

### 6.2 Procedimiento para preparar la copia de auditoría (D88, D90, D93)

Documentado; no se ha creado ninguna copia. No se ejecuta mientras falten la autorización expresa para una copia concreta y la revisión jurídica del procedimiento (sección 7.2, puntos 2 y 6). El plazo de retención de la copia y de sus resultados sigue pendiente (sección 7.3).

1. **Antes de copiar.** Se registran la autorización expresa para esa copia, su propósito y las personas del equipo central (D95) que tendrán acceso (D90). Nadie más recibe credenciales.
2. **Servidor aislado.** La copia vive en un servidor o instancia PostgreSQL al que no se conectan la API, la plataforma, las migraciones, las pruebas ni otros procesos (D88), y que no figura en ninguna variable de conexión del proyecto. Su acceso de red se limita a quien ejecuta la auditoría.
3. **Estructura mínima.** Una base nueva con una sola tabla, propiedad de un rol administrador de esa instancia y distinto del de la auditoría:

   ```sql
   CREATE TABLE public.usuarios (
     id integer PRIMARY KEY,
     empresa_id integer NOT NULL,
     clase text NOT NULL,
     activo boolean NOT NULL,
     telefono text NOT NULL,
     correo text
   );
   ```

4. **Carga.** Se copian solo esas seis columnas de `usuarios` de la base de origen (D93), sin nombres, hashes de contraseña, pedidos ni otras tablas. La extracción la hace quien tenga autorización sobre la base de origen, con una credencial que vea todas las filas y que no se reutiliza en la copia. Los datos pasan directamente de una base a otra, sin archivos intermedios, por ejemplo:

   ```sh
   psql "$ORIGEN" -c "\copy (SELECT id, empresa_id, clase::text, activo, telefono, correo FROM public.usuarios) TO STDOUT" \
     | psql "$COPIA_ADMIN" -c "\copy public.usuarios FROM STDIN"
   ```

   Se comprueba que el número de filas de la copia coincide con el de origen.

5. **Rol de la auditoría (D91).** Un rol separado, sin superusuario y solo con lectura sobre la tabla:

   ```sql
   CREATE ROLE auditor_identidades LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS PASSWORD '…';
   REVOKE ALL ON DATABASE copia_auditoria FROM PUBLIC;
   REVOKE CREATE ON SCHEMA public FROM PUBLIC;
   GRANT CONNECT ON DATABASE copia_auditoria TO auditor_identidades;
   GRANT USAGE ON SCHEMA public TO auditor_identidades;
   REVOKE ALL ON public.usuarios FROM PUBLIC;
   GRANT SELECT ON public.usuarios TO auditor_identidades;
   ```

   La herramienta vuelve a comprobar estas propiedades al conectarse (D92) y se detiene si no se cumplen.

6. **Ejecución.** `DATABASE_URL_AUDITORIA_IDENTIDADES=<conexión del rol auditor_identidades> npm run identidades:auditar`, escrita en el propio comando y nunca en un `.env`. El informe contiene identificadores y valores enmascarados; se entrega al equipo central (D95) y se registra el resultado (D90). Dónde se conserva y por cuánto tiempo depende del plazo de retención pendiente.
7. **Eliminación.** Al terminar la revisión (D88), el administrador de la instancia ejecuta `DROP DATABASE copia_auditoria WITH (FORCE)` y `DROP ROLE auditor_identidades`, y se comprueba que no quedaron archivos de la copia. Se registran la fecha y quién la eliminó.

## 7. Decisiones

### 7.1 Aprobadas

D43 a D51 están en la sección 1 y en la sección 14 de `arquitectura-multiempresa.md`. Las siguientes fueron confirmadas por el dueño del producto. D65 a D96 convierten en decisiones algunas recomendaciones anteriores de este documento y resuelven pendientes que estaban abiertos; la sección 7.4 indica qué resolvió cada una.

| ID | Decisión |
|---|---|
| D52 | Teléfonos en formato E.164, con +57 sugerido por defecto y soporte para otros países |
| D53 | No se fusionan identidades duplicadas automáticamente; se revisa cada caso y la migración se detiene si queda alguno sin resolver |
| D54 | La página central está en `app.almacenity.com` |
| D55 | Sesiones revocables en el servidor, transportadas en cookie `HttpOnly`, `Secure` y `SameSite`. Precisada por D69 |
| D56 | El dueño administra membresías, roles y permisos de su empresa, pero no credenciales globales |
| D57 | Límites de intentos por identificador normalizado, por cuenta y por IP, con almacenamiento compartido. Precisada por D80 |
| D58 | La compra iniciada en el catálogo pasa al dominio central mediante un traspaso temporal de un solo uso, sin compartir tokens de sesión |
| D59 | El alta en una empresa se hace mediante una invitación que la persona acepta. Alcance aclarado: membresías laborales; no decide el perfil de cliente (sección 3.6). Las membresías de cliente y el registro desde una tienda se decidieron después mediante D64 y D70 a D72 |
| D60 | El teléfono se verifica antes de usarse como identificador global; el correo se verifica antes de habilitar el inicio de sesión o la recuperación con él |
| D61 | Nombre global de la cuenta; datos de contacto del cliente independientes por empresa; no se enlazan clientes solo por coincidencia de un teléfono no verificado |
| D62 | Google se vincula explícitamente a una cuenta existente y no concede membresías empresariales por sí solo. Aclarada por D63 |
| D63 | Se puede crear una cuenta nueva de Almacenity con Google, además de vincular Google a una cuenta existente. La cuenta nueva necesita un teléfono obligatorio, único global y verificado antes de usarlo como identificador, y debe completar el onboarding antes de acceder a cualquier membresía. Google por sí solo no concede membresías ni acceso a datos de una empresa. No aprueba cómo se crean las membresías de cliente. Precisada por D78 |
| D64 | Se puede explorar una tienda sin iniciar sesión. Para comprar es obligatorio iniciar sesión o crear una cuenta y completar un perfil de cliente asociado a esa empresa. El perfil de cliente es independiente de las credenciales globales y de las membresías de empleado. Si la cuenta global ya existe, se reutiliza y se completa o crea su perfil de cliente para la empresa de la tienda. El perfil de cliente se crea durante el flujo de compra, antes de permitir confirmar el pedido. Crear el perfil o comprar no autoriza el envío de promociones |
| D65 | Las cuentas heredadas verifican el teléfono en el primer inicio de sesión antes de obtener acceso completo; mientras tanto, solo pueden completar la verificación. Si ya no controlan el número, pasan por recuperación con comprobación de identidad. Precisada por D86 (equipo central, orden de los métodos y registro) |
| D66 | Los teléfonos heredados se normalizan a E.164. Los duplicados se revisan sobre una copia de la base y se resuelven manualmente; la migración de identidades se detiene si queda algún conflicto. No se fusionan cuentas automáticamente. Precisada por D87 (prueba de control de cada cuenta) y por D88 a D90 (copia, validación previa y manejo de la copia) |
| D67 | El empleado necesita un teléfono personal verificado para activar su cuenta. El dueño puede invitarlo, pero no establecer ni restablecer sus credenciales. Si pierde el número, recupera el acceso mediante comprobación de identidad. Precisada por D86 |
| D68 | El dueño ve nombre, membresía, rol y estado; teléfono y correo se muestran enmascarados, y no puede modificarlos |
| D69 | La sesión del panel es revocable y se guarda en el servidor; se transporta en una cookie `HttpOnly`, `Secure` y `SameSite=Lax`. Se revocan sesiones al cambiar credenciales, desactivar la cuenta o retirar una membresía. Precisa D55; el máximo de sesiones está en D82 |
| D70 | El perfil de cliente exige nombre y dirección de entrega. El teléfono de acceso verificado es el de la cuenta; se permite otro teléfono de contacto opcional, propio del perfil de cliente |
| D71 | Una cuenta puede ser empleado y cliente de la misma empresa, con el perfil de cliente separado de la membresía laboral |
| D72 | Los empleados pueden crear registros de contacto de clientes desde el panel; eso no crea cuenta ni acceso. Vincular un registro existente requiere confirmación del cliente y verificación del teléfono |
| D73 | El pedido se crea en el dominio central. Después se vuelve a la tienda de origen con un código de resultado de un solo uso. No se comparte la sesión con el subdominio ni se cambia automáticamente la empresa activa |
| D74 | La empresa activa es por navegador; al cambiarla, las demás pestañas se actualizan |
| D75 | La contraseña se recupera por teléfono verificado y, si existe, por correo verificado. Las respuestas no revelan si una cuenta existe |
| D76 | Las contraseñas nuevas usan Argon2id. Los hashes bcrypt existentes se actualizan a Argon2id después de un inicio de sesión exitoso, sin restablecimiento masivo |
| D77 | `almacenity.com` queda para información general, `app.almacenity.com` para el acceso central y los subdominios de empresa para páginas públicas. Se reservan nombres como `app`, `api` y `admin` |
| D78 | Cuentas nuevas con Google: no se exige contraseña; el nombre se presenta para confirmación; el correo cuenta como verificado solo si Google informa `email_verified`; el teléfono sigue siendo obligatorio, único y verificado antes del acceso completo. Aceptar términos y tratamiento de datos es requisito del onboarding; la autorización de promociones es separada y opcional. Antes de completar el onboarding, el acceso se limita a esas tareas. Si el teléfono ya pertenece a otra cuenta, la respuesta es genérica y sugiere iniciar sesión o recuperar el acceso. Precisa D63 |
| D79 | La autorización para promociones es opcional y se registra por empresa y canal, con fecha y texto o versión aceptada, y se puede retirar. Crear el perfil o comprar no la activa |
| D80 | Los límites usan contadores compartidos y atómicos en PostgreSQL, por IP e identificador normalizado. Umbral inicial: cinco fallos por cuenta en 15 minutos, con demoras progresivas y sin bloqueo indefinido por intentos ajenos. Precisa D57 |
| D81 | Duración inicial de la sesión: máximo 12 horas y 60 minutos de inactividad. Se revoca ante cambios de credenciales o de membresía |
| D82 | Máximo de cinco sesiones simultáneas por cuenta |
| D83 | Vigencia inicial: 10 minutos para los códigos de verificación, 5 minutos para el traspaso del carrito y 72 horas para las invitaciones. Todos son de un solo uso. Precisada por D85: las 72 horas son para las invitaciones de empleados distintas de la del primer dueño |
| D84 | Los proveedores de SMS y correo deben cubrir los países donde opere Almacenity y conectarse mediante interfaces intercambiables. No se elige ninguna marca ni proveedor sin aprobación |
| D85 | La invitación del primer dueño de una empresa nueva (D17) vence en 24 horas. Las demás invitaciones de empleados (D83) vencen en 72 horas. El primer dueño es una excepción explícita a las 72 horas de D83 |
| D86 | La recuperación sin el teléfono anterior la atiende un equipo central designado de soporte o seguridad, nunca el dueño de la empresa. Primero se intentan otros factores ya verificados o una sesión activa con reautenticación; si no hay ninguno, se hace una revisión manual central. No se pide documento de identidad como recurso rutinario; si excepcionalmente hace falta evidencia adicional, se limitan su recopilación, su acceso y su retención. Se registra quién revisó el caso, el método, el resultado y la fecha, sin conservar más evidencia de la necesaria |
| D87 | Para resolver una coincidencia heredada se requiere prueba de control de cada cuenta afectada; compartir o controlar un teléfono repetido no basta para demostrar que las cuentas pertenecen a la misma persona. No se fusionan cuentas automáticamente. Si no se puede probar la titularidad, el conflicto queda pendiente y bloquea la migración de esas cuentas, que conservan sus membresías e historial. Precisada por D95 (quién revisa) y D96 (revinculación) |
| D88 | La auditoría de identidades se ejecuta sobre una copia temporal y aislada que contiene solo los campos necesarios, con credenciales separadas, de solo lectura y con `BYPASSRLS`; ni la API ni otros procesos se conectan a esa copia. La copia se elimina al terminar la revisión, según una política de retención pendiente de concretar. Precisada por D91 a D93 |
| D89 | Antes de ejecutar la auditoría: pruebas unitarias de la clasificación y el enmascarado, y pruebas de la consulta y de sus protecciones en una base desechable con datos ficticios. Deben comprobar que la herramienta no escribe, que rechaza conexiones equivocadas y que falla si RLS oculta registros. Estos requisitos no autorizan ejecutar pruebas contra bases reales ni contra la base de desarrollo. Precisada por D94 |
| D90 | Cada copia para la auditoría documenta su propósito, limita quién accede y registra la autorización y el resultado. La revisión jurídica del procedimiento y de los textos de privacidad sigue pendiente |
| D91 | La herramienta de auditoría rechaza las conexiones de superusuario y exige un rol separado `NOSUPERUSER`, con `BYPASSRLS` y solo permisos `SELECT` |
| D92 | Al conectarse, la herramienta verifica las propiedades del rol. Conserva la transacción `READ ONLY` y el aislamiento de la copia |
| D93 | La copia de auditoría es temporal y contiene solo los identificadores de usuario y de empresa, la clase, el estado, el teléfono y el correo. Excluye nombres, hashes de contraseña y datos de pedidos. Se documentan su propósito, su autorización y su acceso limitado; el plazo exacto de retención sigue pendiente |
| D94 | Las pruebas de D89 son unitarias y en una base desechable con datos ficticios, y cubren la agrupación, la clasificación, el enmascarado, las conexiones prohibidas, el rol superusuario, las filas ocultas por RLS y el bloqueo de escrituras. No autorizan usar bases reales, de desarrollo ni e2e |
| D95 | El equipo central de soporte o seguridad designado en D86 también revisa los conflictos heredados de D87. El dueño de la empresa no participa en esa revisión |
| D96 | Volver a vincular cuentas con historiales distintos requiere una segunda aprobación interna |

### 7.2 Pendientes de decisión

Necesitan respuesta del dueño del producto antes del paso indicado. Ninguna cambia D43 a D96.

1. **Revisión de conflictos heredados** (D52, D66, D87, D95). Quedan por decidir:
   - cómo se confirma el país de los teléfonos nacionales cuyo candidato es +57;
   - qué se hace con los teléfonos de formato no reconocido.

   La prueba de titularidad y quién revisa ya están aprobados (D87, D95). Bloquea 28b mientras quede alguno (sección 4.5).
2. **Autorización de la auditoría** (D88, D90, D93): la autorización expresa para ejecutar la auditoría sobre una copia concreta. Antes de ejecutar 28a.
3. **Onboarding fuera de Google** (D78): si aceptar términos y tratamiento de datos, y confirmar el nombre, también se exige a las cuentas nuevas creadas con teléfono y a las cuentas heredadas en su primer inicio de sesión. Bloquea 28c.
4. **Sesiones** (D69, D82): qué pasa al abrir una sexta sesión (cerrar la más antigua o rechazar la nueva) y si se guardan metadatos del dispositivo. Bloquea 28c.
5. **Teléfono del cliente para la entrega** (D68, D70): si la empresa ve el teléfono de acceso del cliente, completo o enmascarado, cuando el perfil no tiene teléfono de contacto. Antes de 28d.
6. **Textos legales:** texto final de términos, tratamiento de datos personales (Ley 1581) y autorización de promociones, con su revisión jurídica (D9, D78, D79). También la revisión jurídica del procedimiento de la copia de auditoría y de sus textos de privacidad (D90). Antes de producción; la del procedimiento de la copia, antes de ejecutar 28a.
7. **Canales de promociones** (D79): cuáles se ofrecen (por ejemplo WhatsApp, SMS o correo). Antes de 28e.

### 7.3 Pendientes operativos

Valores y proveedores por fijar antes de producción. Este documento no propone números ni marcas.

- Umbral por IP y por identificador, y escalones de las demoras progresivas (D80). El umbral por cuenta ya está aprobado.
- Duración de la sesión de identidad y del acceso limitado a verificación u onboarding (D65, D78). La sesión del panel ya está aprobada (D81).
- Vigencia del código de resultado de la compra (D73).
- Países donde operará Almacenity y proveedores concretos de SMS y correo (D84), incluido el canal de la invitación del primer dueño (D17, 15e).
- Detalles de evidencia y retención (D86, D88, D90, D93):
  - qué evidencia adicional se admite excepcionalmente en la recuperación y por cuánto tiempo se conserva;
  - la designación concreta del equipo central (D86, D95);
  - el plazo exacto de retención de la copia de auditoría y de sus resultados.

### 7.4 Historial de pendientes resueltos

| Pendiente anterior | Resuelto por |
|---|---|
| Host de la entrada central | D54 |
| Formato canónico del teléfono | D52, D66 |
| Verificación de teléfono y correo | D60, D65, D67 |
| Cuentas heredadas sin teléfono verificado | D65 |
| Duplicados heredados | D53, D66, D87 (quién revisa, país de los candidatos y formatos no reconocidos, aún pendientes) |
| Transporte, duración y revocación de la sesión | D55, D69, D81, D82 |
| Valor de `SameSite` | D69 (`Lax`) |
| Una empresa activa por navegador o por pestaña | D74 |
| Compra desde el subdominio, opciones A y B | D58 (opción A) |
| Vuelta al subdominio y cambio de membresía al comprar | D73 |
| Alta de cuentas existentes y empleados | D59, D67 |
| Acceso de empleados sin canal propio | D67, D86 (detalles de evidencia y retención, aún pendientes) |
| Comprobación de identidad: quién la revisa, método y registro | D86 |
| Prueba de titularidad en conflictos heredados | D87 |
| Copia, validación y manejo de la auditoría de identidades | D88, D89, D90 (retención, autorización de cada copia y revisión jurídica, aún pendientes) |
| Rol, verificación al conectarse y contenido de la copia de auditoría | D91, D92, D93 (plazo de retención, aún pendiente) |
| Alcance de las pruebas de la auditoría | D94 |
| Quién revisa los conflictos heredados | D95 |
| Revinculación de cuentas con historiales distintos | D96 |
| Datos de la cuenta que ve el dueño | D68 |
| Crear cuentas nuevas con Google | D63 (corrige la lectura anterior de D62), D78 |
| Requisitos de onboarding | D78 (alcance fuera de Google, aún pendiente) |
| Registro como cliente desde una tienda | D64 |
| Detalles del perfil de cliente | D70, D71, D72 |
| Autorización para promociones | D79 (texto y canales, aún pendientes) |
| Recuperación de contraseña | D75 |
| Algoritmo de contraseñas | D76 |
| Dominio raíz | D77 |
| Umbrales, duraciones y vigencias | D80, D81, D83 (umbral por IP y otras vigencias, aún pendientes) |
| Vigencia de la invitación del primer dueño (24 horas de D17 frente a 72 horas de D83) | D85 (24 horas, como excepción) |
| Proveedores de SMS y correo | D84 (criterios; países y marcas, aún pendientes) |
