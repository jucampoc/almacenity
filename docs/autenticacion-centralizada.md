# Autenticación centralizada

Estado: **diseño aprobado, sin implementar.** Nada de este documento existe todavía en el código, el esquema ni la configuración. Las decisiones aprobadas son D43 a D51 (sección 14 de [arquitectura-multiempresa.md](arquitectura-multiempresa.md), donde está su texto completo). Lo que este documento agrega más allá de esas decisiones es una **propuesta**: modelo, flujos, controles y orden de migración, que se confirman antes de la fase que los usa (sección 7).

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

## 2. Modelo propuesto

- **`identidades`** (la cuenta de Almacenity), global, sin `empresa_id`:
  - `telefono` obligatorio, único global, en un formato canónico (sección 7);
  - `correo` opcional, único global sobre su forma normalizada (minúsculas, sin espacios);
  - `contrasena_hash`, `activa`, `version_credencial` (como los operadores, D40 y D41) y fechas.
- **`identidad_proveedores`**: un vínculo con un proveedor externo (`google`), con el identificador estable del proveedor (`sub` de OpenID Connect), único por `(proveedor, sujeto)`. El correo que informa Google se guarda solo como dato descriptivo, nunca como llave.
- **`usuarios`** pasa a ser la **membresía**: agrega `identidad_id`, con único `(identidad_id, empresa_id)`. Conserva `empresa_id`, `nombre` visible en la empresa, `clase`, `rol_id`, `activo` y todas las referencias históricas hacia `usuarios.id` (D1a), que no cambian. Teléfono, correo y contraseña salen de `usuarios` en la contracción (sección 6).
- **`clientes`** no cambia: su teléfono y dirección son datos de contacto de la empresa, no credenciales. Un cliente con cuenta enlaza su `usuario_id` (membresía de clase cliente) como hoy.

Las tablas `identidades` e `identidad_proveedores` se leen antes de conocer la empresa, así que no tienen política por empresa. Propuesta: el rol de la API no las lee ni escribe directamente; las búsquedas por teléfono, correo o proveedor, la lista de membresías disponibles y el cambio de credenciales pasan por funciones `SECURITY DEFINER` acotadas, con las salvaguardas de D16 y D30. `usuarios` sigue con RLS y `FORCE`; la lista de membresías de una identidad es la única lectura entre empresas, y solo devuelve empresa, nombre visible de la empresa, rol y estado.

## 3. Flujos

### 3.1 Entrada

Un origen central común (por ejemplo `app.<dominio>`; el host exacto está abierto, sección 7) sirve la página de inicio de sesión y el panel. No hay subdominio de empresa en la URL. Métodos:

- teléfono y contraseña;
- correo y contraseña;
- continuar con Google.

Las credenciales incorrectas responden siempre el mismo error genérico, sin revelar si la cuenta existe, qué método tiene ni el estado de sus empresas (como D18).

### 3.2 Membresías disponibles y selección

Después de autenticar, el servidor calcula las membresías **disponibles**: usuario activo, empresa publicada y estado operativo que admita su acceso (D18: en una empresa suspendida solo entra el dueño, en solo lectura).

- **Ninguna:** no se emite sesión de panel; la página lo informa sin datos de empresas no disponibles.
- **Una:** se entra directamente con ella.
- **Varias:** la página muestra el selector (nombre de la empresa y rol) y se entra con la elegida.

Hasta elegir, la persona tiene solo una **sesión de identidad**, corta, que únicamente permite listar sus membresías disponibles y elegir una. No pasa por `PermisosGuard` ni fija contexto de empresa.

### 3.3 Sesión del panel

La sesión del panel lleva la identidad, la membresía (`usuarios.id`) y su empresa. En cada solicitud, el servidor valida:

1. que la sesión sea válida y no haya vencido ni sido revocada;
2. que la identidad siga activa y con la misma versión de credencial;
3. que la membresía pertenezca a esa identidad, siga activa y sea de esa empresa;
4. que la empresa admita el acceso según su estado operativo (D18).

Los permisos salen del rol de la membresía, como hoy. El contexto de RLS se fija con la empresa de la membresía validada. El `Host`, un encabezado, un `empresaId` del cuerpo o de la consulta y el subdominio no eligen ni autorizan la empresa. Cambiar de empresa emite una sesión nueva para la otra membresía, después de volver a validar que está disponible.

### 3.4 Google

- OpenID Connect con flujo de código, PKCE, `state` y `nonce`; se valida la firma, el emisor, la audiencia y el vencimiento del token de identidad.
- La cuenta de Google se identifica por su `sub`, nunca por su correo.
- **Inicio de sesión:** si `(google, sub)` está vinculado, entra con esa identidad. Si no lo está, no se vincula automáticamente a ninguna cuenta por coincidir una dirección no verificada (D46). Propuesta para la primera versión: no vincular automáticamente en ningún caso y pedir iniciar sesión con teléfono o correo para vincular.
- **Vincular:** desde una sesión ya autenticada y con reautenticación reciente; un `sub` ya vinculado a otra identidad se rechaza.
- **Desvincular:** solo si la cuenta conserva otro método de acceso.
- Crear una cuenta nueva con Google exige el teléfono, porque es obligatorio (D44).

### 3.5 Registro y alta de membresías

- **Registro de clientes desde la tienda.** La tienda pública del subdominio envía a la página central para crear la cuenta o iniciar sesión; la membresía de cliente se crea en la empresa de la tienda de origen. Cómo viaja esa empresa y cómo vuelve la persona al carrito está abierto (sección 7). La empresa de origen solo indica dónde crear la membresía; no autoriza nada.
- **Alta de empleados por el dueño.** Hoy el dueño crea el usuario con teléfono y contraseña. Con cuentas globales, un teléfono que ya tiene cuenta no puede recibir una contraseña nueva de otra empresa: hay que crear solo la membresía, sin tocar las credenciales de la cuenta. Cómo se acepta esa membresía y cómo se evita revelar que el teléfono ya tiene cuenta está abierto (sección 7).
- **Primer dueño de una empresa nueva** (D17, 15e): la invitación sigue igual, pero aceptarla crea la membresía Dueño en la identidad del teléfono si ya existe, en vez de crear otra cuenta.

### 3.6 Subdominios

Los subdominios quedan para las páginas públicas de cada negocio: catálogo o tienda y página de bienvenida o información (D50). Siguen resolviéndose contra `empresas.subdominio` (D19, D21) con `EmpresaPublicaGuard`, y una empresa suspendida sigue mostrando su catálogo sin compra (D5, D20). El botón de iniciar sesión de una página pública lleva a la página central. La cookie o el almacenamiento de la sesión del panel pertenecen solo al origen central (sin atributo `Domain`), así que los subdominios no la reciben.

### 3.7 Operadores de plataforma

Sin cambios (D51): siguen en el origen reservado de D26, con sus propias credenciales, MFA, sesiones de servidor y límites (D22 a D42). Una cuenta de Almacenity no es un operador ni se vincula con uno, aunque compartan correo. La página central no acepta credenciales de operador ni el origen de plataforma acepta cuentas empresariales.

## 4. Seguridad

| Amenaza | Control propuesto |
|---|---|
| Usar la membresía de otra persona o de otra empresa | La sesión liga identidad, membresía y empresa; el servidor valida las tres en cada solicitud (sección 3.3) |
| Elegir la empresa desde el cliente | La empresa sale solo de la membresía validada; el host, los encabezados y el cuerpo no cuentan |
| Membresía desactivada o empresa suspendida con sesión abierta | La validación por solicitud aplica el cambio desde la siguiente solicitud, como hoy |
| Robo de cuenta por correo de Google | Vínculo por `sub`; nunca automático por una dirección no verificada (D46) |
| Enumeración de cuentas | Error genérico en el inicio de sesión; el 409 del registro por teléfono o correo repetido es inherente a la unicidad global, como antes de la fase 6b, y queda limitado por los límites de intentos |
| Fuerza bruta | Límites por IP y por identificador normalizado (teléfono o correo), con clave global, en el almacén compartido |
| Sesiones tras cambiar la contraseña o desactivar la cuenta | `version_credencial` invalida todas las sesiones de la identidad |
| Lectura de identidades sin contexto de empresa | Funciones `SECURITY DEFINER` acotadas; sin acceso directo del rol de la API (sección 2) |
| Confusión con la plataforma | Orígenes, tablas, sesiones y límites separados (D51) |

## 5. Lo que deja de valer al implementarlo

- La segunda parte de la fase 13 y la fase 6b (sección 6.1 de `arquitectura-multiempresa.md`): inicio de sesión y registro por subdominio y unicidad por empresa.
- La comparación de la empresa del subdominio con la del token en `AutenticacionGuard` (fase 13) y la subfase 15f (subdominio obligatorio en las rutas privadas).
- La separación de `localStorage`, service worker y PWA del panel por subdominio (D2); la PWA del panel vive en el origen central.
- Las suites que prueban ese comportamiento (`credenciales-empresa`, `subdominio-obligatorio` y partes de `contexto-empresa` y `aislamiento-seguridad`) se reescriben con el comportamiento nuevo.

Las fases que siguen vigentes: RLS, llaves compuestas, numeración, archivos, roles por empresa, suspensión y plataforma.

## 6. Migración propuesta

Mismo método que las fases anteriores: expandir, cambiar el código, contraer, con pruebas en verde en cada paso y sin cambiar los registros históricos.

| Paso | Alcance |
|---|---|
| 28a | Verificación previa de solo lectura, ejecutable sobre una copia: teléfonos y correos repetidos entre empresas después de normalizarlos, cuentas sin teléfono válido en el formato canónico |
| 28b | Esquema: `identidades`, `identidad_proveedores` y `usuarios.identidad_id` con su único; una identidad por cada usuario actual; la migración se detiene sin cambios si la verificación encuentra repetidos (no se fusionan cuentas automáticamente) |
| 28c | API: entrada central, membresías disponibles, sesión de identidad, selección y sesión del panel ligada a la membresía; los tokens anteriores dejan de servir y la web vuelve a pedir el inicio de sesión |
| 28d | Web: página central, selector de empresa y cambio de empresa; enlaces de las páginas públicas hacia la entrada central |
| 28e | Registro de clientes y alta de membresías con cuentas existentes |
| 28f | Google: inicio de sesión, vínculo y desvínculo |
| 28g | Contracción: retirar teléfono, correo y contraseña de `usuarios`, los índices por empresa de la fase 6b, la resolución por subdominio del inicio de sesión y del registro y la regla de 15f |

En la base real actual hay una sola empresa real, así que no se esperan repetidos; en la base `_e2e` sí existen a propósito (fase 6b) y la semilla debe cambiar para usar una misma identidad con membresías en A y en B.

## 7. Decisiones abiertas

Ninguna cambia D43 a D51; se definen antes del paso indicado.

1. **Host de la entrada central:** dominio raíz o un subdominio reservado (por ejemplo `app`, ya reservado por D21); y si la raíz se usa como página de presentación de Almacenity. Antes de 28c.
2. **Formato canónico del teléfono** para la unicidad global (por ejemplo E.164 con +57 por defecto), y cómo se unifican el registro (solo dígitos) y el alta por empleados (acepta `+`, espacios y guiones). Antes de 28a.
3. **Verificación del teléfono y del correo** (código por SMS, WhatsApp o correo) y el canal de envío; hoy no existe ninguno para cuentas empresariales. Antes de 28e.
4. **Cuentas repetidas en una base real:** procedimiento para resolverlas (manual, con quién y con qué prueba de titularidad). Antes de 28b, si la verificación encuentra casos.
5. **Transporte de la sesión del panel:** token en `localStorage` como hoy o cookie `HttpOnly` con sesión de servidor como los operadores, con su protección contra CSRF; duración, inactividad y revocación. Antes de 28c.
6. **Una empresa activa por navegador o por pestaña.** Antes de 28d.
7. **Registro desde la tienda del subdominio:** cómo se pasa la empresa de origen a la página central y cómo se conserva y vuelve el carrito. Antes de 28e.
8. **Alta de un empleado cuya cuenta ya existe:** membresía directa o invitación que la persona acepta, y cómo evitar revelar al dueño que el teléfono tiene cuenta. Antes de 28e.
9. **Crear cuentas nuevas con Google**, o solo vincular cuentas existentes en la primera versión; y si alguna vez se permite el vínculo automático cuando el correo esté verificado en ambos lados. Antes de 28f.
10. **Recuperación de contraseña** global: por teléfono, por correo o ambos, según el canal de la decisión 3.
11. **Algoritmo de contraseñas** de las cuentas: conservar el actual (bcrypt) o pasar a Argon2id como los operadores (D27), con rehash al iniciar sesión.
