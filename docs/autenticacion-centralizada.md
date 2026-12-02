# Autenticación centralizada

Estado: **diseño aprobado, sin implementar.** Nada de este documento existe todavía en el código, el esquema ni la configuración. Las decisiones aprobadas son D43 a D51 (sección 14 de [arquitectura-multiempresa.md](arquitectura-multiempresa.md), donde está su texto completo).

Cómo leer este documento:

- **Aprobado:** solo D43 a D51 y lo que se deriva directamente de ellas.
- **Recomendación:** propuesta técnica sin aprobar (modelo, flujos, controles y orden de migración). Puede cambiar.
- **Pendiente:** decisión que necesita respuesta del dueño del producto antes del paso indicado (sección 7).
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
| Página de entrada | El subdominio de cada empresa | Una página central común, sin subdominio de empresa | D43 |
| Cuenta | Una por empresa | Una cuenta global por persona | D44, D47 |
| Teléfono | Obligatorio, único por empresa | Obligatorio, único global entre las cuentas | D44 |
| Correo | Opcional, único por empresa; no sirve para iniciar sesión | Opcional, único global cuando existe; sirve para iniciar sesión con contraseña | D45 |
| Google | No existe | Continuar con Google y vincularlo a la misma cuenta, sin vincular por una dirección no verificada | D46 |
| Empresas de una persona | Una cuenta distinta en cada una | Una membresía por empresa, con su rol, estado y permisos | D47 |
| Selección de empresa | No existe: cada empresa es su URL | Directa con una membresía disponible; selector con varias | D48 |
| Sesión del panel | `{ sub, empresaId }`, comparada con el subdominio | Asociada a la membresía y empresa activas, validadas por el servidor en cada solicitud | D49 |
| Subdominio | Resuelve la empresa del inicio de sesión, del registro y de las rutas privadas | Solo páginas públicas (catálogo o tienda, bienvenida o información); nunca autentica ni autoriza el panel | D50 |
| Operadores de plataforma | Autenticación propia en el origen reservado | Sin cambios: siguen separados de las cuentas empresariales | D51 |

Quedan reemplazadas D1 y D3 y la parte de D2 que usa el subdominio para el inicio de sesión, el registro y las rutas privadas. D1a sigue vigente: `usuarios` sigue siendo la persona dentro de una empresa, ahora como membresía (sección 2). Es la opción 2 de la sección 5.2 de `arquitectura-multiempresa.md`, con la entrada común, el correo como credencial y Google.

## 2. Modelo (recomendación)

Tres niveles de datos que no se mezclan (sección 4.6):

| Nivel | Dónde | Qué guarda | Quién lo cambia |
|---|---|---|---|
| Identidad (credenciales) | `identidades`, `identidad_proveedores` | Teléfono y correo de acceso, contraseña, vínculos con Google, estado y versión de credencial | Solo la persona, por flujos verificados (sección 4.1) |
| Membresía | `usuarios` | Empresa, nombre visible en la empresa, clase, rol y estado | El dueño de esa empresa |
| Contacto del cliente | `clientes` | Nombre, teléfono y dirección de contacto en esa empresa | La empresa (y el cliente desde su perfil en esa empresa) |

- **`identidades`** (la cuenta de Almacenity), global, sin `empresa_id`:
  - `telefono` obligatorio, único global, en un formato canónico (pendiente, sección 7);
  - `correo` opcional, único global sobre su forma normalizada (minúsculas, sin espacios);
  - `contrasena_hash`, `activa`, `version_credencial` (como los operadores, D40 y D41) y fechas.
- **`identidad_proveedores`**: un vínculo con un proveedor externo (`google`), con el identificador estable del proveedor (`sub` de OpenID Connect), único por `(proveedor, sujeto)`. El correo que informa Google se guarda solo como dato descriptivo, nunca como llave.
- **`usuarios`** pasa a ser la **membresía**: agrega `identidad_id`, con único `(identidad_id, empresa_id)`. Conserva `empresa_id`, `nombre` visible en la empresa, `clase`, `rol_id`, `activo` y todas las referencias históricas hacia `usuarios.id` (D1a), que no cambian. Teléfono, correo y contraseña salen de `usuarios` en la contracción (sección 6).
- **`clientes`** no cambia de forma: su teléfono y dirección son datos de contacto de la empresa, no credenciales. Un cliente con cuenta enlaza su `usuario_id` (membresía de clase cliente) como hoy.
- **Sesiones** en el servidor (sección 4.3): tabla de sesiones de cuenta con el hash del identificador, la identidad, la membresía activa (vacía en la sesión de identidad), vencimientos y versión de credencial, como las de operadores (D33 a D42) pero en tablas separadas (D51).

Las tablas `identidades`, `identidad_proveedores` y de sesiones se leen antes de conocer la empresa, así que no tienen política por empresa. El rol de la API no las lee ni escribe directamente; las búsquedas por teléfono, correo o proveedor, la lista de membresías disponibles, el cambio de credenciales y las operaciones de sesión pasan por funciones `SECURITY DEFINER` acotadas, con las salvaguardas de D16 y D30. `usuarios` sigue con RLS y `FORCE`; la lista de membresías de una identidad es la única lectura entre empresas, y solo devuelve empresa, nombre visible de la empresa, rol y estado.

## 3. Flujos

Lo que no está en D43 a D51 es recomendación.

### 3.1 Entrada

Un origen central común (el host exacto está pendiente, sección 7) sirve la página de inicio de sesión y el panel. No hay subdominio de empresa en la URL. Métodos (aprobados):

- teléfono y contraseña;
- correo y contraseña;
- continuar con Google.

Las credenciales incorrectas responden siempre el mismo error genérico, sin revelar si la cuenta existe, qué método tiene ni el estado de sus empresas (como D18). Los límites de intentos están en la sección 4.4.

### 3.2 Membresías disponibles y selección

Después de autenticar, el servidor calcula las membresías **disponibles**: usuario activo, empresa publicada y estado operativo que admita su acceso (D18: en una empresa suspendida solo entra el dueño, en solo lectura).

- **Ninguna:** no se emite sesión de panel; la página lo informa sin datos de empresas no disponibles.
- **Una:** se entra directamente con ella (D48).
- **Varias:** la página muestra el selector (nombre de la empresa y rol) y se entra con la elegida (D48).

Hasta elegir, la persona tiene solo una **sesión de identidad**, corta, que únicamente permite listar sus membresías disponibles, elegir una y gestionar sus propias credenciales. No pasa por `PermisosGuard` ni fija contexto de empresa.

### 3.3 Sesión del panel

La sesión del panel lleva la identidad, la membresía (`usuarios.id`) y su empresa (D49). En cada solicitud, el servidor valida:

1. que la sesión sea válida y no haya vencido ni sido revocada;
2. que la identidad siga activa y con la misma versión de credencial;
3. que la membresía pertenezca a esa identidad, siga activa y sea de esa empresa;
4. que la empresa admita el acceso según su estado operativo (D18).

Los permisos salen del rol de la membresía, como hoy. El contexto de RLS se fija con la empresa de la membresía validada. El `Host`, un encabezado, un `empresaId` del cuerpo o de la consulta y el subdominio no eligen ni autorizan la empresa (D50). Cambiar de empresa emite una sesión nueva para la otra membresía, después de volver a validar que está disponible. Revocación en la sección 4.3.

### 3.4 Google

- OpenID Connect con flujo de código, PKCE, `state` y `nonce`; se valida la firma, el emisor, la audiencia y el vencimiento del token de identidad.
- La cuenta de Google se identifica por su `sub`, nunca por su correo.
- **Inicio de sesión:** si `(google, sub)` está vinculado, entra con esa identidad. Si no lo está, no se vincula automáticamente a ninguna cuenta por coincidir una dirección no verificada (D46, aprobado). Recomendación para la primera versión: no vincular automáticamente en ningún caso y pedir iniciar sesión con teléfono o correo para vincular.
- **Vincular:** desde una sesión ya autenticada y con reautenticación reciente; un `sub` ya vinculado a otra identidad se rechaza.
- **Desvincular:** solo si la cuenta conserva otro método de acceso; revoca las demás sesiones (sección 4.3).
- Crear una cuenta nueva con Google exige el teléfono, porque es obligatorio (D44). Si se permite crear cuentas con Google está pendiente (sección 7).

### 3.5 Registro y alta de membresías

- **Registro de clientes desde la tienda.** La tienda pública del subdominio envía a la página central para crear la cuenta o iniciar sesión; la membresía de cliente se crea en la empresa de la tienda de origen. La empresa de origen solo indica dónde crear la membresía; no autoriza nada. El paso del carrito y la compra están en la sección 4.2.
- **Alta de empleados por el dueño.** El dueño no crea credenciales (sección 4.1): agrega una membresía que la persona acepta. Cómo se acepta y cómo se evita revelar que el teléfono ya tiene cuenta está pendiente (sección 7).
- **Primer dueño de una empresa nueva** (D17, 15e): la invitación sigue igual, pero aceptarla crea la membresía Dueño en la identidad del teléfono si ya existe, en vez de crear otra cuenta, sin cambiar sus credenciales.

### 3.6 Subdominios

Los subdominios quedan para las páginas públicas de cada negocio: catálogo o tienda y página de bienvenida o información (D50). Siguen resolviéndose contra `empresas.subdominio` (D19, D21) con `EmpresaPublicaGuard`, y una empresa suspendida sigue mostrando su catálogo sin compra (D5, D20). El botón de iniciar sesión de una página pública lleva a la página central. La sesión del panel pertenece solo al origen central (cookie sin atributo `Domain`, o almacenamiento del origen central), así que los subdominios no la reciben. La compra iniciada en un subdominio se trata en la sección 4.2.

### 3.7 Operadores de plataforma

Sin cambios (D51): siguen en el origen reservado de D26, con sus propias credenciales, MFA, sesiones de servidor y límites (D22 a D42). Una cuenta de Almacenity no es un operador ni se vincula con uno, aunque compartan correo. La página central no acepta credenciales de operador ni el origen de plataforma acepta cuentas empresariales. Recomendación: los operadores tampoco cambian credenciales de cuentas empresariales (coherente con D6 y D51).

## 4. Seguridad y riesgos de la auditoría

La auditoría del 2026-12-02 comparó este diseño con el código. Cada riesgo separa el hecho comprobado, la recomendación (sin aprobar) y lo que queda pendiente. Ninguna recomendación cambia D43 a D51.

### 4.1 Credenciales globales frente a los dueños de empresa

**Hecho comprobado** (`apps/api/src/seguridad/seguridad.service.ts`):

- `crearUsuario`: el dueño crea el usuario con teléfono, correo y contraseña.
- `actualizarUsuario`: el dueño puede cambiar el correo de un usuario de su empresa.
- `restablecerContrasena`: el dueño fija la contraseña de un usuario de su empresa.
- `listarUsuarios` y `obtenerUsuario` devuelven teléfono y correo.

Hoy es seguro porque cada cuenta pertenece a una sola empresa.

**Riesgo.** Con cuentas globales (D44, D47), el dueño de la empresa A podría cambiar la contraseña o el correo de alguien que también trabaja o compra en la empresa B y tomar su cuenta en B. También vería o alteraría datos que son de la persona, no de su empresa.

**Recomendación:**

- El dueño administra solo la membresía de su empresa: rol, estado y nombre visible. Nunca escribe teléfono, correo, contraseña ni vínculos de Google de una cuenta.
- Retirar el restablecimiento de contraseña por el dueño. La recuperación la hace la persona por un canal verificado (pendiente, sección 7).
- Alta de empleados y clientes por invitación o membresía que la persona acepta, no con una contraseña fijada por el dueño.
- Aplicar la regla también a la clase `desarrollador` dentro de una empresa y a los operadores de plataforma.
- Una prueba de aislamiento: un dueño de A no puede cambiar ninguna credencial de una cuenta con membresía en B.

**Pendiente:** cómo atiende la bodega a un empleado sin correo ni teléfono propio que olvida su contraseña; si el dueño ve el teléfono y el correo de acceso de sus empleados o solo el contacto de la empresa; y si se permite alguna excepción para cuentas creadas por el dueño que nunca iniciaron sesión.

### 4.2 Compra iniciada desde el catálogo en un subdominio

**Hecho comprobado:**

- La web es una sola aplicación en un solo origen.
- `/catalogo/carrito/confirmar` crea el pedido con `POST /api/ventas/pedidos` (`apps/web/src/api/ventas.ts`), una ruta privada, usando el token Bearer guardado en `localStorage` del mismo origen (`apps/web/src/sesion/almacenamiento.ts`).
- El carrito (`almacenity.carrito`) vive en `localStorage` y la clave de idempotencia en `sessionStorage` (`apps/web/src/pedidos/claveIdempotencia.ts`), ambos del origen.

**Riesgo.** Con D43 y D50, el catálogo queda en el subdominio y la sesión solo en la página central. El subdominio no puede crear pedidos ni leer el carrito desde el otro origen. Si se resuelve dándole al subdominio una sesión, se contradice D50. Si se pasa el carrito o la vuelta por la URL sin controles, aparecen redirecciones abiertas y carritos manipulados.

**Recomendación** (opción A, la que mantiene D50 sin excepciones):

1. El subdominio guarda el carrito como hoy y, al comprar, envía a la página central un traspaso de un solo uso: un borrador guardado en el servidor desde la ruta pública, con identificador aleatorio y vencimiento corto, ligado a la empresa del subdominio.
2. La persona inicia sesión o crea su cuenta en la página central. Si no tiene membresía de cliente en esa empresa, se crea al registrarse o al aceptar comprar allí.
3. La confirmación y la creación del pedido ocurren en la página central, con la sesión de la membresía cliente de esa empresa. La empresa del traspaso solo selecciona la membresía y nunca autoriza por sí misma.
4. El servidor revalida precios y stock como hoy (`precioEsperado`, errores 409 por línea) y conserva la idempotencia.
5. La vuelta al subdominio solo admite hosts de `empresas.subdominio` activos, nunca una URL libre.
6. La exportación a WhatsApp sin cuenta no cambia.

La alternativa B, una sesión de compra propia del subdominio limitada a crear pedidos, autentica en el subdominio. Solo sería admisible si el dueño del producto aclara que D50 se refiere únicamente al panel. No se recomienda.

**Pendiente:** elegir A o B. Con A: si la persona vuelve al subdominio después de comprar o se queda en la página central, cuánto vive el traspaso, y si un cliente con sesión abierta en otra empresa cambia de membresía automáticamente al comprar.

### 4.3 Revocación de sesiones

**Hecho comprobado:**

- `emitirSesion` firma un JWT `{ sub, nombre, empresaId }` con `JWT_EXPIRACION="12h"` (`apps/api/.env.example`).
- No existe versión de credencial ni registro de sesiones en el servidor.
- `cambiarContrasena` y `restablecerContrasena` solo cambian el hash.
- Cerrar sesión en la web solo borra `almacenity.token` del navegador.
- En cada solicitud se revalida que el usuario esté activo y el estado de la empresa (`validarSesion`, `AutenticacionGuard`, tiempo real), así que desactivar una membresía o suspender una empresa ya rige desde la siguiente solicitud.

**Riesgo.** Con una cuenta que abre varias empresas, un token filtrado sigue sirviendo hasta 12 horas en cualquiera de ellas, aunque la persona cambie su contraseña, cierre sesión o desvincule Google. El token en `localStorage` es legible por cualquier XSS del origen central.

**Recomendación:**

- Sesiones en el servidor como las de operadores: identificador aleatorio de 32 bytes, solo su hash guardado, vencimiento absoluto e inactividad, y validación en cada solicitud.
- `version_credencial` en la identidad. Incrementarla invalida todas las sesiones al cambiar o restablecer la contraseña, cambiar el teléfono o correo de acceso, vincular o desvincular Google, o desactivar la cuenta.
- Cerrar sesión revoca la sesión en el servidor. Agregar "cerrar todas mis sesiones".
- La sesión de identidad (antes de elegir empresa) dura minutos y no da acceso al panel.
- Cambiar de empresa crea una sesión nueva y cierra la anterior.
- Si se usa cookie `HttpOnly`, proteger contra CSRF (`SameSite` estricto y verificación de origen).
- El tiempo real y push validan la misma sesión.

**Pendiente:** transporte (cookie o encabezado), duración absoluta, inactividad, si hay límite de sesiones simultáneas y si el registro guarda metadatos del dispositivo.

### 4.4 Límites para el inicio de sesión por correo

**Hecho comprobado:**

- Los límites de las cuentas de empresa usan `@nestjs/throttler` sin almacén configurado, es decir, en memoria (`apps/api/src/comun/limites/limites.module.ts`).
- La clave por identidad es `IP|teléfono` (`trackerPorIpYTelefono`, `apps/api/src/comun/limites/limites.ts`).
- El conteo de fallos por IP también vive en memoria (`fallos-por-ip.ts`).
- Solo los límites de plataforma están en PostgreSQL (D28, 15b-9).

**Riesgo.**

- Una solicitud con correo no trae `telefono`, así que todos los intentos por correo desde una IP compartirían la clave `IP|` y el límite por identificador dejaría de proteger cada cuenta.
- Alternar teléfono y correo de una misma cuenta duplicaría los intentos permitidos.
- Los contadores se pierden al reiniciar y no se comparten entre instancias.
- Las IP compartidas (el Wi-Fi de la bodega) pueden bloquear a todo el personal.

**Recomendación:**

- Clave por identificador normalizado y tipado (`tel:<canónico>` o `correo:<normalizado>`), contada igual con cualquier método.
- Un contador adicional de fallos por cuenta cuando el identificador corresponde a una cuenta existente, sin cambiar la respuesta genérica ni el tiempo de respuesta.
- Límite por IP configurable y dimensionado para IP compartidas.
- Demoras progresivas sin bloqueo permanente, como D28.
- Almacén compartido en PostgreSQL, separado del de plataforma.
- Límites propios para el registro, la recuperación y el retorno de Google.

**Pendiente:** umbrales y ventanas, y si el límite por cuenta puede bloquear temporalmente también al dueño legítimo.

### 4.5 Duplicados heredados

**Hecho comprobado:**

- Desde la fase 6b, teléfono y correo son únicos solo por empresa (migración `20261211120000_credenciales_por_empresa`).
- `usuarios.telefono` exige de 7 a 15 dígitos en el registro, el alta y las invitaciones (`ReglasTelefono`, `invitaciones_dueno_telefono_check`), pero el inicio de sesión no lo normaliza.
- `clientes.telefono` admite otros formatos y se compara por dígitos con `regexp_replace`.
- La semilla e2e de la empresa B repite a propósito teléfonos y correos de A.
- La base real no se consultó: no se sabe si tiene duplicados.

**Riesgo:**

- Al pasar a unicidad global, dos cuentas de empresas distintas con el mismo teléfono o correo bloquean la migración.
- Normalizar a un formato canónico puede crear choques que hoy no existen (por ejemplo, con y sin prefijo de país).
- Fusionar automáticamente uniría personas distintas o elegiría una contraseña ajena.

**Recomendación:**

- Verificación previa de solo lectura sobre una copia de la base (28a), con autorización expresa, que informe duplicados de teléfono y correo después de normalizar y los teléfonos que no encajan en el formato canónico.
- La migración se detiene sin cambios ante cualquier duplicado. No se fusiona automáticamente.
- Cada caso se resuelve a mano con prueba de titularidad. La cuenta que no se conserva queda como membresía de la cuenta elegida, conservando su `usuarios.id` e historial (D1a).
- Un correo duplicado puede quitarse de una de las cuentas, ya que el correo es opcional (D45).
- La semilla e2e pasa a una misma identidad con membresías en A y en B.

**Pendiente:** formato canónico del teléfono, y quién resuelve los duplicados y con qué prueba de titularidad.

### 4.6 Datos de la cuenta frente a datos de contacto del cliente

**Hecho comprobado:**

- `actualizarPerfil` cambia teléfono y correo del usuario y copia el teléfono a `clientes` solo en la empresa actual (`actualizarTelefonoCliente`).
- `crearClienteDeUsuario` copia el teléfono del usuario al cliente.
- `registrarCliente` enlaza un cliente sin cuenta con el mismo teléfono (`bloquearClienteSinUsuario`).
- `clientes.repository.buscarClasePorTelefono` comprueba que el teléfono de un cliente no sea de un empleado mirando `usuarios.telefono` de la empresa.

**Riesgo:**

- Con cuentas globales, cambiar el teléfono de acceso actualizaría el contacto en una empresa y no en las demás, o las sobrescribiría todas sin que cada empresa lo sepa.
- Enlazar por teléfono sin verificar uniría una cuenta global con el historial de un cliente de otra persona.
- La comprobación de empleados quedaría apuntando a una columna que desaparece.

**Recomendación:**

- El teléfono, el correo y la contraseña de acceso son de la cuenta. Nombre, teléfono y dirección de `clientes` son contacto de cada empresa.
- Al crear la membresía cliente, el contacto se inicializa con los datos de la cuenta, y después ninguno sobrescribe al otro.
- Cambiar el teléfono de acceso no cambia los contactos. La persona puede elegir actualizar su contacto en cada empresa desde su perfil allí.
- Enlazar un cliente sin cuenta con una cuenta nueva solo si el teléfono de la cuenta está verificado. Si no lo está, crear la membresía sin enlazar y dejar el enlace a la empresa.
- La comprobación de empleados pasa a mirar el teléfono de las cuentas con membresía de empleado en la empresa.

**Pendiente:** si el nombre es de la cuenta, de la membresía o de ambos; si se exige verificar el teléfono para enlazar clientes existentes; y si el dueño ve el teléfono de acceso o solo el de contacto (relacionada con la sección 4.1).

### 4.7 Resumen de controles

| Amenaza | Control | Estado |
|---|---|---|
| Usar la membresía de otra persona o de otra empresa | La sesión liga identidad, membresía y empresa; el servidor valida las tres en cada solicitud (sección 3.3) | Aprobado (D49) |
| Elegir la empresa desde el cliente o el host | La empresa sale solo de la membresía validada; el host, los encabezados y el cuerpo no cuentan | Aprobado (D49, D50) |
| Robo de cuenta por correo de Google | Vínculo por `sub`; nunca automático por una dirección no verificada | Aprobado (D46) |
| Dueño de una empresa que cambia credenciales de una cuenta compartida | El dueño solo administra la membresía (sección 4.1) | Recomendación |
| Compra desde el subdominio sin sesión | Traspaso de un solo uso a la página central (sección 4.2) | Recomendación; A o B pendiente |
| Token filtrado o credencial cambiada | Sesiones en el servidor y `version_credencial` (sección 4.3) | Recomendación |
| Fuerza bruta por teléfono o correo | Claves por identificador tipado, por cuenta y por IP, en almacén compartido (sección 4.4) | Recomendación |
| Fusión indebida de cuentas heredadas | Verificación previa y detención sin fusionar (sección 4.5) | Recomendación |
| Contacto de cliente alterado o enlazado a otra persona | Contacto por empresa separado de la cuenta (sección 4.6) | Recomendación |
| Membresía desactivada o empresa suspendida con sesión abierta | Validación por solicitud, como hoy | Hecho comprobado |
| Enumeración de cuentas | Error genérico en el inicio de sesión; altas por invitación sin revelar si la cuenta existe | Recomendación |
| Lectura de identidades sin contexto de empresa | Funciones `SECURITY DEFINER` acotadas; sin acceso directo del rol de la API (sección 2) | Recomendación |
| Confusión con la plataforma | Orígenes, tablas, sesiones y límites separados | Aprobado (D51) |

## 5. Lo que deja de valer al implementarlo

- La segunda parte de la fase 13 y la fase 6b (sección 6.1 de `arquitectura-multiempresa.md`): inicio de sesión y registro por subdominio y unicidad por empresa.
- La comparación de la empresa del subdominio con la del token en `AutenticacionGuard` (fase 13) y la subfase 15f (subdominio obligatorio en las rutas privadas).
- La separación de `localStorage`, service worker y PWA del panel por subdominio (D2); la PWA del panel vive en el origen central.
- La confirmación de pedidos dentro del catálogo del mismo origen (sección 4.2).
- La gestión de credenciales por el dueño, si se aprueba la sección 4.1.
- Las suites que prueban ese comportamiento se reescriben con el comportamiento nuevo:
  - e2e de la api: `credenciales-empresa`, `subdominio-obligatorio`, `subdominio-empresas`, `empresas-publicas`, `contexto-empresa`, `aislamiento-seguridad` y `seguridad`;
  - unitarias del guard, del servicio de seguridad y de invitaciones;
  - pruebas web de inicio de sesión, registro, invitación y sesión.

Las fases que siguen vigentes: RLS, llaves compuestas, numeración, archivos, roles por empresa, suspensión y plataforma.

## 6. Migración (recomendación)

Mismo método que las fases anteriores: expandir, cambiar el código, contraer, con pruebas en verde en cada paso y sin cambiar los registros históricos.

| Paso | Alcance |
|---|---|
| 28a | Verificación previa de solo lectura, ejecutable sobre una copia y con autorización expresa: teléfonos y correos repetidos entre empresas después de normalizarlos y cuentas sin teléfono válido en el formato canónico (sección 4.5) |
| 28b | Esquema: `identidades`, `identidad_proveedores`, sesiones de cuenta y `usuarios.identidad_id` con su único; una identidad por cada usuario actual; la migración se detiene sin cambios si la verificación encuentra repetidos (no se fusionan cuentas automáticamente) |
| 28c | API: entrada central, límites por identificador (sección 4.4), membresías disponibles, sesión de identidad, selección, sesión del panel en el servidor con revocación (sección 4.3) y retiro de la gestión de credenciales por el dueño (sección 4.1); los tokens anteriores dejan de servir y la web vuelve a pedir el inicio de sesión |
| 28d | Web: página central, selector y cambio de empresa, enlaces de las páginas públicas hacia la entrada central y traspaso del carrito con compra en la página central (sección 4.2) |
| 28e | Registro de clientes, alta de membresías con cuentas existentes, invitación del primer dueño sobre una cuenta existente y separación del contacto del cliente (sección 4.6) |
| 28f | Google: inicio de sesión, vínculo y desvínculo |
| 28g | Contracción: retirar teléfono, correo y contraseña de `usuarios`, los índices por empresa de la fase 6b, la resolución por subdominio del inicio de sesión y del registro, la regla de 15f y el JWT anterior |

No se sabe si la base real tiene duplicados: no se consultó. La base `_e2e` los tiene a propósito (fase 6b).

## 7. Decisiones abiertas

Todas son pendientes: necesitan respuesta del dueño del producto antes del paso indicado y ninguna cambia D43 a D51. Las recomendaciones de la sección 4 no se aplican hasta que se decidan. Las marcadas como **bloqueantes** impiden empezar el paso.

1. **Host de la entrada central:** dominio raíz o un subdominio reservado (por ejemplo `app`, ya reservado por D21); y si la raíz se usa como página de presentación de Almacenity. Bloqueante de 28c.
2. **Formato canónico del teléfono** para la unicidad global (por ejemplo E.164 con +57 por defecto), y cómo se unifican el registro (solo dígitos) y el alta por empleados (acepta `+`, espacios y guiones). Bloqueante de 28a.
3. **Verificación del teléfono y del correo** (código por SMS, WhatsApp o correo) y el canal de envío; hoy no existe ninguno para cuentas empresariales. Bloqueante de 28e y de la recuperación (decisión 10).
4. **Duplicados heredados en una base real:** quién los resuelve, con qué prueba de titularidad, y si se aprueba detener la migración sin fusionar (sección 4.5). Bloqueante de 28b si la verificación encuentra casos.
5. **Sesión del panel:** sesiones en el servidor o JWT; transporte (cookie `HttpOnly` o encabezado); duración absoluta, inactividad, límite de sesiones simultáneas, metadatos del dispositivo y eventos que la revocan (sección 4.3). Bloqueante de 28c.
6. **Una empresa activa por navegador o por pestaña.** Antes de 28d.
7. **Compra desde el catálogo del subdominio:** opción A (traspaso y compra en la página central) u opción B (sesión de compra en el subdominio, solo si D50 se limita al panel); con A, vencimiento del traspaso, vuelta al subdominio y cambio de membresía al comprar (sección 4.2). Bloqueante de 28d.
8. **Alta de un empleado o cliente cuya cuenta ya existe:** membresía directa o invitación que la persona acepta, y cómo evitar revelar al dueño que el teléfono tiene cuenta. Bloqueante de 28e.
9. **Crear cuentas nuevas con Google**, o solo vincular cuentas existentes en la primera versión; y si alguna vez se permite el vínculo automático cuando el correo esté verificado en ambos lados. Bloqueante de 28f.
10. **Recuperación de contraseña** global: por teléfono, por correo o ambos, según el canal de la decisión 3.
11. **Algoritmo de contraseñas** de las cuentas: conservar el actual (bcrypt) o pasar a Argon2id como los operadores (D27), con rehash al iniciar sesión.
12. **Alcance del dueño sobre las cuentas:** si se aprueba que solo administre membresías; qué hace la bodega con empleados sin canal propio que olvidan su contraseña; si hay excepción para cuentas que nunca iniciaron sesión; y qué datos de la cuenta ve el dueño (sección 4.1). Bloqueante de 28c.
13. **Límites de intentos:** umbrales y ventanas por identificador, por cuenta y por IP, y almacén compartido para las cuentas de empresa (sección 4.4). Bloqueante de 28c.
14. **Nombre y contacto:** si el nombre es de la cuenta, de la membresía o de ambos; si cambiar el teléfono de acceso ofrece actualizar el contacto en cada empresa; y si enlazar un cliente existente exige el teléfono verificado (sección 4.6). Bloqueante de 28e.
