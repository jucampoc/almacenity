# Autenticación centralizada

Estado: **diseño aprobado, sin implementar.** Nada de este documento existe todavía en el código, el esquema ni la configuración. Las decisiones aprobadas son D43 a D64 (sección 14 de [arquitectura-multiempresa.md](arquitectura-multiempresa.md), donde está su texto completo, y sección 7.1 de este documento).

Cómo leer este documento:

- **Aprobado:** solo D43 a D64 y lo que se deriva directamente de ellas.
- **Recomendación:** propuesta técnica sin aprobar (detalles del modelo, de los flujos, de los controles y del orden de migración). Puede cambiar.
- **Pendiente:** decisión que necesita respuesta del dueño del producto (sección 7.2) o valor operativo por fijar antes de producción (sección 7.3).
- **Hecho comprobado:** comportamiento del código actual revisado en la auditoría del 2026-12-02 (sección 4), con el archivo donde se comprobó.

## 1. Qué cambia

Hoy (D1, opción 1, implementada con las fases 6b, 13 y 15f):

- cada cuenta (`usuarios`) pertenece a una sola empresa y guarda su teléfono, correo y contraseña;
- teléfono y correo son únicos por empresa (`(empresa_id, telefono)`, `(empresa_id, correo)`);
- el inicio de sesión y el registro se hacen en el subdominio de la empresa, que la resuelve antes de buscar la cuenta (`EmpresaPublicaGuard`);
- el token lleva `{ sub, empresaId }` y, con más de una empresa, las rutas privadas exigen el subdominio de la empresa del token (15f).

Con el diseño aprobado:

| Aspecto | Antes (histórico) | Ahora (aprobado, sin implementar) | Decisión |
|---|---|---|---|
| Página de entrada | El subdominio de cada empresa | Una página central común en `app.almacenity.com`, sin subdominio de empresa | D43, D54 |
| Cuenta | Una por empresa | Una cuenta global por persona, con nombre global | D44, D47, D61 |
| Teléfono | Obligatorio, único por empresa, solo dígitos | Obligatorio, único global, en E.164 (+57 sugerido, otros países admitidos), verificado antes de usarse como identificador global | D44, D52, D60 |
| Correo | Opcional, único por empresa; no sirve para iniciar sesión | Opcional, único global cuando existe; habilita inicio de sesión y recuperación solo después de verificarse | D45, D60 |
| Google | No existe | Se vincula explícitamente a una cuenta existente o crea una cuenta nueva que completa el onboarding; no concede membresías ni acceso a datos de una empresa | D46, D62, D63 |
| Empresas de una persona | Una cuenta distinta en cada una | Una membresía por empresa, con su rol, estado y permisos. Las de empleado se crean por invitación que la persona acepta; el perfil de cliente se crea o completa en el flujo de compra | D47, D59, D64 |
| Selección de empresa | No existe: cada empresa es su URL | Directa con una membresía disponible; selector con varias | D48 |
| Sesión del panel | JWT `{ sub, empresaId }` en `localStorage`, comparado con el subdominio | Sesión revocable en el servidor, en cookie `HttpOnly`, `Secure` y `SameSite`, ligada a la membresía y empresa activas | D49, D55 |
| Dueño de empresa | Crea usuarios con contraseña, cambia su correo y restablece su contraseña | Administra membresías, roles y permisos; no credenciales globales | D56 |
| Límites de intentos | En memoria, por `IP|teléfono` | Por identificador normalizado, por cuenta y por IP, en almacenamiento compartido | D57 |
| Compra desde el catálogo | En el mismo origen, con el token del panel | Explorar sin sesión; para comprar, traspaso temporal de un solo uso al dominio central, sin compartir tokens de sesión, e inicio de sesión o cuenta nueva con perfil de cliente completo antes de confirmar | D58, D64 |
| Contacto del cliente | Se copia y se actualiza desde el usuario; enlace por teléfono | Independiente por empresa; sin enlazar clientes por un teléfono no verificado | D61 |
| Cuentas duplicadas heredadas | No aplica (unicidad por empresa) | Sin fusión automática; revisión de cada caso; la migración se detiene si queda alguno | D53 |
| Subdominio | Resuelve la empresa del inicio de sesión, del registro y de las rutas privadas | Solo páginas públicas (catálogo o tienda, bienvenida o información); nunca autentica ni autoriza el panel | D50 |
| Operadores de plataforma | Autenticación propia en el origen reservado | Sin cambios: siguen separados de las cuentas empresariales | D51 |

Quedan reemplazadas D1 y D3 y la parte de D2 que usa el subdominio para el inicio de sesión, el registro y las rutas privadas. D1a sigue vigente: `usuarios` sigue siendo la persona dentro de una empresa, ahora como membresía (sección 2). Es la opción 2 de la sección 5.2 de `arquitectura-multiempresa.md`, con la entrada común, el correo como credencial y Google.

## 2. Modelo

Aprobado: los tres niveles de datos (D56, D61). La forma de las tablas es recomendación.

| Nivel | Qué guarda | Quién lo cambia | Decisión |
|---|---|---|---|
| Cuenta (identidad) | Nombre global, teléfono y correo de acceso, contraseña, vínculos con Google y estado | Solo la persona, por flujos verificados | D56, D60, D61, D62, D63 |
| Membresía | Empresa, clase, rol, permisos y estado | El dueño de esa empresa | D47, D56 |
| Perfil de cliente | Nombre, teléfono y dirección de contacto en esa empresa; independiente de las credenciales y de las membresías de empleado | La persona al crearlo o completarlo en el flujo de compra, y la empresa, de forma independiente en cada una | D61, D64 |

Recomendación de tablas:

- **`identidades`** (la cuenta de Almacenity), global, sin `empresa_id`:
  - `nombre` global (D61);
  - `telefono` obligatorio, único global, en E.164 (D52), con la fecha de verificación (D60);
  - `correo` opcional, único global sobre su forma normalizada (minúsculas, sin espacios), con la fecha de verificación; sin verificar no sirve para iniciar sesión ni para recuperar (D60);
  - `contrasena_hash`, `activa`, `version_credencial` (como los operadores, D40 y D41) y fechas.
- **`identidad_proveedores`**: un vínculo explícito con un proveedor externo (`google`), con el identificador estable del proveedor (`sub` de OpenID Connect), único por `(proveedor, sujeto)`. El correo que informa Google se guarda solo como dato descriptivo, nunca como llave.
- **`usuarios`** pasa a ser la **membresía**: agrega `identidad_id`, con único `(identidad_id, empresa_id)`. Conserva `empresa_id`, `clase`, `rol_id`, `activo` y todas las referencias históricas hacia `usuarios.id` (D1a), que no cambian. Teléfono, correo y contraseña salen de `usuarios` en la contracción (sección 6). Con el nombre global (D61), conservar `usuarios.nombre` como copia histórica o retirarlo se define al implementar.
- **Perfil de cliente** (D64): hoy equivale a una membresía de clase cliente en `usuarios` más su registro en `clientes`, cuyo nombre, teléfono y dirección son contacto de la empresa, independientes por empresa (D61). Si el perfil sigue usando una fila de `usuarios` o pasa a una estructura propia depende de la sección 7.2, decisión 6.
- **`invitaciones`** a una empresa (D59): generalizan `invitaciones_dueno` para las membresías de empleado. El perfil de cliente no necesita invitación en el flujo de compra (D64); si las invitaciones también sirven para dar de alta clientes desde el panel está pendiente (sección 7.2, decisión 6).
- **Sesiones de cuenta** en el servidor (D55): hash del identificador, identidad, membresía activa (vacía en la sesión de identidad), vencimientos y versión de credencial, como las de operadores (D33 a D42) pero en tablas separadas (D51).
- **Traspasos de carrito** (D58): borradores temporales de un solo uso, ligados a la empresa del subdominio de origen.

Las tablas `identidades`, `identidad_proveedores`, de sesiones y de traspasos se leen antes de conocer la empresa, así que no tienen política por empresa. Recomendación: el rol de la API no las lee ni escribe directamente; las búsquedas por teléfono, correo o proveedor, la lista de membresías disponibles, el cambio de credenciales, las operaciones de sesión y el consumo de traspasos pasan por funciones `SECURITY DEFINER` acotadas, con las salvaguardas de D16 y D30. `usuarios` sigue con RLS y `FORCE`; la lista de membresías de una identidad es la única lectura entre empresas, y solo devuelve empresa, nombre visible de la empresa, rol y estado.

## 3. Flujos

Lo que no está en D43 a D64 es recomendación.

### 3.1 Entrada

La página central está en `app.almacenity.com` (D54) y sirve el inicio de sesión y el panel. No hay subdominio de empresa en la URL. Métodos (aprobados):

- teléfono y contraseña (D44, D52);
- correo y contraseña, solo con el correo verificado (D45, D60);
- Google, ya vinculado a una cuenta, o para crear una cuenta nueva que completa el onboarding (D46, D62, D63).

Las credenciales incorrectas responden siempre el mismo error genérico, sin revelar si la cuenta existe, qué método tiene ni el estado de sus empresas (como D18). Límites en la sección 4.4.

### 3.2 Membresías disponibles y selección

Después de autenticar, el servidor calcula las membresías **disponibles**: usuario activo, empresa publicada y estado operativo que admita su acceso (D18: en una empresa suspendida solo entra el dueño, en solo lectura).

- **Ninguna:** no se emite sesión de panel; la página lo informa sin datos de empresas no disponibles.
- **Una:** se entra directamente con ella (D48).
- **Varias:** la página muestra el selector (nombre de la empresa y rol) y se entra con la elegida (D48).

Recomendación: hasta elegir, la persona tiene solo una **sesión de identidad**, corta, que únicamente permite listar sus membresías disponibles, elegir una, aceptar invitaciones y gestionar sus propias credenciales. No pasa por `PermisosGuard` ni fija contexto de empresa.

### 3.3 Sesión del panel

Aprobado (D49, D55): la sesión vive en el servidor, se puede revocar y se transporta en una cookie `HttpOnly`, `Secure` y `SameSite` del origen central. Queda ligada a la identidad, la membresía (`usuarios.id`) y su empresa. En cada solicitud, el servidor valida:

1. que la sesión exista, no haya vencido y no esté revocada;
2. que la identidad siga activa y con la misma versión de credencial;
3. que la membresía pertenezca a esa identidad, siga activa y sea de esa empresa;
4. que la empresa admita el acceso según su estado operativo (D18).

Los permisos salen del rol de la membresía, como hoy. El contexto de RLS se fija con la empresa de la membresía validada. El `Host`, un encabezado, un `empresaId` del cuerpo o de la consulta y el subdominio no eligen ni autorizan la empresa (D50). Recomendación: cambiar de empresa crea una sesión nueva para la otra membresía y cierra la anterior, después de volver a validar que está disponible. Revocación en la sección 4.3.

### 3.4 Google

Aprobado (D46, D62, D63):

- Google se vincula explícitamente a una cuenta existente, nunca por coincidir una dirección no verificada.
- También se puede crear una cuenta nueva de Almacenity con Google (D63). La cuenta nueva necesita un teléfono obligatorio y único global, que se verifica antes de usarse como identificador (D44, D52, D60), y debe completar el onboarding antes de acceder a cualquier membresía.
- Google por sí solo no concede membresías ni acceso a datos de una empresa. Las membresías de empleado llegan por invitación aceptada (D59) y el perfil de cliente se crea o completa en el flujo de compra (D64). D63 no aprueba ningún flujo de membresías de cliente.

Historial: una versión anterior de este documento interpretaba D62 como si no se pudieran crear cuentas con Google; D63 la corrige.

Recomendación:

- OpenID Connect con flujo de código, PKCE, `state` y `nonce`; se valida la firma, el emisor, la audiencia y el vencimiento del token de identidad.
- La cuenta de Google se identifica por su `sub`, nunca por su correo.
- **Inicio de sesión:** si `(google, sub)` está vinculado, entra con esa cuenta y sigue el cálculo de membresías de la sección 3.2. Si no lo está, se ofrece crear una cuenta nueva (D63) o iniciar sesión con teléfono o correo para vincular Google a una cuenta existente. Nunca se vincula ni se crea nada sin una acción explícita de la persona.
- **Cuenta nueva con Google:** mientras no complete el onboarding, solo tiene una sesión de identidad limitada a completarlo (sección 3.2), sin selector de empresas ni aceptación de invitaciones. Los requisitos de onboarding están pendientes (sección 7.2, decisión 12).
- **Vincular:** desde una sesión ya autenticada y con reautenticación reciente; un `sub` ya vinculado a otra cuenta se rechaza.
- **Desvincular:** solo si la cuenta conserva otro método de acceso; revoca las demás sesiones (sección 4.3).

### 3.5 Registro y alta de membresías

Hay dos tipos de membresía, con estados distintos:

| Membresía | Cómo se crea | Estado |
|---|---|---|
| Empleado (incluidos dueño y desarrollador de la empresa) | Invitación emitida por la empresa y aceptada por la persona | Aprobado (D59, D56) |
| Cliente (perfil de cliente de la empresa) | En el flujo de compra desde la tienda: la persona inicia sesión o crea su cuenta y completa o crea su perfil de cliente para la empresa de la tienda antes de confirmar el pedido | Aprobado (D64). Pendiente: el alta de clientes desde el panel y los detalles de la sección 7.2, decisión 6 |

Alcance de D59: su texto aprobado dice "alta en una empresa mediante invitación aceptada por la persona". Con la aclaración del dueño del producto, se aplica a las membresías de empleado, que pueden requerir invitación aceptada. No decide cómo se crean las membresías de cliente. Una versión anterior de este documento la aplicaba a cualquier membresía y planteaba si el autoservicio del cliente contaba como invitación aceptada; esa lectura queda corregida.

- **Compra y perfil de cliente desde una tienda** (aprobado, D58 y D64):
  1. Se puede explorar la tienda del subdominio sin iniciar sesión.
  2. Para comprar, la compra pasa a la página central por el traspaso de D58. La empresa de origen no autoriza nada por sí misma (D50).
  3. Es obligatorio iniciar sesión o crear una cuenta. Si la cuenta global ya existe, se reutiliza; nunca se crea otra.
  4. Una cuenta nueva, con teléfono o con Google, cumple antes los requisitos de cuenta: teléfono verificado (D60) y onboarding (D63).
  5. Durante el flujo de compra se crea, o se completa si ya existe, el perfil de cliente de la cuenta para la empresa de la tienda.
  6. Solo con ese perfil completo se permite confirmar el pedido.
- **Independencia del perfil de cliente** (aprobado, D64): no forma parte de las credenciales globales (D56, D61) ni de las membresías de empleado (D59). Crearlo no concede acceso de empleado, y tener una membresía de empleado no crea ni completa el perfil de cliente.
- **Promociones:** crear el perfil de cliente o comprar no autoriza el envío de promociones ni de otros mensajes comerciales. Cómo se recoge y registra esa autorización está pendiente (sección 7.2, decisión 13).
- **Cuenta nueva con teléfono o con Google** (D63): antes de acceder a una membresía, completa el onboarding. Sus requisitos están pendientes, salvo la verificación del teléfono (D60).
- **Alta de empleados** (aprobado, D56 y D59). El dueño emite una invitación a una membresía de empleado de su empresa; la persona la acepta con su cuenta existente o crea una nueva. El dueño nunca fija la contraseña. Recomendación: la respuesta al dueño es la misma exista o no la cuenta, para no revelar cuentas.
- **Primer dueño de una empresa nueva** (D17, 15e): la invitación sigue igual, pero aceptarla crea la membresía Dueño en la cuenta del teléfono si ya existe, en vez de crear otra cuenta, sin cambiar sus credenciales.

### 3.6 Subdominios

Los subdominios quedan para las páginas públicas de cada negocio: catálogo o tienda y página de bienvenida o información (D50). Siguen resolviéndose contra `empresas.subdominio` (D19, D21) con `EmpresaPublicaGuard`, y una empresa suspendida sigue mostrando su catálogo sin compra (D5, D20). El botón de iniciar sesión de una página pública lleva a `app.almacenity.com`. La cookie de sesión pertenece solo al origen central (sin atributo `Domain`), así que los subdominios no la reciben (D55, D58). La compra iniciada en un subdominio se trata en la sección 4.2.

### 3.7 Operadores de plataforma

Sin cambios (D51): siguen en el origen reservado de D26, con sus propias credenciales, MFA, sesiones de servidor y límites (D22 a D42). Una cuenta de Almacenity no es un operador ni se vincula con uno, aunque compartan correo. La página central no acepta credenciales de operador ni el origen de plataforma acepta cuentas empresariales. Recomendación: los operadores tampoco cambian credenciales de cuentas empresariales (coherente con D6, D51 y D56).

## 4. Seguridad y riesgos de la auditoría

La auditoría del 2026-12-02 comparó este diseño con el código. Cada riesgo separa el hecho comprobado, lo aprobado, la recomendación y lo que queda pendiente.

### 4.1 Credenciales globales frente a los dueños de empresa

**Hecho comprobado** (`apps/api/src/seguridad/seguridad.service.ts`):

- `crearUsuario` crea el usuario con teléfono, correo y contraseña.
- `actualizarUsuario` permite al dueño cambiar el correo.
- `restablecerContrasena` permite al dueño fijar la contraseña.
- `listarUsuarios` y `obtenerUsuario` devuelven teléfono y correo.

Hoy es seguro porque cada cuenta pertenece a una sola empresa.

**Riesgo.** Con cuentas globales, el dueño de la empresa A podría tomar la cuenta de alguien que también está en la empresa B.

**Aprobado (D56):** el dueño administra membresías, roles y permisos de su empresa, pero no credenciales globales: teléfono, correo, contraseña ni vínculos de Google. El alta de empleados es por invitación aceptada (D59). El perfil de cliente se crea en el flujo de compra (D64); el alta de clientes desde el panel está pendiente (sección 7.2, decisión 6).

**Recomendación:**

- Retirar el restablecimiento de contraseña por el dueño.
- Aplicar la regla también a la clase `desarrollador` dentro de una empresa y a los operadores de plataforma.
- Prueba de aislamiento: un dueño de A no puede cambiar ninguna credencial de una cuenta con membresía en B.

**Pendiente** (sección 7.2): cómo recupera el acceso un empleado sin correo verificado ni teléfono propio, y qué datos de la cuenta ve el dueño.

### 4.2 Compra iniciada desde el catálogo en un subdominio

**Hecho comprobado:**

- La web es una sola aplicación en un solo origen.
- `/catalogo/carrito/confirmar` crea el pedido con `POST /api/ventas/pedidos` (`apps/web/src/api/ventas.ts`), una ruta privada, usando el token Bearer guardado en `localStorage` del mismo origen (`apps/web/src/sesion/almacenamiento.ts`).
- El carrito (`almacenity.carrito`) vive en `localStorage` y la clave de idempotencia en `sessionStorage` (`apps/web/src/pedidos/claveIdempotencia.ts`), ambos del origen.

**Riesgo.** Con D50 y D54, el catálogo queda en el subdominio y la sesión solo en `app.almacenity.com`. El subdominio no puede crear pedidos ni leer el carrito desde el otro origen.

**Aprobado:**

- D58: la compra iniciada en el catálogo pasa a la página central con un traspaso temporal de un solo uso. No se comparten tokens de sesión entre el subdominio y el dominio central.
- D64: explorar la tienda no requiere sesión. Comprar exige iniciar sesión o crear una cuenta, reutilizando la cuenta global si existe, y crear o completar el perfil de cliente de esa empresa antes de confirmar el pedido (sección 3.5).

**Recomendación:**

1. El subdominio guarda el carrito como hoy y, al comprar, crea por la ruta pública un traspaso guardado en el servidor, con identificador aleatorio (solo su hash guardado) y ligado a la empresa del subdominio.
2. La persona inicia sesión o crea su cuenta en la página central y crea o completa su perfil de cliente de esa empresa (D64).
3. La confirmación y la creación del pedido ocurren en la página central, con la sesión de ese perfil de cliente. El servidor rechaza la confirmación sin perfil completo. La empresa del traspaso solo indica en qué empresa se crea o usa el perfil y nunca autoriza por sí misma.
4. El servidor revalida precios y stock como hoy (`precioEsperado`, errores 409 por línea) y conserva la idempotencia.
5. La vuelta al subdominio solo admite hosts de `empresas.subdominio` activos, nunca una URL libre.
6. La exportación a WhatsApp sin cuenta no cambia.

**Pendiente:** la vigencia del traspaso (operativo, sección 7.3), y si la persona vuelve al subdominio después de comprar y si cambia de membresía automáticamente cuando tiene abierta otra empresa (sección 7.2).

### 4.3 Revocación de sesiones

**Hecho comprobado:**

- `emitirSesion` firma un JWT `{ sub, nombre, empresaId }` con `JWT_EXPIRACION="12h"` (`apps/api/.env.example`).
- No existe versión de credencial ni registro de sesiones en el servidor.
- `cambiarContrasena` y `restablecerContrasena` solo cambian el hash, y cerrar sesión en la web solo borra `almacenity.token` del navegador.
- En cada solicitud se revalida que el usuario esté activo y el estado de la empresa (`validarSesion`, `AutenticacionGuard`, tiempo real), así que desactivar una membresía o suspender una empresa ya rige desde la siguiente solicitud.

**Riesgo.** Un token filtrado sigue sirviendo hasta 12 horas en todas las empresas de la cuenta, aunque la persona cambie su contraseña o cierre sesión. Además, el token en `localStorage` es legible por cualquier XSS.

**Aprobado (D55):** sesiones revocables en el servidor, en cookie `HttpOnly`, `Secure` y `SameSite`.

**Recomendación:**

- Identificador aleatorio de 32 bytes con solo su hash guardado, como los operadores (D34).
- `version_credencial` en la cuenta. Incrementarla invalida todas las sesiones al cambiar o restablecer la contraseña, cambiar el teléfono o correo de acceso, vincular o desvincular Google, o desactivar la cuenta.
- Cerrar sesión revoca en el servidor. Agregar "cerrar todas mis sesiones".
- Cambiar de empresa crea una sesión nueva y cierra la anterior.
- Protección contra CSRF además de `SameSite`, con verificación del origen en las escrituras.
- El tiempo real y push validan la misma sesión.

**Pendiente:**

- el valor de `SameSite` (`Strict` o `Lax`), que depende de cómo vuelve la persona desde Google y desde el traspaso (sección 7.2);
- la duración máxima y la inactividad (operativo, sección 7.3);
- el límite de sesiones simultáneas y los metadatos del dispositivo (sección 7.2).

### 4.4 Límites de intentos, también con correo

**Hecho comprobado:**

- Los límites de las cuentas de empresa usan `@nestjs/throttler` sin almacén configurado, es decir, en memoria (`apps/api/src/comun/limites/limites.module.ts`).
- La clave por identidad es `IP|teléfono` (`trackerPorIpYTelefono`, `apps/api/src/comun/limites/limites.ts`), y el conteo de fallos por IP también vive en memoria (`fallos-por-ip.ts`).
- Solo los límites de plataforma están en PostgreSQL (D28, 15b-9).

**Riesgo.** Los intentos por correo compartirían la clave `IP|`, alternar teléfono y correo duplicaría los intentos, y los contadores se pierden al reiniciar.

**Aprobado (D57):** límites por identificador normalizado, por cuenta y por IP, con almacenamiento compartido.

**Recomendación:**

- Claves tipadas (`tel:<E.164>` o `correo:<normalizado>`), contadas igual con cualquier método.
- El contador por cuenta no cambia la respuesta genérica ni el tiempo de respuesta.
- Demoras progresivas sin bloqueo permanente, como D28.
- Almacén en PostgreSQL, separado del de plataforma.
- Límites propios para el registro, la recuperación, la verificación, las invitaciones, los traspasos y el retorno de Google.
- Dimensionar el límite por IP para IP compartidas, como el Wi-Fi de la bodega.

**Pendiente:** umbrales y ventanas (operativo, sección 7.3).

### 4.5 Duplicados heredados

**Hecho comprobado:**

- Desde la fase 6b, teléfono y correo son únicos solo por empresa (migración `20261211120000_credenciales_por_empresa`).
- `usuarios.telefono` exige de 7 a 15 dígitos en el registro, el alta y las invitaciones (`ReglasTelefono`, `invitaciones_dueno_telefono_check`), sin prefijo de país; el inicio de sesión no lo normaliza.
- `clientes.telefono` admite otros formatos y se compara por dígitos.
- La semilla e2e de la empresa B repite a propósito teléfonos y correos de A.
- La base real no se consultó: no se sabe si tiene duplicados.

**Riesgo.** Pasar a E.164 y a unicidad global puede revelar o crear choques, por ejemplo números guardados con y sin prefijo de país. Además, una fusión automática uniría a personas distintas.

**Aprobado (D53):** no se fusionan identidades automáticamente; cada caso se revisa, y la migración se detiene si queda alguno sin resolver.

**Recomendación:**

- Verificación previa de solo lectura sobre una copia de la base (28a), con autorización expresa.
- La conversión a E.164 asume +57 solo para números nacionales colombianos; un número que no se pueda convertir sin ambigüedad se informa como caso a revisar.
- La cuenta que no se conserva queda como membresía de la cuenta elegida, conservando su `usuarios.id` e historial (D1a).
- Un correo duplicado puede quitarse de una de las cuentas, porque es opcional (D45).
- La semilla e2e pasa a una misma cuenta con membresías en A y en B.

**Pendiente** (sección 7.2): quién revisa cada caso, con qué prueba de titularidad, y cómo se convierten los teléfonos heredados que no son colombianos.

### 4.6 Datos de la cuenta frente a datos de contacto del cliente

**Hecho comprobado:**

- `actualizarPerfil` cambia teléfono y correo del usuario y copia el teléfono a `clientes` solo en la empresa actual (`actualizarTelefonoCliente`).
- `crearClienteDeUsuario` copia el teléfono del usuario al cliente.
- `registrarCliente` enlaza un cliente sin cuenta con el mismo teléfono (`bloquearClienteSinUsuario`), sin verificarlo.
- `clientes.repository.buscarClasePorTelefono` compara con `usuarios.telefono` de la empresa.

**Riesgo.** Si se mantiene ese comportamiento, el contacto de cada empresa diverge o se sobrescribe, y una cuenta nueva puede quedar enlazada con el historial de otra persona.

**Aprobado (D61):** nombre global de la cuenta; contacto del cliente independiente por empresa; no se enlazan clientes solo porque coincida un teléfono no verificado.

**Recomendación:**

- Al crear la membresía cliente, el contacto se inicializa con los datos de la cuenta, y después ninguno sobrescribe al otro.
- Cambiar el teléfono de acceso no cambia los contactos.
- Con un teléfono verificado (D60), enlazar con un cliente sin cuenta de esa empresa solo si la persona lo confirma.
- La comprobación de empleados pasa a mirar el teléfono de las cuentas con membresía de empleado en la empresa.

### 4.7 Verificación de teléfono y correo

**Hecho comprobado:** las cuentas de empresa no tienen verificación de teléfono ni de correo, ni canal de envío. Solo los operadores verifican su correo, con un buzón local en desarrollo y sin canal de producción (D31). La invitación del primer dueño tampoco tiene canal de producción (15e).

**Aprobado (D60):** el teléfono se verifica antes de usarse como identificador global; el correo se verifica antes de habilitar el inicio de sesión o la recuperación con él.

**Recomendación:** códigos de un solo uso, con hash, vencimiento corto, límites (D57) y sin aparecer en logs, como los tokens de operadores.

**Pendiente:**

- qué pueden hacer las cuentas heredadas, cuyo teléfono no está verificado, hasta verificarlo (sección 7.2);
- los proveedores y canales de SMS y correo (operativo, sección 7.3).

### 4.8 Resumen de controles

| Amenaza | Control | Estado |
|---|---|---|
| Usar la membresía de otra persona o de otra empresa | La sesión liga identidad, membresía y empresa; el servidor valida las tres en cada solicitud | Aprobado (D49) |
| Elegir la empresa desde el cliente o el host | La empresa sale solo de la membresía validada | Aprobado (D49, D50) |
| Dueño que cambia credenciales de una cuenta compartida | El dueño solo administra membresías, roles y permisos | Aprobado (D56) |
| Compra desde el subdominio sin sesión | Traspaso temporal de un solo uso, sin compartir tokens | Aprobado (D58) |
| Pedido confirmado sin cuenta o sin perfil de cliente | Inicio de sesión o cuenta nueva y perfil de cliente completo antes de confirmar | Aprobado (D64) |
| Promociones enviadas sin autorización | Ni el perfil de cliente ni la compra la conceden | Aprobado (D64); cómo se recoge y registra, pendiente |
| Token filtrado o credencial cambiada | Sesiones revocables en el servidor, cookie `HttpOnly`, `Secure` y `SameSite` | Aprobado (D55); `version_credencial` es recomendación |
| Fuerza bruta por teléfono o correo | Límites por identificador normalizado, cuenta e IP, en almacenamiento compartido | Aprobado (D57); umbrales pendientes |
| Fusión indebida de cuentas heredadas | Sin fusión automática; migración detenida con casos sin resolver | Aprobado (D53) |
| Teléfono o correo ajeno | Verificación antes de usarlos como identificador, para iniciar sesión o para recuperar | Aprobado (D60) |
| Contacto de cliente enlazado a otra persona | Contacto por empresa; sin enlace por un teléfono no verificado | Aprobado (D61) |
| Robo de cuenta por Google | Vínculo explícito por `sub`; sin membresías ni acceso a datos de empresa por sí solo | Aprobado (D46, D62, D63) |
| Cuenta nueva con Google sin teléfono verificado | Onboarding obligatorio antes de cualquier membresía; teléfono verificado antes de usarse como identificador | Aprobado (D60, D63); requisitos de onboarding pendientes |
| Membresía desactivada o empresa suspendida con sesión abierta | Validación por solicitud, como hoy | Hecho comprobado |
| Enumeración de cuentas | Error genérico en el inicio de sesión; misma respuesta al invitar exista o no la cuenta | Recomendación |
| Lectura de cuentas sin contexto de empresa | Funciones `SECURITY DEFINER` acotadas | Recomendación |
| Confusión con la plataforma | Orígenes, tablas, sesiones y límites separados | Aprobado (D51) |

## 5. Lo que deja de valer al implementarlo

- La segunda parte de la fase 13 y la fase 6b (sección 6.1 de `arquitectura-multiempresa.md`): inicio de sesión y registro por subdominio y unicidad por empresa.
- La comparación de la empresa del subdominio con la del token en `AutenticacionGuard` (fase 13) y la subfase 15f.
- El JWT en `localStorage` y la separación de `localStorage`, service worker y PWA del panel por subdominio (D2); el panel y su PWA viven en `app.almacenity.com`.
- La confirmación de pedidos dentro del catálogo del mismo origen (D58).
- La creación de usuarios con contraseña, el cambio de correo y el restablecimiento de contraseña por el dueño (D56, D59).
- La copia del teléfono del usuario a `clientes` y el enlace de clientes por teléfono sin verificar (D61).
- Las suites que prueban ese comportamiento se reescriben con el comportamiento nuevo:
  - e2e de la api: `credenciales-empresa`, `subdominio-obligatorio`, `subdominio-empresas`, `empresas-publicas`, `contexto-empresa`, `aislamiento-seguridad` y `seguridad`;
  - unitarias del guard, del servicio de seguridad y de invitaciones;
  - pruebas web de inicio de sesión, registro, invitación y sesión.

Las fases que siguen vigentes: RLS, llaves compuestas, numeración, archivos, roles por empresa, suspensión y plataforma.

## 6. Migración

Aprobado: no hay fusión automática y la migración se detiene ante casos sin resolver (D53). El orden de pasos es recomendación. Mismo método que las fases anteriores: expandir, cambiar el código, contraer, con pruebas en verde en cada paso y sin cambiar los registros históricos.

| Paso | Alcance |
|---|---|
| 28a | Verificación previa de solo lectura, ejecutable sobre una copia y con autorización expresa: teléfonos que no se pueden convertir a E.164 sin ambigüedad y teléfonos y correos repetidos entre empresas después de normalizarlos (D52, D53) |
| 28b | Esquema: `identidades`, `identidad_proveedores`, sesiones, invitaciones generales, traspasos y `usuarios.identidad_id` con su único; una cuenta por cada usuario actual, con teléfono y correo sin verificar; la migración se detiene sin cambios si queda algún caso sin resolver (D53) |
| 28c | API: entrada central, límites (D57), membresías disponibles, sesión de identidad, selección, sesión revocable en cookie (D55), verificación de teléfono y correo (D60) y retiro de la gestión de credenciales por el dueño (D56); los tokens anteriores dejan de servir y la web vuelve a pedir el inicio de sesión |
| 28d | Web en `app.almacenity.com`: página central, selector y cambio de empresa, enlaces de las páginas públicas hacia la entrada central y traspaso del carrito con compra en la página central, con perfil de cliente completo antes de confirmar (D54, D58, D64) |
| 28e | Invitaciones para membresías de empleado (D59), invitación del primer dueño sobre una cuenta existente, perfil de cliente creado o completado en el flujo de compra (D61, D64) y, cuando se decida, el alta de clientes desde el panel (sección 7.2, decisión 6) |
| 28f | Google: vínculo explícito, inicio de sesión con cuenta vinculada, creación de cuenta nueva con onboarding y desvínculo (D62, D63) |
| 28g | Contracción: retirar teléfono, correo y contraseña de `usuarios`, los índices por empresa de la fase 6b, la resolución por subdominio del inicio de sesión y del registro, la regla de 15f y el JWT anterior |

No se sabe si la base real tiene duplicados: no se consultó. La base `_e2e` los tiene a propósito (fase 6b).

## 7. Decisiones

### 7.1 Aprobadas

D43 a D51 (sección 1) y las trece siguientes, confirmadas por el dueño del producto. D63 aclara D62: la versión anterior de este documento interpretaba D62 como si no se pudieran crear cuentas con Google, y esa interpretación queda corregida. El texto de referencia está en la sección 14 de `arquitectura-multiempresa.md`.

| ID | Decisión |
|---|---|
| D52 | Teléfonos en formato E.164, con +57 sugerido por defecto y soporte para otros países |
| D53 | No se fusionan identidades duplicadas automáticamente; se revisa cada caso y la migración se detiene si queda alguno sin resolver |
| D54 | La página central está en `app.almacenity.com` |
| D55 | Sesiones revocables en el servidor, transportadas en cookie `HttpOnly`, `Secure` y `SameSite` |
| D56 | El dueño administra membresías, roles y permisos de su empresa, pero no credenciales globales |
| D57 | Límites de intentos por identificador normalizado, por cuenta y por IP, con almacenamiento compartido |
| D58 | La compra iniciada en el catálogo pasa al dominio central mediante un traspaso temporal de un solo uso, sin compartir tokens de sesión |
| D59 | El alta en una empresa se hace mediante una invitación que la persona acepta. Alcance aclarado: membresías de empleado; no decide cómo se crean las membresías de cliente (sección 3.5) |
| D60 | El teléfono se verifica antes de usarse como identificador global; el correo se verifica antes de habilitar el inicio de sesión o la recuperación con él |
| D61 | Nombre global de la cuenta; datos de contacto del cliente independientes por empresa; no se enlazan clientes solo por coincidencia de un teléfono no verificado |
| D62 | Google se vincula explícitamente a una cuenta existente y no concede membresías empresariales por sí solo. Aclarada por D63 |
| D63 | Se puede crear una cuenta nueva de Almacenity con Google, además de vincular Google a una cuenta existente. La cuenta nueva necesita un teléfono obligatorio, único global y verificado antes de usarlo como identificador (D44, D52, D60), y debe completar los requisitos de onboarding antes de acceder a cualquier membresía. Google por sí solo no concede membresías ni acceso a datos de una empresa. No aprueba cómo se crean las membresías de cliente |
| D64 | Se puede explorar una tienda sin iniciar sesión. Para comprar es obligatorio iniciar sesión o crear una cuenta y completar un perfil de cliente asociado a esa empresa. El perfil de cliente es independiente de las credenciales globales y de las membresías de empleado. Si la cuenta global ya existe, se reutiliza y se completa o crea su perfil de cliente para la empresa de la tienda. El perfil de cliente se crea durante el flujo de compra, antes de permitir confirmar el pedido. Crear el perfil o comprar no autoriza el envío de promociones |

### 7.2 Pendientes de decisión

Necesitan respuesta del dueño del producto antes del paso indicado. Ninguna cambia D43 a D64.

1. **Cuentas heredadas sin teléfono verificado** (D60): si pueden seguir iniciando sesión con teléfono y contraseña hasta verificarlo, con un plazo, o si deben verificar en el primer inicio de sesión. Bloquea 28b y 28c.
2. **Revisión de duplicados** (D53): quién revisa cada caso y con qué prueba de titularidad; cómo se convierten a E.164 los teléfonos heredados de otros países. Bloquea 28b si aparecen casos.
3. **Acceso de empleados sin canal propio** (D56): cómo recupera el acceso un empleado sin correo verificado ni teléfono propio, si el dueño ya no restablece contraseñas. Bloquea 28c.
4. **Datos de la cuenta que ve el dueño**: teléfono o correo de acceso de sus empleados, o solo el nombre y los datos de la empresa. Bloquea 28c.
5. **Valor de `SameSite`** (`Strict` o `Lax`), límite de sesiones simultáneas y metadatos del dispositivo (D55). Bloquea 28c.
6. **Detalles del perfil de cliente** (D64). El flujo de compra está aprobado; falta decidir:
   - qué datos exige el perfil para considerarse completo (hoy el registro pide nombre, teléfono y dirección);
   - si una misma cuenta puede tener a la vez una membresía de empleado y un perfil de cliente en la misma empresa. Si se permite, el único `(identidad_id, empresa_id)` recomendado en la sección 2 no sirve y el perfil de cliente necesita su propia llave;
   - si una empresa puede dar de alta o invitar clientes desde el panel, como hoy hacen la encargada y el distribuidor con los clientes sin cuenta, y cómo se relaciona ese alta con el perfil que la persona completa al comprar;
   - cómo se asocia el perfil con un cliente que la empresa ya tenía registrado sin cuenta. D61 impide hacerlo solo por coincidencia de un teléfono no verificado.

   Bloquea 28d y 28e.
7. **Detalles del traspaso** (D58): si la persona vuelve al subdominio después de comprar, y si la sesión cambia automáticamente a la membresía cliente cuando tenía abierta otra empresa. Antes de 28d.
8. **Una empresa activa por navegador o por pestaña.** Antes de 28d.
9. **Recuperación de contraseña:** por teléfono verificado, por correo verificado o por ambos (D60). Antes de 28c.
10. **Algoritmo de contraseñas:** conservar bcrypt o pasar a Argon2id como los operadores (D27), con rehash al iniciar sesión.
11. **Dominio raíz** `almacenity.com`: si sirve una página de presentación, y si los subdominios públicos de las empresas cuelgan de él.
12. **Requisitos de onboarding** (D63): qué debe completar una cuenta nueva, también la creada con Google, antes de acceder a una membresía. Hoy solo está aprobado verificar el teléfono (D60). Falta decidir:
    - si se exige contraseña o basta Google como único método;
    - si el nombre de Google se toma como nombre global (D61) o se confirma;
    - si el correo informado por Google cuenta como correo verificado de la cuenta (D60);
    - si hay aceptación de términos y autorización de tratamiento de datos personales (Ley 1581);
    - qué puede hacer la cuenta mientras no completa el onboarding;
    - qué se responde, sin revelar cuentas, cuando el teléfono ingresado ya pertenece a otra cuenta.

    Bloquea 28c y 28f.
13. **Autorización para promociones:** crear el perfil de cliente o comprar no la concede (D64). Falta decidir:
    - cómo se pide, con qué texto y por qué canales (WhatsApp, SMS o correo);
    - si es por empresa o global;
    - cómo se registra la evidencia (fecha, versión del texto y origen);
    - cómo se retira.

    Se relaciona con la autorización de tratamiento de datos personales (Ley 1581), que también está pendiente (decisión 12 y `CLAUDE.md`, mejoras pendientes), y con D9. Debe estar decidida antes de enviar cualquier promoción.

### 7.3 Pendientes operativos

Valores y proveedores por fijar antes de producción. Este documento no propone números.

- Umbrales y ventanas de los límites por identificador, por cuenta y por IP (D57).
- Duración máxima e inactividad de la sesión de panel y de la sesión de identidad (D55).
- Vigencia del traspaso de carrito, de los códigos de verificación y de las invitaciones (D58 a D60).
- Proveedores y canales de envío de SMS y de correo (D60), junto con el canal pendiente de la invitación del primer dueño (D17, 15e).
