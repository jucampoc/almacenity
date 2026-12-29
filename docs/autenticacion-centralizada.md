# Autenticación centralizada

Estado: diseño aprobado e implementado en el código, sin desplegar. D296 a D303 retiran el acceso telefónico y dejan una sola entrada, `/iniciar-sesion`, para empresas y operadores; la validación queda pendiente. **El estado actual del acceso, con sus defectos conocidos, está en la sección 8.41.** Las suites no se ejecutaron durante este trabajo. Los pasos operativos y verificaciones pendientes están en `preparacion-produccion.md`.

El diseño vigente es el de D97 a D253 y D284 a D303: cuentas por empresa con acceso central mediante `usuario@empresa`, y operadores con su correo en la misma pantalla. D297 precisa y reemplaza las reglas previas incompatibles de identificador y alta. Las secciones 1 a 6 describen el diseño anterior y se conservan como historial. El texto de referencia de las decisiones también está en la sección 14 de [arquitectura-multiempresa.md](arquitectura-multiempresa.md). D254 a D283 tratan de planes y cobros.

Cada decisión conserva el texto con que se aprobó, aunque otra posterior la precise. Su estado actual es el que figura en cursiva al principio de su fila en la sección 7.1.

Cómo leer este documento:

- **Aprobado:** D97 a D253 y D284 a D303, las decisiones de D43 a D96 que siguen vigentes (sección 7.5) y lo que se deriva directamente de ellas.
- **Diseño histórico reemplazado:** lo que describe una decisión reemplazada. Se conserva para explicar el diseño anterior y el código actual.
- **Recomendación:** propuesta técnica sin aprobar (detalles del modelo, de los flujos, de los controles y del orden de migración). Puede cambiar.
- **Pendiente:** decisión que necesita respuesta del dueño del producto (sección 7.2) o valor operativo por fijar antes de producción (sección 7.3).
- **Hecho comprobado:** comportamiento del código actual revisado en la auditoría del 2026-12-02 (sección 4), con el archivo donde se comprobó.

## Diseño vigente: cuentas por empresa con entrada central (D97 a D253 y D284 a D303)

**Cambios posteriores que prevalecen sobre las viñetas de esta parte (D296 a D303):** se entra con `usuario@empresa` y no con correo y código (D297, D299); sí hay nombre de usuario (reemplaza D99); el Administrador de la empresa puede crear empleados con una contraseña inicial (precisa D100); Google no pide la empresa (D300), y nadie entra ni conserva acceso por teléfono (D296).

**Terminología (D118 y D126, aprobadas; nombre visible implementado en la interfaz, sección 8.1).** El rol antes llamado «Dueño» pasa a llamarse «Administrador» en la documentación vigente y en la interfaz, y se distingue «Administrador de la empresa» de «Administrador de tienda». Solo cambia el nombre visible: la clase `dueno`, la clave de rol predeterminado `dueno`, los permisos, las rutas y los datos existentes no cambian. Hoy la plantilla de roles de las migraciones y `roles.nombre` de cada empresa siguen guardando «Dueño». Las decisiones anteriores se conservan como se aprobaron: en ellas, «dueño» como rol o clase designa al hoy llamado Administrador. «Dueño del producto», quien aprueba las decisiones, no cambia.

Aprobado por el dueño del producto desde el 2026-12-02. El estado de cada parte está en la sección 8. Reemplaza las decisiones de D43 a D96 que lo contradicen, sobre todo las del teléfono obligatorio y global, la identidad global, las cuentas de empleados, las invitaciones, la recuperación y lo que el dueño ve de las credenciales (sección 7.5).

**Decisiones.**

- **Identificador (D97).** El correo electrónico verificado es el identificador de inicio de sesión. La contraseña la establece el usuario.
- **Cuentas por empresa (D97).** Las cuentas y las credenciales son propias de cada empresa. El correo es único dentro de cada empresa y puede repetirse en empresas distintas.
- **Acceso central (D98).** Todo el acceso usa la página central, con código de empresa, correo y contraseña. El código identifica el contexto de la cuenta, pero no concede acceso por sí solo. El subdominio no se usa para autenticar al personal.
- **Sin nombre de usuario (D99).** No hace falta un nombre de usuario separado para iniciar sesión. Si se conserva como alias visible, no sustituye al correo.
- **Alta (D100).** El Administrador de la empresa (y, para empleados comunes y perfiles de clientes, el Administrador de tienda: D113, D120) puede crear cuentas de trabajadores y perfiles de cliente dentro de su empresa. La persona recibe un enlace de activación y establece su contraseña; el administrador nunca la ve ni la elige.
- **Restablecimiento (D101).** El Administrador de la empresa, o el Administrador de tienda para empleados comunes (D106, D120), puede iniciar un restablecimiento de contraseña para una cuenta de su empresa. Se envía al correo verificado un enlace de un solo uso y con vencimiento, y la persona elige la nueva contraseña. El administrador nunca ve la contraseña, el hash, el enlace ni el código.
- **Clientes desde el catálogo (D102).** Los clientes pueden crear su cuenta desde el catálogo durante la compra. La cuenta y el perfil de cliente quedan asociados a la empresa de esa tienda.
- **Datos que administra la empresa (D103).** El Administrador de la empresa puede ver y administrar los datos de cuentas y clientes de su empresa. No puede consultar credenciales ni acceder a datos de otras empresas.
- **Autorización (D104).** Los roles y permisos autorizan las operaciones de la API y el acceso a los datos de clientes; no son solo controles de navegación de la interfaz.

**Decisiones del 2026-12-02 sobre roles, MFA, Google y teléfono (D105 a D112).**

- **Roles y permisos (D105).** Su administración queda reservada al administrador de la empresa. Ya implementado para la clase `dueno` (D15); el nombre visible «Administrador» no.
- **Administrador de tienda (D106).** El administrador puede delegar tareas con un rol explícito de administrador de tienda, que dentro de su empresa puede crear, editar y desactivar cuentas de trabajadores; iniciar el restablecimiento de sus contraseñas sin verlas ni elegirlas; y crear o actualizar perfiles de clientes. El administrador de la empresa asigna y revoca este rol. Los demás roles no reciben estos permisos por defecto.
- **Autorización en la API (D107).** Toda autorización se aplica en la API, en cada operación, con denegación por defecto. La interfaz no es el control de seguridad.
- **MFA (D108).** Las cuentas administrativas deben usar autenticación multifactor.
- **Google (D109).** Método de inicio de sesión opcional, además del correo y la contraseña. La identidad de Google se vincula a una cuenta de empresa después de que la persona autentique esa cuenta, nunca solo porque coincida el correo, y usa el identificador estable `sub` de OpenID Connect. El administrador y el administrador de tienda usan MFA también al ingresar con Google. **Implementada y probada en una base desechable, sin configurar ni probar con Google real y con su migración sin aplicar (sección 8.28).**
- **Teléfono (D110).** No se usa para iniciar sesión ni como identificador global entre empresas. Puede conservarse como dato de contacto del perfil de cliente dentro de cada empresa y solicitarse en el pedido cuando una entrega lo necesite. No es requisito universal para crear una cuenta.
- **Formato del teléfono (D111).** En Colombia, el formulario puede sugerir `+57`, admitir otros países y guardar el teléfono normalizado. Solo se verifica si se usa para códigos o comunicaciones que requieran confirmar el número.
- **Auditoría 28a (D112).** No se ejecutará para preparar fusiones entre cuentas. Limpiar teléfonos de contacto, si se necesita, se hace dentro de cada empresa y con un propósito definido, sin reutilizar la copia de auditoría anterior.

**Decisiones del 2026-12-02 que precisan las anteriores (D113 a D118).**

- **Administrador de tienda (D113).** Gestiona cuentas de trabajadores y perfiles de clientes de su empresa con permisos específicos. No administra ni asigna roles, que siguen reservados al Administrador de la empresa: al crear una cuenta de trabajador puede usar el rol predeterminado limitado, pero no elegir ni cambiar roles.
- **MFA administrativo (D114).** El Administrador de la empresa y el Administrador de tienda pasan MFA antes de acceder al panel. Se prefieren las passkeys y se ofrece TOTP como alternativa. Se entregan códigos de recuperación de un solo uso y se define un proceso seguro para recuperar el acceso si se pierde el segundo factor. Nadie puede desactivar sin verificación el MFA de otro usuario.
- **Teléfonos heredados (D115).** No se ejecuta la auditoría 28a ni se fusionan cuentas por coincidencias de teléfono. Los teléfonos se conservan como datos de contacto separados por empresa. No se asigna `+57` automáticamente: se normalizan solo después de que la persona o la empresa confirme el país.
- **Primer Administrador (D116).** Su invitación ligada al teléfono (D17) se sustituye por un enlace al correo verificado, aleatorio, de un solo uso, que se invalida al aceptarse o al vencer, con la vigencia de 24 horas ya aprobada (D85).
- **Cambio del correo de acceso (D117).** Exige reautenticación, verificación del correo nuevo y aviso al correo anterior. Hasta completar la verificación, el correo vigente sigue siendo el identificador; si la verificación falla o vence, no cambia. HU-23 queda retirada en lo que respecta al teléfono como identificador de acceso.
- **Nombre visible del rol (D118).** «Administrador» reemplaza a «Dueño» en la interfaz y en la documentación vigente, distinguiendo «Administrador de la empresa» de «Administrador de tienda». Las claves internas no cambian.

**Recomendaciones aceptadas el 2026-12-02 (D119 a D126).**

- **Rol «Empleado» (D119).** Rol predeterminado limitado, con solo las funciones básicas. El Administrador de la empresa asigna después cualquier rol más específico; el Administrador de tienda no asigna roles ni permisos.
- **Alcance del Administrador de tienda (D120).** Gestiona solo cuentas de empleados comunes de su empresa, no de clientes, desarrolladores ni otros administradores. Sus permisos de cuentas y de perfiles de clientes están separados y no reutilizan `usuarios.gestionar` si este permite administrar roles. La API verifica el permiso y la empresa propietaria del dato en cada solicitud.
- **Recuperación del MFA (D121).** Primero con otra passkey registrada o un código de recuperación de un solo uso; si se perdieron todos los factores, interviene el soporte central con verificación de identidad y registro del caso. El Administrador de tienda no desactiva el MFA de nadie, y el Administrador de la empresa solo mediante ese procedimiento de verificación.
- **Primer Administrador (D122).** La invitación va al correo proporcionado al crear la empresa; la persona demuestra controlarlo al aceptar el enlace, configura su contraseña y su MFA, y la cuenta se activa después. Enlace aleatorio, de un solo uso y de 24 horas.
- **Correo de otra persona (D123).** Cada usuario cambia su propio correo tras reautenticarse y verificar el nuevo. Un administrador puede iniciar un restablecimiento o reenviar una invitación, pero no sustituir el correo de acceso de otra persona; un correo mal digitado se corrige revocando la invitación y enviando otra. El correo vigente permanece hasta confirmar el nuevo.
- **Vigencias (D124).** Restablecimiento: una hora, de un solo uso, invalidado al usarse o vencer. Invitaciones de alta: las 24 horas aprobadas. Verificación de un cambio de correo: de un solo uso y con vencimiento, con el valor pendiente.
- **Teléfonos heredados (D125).** No se infiere el país por la longitud ni se agrega `+57` automáticamente. Al actualizar un teléfono de contacto, la persona selecciona el país y confirma el número; se guardan el país, el número normalizado y la fecha de confirmación. El teléfono es contacto de cada empresa y no identifica ni fusiona cuentas.
- **Terminología (D126).** «Administrador de la empresa» y «Administrador de tienda» distinguen los dos roles; las claves técnicas como `dueno` no cambian.

**Recomendaciones aceptadas el 2026-12-02 (D127 a D144).**

- **Administrador de tienda (D127).** Clase técnica `empleado`, con permisos separados para cuentas de empleados comunes y para perfiles de clientes de su empresa; no administra ni asigna roles ni gestiona clientes, desarrolladores u otros administradores. La API valida permisos y empresa en cada solicitud.
- **Rol «Empleado» (D128).** Su propio perfil y las funciones operativas que le asigne el Administrador de la empresa; por defecto, sin acceso a cuentas, roles, datos financieros ni datos de clientes.
- **Recuperación del MFA (D129).** Procedimiento de D86: otra passkey, un código de recuperación o una sesión activa con reautenticación; sin factores, revisión manual del soporte central con verificación de identidad y registro de quién atendió, el método, el resultado y la fecha, sin pedir documento de identidad como rutina. Al recuperar se revocan el factor perdido y las sesiones, y se configura un factor nuevo.
- **Cambio de correo (D130).** Enlace de verificación de una hora y de un solo uso; una nueva solicitud invalida el anterior; el correo vigente no cambia hasta verificar el nuevo.
- **Invitaciones (D131).** Primer Administrador, 24 horas; demás empleados, 72 horas (D83). Las 24 horas no se extienden a todas las invitaciones.
- **País de teléfonos heredados (D132).** Solo la persona titular lo confirma; la empresa puede sugerirlo o precargarlo. Se registran país, número normalizado, fecha y origen de la confirmación.
- **Código de empresa (D133).** Público, corto, único, legible y estable, distinto del identificador interno; por ejemplo `super-toys`. No es secreto ni sustituye la contraseña. Se pueden reutilizar empresas recientes sin omitir la autenticación ni la validación de la membresía.
- **Migración (D134).** la fase 28 se replanifica para el modelo de cuentas por empresa. No se ejecuta 28a ni se migra a identidades globales. Compras, membresías e historial siguen ligados a su empresa. Las cuentas con correo conocido usan verificación y activación; las que no tienen correo se resuelven con una sesión válida o mediante revisión central, sin inferir identidad por teléfono. El proceso técnico lo define D147 y está implementado en la entrega 9 (sección 8.27).
- **Pérdida del correo (D135).** Con una sesión y un factor válidos, la persona cambia el correo con reautenticación y verificación; sin correo ni factores, revisión manual central de D86. El Administrador de tienda no cambia el identificador. Se avisa al correo anterior cuando sea posible y se revocan las sesiones tras una recuperación de alto riesgo.
- **Varias empresas en el navegador (D136).** Sesiones independientes por empresa, contexto separado por pestaña y validación de la membresía en cada solicitud, sin estado compartido que cambie la empresa de otras pestañas.
- **Registros de clientes (D137).** Sin vinculación automática por teléfono o correo guardado: la persona inicia sesión en la cuenta de esa empresa y confirma que reclama el perfil. Con solo un teléfono no verificado o con una colisión, el registro queda sin vincular hasta una revisión. No se fusionan historiales.
- **Aceptaciones (D138).** Términos y aviso de tratamiento de datos antes de activar la cuenta o completar el registro de compra; nombre confirmado cuando corresponda. La autorización de promociones es independiente, opcional, desmarcada por defecto y no condiciona la compra. Se registran versión, fecha, empresa y finalidad.
- **Sexta sesión (D139).** Se rechaza y se indica cómo cerrar una existente; solo metadatos mínimos, sin huellas persistentes del dispositivo.
- **Textos legales (D140).** Revisión jurídica para Colombia antes de producción; la autorización de promociones identifica finalidades y canales y conserva evidencia de aceptación y retiro. Ningún texto se da por definitivo.
- **Canales de promociones (D141).** Correo al principio; WhatsApp o SMS solo con autorización separada por canal y empresa, retirable sin cerrar la cuenta ni impedir compras.
- **Límites (D142).** Separados por cuenta, IP y operación, con demoras progresivas, sin revelar si el correo está registrado y sin bloqueos largos basados solo en IP. Umbrales numéricos pendientes de métricas reales.
- **Código de resultado (D143).** 10 minutos, un solo uso, asociado a la tienda y al pedido; al vencer se emite otro sin duplicar el pedido.
- **País y proveedores (D144).** Colombia como alcance inicial; proveedor de correo transaccional con gestión de entregabilidad, rebotes y notificaciones de seguridad; SMS sin proveedor mientras el teléfono no sea método de acceso ni de recuperación.

**Resolución de los pendientes de decisión (D145 a D150).**

- **Invitación y activación (D145).** La invitación es el enlace de activación: 24 horas para el primer Administrador y 72 horas para los empleados. Al aceptarla se verifica el correo y se configuran la contraseña y, si corresponde, el MFA; la cuenta no se activa antes.
- **Código de empresa (D146).** De 3 a 40 caracteres ASCII en minúsculas, letras, números y guiones, que empieza y termina en letra o número; único, estable, no secreto, no es factor de autenticación ni el ID interno. Puede nacer con el mismo valor que el subdominio, pero son campos separados; un código retirado no se reutiliza.
- **Migración (D147).** Plan reversible por etapas, por empresa, sin 28a, sin identidades globales y sin fusiones (sección 6). Implementada y probada en una base desechable; no se ha ejecutado en ningún entorno (sección 8.27).
- **Cuentas administrativas (D148).** Solo el Administrador de la empresa y el Administrador de tienda. El desarrollador de plataforma está en un ámbito separado y el soporte central es una función operativa restringida, sin acceso por defecto a datos comerciales.
- **Límites (D149).** D80 sigue vigente como límite inicial; D142 añade límites por IP y operación, que se calibran con métricas.
- **Textos legales (D150).** La revisión jurídica para Colombia es requisito de producción; no se redactan ni se declaran definitivos aquí.

**Propuestas aprobadas después (D151 a D153).**

- **Reclamo de perfiles de cliente (D151).** Crear un perfil de cliente desde la empresa no crea cuenta ni envía invitación. La persona lo reclama al iniciar sesión o registrarse, confirmando expresamente el reclamo y demostrando control de un contacto ya registrado y verificable en el perfil, por ejemplo con un código de un solo uso enviado al correo registrado. La coincidencia de datos no basta; si el contacto no estaba verificado, no puede verificarse o hay un conflicto, los registros siguen separados y el caso pasa a revisión.
- **MFA de desarrolladores (D152).** La clase `desarrollador` pasa MFA antes de entrar al panel, sin convertirse en administradora de empresa (D148).
- **Código inicial (D153).** El subdominio actual es el código inicial solo si cumple D146 y no está reservado por D21; si no, un operador asigna uno válido, único y estable. Los nombres reservados de D21 también valen para el código, que sigue siendo público, no secreto y sin conceder acceso.

**Decisiones aprobadas registradas después (D154 a D253 y D284 a D295).**

- **Perfiles de clientes inactivos (D154).** Desactivar un perfil conserva el perfil y su historial de pedidos y no borra datos. La cuenta de acceso sigue funcionando, pero no puede comprar con ese perfil mientras esté inactivo. El Administrador de la empresa puede reactivarlo. El teléfono de contacto de un perfil inactivo puede usarse en otro perfil; el teléfono no identifica ni vincula cuentas. El reclamo de perfiles sigue D151.
- **Encargada y `clientes.gestionar` (D155).** El permiso no es predeterminado del rol Encargada; el Administrador de la empresa puede asignárselo explícitamente en su empresa. Sigue limitado a la empresa y se valida en la API.
- **Desarrollador y credenciales (D156).** El desarrollador no establece contraseñas ni sustituye el correo de acceso de cuentas empresariales. La recuperación usa los flujos aprobados o, sin factores disponibles, el soporte central (D129, D135). La clase `desarrollador` mantiene el MFA de D152 y no obtiene acceso comercial por defecto.
- **Reactivación de perfiles (D157).** Solo el Administrador de la empresa reactiva un perfil de cliente. Desactivarlo sigue disponible para quien tenga `clientes.gestionar`. La API verifica el permiso, la clase de quien actúa y que el perfil sea de la empresa de la sesión.
- **Pedidos e historial con el perfil inactivo (D158).** Un perfil inactivo no sirve para crear pedidos nuevos. Desactivarlo no cancela ni modifica pedidos existentes, tampoco los pendientes. La persona que conserva acceso a la cuenta puede consultar el historial de pedidos de ese perfil aunque esté inactivo.
- **Auditoría del estado de los perfiles (D159).** Se registra quién desactivó o reactivó cada perfil y cuándo, sin credenciales ni datos innecesarios.
- **Marca de flujos heredados (D160).** `@FlujoHeredado` es una marca documental, no un control de acceso. D156 no se da por implementada mientras el desarrollador pueda usar esos flujos. La entrega 7 retira esa capacidad con controles efectivos en la API cuando existan los flujos de reemplazo; mientras tanto no se crea ningún mecanismo alternativo de credenciales.
- **Enlace heredado de HU-12 (D161).** La entrega 8 retiró el enlace automático por teléfono del registro heredado y el registro nuevo tampoco vincula. El reclamo de D151 lo sustituye: vincula solo con confirmación expresa y prueba de control del correo de contacto (D164, sección 8.8).
- **Historia de migraciones (D162).** `20270107120000_roles_administrador_tienda` y `20270108120000_permiso_clientes_gestionar` se conservan intactas. Antes de desplegar se comprueba el historial de migraciones de cada entorno; si alguno aplicó la versión editada de la primera, el despliegue se detiene hasta acordar su reconciliación (sección 8.1).
- **Cookie por empresa y contexto por pestaña (D163).** En el origen central cada empresa tiene su propia cookie de sesión, cuyo nombre incluye el código público de la empresa. Cada pestaña guarda solo ese código en `sessionStorage` y lo envía en un encabezado para elegir cuál de sus cookies usa. El encabezado no autoriza: la API valida la sesión, la cuenta, la membresía, la empresa y los permisos en cada solicitud. Límite: una sesión por empresa en cada navegador. Precisa D50 y D136 (sección 3.3).
- **Contacto verificable del perfil de cliente (D164).** El perfil puede guardar un correo de contacto opcional, separado del correo de acceso. Un correo ingresado por la empresa no cuenta como verificado hasta que la persona demuestre control mediante un código de un solo uso. Un perfil sin contacto verificable no se puede reclamar automáticamente. Precisa D137, D144 y D151.
- **Revisión de reclamos conflictivos (D165).** Los casos no resolubles automáticamente se mantienen separados y pasan al soporte central de seguridad. Se registran responsable, evidencia revisada, decisión y fecha. Si se pretende volver a vincular cuentas con historiales distintos, se exige una segunda aprobación interna, de acuerdo con D96. La empresa no decide y el sistema no fusiona perfiles ni historiales automáticamente. Precisa D137, D148 y D151 y retoma la segunda aprobación de D96.
- **Alcance de la autorización de promociones (D166).** La autorización es opcional y corresponde a la persona como cliente de una empresa y un perfil específicos. Es independiente de los términos necesarios para comprar, se puede retirar y no se concede por ser empleado, registrarse o comprar. Precisa D79, D138 y D141.
- **Teléfono duplicado (D167).** El alta o la actualización de un perfil de cliente con un teléfono en uso se rechaza con una respuesta genérica que no revela la identidad ni los datos del otro perfil. El detalle queda disponible solo en registros internos autorizados. Precisa D110, D137 y D154.
- **Registro pendiente repetido (D168).** Una solicitud no verificada no puede cambiar la contraseña ni sustituir datos de acceso. Se mantiene como máximo un registro pendiente por empresa y correo normalizado, la respuesta es genérica y el reenvío del código está limitado. La persona fija o cambia la contraseña solo después de demostrar control del correo. Precisa D102, D138 y D142.
- **Dominio central disponible (D169).** Con el dominio central configurado, toda compra usa ese flujo. Si el flujo central no está disponible o falta una dependencia requerida, la compra falla de forma cerrada y se explica que se debe intentar después. No se vuelve a HU-12 ni a una compra local. Precisa D58, D102 y D161.
- **Soporte central restringido (D170).** La revisión de los reclamos conflictivos corresponde a una función central de seguridad, separada de las empresas y del desarrollador. Solo accede a los reclamos y a los datos mínimos para resolverlos; no obtiene acceso general a pedidos ni a datos comerciales. Precisa D148 y D165.
- **Separación de revisiones (D171).** Una persona revisa el caso y, cuando la vinculación implica historiales distintos, otra persona debe aprobarla. No puede aprobar quien hizo la revisión inicial. Precisa D96 y D165.
- **Evidencia de los reclamos (D172).** Se prioriza demostrar control del contacto verificable que ya constaba en el perfil. Sin evidencia suficiente, el caso permanece pendiente y los perfiles siguen separados. No se solicitan documentos de identidad como requisito rutinario. Precisa D86, D151 y D165.
- **Minimización de los rechazos telefónicos (D173).** El registro interno no conserva el teléfono completo. Usa un HMAC con clave para correlacionar eventos sin revelar el número, con la empresa y la versión de la clave. El periodo de retención queda pendiente y debe definirse antes de producción. Precisa D167.
- **Un perfil por cuenta (D174).** Una cuenta de cliente solo puede tener un perfil por empresa. Si ya tiene uno, se rechaza cualquier reclamo ordinario de otro: la cuenta conserva su perfil, el otro sigue separado y sin vincular, y ni pedidos ni historiales cambian o se fusionan. El flujo ordinario de reclamos no puede separar un perfil de su cuenta. Un vínculo actual equivocado se corrige solo con una operación excepcional del soporte central, aparte del reclamo, que registra evidencia, responsable, motivo y fecha; si implica cuentas con historiales distintos, exige la segunda aprobación de D96. La empresa no puede ordenar ni ejecutar esa corrección. Precisa D96, D151, D165 y D171.
- **Revinculación solo por soporte (D175).** Un perfil separado solo puede volver a vincularse mediante el soporte central; nunca por el reclamo normal ni por la empresa. Precisa D151, D165 y D174.
- **Perfil con pedidos (D176).** Toda revinculación de un perfil que tenga pedidos requiere la aprobación de una segunda persona, distinta de quien propone la corrección. Precisa D96, D171 y D174.
- **Separación a solicitud de la cuenta vinculada (D177).** Para separar un vínculo sin transferir el perfil, la cuenta actualmente vinculada debe solicitarlo explícitamente, reautenticarse y confirmar la solicitud usando su correo de acceso verificado. El soporte ejecuta la separación y, si el perfil tiene pedidos, se requiere una segunda aprobación. Esto no otorga el perfil a otra cuenta ni mueve pedidos. Sin esa confirmación, el vínculo no cambia. Precisa D172 y D174.
- **Cambios del contacto del perfil (D178).** Se registra de forma inmutable quién cambió el correo de contacto y cuándo, sin exponer el correo completo al soporte. Un cambio del contacto durante un reclamo invalida el código pendiente y requiere revisión del soporte; no produce una vinculación automática. Precisa D151, D164, D165 y D172.
- **Retiro de una solicitud (D179).** La persona puede retirar una solicitud de separación mientras siga pendiente. Se reautentica como en D182, sin un código adicional al correo (D183). Una operación ya ejecutada no se cancela; cualquier cambio posterior requiere una nueva corrección por soporte. Precisa D177.
- **Notificaciones (D180).** Al separar o revincular un perfil, se notifica al correo de acceso verificado de la cuenta afectada y, cuando corresponda, al de la cuenta que lo recibe. También se avisa a la cuenta que recibe un perfil con pedidos en su primer vínculo por el soporte (D184), y la entrega es al menos una vez (D185). El aviso no incluye detalles de pedidos. Precisa D175 y D177.
- **Cambios previos del contacto (D181).** Si el correo de contacto del perfil cambió desde que se creó el perfil, el reclamo requiere revisión de soporte y no puede completarse por el flujo automático. Precisa D151, D164 y D178.
- **Reautenticación reforzada (D182).** Para separar un perfil, la cuenta vinculada debe reautenticarse con contraseña y confirmar con el código al correo de acceso verificado; si la cuenta tiene MFA, también debe presentar un factor vigente. Precisa D177.
- **Retiro de una solicitud pendiente (D183).** La cuenta que la inició puede retirarla mientras esté pendiente, con la reautenticación de D182. No requiere un código adicional al correo porque el vínculo no cambia. Una corrección ya ejecutada no se puede retirar; requiere un nuevo caso. Precisa D179 y D182.
- **Aviso de primer vínculo con pedidos (D184).** Cuando el soporte complete el primer vínculo de un perfil que tiene pedidos, se envía un aviso al correo de acceso verificado de la cuenta que recibe el perfil. No incluye datos de pedidos. Precisa D176 y D180.
- **Entrega de notificaciones (D185).** El envío mediante outbox se trata como entrega al menos una vez, con un identificador estable por aviso e idempotencia del proveedor cuando exista. Un duplicado de correo puede ocurrir; nunca debe repetir la corrección del vínculo. Precisa D180.
- **Límites de personas y reintentos de correo (D186).** D80 limita los fallos de verificación de personas. No determina la cantidad de reintentos de entrega del correo: son contadores y políticas separados. Precisa D80, D142 y D185.
- **Calendario de reintentos (D187).** Los avisos usan reintentos finitos con espera progresiva y variación aleatoria. Los valores iniciales son 60, 300, 900, 3600 y 21600 segundos; se respeta `Retry-After` del proveedor si es mayor. Son valores operativos ajustables con métricas, no una retención ni una regla legal. Precisa D142 y D185.
- **Reenvío por el soporte (D188).** Al agotar los reintentos automáticos, el aviso queda recuperable por el soporte, con registro de quién solicitó el reenvío y cuándo. Reenviar un aviso no repite la operación de negocio. Cada reenvío abre una generación de entrega con su propia clave de idempotencia, ligada al mismo aviso. Precisa D180 y D185.
- **Calendario de entrega (D189).** Como máximo cinco esperas automáticas, con los tiempos iniciales de D187. No se permiten calendarios de hasta diez esperas de 24 horas. La configuración puede ajustarse con métricas, dentro de los límites de D187. Precisa D187.
- **Permiso para reenviar (D190).** Reenviar avisos de vínculo exige un permiso de operador específico, separado del permiso general para revisar casos. Precisa D170 y D188.
- **Reenvío manual limitado (D191).** Hasta tres reenvíos manuales por aviso en una ventana móvil de 24 horas, con al menos 15 minutos entre reenvíos. Se registra quién y cuándo solicitó cada intento. Precisa D188.
- **Destinatario verificado (D192).** Se reenvía únicamente al correo de acceso verificado de la cuenta destinataria. El soporte no puede escribir ni sustituir la dirección. Si no hay correo verificado, el aviso permanece bloqueado y visible hasta que exista uno. Precisa D180 y D188.
- **Variación de espera (D193).** Se añade una variación aleatoria de hasta 20 % a cada espera de D187, que solo puede alargar el tiempo. Se respeta `Retry-After` cuando sea mayor. Precisa D187.
- **Auditoría de reenvíos rechazados (D194).** Un reenvío rechazado no consume el límite de reenvíos aceptados ni se cuenta como uno. Los rechazos relevantes para seguridad se registran en una auditoría limitada: operador, aviso, fecha y motivo. No se registran direcciones de correo, códigos, factores ni secretos. Estos registros se limitan para que solicitudes repetidas no saturen la auditoría. Precisa D191.
- **Separación del permiso de reenvío (D195).** `plataforma.avisos_vinculo.reenviar` permanece separado de los permisos de administración de empresas. Se conservan las comprobaciones de MFA, segundo factor y límites de reenvío. Ningún permiso se concede ni se combina automáticamente. Precisa D170 y D190.
- **Alcance de `Retry-After` (D196).** Se respeta el tiempo indicado por un `Retry-After` válido y nunca se reintenta antes de ese plazo. El límite de D189 aplica al calendario local, no al plazo que pide el proveedor. Si `Retry-After` supera el máximo aprobado para reintentos automáticos, el aviso queda pendiente y señalado para revisión operativa, sin acortar la espera. El valor de ese máximo no está aprobado. Precisa D187, D189 y D193. *Nota de alcance: D198 aprobó después 24 horas.*
- **Detalle de la auditoría de rechazos (D197).** Los reenvíos rechazados relevantes para seguridad se registran con códigos fijos, solo con operador, aviso, fecha y código de motivo. No se guardan texto libre, correos, códigos de verificación, factores ni secretos. El registro tiene límites para que los rechazos no saturen la auditoría, y un rechazo no consume el límite de reenvíos aceptados. La retención queda pendiente de revisión jurídica. Precisa D194.
- **Umbral y alcance del plazo del proveedor (D198).** El máximo inicial para la programación automática es de 24 horas. Nunca se reintenta antes del plazo válido que indique el proveedor. Si el plazo supera 24 horas, el aviso pasa a revisión operativa, sin acortar el plazo ni reintentar antes: las 24 horas son un umbral para revisión, no un permiso para ignorarlo. El mismo plazo bloquea los reenvíos manuales. La fecha límite se guarda en la base y sobrevive al último intento automático y a los reinicios. El calendario de D189 y su variación no cambian. Precisa D189, D191, D193 y D196.
- **Contador de rechazos suprimidos (D199).** Se conservan los topes de la auditoría de rechazos: un registro por operador, aviso y código cada 15 minutos, y 20 por operador y código en 24 horas. Al alcanzar un tope no se guardan eventos, datos sensibles ni texto libre: solo aumenta un contador agregado por motivo y ventana de tiempo, sin correos, códigos, factores ni secretos, y con un número acotado de filas. Los rechazos siguen fuera de la cuota de reenvíos aceptados y la retención queda pendiente de revisión jurídica. Precisa D194 y D197.
- **Plazo compartido del proveedor (D200).** La fecha de reanudación de un `Retry-After` válido se guarda en el ámbito real que limita el proveedor (cuenta, credencial o instancia), y la respetan todos los avisos que usan ese ámbito. Se actualiza de forma atómica ante respuestas concurrentes y nunca se acorta. Se conserva D198: hasta 24 horas se programa solo, por encima queda en revisión operativa, y el reenvío manual tampoco se adelanta. Precisa D196 y D198.
- **Resultado incierto de un envío (D201).** El intento se registra de forma durable antes de llamar al proveedor, con una clave de idempotencia estable si el proveedor la admite. Si no se puede guardar la respuesta, el intento queda con resultado incierto y no se reintenta solo. Si el proveedor permite consultar el resultado, se reconcilia sin duplicar el correo; si no, el aviso queda en revisión operativa con la incertidumbre a la vista, y reenviarlo exige una acción explícita y auditada del soporte. Precisa D185, D187 y D188.
- **Vista general de avisos en revisión (D202).** El soporte encuentra en una sola vista todos los avisos en revisión, además de verlos en cada caso, con el motivo, la fecha límite aplicable y el estado del último intento, sin datos de contacto completos. Usa los permisos existentes del soporte, las acciones que cambian el estado se registran, y ningún permiso se concede automáticamente ni se combina con los de administración de empresas. Precisa D190, D195 y D198.
- **Cierre de un aviso incierto (D203).** El soporte puede cerrar sin reenviarlo un aviso con resultado incierto. Solo dice «entrega confirmada» si hay evidencia verificable del proveedor; sin ella dice «cerrado sin reenvío; entrega no confirmada» y nunca afirma que llegó. Exige motivo y guarda de forma inmutable quién, cuándo y la evidencia mínima, sin datos sensibles. No cambia el vínculo, el perfil, la cuenta ni los pedidos. Precisa D188, D201 y D202.
- **Reanudación conjunta de una cola (D204).** Cuando un plazo del proveedor de más de 24 horas deja avisos en revisión, el soporte reanuda en conjunto la cola del ámbito afectado al confirmar que el proveedor volvió a funcionar, sin ir aviso por aviso. Nunca se envía antes del `Retry-After` y la cola sale poco a poco, con la capacidad configurada. Se registra quién, cuándo, el ámbito, el motivo y cuántos avisos. Exige un permiso de operador propio, que no se concede ni se combina con los de empresas, con MFA y segundo factor. Precisa D170, D195, D198 y D200.
- **Alcance de la pausa compartida (D205).** Todos los correos que usan la misma cuenta, credencial o instancia del proveedor respetan la pausa: avisos, invitaciones, restablecimientos y códigos. La comprobación está en el servicio común de correo y cada ámbito es independiente. No se envía nada vencido: los enlaces y códigos conservan su vencimiento y, si hace falta, se piden de nuevo con los límites existentes. Precisa D80, D131, D196 y D200.
- **Permiso para cerrar avisos inciertos (D206).** Cerrar un aviso incierto sin reenviarlo exige el permiso de operador `plataforma.avisos_vinculo.cerrar`, distinto del de reenviar y separado de los de administración de empresas. No se concede automáticamente, conserva MFA y segundo factor, y respeta D203: sin confirmación verificable del proveedor solo cabe «cerrado sin reenvío; entrega no confirmada». Los cierres aceptados quedan en auditoría inmutable. Precisa D190, D195 y D203.
- **Respuesta durante la pausa (D207).** Mientras el proveedor está en pausa, pedir invitaciones, restablecimientos y códigos responde `503` con `Retry-After`, igual al plazo real de reanudación. El estado y el cuerpo son los mismos exista o no la cuenta. No se crea nada ni se gastan los límites propios de esas operaciones, y la limitación general de tráfico sigue vigente y es independiente. Precisa D57 y D205.
- **Confirmación del cambio de correo durante la pausa (D208).** Con el proveedor en pausa no se cambia el correo ni se consume el enlace: responde `503` con `Retry-After`, sin revelar datos de la cuenta. El enlace conserva su hora de vigencia, sin prórroga; si vence durante la pausa, la persona empieza de nuevo el cambio. Precisa D117, D130 y D205.
- **Auditoría de cierres y reanudaciones rechazados (D209).** Los intentos relevantes rechazados de cerrar avisos o reanudar colas se registran con códigos fijos, sin texto libre, nombres, direcciones, correos, enlaces, códigos ni factores. Tienen límites propios, que son configuración operativa y no heredan los de D197 y D199, y lo suprimido se cuenta de forma agregada. La retención queda pendiente de revisión jurídica. Precisa D197, D199, D203 y D204.
- **Límite compartido por operación sensible (D210).** Cada operación sensible tiene su propio límite de solicitudes por IP, guardado en PostgreSQL y compartido entre las instancias de la api, sin servicios externos nuevos. El límite general en memoria se conserva. Los valores de producción son configuración obligatoria, pendiente de calibrar con métricas. Si el almacén no responde, la operación responde 503. Precisa D57, D80 y D207.
- **Alerta por auditoría no registrada (D211).** Si no se puede registrar el rechazo de una acción del soporte, la api emite una alerta estructurada sin datos personales, correos, códigos ni factores. No se afirma que haya auditoría duradera fuera de PostgreSQL mientras no exista un destino externo configurado y probado. Precisa D197 y D209.
- **Métricas de la auditoría (D212).** Los eventos aceptados, rechazados y suprimidos se cuentan de forma agregada, sin datos sensibles, para calibrar los topes. Los valores iniciales se conservan y no se consideran calibrados. Precisa D199 y D209.
- **Sin purga de auditoría antes de la política de retención (D213).** No se implementa ninguna purga de auditoría ni se proponen plazos hasta que haya una política de retención con revisión jurídica aprobada, que es requisito de producción. Precisa D173, D197, D199 y D209.
- **Copia antes de migrar (D214).** Un entorno con datos reales exige una copia restaurable y probada antes de migrar. Las bases locales con datos ficticios o de migraciones no la necesitan. La revisión de D162 y `npm run db:roles` después de `npm run db:deploy` valen para todos. Precisa D147 y D162.
- **Límite por cuenta o identificador (D215).** Las operaciones sensibles tienen, además del límite por IP, otro independiente por cuenta, operador o identificador normalizado. Se deben cumplir los dos y nunca se usa una clave combinada. Las claves se guardan protegidas con un secreto propio, la respuesta no revela si la cuenta existe y los umbrales de producción son configuración obligatoria por calibrar. Precisa D80, D142 y D210.
- **IP solo desde proxies de confianza (D216).** La IP sale únicamente de la cadena de proxies configurados como confiables. En producción hay que indicar sus direcciones, o que no hay proxy: un número de saltos no basta. Precisa D57 y D210.
- **Límite general compartido (D217).** En producción el límite general se cuenta en PostgreSQL y se comparte entre las instancias. Conserva 1000 solicitudes por minuto, pendiente de calibrar, y el desarrollo sigue en memoria. Si el almacén no responde, la api responde 503. Precisa D207 y D210.
- **Esperas finitas de PostgreSQL (D218).** Conectarse, esperar una conexión libre y contar un límite tienen un tiempo máximo, obligatorio en producción. No hay un corte global para las demás consultas. Precisa D57 y D210.
- **Interfaz para un destino externo de alertas (D219).** Las alertas de D211 se pueden entregar a un destino externo mediante una interfaz desacoplada. Sin un destino configurado la api lo dice al arrancar y no se afirma que la entrega sea duradera. Elegirlo es una tarea operativa. Precisa D211.
- **Vida y disponibilidad separadas (D220).** La api tiene una comprobación de vida, que no depende de PostgreSQL, y otra de disponibilidad, que verifica la base y el almacén de los límites. Solo la de vida puede decidir un reinicio. Sin sus dependencias, la api responde 503. Precisa D210 y D217.
- **Rotación de la clave de los límites (D221).** La clave que protege los contadores se rota con una activa y hasta tres anteriores. Durante el solapamiento se comprueban los contadores de todas y los intentos nuevos se registran con la activa. Una anterior se retira cuando vencen sus contadores; en producción la api no arranca si se retira antes. Precisa D215.
- **Tiempo máximo de las consultas (D222).** Cada consulta de la api tiene un tiempo máximo por operación, que PostgreSQL cancela, y una red que deja de responder cierra la conexión. No hay un corte global: una operación puede pedir más tiempo. Los valores son técnicos y obligatorios en producción. Precisa D218.
- **Sin navegador reconocido (D223).** No se crea una cookie ni otro dato del dispositivo que omita límites por IP, identificador o empresa: reconocer un navegador no sustituye la autenticación ni el MFA. D149 (cinco fallos por cuenta en 15 minutos) y D215 (límites independientes por IP e identificador, ambos exigidos) se mantienen. Rechaza la propuesta de la sección 8.23. Precisa D80, D149 y D215.
- **Los límites por empresa son de capacidad (D224).** Ningún contador compartido por empresa bloquea credenciales: el inicio de sesión, la reautenticación, la verificación de MFA y de códigos y el consumo de enlaces se limitan por cuenta, cuando se conoce, y por IP. Los límites por empresa quedan para la capacidad (registros, reclamos y emisión de enlaces), en contadores aparte. Precisa D142, D149 y D215.
- **Salida del titular (D225).** Completar un restablecimiento, con el enlace enviado al correo verificado y el MFA que exija la cuenta, quita solo el bloqueo por fallos de inicio de sesión de esa cuenta. Pedirlo no quita nada. No cambia los contadores por IP, los límites generales ni los del propio restablecimiento, y las respuestas siguen siendo genéricas. Precisa D80, D101 y D149.
- **Los códigos nuevos no reinician los fallos (D226).** Pedir un código invalida el anterior y gasta su límite de emisión, pero los fallos de verificación de la cuenta y de la IP siguen acumulándose en su ventana. Precisa D80 y D168.
- **Bloqueos repetidos medidos, sin cambiar los límites (D227).** D80, D149 y D215 se conservan y nada los omite. Los bloqueos por cinco fallos y los bloqueos repetidos de la misma cuenta se miden y generan alertas, con la cuenta protegida por el HMAC de los límites y sin guardar el correo. La salida del titular sigue siendo D225. Aceptar este riesgo temporal o adoptar otro factor alternativo es una decisión operativa **pendiente**, que hace falta antes de producción. Precisa D80, D149 y D225.
- **El registro se verifica con un enlace (D228).** El registro de clientes se verifica con un enlace aleatorio de un solo uso, ligado al propósito, la cuenta y la empresa, con vencimiento y guardando solo su hash, en lugar de un código de baja entropía. Emitir otro invalida el anterior sin reiniciar fallos ni límites. Se conservan los límites de emisión por IP, destinatario e identificador, y la respuesta genérica. Precisa D138, D168 y D226.
- **Capacidad de correo repartida (D229).** Unas pocas solicitudes no deben consumir la capacidad de una empresa: se limita por origen y por destinatario, la capacidad compartida se reparte con justicia y un límite global protege al proveedor y al sistema. Los valores son configuración operativa pendiente de calibrar. Precisa D142 y D224.
- **Detección de intentos repartidos (D230).** La api detecta y mide muchos identificadores desde una IP y muchos orígenes contra una empresa, con huellas HMAC o totales, sin correos ni direcciones IP en claro. Detectar no bloquea: no hay un bloqueo de autenticación por empresa. Las alertas usan la interfaz de D219. Precisa D219 y D224.
- **Vigencia del enlace de registro (D231).** El enlace de registro de clientes, aleatorio de 256 bits, de un solo uso y guardado como hash, vence a los 30 minutos. Emitir otro invalida el anterior y conserva los límites de emisión e intentos. No cambia la vigencia de invitaciones, restablecimientos ni otros enlaces. Precisa D228.
- **Un excedente por destinatario en 24 horas (D232).** Cuando se agota el cupo ordinario de una empresa, cada destinatario normalizado usa como máximo una emisión excedente en una ventana móvil de 24 horas, contada de forma atómica y con su correo protegido por HMAC. El excedente sigue sujeto a los límites por IP y al global por hora, y reutiliza las reglas por operación de D229. Precisa D229.
- **Protección del token en la URL (D233).** Los enlaces se envían solo por HTTPS, con un origen tomado de los dominios permitidos y nunca de un `Host` sin validar. El token no llega a `Referer`, registros, analítica ni recursos externos: la web usa `Referrer-Policy: no-referrer`, la página de confirmación no carga scripts ni recursos de terceros y la URL se limpia. Se conservan el uso único, el vencimiento, el hash y los límites de consumo de D228. Precisa D124 y D228.
- **Excedente por empresa, destinatario y operación (D234).** El cupo excedente de correos es independiente por empresa, destinatario y tipo de operación: un correo excedente por destinatario cada 24 horas para cada tipo (registro, restablecimiento y reclamo). Los contadores usan HMAC, no guardan el correo en claro y no sustituyen el límite global de correos. Por tanto, el destinatario puede recibir hasta tres correos excedentes al día por empresa, uno por cada tipo. Precisa D229 y D232.
- **Aceptación en el primer acceso central (D235).** Las cuentas heredadas aceptan los términos y el aviso de tratamiento vigentes en su primer acceso central, antes de crear la sesión central o permitir el acceso al panel. Se registran la empresa, la versión y la fecha. Si ya existe una aceptación de la versión vigente, no se pide otra vez. Los textos siguen sujetos a revisión jurídica (D140, D150). Precisa D138 y D147. Estado: implementada y probada en una base desechable (sección 8.27); **la revisión jurídica de los textos sigue pendiente**.
- **Reversión después de la aceptación (D236).** Revertir la migración de una empresa cancela las invitaciones pendientes y cierra esa migración. Quien ya aceptó conserva su correo verificado, la contraseña que estableció, sus aceptaciones, sus datos y su historial. El hash de la contraseña anterior no se guarda ni se restaura. Precisa D134 y D147. Estado: implementada en la entrega 9 y probada en una base desechable, sin ejecutar en ningún entorno (sección 8.27).
- **Cuentas sin correo, sesión ni factores (D237).** Antes de retirar el acceso por teléfono, las cuentas sin correo, sesión ni factores pasan a revisión central (D86, D121, D129, D135). Cada caso exige la revisión y la aprobación de dos personas autorizadas distintas, y registra responsables, evidencia, motivo, decisión y fecha. No se pide documento de identidad como requisito rutinario. La cuenta no obtiene acceso central hasta completar la revisión. La retención y la designación del equipo son tareas operativas. Precisa D86, D121, D129, D135 y D147. Estado: implementada en parte, sin probar ni desplegar: la revisión por dos personas solo admite cuentas con las pruebas de D284; para las demás no hay vía (D287, sección 8.30).
- **Correo sin verificar o sin control demostrable (D238).** La revisión central de D237 abarca también las cuentas cuyo correo está guardado pero no está verificado, o cuando no puede demostrarse que la persona lo controla. Rigen las mismas dos personas autorizadas distintas, y la identidad se comprueba conforme a D86, D121, D129 y D135, sin documento de identidad como medio rutinario. Se registran solo el método de comprobación, el resultado, el motivo necesario, las personas responsables y las fechas: nunca archivos de identidad, secretos, códigos ni evidencia personal en claro. Si se aprueba una dirección nueva, la persona debe demostrar que la controla antes de tener acceso central. El acceso central sigue bloqueado hasta completar la revisión y verificar el correo. El proceso no cambia ni fusiona perfiles, cuentas o historiales. Precisa D237. Estado: implementada en parte, sin probar ni desplegar, con el mismo límite de D237: sin las pruebas de D284 no hay vía (D287, sección 8.30).
- **Comprobación de identidad en recuperaciones centrales (D239).** El soporte central es un equipo de Almacenity, separado de los Administradores de las empresas, con permisos limitados y auditoría, sin acceso general a datos comerciales. Si existe una sesión activa o un factor previamente verificado, se intenta usar primero. Sin sesión ni factores, dos personas autorizadas y distintas del soporte central revisan y aprueban el caso con evidencia independiente que ya existía antes de la solicitud. Una llamada al teléfono heredado o la confirmación de un Administrador de la empresa son solo evidencia corroborativa: ni por separado ni juntas bastan para aprobar, porque el teléfono nunca se verificó y la empresa no puede decidir la recuperación. Como último recurso, y solo si es necesario, el soporte puede revisar presencialmente un documento de identidad: no se exige de forma rutinaria ni se conserva copia, y se registran únicamente el método y el resultado de la comprobación. Verificar un correo nuevo demuestra control de ese correo, pero no demuestra por sí solo la titularidad de la cuenta. Si la identidad no se puede comprobar con esos medios, la recuperación no se aprueba: la cuenta conserva el acceso heredado mientras exista, no se habilita su acceso central y no se retira el teléfono para esa cuenta hasta resolver el caso. La designación del equipo, los límites de acceso y la revisión jurídica de la retención son tareas operativas pendientes. Precisa D86, D121, D129, D135, D148, D237 y D238. Estado: implementada en parte, sin probar ni desplegar: existen los permisos, la auditoría y las dos aprobaciones, pero solo con las pruebas de D284. Ningún documento, llamada ni confirmación permite aprobar (D285, D287; sección 8.30). El equipo sigue sin designar. No autoriza retirar el inicio por teléfono antes de resolver estos casos.
- **Matriz de evidencia aprobada (D240).** No se aprueban recuperaciones con criterios improvisados caso por caso. La recuperación requiere una matriz de evidencia aprobada, con criterios distintos para empleados, Administradores de tienda, Administradores de la empresa y Administradores únicos. La evidencia admisible debe ser independiente, verificable y anterior a la solicitud. La llamada al teléfono heredado y la confirmación de la empresa solo corroboran y no bastan por sí solas. Dos personas autorizadas y distintas del soporte revisan y aprueban. Si no hay evidencia admisible, no se concede acceso central ni se retira el acceso heredado por teléfono hasta resolver el caso. El documento de identidad solo puede considerarse como recurso excepcional, sin guardar una copia, y no es un requisito rutinario. Precisa D237, D238 y D239. Estado: cumplida con la matriz que aprobaron D284 a D288, implementada, sin probar ni desplegar (sección 8.30). Las cuentas sin evidencia admisible conservan el acceso por teléfono (D287).
- **Contacto de recuperación y evidencia corroborativa (D241).** Un código enviado a un contacto de recuperación puede servir como vía de recuperación únicamente si ese contacto se registró y verificó antes de la solicitud y no es el mismo que se intenta cambiar. Para el Administrador único, ese contacto debe ser independiente de la empresa. P2, P4, P6 y P8 de la propuesta (documentos laborales, historial de asignación de rol, registros del responsable y registros públicos) son corroborativas: por sí solas no demuestran que quien solicita sea titular de la cuenta y no bastan para aprobar. Una cuenta heredada sin factor ni contacto de recuperación verificado previamente permanece bloqueada para el acceso central, y no se retira su acceso heredado por teléfono mientras no exista una vía alternativa aprobada y comprobable. La aprobación de dos personas de soporte no sustituye la evidencia. La matriz sigue siendo una propuesta pendiente de aprobación, y P1 a P8 no están aprobadas. La vía excepcional para cuentas sin factores ni contactos previos sigue pendiente, incluidas su evaluación de riesgos y su revisión jurídica. Precisa D239 y D240. Estado: implementada, sin probar ni desplegar (sección 8.30). La matriz se aprobó después con D284 y D285, y D287 resolvió que no hay vía excepcional.
- **Registro y uso del contacto de recuperación (D242).** En el alcance de D240 (empleados, Administradores de tienda, Administradores de la empresa y Administradores únicos), un código enviado a un contacto de recuperación puede ser evidencia suficiente para recuperar la cuenta si el contacto se registró y verificó antes de la solicitud y no es el que se intenta cambiar. El contacto se registra mientras la persona todavía tiene acceso a la cuenta, con reautenticación y verificación del contacto. Cambiarlo exige reautenticación y verificar el nuevo, y se notifica el cambio a los contactos pertinentes; un período de espera u otros factores quedan por decidir si no están en las decisiones existentes. El contacto del Administrador único debe ser independiente de la empresa. La recuperación sigue requiriendo la revisión y aprobación de dos personas autorizadas y distintas del soporte. Los registros laborales, las asignaciones de rol, las confirmaciones de la empresa y los registros públicos solo corroboran: no sustituyen el contacto verificado ni bastan por sí solos. Las cuentas heredadas sin factor ni contacto de recuperación verificado previamente siguen bloqueadas para el acceso central y conservan el acceso heredado por teléfono hasta que se apruebe otra vía, sin excepciones caso por caso. No incluye las cuentas de clientes ni la clase `desarrollador`, que siguen pendientes. Precisa D240 y D241. Estado: registro y cambio del contacto implementados con D245 y probados en una base desechable (sección 8.27); su uso para recuperar, implementado sin probar ni desplegar (sección 8.30). La matriz se aprobó con D284.
- **AAL2 como objetivo de las cuentas administrativas (D243).** Almacenity adopta AAL2 de NIST SP 800-63B como nivel objetivo para las cuentas del Administrador de la empresa, el Administrador de tienda y el Administrador único. No significa que ya lo cumpla: hay que evaluar e implementar todos los controles aplicables, no solo la recuperación. Recuperar una de esas cuentas requiere dos pruebas obtenidas por métodos distintos: el código al contacto de recuperación de D242 y un código de recuperación guardado, de un solo uso, que cumpla los requisitos aplicables de NIST. La aprobación de dos personas autorizadas y distintas del soporte es adicional y no reemplaza ninguna de las dos pruebas. No se da por hecho que los códigos actuales califiquen: antes de usarlos en este flujo se comprueba que cumplen los requisitos de NIST, incluidos entropía suficiente, almacenamiento seguro, uso único y reemplazo y aviso después de usarlos; si no califican, se corrigen antes de habilitar la recuperación AAL2. Así limita D242: en estas cuentas, el código al contacto es necesario, pero ya no basta. Las demás cuentas cubiertas por D240 conservan D242 tal como está. No incluye las cuentas de clientes ni la clase `desarrollador`. Siguen pendientes los tipos de contacto, el período de espera, los contactos que reciben avisos y el registro desde una sesión heredada. Precisa D240 y D242. Estado: los códigos guardados ya están corregidos (sección 8.27), con el tope de fallos seguidos de D244; la recuperación con dos pruebas está implementada, sin probar ni desplegar (sección 8.30), y AAL2 sigue sin evaluar.
- **Límite de fallos consecutivos de los códigos guardados (D244).** El conjunto de códigos de recuperación de cada cuenta admite como máximo 100 intentos fallidos consecutivos. Los fallos cuentan en conjunto para todos los códigos de esa cuenta; esperar 15 minutos o generar códigos nuevos no reinicia el contador. Al alcanzar 100 fallos se deshabilita únicamente el conjunto de códigos de recuperación: no se bloquea la cuenta ni se deshabilitan las passkeys, el TOTP u otros autenticadores. Un código válido reinicia el contador; un código utilizado se consume una sola vez y recibe su reemplazo como ya se diseñó. Generar un conjunto nuevo después de reautenticarse con otro factor válido reinicia el contador. Se conserva el límite vigente de cinco fallos por cuenta en 15 minutos como freno temporal, independiente del contador consecutivo. Un conjunto deshabilitado no se reactiva manualmente ni se eluden las pruebas exigidas por D243. Si la persona no conserva otro factor válido, su acceso central permanece bloqueado hasta que exista una vía aprobada que permita verificarla; esa vía sigue sin definir (*D287 lo resolvió después: no hay vía excepcional*). Precisa D243. Estado: implementada y probada en una base desechable; migración sin aplicar en ninguna base real (sección 8.27).
- **Correos de recuperación (D245).** El canal inicial de recuperación es un correo electrónico secundario, distinto del correo de acceso; no se implementan SMS ni otros canales hasta que haya una decisión y un proveedor configurado. Las cuentas administrativas admiten al menos dos direcciones de recuperación verificadas y pueden recibir avisos en al menos dos direcciones verificadas. Agregar o cambiar una dirección requiere sesión central, reautenticación y verificar la dirección; en las cuentas administrativas exige también MFA reciente, y una sesión heredada que solo se autenticó con teléfono no permite registrar ni cambiar estos contactos. Una dirección nueva o cambiada no puede usarse para recuperar la cuenta durante las 24 horas siguientes a su verificación, y la anterior sigue disponible hasta que la nueva pueda usarse, siempre que exista una anterior verificada. Al agregar o cambiar una dirección se avisa a las direcciones verificadas anteriores y a la nueva, sin códigos ni secretos. El contacto usado en una recuperación de D242 debe estar verificado, ser anterior a la solicitud y haber superado la espera; en las cuentas administrativas se aplican además el código guardado de D243 y las dos aprobaciones independientes del soporte. Los clientes y la clase `desarrollador` siguen fuera del alcance de D242 y D243. No significa que el sistema cumpla AAL2. Precisa D242 y D243. Estado: registro, verificación, cambio y espera implementados y probados en una base desechable; migración sin aplicar en ninguna base real; la recuperación que los usa, implementada sin probar (sección 8.30); la unicidad de las direcciones la fija D246 (sección 8.27).
- **Unicidad de las direcciones de recuperación (D246).** Dentro de una empresa, una dirección de recuperación solo puede pertenecer a una cuenta, y no puede coincidir con el correo de acceso de ninguna cuenta de esa misma empresa, incluida la cuenta que intenta registrarla. Se permiten coincidencias entre empresas: no se consulta ni se impone unicidad entre ellas. Si una dirección ya está en uso, la API responde de forma genérica y no revela qué cuenta la registró. No se aceptan duplicados, tampoco por carreras de solicitudes concurrentes. Precisa D245. Estado: implementada y probada en una base desechable; migración sin aplicar en ninguna base real; recuperación central y evaluación de AAL2 pendientes (sección 8.27).
- **Invitaciones y conflictos de direcciones (D247).** La ruta de invitación responde con el mismo código HTTP y el mismo cuerpo genérico si el correo está libre o ya está en uso dentro de la empresa, sin revelar si está en uso ni por qué cuenta. A una dirección en uso no se le crea una invitación ni se le envía un enlace; se conservan los límites de solicitudes, las validaciones y los controles de autorización, y se evitan diferencias de tiempo evidentes. La interfaz tampoco revela el resultado interno. Cada titular resuelve sus propios conflictos cambiando su correo con el flujo autenticado y verificado que corresponda: el del correo de recuperación o el del correo de acceso. Ni el Administrador de la empresa ni el soporte pueden reasignar, liberar o cambiar manualmente el correo de otra persona para superar el conflicto. La migración sigue deteniéndose si detecta conflictos: no se elige un titular automáticamente ni se alteran los datos para continuar. Si un titular no puede autenticarse, el caso queda bloqueado hasta que esté disponible el proceso de recuperación aprobado. Precisa D246. Estado: invitaciones implementadas y probadas en una base desechable, sin migración nueva; la de D246 sigue sin aplicar en ninguna base real (sección 8.27).
- **Invitaciones y registro heredado sin revelar correos (D248).** ni la lista de cuentas, sus fichas, búsquedas, filtros y contadores, ni las acciones sobre invitaciones permiten deducir si un correo pedido en una invitación ya pertenece a una cuenta. Para quien invita, toda solicitud válida queda en el mismo estado genérico, genere o no una invitación, sin exponer el resultado en campos auxiliares, filtros, contadores, mensajes, tiempos claramente distintos ni errores de entrega, y las invitaciones legítimas siguen funcionando hasta completar el alta. Los errores técnicos de entrega quedan observables para la operación autorizada, sin correos completos, titularidad de cuentas ni el motivo del conflicto para el personal de la empresa. El registro heredado de clientes responde igual con un correo libre o en uso (mismo código HTTP, cuerpo genérico y tiempo razonablemente uniforme), no crea una cuenta duplicada para ese correo, no revela la cuenta existente ni cambia el vínculo de un perfil, y mantiene un canal seguro por el correo para que quien lo controla siga con el flujo correcto. Se usan los registros existentes en vez de guardar datos personales nuevos. Precisa D247. Estado: implementada y probada en una base desechable, sin migración nueva (sección 8.27); precisada por D249 a D251.
- **Registro de clientes solo por correo (D249).** Registro de clientes solo por correo: un cliente crea su cuenta de acceso con su correo electrónico; el teléfono es un dato de contacto y no crea por sí solo una cuenta de acceso. El registro usa el flujo central por correo, con su verificación y las aceptaciones legales que exige el diseño. Si el correo ya pertenece a una cuenta de la empresa, no se crea otra cuenta ni se alteran cuentas o perfiles existentes, y la persona puede seguir por el inicio de sesión seguro y completar su perfil. La respuesta pública es indistinguible con un correo libre o en uso (mismo código HTTP, mismo cuerpo y comportamiento razonablemente uniforme), y los mensajes laterales son neutros: no revelan si existe una cuenta, qué empresa la tiene ni sus datos. Se conservan los límites existentes y no se envían enlaces ni códigos que permitan controlar una cuenta ajena. Precisa D248 en el registro heredado, que creaba una cuenta por teléfono y descartaba el correo. Estado: implementada y probada en una base desechable, sin migración nueva (sección 8.27).
- **Solicitudes de invitación (D250).** Seguimiento de solicitudes de invitación sin revelar su resultado: el personal autorizado puede seguir, reintentar, anular y corregir sus solicitudes de invitación, sin que la presencia, ausencia, estado o resultado de entrega permita deducir si el correo ya pertenece a una cuenta fuera de su alcance. Toda solicitud válida muestra un estado genérico equivalente, se haya generado o no una invitación, sin el motivo interno, la ocupación, la cuenta propietaria ni los errores de entrega. La gestión usa identificadores opacos y las respuestas a anular, corregir o reintentar son genéricas. Solo se guardan los datos necesarios para ofrecer la función. Los errores técnicos de entrega siguen observables para la operación autorizada, sin correos completos ni el estado de ocupación para el personal de la empresa. Precisa D248, que había dejado sin seguimiento las invitaciones. Estado: implementada y probada en una base desechable; su migración no se ha aplicado en ninguna base real (sección 8.27).
- **Rol de las invitaciones (D251).** Integridad del rol al reintentar invitaciones: un Administrador de tienda no puede modificar, degradar, reemplazar ni invalidar una invitación creada por un Administrador de la empresa con un rol de mayor acceso. Reintentar una invitación no cambia el rol ni otros permisos y respeta la autorización de quien actúa sobre esa invitación. Si no puede operar sobre ella, la respuesta es genérica, sin el motivo ni el rol existente. Precisa D248, con la que repetir una invitación desde la tienda la dejaba con el rol «Empleado». Estado: implementada y probada en una base desechable (sección 8.27).
- **Administración del vínculo con Google (D252).** La persona titular puede vincular o desvincular Google desde su cuenta autenticada. Ambas acciones exigen reautenticación reciente con las credenciales de Almacenity y, si la cuenta requiere MFA, un factor MFA vigente; la sesión de Google que se vincula o se quita no sirve como única reautenticación. Cada vínculo o desvínculo invalida las sesiones existentes de esa cuenta y genera un aviso por los canales verificados disponibles. Al completar un restablecimiento de contraseña se elimina el vínculo de Google y se revocan las sesiones existentes; la persona puede volver a vincular Google después de recuperar el acceso. La contraseña se conserva como método de acceso y el vínculo con Google no sustituye las credenciales propias de la cuenta. La operación es atómica respecto a vínculos, versión de credenciales y sesiones: una vinculación concurrente con el restablecimiento no puede dejar un vínculo no autorizado activo. Precisa D109 y D225, cuyos textos se conservan.
- **Google al cambiar la contraseña (D253).** Cuando la persona cambia y confirma correctamente su contraseña desde su perfil, también se desvincula Google. Ocurre únicamente al completar el cambio: si la solicitud falla, se rechaza o no cambia la contraseña, el vínculo se conserva. Al completarlo se elimina el vínculo, se revocan todas las sesiones y los JWT heredados de la cuenta y se envía un aviso a los correos verificados disponibles, sin datos de Google. Después, la persona puede vincular Google otra vez con el flujo aprobado. El restablecimiento de D252 no cambia. Amplía D252, cuyo texto se conserva.
- **Matriz de evidencia aprobada por perfil (D284).** Queda aprobada la matriz de evidencia que exige D240. Para un empleado basta el código enviado a un correo de recuperación registrado y verificado antes de la solicitud, con la revisión y la aprobación de dos personas autorizadas y distintas del soporte. Para el Administrador de tienda, el Administrador de la empresa y el Administrador único se exige ese código y, además, un código de recuperación guardado, de un solo uso, con las mismas dos aprobaciones. Las aprobaciones no reemplazan ninguna prueba. Precisa D237 a D243. Estado: implementada, sin probar; migraciones sin aplicar (sección 8.30).
- **Evidencia que solo corrobora (D285).** P2, P4, P6 y P8 de la propuesta, el teléfono heredado y la confirmación de la empresa son solo corroboración: no prueban la titularidad por sí solos. Precisa D239 a D242. Estado: implementada, sin probar: ninguna sustituye una prueba; migraciones sin aplicar (sección 8.30).
- **Independencia del correo del Administrador único (D286).** El correo de recuperación de un Administrador único debe ser independiente de la empresa y esa independencia debe poder comprobarse. No se asume que un dominio personal baste. Precisa D241 a D243 y D245. Estado: cómo se comprueba lo fijan D289 y D290 (sección 8.31).
- **Sin contacto verificado previamente (D287).** A quien perdió sus factores y no tiene un contacto de recuperación verificado previamente no se le concede acceso central con solo un documento de identidad, una llamada telefónica o la aprobación del soporte. Conserva temporalmente el acceso heredado por teléfono y no recibe acceso central hasta acreditar la titularidad por un método aprobado. No hay otra vía y no se inventa ninguna para eludir este límite. Precisa D237 a D242. Estado: se cumple: no existe ninguna vía alternativa (sección 8.30).
- **Alcance de la recuperación central (D288).** La recuperación y su revisión por dos personas distintas cubren los perfiles de D240 y D243: empleado, Administrador de tienda, Administrador de la empresa y Administrador único. Las cuentas de clientes y la clase `desarrollador` quedan fuera y no se habilitan por analogía. Precisa D240, D242 y D243. Estado: implementada, sin probar, también el Administrador único desde D290; migraciones sin aplicar (sección 8.30).
- **Criterio de independencia del correo del Administrador único (D289).** El correo de recuperación del Administrador único se registra y se verifica mientras la persona todavía tiene acceso a la cuenta, con la espera de 24 horas de D245. Debe ser distinto del correo de acceso y pertenecer a un dominio diferente del dominio corporativo registrado para la empresa. No puede cambiarse mientras haya una recuperación pendiente; si se cambia, debe verificarse de nuevo y cumplir la espera de D245. Si no cumple los criterios, no se habilita la recuperación central y la cuenta conserva el acceso heredado por teléfono. Se mantienen las dos aprobaciones del soporte, y la confirmación de la empresa no sustituye la comprobación del contacto. El dominio corporativo no se sustituye por el subdominio ni por el código de empresa, ni se infiere de los correos de usuarios. Un dominio distinto no demuestra por sí solo quién controla el buzón. Precisa D286. Estado: implementada, sin probar; migración sin aplicar (sección 8.31).
- **Dominios corporativos verificados por DNS (D290).** Una empresa puede tener varios dominios corporativos verificados. Un dominio se verifica con un desafío aleatorio publicado como TXT en su DNS y solo queda verificado después de comprobar que el valor publicado coincide. El desafío es de un solo uso, vence, está ligado a la empresa y al dominio exactos y no revela datos de recuperación. Lo inicia un operador de plataforma con un permiso explícito, que no se combina con permisos de soporte ni comerciales; se registra quién lo inició y quién y cuándo lo verificó, y se conserva un historial auditable de altas, cambios y retiros. Los subdominios de un dominio verificado son parte de él, y los dominios se normalizan para evitar comparaciones ambiguas. El correo de recuperación del Administrador único debe ser distinto del de acceso, y su dominio no puede ser un dominio verificado de la empresa ni uno de sus subdominios. Sin un dominio verificable, su recuperación central sigue bloqueada y conserva el acceso heredado por teléfono. No sirven como sustitutos el dominio de Almacenity, el código de empresa, el subdominio asignado por Almacenity ni los correos de usuarios. Un dominio diferente no demuestra quién controla el buzón ni que este sea independiente de la empresa, y la verificación DNS no es prueba de control del correo. Se mantienen las dos aprobaciones del soporte. Precisa D289. Estado: implementada, sin probar; migración sin aplicar (sección 8.31).
- **Vigencia del desafío DNS (D291).** El desafío DNS para verificar un dominio corporativo vence a las 72 horas de iniciarse. Vencido, no sirve para verificar y hay que iniciar otro. Precisa D290. Estado: implementada, sin probar; migración sin aplicar (sección 8.31).
- **Contracción por cuenta del acceso por teléfono (D292).** Completar la migración o la recuperación central de una cuenta cierra su inicio de sesión por teléfono y subdominio, también con las sesiones heredadas abiertas. Las demás cuentas lo conservan hasta resolver su caso, y no se retira de forma global. La API lo rechaza con la misma respuesta que unas credenciales inválidas, sin revelar si la cuenta migró. El teléfono se conserva como dato de contacto y el catálogo público sigue resolviendo la tienda por subdominio. Precisa D134, D147, D236, D237, D239 y D287. Estado: implementada, sin probar; sin migración propia (sección 8.32).
- **Solo lectura central con la empresa suspendida (D293).** El Administrador de una empresa suspendida puede entrar por el acceso central con su contraseña, después de completar el MFA y aceptar los textos vigentes, y obtiene una sesión de solo lectura: la API rechaza toda escritura. Administradores de tienda, empleados y clientes siguen sin acceso, y no se reabre el teléfono de ninguna cuenta. Precisa D18, D235 y D292. Estado: implementada, sin probar; sin migración propia (sección 8.33).
- **Cierre del teléfono en el primer acceso central (D294).** El primer acceso central plenamente exitoso de una cuenta cierra su inicio por teléfono, aunque no tenga enlace de migración. Es exitoso solo después de verificar el correo y la contraseña, aceptar los textos vigentes y completar el MFA que corresponda; verificar solo el correo o dejar el flujo pendiente no lo cierra. El teléfono se conserva como contacto. Precisa D292. Estado: implementada, sin probar; migración sin aplicar (sección 8.33).
- **Cierre de la propia sesión con la empresa suspendida (D295).** El Administrador de una empresa suspendida puede cerrar en el servidor su propia sesión central actual. Es la única escritura permitida con esa sesión: no puede cerrar sus otras sesiones ni hacer ningún otro cambio. Los demás roles siguen sin acceso. Precisa D18 y D293. Estado: implementada, sin probar; sin migración propia (sección 8.33).

**Datos personales.** Los correos, los datos de contacto y las compras vinculados a personas son datos personales. Por eso los permisos limitan su acceso por empresa y por función (D103, D104), y los textos legales de tratamiento de datos siguen pendientes (sección 7.2).

**Siguen vigentes de D43 a D96** (sección 7.5): la entrada común en `app.almacenity.com` y los dominios (D43, D54, D77); los subdominios solo para páginas públicas (D50); los operadores de plataforma separados (D51); la sesión en el servidor con cookie `HttpOnly`, `Secure` y `SameSite=Lax`, sus duraciones, el máximo de cinco sesiones y la revocación (D55, D69, D81, D82); los límites en PostgreSQL (D57, D80); la compra con traspaso al dominio central y código de resultado (D58, D73); la cuenta que es a la vez empleado y cliente de la misma empresa (D71); Argon2id con rehash de bcrypt (D76); las promociones (D79); los criterios de proveedores (D84); y, como historial de la herramienta de 28a, D88 a D94 (D112). También siguen vigentes, en parte, D49, D56, D60, D61, D64, D70, D72, D75, D83 y D85. D46 y D62 dejan de estar en suspenso: D109 fija la regla vigente de Google.

**Hecho comprobado** (sección 1): hoy cada cuenta ya pertenece a una empresa y teléfono y correo son únicos por empresa, pero el inicio de sesión usa teléfono y contraseña en el subdominio, el correo es opcional y no se verifica, y el dueño crea usuarios con contraseña y la restablece. La API ya autoriza cada ruta por permisos (`@Permiso` y `PermisosGuard`) y reserva la administración de usuarios y roles a la clase `dueno` (D15, D105); D104 y D107 lo fijan como requisito del diseño nuevo, también para el acceso a los datos de clientes, con denegación por defecto en cada operación. Las cuentas de empresa no tienen MFA; solo los operadores de plataforma lo tienen (D22 a D42).

**Pendientes:** no quedan decisiones ni propuestas por aprobar (sección 7.2). Siguen las tareas operativas de la sección 7.3 y las condiciones de producción de la sección 7.6. El orden recomendado de implementación está en la sección 8.

## 1. Qué cambia

> **Diseño histórico reemplazado en parte por D97 a D253.** Las secciones 1 a 6 describen la identidad global de D43 a D96. Lo que en ellas figura como aprobado vale solo si su decisión sigue vigente (sección 7.5). Los hechos comprobados del código siguen siendo válidos.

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
| Google | No existe *(desde la entrega 10, sección 8.28: método opcional vinculado, D109)* | Vincular a una cuenta existente o crear una cuenta nueva sin contraseña, con onboarding; no concede membresías ni acceso a datos de una empresa | D46, D62, D63, D78 |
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

Lo que no está en D43 a D96 es recomendación. Lo aprobado vale solo si su decisión sigue vigente con D97 a D253 (sección 7.5).

### 3.1 Dominios y entrada

> *Siguen vigentes los dominios. Los métodos de inicio de sesión quedan reemplazados por D97, D98 y D109: código de empresa, correo verificado y contraseña, y Google como método opcional vinculado.*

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

> *Diseño histórico reemplazado por D97 y D98: no hay membresías de una cuenta global ni selección de empresa. D136: el contexto de empresa se separa por pestaña.*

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

> *Sigue vigente, salvo que la sesión queda ligada a la cuenta de la empresa en lugar de a una membresía (D49, D97). D136 permite sesiones independientes por empresa, con contexto por pestaña, y D139 rechaza la sexta sesión. D163 precisa el transporte: una cookie por empresa en el origen central, con el código de empresa en su nombre, y un encabezado por pestaña con ese código que solo elige la cookie y no autoriza. Implementado como infraestructura en la entrega 4 (sección 8.4).*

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

Los permisos salen del rol de la membresía, como hoy. El contexto de RLS se fija con la empresa de la membresía validada. El `Host`, un encabezado, un `empresaId` del cuerpo o de la consulta y el subdominio no eligen ni autorizan la empresa (D50). *D163 precisa esta regla:* el encabezado por pestaña con el código de empresa solo elige cuál de las cookies del navegador se usa; la empresa sale de la sesión validada de esa cookie, y una sesión de una empresa no vale en otra.

Recomendación:

- Credenciales: incrementar `version_credencial` revoca todas las sesiones de la cuenta.
- Membresía retirada o cambiada: se revocan las sesiones cuya membresía activa es esa.
- Cambiar de empresa crea una sesión nueva y cierra la anterior.
- Además de `SameSite=Lax`, las escrituras verifican el origen o llevan un token contra CSRF, porque `Lax` envía la cookie en navegaciones de nivel superior.

### 3.4 Google

> *Diseño histórico reemplazado en parte por D109: Google es un método opcional que se vincula a una cuenta de empresa ya autenticada, por su `sub`; el administrador y el administrador de tienda usan MFA también con Google. No se crean cuentas con Google.*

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

> *Diseño histórico reemplazado por D97 (D78). Qué se acepta al activar una cuenta o al registrarse desde el catálogo está pendiente. D138 lo fija: términos y aviso de tratamiento antes de activar o registrarse; promociones aparte y opcionales.*

Aprobado (D63, D78), tal como se confirmó para las cuentas nuevas con Google:

- verificar el teléfono, obligatorio y único;
- confirmar el nombre;
- aceptar los términos y el tratamiento de datos personales (requisito);
- autorizar promociones, de forma separada y opcional (D79);
- hasta completarlo, el acceso se limita a esas tareas;
- si el teléfono ya pertenece a otra cuenta, la respuesta es genérica y sugiere iniciar sesión o recuperar el acceso, sin confirmar que la cuenta existe.

Si los mismos requisitos (términos, tratamiento de datos y confirmación del nombre) se aplican a las cuentas nuevas creadas con teléfono y a las cuentas heredadas está pendiente (sección 7.2). El texto legal final también está pendiente.

### 3.6 Empleados

> *Diseño histórico reemplazado por D100, D101, D103, D105, D106, D113, D116 y D119 a D123.*

Aprobado (D56, D59, D67, D68):

- El dueño invita a la persona a una membresía laboral; la persona la acepta con su cuenta existente o crea una nueva.
- Para activar su cuenta, el empleado necesita un teléfono personal verificado.
- El dueño no establece ni restablece credenciales. Si el empleado pierde el número, recupera el acceso mediante comprobación de identidad, que atiende un equipo central (D86, sección 3.8).
- El dueño ve nombre, membresía, rol y estado; teléfono y correo, enmascarados. No puede modificarlos.

Alcance de D59 (historial): su texto aprobado dice "alta en una empresa mediante invitación aceptada por la persona". El dueño del producto aclaró que se aplica a las membresías laborales y no decide el perfil de cliente. Una versión anterior de este documento la aplicaba a cualquier membresía; esa lectura quedó corregida.

Primer dueño de una empresa nueva (D17, 15e): aceptar la invitación crea la membresía Dueño en la cuenta del teléfono si ya existe, sin cambiar sus credenciales. Esa invitación vence en 24 horas (D17): es una excepción a las 72 horas que D83 fija para las demás invitaciones de empleados (D85).

Recomendación: la respuesta al dueño al invitar es la misma exista o no la cuenta; el enmascaramiento deja visibles solo unos pocos caracteres.

### 3.7 Clientes y compra desde una tienda

> *Sigue vigente, salvo la cuenta global y el teléfono de acceso (D97, D102) y la vinculación por teléfono verificado (D72). D137 fija la vinculación de registros y D143 el código de resultado.*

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

> *Reemplazada por D97 y D101, salvo la recuperación por correo verificado sin revelar si la cuenta existe (D75). D129 y D135 retoman la revisión manual central de D86 para el MFA y la pérdida del correo.*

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

> *Lo aprobado aquí queda reemplazado por D100, D101 y D103. El hecho comprobado sigue siendo válido: hoy el dueño fija y restablece contraseñas, lo que D100 y D101 prohíben.*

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

**Pendiente** (sección 7.2): qué pasa al abrir una sexta sesión y si se guardan metadatos del dispositivo. *Resuelto por D139; implementado como infraestructura en la entrega 4 (sección 8.4).*

### 4.4 Límites de intentos

> *D142 precisa D57 y D80: límites separados por cuenta, IP y operación, demoras progresivas, sin revelar si el correo está registrado y sin bloqueos largos basados solo en IP; los umbrales numéricos se fijan con métricas reales.*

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

> *Diseño histórico reemplazado por D97: los teléfonos y correos repetidos entre empresas ya no son conflictos (D66, D87, D95 y D96). Con D112 y D115, la auditoría 28a no se ejecuta y no se fusionan cuentas por teléfono; los teléfonos heredados quedan como contacto por empresa y se normalizan solo con el país confirmado. D125 reemplaza el criterio de 10 dígitos de esta sección: no se infiere el país por la longitud.*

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

> *Reemplazada en parte por D97 y D103: no hay nombre global ni teléfono de acceso.*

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

> *La verificación del teléfono queda reemplazada por D97; la del correo sigue vigente (D60). Con D144, SMS queda sin proveedor mientras el teléfono no sea método de acceso ni de recuperación.*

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

> *Diseño histórico: lista lo que retiraba la identidad global. Lo que retire D97 a D253 se define al replanificar la fase 28.*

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

> *Diseño histórico reemplazado por D134: los pasos 28a a 28g de esta sección migran a la identidad global y no están vigentes. Con D112, D115 y D134, la auditoría 28a no se ejecuta; las secciones 6.1 y 6.2 quedan como historial de la herramienta.*

Plan vigente (D134): la fase 28 se replanifica para el modelo de cuentas por empresa. No se ejecuta 28a ni se migra a identidades globales. Compras, membresías e historial siguen ligados a su empresa. Las cuentas con correo conocido usan verificación y activación; las que no tienen correo se resuelven con una sesión válida o mediante revisión central, sin inferir identidad por teléfono. El proceso técnico lo define D147 y está implementado en la entrega 9 (sección 8.27).

**Plan de migración (D147, implementado y probado en una base desechable, sin ejecutar en ningún entorno; sección 8.27).** Reemplaza los pasos 28a a 28g:

1. **Preparación.** Copia de seguridad restaurable y procedimiento de reversión probado antes de tocar datos reales.
2. **Validación previa.** Ensayo completo en un entorno aislado con datos ficticios.
3. **Migración por empresa.** Cuentas, relaciones, pedidos e historial siguen en su empresa; no se migra a identidades globales ni se fusionan cuentas por teléfono.
4. **Acceso nuevo.** Las cuentas con correo comprobable reciben una invitación (72 horas, D131) y verifican el correo antes de activar el acceso nuevo. Las cuentas sin correo lo actualizan con una sesión válida y reautenticación; sin sesión ni factores, pasan a soporte central (D86, D129, D135). Ningún administrador sustituye el correo de acceso de otra persona (D123).
5. **Comprobación.** Conteos y relaciones antes y después, por empresa, con registro de resultados.
6. **Casos ambiguos.** Se bloquean para revisión; nunca se adivina la identidad ni se fusiona historial.
7. **Reversión.** Si una comprobación falla, se aplica el procedimiento de reversión de esa etapa.

La herramienta de auditoría de 28a (secciones 6.1 y 6.2) no forma parte de este plan y queda sin uso (D112, D115).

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

> *D112: esta herramienta, diseñada para colisiones de identidades globales por teléfono, no se ejecutará para preparar fusiones entre cuentas. El código sigue en el repositorio; D112 no aprueba ningún otro uso.*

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

> *D112: no se prepara esta copia para fusiones, y una limpieza de teléfonos de contacto no la reutiliza. Nunca se creó una copia.*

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

D43 a D51 están en la sección 1 y en la sección 14 de `arquitectura-multiempresa.md`. Las siguientes fueron confirmadas por el dueño del producto. Cada fila reemplazada, o que estuvo en suspenso, lo indica al principio; el resumen está en la sección 7.5. D65 a D96 convierten en decisiones algunas recomendaciones anteriores de este documento y resuelven pendientes que estaban abiertos; la sección 7.4 indica qué resolvió cada una.

| ID | Decisión |
|---|---|
| D52 | *Diseño histórico reemplazado por D97: el teléfono deja de ser identificador; el formato del teléfono de contacto lo fija D111.* Teléfonos en formato E.164, con +57 sugerido por defecto y soporte para otros países |
| D53 | *Diseño histórico reemplazado por D97: sin identidad global no hay identidades que unificar.* No se fusionan identidades duplicadas automáticamente; se revisa cada caso y la migración se detiene si queda alguno sin resolver |
| D54 | La página central está en `app.almacenity.com` |
| D55 | Sesiones revocables en el servidor, transportadas en cookie `HttpOnly`, `Secure` y `SameSite`. Precisada por D69 |
| D56 | *Reemplazada en parte por D100, D101 y D103: el dueño o administrador crea cuentas, inicia restablecimientos y administra los datos de cuentas y clientes de su empresa; sigue sin ver ni elegir credenciales.* El dueño administra membresías, roles y permisos de su empresa, pero no credenciales globales |
| D57 | *Con D98, el identificador es el correo dentro de la empresa del código.* Límites de intentos por identificador normalizado, por cuenta y por IP, con almacenamiento compartido. Precisada por D80 |
| D58 | La compra iniciada en el catálogo pasa al dominio central mediante un traspaso temporal de un solo uso, sin compartir tokens de sesión |
| D59 | *Diseño histórico reemplazado por D100: el dueño o administrador crea la cuenta y la persona la activa con un enlace y establece su contraseña.* El alta en una empresa se hace mediante una invitación que la persona acepta. Alcance aclarado: membresías laborales; no decide el perfil de cliente (sección 3.6). Las membresías de cliente y el registro desde una tienda se decidieron después mediante D64 y D70 a D72 |
| D60 | *Reemplazada en parte por D97: el teléfono ya no es identificador; sigue vigente que el correo se verifica antes de usarse para iniciar sesión o recuperar el acceso.* El teléfono se verifica antes de usarse como identificador global; el correo se verifica antes de habilitar el inicio de sesión o la recuperación con él |
| D61 | *Reemplazada en parte por D97: no hay nombre global de cuenta; siguen vigentes el contacto del cliente por empresa y no enlazar clientes por un teléfono no verificado.* Nombre global de la cuenta; datos de contacto del cliente independientes por empresa; no se enlazan clientes solo por coincidencia de un teléfono no verificado |
| D62 | *Suspensión resuelta por D109, que registra la regla vigente de Google para cuentas de empresa. Esta fila se conserva como historial.* Google se vincula explícitamente a una cuenta existente y no concede membresías empresariales por sí solo. Aclarada por D63 |
| D63 | *Reemplazada por D97 en lo que la contradice (cuentas nuevas con Google sin contraseña y con teléfono obligatorio). D109 aprueba Google como método opcional que se vincula a una cuenta de empresa ya autenticada; no aprueba crear cuentas con Google.* Se puede crear una cuenta nueva de Almacenity con Google, además de vincular Google a una cuenta existente. La cuenta nueva necesita un teléfono obligatorio, único global y verificado antes de usarlo como identificador, y debe completar el onboarding antes de acceder a cualquier membresía. Google por sí solo no concede membresías ni acceso a datos de una empresa. No aprueba cómo se crean las membresías de cliente. Precisada por D78 |
| D64 | *Reemplazada en parte por D97 y D102: no hay cuenta global que reutilizar; la cuenta creada durante la compra y su perfil de cliente quedan asociados a la empresa de la tienda. El resto sigue vigente.* Se puede explorar una tienda sin iniciar sesión. Para comprar es obligatorio iniciar sesión o crear una cuenta y completar un perfil de cliente asociado a esa empresa. El perfil de cliente es independiente de las credenciales globales y de las membresías de empleado. Si la cuenta global ya existe, se reutiliza y se completa o crea su perfil de cliente para la empresa de la tienda. El perfil de cliente se crea durante el flujo de compra, antes de permitir confirmar el pedido. Crear el perfil o comprar no autoriza el envío de promociones |
| D65 | *D134 fija los criterios de migración de las cuentas actuales.* *Diseño histórico reemplazado por D97: el teléfono deja de ser identificador. Cómo pasan las cuentas actuales a correo verificado y contraseña está pendiente.* Las cuentas heredadas verifican el teléfono en el primer inicio de sesión antes de obtener acceso completo; mientras tanto, solo pueden completar la verificación. Si ya no controlan el número, pasan por recuperación con comprobación de identidad. Precisada por D86 (equipo central, orden de los métodos y registro) |
| D66 | *Diseño histórico reemplazado por D97: sin identidad global, los teléfonos y correos repetidos entre empresas no son conflictos. D112: la auditoría 28a no se ejecuta para preparar fusiones. D125 deja de inferir el país por la longitud (criterio de 10 dígitos).* Los teléfonos heredados se normalizan a E.164. Los duplicados se revisan sobre una copia de la base y se resuelven manualmente; la migración de identidades se detiene si queda algún conflicto. No se fusionan cuentas automáticamente. Precisada por D87 (prueba de control de cada cuenta) y por D88 a D90 (copia, validación previa y manejo de la copia) |
| D67 | *Diseño histórico reemplazado por D100 y D101: la cuenta del trabajador la crea el dueño o administrador y se activa con un enlace; el teléfono deja de ser requisito de activación; el dueño o administrador puede iniciar un restablecimiento sin ver la contraseña.* El empleado necesita un teléfono personal verificado para activar su cuenta. El dueño puede invitarlo, pero no establecer ni restablecer sus credenciales. Si pierde el número, recupera el acceso mediante comprobación de identidad. Precisada por D86 |
| D68 | *Diseño histórico reemplazado por D103: el dueño o administrador ve y administra los datos de las cuentas y clientes de su empresa, sin consultar credenciales.* El dueño ve nombre, membresía, rol y estado; teléfono y correo se muestran enmascarados, y no puede modificarlos |
| D69 | La sesión del panel es revocable y se guarda en el servidor; se transporta en una cookie `HttpOnly`, `Secure` y `SameSite=Lax`. Se revocan sesiones al cambiar credenciales, desactivar la cuenta o retirar una membresía. Precisa D55; el máximo de sesiones está en D82 |
| D70 | *Reemplazada en parte por D97: no hay teléfono de acceso; siguen vigentes el nombre y la dirección de entrega obligatorios y el teléfono de contacto opcional del perfil.* El perfil de cliente exige nombre y dirección de entrega. El teléfono de acceso verificado es el de la cuenta; se permite otro teléfono de contacto opcional, propio del perfil de cliente |
| D71 | Una cuenta puede ser empleado y cliente de la misma empresa, con el perfil de cliente separado de la membresía laboral |
| D72 | *Precisada por D151: reclamo con confirmación y prueba de control de un contacto verificable.* *Precisada por D137.* *Reemplazada en parte por D97: la vinculación mediante verificación del teléfono queda sin efecto y su reemplazo está pendiente; sigue vigente que el registro de contacto no crea cuenta ni acceso.* Los empleados pueden crear registros de contacto de clientes desde el panel; eso no crea cuenta ni acceso. Vincular un registro existente requiere confirmación del cliente y verificación del teléfono |
| D73 | *Precisada por D143: código de resultado de 10 minutos, de un solo uso.* El pedido se crea en el dominio central. Después se vuelve a la tienda de origen con un código de resultado de un solo uso. No se comparte la sesión con el subdominio ni se cambia automáticamente la empresa activa |
| D74 | *Reemplazada también por D136: contexto de empresa por pestaña.* *Diseño histórico reemplazado por D97 y D98: sin membresías en varias empresas no hay empresa activa que cambiar; el uso de cuentas de varias empresas en un mismo navegador está pendiente.* La empresa activa es por navegador; al cambiarla, las demás pestañas se actualizan |
| D75 | *Reemplazada en parte por D97: la recuperación por teléfono queda sin efecto; sigue vigente la recuperación por correo verificado sin revelar si la cuenta existe.* La contraseña se recupera por teléfono verificado y, si existe, por correo verificado. Las respuestas no revelan si una cuenta existe |
| D76 | Las contraseñas nuevas usan Argon2id. Los hashes bcrypt existentes se actualizan a Argon2id después de un inicio de sesión exitoso, sin restablecimiento masivo |
| D77 | `almacenity.com` queda para información general, `app.almacenity.com` para el acceso central y los subdominios de empresa para páginas públicas. Se reservan nombres como `app`, `api` y `admin` |
| D78 | *Diseño histórico reemplazado por D97: no se crean cuentas sin contraseña ni con teléfono obligatorio. D109 fija el uso de Google; qué se acepta al activar o registrar una cuenta está pendiente.* Cuentas nuevas con Google: no se exige contraseña; el nombre se presenta para confirmación; el correo cuenta como verificado solo si Google informa `email_verified`; el teléfono sigue siendo obligatorio, único y verificado antes del acceso completo. Aceptar términos y tratamiento de datos es requisito del onboarding; la autorización de promociones es separada y opcional. Antes de completar el onboarding, el acceso se limita a esas tareas. Si el teléfono ya pertenece a otra cuenta, la respuesta es genérica y sugiere iniciar sesión o recuperar el acceso. Precisa D63 |
| D79 | *Precisada por D166.* *Precisada por D138, D140 y D141.* La autorización para promociones es opcional y se registra por empresa y canal, con fecha y texto o versión aceptada, y se puede retirar. Crear el perfil o comprar no la activa |
| D80 | *Precisada por D227: los bloqueos repetidos se miden.* *Precisada por D223 a D226: se mantiene, con una salida para el titular.* *D149: sigue vigente como límite inicial.* *Precisada por D142: límites por cuenta, IP y operación; los umbrales numéricos se fijan con métricas reales.* Los límites usan contadores compartidos y atómicos en PostgreSQL, por IP e identificador normalizado. Umbral inicial: cinco fallos por cuenta en 15 minutos, con demoras progresivas y sin bloqueo indefinido por intentos ajenos. Precisa D57 |
| D81 | Duración inicial de la sesión: máximo 12 horas y 60 minutos de inactividad. Se revoca ante cambios de credenciales o de membresía |
| D82 | *Precisada por D139: se rechaza la sexta sesión.* Máximo de cinco sesiones simultáneas por cuenta |
| D83 | *D131: las invitaciones de los demás empleados duran 72 horas, conforme a esta decisión.* *Reemplazada en parte por D100 y D101: las 72 horas eran para invitaciones; la vigencia de los enlaces de activación y de restablecimiento está pendiente. Siguen vigentes los 10 minutos de los códigos de verificación y los 5 minutos del traspaso.* Vigencia inicial: 10 minutos para los códigos de verificación, 5 minutos para el traspaso del carrito y 72 horas para las invitaciones. Todos son de un solo uso. Precisada por D85: las 72 horas son para las invitaciones de empleados distintas de la del primer dueño |
| D84 | *Precisada por D144: Colombia como alcance inicial; SMS sin proveedor.* Los proveedores de SMS y correo deben cubrir los países donde opere Almacenity y conectarse mediante interfaces intercambiables. No se elige ninguna marca ni proveedor sin aprobación |
| D85 | *D131 confirma: primer Administrador, 24 horas; demás empleados, 72 horas.* *Reemplazada en parte por D100: las invitaciones de empleados pasan a enlaces de activación con vigencia pendiente. D116 sustituye la invitación del primer Administrador (D17) por un enlace al correo verificado y conserva sus 24 horas.* La invitación del primer dueño de una empresa nueva (D17) vence en 24 horas. Las demás invitaciones de empleados (D83) vencen en 72 horas. El primer dueño es una excepción explícita a las 72 horas de D83 |
| D86 | *Precisada por D237 y D239.* *Precisada por D172: en los reclamos de perfiles se prioriza el control del contacto que ya constaba.* *D129 y D135 retoman su procedimiento de revisión manual central para recuperar el MFA y el acceso sin correo.* *Diseño histórico reemplazado por D97 y D101: la recuperación ya no depende del teléfono; qué pasa si la persona pierde el acceso a su correo está pendiente.* La recuperación sin el teléfono anterior la atiende un equipo central designado de soporte o seguridad, nunca el dueño de la empresa. Primero se intentan otros factores ya verificados o una sesión activa con reautenticación; si no hay ninguno, se hace una revisión manual central. No se pide documento de identidad como recurso rutinario; si excepcionalmente hace falta evidencia adicional, se limitan su recopilación, su acceso y su retención. Se registra quién revisó el caso, el método, el resultado y la fecha, sin conservar más evidencia de la necesaria |
| D87 | *Diseño histórico reemplazado por D97: sin identidad global no hay conflictos heredados entre empresas que resolver.* Para resolver una coincidencia heredada se requiere prueba de control de cada cuenta afectada; compartir o controlar un teléfono repetido no basta para demostrar que las cuentas pertenecen a la misma persona. No se fusionan cuentas automáticamente. Si no se puede probar la titularidad, el conflicto queda pendiente y bloquea la migración de esas cuentas, que conservan sus membresías e historial. Precisada por D95 (quién revisa) y D96 (revinculación) |
| D88 | *Reglas de la herramienta de 28a, conservadas como historial con D89 a D94. Con D112, la auditoría no se ejecuta para preparar fusiones y su copia no se reutiliza para limpiar teléfonos de contacto.* La auditoría de identidades se ejecuta sobre una copia temporal y aislada que contiene solo los campos necesarios, con credenciales separadas, de solo lectura y con `BYPASSRLS`; ni la API ni otros procesos se conectan a esa copia. La copia se elimina al terminar la revisión, según una política de retención pendiente de concretar. Precisada por D91 a D93 |
| D89 | Antes de ejecutar la auditoría: pruebas unitarias de la clasificación y el enmascarado, y pruebas de la consulta y de sus protecciones en una base desechable con datos ficticios. Deben comprobar que la herramienta no escribe, que rechaza conexiones equivocadas y que falla si RLS oculta registros. Estos requisitos no autorizan ejecutar pruebas contra bases reales ni contra la base de desarrollo. Precisada por D94 |
| D90 | Cada copia para la auditoría documenta su propósito, limita quién accede y registra la autorización y el resultado. La revisión jurídica del procedimiento y de los textos de privacidad sigue pendiente |
| D91 | La herramienta de auditoría rechaza las conexiones de superusuario y exige un rol separado `NOSUPERUSER`, con `BYPASSRLS` y solo permisos `SELECT` |
| D92 | Al conectarse, la herramienta verifica las propiedades del rol. Conserva la transacción `READ ONLY` y el aislamiento de la copia |
| D93 | La copia de auditoría es temporal y contiene solo los identificadores de usuario y de empresa, la clase, el estado, el teléfono y el correo. Excluye nombres, hashes de contraseña y datos de pedidos. Se documentan su propósito, su autorización y su acceso limitado; el plazo exacto de retención sigue pendiente |
| D94 | Las pruebas de D89 son unitarias y en una base desechable con datos ficticios, y cubren la agrupación, la clasificación, el enmascarado, las conexiones prohibidas, el rol superusuario, las filas ocultas por RLS y el bloqueo de escrituras. No autorizan usar bases reales, de desarrollo ni e2e |
| D95 | *Diseño histórico reemplazado por D97: sin identidad global no hay conflictos heredados entre empresas que revisar.* El equipo central de soporte o seguridad designado en D86 también revisa los conflictos heredados de D87. El dueño de la empresa no participa en esa revisión |
| D96 | *Precisada por D176: toda revinculación de un perfil con pedidos exige segunda aprobación.* *Precisada por D174: también rige al separar un perfil de su cuenta.* *Precisada por D171: quien revisó no aprueba.* *Su segunda aprobación interna se retoma en D165.* *Diseño histórico reemplazado por D97: sin cuentas globales no hay revinculación entre historiales.* Volver a vincular cuentas con historiales distintos requiere una segunda aprobación interna |
| D97 | *Precisada por D117: cambio del correo de acceso.* *Precisada y reemplazada en cuanto al identificador por D297.* Identificador y cuentas por empresa: el correo electrónico verificado es el identificador de inicio de sesión y la contraseña la establece el usuario. Las cuentas y credenciales son propias de cada empresa: el correo es único dentro de cada empresa y puede repetirse en empresas distintas. Reemplaza D44, D45, D47, D52, D53, D65, D66, D78, D87, D95 y D96, y en parte D49, D60, D61, D64, D70, D72 y D75 |
| D98 | *Precisada por D153.* *Precisada por D133: código público, corto, único, legible y estable.* *Precisada por D297 en el identificador admitido.* Acceso central: todo el acceso usa la página central, con código de empresa, correo y contraseña. El código identifica el contexto de la cuenta, pero no concede acceso por sí solo. No se usa el subdominio para autenticar al personal. Precisa D43 y D50; reemplaza D48 y D74 |
| D99 | *Reemplazada por D297.* Sin nombre de usuario: no hace falta un nombre de usuario separado para iniciar sesión. Si se conserva como alias visible, no sustituye al correo |
| D100 | *Precisada por D151: crear un perfil de cliente no crea cuenta ni envía invitación.* *D145: la invitación es el enlace de activación; no hay un enlace separado.* *D131: invitaciones de empleados de 72 horas; la vigencia de un enlace de activación distinto de una invitación sigue pendiente. D138: aceptaciones antes de activar.* *Precisada por D119 (rol «Empleado» al crear cuentas de empleados) y D123 (corrección de un correo mal digitado).* *Precisada por D105 y D106: con el cambio de terminología, «dueño o administrador» designa al rol Administrador (antes «Dueño»); la delegación en el administrador de tienda la registra D106.* *Precisada por D297: el Administrador de la empresa puede crear empleados activos con contraseña inicial y sin exigir correo; la regla de que la persona debe elegir su primera contraseña queda reemplazada para esta vía.* Alta de trabajadores y clientes: el dueño o administrador puede crear cuentas de trabajadores y perfiles de cliente dentro de su empresa. La persona recibe un enlace de activación y establece su contraseña; el administrador nunca la ve ni la elige. Reemplaza D59 y D67, y en parte D56, D83 y D85 |
| D101 | *Precisada por D156: el desarrollador no establece contraseñas de cuentas empresariales.* *Precisada por D124: el enlace de restablecimiento dura una hora.* *Precisada por D105 y D106: con el cambio de terminología, «dueño o administrador» designa al rol Administrador (antes «Dueño»); la delegación en el administrador de tienda la registra D106.* Restablecimiento iniciado por el administrador: el dueño o administrador puede iniciar un restablecimiento de contraseña para una cuenta de su empresa. Se envía al correo verificado un enlace de un solo uso y con vencimiento, y la persona elige la nueva contraseña. El administrador nunca ve la contraseña, el hash, el enlace ni el código. Reemplaza D86 y, con D100, D67 |
| D102 | *Precisada por D228: se verifica con un enlace.* *Precisada por D168 y D169.* *Precisada por D151.* *Precisada por D138.* Registro desde el catálogo: los clientes pueden crear su cuenta desde el catálogo durante la compra. La cuenta y el perfil de cliente quedan asociados a la empresa de esa tienda. Precisa D64 |
| D103 | *Precisada por D123: ningún administrador sustituye el correo de acceso de otra persona.* *Precisada por D105 y D106: con el cambio de terminología, «dueño o administrador» designa al rol Administrador (antes «Dueño»); la delegación en el administrador de tienda la registra D106.* Datos que administra la empresa: el dueño o administrador puede ver y administrar los datos de cuentas y clientes de su empresa. No puede consultar credenciales ni acceder a datos de otras empresas. Reemplaza D68 y, en parte, D56 |
| D104 | *Precisada por D107: denegación por defecto en cada operación de la API.* Autorización por permisos: los roles y permisos autorizan las operaciones de la API y el acceso a los datos de clientes; no son solo controles de navegación de la interfaz. Los correos, los datos de contacto y las compras vinculados a personas son datos personales: los permisos limitan su acceso por empresa y por función |
| D105 | *Entrega 1 (sección 8.1): nombre visible «Administrador de la empresa» en la interfaz y en los mensajes de la API; el nombre guardado sigue siendo «Dueño».* *Complementada por D113.* Administración de roles y permisos: la administración de roles y permisos queda reservada al administrador de la empresa (el rol antes llamado «Dueño», clase interna `dueno`). La API y la web ya la reservan a la clase `dueno` (D15, secciones 5.9 y 5.10); el nombre visible «Administrador» no estaba implementado al aprobarla. Precisa D15 |
| D106 | *Precisada por D155: `clientes.gestionar` no es predeterminado de la Encargada.* *Entrega 1 (sección 8.1), probada en una base desechable: rol predeterminado «Administrador de tienda» con `empleados.gestionar`, `clientes.registrar` y `clientes.gestionar`; edición y desactivación de cuentas de empleados comunes y alta y actualización de perfiles de clientes en el código; creación de cuentas y restablecimientos diferidos a la entrega 7; desactivación de perfiles bloqueada por falta de reglas.* *Precisada por D113, D120 y D127.* Administrador de tienda: el administrador puede delegar tareas mediante un rol explícito de administrador de tienda. Dentro de su empresa, este rol puede crear, editar y desactivar cuentas de trabajadores; iniciar el restablecimiento de sus contraseñas sin verlas ni elegirlas; y crear o actualizar perfiles de clientes. El administrador de la empresa asigna y revoca este rol. Los demás roles no reciben estos permisos por defecto. Reemplaza en parte D15 (administrar usuarios ya no queda reservado solo al administrador en lo que se refiere a las cuentas de trabajadores) y amplía D100, D101 y D103 |
| D107 | *Precisada por D155: `clientes.gestionar` se valida en la API también cuando se asigna a la Encargada.* *Entrega 1 (sección 8.1): `PermisosGuard` deniega toda ruta autenticada sin una marca de permiso o `@SoloSesion`.* *Precisada por D153: el código de empresa no concede acceso.* Autorización en la API: toda autorización se aplica en la API, en cada operación, con denegación por defecto. La interfaz no es el control de seguridad. La API ya autoriza por permisos (`@Permiso` y `PermisosGuard`), pero la documentación no demuestra que todas las operaciones denieguen por defecto. Precisa D104 |
| D108 | *Precisada por D152: el MFA también se exige a la clase `desarrollador`, que no es administradora de empresa.* *Precisada por D114 y D148: solo el Administrador de la empresa y el Administrador de tienda son cuentas administrativas de empresa.* MFA de cuentas administrativas: las cuentas administrativas deben usar autenticación multifactor. D109 incluye en ellas al administrador y al administrador de tienda |
| D109 | *Implementada y probada en una base desechable, sin configurar ni probar con Google real (sección 8.28).* Google: Google es un método de inicio de sesión opcional, además del correo y la contraseña. La identidad de Google se vincula a una cuenta de empresa después de que la persona autentique esa cuenta; no se vinculan cuentas automáticamente solo porque coincida el correo. La vinculación usa el identificador estable `sub` de OpenID Connect. El administrador y el administrador de tienda deben usar MFA también al ingresar con Google. Resuelve la suspensión de D46 y D62 |
| D110 | *Precisada por D167.* *Precisada por D154: el teléfono de un perfil inactivo puede usarse en otro perfil.* Teléfono: el teléfono no se usa para iniciar sesión ni como identificador global compartido entre empresas. Puede conservarse como dato de contacto del perfil de cliente dentro de cada empresa. Para una entrega puede solicitarse en el pedido cuando sea necesario; no es un requisito universal para crear una cuenta |
| D111 | *Precisada por D154.* Formato del teléfono de contacto: en Colombia, el formulario puede sugerir `+57`, admitir otros países y guardar el teléfono en formato normalizado. Solo se verifica si se utiliza para códigos o comunicaciones que requieran confirmar el número |
| D112 | *Complementada por D115, que define cómo se manejan los teléfonos heredados. D147 separa el diseño de la migración de esta herramienta, que queda sin uso.* Auditoría 28a: la auditoría 28a existente, diseñada para colisiones de identidades globales por teléfono, no se ejecutará para preparar fusiones entre cuentas. Si se necesita limpiar teléfonos de contacto, debe hacerse dentro del alcance de cada empresa y con un propósito definido; no se reutiliza para ello la copia de auditoría anterior. La herramienta no se ha ejecutado y nunca se creó una copia |
| D113 | *Entrega 1 (sección 8.1): permisos y alcance implementados para editar y desactivar; la creación con el rol «Empleado» queda para la entrega 7.* *Precisada por D119, D120, D127 y D128.* Permisos del administrador de tienda: puede gestionar cuentas de trabajadores y perfiles de clientes dentro de su empresa, con permisos específicos. La administración y la asignación de roles siguen reservadas al Administrador de la empresa. Al crear una cuenta de trabajador, el administrador de tienda puede usar el rol predeterminado limitado, pero no elegir ni cambiar roles. Complementa D105 y precisa D106 |
| D114 | *Ampliada por D152 a la clase `desarrollador`.* *Precisada por D121.* MFA administrativo: se exige MFA antes de permitir el acceso al panel a los roles Administrador de la empresa y Administrador de tienda. Se prefieren las passkeys y se ofrece TOTP como alternativa. Se entregan códigos de recuperación de un solo uso y se define un proceso seguro para recuperar el acceso si se pierde el segundo factor. Ningún usuario puede desactivar sin verificación el MFA de otro. Precisa D108 y D109 |
| D115 | *Precisada por D125; reemplazada en parte por D132: solo la persona titular confirma el país.* Teléfonos heredados: no se ejecuta la auditoría 28a ni se fusionan cuentas por coincidencias de teléfono. Los teléfonos se conservan como datos de contacto separados por empresa. No se asigna automáticamente `+57` a los números heredados; se normalizan solo después de que la persona o la empresa confirme el país. Mantiene D112 y define cómo se manejan esos datos heredados; precisa D110 y D111 |
| D116 | *Precisada por D122.* Invitación del primer Administrador: la invitación ligada al teléfono se sustituye por un enlace enviado al correo verificado. Se mantiene la vigencia aprobada de 24 horas (D17, D85). El enlace es aleatorio, de un solo uso y queda invalidado al aceptarse o al vencer. Reemplaza en parte D17 (vínculo con el teléfono y canal que comprueba su control); se relaciona con D97 y D100 |
| D117 | *Precisada por D156.* *Precisada por D123, D124, D130 y D135.* Cambio del correo de acceso: HU-23 se retira en lo que respecta a cambiar el teléfono como identificador de acceso. Para cambiar el correo de acceso se exige reautenticación, se verifica el correo nuevo y se notifica al correo anterior. Hasta completar la verificación, el correo vigente sigue siendo el identificador; si la verificación falla o vence, no se cambia. Precisa D97 y D100 y aplica D60 (el correo se verifica antes de usarse para iniciar sesión) |
| D118 | *Entrega 1 (sección 8.1): implementado en la interfaz sin cambiar datos guardados.* *Confirmada por D126.* Nombre visible del rol: en la interfaz y en la documentación vigente se usa «Administrador» para el rol antes llamado «Dueño», y se distingue «Administrador de la empresa» de «Administrador de tienda». No se renombran claves internas, como la clase `dueno`, la clave de rol predeterminado `dueno`, el ámbito de permisos `dueno`, los permisos, las rutas, los identificadores de base de datos ni las referencias históricas; cualquier cambio técnico de esos elementos requiere una decisión de implementación aparte. Formaliza la nota de terminología del 2026-12-02 |
| D119 | *Entrega 1 (sección 8.1): rol predeterminado «Empleado» creado, sin permisos.* *Precisada por D128.* Rol predeterminado «Empleado»: se crea un rol limitado «Empleado», con solo las funciones básicas. El Administrador de la empresa asigna después cualquier rol más específico. El Administrador de tienda no asigna roles ni permisos. Es el rol predeterminado limitado de D113 |
| D120 | *Entrega 1 (sección 8.1): implementado para consultar, editar y desactivar empleados comunes.* *Precisada por D127.* Alcance del Administrador de tienda: su gestión de cuentas se limita a empleados comunes de su empresa; no incluye clientes, desarrolladores ni otros administradores. Sus permisos para gestionar cuentas y para gestionar perfiles de clientes están separados, y no se reutiliza `usuarios.gestionar` si permite administrar roles. La API verifica el permiso y la empresa propietaria del dato en cada solicitud. Precisa D106 y D113 |
| D121 | *Precisada por D237 y D239.* *Precisada por D129.* Recuperación del MFA: primero se intenta recuperar el acceso con otra passkey registrada o con un código de recuperación de un solo uso. Si la persona perdió todos sus factores, interviene el soporte central mediante verificación de identidad y registro del caso. El Administrador de tienda no puede desactivar el MFA de otra persona; el Administrador de la empresa tampoco puede hacerlo sin pasar por el procedimiento de verificación. Precisa D114 |
| D122 | Aceptación de la invitación del primer Administrador: la invitación se envía al correo proporcionado al crear la empresa. La persona demuestra que controla ese correo al aceptar el enlace; al aceptarlo configura su contraseña y su MFA, y la cuenta se activa después de completar esos pasos. El enlace sigue siendo aleatorio, de un solo uso y con vigencia de 24 horas. En D116, «correo verificado» significa verificado durante la aceptación, no antes de que exista la cuenta. Precisa D116 y D17 |
| D123 | *Precisada por D156: tampoco el desarrollador sustituye el correo de acceso de otra persona.* Correo de acceso de otra persona: cada usuario cambia su propio correo tras reautenticarse y verificar la nueva dirección. Un administrador puede iniciar un restablecimiento o reenviar una invitación, pero no sustituir el correo de acceso de otra persona. Si se digitó mal el correo y la persona no puede acceder, se revoca la invitación y se envía otra a la dirección corregida. El correo vigente permanece hasta que se confirme el nuevo. Precisa D103 y D117 |
| D124 | *Reemplazada en parte por D131: las 24 horas valen solo para la invitación del primer Administrador; las demás invitaciones de empleados duran 72 horas. Precisada por D130.* Vigencia de enlaces: los enlaces de restablecimiento de contraseña duran una hora, son de un solo uso y quedan invalidados después de usarse o vencer. Las invitaciones de alta conservan las 24 horas aprobadas. El enlace para verificar un cambio de correo es de un solo uso y tiene vencimiento; el valor de esa vigencia sigue pendiente. Precisa D101 y D117 |
| D125 | *Precisada por D132.* Teléfonos de contacto heredados: no se infiere el país por la longitud ni se agrega `+57` automáticamente. Cuando sea necesario actualizar un teléfono de contacto, se pide a la persona que seleccione el país y confirme el número. Se guardan el país confirmado, el número normalizado y cuándo se confirmó. El teléfono sigue siendo un contacto propio de cada empresa y no sirve para identificar ni fusionar cuentas. No se ejecuta la auditoría 28a. Precisa D115 y reemplaza, para cualquier uso, el criterio heurístico de 10 dígitos de la auditoría |
| D126 | *Entrega 1 (sección 8.1): nombres visibles implementados.* Terminología vigente: se usan «Administrador de la empresa» y «Administrador de tienda» para distinguir los dos roles. Se mantienen las decisiones históricas y las claves técnicas como `dueno`. No se cambian nombres técnicos ni identificadores; cualquier cambio técnico requiere una decisión y una implementación separadas. Confirma D118 |
| D127 | *Precisada por D155.* *Entrega 1 (sección 8.1), probada en una base desechable: implementado con `empleados.gestionar` y `clientes.gestionar` (ámbito de negocio).* Clase y permisos del Administrador de tienda: pertenece a la clase técnica `empleado`. Tiene permisos separados para gestionar cuentas de empleados comunes y perfiles de clientes de su empresa. No puede administrar ni asignar roles. No incluye clientes, desarrolladores ni otros administradores. La API valida permisos y empresa en cada solicitud; no se reutiliza `usuarios.gestionar` si permite administrar roles. Precisa D106, D113 y D120 |
| D128 | *Entrega 1 (sección 8.1): implementado; el rol no tiene permisos por defecto.* Rol «Empleado»: da acceso a su propio perfil y a las funciones operativas que le asigne el Administrador de la empresa. No recibe por defecto acceso a cuentas, roles, datos financieros ni datos de clientes. El Administrador de la empresa asigna roles. Precisa D119 |
| D129 | *Precisada por D237 y D239.* *Precisada por D156.* Recuperación del MFA: sigue el procedimiento de D86: primero otra passkey, un código de recuperación o una sesión activa con reautenticación. Si no hay ningún factor disponible, interviene el soporte central con revisión manual, verificación de identidad y registro de quién atendió, el método, el resultado y la fecha. No se pide documento de identidad rutinariamente. Al recuperar la cuenta se revocan el factor perdido y las sesiones activas, y se exige configurar un factor nuevo. El Administrador de tienda no desactiva el MFA de otra persona, y el Administrador de la empresa no lo hace sin verificación. Precisa D121 y retoma D86 para el MFA |
| D130 | Vigencia del cambio de correo: el enlace de verificación dura una hora y es de un solo uso. Una nueva solicitud invalida el enlace anterior. El correo vigente no cambia hasta verificar el nuevo. Precisa D117 y D124 |
| D131 | *Precisada por D145: no hay enlace de activación separado.* Vigencia de invitaciones: la invitación del primer Administrador conserva 24 horas. Las invitaciones de los demás empleados duran 72 horas, conforme a D83. Las 24 horas no se extienden a todas las invitaciones. Si existe un enlace de activación distinto de una invitación, su vigencia queda pendiente hasta que se defina. Reemplaza en parte D124 y confirma D83 y D85 |
| D132 | Confirmación del país de teléfonos heredados: solo la persona titular confirma el país. La empresa puede sugerir o precargar uno, pero no confirmarlo en nombre de la persona. Se registran el país, el número normalizado, la fecha y el origen de la confirmación. Reemplaza en parte D115 (confirmación por la empresa) y precisa D125 |
| D133 | *Precisada por D153.* *Precisada por D146: formato canónico.* Código de empresa: es un código público, corto, único, legible y estable, distinto del identificador interno de base de datos. Puede seguir un formato como `super-toys`; no es secreto ni sustituye la contraseña. La persona puede reutilizar empresas recientes sin omitir la autenticación ni la validación de su membresía. Las reglas de formato y longitud siguen pendientes. Precisa D98 |
| D134 | *Precisada por D292.* *Precisada por D236.* *Precisada por D147: plan de migración por etapas.* Migración de las cuentas actuales: la fase 28 se replanifica para el modelo de cuentas por empresa. No se ejecuta 28a ni se migra a identidades globales. Compras, membresías e historial siguen ligados a su empresa. Las cuentas con correo conocido usan verificación y activación; las que no tienen correo se resuelven con una sesión válida o mediante revisión central, sin inferir identidad por teléfono. El proceso técnico lo define D147 y está implementado en la entrega 9 (sección 8.27) |
| D135 | *Precisada por D237 y D239.* *Precisada por D156.* Pérdida del acceso al correo: si la persona conserva una sesión y un factor válido, puede cambiar el correo con reautenticación y verificación del nuevo. Si perdió el correo y todos los factores, se usa la revisión manual central de D86; el Administrador de tienda no cambia el identificador de acceso. Se notifica el cambio al correo anterior cuando sea posible y se revocan las sesiones después de una recuperación de alto riesgo. Precisa D117 y D123 |
| D136 | Varias empresas en el navegador: se permiten sesiones independientes para empresas distintas. El contexto de empresa se separa por pestaña y la membresía se valida en cada solicitud. No se usa un estado compartido del navegador que pueda cambiar la empresa activa en otras pestañas. Reemplaza D74 |
| D137 | *Precisada por D164, D165 y D167.* *Precisada por D161: el enlace heredado por teléfono de HU-12 se sustituye antes de habilitar el registro nuevo.* *Precisada por D154: desactivar un perfil no vincula ni desvincula cuentas.* *Precisada por D151.* Vinculación de registros de clientes: no se vincula automáticamente por coincidencia de teléfono o de correo guardado. La persona inicia sesión en la cuenta de esa empresa y confirma que reclama el perfil. Si el registro solo tiene un teléfono no verificado o hay una colisión, queda sin vincular hasta una revisión. No se fusionan historiales automáticamente. Precisa D72 |
| D138 | *Precisada por D235.* *Precisada por D166 y D168.* Aceptaciones durante la activación y el registro: se exige aceptar los términos y el aviso de tratamiento de datos antes de activar la cuenta o completar el registro de compra, y se confirma el nombre cuando corresponda. La autorización de promociones es independiente, opcional, desmarcada por defecto y no condiciona la compra. Se registran la versión del texto, la fecha, la empresa y la finalidad. Los textos finales siguen sujetos a revisión jurídica. Precisa D79, D100 y D102 |
| D139 | Sexta sesión: al alcanzar el máximo aprobado de cinco sesiones se rechaza la nueva y se indica cómo cerrar una existente; no se cierra silenciosamente la más antigua. Se guardan solo metadatos mínimos para reconocer y revocar sesiones, sin huellas persistentes del dispositivo. Precisa D82 |
| D140 | *Precisada por D150.* Revisión de textos legales: los términos, el aviso y la política de tratamiento y los textos de promociones se revisan jurídicamente para Colombia antes de producción. La autorización de promociones identifica finalidades y canales y conserva evidencia de aceptación y retiro. Ningún texto legal se da por definitivo ni se afirma cumplimiento jurídico. Precisa D9 y D79 |
| D141 | *Precisada por D166.* Canales de promociones: se empieza con correo. WhatsApp o SMS se añaden solo con autorización separada para el canal y la empresa. Esa autorización se puede retirar sin cerrar la cuenta ni impedir compras. Precisa D79 |
| D142 | *Precisada por D224: «por operación» no es un total por empresa que bloquee credenciales.* *Precisada por D168.* *Precisada por D149: D80 se conserva como límite inicial.* Límites de intentos: límites separados por cuenta, IP y operación, con demoras progresivas y respuestas que no revelan si el correo está registrado. Se evitan los bloqueos largos basados solo en IP. Los umbrales numéricos se fijan con métricas reales y siguen pendientes. Precisa D57 y D80 |
| D143 | Código de resultado de compra: vigencia de 10 minutos, de un solo uso y asociado a la tienda y al pedido. Al vencer, se puede emitir otro sin duplicar el pedido. Precisa D73 |
| D144 | *Precisada por D164.* País y proveedores: Colombia es el alcance inicial de operación. Para el correo transaccional se elige un proveedor con gestión de entregabilidad, rebotes y notificaciones de seguridad. SMS queda sin proveedor mientras el teléfono no sea método de acceso ni de recuperación. Los proveedores concretos y cualquier expansión a otros países siguen pendientes. Precisa D84 |
| D145 | Invitación y activación: no hay un enlace de activación separado: la invitación es el enlace de activación. Su vigencia es la existente: 24 horas para el primer Administrador y 72 horas para las invitaciones de empleados (D131). Al aceptarla se verifica el control del correo, y la persona configura su contraseña y, si corresponde, su MFA; la cuenta no se activa antes de completar esos pasos. Estos plazos no se extienden a otros tipos de enlace. Precisa D100, D122 y D131 |
| D146 | *Precisada por D153: código inicial de las empresas existentes y nombres reservados.* Formato del código de empresa: el formato canónico es de 3 a 40 caracteres ASCII en minúsculas, con letras, números y guiones, que empieza y termina en letra o número. Es único y estable, no es secreto ni factor de autenticación y no es el ID interno de base de datos. Al crear una empresa puede usarse el mismo valor inicial para el subdominio y el código, pero son conceptos separados: cambiar el subdominio no cambia el código de acceso. Un código retirado no se reutiliza por otra empresa. Precisa D98 y D133 |
| D147 | *Precisada por D292.* *Precisada por D235, D236 y D237.* *Entrega 9 (sección 8.27): implementada y probada en una base desechable, sin ejecutar en ningún entorno.* Plan de migración de las cuentas actuales: reemplaza el plan técnico anterior de la fase 28 por una migración al modelo de cuentas por empresa, sin ejecutar 28a, sin identidades globales y sin fusionar cuentas por teléfono; cuentas, relaciones, pedidos e historial se conservan dentro de cada empresa. Las cuentas con correo comprobable reciben una invitación y verifican el correo antes de activar el acceso nuevo; las cuentas sin correo se actualizan con una sesión válida y reautenticación, y sin sesión ni factores pasan a soporte central (D86, D129, D135). Ningún administrador sustituye el correo de acceso de otra persona. El despliegue es reversible y por etapas: copia de seguridad restaurable, validación previa en un entorno aislado con datos ficticios, migración por empresa, comprobación de conteos y relaciones, registro de resultados y procedimiento de reversión. Los casos ambiguos se bloquean para revisión, sin adivinar identidades ni fusionar historiales. El diseño de la migración es independiente de la herramienta de auditoría antigua, que queda sin uso (D112, D115). Precisa D134 |
| D148 | *Precisada por D239.* *Precisada por D170.* *Precisada por D165.* *Precisada por D156: el desarrollador no obtiene acceso comercial por defecto.* *Precisada por D152: el MFA se exige también a los desarrolladores, sin hacerlos administradores de empresa.* Cuentas administrativas: las únicas cuentas administrativas de empresa son el Administrador de la empresa y el Administrador de tienda. El desarrollador de plataforma pertenece a un ámbito separado y no cuenta como administrador de empresa. El soporte central es una función operativa restringida, no un rol con acceso a los datos comerciales de las empresas. Precisa D108 y D114 |
| D149 | *Precisada por D223 a D225 y D227: se mantiene.* Límites de intentos vigentes: D80 se conserva como límite vigente inicial: cinco fallos por cuenta en 15 minutos, con demoras progresivas. D142 añade límites separados por IP y por operación, cuyos umbrales numéricos se calibran con métricas. Las protecciones de D80 no se reducen sin evidencia y una decisión aprobada. Precisa D80 y D142 |
| D150 | Textos legales como requisito de producción: los términos, el aviso y la política de tratamiento y la autorización de promociones requieren revisión jurídica para Colombia antes de producción. No se redactan ni se declaran definitivos en esta documentación. La autorización de promociones sigue separada, opcional, desmarcada por defecto y con evidencia de versión, aceptación y retiro. Precisa D138 y D140 |
| D151 | *Precisada por D176 y D181: un perfil con pedidos, o cuyo contacto cambió alguna vez, solo lo vincula el soporte.* *Precisada por D175 y D178: un perfil separado, o con el contacto cambiado durante un reclamo, solo lo vincula el soporte.* *Precisada por D174: una cuenta con perfil no puede reclamar otro.* *Precisada por D172.* *Precisada por D164 y D165.* *Entrega 8 (sección 8.8): el reclamo con prueba de control del correo de contacto vincula el perfil; los casos en revisión los resuelve el soporte central (D165, D170 a D172, sección 8.9).* *Precisada por D161: requisito previo del registro nuevo de clientes.* *Precisada por D154: perfiles inactivos.* Reclamo de perfiles de cliente creados por la empresa: crear el perfil no crea una cuenta ni envía invitación. La persona puede reclamarlo al iniciar sesión o registrarse, si confirma expresamente que lo reclama y demuestra control de un contacto que ya estaba registrado y es verificable en ese perfil, por ejemplo mediante un código de un solo uso enviado al correo registrado. La coincidencia de datos por sí sola no basta. Si el contacto no estaba verificado, no puede verificarse o existe un conflicto, los registros se mantienen separados y el caso pasa a revisión; no se vinculan automáticamente. Precisa D72, D100, D102 y D137 |
| D152 | *Precisada por D156.* MFA de la clase `desarrollador`: se exige MFA antes de permitir que una cuenta de esa clase entre al panel, por sus privilegios elevados. La clase y el ámbito de desarrollador siguen separados de los administradores de empresa (D148): esta decisión amplía el requisito de MFA a los desarrolladores sin convertirlos en administradores de empresa. Precisa D108, D114 y D148 |
| D153 | Código inicial y nombres reservados: el subdominio actual se usa como código inicial solo si cumple D146 y no está reservado por D21; en caso contrario, un operador asigna un código válido, único y estable. Al código se le aplica la lista de nombres reservados de D21. El código sigue siendo público, no secreto y no concede acceso; cada solicitud valida la membresía y los permisos correspondientes. Precisa D21, D98, D107, D133 y D146 |
| D154 | *Precisada por D167.* *Precisada por D157, D158 y D159. Entrega 1 (sección 8.1): desactivación, reactivación, pedidos e historial con el perfil inactivo y auditoría implementados y probados en una base desechable; la migración del historial no se ha aplicado en ninguna base real.* Perfiles de clientes inactivos: desactivar un perfil de cliente conserva el perfil y su historial de pedidos; no borra datos. La cuenta de acceso vinculada sigue funcionando, pero no puede comprar usando ese perfil mientras esté inactivo. El Administrador de la empresa puede reactivarlo. Un teléfono de contacto asociado a un perfil inactivo puede reutilizarse en otro perfil; el teléfono no identifica ni vincula cuentas. El reclamo de perfiles sigue D151. Precisa D110, D111, D137 y D151 y HU-21 |
| D155 | *Precisada por D157: con el permiso, la Encargada desactiva perfiles, pero no los reactiva.* *Entrega 1 (sección 8.1): cumplido y probado.* `clientes.gestionar` y el rol Encargada: el permiso no se asigna por defecto al rol Encargada. El Administrador de la empresa puede asignarlo explícitamente a ese rol en su empresa. El permiso sigue limitado a la empresa y se valida en la API. Precisa D106, D107 y D127 y HU-21 |
| D156 | *Precisada por D160. Implementada: la entrega 7 retiró los flujos heredados (sección 8.7) y el desarrollador solo conserva los permisos de plataforma del catálogo (sección 8.29).* Desarrollador y credenciales de cuentas empresariales: el desarrollador no puede establecer contraseñas ni sustituir el correo de acceso de cuentas empresariales. La recuperación se hace por los flujos aprobados o, si no hay factores disponibles, por el soporte central conforme a D129 y D135. La clase `desarrollador` mantiene el MFA de D152 y no obtiene acceso comercial por defecto. Precisa D101, D117, D123, D129, D135, D148 y D152 |
| D157 | *Entrega 1 (sección 8.1): implementada y probada en una base desechable.* Reactivación de perfiles de clientes: `POST /api/ventas/clientes/:id/reactivar` queda reservada al Administrador de la empresa. La desactivación sigue disponible para quien tenga `clientes.gestionar`. La API verifica el permiso, la clase de quien actúa y la empresa propietaria del perfil. Precisa D154 y D155 |
| D158 | *Entrega 1 (sección 8.1): implementada y probada en una base desechable.* Pedidos e historial de un perfil inactivo: el perfil no puede usarse para crear pedidos nuevos. Desactivarlo no cancela ni modifica pedidos existentes ni pendientes. La persona que conserva acceso a la cuenta puede consultar su historial de pedidos asociado a ese perfil, aunque esté inactivo. Precisa D154 y HU-19 |
| D159 | *Entrega 1 (sección 8.1): implementada y probada en una base desechable; migración sin aplicar en ninguna base real.* Auditoría del estado de los perfiles: se registra quién desactivó o reactivó cada perfil y cuándo, sin credenciales ni datos innecesarios. Precisa D154 |
| D160 | *Vigente: la marca existe; los controles efectivos llegan con la entrega 7.* Flujos heredados: `@FlujoHeredado` es solo una marca documental, no un control de acceso. D156 no se declara implementada mientras el desarrollador pueda usar esos flujos. La entrega 7 debe retirar esa capacidad mediante controles efectivos en la API cuando estén disponibles los flujos de reemplazo. No se crea un mecanismo alternativo de credenciales. Precisa D156 |
| D161 | *Precisada por D169.* *Implementada en la entrega 8: ninguna ruta vincula por coincidencia y el reclamo de D151 sustituye el enlace heredado (sección 8.8).* Enlace automático por teléfono de HU-12: se conserva como código heredado solo mientras esté vigente el flujo anterior, y el registro nuevo no puede usarlo. La entrega 8 lo sustituye por el reclamo confirmado de D151; esa sustitución es requisito previo para habilitar el registro nuevo de clientes. Precisa D137, D151 y HU-12 |
| D162 | *Vigente: procedimiento de la sección 8.1.* Historia de migraciones: `20270107120000_roles_administrador_tienda` y `20270108120000_permiso_clientes_gestionar` se conservan intactas. Antes de desplegar se comprueba el historial de migraciones de cada entorno, y el despliegue se detiene si alguno aplicó la versión editada de la primera migración, hasta acordar su reconciliación. Se aplica con el procedimiento de la sección 8.1 |
| D163 | *Aprobada el 2026-12-03, al implementar la entrega 4; implementada como infraestructura (sección 8.4).* Cookie de sesión por empresa y contexto por pestaña: en el origen central, cada empresa tiene su propia cookie de sesión `HttpOnly`, `Secure` y `SameSite=Lax`, sin `Domain`, cuyo nombre incluye el código público de la empresa. Cada pestaña guarda solo el código de empresa en `sessionStorage` y lo envía en un encabezado para elegir cuál de sus cookies usa la solicitud. El encabezado no autoriza: la API valida en cada solicitud la sesión, la cuenta, la membresía, la empresa y los permisos. Límite: una sesión por empresa en cada navegador. Precisa D50 (sección 3.3) y D136 |
| D164 | *Precisada por D181.* *Aprobada el 2026-12-14; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real) (sección 8.8).* Contacto verificable del perfil de cliente: el perfil puede guardar un correo de contacto opcional, separado del correo de acceso. Un correo ingresado por la empresa no cuenta como verificado hasta que la persona demuestre control mediante un código de un solo uso. Un perfil sin contacto verificable no se puede reclamar automáticamente. Precisa D137, D144 y D151 |
| D165 | *Precisada por D175 y D178.* *Precisada por D174: el reclamo ordinario ya no separa perfiles de otra cuenta; eso exige una corrección aparte (sección 8.10).* *Precisada por D170 a D172.* *Aprobada el 2026-12-14; implementada: la entrega 8 separa y registra los casos, y el soporte central los resuelve con revisión, segunda aprobación y auditoría (sección 8.9), probada en una base desechable (migración `20270118120000_soporte_reclamos_rechazos` sin aplicar en ninguna base real). La designación de las personas es operativa.* Revisión de reclamos conflictivos: los casos no resolubles automáticamente se mantienen separados y pasan al soporte central de seguridad. Se registran responsable, evidencia revisada, decisión y fecha. Si se pretende volver a vincular cuentas con historiales distintos, se exige una segunda aprobación interna, de acuerdo con D96. La empresa no decide y el sistema no fusiona perfiles ni historiales automáticamente. Precisa D137, D148 y D151 y retoma la segunda aprobación de D96 |
| D166 | *Aprobada el 2026-12-14; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real); no existe ningún envío de promociones (sección 8.8).* Alcance de la autorización de promociones: la autorización es opcional y corresponde a la persona como cliente de una empresa y un perfil específicos. Es independiente de los términos necesarios para comprar, se puede retirar y no se concede por ser empleado, registrarse o comprar. Precisa D79, D138 y D141 |
| D167 | *Precisada por D173: el registro interno ya no guarda el número.* *Aprobada el 2026-12-14; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real); el registro interno se consulta con un permiso propio de operador (sección 8.9).* Teléfono duplicado: el alta o la actualización de un perfil de cliente con un teléfono en uso se rechaza con una respuesta genérica que no revela la identidad ni los datos del otro perfil. El detalle queda disponible solo en registros internos autorizados. Precisa D110, D137 y D154 |
| D168 | *Precisada por D226 y D228: el registro usa un enlace.* *Aprobada el 2026-12-14; implementada en la entrega 8, probada en una base desechable (migración sin aplicar en ninguna base real) (sección 8.8).* Registro pendiente repetido: una solicitud no verificada no puede cambiar la contraseña ni sustituir datos de acceso. Se mantiene como máximo un registro pendiente por empresa y correo normalizado, la respuesta es genérica y el reenvío del código está limitado. La persona fija o cambia la contraseña solo después de demostrar control del correo. Precisa D102, D138 y D142 |
| D169 | *Aprobada el 2026-12-14; implementada en la entrega 8 y probada en una base desechable (sección 8.8).* Dominio central disponible: con el dominio central configurado, toda compra usa ese flujo. Si el flujo central no está disponible o falta una dependencia requerida, la compra falla de forma cerrada y se explica que se debe intentar después. No se vuelve a HU-12 ni a una compra local. Precisa D58, D102 y D161 |
| D170 | *Aprobada el 2026-12-14; implementada, probada en una base desechable (migración `20270118120000_soporte_reclamos_rechazos` sin aplicar en ninguna base real) (sección 8.9).* Soporte central restringido: la revisión de los reclamos conflictivos corresponde a una función central de seguridad, separada de las empresas y del desarrollador. Solo accede a los reclamos y a los datos mínimos para resolverlos; no obtiene acceso general a pedidos ni a datos comerciales. Precisa D148 y D165 |
| D171 | *Su alcance lo amplía D176: todo perfil con pedidos exige otra persona, también en el primer vínculo.* *Precisada por D176.* *Precisada por D174: quien propone una corrección tampoco la aprueba.* *Aprobada el 2026-12-14; implementada, probada en una base desechable (migración `20270118120000_soporte_reclamos_rechazos` sin aplicar en ninguna base real) (sección 8.9).* Separación de revisiones: una persona revisa el caso y, cuando la vinculación implica historiales distintos, otra persona debe aprobarla. No puede aprobar quien hizo la revisión inicial. Precisa D96 y D165 |
| D172 | *Aprobada el 2026-12-14; implementada, probada en una base desechable (migración `20270118120000_soporte_reclamos_rechazos` sin aplicar en ninguna base real) (sección 8.9).* Evidencia de los reclamos: se prioriza demostrar control del contacto verificable que ya constaba en el perfil. Sin evidencia suficiente, el caso permanece pendiente y los perfiles siguen separados. No se solicitan documentos de identidad como requisito rutinario. Precisa D86, D151 y D165 |
| D173 | *Aprobada el 2026-12-14; implementada, probada en una base desechable (migración `20270118120000_soporte_reclamos_rechazos` sin aplicar en ninguna base real) (sección 8.9).* Minimización de los rechazos telefónicos: el registro interno no conserva el teléfono completo. Usa un HMAC con clave para correlacionar eventos sin revelar el número, con la empresa y la versión de la clave. El periodo de retención queda pendiente y debe definirse antes de producción. Precisa D167 |
| D174 | *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270119120000_correccion_vinculo_perfil` sin aplicar en ninguna base real) (sección 8.10). Su operación de separar con la prueba de otra persona quedó retirada: hoy se revincula en un solo paso o separa la propia cuenta (sección 8.11).* *Precisada por D175 a D178.* Un perfil por cuenta: una cuenta de cliente solo puede tener un perfil por empresa. Si ya tiene uno, se rechaza cualquier reclamo ordinario de otro: la cuenta conserva su perfil, el otro sigue separado y sin vincular, y ni pedidos ni historiales cambian o se fusionan. El flujo ordinario de reclamos no puede separar un perfil de su cuenta. Un vínculo actual equivocado se corrige solo con una operación excepcional del soporte central, aparte del reclamo, que registra evidencia, responsable, motivo y fecha; si implica cuentas con historiales distintos, exige la segunda aprobación de D96. La empresa no puede ordenar ni ejecutar esa corrección. Precisa D96, D151, D165 y D171 |
| D175 | *Precisada por D180.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270120120000_revinculacion_y_contacto_perfil` sin aplicar en ninguna base real) (sección 8.11).* Revinculación solo por soporte: un perfil separado solo puede volver a vincularse mediante el soporte central; nunca por el reclamo normal ni por la empresa. Precisa D151, D165 y D174 |
| D176 | *Precisada por D184: su primer vínculo también se avisa.* *Se aplica sin excepciones, también al primer vínculo y con el contacto cambiado (sección 8.12).* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270120120000_revinculacion_y_contacto_perfil` sin aplicar en ninguna base real) (sección 8.11).* Perfil con pedidos: toda revinculación de un perfil que tenga pedidos requiere la aprobación de una segunda persona, distinta de quien propone la corrección. Precisa D96, D171 y D174 |
| D177 | *Precisada por D179, D180 y D182.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270120120000_revinculacion_y_contacto_perfil` sin aplicar en ninguna base real) (sección 8.11).* Separación a solicitud de la cuenta vinculada: para separar un vínculo sin transferir el perfil, la cuenta actualmente vinculada debe solicitarlo explícitamente, reautenticarse y confirmar la solicitud usando su correo de acceso verificado. El soporte ejecuta la separación y, si el perfil tiene pedidos, se requiere una segunda aprobación. Esto no otorga el perfil a otra cuenta ni mueve pedidos. Sin esa confirmación, el vínculo no cambia. Precisa D172 y D174 |
| D178 | *Precisada por D181.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270120120000_revinculacion_y_contacto_perfil` sin aplicar en ninguna base real) (sección 8.11).* Cambios del contacto del perfil: se registra de forma inmutable quién cambió el correo de contacto y cuándo, sin exponer el correo completo al soporte. Un cambio del contacto durante un reclamo invalida el código pendiente y requiere revisión del soporte; no produce una vinculación automática. Precisa D151, D164, D165 y D172 |
| D179 | *Precisada por D183.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270121120000_retiro_avisos_y_segunda_aprobacion` sin aplicar en ninguna base real) (sección 8.12).* Retiro de una solicitud: la persona puede retirar una solicitud de separación mientras siga pendiente. Se reautentica como en D182, sin un código adicional al correo (D183). Una operación ya ejecutada no se cancela; cualquier cambio posterior requiere una nueva corrección por soporte. Precisa D177 |
| D180 | *Precisada por D184 y D185.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270121120000_retiro_avisos_y_segunda_aprobacion` sin aplicar en ninguna base real) (sección 8.12).* Notificaciones: al separar o revincular un perfil, se notifica al correo de acceso verificado de la cuenta afectada y, cuando corresponda, al de la cuenta que lo recibe. También se avisa a la cuenta que recibe un perfil con pedidos en su primer vínculo por el soporte (D184), y la entrega es al menos una vez (D185). El aviso no incluye detalles de pedidos. Precisa D175 y D177 |
| D181 | *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270121120000_retiro_avisos_y_segunda_aprobacion` sin aplicar en ninguna base real) (sección 8.12).* Cambios previos del contacto: si el correo de contacto del perfil cambió desde que se creó el perfil, el reclamo requiere revisión de soporte y no puede completarse por el flujo automático. Precisa D151, D164 y D178 |
| D182 | *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270121120000_retiro_avisos_y_segunda_aprobacion` sin aplicar en ninguna base real) (sección 8.12).* Reautenticación reforzada: para separar un perfil, la cuenta vinculada debe reautenticarse con contraseña y confirmar con el código al correo de acceso verificado; si la cuenta tiene MFA, también debe presentar un factor vigente. Precisa D177 |
| D183 | *Aprobada el 2026-12-15; implementada, sin migración: ya lo cumplía la entrega anterior; probada en una base desechable (sección 8.13).* Retiro de una solicitud pendiente: la cuenta que la inició puede retirarla mientras esté pendiente, con la reautenticación de D182. No requiere un código adicional al correo porque el vínculo no cambia. Una corrección ya ejecutada no se puede retirar; requiere un nuevo caso. Precisa D179 y D182 |
| D184 | *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270122120000_avisos_primer_vinculo` sin aplicar en ninguna base real) (sección 8.13).* Aviso de primer vínculo con pedidos: cuando el soporte complete el primer vínculo de un perfil que tiene pedidos, se envía un aviso al correo de acceso verificado de la cuenta que recibe el perfil. No incluye datos de pedidos. Precisa D176 y D180 |
| D185 | *Precisada por D201: un intento incierto no se reintenta solo.* *Precisada por D186 a D188: la clave de idempotencia es la de cada generación de entrega.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270122120000_avisos_primer_vinculo` sin aplicar en ninguna base real) (sección 8.13).* Entrega de notificaciones: el envío mediante outbox se trata como entrega al menos una vez, con un identificador estable por aviso e idempotencia del proveedor cuando exista. Un duplicado de correo puede ocurrir; nunca debe repetir la corrección del vínculo. Precisa D180 |
| D186 | *Aprobada el 2026-12-15; implementada, probada en una base desechable (sección 8.14).* Límites de personas y reintentos de correo: D80 limita los fallos de verificación de personas. No determina la cantidad de reintentos de entrega del correo: son contadores y políticas separados. Precisa D80, D142 y D185 |
| D187 | *Precisada por D189 y D193.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (sección 8.14).* Calendario de reintentos: los avisos usan reintentos finitos con espera progresiva y variación aleatoria. Los valores iniciales son 60, 300, 900, 3600 y 21600 segundos; se respeta `Retry-After` del proveedor si es mayor. Son valores operativos ajustables con métricas, no una retención ni una regla legal. Precisa D142 y D185 |
| D188 | *Precisada por D190 a D192.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270123120000_reenvio_avisos_vinculo` sin aplicar en ninguna base real) (sección 8.14).* Reenvío por el soporte: al agotar los reintentos automáticos, el aviso queda recuperable por el soporte, con registro de quién solicitó el reenvío y cuándo. Reenviar un aviso no repite la operación de negocio. Precisa D180 y D185 |
| D189 | *Precisada por D196.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (sección 8.15).* Calendario de entrega: como máximo cinco esperas automáticas, con los tiempos iniciales de D187. No se permiten calendarios de hasta diez esperas de 24 horas. La configuración puede ajustarse con métricas, dentro de los límites de D187. Precisa D187 |
| D190 | *Precisada por D195.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270124120000_limites_reenvio_avisos` sin aplicar en ninguna base real) (sección 8.15).* Permiso para reenviar: reenviar avisos de vínculo exige un permiso de operador específico, separado del permiso general para revisar casos. Precisa D170 y D188 |
| D191 | *Precisada por D194.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270124120000_limites_reenvio_avisos` sin aplicar en ninguna base real) (sección 8.15).* Reenvío manual limitado: hasta tres reenvíos manuales por aviso en una ventana móvil de 24 horas, con al menos 15 minutos entre reenvíos. Se registra quién y cuándo solicitó cada intento. Precisa D188 |
| D192 | *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270124120000_limites_reenvio_avisos` sin aplicar en ninguna base real) (sección 8.15).* Destinatario verificado: se reenvía únicamente al correo de acceso verificado de la cuenta destinataria. El soporte no puede escribir ni sustituir la dirección. Si no hay correo verificado, el aviso permanece bloqueado y visible hasta que exista uno. Precisa D180 y D188 |
| D193 | *Precisada por D196.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (sección 8.15).* Variación de espera: se añade una variación aleatoria de hasta 20 % a cada espera de D187, que solo puede alargar el tiempo. Se respeta `Retry-After` cuando sea mayor. Precisa D187 |
| D194 | *Precisada por D197.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270125120000_plazo_proveedor_y_rechazos_reenvio` sin aplicar en ninguna base real) (sección 8.17).* Auditoría de reenvíos rechazados: un reenvío rechazado no consume el límite de reenvíos aceptados ni se cuenta como uno. Los rechazos relevantes para seguridad se registran en una auditoría limitada: operador, aviso, fecha y motivo. No se registran direcciones de correo, códigos, factores ni secretos. Estos registros se limitan para que solicitudes repetidas no saturen la auditoría. Precisa D191 |
| D195 | *Aprobada el 2026-12-15; ya la cumple el código de D190, probado en una base desechable (migración `20270124120000_limites_reenvio_avisos` sin aplicar en ninguna base real) (sección 8.16).* Separación del permiso de reenvío: `plataforma.avisos_vinculo.reenviar` permanece separado de los permisos de administración de empresas. Se conservan las comprobaciones de MFA, segundo factor y límites de reenvío. Ningún permiso se concede ni se combina automáticamente. Precisa D170 y D190 |
| D196 | *Precisada por D198, que aprueba el máximo.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270125120000_plazo_proveedor_y_rechazos_reenvio` sin aplicar en ninguna base real) (sección 8.17).* Alcance de `Retry-After`: se respeta el tiempo indicado por un `Retry-After` válido y nunca se reintenta antes de ese plazo. El límite de D189 aplica al calendario local, no al plazo que pide el proveedor. Si `Retry-After` supera el máximo aprobado para reintentos automáticos, el aviso queda pendiente y señalado para revisión operativa, sin acortar la espera. El valor de ese máximo no está aprobado. Precisa D187, D189 y D193 |
| D197 | *Precisada por D199.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270125120000_plazo_proveedor_y_rechazos_reenvio` sin aplicar en ninguna base real) (sección 8.17).* Detalle de la auditoría de rechazos: los reenvíos rechazados relevantes para seguridad se registran con códigos fijos, solo con operador, aviso, fecha y código de motivo. No se guardan texto libre, correos, códigos de verificación, factores ni secretos. El registro tiene límites para que los rechazos no saturen la auditoría, y un rechazo no consume el límite de reenvíos aceptados. La retención queda pendiente de revisión jurídica. Precisa D194 |
| D198 | *Precisada por D204: la salida de la revisión puede ser conjunta.* *Precisada por D200.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270125120000_plazo_proveedor_y_rechazos_reenvio` sin aplicar en ninguna base real) (sección 8.17).* Umbral y alcance del plazo del proveedor: el máximo inicial para la programación automática es de 24 horas. Nunca se reintenta antes del plazo válido que indique el proveedor. Si el plazo supera 24 horas, el aviso pasa a revisión operativa, sin acortar el plazo ni reintentar antes: las 24 horas son un umbral para revisión, no un permiso para ignorarlo. El mismo plazo bloquea los reenvíos manuales. La fecha límite se guarda en la base y sobrevive al último intento automático y a los reinicios. El calendario de D189 y su variación no cambian. Precisa D189, D191, D193 y D196 |
| D199 | *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270126120000_resultado_incierto_y_plazo_compartido` sin aplicar en ninguna base real) (sección 8.18).* Contador de rechazos suprimidos: se conservan los topes de la auditoría de rechazos: un registro por operador, aviso y código cada 15 minutos, y 20 por operador y código en 24 horas. Al alcanzar un tope no se guardan eventos, datos sensibles ni texto libre: solo aumenta un contador agregado por motivo y ventana de tiempo, sin correos, códigos, factores ni secretos, y con un número acotado de filas. Los rechazos siguen fuera de la cuota de reenvíos aceptados y la retención queda pendiente de revisión jurídica. Precisa D194 y D197 |
| D200 | *Precisada por D204 y D205.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270126120000_resultado_incierto_y_plazo_compartido` sin aplicar en ninguna base real) (sección 8.18).* Plazo compartido del proveedor: la fecha de reanudación de un `Retry-After` válido se guarda en el ámbito real que limita el proveedor (cuenta, credencial o instancia), y la respetan todos los avisos que usan ese ámbito. Se actualiza de forma atómica ante respuestas concurrentes y nunca se acorta. Se conserva D198: hasta 24 horas se programa solo, por encima queda en revisión operativa, y el reenvío manual tampoco se adelanta. Precisa D196 y D198 |
| D201 | *Precisada por D203.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270126120000_resultado_incierto_y_plazo_compartido` sin aplicar en ninguna base real) (sección 8.18).* Resultado incierto de un envío: el intento se registra de forma durable antes de llamar al proveedor, con una clave de idempotencia estable si el proveedor la admite. Si no se puede guardar la respuesta, el intento queda con resultado incierto y no se reintenta solo. Si el proveedor permite consultar el resultado, se reconcilia sin duplicar el correo; si no, el aviso queda en revisión operativa con la incertidumbre a la vista, y reenviarlo exige una acción explícita y auditada del soporte. Precisa D185, D187 y D188 |
| D202 | *Precisada por D203.* *Aprobada el 2026-12-15; implementada, probada en una base desechable (migración `20270126120000_resultado_incierto_y_plazo_compartido` sin aplicar en ninguna base real) (sección 8.18).* Vista general de avisos en revisión: el soporte encuentra en una sola vista todos los avisos en revisión, además de verlos en cada caso, con el motivo, la fecha límite aplicable y el estado del último intento, sin datos de contacto completos. Usa los permisos existentes del soporte, las acciones que cambian el estado se registran, y ningún permiso se concede automáticamente ni se combina con los de administración de empresas. Precisa D190, D195 y D198 |
| D203 | *Precisada por D206 y D209.* *Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270127120000_cierre_y_reanudacion_avisos` sin aplicar en ninguna base real) (sección 8.19).* Cierre de un aviso incierto: el soporte puede cerrar sin reenviarlo un aviso con resultado incierto. Solo dice «entrega confirmada» si hay evidencia verificable del proveedor; sin ella dice «cerrado sin reenvío; entrega no confirmada» y nunca afirma que llegó. Exige motivo y guarda de forma inmutable quién, cuándo y la evidencia mínima, sin datos sensibles. No cambia el vínculo, el perfil, la cuenta ni los pedidos. Precisa D188, D201 y D202 |
| D204 | *Precisada por D209.* *Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270127120000_cierre_y_reanudacion_avisos` sin aplicar en ninguna base real) (sección 8.19).* Reanudación conjunta de una cola: cuando un plazo del proveedor de más de 24 horas deja avisos en revisión, el soporte reanuda en conjunto la cola del ámbito afectado al confirmar que el proveedor volvió a funcionar, sin ir aviso por aviso. Nunca se envía antes del `Retry-After` y la cola sale poco a poco, con la capacidad configurada. Se registra quién, cuándo, el ámbito, el motivo y cuántos avisos. Exige un permiso de operador propio, que no se concede ni se combina con los de empresas, con MFA y segundo factor. Precisa D170, D195, D198 y D200 |
| D205 | *Precisada por D207 y D208.* *Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270127120000_cierre_y_reanudacion_avisos` sin aplicar en ninguna base real) (sección 8.19).* Alcance de la pausa compartida: todos los correos que usan la misma cuenta, credencial o instancia del proveedor respetan la pausa: avisos, invitaciones, restablecimientos y códigos. La comprobación está en el servicio común de correo y cada ámbito es independiente. No se envía nada vencido: los enlaces y códigos conservan su vencimiento y, si hace falta, se piden de nuevo con los límites existentes. Precisa D80, D131, D196 y D200 |
| D206 | *Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270128120000_permiso_cierre_y_rechazos_soporte` sin aplicar en ninguna base real) (sección 8.20).* Permiso para cerrar avisos inciertos: cerrar un aviso incierto sin reenviarlo exige el permiso de operador `plataforma.avisos_vinculo.cerrar`, distinto del de reenviar y separado de los de administración de empresas. No se concede automáticamente, conserva MFA y segundo factor, y respeta D203: sin confirmación verificable del proveedor solo cabe «cerrado sin reenvío; entrega no confirmada». Los cierres aceptados quedan en auditoría inmutable. Precisa D190, D195 y D203 |
| D207 | *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.20).* Respuesta durante la pausa: mientras el proveedor está en pausa, pedir invitaciones, restablecimientos y códigos responde `503` con `Retry-After`, igual al plazo real de reanudación. El estado y el cuerpo son los mismos exista o no la cuenta. No se crea nada ni se gastan los límites propios de esas operaciones, y la limitación general de tráfico sigue vigente y es independiente. Precisa D57 y D205 |
| D208 | *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.20).* Confirmación del cambio de correo durante la pausa: con el proveedor en pausa no se cambia el correo ni se consume el enlace: responde `503` con `Retry-After`, sin revelar datos de la cuenta. El enlace conserva su hora de vigencia, sin prórroga; si vence durante la pausa, la persona empieza de nuevo el cambio. Precisa D117, D130 y D205 |
| D209 | *Precisada por D211 a D213.* *Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270128120000_permiso_cierre_y_rechazos_soporte` sin aplicar en ninguna base real) (sección 8.20).* Auditoría de cierres y reanudaciones rechazados: los intentos relevantes rechazados de cerrar avisos o reanudar colas se registran con códigos fijos, sin texto libre, nombres, direcciones, correos, enlaces, códigos ni factores. Tienen límites propios, que son configuración operativa y no heredan los de D197 y D199, y lo suprimido se cuenta de forma agregada. La retención queda pendiente de revisión jurídica. Precisa D197, D199, D203 y D204 |
| D210 | *Precisada por D215 a D218.* *Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270129120000_limite_operaciones_y_metricas` sin aplicar en ninguna base real) (sección 8.21).* Límite compartido por operación sensible: cada operación sensible tiene su propio límite de solicitudes por IP, guardado en PostgreSQL y compartido entre las instancias de la api, sin servicios externos nuevos. El límite general en memoria se conserva. Los valores de producción son configuración obligatoria, pendiente de calibrar con métricas. Si el almacén no responde, la operación responde 503. Precisa D57, D80 y D207 |
| D211 | *Precisada por D219.* *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.21).* Alerta por auditoría no registrada: si no se puede registrar el rechazo de una acción del soporte, la api emite una alerta estructurada sin datos personales, correos, códigos ni factores. No se afirma que haya auditoría duradera fuera de PostgreSQL mientras no exista un destino externo configurado y probado. Precisa D197 y D209 |
| D212 | *Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270129120000_limite_operaciones_y_metricas` sin aplicar en ninguna base real) (sección 8.21).* Métricas de la auditoría: los eventos aceptados, rechazados y suprimidos se cuentan de forma agregada, sin datos sensibles, para calibrar los topes. Los valores iniciales se conservan y no se consideran calibrados. Precisa D199 y D209 |
| D213 | *Aprobada el 2026-12-16; cumplida: el código no purga ninguna auditoría; sin código nuevo (sección 8.21).* Sin purga de auditoría antes de la política de retención: no se implementa ninguna purga de auditoría ni se proponen plazos hasta que haya una política de retención con revisión jurídica aprobada, que es requisito de producción. Precisa D173, D197, D199 y D209 |
| D214 | *Aprobada el 2026-12-16; regla de despliegue, sin código (sección 8.21).* Copia antes de migrar: un entorno con datos reales exige una copia restaurable y probada antes de migrar. Las bases locales con datos ficticios o de migraciones no la necesitan. La revisión de D162 y `npm run db:roles` después de `npm run db:deploy` valen para todos. Precisa D147 y D162 |
| D215 | *Precisada por D221, D223 y D224: los dos límites se exigen siempre (sección 8.24).* *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.22).* Límite por cuenta o identificador: las operaciones sensibles tienen, además del límite por IP, otro independiente por cuenta, operador o identificador normalizado. Se deben cumplir los dos y nunca se usa una clave combinada. Las claves se guardan protegidas con un secreto propio, la respuesta no revela si la cuenta existe y los umbrales de producción son configuración obligatoria por calibrar. Precisa D80, D142 y D210 |
| D216 | *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.22).* IP solo desde proxies de confianza: la IP sale únicamente de la cadena de proxies configurados como confiables. En producción hay que indicar sus direcciones, o que no hay proxy: un número de saltos no basta. Precisa D57 y D210 |
| D217 | *Precisada por D220.* *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.22).* Límite general compartido: en producción el límite general se cuenta en PostgreSQL y se comparte entre las instancias. Conserva 1000 solicitudes por minuto, pendiente de calibrar, y el desarrollo sigue en memoria. Si el almacén no responde, la api responde 503. Precisa D207 y D210 |
| D218 | *Precisada por D222.* *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.22).* Esperas finitas de PostgreSQL: conectarse, esperar una conexión libre y contar un límite tienen un tiempo máximo, obligatorio en producción. No hay un corte global para las demás consultas. Precisa D57 y D210 |
| D219 | *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.22).* Interfaz para un destino externo de alertas: las alertas de D211 se pueden entregar a un destino externo mediante una interfaz desacoplada. Sin un destino configurado la api lo dice al arrancar y no se afirma que la entrega sea duradera. Elegirlo es una tarea operativa. Precisa D211 |
| D220 | *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.23).* Vida y disponibilidad separadas: la api tiene una comprobación de vida, que no depende de PostgreSQL, y otra de disponibilidad, que verifica la base y el almacén de los límites. Solo la de vida puede decidir un reinicio. Sin sus dependencias, la api responde 503. Precisa D210 y D217 |
| D221 | *Aprobada el 2026-12-16; implementada, probada en una base desechable (migración `20270130120000_claves_limites_versionadas` sin aplicar en ninguna base real) (sección 8.23).* Rotación de la clave de los límites: la clave que protege los contadores se rota con una activa y hasta tres anteriores. Durante el solapamiento se comprueban los contadores de todas y los intentos nuevos se registran con la activa. Una anterior se retira cuando vencen sus contadores; en producción la api no arranca si se retira antes. Precisa D215 |
| D222 | *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.23).* Tiempo máximo de las consultas: cada consulta de la api tiene un tiempo máximo por operación, que PostgreSQL cancela, y una red que deja de responder cierra la conexión. No hay un corte global: una operación puede pedir más tiempo. Los valores son técnicos y obligatorios en producción. Precisa D218 |
| D223 | *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.24).* Sin navegador reconocido: no se crea una cookie ni otro dato del dispositivo que omita límites por IP, identificador o empresa: reconocer un navegador no sustituye la autenticación ni el MFA. D149 (cinco fallos por cuenta en 15 minutos) y D215 (límites independientes por IP e identificador, ambos exigidos) se mantienen. Rechaza la propuesta de la sección 8.23. Precisa D80, D149 y D215 |
| D224 | *Precisada por D229 y D230.* *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.24).* Los límites por empresa son de capacidad: ningún contador compartido por empresa bloquea credenciales: el inicio de sesión, la reautenticación, la verificación de MFA y de códigos y el consumo de enlaces se limitan por cuenta, cuando se conoce, y por IP. Los límites por empresa quedan para la capacidad (registros, reclamos y emisión de enlaces), en contadores aparte. Precisa D142, D149 y D215 |
| D225 | *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.24).* Salida del titular: completar un restablecimiento, con el enlace enviado al correo verificado y el MFA que exija la cuenta, quita solo el bloqueo por fallos de inicio de sesión de esa cuenta. Pedirlo no quita nada. No cambia los contadores por IP, los límites generales ni los del propio restablecimiento, y las respuestas siguen siendo genéricas. Precisa D80, D101 y D149 |
| D226 | *Precisada por D228.* *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.24).* Los códigos nuevos no reinician los fallos: pedir un código invalida el anterior y gasta su límite de emisión, pero los fallos de verificación de la cuenta y de la IP siguen acumulándose en su ventana. Precisa D80 y D168 |
| D227 | *Aprobada el 2026-12-16; implementada, probada en una base desechable (migraciones sin aplicar en ninguna base real) (sección 8.25).* Bloqueos repetidos medidos, sin cambiar los límites: D80, D149 y D215 se conservan y nada los omite. Los bloqueos por cinco fallos y los bloqueos repetidos de la misma cuenta se miden y generan alertas, con la cuenta protegida por el HMAC de los límites y sin guardar el correo. La salida del titular sigue siendo D225. Aceptar este riesgo temporal o adoptar otro factor alternativo es una decisión operativa **pendiente**, que hace falta antes de producción. Precisa D80, D149 y D225 |
| D228 | *Precisada por D231 (30 minutos) y D233.* *Aprobada el 2026-12-16; implementada, probada en una base desechable (migraciones sin aplicar en ninguna base real) (sección 8.25).* El registro se verifica con un enlace: el registro de clientes se verifica con un enlace aleatorio de un solo uso, ligado al propósito, la cuenta y la empresa, con vencimiento y guardando solo su hash, en lugar de un código de baja entropía. Emitir otro invalida el anterior sin reiniciar fallos ni límites. Se conservan los límites de emisión por IP, destinatario e identificador, y la respuesta genérica. Precisa D138, D168 y D226 |
| D229 | *Precisada por D232 y D234.* *Aprobada el 2026-12-16; implementada, probada en una base desechable (migraciones sin aplicar en ninguna base real) (sección 8.25).* Capacidad de correo repartida: unas pocas solicitudes no deben consumir la capacidad de una empresa: se limita por origen y por destinatario, la capacidad compartida se reparte con justicia y un límite global protege al proveedor y al sistema. Los valores son configuración operativa pendiente de calibrar. Precisa D142 y D224 |
| D230 | *Aprobada el 2026-12-16; implementada, probada en una base desechable (migraciones sin aplicar en ninguna base real) (sección 8.25).* Detección de intentos repartidos: la api detecta y mide muchos identificadores desde una IP y muchos orígenes contra una empresa, con huellas HMAC o totales, sin correos ni direcciones IP en claro. Detectar no bloquea: no hay un bloqueo de autenticación por empresa. Las alertas usan la interfaz de D219. Precisa D219 y D224 |
| D231 | *Aprobada el 2026-12-16; implementada, probada en una base desechable; migración `20270201120000_vigencia_enlace_registro` (sección 8.26).* Vigencia del enlace de registro: el enlace de registro de clientes, aleatorio de 256 bits, de un solo uso y guardado como hash, vence a los 30 minutos. Emitir otro invalida el anterior y conserva los límites de emisión e intentos. No cambia la vigencia de invitaciones, restablecimientos ni otros enlaces. Precisa D228 |
| D232 | *Precisada por D234: el cupo es independiente por empresa y por tipo de operación.* *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.26).* Un excedente por destinatario en 24 horas: cuando se agota el cupo ordinario de una empresa, cada destinatario normalizado usa como máximo una emisión excedente en una ventana móvil de 24 horas, contada de forma atómica y con su correo protegido por HMAC. El excedente sigue sujeto a los límites por IP y al global por hora, y reutiliza las reglas por operación de D229. Precisa D229 |
| D233 | *Aprobada el 2026-12-16; implementada, probada en una base desechable; sin migración (sección 8.26).* Protección del token en la URL: los enlaces se envían solo por HTTPS, con un origen tomado de los dominios permitidos y nunca de un `Host` sin validar. El token no llega a `Referer`, registros, analítica ni recursos externos: la web usa `Referrer-Policy: no-referrer`, la página de confirmación no carga scripts ni recursos de terceros y la URL se limpia. Se conservan el uso único, el vencimiento, el hash y los límites de consumo de D228. Precisa D124 y D228 |
| D234 | *Aprobada el 2026-12-16; implementada, probada por HTTP con dos empresas en una base desechable; sin migración (sección 8.26).* Excedente por empresa, destinatario y operación: el cupo excedente de correos es independiente por empresa, destinatario y tipo de operación: un correo excedente por destinatario cada 24 horas para cada tipo (registro, restablecimiento y reclamo). Los contadores usan HMAC, no guardan el correo en claro y no sustituyen el límite global de correos. Por tanto, el destinatario puede recibir hasta tres correos excedentes al día por empresa, uno por cada tipo. Precisa D229 y D232 |
| D235 | *Precisada por D293.* *Aprobada el 2026-12-16; implementada y probada en una base desechable (sección 8.27); revisión jurídica de los textos pendiente.* Aceptación en el primer acceso central: las cuentas heredadas aceptan los términos y el aviso de tratamiento vigentes en su primer acceso central, antes de crear la sesión central o permitir el acceso al panel. Se registran la empresa, la versión y la fecha. Si ya existe una aceptación de la versión vigente, no se pide otra vez. Los textos siguen sujetos a revisión jurídica (D140, D150). Precisa D138 y D147 |
| D236 | *Precisada por D292.* *Aprobada el 2026-12-16; implementada en la entrega 9 y probada en una base desechable, sin ejecutar en ningún entorno (sección 8.27).* Reversión después de la aceptación: revertir la migración de una empresa cancela las invitaciones pendientes y cierra esa migración. Quien ya aceptó conserva su correo verificado, la contraseña que estableció, sus aceptaciones, sus datos y su historial. El hash de la contraseña anterior no se guarda ni se restaura. Precisa D134 y D147 |
| D237 | *Precisada por D292.* *Precisada por D284, D287 y D288.* *Precisada por D238 y D239.* *Aprobada el 2026-12-16; implementada en parte, sin probar ni desplegar: solo para cuentas con las pruebas de D284; para las demás no hay vía (D287, sección 8.30).* Cuentas sin correo, sesión ni factores: antes de retirar el acceso por teléfono, las cuentas sin correo, sesión ni factores pasan a revisión central (D86, D121, D129, D135). Cada caso exige la revisión y la aprobación de dos personas autorizadas distintas, y registra responsables, evidencia, motivo, decisión y fecha. No se pide documento de identidad como requisito rutinario. La cuenta no obtiene acceso central hasta completar la revisión. La retención y la designación del equipo son tareas operativas. Precisa D86, D121, D129, D135 y D147 |
| D238 | *Precisada por D284 y D287.* *Precisada por D239.* *Aprobada el 2026-12-16; implementada en parte, sin probar ni desplegar: solo para cuentas con las pruebas de D284; para las demás no hay vía (D287, sección 8.30).* Correo sin verificar o sin control demostrable: la revisión central de D237 abarca también las cuentas cuyo correo está guardado pero no está verificado, o cuando no puede demostrarse que la persona lo controla. Rigen las mismas dos personas autorizadas distintas, y la identidad se comprueba conforme a D86, D121, D129 y D135, sin documento de identidad como medio rutinario. Se registran solo el método de comprobación, el resultado, el motivo necesario, las personas responsables y las fechas: nunca archivos de identidad, secretos, códigos ni evidencia personal en claro. Si se aprueba una dirección nueva, la persona debe demostrar que la controla antes de tener acceso central. El acceso central sigue bloqueado hasta completar la revisión y verificar el correo. El proceso no cambia ni fusiona perfiles, cuentas o historiales. Precisa D237 |
| D239 | *Precisada por D292.* *Precisada por D284, D285 y D287.* *Aprobada el 2026-12-16; implementada en parte, sin probar ni desplegar: permisos, auditoría y dos aprobaciones, solo con las pruebas de D284; ningún documento, llamada ni confirmación permite aprobar (D285, D287; sección 8.30); equipo sin designar.* Comprobación de identidad en recuperaciones centrales: el soporte central es un equipo de Almacenity, separado de los Administradores de las empresas, con permisos limitados y auditoría, sin acceso general a datos comerciales. Si existe una sesión activa o un factor previamente verificado, se intenta usar primero. Sin sesión ni factores, dos personas autorizadas y distintas del soporte central revisan y aprueban el caso con evidencia independiente que ya existía antes de la solicitud. Una llamada al teléfono heredado o la confirmación de un Administrador de la empresa son solo evidencia corroborativa: ni por separado ni juntas bastan para aprobar, porque el teléfono nunca se verificó y la empresa no puede decidir la recuperación. Como último recurso, y solo si es necesario, el soporte puede revisar presencialmente un documento de identidad: no se exige de forma rutinaria ni se conserva copia, y se registran únicamente el método y el resultado de la comprobación. Verificar un correo nuevo demuestra control de ese correo, pero no demuestra por sí solo la titularidad de la cuenta. Si la identidad no se puede comprobar con esos medios, la recuperación no se aprueba: la cuenta conserva el acceso heredado mientras exista, no se habilita su acceso central y no se retira el teléfono para esa cuenta hasta resolver el caso. La designación del equipo, los límites de acceso y la revisión jurídica de la retención son tareas operativas pendientes. Precisa D86, D121, D129, D135, D148, D237 y D238 |
| D240 | *Precisada por D284 a D288.* *Aprobada el 2026-12-16; cumplida con la matriz de D284 a D288, implementada, sin probar ni desplegar (sección 8.30).* Matriz de evidencia para recuperaciones centrales: no se aprueban recuperaciones con criterios improvisados caso por caso. La recuperación requiere una matriz de evidencia aprobada, con criterios distintos para empleados, Administradores de tienda, Administradores de la empresa y Administradores únicos. La evidencia admisible debe ser independiente, verificable y anterior a la solicitud. La llamada al teléfono heredado y la confirmación de la empresa solo corroboran y no bastan por sí solas. Dos personas autorizadas y distintas del soporte revisan y aprueban. Si no hay evidencia admisible, no se concede acceso central ni se retira el acceso heredado por teléfono hasta resolver el caso. El documento de identidad solo puede considerarse como recurso excepcional, sin guardar una copia, y no es un requisito rutinario. Precisa D237, D238 y D239 |
| D241 | *Precisada por D284 a D287.* *Aprobada el 2026-12-16; implementada, sin probar ni desplegar; matriz aprobada con D284 y D285, y sin vía excepcional (D287, sección 8.30).* Contacto de recuperación y evidencia corroborativa: un código enviado a un contacto de recuperación puede servir como vía de recuperación únicamente si ese contacto se registró y verificó antes de la solicitud y no es el mismo que se intenta cambiar. Para el Administrador único, ese contacto debe ser independiente de la empresa. P2, P4, P6 y P8 de la propuesta (documentos laborales, historial de asignación de rol, registros del responsable y registros públicos) son corroborativas: por sí solas no demuestran que quien solicita sea titular de la cuenta y no bastan para aprobar. Una cuenta heredada sin factor ni contacto de recuperación verificado previamente permanece bloqueada para el acceso central, y no se retira su acceso heredado por teléfono mientras no exista una vía alternativa aprobada y comprobable. La aprobación de dos personas de soporte no sustituye la evidencia. La matriz sigue siendo una propuesta pendiente de aprobación, y P1 a P8 no están aprobadas. La vía excepcional para cuentas sin factores ni contactos previos sigue pendiente, incluidas su evaluación de riesgos y su revisión jurídica. Precisa D239 y D240 |
| D242 | *Precisada por D284 a D288.* *Aprobada el 2026-12-16; registro y cambio del contacto implementados con D245 y probados en una base desechable (sección 8.27); su uso para recuperar, implementado sin probar ni desplegar; matriz aprobada con D284 (sección 8.30).* Registro y uso del contacto de recuperación: en el alcance de D240 (empleados, Administradores de tienda, Administradores de la empresa y Administradores únicos), un código enviado a un contacto de recuperación puede ser evidencia suficiente para recuperar la cuenta si el contacto se registró y verificó antes de la solicitud y no es el que se intenta cambiar. El contacto se registra mientras la persona todavía tiene acceso a la cuenta, con reautenticación y verificación del contacto. Cambiarlo exige reautenticación y verificar el nuevo, y se notifica el cambio a los contactos pertinentes; un período de espera u otros factores quedan por decidir si no están en las decisiones existentes. El contacto del Administrador único debe ser independiente de la empresa. La recuperación sigue requiriendo la revisión y aprobación de dos personas autorizadas y distintas del soporte. Los registros laborales, las asignaciones de rol, las confirmaciones de la empresa y los registros públicos solo corroboran: no sustituyen el contacto verificado ni bastan por sí solos. Las cuentas heredadas sin factor ni contacto de recuperación verificado previamente siguen bloqueadas para el acceso central y conservan el acceso heredado por teléfono hasta que se apruebe otra vía, sin excepciones caso por caso. No incluye las cuentas de clientes ni la clase `desarrollador`, que siguen pendientes. Precisa D240 y D241 |
| D243 | *Precisada por D284, D286 y D288.* *Aprobada el 2026-12-17; los códigos guardados ya están corregidos (sección 8.27), con el tope de fallos seguidos de D244; recuperación con dos pruebas implementada, sin probar ni desplegar (sección 8.30); AAL2 sin evaluar.* AAL2 como objetivo de las cuentas administrativas: Almacenity adopta AAL2 de NIST SP 800-63B como nivel objetivo para las cuentas del Administrador de la empresa, el Administrador de tienda y el Administrador único. No significa que ya lo cumpla: hay que evaluar e implementar todos los controles aplicables, no solo la recuperación. Recuperar una de esas cuentas requiere dos pruebas obtenidas por métodos distintos: el código al contacto de recuperación de D242 y un código de recuperación guardado, de un solo uso, que cumpla los requisitos aplicables de NIST. La aprobación de dos personas autorizadas y distintas del soporte es adicional y no reemplaza ninguna de las dos pruebas. No se da por hecho que los códigos actuales califiquen: antes de usarlos en este flujo se comprueba que cumplen los requisitos de NIST, incluidos entropía suficiente, almacenamiento seguro, uso único y reemplazo y aviso después de usarlos; si no califican, se corrigen antes de habilitar la recuperación AAL2. Así limita D242: en estas cuentas, el código al contacto es necesario, pero ya no basta. Las demás cuentas cubiertas por D240 conservan D242 tal como está. No incluye las cuentas de clientes ni la clase `desarrollador`. Siguen pendientes los tipos de contacto, el período de espera, los contactos que reciben avisos y el registro desde una sesión heredada. Precisa D240 y D242 |
| D244 | *Aprobada el 2026-12-17; implementada y probada en una base desechable; migración sin aplicar en ninguna base real (sección 8.27).* Límite de fallos consecutivos de los códigos guardados: el conjunto de códigos de recuperación de cada cuenta admite como máximo 100 intentos fallidos consecutivos. Los fallos cuentan en conjunto para todos los códigos de esa cuenta; esperar 15 minutos o generar códigos nuevos no reinicia el contador. Al alcanzar 100 fallos se deshabilita únicamente el conjunto de códigos de recuperación: no se bloquea la cuenta ni se deshabilitan las passkeys, el TOTP u otros autenticadores. Un código válido reinicia el contador; un código utilizado se consume una sola vez y recibe su reemplazo como ya se diseñó. Generar un conjunto nuevo después de reautenticarse con otro factor válido reinicia el contador. Se conserva el límite vigente de cinco fallos por cuenta en 15 minutos como freno temporal, independiente del contador consecutivo. Un conjunto deshabilitado no se reactiva manualmente ni se eluden las pruebas exigidas por D243. Si la persona no conserva otro factor válido, su acceso central permanece bloqueado hasta que exista una vía aprobada que permita verificarla; esa vía sigue sin definir (*D287 lo resolvió después: no hay vía excepcional*). Precisa D243 |
| D245 | *Precisada por D286.* *Aprobada el 2026-12-17; registro, verificación, cambio y espera implementados y probados en una base desechable; migración sin aplicar en ninguna base real; la recuperación que los usa, implementada sin probar (sección 8.30); la unicidad de las direcciones la fija D246 (sección 8.27).* Correos de recuperación: el canal inicial de recuperación es un correo electrónico secundario, distinto del correo de acceso; no se implementan SMS ni otros canales hasta que haya una decisión y un proveedor configurado. Las cuentas administrativas admiten al menos dos direcciones de recuperación verificadas y pueden recibir avisos en al menos dos direcciones verificadas. Agregar o cambiar una dirección requiere sesión central, reautenticación y verificar la dirección; en las cuentas administrativas exige también MFA reciente, y una sesión heredada que solo se autenticó con teléfono no permite registrar ni cambiar estos contactos. Una dirección nueva o cambiada no puede usarse para recuperar la cuenta durante las 24 horas siguientes a su verificación, y la anterior sigue disponible hasta que la nueva pueda usarse, siempre que exista una anterior verificada. Al agregar o cambiar una dirección se avisa a las direcciones verificadas anteriores y a la nueva, sin códigos ni secretos. El contacto usado en una recuperación de D242 debe estar verificado, ser anterior a la solicitud y haber superado la espera; en las cuentas administrativas se aplican además el código guardado de D243 y las dos aprobaciones independientes del soporte. Los clientes y la clase `desarrollador` siguen fuera del alcance de D242 y D243. No significa que el sistema cumpla AAL2. Precisa D242 y D243 |
| D246 | *Aprobada el 2026-12-17; implementada y probada en una base desechable; migración sin aplicar en ninguna base real (sección 8.27).* Unicidad de las direcciones de recuperación: dentro de una empresa, una dirección de recuperación solo puede pertenecer a una cuenta, y no puede coincidir con el correo de acceso de ninguna cuenta de esa misma empresa, incluida la cuenta que intenta registrarla. Se permiten coincidencias entre empresas: no se consulta ni se impone unicidad entre ellas. Si una dirección ya está en uso, la API responde de forma genérica y no revela qué cuenta la registró. No se aceptan duplicados, tampoco por carreras de solicitudes concurrentes. Precisa D245 |
| D247 | *Aprobada el 2026-12-17; invitaciones implementadas y probadas en una base desechable, sin migración nueva (sección 8.27); la recuperación central de quien no pueda autenticarse, implementada sin probar y solo con las pruebas de D284 (sección 8.30).* Invitaciones y conflictos de direcciones: la ruta de invitación responde con el mismo código HTTP y el mismo cuerpo genérico si el correo está libre o ya está en uso dentro de la empresa, sin revelar si está en uso ni por qué cuenta. A una dirección en uso no se le crea una invitación ni se le envía un enlace; se conservan los límites de solicitudes, las validaciones y los controles de autorización, y se evitan diferencias de tiempo evidentes. La interfaz tampoco revela el resultado interno. Cada titular resuelve sus propios conflictos cambiando su correo con el flujo autenticado y verificado que corresponda: el del correo de recuperación o el del correo de acceso. Ni el Administrador de la empresa ni el soporte pueden reasignar, liberar o cambiar manualmente el correo de otra persona para superar el conflicto. La migración sigue deteniéndose si detecta conflictos: no se elige un titular automáticamente ni se alteran los datos para continuar. Si un titular no puede autenticarse, el caso queda bloqueado hasta que esté disponible el proceso de recuperación aprobado. Precisa D246 |
| D248 | *Aprobada el 2026-12-17; implementada y probada en una base desechable, sin migración nueva (sección 8.27); precisada por D249 a D251.* Invitaciones y registro heredado sin revelar correos: ni la lista de cuentas, sus fichas, búsquedas, filtros y contadores, ni las acciones sobre invitaciones permiten deducir si un correo pedido en una invitación ya pertenece a una cuenta. Para quien invita, toda solicitud válida queda en el mismo estado genérico, genere o no una invitación, sin exponer el resultado en campos auxiliares, filtros, contadores, mensajes, tiempos claramente distintos ni errores de entrega, y las invitaciones legítimas siguen funcionando hasta completar el alta. Los errores técnicos de entrega quedan observables para la operación autorizada, sin correos completos, titularidad de cuentas ni el motivo del conflicto para el personal de la empresa. El registro heredado de clientes responde igual con un correo libre o en uso (mismo código HTTP, cuerpo genérico y tiempo razonablemente uniforme), no crea una cuenta duplicada para ese correo, no revela la cuenta existente ni cambia el vínculo de un perfil, y mantiene un canal seguro por el correo para que quien lo controla siga con el flujo correcto. Se usan los registros existentes en vez de guardar datos personales nuevos. Precisa D247 |
| D249 | *Aprobada el 2026-12-17; implementada y probada en una base desechable, sin migración nueva (sección 8.27).* Registro de clientes solo por correo: un cliente crea su cuenta de acceso con su correo electrónico; el teléfono es un dato de contacto y no crea por sí solo una cuenta de acceso. El registro usa el flujo central por correo, con su verificación y las aceptaciones legales que exige el diseño. Si el correo ya pertenece a una cuenta de la empresa, no se crea otra cuenta ni se alteran cuentas o perfiles existentes, y la persona puede seguir por el inicio de sesión seguro y completar su perfil. La respuesta pública es indistinguible con un correo libre o en uso (mismo código HTTP, mismo cuerpo y comportamiento razonablemente uniforme), y los mensajes laterales son neutros: no revelan si existe una cuenta, qué empresa la tiene ni sus datos. Se conservan los límites existentes y no se envían enlaces ni códigos que permitan controlar una cuenta ajena. Precisa D248 en el registro heredado, que creaba una cuenta por teléfono y descartaba el correo |
| D250 | *Aprobada el 2026-12-17; implementada y probada en una base desechable, con la migración `20270207120000_solicitudes_invitacion` sin aplicar en ninguna base real (sección 8.27).* Seguimiento de solicitudes de invitación sin revelar su resultado: el personal autorizado puede seguir, reintentar, anular y corregir sus solicitudes de invitación, sin que la presencia, ausencia, estado o resultado de entrega permita deducir si el correo ya pertenece a una cuenta fuera de su alcance. Toda solicitud válida muestra un estado genérico equivalente, se haya generado o no una invitación, sin el motivo interno, la ocupación, la cuenta propietaria ni los errores de entrega. La gestión usa identificadores opacos y las respuestas a anular, corregir o reintentar son genéricas. Solo se guardan los datos necesarios para ofrecer la función. Los errores técnicos de entrega siguen observables para la operación autorizada, sin correos completos ni el estado de ocupación para el personal de la empresa. Precisa D248, que había dejado sin seguimiento las invitaciones |
| D251 | *Aprobada el 2026-12-17; implementada y probada en una base desechable (sección 8.27).* Integridad del rol al reintentar invitaciones: un Administrador de tienda no puede modificar, degradar, reemplazar ni invalidar una invitación creada por un Administrador de la empresa con un rol de mayor acceso. Reintentar una invitación no cambia el rol ni otros permisos y respeta la autorización de quien actúa sobre esa invitación. Si no puede operar sobre ella, la respuesta es genérica, sin el motivo ni el rol existente. Precisa D248, con la que repetir una invitación desde la tienda la dejaba con el rol «Empleado» |
| D252 | *Aprobada el 2026-12-18; implementada y probada en una base desechable con un Google simulado, con la migración `20270209120000_version_minima_token` sin aplicar en ninguna base real (sección 8.28).* Administración del vínculo con Google: la persona titular puede vincular o desvincular Google desde su cuenta autenticada. Ambas acciones exigen reautenticación reciente con las credenciales de Almacenity y, si la cuenta requiere MFA, un factor MFA vigente; la sesión de Google que se vincula o se quita no sirve como única reautenticación. Cada vínculo o desvínculo invalida las sesiones existentes de esa cuenta y genera un aviso por los canales verificados disponibles. Al completar un restablecimiento de contraseña se elimina el vínculo de Google y se revocan las sesiones existentes; la persona puede volver a vincular Google después de recuperar el acceso. La contraseña se conserva como método de acceso y el vínculo con Google no sustituye las credenciales propias de la cuenta. La operación es atómica respecto a vínculos, versión de credenciales y sesiones: una vinculación concurrente con el restablecimiento no puede dejar un vínculo no autorizado activo. Precisa D109 y D225, cuyos textos se conservan |
| D253 | *Aprobada el 2026-12-18; implementada y probada en una base desechable con un Google simulado, sin migración nueva (sección 8.28).* Google al cambiar la contraseña: cuando la persona cambia y confirma correctamente su contraseña desde su perfil, también se desvincula Google. Ocurre únicamente al completar el cambio: si la solicitud falla, se rechaza o no cambia la contraseña, el vínculo se conserva. Al completarlo se elimina el vínculo, se revocan todas las sesiones y los JWT heredados de la cuenta y se envía un aviso a los correos verificados disponibles, sin datos de Google. Después, la persona puede vincular Google otra vez con el flujo aprobado. El restablecimiento de D252 no cambia. Amplía D252, cuyo texto se conserva |
| D284 | *Aprobada el 2026-12-19; implementada, sin probar; migraciones sin aplicar (sección 8.30).* Matriz de evidencia aprobada por perfil: queda aprobada la matriz de evidencia que exige D240. Para un empleado basta el código enviado a un correo de recuperación registrado y verificado antes de la solicitud, con la revisión y la aprobación de dos personas autorizadas y distintas del soporte. Para el Administrador de tienda, el Administrador de la empresa y el Administrador único se exige ese código y, además, un código de recuperación guardado, de un solo uso, con las mismas dos aprobaciones. Las aprobaciones no reemplazan ninguna prueba. Precisa D237 a D243 |
| D285 | *Aprobada el 2026-12-19; implementada, sin probar: ninguna sustituye una prueba; migraciones sin aplicar (sección 8.30).* Evidencia que solo corrobora: P2, P4, P6 y P8 de la propuesta, el teléfono heredado y la confirmación de la empresa son solo corroboración: no prueban la titularidad por sí solos. Precisa D239 a D242 |
| D286 | *Precisada por D289 y D290.* *Aprobada el 2026-12-19; cómo se comprueba lo fijan D289 y D290 (sección 8.31).* Independencia del correo del Administrador único: el correo de recuperación de un Administrador único debe ser independiente de la empresa y esa independencia debe poder comprobarse. No se asume que un dominio personal baste. Precisa D241 a D243 y D245 |
| D287 | *Precisada por D292.* *Aprobada el 2026-12-19; se cumple: no existe ninguna vía alternativa (sección 8.30).* Sin contacto verificado previamente: a quien perdió sus factores y no tiene un contacto de recuperación verificado previamente no se le concede acceso central con solo un documento de identidad, una llamada telefónica o la aprobación del soporte. Conserva temporalmente el acceso heredado por teléfono y no recibe acceso central hasta acreditar la titularidad por un método aprobado. No hay otra vía y no se inventa ninguna para eludir este límite. Precisa D237 a D242 |
| D288 | *Aprobada el 2026-12-19; implementada, sin probar, también el Administrador único desde D290; migraciones sin aplicar (sección 8.30).* Alcance de la recuperación central: la recuperación y su revisión por dos personas distintas cubren los perfiles de D240 y D243: empleado, Administrador de tienda, Administrador de la empresa y Administrador único. Las cuentas de clientes y la clase `desarrollador` quedan fuera y no se habilitan por analogía. Precisa D240, D242 y D243 |
| D289 | *Precisada por D290.* *Aprobada el 2026-12-19; implementada, sin probar; migración sin aplicar (sección 8.31).* Criterio de independencia del correo del Administrador único: el correo de recuperación del Administrador único se registra y se verifica mientras la persona todavía tiene acceso a la cuenta, con la espera de 24 horas de D245. Debe ser distinto del correo de acceso y pertenecer a un dominio diferente del dominio corporativo registrado para la empresa. No puede cambiarse mientras haya una recuperación pendiente; si se cambia, debe verificarse de nuevo y cumplir la espera de D245. Si no cumple los criterios, no se habilita la recuperación central y la cuenta conserva el acceso heredado por teléfono. Se mantienen las dos aprobaciones del soporte, y la confirmación de la empresa no sustituye la comprobación del contacto. El dominio corporativo no se sustituye por el subdominio ni por el código de empresa, ni se infiere de los correos de usuarios. Un dominio distinto no demuestra por sí solo quién controla el buzón. Precisa D286 |
| D290 | *Precisada por D291.* *Aprobada el 2026-12-19; implementada, sin probar; migración sin aplicar (sección 8.31).* Dominios corporativos verificados por DNS: una empresa puede tener varios dominios corporativos verificados. Un dominio se verifica con un desafío aleatorio publicado como TXT en su DNS y solo queda verificado después de comprobar que el valor publicado coincide. El desafío es de un solo uso, vence, está ligado a la empresa y al dominio exactos y no revela datos de recuperación. Lo inicia un operador de plataforma con un permiso explícito, que no se combina con permisos de soporte ni comerciales; se registra quién lo inició y quién y cuándo lo verificó, y se conserva un historial auditable de altas, cambios y retiros. Los subdominios de un dominio verificado son parte de él, y los dominios se normalizan para evitar comparaciones ambiguas. El correo de recuperación del Administrador único debe ser distinto del de acceso, y su dominio no puede ser un dominio verificado de la empresa ni uno de sus subdominios. Sin un dominio verificable, su recuperación central sigue bloqueada y conserva el acceso heredado por teléfono. No sirven como sustitutos el dominio de Almacenity, el código de empresa, el subdominio asignado por Almacenity ni los correos de usuarios. Un dominio diferente no demuestra quién controla el buzón ni que este sea independiente de la empresa, y la verificación DNS no es prueba de control del correo. Se mantienen las dos aprobaciones del soporte. Precisa D289 |
| D291 | *Aprobada el 2026-12-19; implementada, sin probar; migración sin aplicar (sección 8.31).* Vigencia del desafío DNS: el desafío DNS para verificar un dominio corporativo vence a las 72 horas de iniciarse. Vencido, no sirve para verificar y hay que iniciar otro. Precisa D290 |
| D292 | *Precisada por D293 y D294.* *Aprobada el 2026-12-19; implementada, sin probar; sin migración propia (sección 8.32).* Contracción por cuenta del acceso por teléfono: completar la migración o la recuperación central de una cuenta cierra su inicio de sesión por teléfono y subdominio, también con las sesiones heredadas abiertas. Las demás cuentas lo conservan hasta resolver su caso, y no se retira de forma global. La API lo rechaza con la misma respuesta que unas credenciales inválidas, sin revelar si la cuenta migró. El teléfono se conserva como dato de contacto y el catálogo público sigue resolviendo la tienda por subdominio. Precisa D134, D147, D236, D237, D239 y D287 |
| D293 | *Precisada por D295.* *Aprobada el 2026-12-19; implementada, sin probar; sin migración propia (sección 8.33).* Solo lectura central con la empresa suspendida: el Administrador de una empresa suspendida puede entrar por el acceso central con su contraseña, después de completar el MFA y aceptar los textos vigentes, y obtiene una sesión de solo lectura: la API rechaza toda escritura. Administradores de tienda, empleados y clientes siguen sin acceso, y no se reabre el teléfono de ninguna cuenta. Precisa D18, D235 y D292 |
| D294 | *Aprobada el 2026-12-19; implementada, sin probar; migración sin aplicar (sección 8.33).* Cierre del teléfono en el primer acceso central: el primer acceso central plenamente exitoso de una cuenta cierra su inicio por teléfono, aunque no tenga enlace de migración. Es exitoso solo después de verificar el correo y la contraseña, aceptar los textos vigentes y completar el MFA que corresponda; verificar solo el correo o dejar el flujo pendiente no lo cierra. El teléfono se conserva como contacto. Precisa D292 |
| D295 | *Aprobada el 2026-12-19; implementada, sin probar; sin migración propia (sección 8.33).* Cierre de la propia sesión con la empresa suspendida: el Administrador de una empresa suspendida puede cerrar en el servidor su propia sesión central actual. Es la única escritura permitida con esa sesión: no puede cerrar sus otras sesiones ni hacer ningún otro cambio. Los demás roles siguen sin acceso. Precisa D18 y D293 |
| D296 | *Precisada por D298 y D301: el host ya no elige el tipo de cuenta.* *Aprobada el 2026-12-21.* Retiro global del inicio de sesión heredado por teléfono y de la migración de cuentas. `/iniciar-sesion` es la única ruta de acceso; el host elige entre cuenta de empresa y operador de plataforma, con cookies, passkeys y factores aislados. `PLATAFORMA_ORIGEN` se conserva. `/plataforma` sin sesión lleva a `/iniciar-sesion` en el mismo host. Se retiran formularios, rutas, API, JWT y configuración que solo servían al acceso telefónico, además del migrador y sus artefactos; se preservan el teléfono como dato de contacto, el flujo Google de empresa con vínculo explícito y el acceso Google de operadores fuera de esta unificación. Tiempo real y push deben usar sesión central antes de retirar el JWT heredado. D237 y D239 ya no permiten que una cuenta conserve el acceso telefónico mientras espera recuperación ni que una llamada al teléfono autentique; D287 sigue sin vía excepcional de recuperación; D292 queda reemplazada por el retiro global. La entrega 9 queda retirada porque no hay usuarios ni datos reales que migrar. Se agregan migraciones nuevas de contracción; las existentes son inmutables. |
| D297 | *Precisada por D299 y D301.* *Aprobada el 2026-12-21; implementada, sin ejecutar pruebas ni desplegar.* Acceso de cuentas de empresa por correo y código de empresa, o por usuario compuesto `nombreUsuario@identificadorEmpresa` (por ejemplo, `sofia@supertoys`). El servidor resuelve el identificador estable de empresa y busca el nombre de usuario dentro de ella; las respuestas de credenciales son genéricas. El nombre de usuario se normaliza en minúsculas, admite 3–40 caracteres (`a-z`, números, `.`, `_`, `-`) y es único por empresa. El Administrador de la empresa puede crear empleados activos con nombre de usuario y contraseña inicial, sin exigir correo; el empleado puede cambiar la contraseña. El correo opcional se usa para avisos y recuperación al verificarlo. Google sigue disponible para cualquier clase de cuenta de empresa mediante vínculo explícito desde una cuenta autenticada; nunca se vincula por coincidencia de correo. Los operadores de plataforma conservan un flujo y factores separados. Precisa D97, D98, D99, D100, D103, D109 y D252; para la retirada heredada, complementa D296. |
| D298 | *Precisada por D301: la plataforma usa el mismo origen.* *Aprobada el 2026-12-21; implementada, sin probar.* En desarrollo, el único origen central de acceso es `http://localhost:5173` y la única ruta es `/iniciar-sesion`. Se eliminan los alias `/entrar` y `/verificacion-en-dos-pasos`; MFA permanece dentro de esa pantalla. Los enlaces y retornos usan la ruta canónica. El host de plataforma conserva el mismo pathname con el flujo de operador y factores aislados. Precisa D296. |
| D299 | *Precisada por D300 (Google ya no pide el identificador) y D301.* *Aprobada el 2026-12-21; implementada, sin probar.* El formulario central de cuentas de empresa muestra un único campo de identificador y contraseña. El empleado usa `nombreUsuario@identificadorEmpresa` (por ejemplo, `sofia@supertoys`), que permite resolver la empresa sin solicitar su código. El mismo identificador compuesto permite elegir la empresa antes de iniciar Google; Google solo autentica si el sujeto ya está vinculado explícitamente a una cuenta de esa empresa. No se deduce el vínculo por correo. El operador de plataforma conserva su formulario separado. Precisa D297 y D298. |
| D300 | *Precisada por D303.* *Aprobada el 2026-12-21; implementada, sin probar ni aplicar migración.* Cualquier persona puede iniciar registro con Google sin indicar empresa. El servidor valida OIDC y busca el `sub` exacto entre los vínculos explícitos existentes: un vínculo único inicia sesión en esa cuenta; más de uno solicita elegir la empresa; ninguno dirige a la página provisional de suscripción. No se crea cuenta, empresa ni vínculo hasta definir y habilitar el flujo de suscripción. Nunca se vincula por coincidencia de correo. Google continúa disponible para cualquier cuenta de empresa. |
| D301 | *Reemplazada en parte por D303: el operador desarrollador sí puede entrar con Google.* *Aprobada el 2026-12-21; implementada, sin ejecutar pruebas ni desplegar.* Toda identidad inicia sesión desde el mismo origen central y la ruta `/iniciar-sesion`. La aplicación identifica las cuentas de empresa por el identificador compuesto `usuario@empresa` y los operadores por su correo electrónico; el servidor conserva autenticación, almacenamiento de factores y cookies separados para ambos tipos. La ruta ya no selecciona el formulario según el host y las rutas `/plataforma` se sirven desde el origen central tras autenticar al operador y completar su MFA. `CENTRAL_ORIGEN` es el origen canónico de sesión y passkeys; `PLATAFORMA_ORIGEN` se conserva por compatibilidad de configuración, pero ya no crea un segundo origen de acceso. Google permanece disponible para cuentas de empresa y no inicia sesión de operador. Precisa D296, D298 y D299. |
| D302 | *Aprobada el 2026-12-21; implementación ampliada, migración pendiente de aplicar y pruebas pendientes.* Se agrega `plataforma.desarrollador`, un permiso exclusivo que concede todos los permisos de plataforma presentes y futuros del catálogo. No se asigna por correo ni por defecto: se concede manualmente a un operador mediante el aprovisionador administrativo. La sesión expone los permisos efectivos del catálogo para que API y navegación web tengan el mismo alcance. Las funciones SQL que vuelven a comprobar el permiso reconocen también la marca `plataforma.desarrollador`; antes solo la reconocía la API. Las demás cuentas mantienen las separaciones existentes entre dominios, empresas y soporte. |
| D303 | *Aprobada el 2026-12-22; implementada, configuración local y pruebas pendientes.* El operador desarrollador puede iniciar sesión con Google desde el acceso central. Esta decisión reemplaza la parte de D301 que excluía el inicio Google para operadores. La API solo acepta la dirección de Google si está verificada y coincide exactamente con `OPERADOR_DESARROLLADOR_GOOGLE_CORREO`, y solo crea una sesión si el operador existente está activo, verificado y tiene `plataforma.desarrollador`. El correo permitido se configura en el entorno de cada despliegue, no se incluye en el código. La cookie de operador y el MFA de plataforma siguen aislados de las cuentas de empresa. Esta excepción no vincula cuentas de empresa por coincidencia de correo. Precisa D296, D300 y D301. |

### 7.2 Puntos de coherencia por aprobar

**Resuelta por D174.** Qué pasa con el perfil de una cuenta que reclama otro: conserva el suyo y el reclamo se rechaza siempre. Separar un vínculo equivocado es una operación aparte del soporte central (sección 8.10).

**Resuelta por D177.** Qué evidencia basta para corregir un vínculo cuando nadie más demuestra control del contacto del perfil: la solicitud de la propia cuenta vinculada, con reautenticación y confirmación por su correo de acceso. Solo separa; no entrega el perfil a nadie. Si esa cuenta no confirma, el vínculo se conserva.

**Resuelta por D223 a D226.** Si los cinco fallos de D80 y el límite por identificador pueden impedir que el titular entre: sí, durante su ventana, y el titular sale completando el restablecimiento (sección 8.24). De los puntos de coherencia de esta sección no queda ninguno por aprobar; las decisiones que siguen abiertas están en la sección 8 de `preparacion-produccion.md`. Los pendientes de decisión quedaron resueltos por D145 a D150, y las tres propuestas de coherencia (perfil de cliente creado por la empresa, MFA de la clase `desarrollador` y código inicial con nombres reservados) quedaron aprobadas como D151, D152 y D153 (sección 7.4). D154 a D156 registran después tres decisiones ya aprobadas: perfiles de clientes inactivos, `clientes.gestionar` en el rol Encargada y credenciales frente al desarrollador. D157 a D162 registran después las recomendaciones aprobadas sobre reactivación, pedidos e historial y auditoría de perfiles inactivos, la marca de flujos heredados, el enlace heredado de HU-12 y la historia de migraciones. D164 a D169 registran las recomendaciones aprobadas al completar la entrega 8: contacto verificable del perfil, revisión de conflictos, promociones por perfil, teléfono duplicado, registro pendiente repetido y fallo cerrado de la compra. D170 a D173 registran las recomendaciones aprobadas para resolver los reclamos conflictivos y minimizar los rechazos por teléfono. D174 registra la de un solo perfil por cuenta y D175 a D178, las de revinculación, separación y cambios del contacto. D179 a D182 registran las de retiro, avisos, cambios previos del contacto y reautenticación reforzada. D183 a D185 precisan el retiro, el aviso del primer vínculo con pedidos y la entrega de avisos. D186 a D188 separan los reintentos del correo de los límites de D80, fijan su calendario inicial y permiten el reenvío por el soporte. D189 a D193 limitan ese calendario y su variación, y dan al reenvío un permiso propio, límites y un destinatario único. D194 a D196 precisan la auditoría de los reenvíos rechazados, la separación del permiso y el alcance de `Retry-After`. D197 y D198 fijan qué guarda esa auditoría y el umbral de 24 horas para la revisión operativa. D199 a D202 agregan el contador de rechazos suprimidos, el plazo compartido del proveedor, el resultado incierto de un envío y la vista general de los avisos en revisión. D203 a D205 permiten cerrar un aviso incierto sin reenviarlo, reanudar en conjunto una cola detenida y aplicar la pausa del proveedor a todos los correos. D206 a D209 dan un permiso propio al cierre, fijan la respuesta durante la pausa, también al confirmar un cambio de correo, y auditan los cierres y reanudaciones rechazados. D210 a D219 preparan producción: límites compartidos por IP e identificador, proxies de confianza, esperas de PostgreSQL, alertas, métricas, retención y copias. D227 a D230 miden los bloqueos repetidos, verifican el registro con un enlace, reparten la capacidad de correos y detectan intentos repartidos. D231 a D233 fijan la vigencia de ese enlace en 30 minutos, limitan el excedente a uno por destinatario en 24 horas y protegen el token en la URL. D234 hace independiente ese excedente por empresa y por tipo de operación.

### 7.3 Pendientes operativos

No bloquean diseñar ni empezar la implementación; las que se indican bloquean producción (sección 7.6). Este documento no propone números ni marcas.

- **Umbrales** (D80, D142, D149): los de IP y operación y las demoras adicionales se fijan después de observar métricas. La implementación empieza con D80 y con valores explícitos en configuración.
- **Esperas de los avisos de vinculación** (D142, D187, D189): cada entorno debe definir `AVISOS_VINCULO_ESPERAS_SEGUNDOS`. `.env.example` trae el calendario inicial aprobado, que se ajusta con métricas. Sin la variable, los avisos quedan pendientes y el panel de soporte muestra el bloqueo.
- **Máximo de `Retry-After` para la programación automática** (D196, D198): aprobado en 24 horas como valor inicial, constante en el código. Conviene contrastarlo con los plazos que documente y envíe el proveedor elegido.
- **Auditoría de reenvíos rechazados** (D194, D197, D199): falta la retención, también la del contador de suprimidos y la de los intentos de envío (D201), con revisión jurídica, y confirmar la lista de motivos de las secciones 8.17 y 8.18.
- **Ámbito e idempotencia del proveedor** (D200, D201, D203): al integrar el proveedor real hay que declarar qué ámbito limita su `Retry-After`, si admite una clave de idempotencia y si permite consultar el resultado de un envío. Nada de esto se ha comprobado (sección 8.18). Para confirmar una entrega tiene que poder responder que el mensaje se entregó, no solo que lo aceptó.
- **Capacidad de la cola de avisos** (D204): `AVISOS_VINCULO_POR_MINUTO` admite de 1 a 1000 y, sin valor, son 20, el tamaño de lote que ya usaba el código. Falta contrastarlo con la capacidad del proveedor elegido.
- **Permisos `plataforma.cola_correo.reanudar` y `plataforma.avisos_vinculo.cerrar`** (D204, D206): falta decidir quién los recibe. Se asignan con el procedimiento de la sección 8.16.
- **Topes de la auditoría de cierres y reanudaciones** (D209): los valores iniciales de la sección 8.20 son técnicos. Falta contrastarlos con el uso real.
- **Límites por operación sensible** (D210, D215): faltan los diecinueve valores de producción, diez por IP y nueve por identificador. Sin ellos la api no arranca con `NODE_ENV=production`.
- **Bloqueos repetidos** (D227): falta **aprobar** si se acepta el riesgo temporal o se adopta otro factor alternativo. Bloquea producción.
- **Capacidad y detección** (D229, D230): faltan los valores de `CORREO_CAPACIDAD_*` y `DETECCION_*`, siete en total. Sin ellos la api no arranca con `NODE_ENV=production`.
- **Límite general** (D217): 1000 por minuto sigue sin contrastar con métricas.
- **Parámetros obligatorios de producción** (D215 a D222): `LIMITES_CLAVE`, `CONFIAR_PROXY`, `POSTGRES_ESPERA_CONEXION_MS`, `POSTGRES_ESPERA_CONSULTA_MS`, `POSTGRES_ESPERA_RED_MS` y `LIMITES_ESPERA_OPERACION_MS`, sin valores aprobados.
- **Destino externo de las alertas** (D211, D219): hay una interfaz, pero ningún adaptador ni destino. Hasta tenerlo, una caída de PostgreSQL puede ocultar rechazos.
- **Lista completa antes de producción:** `preparacion-produccion.md`, con los responsables por designar.
- **Recuperación central** (D284 a D291, secciones 8.30 y 8.31): implementada en la API, la base y la web, **sin probar ni desplegar** y con sus migraciones sin aplicar. Incluye al Administrador único solo cuando su empresa tiene un dominio corporativo verificado. Quien no tiene un contacto verificado antes de la solicitud no se puede recuperar: no hay vía excepcional (D287).
- **Contracción por cuenta del acceso por teléfono** (D292, D294, secciones 8.32 y 8.33): implementada, sin probar ni desplegar. El retiro global sigue bloqueado por las cuentas que todavía dependen del teléfono.
- **Migración de cuentas** (D134, D147): implementada y probada en una base desechable (sección 8.27), sin ejecutar en ningún entorno. Las aceptaciones en el primer acceso central (D235) y la reversión (D236) están implementadas; los textos siguen pendientes de revisión jurídica (D140, D150). Las cuentas que no puedan completarla solo tienen la recuperación del punto anterior.
- **Proveedor de correo** (D84, D144): no se elige en esta actualización. La implementación usa una interfaz desacoplada para configurarlo después. Bloquea producción.
- **Soporte central** (D86, D129, D148): acceso mínimo, registro de cada recuperación y sin acceso por defecto a datos comerciales. D239 exige dos personas autorizadas distintas en toda recuperación sin sesión ni factores, también en las cuentas administrativas; antes era solo una recomendación. La matriz de evidencia ya está aprobada (D284, D285) y el mecanismo de las recuperaciones está implementado, sin probar (sección 8.30). La designación concreta del equipo y la retención son tareas operativas antes de producción. D165 también le asigna los reclamos conflictivos de perfiles, con una segunda aprobación interna para revincular historiales distintos: el mecanismo existe desde D170 (permisos de operador propios, sección 8.9), pero hace falta designar al menos dos personas, una para revisar y otra para aprobar.
- **Retención de los rechazos por teléfono** (D173): no hay plazo definido ni purga. Debe definirse antes de producción.
- **Clave de los rechazos por teléfono** (D173): custodia y calendario de rotación de `RECHAZOS_TELEFONO_CLAVE`.
- **Copia de auditoría** (D88, D90, D93): no se crea; su retención queda sin objeto mientras D112 siga vigente.
- **Expansión a otros países** (D144): pendiente.
- **Respuesta con una empresa suspendida** (D18, D293): la entrada central ya responde `403 EMPRESA_SUSPENDIDA` a los roles distintos del Administrador con la contraseña correcta, como prevé D18. Implementado, sin probar (sección 8.33).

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
| País de los teléfonos nacionales candidatos a +57 y formatos no reconocidos | Sin objeto como conflicto de identidad con D97; el uso del teléfono como contacto queda en el pendiente 1 |
| Teléfono de acceso del cliente para la entrega | Sin objeto con D97 (no hay teléfono de acceso); queda en el pendiente 1 |
| Onboarding fuera de Google | Reemplazado por el pendiente 11, sobre la activación y el registro desde el catálogo |
| Detalles de evidencia de la recuperación y designación del equipo central | Sin objeto con D97 y D101 (D86 y D95 reemplazadas) |
| Duración de la sesión de identidad y del acceso limitado | Sin objeto con D97 y D98 (no hay sesión de identidad ni verificación del teléfono) |
| Teléfono como dato de contacto opcional | D110, D111 (limpieza de los teléfonos existentes, aún pendiente) |
| Google como método adicional | D109 (implementada, sección 8.28); desvincular, D252 y D253 |
| Qué es el «administrador» frente a D15 | D105, D106 y la nota de terminología (clase y permisos del administrador de tienda, aún pendientes) |
| Si la revisión de 28a se conserva y con qué objeto | D112 (no se ejecuta para preparar fusiones) |
| Autorización expresa de una copia concreta de auditoría y revisión jurídica de su procedimiento | Sin objeto con D112 mientras no se apruebe otro uso |
| Si el administrador de tienda puede asignar roles a las cuentas que crea | D113 (solo el rol predeterminado limitado; cuál es, aún pendiente) |
| Métodos y frecuencia del MFA | D114 (passkeys, TOTP y códigos de recuperación antes de acceder al panel; proceso de recuperación del factor, aún pendiente) |
| Limpieza de teléfonos de contacto existentes | D115 (cómo se confirma el país, aún pendiente) |
| Invitación del primer Administrador ligada al teléfono | D116 |
| Cambio de correo | D117 (cambio iniciado por un administrador sobre otra cuenta, aún pendiente) |
| Nombre visible del rol «Dueño» | D118, D126 |
| Rol predeterminado limitado | D119 (rol «Empleado»; sus funciones básicas, aún pendientes) |
| Alcance de las cuentas del Administrador de tienda | D120 (clase y códigos de permiso, aún pendientes) |
| Proceso de recuperación del segundo factor y desactivación del MFA de otra persona | D121 (pasos del procedimiento del soporte central, aún pendientes) |
| Verificación del correo del primer Administrador | D122 |
| Cambio del correo de otra cuenta por un administrador | D123 |
| Vigencias de los enlaces de restablecimiento e invitación | D124 (vigencia del enlace de cambio de correo y alcance de las 24 horas, aún pendientes) |
| Cómo se confirma el país de los teléfonos heredados | D125, D132 (solo la persona titular) |
| Clase, permisos y alcance del Administrador de tienda | D127 |
| Funciones básicas del rol «Empleado» | D128 |
| Procedimiento del soporte central para recuperar el MFA | D129 (designación concreta del soporte, pendiente operativo) |
| Vigencia del enlace de cambio de correo | D130 |
| Alcance de las 24 horas de las invitaciones de alta | D131 (solo el primer Administrador; las demás, 72 horas) |
| Confirmación del país por la empresa | D132 (no puede confirmarlo) |
| Código de empresa | D133 (formato y longitud, aún pendientes) |
| Migración de las cuentas actuales | D134 (diseño técnico, aún pendiente) |
| Pérdida del acceso al correo | D135 |
| Cuentas de varias empresas en un navegador | D136 |
| Vinculación de registros de contacto de clientes | D137 |
| Aceptaciones al activar o registrarse | D138 |
| Sexta sesión y metadatos del dispositivo | D139 |
| Revisión de textos legales | D140 (textos finales y revisión, aún pendientes) |
| Canales de promociones | D141 |
| Límites de intentos | D142 (umbrales numéricos, aún pendientes) |
| Vigencia del código de resultado de la compra | D143 |
| Países de operación y proveedores | D144 (proveedor concreto y expansión, aún pendientes) |
| Enlace de activación distinto de una invitación | D145 (no existe) |
| Formato y longitud del código de empresa | D146 |
| Diseño técnico de la migración de cuentas | D147 |
| Otras cuentas administrativas | D148 (no hay) |
| Umbral inicial por cuenta de D80 frente a D142 | D149 (D80 se conserva) |
| Textos legales finales y revisión jurídica | D150 (requisito de producción, sección 7.6) |
| Invitación o reclamo de un perfil de cliente creado por un administrador | D151 (sin cuenta ni invitación; reclamo con prueba de control) |
| MFA de la clase `desarrollador` | D152 |
| Código inicial de las empresas existentes y nombres reservados | D153 |
| Desactivación y reactivación de perfiles de clientes y reutilización de su teléfono | D154 |
| Rol Encargada y `clientes.gestionar` | D155 (no predeterminado; asignable por el Administrador de la empresa) |
| Contraseñas y correos de cuentas empresariales frente al desarrollador | D156 |
| Quién reactiva un perfil de cliente | D157 (solo el Administrador de la empresa) |
| Pedidos e historial de un perfil inactivo | D158 |
| Registro de quién desactivó o reactivó un perfil | D159 |
| Alcance de la marca `@FlujoHeredado` | D160 (documental; controles efectivos en la entrega 7) |
| Enlace heredado por teléfono de HU-12 | D161 (requisito previo del registro nuevo) |
| Versión editada de `20270107120000` en algún entorno | D162 (comprobar y detener el despliegue) |
| Contacto verificable de un perfil creado por la empresa | D164 (correo de contacto, confirmado con un código) |
| Quién revisa los reclamos conflictivos | D165 (soporte central, con segunda aprobación; designación, pendiente operativo) |
| Quién puede autorizar promociones | D166 (la persona como cliente de una empresa y un perfil) |
| Respuesta ante un teléfono de otro perfil | D167 (genérica, con registro interno) |
| Repetición de un registro pendiente | D168 (no cambia contraseña ni datos) |
| Compra local con el dominio central configurado | D169 (no existe; fallo cerrado) |

### 7.5 Estado de D43 a D96 con D97 a D253

Las decisiones reemplazadas se conservan como historial. «En parte» significa que solo sigue vigente lo que la nota de la fila indica (sección 7.1 y sección 14 de `arquitectura-multiempresa.md`).

| Decisión | Estado | Por |
|---|---|---|
| D43 | Vigente, precisada | D98 |
| D44 | Reemplazada | D97 |
| D45 | Reemplazada | D97 |
| D46 | Suspensión resuelta; regla vigente en D109 | D109 |
| D47 | Reemplazada | D97 |
| D48 | Reemplazada | D98 |
| D49 | Reemplazada en parte | D97, D98 |
| D50 | Vigente, precisada | D98 |
| D51 | Vigente |  |
| D52 | Reemplazada | D97 |
| D53 | Reemplazada | D97 |
| D54 | Vigente |  |
| D55 | Vigente |  |
| D56 | Reemplazada en parte | D100, D101, D103 |
| D57 | Vigente | D98 fija el identificador |
| D58 | Vigente |  |
| D59 | Reemplazada | D100 |
| D60 | Reemplazada en parte | D97 |
| D61 | Reemplazada en parte | D97 |
| D62 | Suspensión resuelta; regla vigente en D109 | D109 |
| D63 | Reemplazada en lo que contradice | D97, D109 |
| D64 | Reemplazada en parte | D97, D102 |
| D65 | Reemplazada | D97, D134 |
| D66 | Reemplazada | D97 |
| D67 | Reemplazada | D100, D101 |
| D68 | Reemplazada | D103 |
| D69 | Vigente |  |
| D70 | Reemplazada en parte | D97 |
| D71 | Vigente |  |
| D72 | Reemplazada en parte | D97 |
| D73 | Vigente |  |
| D74 | Reemplazada | D97, D98, D136 |
| D75 | Reemplazada en parte | D97 |
| D76 | Vigente |  |
| D77 | Vigente |  |
| D78 | Reemplazada | D97 |
| D79 | Vigente |  |
| D80 | Vigente |  |
| D81 | Vigente |  |
| D82 | Vigente |  |
| D83 | Reemplazada en parte | D100, D101 |
| D84 | Vigente |  |
| D85 | Reemplazada en parte | D100 |
| D86 | Reemplazada en cuanto al teléfono; su revisión central se retoma para el MFA y la pérdida del correo | D97, D101, D129, D135 |
| D87 | Reemplazada | D97 |
| D88 a D94 | Historial de la herramienta; 28a no se ejecuta para fusiones | D112 |
| D95 | Reemplazada | D97 |
| D96 | Reemplazada en cuanto a identidades globales; D165 retoma su segunda aprobación para los perfiles de clientes | D97, D165 |

Decisiones anteriores a D43 y de D97 a D163 afectadas por D105 a D253:

| Decisión | Estado | Por |
|---|---|---|
| D12 | Vigente; el rol «Dueño» se muestra como «Administrador de la empresa» | D118 |
| D15 | Reemplazada en parte: las cuentas de trabajadores y los perfiles de clientes pueden delegarse, sin asignar roles | D105, D106, D113 |
| D17 | Reemplazada en parte: enlace al correo proporcionado al crear la empresa, verificado al aceptar, con contraseña y MFA antes de activar; 24 horas, sin cambio | D116, D122 |
| D100, D101, D103 | Vigentes, precisadas: «dueño o administrador» es el rol Administrador; delegación en el administrador de tienda | D105, D106 |
| D104 | Vigente, precisada | D107 |
| D97 | Vigente, precisada | D117 |
| D105, D106 | Vigentes, precisadas | D113 |
| D108 | Vigente, precisada | D114 |
| D110 a D112 | Vigentes, precisadas para los teléfonos heredados | D115, D125 |
| D100, D101, D103 (además) | Precisadas: rol «Empleado», corrección de correos y vigencia del restablecimiento | D119, D123, D124 |
| D113 a D118 | Vigentes, precisadas | D119 a D126 |
| D9 | Vigente, precisada | D140 |
| D72, D73, D79, D80, D82, D84 | Vigentes o en parte, precisadas | D137, D143, D138, D140, D141, D142, D139, D144 |
| D83, D85 | Confirmadas: 72 horas para empleados y 24 horas para el primer Administrador | D131 |
| D98, D102 | Vigentes, precisadas | D133, D138 |
| D115 | Reemplazada en parte: solo la persona titular confirma el país | D132 |
| D119 a D121, D125 | Vigentes, precisadas | D127 a D129, D132 |
| D124 | Reemplazada en parte: las 24 horas solo para el primer Administrador | D130, D131 |
| D80 | Vigente; límite inicial confirmado | D149 |
| D100, D131 | Precisadas: la invitación es el enlace de activación | D145 |
| D108, D114 | Precisadas: solo dos cuentas administrativas de empresa | D148 |
| D133, D134 | Precisadas: formato del código y plan de migración | D146, D147 |
| D140, D142 | Precisadas | D150, D149 |
| D72, D100, D102, D137 | Precisadas: perfiles de cliente creados por la empresa, sin cuenta ni invitación, y reclamo con prueba de control | D151 |
| D108, D114, D148 | Precisadas: MFA también para la clase `desarrollador`, que no es administradora de empresa | D152 |
| D98, D107, D133, D146 | Precisadas: código inicial y nombres reservados | D153 |
| D110, D111, D137, D151 | Precisadas: perfiles de clientes inactivos, sin borrar historial y sin vincular por teléfono | D154 |
| D106, D107, D127 | Precisadas: `clientes.gestionar` no es predeterminado de la Encargada y el Administrador de la empresa puede asignárselo | D155 |
| D101, D117, D123, D129, D135, D148, D152 | Precisadas: el desarrollador no establece contraseñas ni sustituye correos de cuentas empresariales | D156 |
| D154, D155 | Precisadas: solo el Administrador de la empresa reactiva perfiles | D157 |
| D154 | Precisada: pedidos, historial y auditoría de perfiles inactivos | D158, D159 |
| D156 | Precisada: la marca de flujos heredados no es un control de acceso | D160 |
| D137, D151 | Precisadas: el enlace heredado de HU-12 se sustituye antes del registro nuevo | D161 |
| D50, D136 | Precisadas: una cookie por empresa en el origen central, elegida por un encabezado por pestaña que no autoriza | D163 |
| D137, D144, D151 | Precisadas: el correo de contacto es el contacto verificable del perfil | D164 |
| D137, D148, D151 | Precisadas: los reclamos conflictivos pasan al soporte central, con segunda aprobación para revincular | D165 |
| D79, D138, D141 | Precisadas: la autorización de promociones es de un perfil de cliente | D166 |
| D110, D137, D154 | Precisadas: el teléfono de otro perfil se rechaza sin revelar datos | D167 |
| D102, D138, D142 | Precisadas: un registro sin verificar no cambia contraseña ni datos | D168 |
| D58, D102, D161 | Precisadas: con el dominio central configurado no hay compra local | D169 |
| D148, D165 | Precisadas: los reclamos los resuelve una función central separada de las empresas y del desarrollador, con datos mínimos | D170 |
| D96, D165 | Precisadas: si se juntan historiales distintos aprueba otra persona, nunca quien revisó | D171 |
| D86, D151, D165 | Precisadas: la evidencia es el control del contacto que ya constaba en el perfil, sin documentos de identidad como rutina | D172 |
| D167 | Precisada: el registro interno guarda un HMAC, no el teléfono | D173 |
| D96, D151, D165, D171 | Precisadas: una cuenta con perfil no reclama otro, y separar un vínculo equivocado es una corrección aparte del soporte central | D174 |
| D151, D165, D174 | Precisadas: un perfil separado solo lo revincula el soporte | D175 |
| D96, D171, D174 | Precisadas: revincular un perfil con pedidos exige siempre una segunda persona | D176 |
| D172, D174 | Precisadas: la cuenta vinculada puede pedir la separación, con reautenticación y confirmación por su correo de acceso | D177 |
| D151, D164, D165, D172 | Precisadas: cambiar el contacto durante un reclamo invalida el código y lleva el caso al soporte | D178 |
| D177 | Precisada: la solicitud pendiente se puede retirar; lo ejecutado, no | D179 |
| D175, D177 | Precisadas: se avisa a las cuentas afectadas, sin detalles de pedidos | D180 |
| D151, D164, D178 | Precisadas: un contacto cambiado desde la creación del perfil lleva el reclamo al soporte | D181 |
| D177 | Precisada: con MFA, además de la contraseña y el código, un factor vigente | D182 |
| D179 | Precisada: retirar pide la reautenticación de D182, sin código adicional | D183 |
| D176, D180 | Precisadas: también se avisa del primer vínculo de un perfil con pedidos | D184 |
| D180 | Precisada: entrega al menos una vez, con identificador estable | D185 |
| D80, D142, D185 | Precisadas: los reintentos del correo tienen su propia política y no usan los límites de D80 | D186 |
| D142, D185 | Precisadas: calendario inicial con variación y `Retry-After` | D187 |
| D180, D185 | Precisadas: reenvío por el soporte, con una clave por generación de entrega | D188 |
| D187 | Precisada: cinco esperas como máximo y variación de hasta 20 % | D189, D193 |
| D170, D188 | Precisadas: permiso propio, tres reenvíos en 24 horas y solo al correo verificado | D190 a D192 |
| D191 | Precisada: los rechazos no cuentan y los relevantes para seguridad se auditan con un límite | D194 |
| D170, D190 | Precisadas: el permiso de reenvío sigue separado y nunca se concede automáticamente | D195 |
| D187, D189, D193 | Precisadas: el límite del calendario es local y un `Retry-After` excesivo pasa a revisión operativa | D196 |
| D194 | Precisada: códigos fijos, datos mínimos y topes | D197 |
| D189, D191, D193, D196 | Precisadas: 24 horas como umbral de revisión, y el plazo del proveedor también bloquea el reenvío manual | D198 |
| D194, D197 | Precisadas: se conservan los topes y se cuentan los rechazos suprimidos | D199 |
| D196, D198 | Precisadas: el plazo del proveedor se comparte en su ámbito | D200 |
| D185, D187, D188 | Precisadas: un resultado incierto no se reintenta solo, y reenviarlo exige aceptar el posible duplicado | D201 |
| D190, D195, D198 | Precisadas: vista general de los avisos en revisión con los permisos existentes | D202 |
| D201, D202 | Precisadas: un aviso incierto se puede cerrar sin reenviarlo | D203 |
| D198, D200 | Precisadas: la cola detenida se reanuda en conjunto y sale poco a poco | D204 |
| D196, D200 | Precisadas: la pausa vale para todos los correos del mismo ámbito | D205 |
| D203 | Precisada: cerrar tiene su propio permiso | D206 |
| D205 | Precisada: `503` con `Retry-After`, también al confirmar un cambio de correo | D207, D208 |
| D197, D199, D203, D204 | Precisadas: los cierres y reanudaciones rechazados tienen su propia auditoría y sus propios límites | D209 |
| D57, D80, D207 | Precisadas: límite compartido por operación sensible | D210 |
| D197, D199, D209 | Precisadas: alerta si no se puede registrar, métricas agregadas y sin purga antes de la política de retención | D211 a D213 |
| D147, D162 | Precisadas: copia restaurable y probada solo con datos reales | D214 |
| D210 | Precisada: segunda dimensión por identificador, proxies de confianza, límite general compartido y esperas finitas | D215 a D218 |
| D211 | Precisada: interfaz para un destino externo | D219 |
| D210, D217 | Precisadas: vida y disponibilidad separadas | D220 |
| D215 | Precisada: la clave se rota sin reiniciar los contadores | D221 |
| D218 | Precisada: tiempo máximo por consulta, cancelada en PostgreSQL | D222 |
| D80, D149, D215 | Se mantienen: ningún navegador reconocido omite los límites | D223 |
| D142, D149, D215 | Precisadas: los límites por empresa son de capacidad y no bloquean credenciales | D224 |
| D80, D101, D149 | Precisadas: el restablecimiento completado quita el bloqueo de esa cuenta | D225 |
| D80, D168 | Precisadas: un código nuevo no reinicia los fallos | D226 |
| D80, D149, D225 | Se mantienen: los bloqueos repetidos se miden y alertan | D227 |
| D138, D168, D226 | Precisadas: el registro usa un enlace, no un código | D228 |
| D142, D224 | Precisadas: reparto de la capacidad y límite global de correos | D229 |
| D219, D224 | Precisadas: detección de intentos repartidos, sin bloquear | D230 |
| D228 | Precisada: el enlace de registro dura 30 minutos | D231 |
| D229 | Precisada: un excedente por destinatario en 24 horas | D232 |
| D229, D232 | Precisadas: el cupo excedente es independiente por empresa y por tipo de operación | D234 |
| D138, D147 | Precisadas: las cuentas heredadas aceptan los textos en su primer acceso central | D235 |
| D134, D147 | Precisadas: revertir conserva lo que completó quien ya aceptó | D236 |
| D86, D121, D129, D135, D147 | Precisadas: revisión central con dos personas para cuentas sin correo, sesión ni factores | D237 |
| D237 | Precisada: abarca también el correo guardado sin verificar o sin control demostrable | D238 |
| D86, D121, D129, D135, D148, D237, D238 | Precisadas: con qué se comprueba la identidad en una recuperación central y qué pasa si no se puede | D239 |
| D237, D238, D239 | Precisadas: sin una matriz de evidencia aprobada por perfil no se aprueba ninguna recuperación central | D240 |
| D239, D240 | Precisadas: cuándo sirve un contacto de recuperación, qué evidencia solo corrobora y qué cuentas siguen bloqueadas | D241 |
| D240, D241 | Precisadas: el código a un contacto de recuperación verificado antes puede bastar como evidencia, y cómo se registra y se cambia ese contacto | D242 |
| D240, D242 | Precisadas: en las cuentas administrativas, el código al contacto es necesario pero no basta; se exige además un código de recuperación guardado | D243 |
| D243 | Precisada: tope de 100 fallos consecutivos para el conjunto de códigos guardados, qué lo reinicia y qué se deshabilita | D244 |
| D242, D243 | Precisadas: el contacto es un correo secundario, hasta dos por cuenta, con sesión central, espera de 24 horas, conservación del anterior y avisos a todas las direcciones verificadas | D245 |
| D245 | Precisada: cada dirección de recuperación es de una sola cuenta dentro de la empresa y no coincide con ningún correo de acceso de esa empresa | D246 |
| D246 | Precisada: las invitaciones responden igual con una dirección libre o en uso, y cada titular resuelve sus propios conflictos antes de migrar | D247 |
| D247 | Precisada: la lista de cuentas, sus acciones y el registro heredado de clientes tampoco revelan si un correo está en uso | D248 |
| D248 | Precisada: el registro de clientes es solo por correo, las invitaciones se siguen como solicitudes y la tienda no altera una invitación de mayor acceso | D249 a D251 |
| D109, D225 | Precisadas: la persona titular quita su vínculo con Google, vincular o desvincular cierra las sesiones y avisa, y completar un restablecimiento también lo quita | D252 |
| D252 | Ampliada: cambiar la contraseña desde el perfil también quita el vínculo con Google y revoca todas las sesiones y los JWT heredados | D253 |
| D237 a D243 | Precisadas: matriz de evidencia aprobada por perfil, con dos aprobaciones distintas | D284 |
| D239 a D242 | Precisadas: qué evidencia solo corrobora | D285 |
| D241 a D243, D245 | Precisadas: la independencia del correo del Administrador único debe poder comprobarse | D286 |
| D237 a D242 | Precisadas: sin contacto verificado previamente no hay acceso central ni vía alternativa | D287 |
| D240, D242, D243 | Precisadas: perfiles incluidos en la recuperación central y cuentas excluidas | D288 |
| D286 | Precisada: el correo debe ser de un dominio distinto del corporativo registrado para la empresa | D289 |
| D289 | Precisada: varios dominios verificados por DNS, con sus subdominios incluidos, y bloqueo sin un dominio verificable | D290 |
| D290 | Precisada: el desafío DNS vence a las 72 horas | D291 |
| D134, D147, D236, D237, D239, D287 | Precisadas: el acceso por teléfono se cierra por cuenta, al completar su migración o su recuperación | D292 |
| D18, D235, D292 | Precisadas: el Administrador de una empresa suspendida entra por el acceso central en solo lectura | D293 |
| D292 | Precisada: el primer acceso central completo también cierra el teléfono | D294 |
| D18, D293 | Precisadas: con la empresa suspendida, el Administrador puede cerrar su propia sesión actual | D295 |
| D124, D228 | Precisadas: origen permitido y token fuera de `Referer` y registros | D233 |

### 7.6 Estado para empezar la implementación

**Decisiones cerradas.** Los pendientes de decisión anteriores quedaron resueltos: enlace de activación (D145), formato del código de empresa (D146), diseño de la migración (D147), cuentas administrativas (D148), umbral por cuenta (D149) y tratamiento de los textos legales (D150); después, reclamo de perfiles de cliente (D151), MFA de la clase `desarrollador` (D152) y código inicial con nombres reservados (D153); y, registradas después, perfiles de clientes inactivos (D154), `clientes.gestionar` en el rol Encargada (D155) y credenciales frente al desarrollador (D156); y, por último, reactivación, pedidos e historial y auditoría de perfiles inactivos (D157 a D159), la marca de flujos heredados (D160), el enlace heredado de HU-12 (D161) y la historia de migraciones (D162); y, al implementar la entrega 4, la cookie por empresa con contexto por pestaña (D163); y, al completar la entrega 8, D164 a D169; y, para resolver sus reclamos y corregir vínculos, D170 a D234; y, para la migración de cuentas, D235 a D247; y, para las invitaciones y el registro de clientes, D248 a D251; y, para el vínculo con Google, D252 y D253; y, para la recuperación central, el correo del Administrador único, la contracción por cuenta y la entrada con la empresa suspendida, D284 a D295. Con ellos, D97 a D253 y D284 a D295 cubren el modelo de cuentas por empresa, la entrada central, los roles y permisos, el MFA administrativo, Google, los teléfonos de contacto, las vigencias de los enlaces, las sesiones, los límites, la compra desde el catálogo, las aceptaciones, las promociones, la recuperación central y el cierre por cuenta del acceso por teléfono. Que estas decisiones estén cerradas no significa que no quede ninguna: las que siguen abiertas están en la sección 8 de `preparacion-produccion.md`.

**Implementación.** Ya no está por empezar: todo lo anterior está en el código. D284 a D295 no se han probado y nada se ha desplegado en un entorno real.

**Tareas operativas pendientes** (sección 7.3): calibrar los umbrales por IP y por operación y las esperas de los avisos de vinculación (D142, D187); contrastar con el proveedor el umbral de 24 horas (D198) y el ámbito, la idempotencia y la consulta de envíos (D200, D201); confirmar la lista de motivos de la auditoría de reenvíos rechazados (D197); elegir y configurar el proveedor de correo; designar el soporte central y fijar la retención, incluida la de los rechazos por teléfono (D173) y, por finalidad, cuánto tiempo guardar las solicitudes de separación, la evidencia y la auditoría de reclamos y correcciones, incluidos los cambios del contacto, los avisos, sus intentos y los reenvíos rechazados (D177 a D180, D194, D199, D201), con revisión jurídica previa. No hay ningún plazo propuesto.

**Condiciones que bloquean producción** (lista de comprobación en `preparacion-produccion.md`):

- los límites por operación sensible calibrados y definidos (D210);
- la aprobación operativa sobre los bloqueos repetidos de una cuenta: aceptar el riesgo temporal o adoptar otro factor (D227);
- la capacidad de correos y los umbrales de detección calibrados y definidos (D229, D230);
- un destino externo para las alertas, configurado y probado (D211);
- la política de retención de la auditoría, con revisión jurídica y aprobada (D213);
- revisión jurídica para Colombia de los términos, el aviso y la política de tratamiento y la autorización de promociones (D140, D150);
- un proveedor de correo transaccional configurado detrás de la interfaz desacoplada (D84, D144), sin seguimiento de clics ni de aperturas (D233);
- el soporte central designado, con acceso mínimo, registro de cada recuperación y límites de evidencia y retención (D86, D129, D148);
- el periodo de retención de los rechazos por teléfono definido y su clave configurada (D173);
- el periodo de retención de las solicitudes, la evidencia y la auditoría de separaciones, correcciones, cambios del contacto, avisos y reenvíos rechazados, definido por finalidad y con revisión jurídica (D177 a D180, D194);
- los textos que se aceptan en el primer acceso central (D235, implementada) revisados jurídicamente y configurados (D140, D150) y, antes de retirar el acceso por teléfono de forma global, resueltas las cuentas sin correo, sesión ni factores y las de correo sin verificar o sin control demostrable (D237 a D243). La recuperación central está implementada, sin probar, y no sirve para las que no tienen las pruebas de D284 (D287);
- la recuperación central, los dominios corporativos, la contracción por cuenta y la entrada con la empresa suspendida (D284 a D295) probadas y recorridas a mano;
- para migrar datos reales: copia de seguridad restaurable, ensayo en un entorno aislado con datos ficticios y procedimiento de reversión probado (D147);
- MFA activo para el Administrador de la empresa, el Administrador de tienda y la clase `desarrollador` antes de que accedan al panel nuevo (D114, D148, D152).

## 8. Orden recomendado de implementación

Recomendación, no decisión: entregas pequeñas y revisables, cada una con pruebas en verde y sin romper el acceso actual hasta la contracción. Mismo método de las fases anteriores: expandir, cambiar el código y contraer.

1. **Autorización y roles** (D105 a D107, D113, D119, D120, D127, D128): permisos separados del Administrador de tienda en la clase `empleado`, rol predeterminado «Empleado», validación de permiso y empresa propietaria del dato en cada operación y revisión de denegación por defecto. No depende del nuevo inicio de sesión. **Implementada en parte y probada en una base desechable; migraciones sin aplicar en ninguna base real. Lo diferido a la entrega 7 ya está implementado; quedan puntos pendientes (sección 8.1).**
2. **Código de empresa** (D133, D146, D153): campo propio, distinto de `identificador` y de `subdominio`, con formato canónico, unicidad, estabilidad y registro de códigos retirados; código inicial de las empresas existentes desde el subdominio cuando cumple D146 y no está reservado, asignación por un operador en los demás casos y nombres reservados de D21 aplicados al código (D153). **Implementada y probada en una base desechable; migración sin aplicar en ninguna base real (sección 8.2).**
3. **Correo y enlaces** (D84, D97, D124, D130, D131, D144, D145): correo verificado por cuenta, interfaz de envío desacoplada con un canal local para desarrollo, y enlaces aleatorios, de un solo uso y con vencimiento (invitaciones de 24 y 72 horas, restablecimiento y cambio de correo de una hora). **Infraestructura implementada y probada en una base desechable; migración sin aplicar en ninguna base real; los flujos que la usan llegaron con la entrega 7 y el proveedor de correo sigue pendiente (sección 8.3).**
4. **Sesiones y límites** (D55, D69, D81, D82, D136, D139, D142, D149, D163): sesión en el servidor con cookie, máximo de cinco con rechazo de la sexta, contadores en PostgreSQL con el umbral de D80 y umbrales por IP y operación en configuración explícita. **Infraestructura implementada y probada en una base desechable; migración sin aplicar en ninguna base real; desde la entrega 5 las emite la entrada central (secciones 8.4 y 8.5).**
5. **Entrada central** (D76, D97 a D99, D136): código de empresa, correo y contraseña en `app.almacenity.com`, Argon2id con rehash y contexto de empresa por pestaña. **Implementada y probada en una base desechable, sin migración nueva; convive con el inicio de sesión heredado, que se cierra por cuenta (D292, D294), sin habilitar en ningún entorno real mientras falten sus variables operativas y las migraciones de las entregas 1 a 4 (sección 8.5).**
6. **MFA administrativo** (D108, D114, D121, D129, D148, D152): passkeys, TOTP y códigos de recuperación de un solo uso, exigidos antes del panel a las cuentas administrativas. También se exige a la clase `desarrollador` (D152). **Implementada y probada en una base desechable; migración sin aplicar en ninguna base real (sección 8.6). La recuperación por el soporte central sin factores se implementó después, sin probar, y exige las pruebas de D284 (sección 8.30).**
7. **Alta, restablecimiento y cambio de correo** (D100, D101, D116, D117, D122, D123, D135, D138, D145, D156, D160): invitaciones como enlace de activación, aceptaciones, restablecimiento iniciado por un administrador y cambio de correo con reautenticación y aviso al correo anterior. Al ponerlos en funcionamiento, retirar los flujos heredados y el acceso del desarrollador a ellos con controles efectivos en la API, no solo con la marca `@FlujoHeredado` (D160). **Implementada y probada en una base desechable; migración sin aplicar en ninguna base real; textos legales, proveedor de correo y variables operativas pendientes, y producción bloqueada por D140 y D150 (sección 8.7).**
8. **Compra desde el catálogo** (D58, D64, D73, D102, D137, D143, D151): traspaso al dominio central, registro y perfil de cliente, reclamación de registros y código de resultado. Reclamo de perfiles creados por la empresa con confirmación y prueba de control de un contacto verificable (D151). **Requisito previo para habilitar el registro nuevo (D161):** sustituir el enlace automático por teléfono del registro heredado de HU-12 por ese reclamo; el registro nuevo no puede usar el enlace heredado. Precisada por D164 a D169. **Implementada y probada en una base desechable, con la resolución de los reclamos conflictivos (D165, D170 a D172) y la corrección de vínculos (D174 a D234); dieciocho migraciones sin aplicar en ninguna base real; producción sigue bloqueada (secciones 8.8 a 8.26).**
9. **Migración** (D134, D147): ensayo en un entorno aislado y migración por empresa, reversible y con comprobaciones. **Implementada y probada en una base desechable; migraciones sin aplicar y sin ejecutar en ningún entorno (sección 8.27). La recuperación central de D237 a D243, con la matriz de D284 a D288, está implementada, sin probar ni desplegar (secciones 8.30 y 8.31).**
10. **Google** (D109): método opcional vinculado por `sub`, con MFA para las cuentas administrativas. *Estado: implementada y probada en una base desechable, con sus dos migraciones sin aplicar y sin configurar ni probar con Google real (sección 8.28).*
11. **Contracción** (requisito previo del retiro global: resolver las cuentas sin correo, sesión ni factores, y las que tienen un correo sin verificar o sin control demostrable, D237 a D243; mientras quede un caso sin resolver, no se retira el teléfono para esa cuenta): retirar el inicio de sesión por teléfono y subdominio, el JWT en `localStorage`, los límites en memoria y la gestión de contraseñas por el dueño. **En parte (D292 y D294, secciones 8.32 y 8.33):** el inicio por teléfono ya se cierra en cada cuenta que completa su migración, su recuperación o su primer acceso central. Está sin probar ni desplegar. El retiro global sigue bloqueado: quien no tiene las pruebas de D284 no tiene otra vía (D287).

### 8.1 Estado de la entrega 1 (autorización y roles)

**Estado: implementada en parte.** Las pruebas automáticas de la sección «Verificación», incluida la suite e2e completa, pasaron en una base desechable con datos ficticios, después de corregir una carrera de los límites de plataforma ajena a la entrega. No se hizo revisión visual de las pantallas, y las migraciones de esta entrega **no se han aplicado** en la base de desarrollo, en producción ni en ninguna base real. Las partes diferidas a la entrega 7 ya están implementadas (sección 8.7) y el acceso comercial del desarrollador se retiró (D156, sección 8.29). Quedan los puntos de «Pendiente» (ver abajo).

**Migraciones creadas, sin aplicar en ninguna base real.** Antes de usar esta entrega hay que aplicarlas con `npm run db:deploy` en cada base, en este orden y solo después de revisar la historia de migraciones de cada entorno (D162, ver abajo).

`apps/api/prisma/migrations/20270107120000_roles_administrador_tienda` (tal como quedó en el commit `983f666`; no se modifica):

- amplía `roles_rol_origen_check` con `empleado` y `administrador_tienda`;
- actualiza `roles_permisos_predeterminados()` y `roles_crear_predeterminados()` (conservan `SET search_path`) para que las empresas nuevas nazcan con siete roles;
- crea en cada empresa existente los roles «Empleado» (sin permisos) y «Administrador de tienda» (`empleados.gestionar` y `clientes.registrar`), con sus permisos y su historial (`por_plataforma`);
- agrega `empleados.gestionar` al rol protegido de la clase `dueno` (D12), con historial;
- se detiene sin cambiar nada si alguna empresa ya tiene un rol llamado «Empleado» o «Administrador de tienda», sin distinguir mayúsculas.

`apps/api/prisma/migrations/20270108120000_permiso_clientes_gestionar` (posterior; no se modifica):

- actualiza `roles_permisos_predeterminados()` con `clientes.gestionar` en el rol Administrador de la empresa y en «Administrador de tienda», que conserva `clientes.registrar`;
- en las empresas existentes agrega a esos dos roles los permisos que les falten (`clientes.gestionar` y, en «Administrador de tienda», también `clientes.registrar`), con historial `permiso_agregado`;
- no duplica permisos, roles ni historial, y no vuelve a agregar un permiso que conste como quitado (`permiso_quitado`) en el historial de ese rol;
- está escrita para dejar el mismo estado final después de la versión comprometida de la migración anterior o después de la versión editada que estuvo en el commit `1e73ab4`, que daba `clientes.gestionar` en lugar de `clientes.registrar` al Administrador de tienda. Las e2e solo comprobaron el camino con la versión comprometida (la única que hay en el repositorio).

`apps/api/prisma/migrations/20270109120000_clientes_estado_historial` (posterior; D159):

- crea el tipo `accion_estado_cliente` (`desactivado`, `reactivado`) y la tabla `clientes_estado_historial` (`empresa_id`, `cliente_id`, `accion`, `realizado_por`, `origen`, `fecha`, `creado_en`, `actualizado_en`); no guarda credenciales, teléfonos, direcciones ni nombres;
- llaves compuestas por empresa hacia `clientes(empresa_id, id)` y `usuarios(empresa_id, id)` y llave hacia `empresas`, todas `RESTRICT`, con índices `(empresa_id, cliente_id, fecha)` y `(empresa_id, realizado_por)`;
- historial inmutable: el trigger `clientes_estado_historial_inmutable` (función `historial_pagos_inmutable`) impide modificar y borrar filas;
- RLS activo y forzado con la política por empresa de las demás tablas de negocio; el rol `app` recibe los privilegios por los privilegios por defecto de `scripts/roles-base.mjs`;
- no toca filas existentes: los cambios de estado anteriores a la migración no tienen registro.

La sustitución de `clientes.registrar` por `clientes.gestionar` en el Administrador de tienda no está aprobada en ninguna decisión, así que no se retira `clientes.registrar`. No cambia `roles.nombre` del rol «Dueño», la plantilla de ese nombre ni ningún otro dato existente (D118). Ninguna de las dos migraciones toca `clientes` (D155: la Encargada no recibe `clientes.gestionar`).

#### Historia de migraciones de cada entorno: revisar antes de cualquier despliegue (D162)

`20270107120000_roles_administrador_tienda` y `20270108120000_permiso_clientes_gestionar` se conservan intactas: no se editan, no se reemplazan y no se reordenan. La comprobación siguiente es obligatoria en cada entorno antes de desplegar, y el paso 4 detiene el despliegue hasta acordar la reconciliación.

El archivo de `20270107120000_roles_administrador_tienda` tuvo dos contenidos en la historia de Git:

| Versión | Commits | SHA-256 de `migration.sql` |
|---|---|---|
| Comprometida y vigente | `983f666`, `e224dcc` y el árbol de trabajo | `5fbda11382bdcb0d3d5bfcba23918897bd444e9b4772a7654a0cc0b79fd8785e` |
| Editada (retirada) | `1e73ab4` | `ac82a28d8b99bd176d5ee5515eea2df134e4cd30efb9314a62c139260a67a6e7` |

No se sabe si algún entorno aplicó la versión editada: no se consultó ninguna base real ni la de desarrollo. Antes de desplegar en cada entorno:

1. Con acceso de solo lectura, consultar `SELECT migration_name, checksum, finished_at, rolled_back_at FROM "_prisma_migrations" WHERE migration_name LIKE '20270107%' OR migration_name LIKE '20270108%';`.
2. Si no hay filas, la migración no se aplicó: se puede seguir con `npm run db:deploy`.
3. Si el `checksum` coincide con la versión comprometida, se puede seguir.
4. Si coincide con la versión editada, o con ninguna de las dos, **detener el despliegue** de ese entorno hasta acordar su reconciliación: no aplicar ninguna migración posterior (tampoco `20270108120000` ni `20270109120000`), no borrar ni editar filas de `_prisma_migrations` y no usar `prisma migrate resolve` sin un plan aprobado.

Plan de reconciliación propuesto para el paso 4 (no aprobado ni probado):

- copia de seguridad restaurable del entorno;
- en un entorno aislado restaurado desde esa copia: comparar roles, `rol_permisos` y `roles_historial` de los roles `empleado` y `administrador_tienda` y del rol protegido `dueno` con el estado esperado de la versión comprometida;
- aplicar allí `20270108120000_permiso_clientes_gestionar`, que está escrita para converger desde la versión editada, y comprobar conteos y permisos por empresa;
- decidir con evidencia cómo dejar registrada la diferencia de `checksum` antes de tocar el entorno real.

Comprobado en la base desechable de las e2e: el `checksum` que guarda Prisma 7 en `_prisma_migrations` es el SHA-256 del archivo (`5fbda113…` para la versión comprometida).

**Reversión.** No hay script de reversión para `20270107120000`, `20270108120000` ni `20270109120000`. La reversión documentada de la fase 27 (`apps/api/prisma/reversiones/20261209120000_roles_contraccion.sql`) ya no se puede aplicar tal cual en una base con estas migraciones, porque vuelve `roles.rol_origen` a un enum sin `empleado` ni `administrador_tienda`. Las e2e de migraciones antiguas retiran esos roles y permisos dentro de una transacción que se revierte (`test/aislamiento/estado-anterior-roles.ts`). Para producción falta una reversión aprobada de estas migraciones (D147). Revertir `20270109120000` borraría el historial de estado de los perfiles, que es inmutable; necesita una decisión antes de escribirse.

#### Implementado en el código

- **Permisos nuevos de ámbito de negocio, independientes entre sí (D120, D127):**
  - `empleados.gestionar` («Gestionar cuentas de empleados»);
  - `clientes.gestionar` («Crear y actualizar perfiles de clientes»).

  Por defecto los tienen el rol Administrador de la empresa (D12) y «Administrador de tienda»; ningún otro rol predeterminado (D106). «Administrador de tienda» conserva también `clientes.registrar`.
- **`clientes.gestionar` y la Encargada (D155).** No es permiso predeterminado de la Encargada. Como es de ámbito de negocio, el Administrador de la empresa puede asignarlo al rol Encargada desde la administración de roles (`PATCH /api/seguridad/roles/:id`); la API lo valida en cada operación y por empresa. No hubo que cambiar código: se agregaron pruebas.
- **Rol «Empleado»** (`empleado`, clase `empleado`) sin permisos (D119, D128). Da acceso al perfil propio, cuyas rutas solo exigen sesión, y a lo que el Administrador de la empresa le asigne. Si un usuario no tiene ninguna sección, la página de inicio se lo indica.
- **Rol «Administrador de tienda»** (`administrador_tienda`, clase `empleado`, no protegido). El Administrador de la empresa lo asigna, lo revoca y edita sus permisos como cualquier rol de empleado.
- **Cuentas de empleados comunes:** `GET /api/seguridad/empleados`, `GET …/:id` y `PATCH …/:id` (`apps/api/src/seguridad/empleados/`).
  - En cada operación exigen `empleados.gestionar`, la clase `dueno` o `empleado` (el desarrollador recibe 403) y la empresa de la sesión (RLS y `empresaExigida`).
  - Solo alcanzan a usuarios de clase `empleado` cuyo rol no tiene `empleados.gestionar`. Para cualquier otro usuario responden 404: clientes, desarrolladores, Administradores de la empresa, otros Administradores de tienda o usuarios de otra empresa.
  - El `PATCH` solo admite `nombre` y `activo`; `ValidationPipe` rechaza `correo`, `telefono`, `rolId`, `contrasena` y cualquier otro campo.
  - Bloquea el usuario (`FOR UPDATE`) y su rol (`FOR SHARE`), y comprueba que el rol siga sin `empleados.gestionar` antes de cambiar nada.
- **Perfiles de clientes:** `GET /api/ventas/clientes`, `GET …/:id`, `POST`, `PATCH …/:id` y, nuevos, `GET …/inactivos`, `POST …/:id/desactivar` y `POST …/:id/reactivar`.
  - Consultar y crear perfiles activos aceptan `clientes.registrar` (como antes) o `clientes.gestionar`. Actualizar, listar inactivos, desactivar y reactivar exigen `clientes.gestionar`; reactivar exige además la clase `dueno` (D157). Todas operan solo sobre la empresa de la sesión.
  - El `PATCH` admite solo `nombre`, `telefono` y `direccion`, sobre perfiles activos, con las reglas del alta: el teléfono no puede estar en otro perfil activo (409 con ese perfil) ni ser el de un usuario que no sea cliente (409).
  - **Desactivar (D154, D158)** cambia solo `clientes.activo`: no borra el perfil ni su historial de pedidos, no cancela ni modifica pedidos (tampoco los pendientes) y no toca `usuarios`, así que la cuenta de acceso sigue activa e inicia sesión. Repetirlo no cambia nada (204). Un perfil inactivo no aparece en la lista ni en `GET …/:id`, no se puede editar y no sirve para crear pedidos nuevos: el pedido propio del cliente responde 403 y el pedido a su nombre por un empleado responde 400 (comprobaciones que ya existían). Sigue disponible para quien tenga `clientes.gestionar` (Administrador de la empresa, Administrador de tienda, la Encargada si se le asigna y el desarrollador).
  - **Reactivar (D154, D157)** solo lo hace el Administrador de la empresa: el servicio exige la clase `dueno` además de `clientes.gestionar` y de la empresa de la sesión. El Administrador de tienda, la Encargada con el permiso y el desarrollador reciben 403 («Solo el Administrador de la empresa puede reactivar perfiles de clientes») sin bloquear ni cambiar el perfil. Como el teléfono de un perfil inactivo puede estar ya en otro perfil activo (D154), reactivar aplica la misma regla que el alta y la edición: si otro perfil activo tiene ese teléfono, o es el de un usuario que no es cliente, responde 409 sin cambiar nada.
  - **Historial de pedidos con el perfil inactivo (D158).** `GET /api/ventas/mis-pedidos` y `GET /api/ventas/mis-pedidos/:numero` aceptan el perfil vinculado a la cuenta aunque esté inactivo, y solo muestran pedidos de ese perfil (404 para los ajenos). Crear pedidos sigue exigiendo un perfil activo.
  - **Auditoría (D159).** Cada desactivación o reactivación que cambia el estado agrega, en la misma transacción, una fila a `clientes_estado_historial` con el perfil, la acción, quién la hizo (`realizado_por`), `origen` (`persona`) y la fecha. Los reintentos sin cambio de estado y los intentos rechazados (403, 404 o 409) no agregan filas. No hay todavía consulta del historial en la API ni en la web.
  - Crear, actualizar, desactivar o reactivar un perfil no lo vincula a ninguna cuenta (D137, D151).
- **Roles reservados al Administrador de la empresa.** El Administrador de tienda no crea, modifica, elimina ni asigna roles: las rutas exigen `roles.administrar` o `usuarios.gestionar`, que son del ámbito `dueno`, y la clase `dueno` (D105, D113).
- **Denegación por defecto (D107).** `PermisosGuard` rechaza con 403 toda ruta autenticada que no declare `@Permiso`, `@PermisosTodos` o la marca `@SoloSesion`. `@SoloSesion` marca las rutas del perfil propio y de las notificaciones push. Las rutas públicas y las de plataforma no cambian.
- **Nombre visible «Administrador de la empresa» (D118, D126)** en la etiqueta de la clase `dueno`, en los textos de roles, usuarios e invitación y en los mensajes de la API. Los roles de clase `dueno` que conservan el nombre guardado «Dueño» se muestran como «Administrador de la empresa» (`nombreVisibleDelRol`).
- **Web.**
  - `/empleados`, solo para la clase `empleado` con `empleados.gestionar`: lista con búsqueda y edición del nombre y del estado.
  - `/clientes`, con `clientes.gestionar`: pestañas «Activos» e «Inactivos», búsqueda y paginación, alta, edición y «Desactivar perfil» con confirmación en la ficha. El botón «Reactivar» de la pestaña de inactivos solo aparece para la clase `dueno`; a los demás se les indica que solo el Administrador de la empresa puede reactivar. La API aplica la regla aunque la web no la muestre.
  - `/usuarios` sigue reservada a `usuarios.gestionar`, y la creación de usuarios y los roles, a la clase `dueno`.

#### Diferido a la entrega 7 (implementado en la entrega 7)

- creación de cuentas de empleados por el Administrador de tienda, con el rol «Empleado» (D113, D119);
- inicio de restablecimientos por el Administrador de tienda (D101, D106).

Ambos están implementados en la entrega 7 con la invitación al correo y el restablecimiento por enlace (sección 8.7). No hay contraseña temporal ni otro mecanismo equivalente.

#### Flujos heredados de credenciales (retirados en la entrega 7)

**Retirados en la entrega 7** (sección 8.7): las tres rutas ya no existen en la API (responden 404), `PATCH /api/seguridad/usuarios/:id` rechaza `correo` con 400, la marca `@FlujoHeredado` se eliminó y nadie, tampoco el desarrollador, puede elegir, escribir o ver la contraseña de otra persona ni sustituir su correo. Lo que sigue se conserva como historial.

Estos flujos de la versión anterior **no cumplían D100, D101, D117, D123 ni D156**:

- crear usuarios eligiendo la contraseña inicial (`POST /api/seguridad/usuarios`);
- restablecer una contraseña escribiéndola (`PUT /api/seguridad/usuarios/:id/contrasena`);
- cambiar el correo de otra persona (`PATCH /api/seguridad/usuarios/:id` con `correo`).

*(Historial.)* Las tres rutas llevaban la marca `@FlujoHeredado` (`apps/api/src/comun/decoradores/flujo-heredado.decorator.ts`), con las decisiones que incumplen y su reemplazo (entrega 7). **La marca era solo documental, no un control de acceso (D160):** ningún guard la leía y no cambiaba quién podía usar las rutas.

Se conservaron como flujos heredados de transición hasta que la entrega 7 puso en funcionamiento la invitación, el restablecimiento por enlace y el cambio de correo con verificación. Ninguna decisión aprobada los declaró conformes ni fijó su permanencia.

- El Administrador de tienda no podía usarlos: exigían `usuarios.gestionar`, que es del ámbito `dueno` y no se asigna a la clase `empleado`. Crear usuarios exigía además la clase `dueno`.
- **Desarrollador (D156, D160).** Antes de la entrega 7, la clase `desarrollador` podía restablecer contraseñas y cambiar el correo de cuentas empresariales con estas rutas, en contra de D156. **Ya no puede:** la entrega 7 retiró las rutas (D160) y la sección 8.29 le quitó el acceso comercial. D156 está implementada.

#### Pendiente

- **Acceso comercial del desarrollador (D156).** No se cambió en esta entrega; se retiró después (sección 8.29). El acceso del soporte a datos de una empresa (D6, D148) sigue sin diseñar y no lo reemplaza.
- **MFA del desarrollador (D152)** y de las cuentas administrativas (D108, D114): implementado en la entrega 6 (sección 8.6).
- **Puntos de perfiles inactivos que ninguna decisión fija** (D157 a D159 resolvieron los demás):
  - editar o cancelar un pedido pendiente: la persona titular recibe 403 en `PUT` y `POST …/cancelar` de «Mis pedidos» mientras el perfil esté inactivo (conducta que ya existía); los empleados siguen pudiendo editarlo o cancelarlo según sus permisos;
  - consulta del historial de estado (`clientes_estado_historial`): se registra, pero no hay ruta ni pantalla para verlo.
- **Retiro del acceso del desarrollador** a los flujos heredados: hecho en la entrega 7 con el retiro de las rutas (D160). El acceso comercial por defecto se retiró después (sección 8.29).

#### Registro heredado de HU-12 (transitorio, no conforme)

**Actualización:** la entrega 8 retiró este enlace automático (sección 8.8). Lo que sigue describe el estado al cerrar la entrega 1.

El registro de clientes (HU-12, `POST /api/seguridad/registro`) todavía vincula automáticamente la cuenta nueva con un perfil **activo** sin cuenta del mismo teléfono. Es una conducta heredada y transitoria y **no es conforme** con D137 ni con D151: el teléfono no identifica ni vincula cuentas (D110, D154), y un perfil solo se reclama con confirmación expresa y prueba de control de un contacto verificable.

Este registro no sirve de base para el registro nuevo. Se conserva solo mientras siga el flujo anterior (D161). El registro nuevo de la entrega 8 debe aplicar D137 y D151 sin vincular por coincidencia de teléfono, y no puede usar este enlace.

**Bloquea la habilitación del registro nuevo de clientes (D161):** antes de habilitarlo, la entrega 8 debe sustituir este enlace automático por el reclamo confirmado de D151 (confirmación expresa y prueba de control de un contacto verificable). HU-12 no se considera conforme mientras el enlace heredado exista.

No vincula perfiles inactivos: ese caso está comprobado en una e2e. La gestión de perfiles tampoco vincula, pero cambiar el teléfono de un perfil sin cuenta, o reactivarlo, lo deja disponible para ese enlace heredado.

#### Verificación

Ejecutadas con datos ficticios, sin tocar la base de desarrollo ni ninguna base real:

- pruebas unitarias de la api (`npm test -w @almacenity/api`) y de la web (`npm test -w @almacenity/web`);
- e2e completas (`npm run test:e2e`, con `DATABASE_URL_E2E` apuntando a un contenedor `pgvector/pgvector:pg17` desechable, en un puerto aleatorio de 127.0.0.1, en memoria y con contraseña aleatoria, eliminado al terminar);
- tipos de la api incluidas las pruebas (`tsc --noEmit` con un tsconfig temporal que incluye `src`, `test` y `prisma`) y de la web (`tsc -b`);
- `npm run lint` y `npm run format:check`.

Resultados de la corrida anterior (D154 a D156): api 109 suites y 1658 pruebas unitarias; web 124 archivos y 1941 pruebas; e2e 122 suites y 2649 pruebas, con 2648 aprobadas; la restante se corrigió y se volvió a ejecutar sola con sus dos suites hermanas (3 suites y 20 pruebas aprobadas).

Resultados de la corrida de D157 a D162, antes de corregir la carrera de límites: api 109 suites y 1663 pruebas unitarias; web 124 archivos y 1943 pruebas; tipos, lint y formato sin errores; la suite e2e completa no quedó en verde:

- primera corrida: 122 suites y 2659 pruebas, 3 fallidas. Dos eran de `migracion-empresa-unicos-llaves` (la llave nueva `clientes_estado_historial_cliente_id_fkey` impedía borrar `clientes_empresa_id_id_key` al reconstruir el estado anterior) y se corrigieron en la prueba. La tercera es la de abajo;
- segunda corrida: 122 suites y 2659 pruebas, 2657 aprobadas. Fallaron dos pruebas de `limites-plataforma-postgresql`: «los registros concurrentes no pierden incrementos…» (`limites_plataforma_tiempos_check`) y, después de esa, «la purga borra solo los contadores vencidos…» (encontró una fila de más);
- esa suite junto con `migracion-empresa-unicos-llaves`, `perfiles-clientes` y `aislamiento-perfiles`, ejecutadas solas tres veces: 48 de 48 en la primera y la tercera; en la segunda volvió a fallar solo la prueba de concurrencia.

La falla de concurrencia era intermitente y no dependía de los cambios de D157 a D162: `registrar_fallos_limites_plataforma` (migración `20270106120000_limites_plataforma`) tomaba `now()`, la hora de inicio de la transacción. Si una transacción que empezó antes esperaba el bloqueo de la fila y la actualizaba después de que otra, iniciada más tarde, la creó o reinició su ventana, dejaba `ultimo` antes de `inicio` y violaba el `CHECK`.

**Corrección de la carrera de límites (arreglo técnico, sin cambiar límites ni reglas).** La migración nueva `20270110120000_limites_plataforma_concurrencia`, **sin aplicar en ninguna base persistente**, reemplaza la función con `CREATE OR REPLACE` (conserva dueño, permisos, `SECURITY DEFINER`, `search_path`, firma, validaciones y resultado): para cada clave, en orden, bloquea la fila y solo entonces toma la hora (`clock_timestamp()`, nunca anterior al `ultimo` guardado); si la fila no existe la inserta con `ON CONFLICT DO NOTHING` y, si otra transacción la creó mientras tanto, la bloquea y la actualiza. `20270106120000` no se modificó. Prueba de regresión determinista en `limites-plataforma-postgresql.e2e-spec.ts`, con dos transacciones coordinadas en las que la que espera empezó 50 ms antes y se comprueba que de verdad espera un bloqueo:

- la versión anterior, cargada en `pg_temp` desde el archivo de la migración original, falla con `23514` sobre una clave nueva y sobre una ventana vencida;
- con la versión nueva: clave que no existía, ventana vencida reiniciada por la otra transacción y ventana vigente; en los tres casos no se pierden incrementos, `inicio <= ultimo`, `vence_en = inicio + ventana`, `ultimo` no retrocede y, después, la purga borra solo la ventana vencida.

Resultados después de la corrección: la suite `limites-plataforma-postgresql` sola, 6 corridas con 24 de 24 pruebas aprobadas en cada una; **suite e2e completa: 122 suites y 2664 de 2664 pruebas aprobadas**; api 109 suites y 1663 pruebas unitarias; web 124 archivos y 1943 pruebas; tipos, lint y formato sin errores.

Pruebas nuevas:

- unitarias: `empleados.service.spec.ts`, `flujos-heredados.spec.ts`, casos de `clientes.service.spec.ts`, `permisos.guard.spec.ts` y `permisos.spec.ts`;
- web: `PaginaClientes.test.tsx` (también el botón «Reactivar» solo para la clase `dueno`);
- e2e: `empleados.e2e-spec.ts`, `perfiles-clientes.e2e-spec.ts` (autorización de la reactivación, historial con el perfil inactivo, pedido pendiente intacto y auditoría inmutable) y `aislamiento-perfiles.e2e-spec.ts` (RLS de `clientes_estado_historial`). Se agregaron la tabla nueva y sus llaves a las pruebas que enumeran tablas y llaves por empresa.

Se actualizaron las pruebas que la entrega había dejado desactualizadas: textos de «Administrador de la empresa», siete roles predeterminados, ruta sin marca con 403 y migraciones antiguas.

No se comprobó:

- la revisión visual de `/clientes`, `/empleados` ni de los textos en celular, tableta y escritorio;
- la aplicación de las migraciones en una base que tuviera aplicada la versión editada de `20270107120000`;
- ninguna base real.

### 8.2 Estado de la entrega 2 (código de empresa)

**Estado: implementada y probada en una base desechable con datos ficticios** (resultados en «Verificación»). La migración **no se ha aplicado** en la base de desarrollo, en producción ni en ninguna base real. El código todavía no se usa para iniciar sesión: la entrada central con código de empresa, correo y contraseña es la entrega 5, y esta entrega no cambia la autenticación, las sesiones ni las credenciales.

**Migración creada, sin aplicar:** `apps/api/prisma/migrations/20270111120000_codigo_empresa`, posterior a `20270110120000_limites_plataforma_concurrencia`. No modifica migraciones anteriores. Antes de aplicarla con `npm run db:deploy` en un entorno valen las comprobaciones de la sección 8.1 (D162), porque se aplica después de las migraciones de la entrega 1.

- **Columna `empresas.codigo_empresa`** (`TEXT`, nula), distinta de `identificador` y de `subdominio` (D146). Índice único `empresas_codigo_empresa_key` y `CHECK` `empresas_codigo_empresa_check`: `^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$` (de 3 a 40 caracteres ASCII en minúsculas, letras, números y guiones, empieza y termina en letra o número) y distinto de `www`, `api`, `admin`, `app`, `mail` y `status` (D21, D153). **`NULL` significa código pendiente de asignación por un operador de plataforma**; está documentado con `COMMENT ON COLUMN`. Cuando exista la entrada central (entrega 5), una empresa con el código pendiente no podrá usarla hasta que un operador se lo asigne.
- **Registro de códigos `codigos_empresa`** (`codigo` como llave primaria, `empresa_id`, `origen`, `asignado_por`, `asignado_en`, `retirado_en`). Guarda todo código asignado y es lo que impide reutilizarlos:
  - `origen` es `subdominio_inicial` (migración), `alta` (empresa nueva) u `operador`; con `operador`, `asignado_por` (llave a `operadores_plataforma`, `RESTRICT`) es obligatorio, y en los demás casos está vacío;
  - el mismo `CHECK` de formato y nombres reservados;
  - una empresa tiene a lo sumo un código (`empresa_id` único);
  - inmutable (trigger `codigos_empresa_inmutables`): no se borra ni se edita. La única actualización admitida es la de la llave `codigos_empresa_empresa_id_fkey` (`ON DELETE SET NULL`) al borrar la empresa, y solo si la empresa ya no existe: deja `empresa_id` vacío y fija `retirado_en`. El código retirado sigue en el registro y no se vuelve a asignar;
  - sin privilegios para los roles de la API, de plataforma ni de aprovisionamiento de operadores (revocados en la migración y en `TABLAS_SIN_ACCESO_APP` de `scripts/roles-base.mjs`).
- **Código inicial de las empresas existentes (D153).** La migración copia el subdominio a `codigo_empresa`, y lo registra con origen `subdominio_inicial`, solo para las empresas cuyo subdominio cumple el formato de D146 y no es reservado. Las demás quedan con `codigo_empresa` vacío: no se normaliza, no se pasa a minúsculas, no se deriva del nombre comercial ni se inventa un reemplazo.
- **Empresas nuevas.** El trigger `empresas_registrar_codigo` (`BEFORE INSERT OR UPDATE`) asigna como código el subdominio de la empresa nueva si cumple D146, no es reservado y nunca se asignó (ni en uso ni retirado); si no, el alta queda pendiente de la asignación del operador. `empresas_registrar_codigo_alta` (`AFTER INSERT`) lo registra con origen `alta`. El alta no acepta un código explícito (`23514`). `crear_empresa` conserva su firma.
- **Estabilidad.** Un código asignado no cambia ni se borra (`23514`, también con el rol propietario). Un código pendiente solo se escribe si ya está en el registro a nombre de esa empresa. Cambiar el subdominio después no cambia el código. No hay flujo para renombrarlo.
- **Asignación por un operador.** Función `asignar_codigo_empresa(hash_sesion, empresa, nuevo)`, con los controles de D16: `SECURITY DEFINER`, propietario de migraciones, `search_path = pg_catalog, pg_temp`, referencias cualificadas, sin SQL dinámico y `EXECUTE` solo para el rol de plataforma (`FUNCIONES_PLATAFORMA`). Comprueba en la base la sesión del operador con MFA y el permiso `plataforma.empresas.crear`, bloquea la empresa, valida formato y nombres reservados, y en la misma transacción inserta el registro con `asignado_por` y `asignado_en` y escribe el código. Devuelve `asignado`, `sin_cambios`, `ya_asignado`, `invalido`, `ocupado`, `retirado`, `inexistente` o `NULL`. Las altas y las asignaciones comparten el bloqueo `pg_advisory_xact_lock(7303, 0)`, así que dos asignaciones simultáneas del mismo código no lo obtienen las dos.
  - **Decisión de implementación:** la asignación inicial reutiliza el permiso de alta, `plataforma.empresas.crear`, porque completa el alta de la empresa. No se creó un permiso nuevo.

**API de plataforma** (no hay pantallas de plataforma para empresas; la operación es solo por API):

- `PATCH /api/plataforma/empresas/:id/codigo` `{ codigo }` (`@PermisoPlataforma('plataforma.empresas.crear')`, con sesión de operador y MFA). No transforma la entrada: un valor con mayúsculas o espacios se rechaza, no se convierte. El DTO valida el formato y el servicio, además, los nombres reservados; la función los vuelve a validar en la base. Responde 200 `{ id, codigoEmpresa, asignado }` (`asignado: false` si la empresa ya tenía ese mismo código), 400 si el código es inválido o reservado, 409 si lo usa otra empresa, si está retirado o si la empresa ya tiene otro código, 404 si la empresa no existe y 403 sin permiso o sin MFA.
- `GET /api/plataforma/empresas` incluye `codigoEmpresa` (`null` si está pendiente).
- `POST /api/plataforma/empresas` responde también `codigoEmpresa`: el subdominio si sirvió como código, o `null` si el alta quedó pendiente del operador.

**Empresas existentes que requerirían asignación por operador.** Las que, al aplicar la migración, tengan un subdominio que no cumpla D146. Como el `CHECK` del subdominio (migración `20270102120000`) ya exige etiquetas DNS en minúsculas no reservadas, en la práctica son las de subdominio de 1 o 2 caracteres o de 41 a 63 caracteres. La única empresa que crean las migraciones y la semilla es la interna, `principal`, que recibe ese código. No se consultó ninguna base real ni la de desarrollo, así que no se sabe si hay otras. Antes de aplicar la migración en un entorno se pueden contar con una consulta de solo lectura:

```sql
SELECT id, identificador, subdominio FROM empresas
WHERE subdominio !~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'
   OR subdominio = ANY (ARRAY['www', 'api', 'admin', 'app', 'mail', 'status']);
```

Después de aplicarla, las pendientes son `SELECT id, identificador, subdominio FROM empresas WHERE codigo_empresa IS NULL;`.

**Reversión.** No hay script de reversión. Revertir borraría el registro de códigos retirados, que es lo que impide reutilizarlos, así que necesita una decisión antes de escribirse (D147).

**Pruebas.**

- Unitarias (`empresas-plataforma.service.spec.ts`): formato canónico y nombres reservados (`esCodigoEmpresaValido`), rechazo en el servicio sin llamar a la base, entrada sin transformar, traducción de cada resultado y código del alta o pendiente.
- E2E nueva `test/codigo-empresa.e2e-spec.ts`:
  - migración: la interna recibe `principal`; repetida en una transacción revertida sobre datos ficticios, asigna solo el subdominio válido y deja pendientes uno corto, uno de más de 40 caracteres, uno reservado y uno con mayúsculas sin normalizarlos;
  - alta: subdominio válido con registro `alta`; corto o largo, pendiente sin registro; `crear_empresa` en los dos casos; código explícito rechazado; subdominio igual a un código retirado, pendiente; cambiar el subdominio no cambia el código;
  - asignación: listado con pendientes en `null`; 400 por formato y por cada nombre reservado; asignación con quién y cuándo; repetición idempotente; 409 si ya tiene código, si lo usa otra empresa (también una suspendida) o si está retirado; 404; 403 sin permiso o sin MFA y 401 sin sesión; la función devuelve `NULL` con sesiones inválidas y `invalido` con formatos inválidos o reservados; dos asignaciones simultáneas, una gana;
  - base: código inmutable y registro inmutable aun con el rol propietario, código pendiente que no se escribe sin registro, `CHECK` del registro, privilegios de los roles y atributos de las funciones.
- `alta-empresas.e2e-spec.ts`: el alta responde `codigoEmpresa`, y un subdominio que no sirve deja el alta pendiente hasta la asignación por API.
- Actualizadas: `privilegios-base` (tabla y función nuevas, 30 privilegios del rol de plataforma), `separacion-plataforma` (tabla, ruta y campo `codigoEmpresa`), `aislamiento-restricciones` (llave nueva hacia operadores) y `migracion-operadores-plataforma` (orden al rehacer las tablas).

**Verificación.**

Todas en un PostgreSQL desechable (contenedor con datos en `tmpfs`, puerto local aleatorio, sin volúmenes y sin bases `almacenity*` previas), destruido al terminar; nunca contra la base de desarrollo ni una base real:

- **suite e2e completa: 123 suites y 2714 de 2714 pruebas aprobadas** (segunda corrida). La primera tuvo 2 fallas de enumeración que la entrega había dejado desactualizadas: `permisos-plataforma` (campo `codigoEmpresa` del listado) y `aislamiento-rutas` (falta la ruta nueva en `test/aislamiento/inventario-rutas.ts`). Se corrigieron y se volvió a correr la suite completa;
- antes, las suites afectadas, ejecutadas juntas: 7 suites y 322 pruebas aprobadas. Esa corrida detectó que el trigger del registro admitía vaciar `empresa_id` con un `UPDATE` directo; se corrigió para admitirlo solo cuando la empresa ya no existe;
- api: 109 suites y 1690 pruebas unitarias;
- tipos de la api con las pruebas (`tsc --noEmit` sobre `src`, `test` y `prisma`) y de la web (`tsc -b`), lint y formato sin errores. No se ejecutaron las pruebas de la web, que no cambió;
- `prisma validate` y `prisma generate`; `prisma migrate diff` entre la base desechable migrada y `schema.prisma` no muestra diferencias de esta entrega (solo una anterior, el nombre de la llave `invitaciones_dueno_usuario_id_fkey`).

No se comprobó:

- la aplicación de la migración en ninguna base real ni en la de desarrollo;
- pantallas: no hay interfaz de plataforma para empresas y no se cambió la web.

### 8.3 Estado de la entrega 3 (correo y enlaces)

**Estado: infraestructura implementada y probada en una base desechable con datos ficticios** (resultados en «Verificación»). La migración **no se ha aplicado** en la base de desarrollo, en producción ni en ninguna base real. **No se implementó ni se expuso ningún flujo de cuenta:** no hay rutas nuevas de invitación, alta, aceptación, restablecimiento ni cambio de correo, y ningún flujo existente usa todavía estos componentes. Esos flujos son de la entrega 7. No cambian el inicio de sesión (sigue por teléfono), el código de empresa, las sesiones ni el MFA.

**Migración creada, sin aplicar:** `apps/api/prisma/migrations/20270112120000_correo_enlaces_cuenta`, posterior a `20270111120000_codigo_empresa`. No modifica migraciones anteriores. Antes de aplicarla con `npm run db:deploy` en un entorno valen las comprobaciones de la sección 8.1 (D162).

**Correo de la cuenta (D60, D97):**

- índice único `usuarios_correo_normalizado_key` sobre `(empresa_id, lower(btrim(correo)))`: el correo es único dentro de cada empresa con la normalización existente (recortar espacios y minúsculas) y se puede repetir entre empresas. Se conserva el índice exacto `usuarios_correo_key`. Prisma no representa índices sobre expresiones. Sin reglas propias de Gmail ni fusiones por coincidencia de correo;
- si en alguna empresa ya hay dos cuentas cuyos correos chocan al normalizarlos, la migración se detiene sin cambiar nada (`unique_violation`). No corrige ni fusiona cuentas;
- columna `usuarios.correo_verificado_en`. Los correos existentes quedan **sin verificar**: un correo no cuenta como verificado hasta completar la verificación;
- trigger `usuarios_correo_verificacion`: una cuenta no se crea con el correo ya verificado; cambiar el correo por cualquier vía, incluidos los flujos heredados de transición, quita la verificación, salvo que el mismo cambio la registre (consumo de un enlace de cambio de correo). `CHECK`: no hay verificación sin correo;
- el teléfono no cambia: sigue siendo dato de contacto. El inicio de sesión actual por teléfono no se tocó; el inicio de sesión con correo es de la entrega 5.

**Tabla `enlaces_cuenta`** (tabla de negocio con RLS activo y forzado por empresa, como las demás):

- guarda solo el hash SHA-256 del token (`token_hash`, único, `CHECK` de 64 hexadecimales), nunca el token ni la URL, ligado a la empresa, la cuenta (llave compuesta hacia `usuarios(empresa_id, id)`, `RESTRICT`), el propósito y el correo de destino (normalizado);
- propósitos (`proposito_enlace_cuenta`) y vigencias fijadas en la base por `vigencia_enlace_cuenta()` y el `CHECK` `enlaces_cuenta_vigencia_check` (`vence_en = creado_en + vigencia`): `invitacion_primer_administrador`, 24 horas (D122, D131, D145); `invitacion_empleado`, 72 horas (D131, D145); `restablecimiento_contrasena`, una hora (D124); `cambio_correo`, una hora (D130). No hay enlace de activación separado de la invitación (D145);
- de un solo uso: el trigger `enlaces_cuenta_proteger` exige que nazca pendiente y solo permite marcarlo una vez como usado o como invalidado; nada más cambia, ni siquiera con el rol propietario;
- a lo sumo un enlace pendiente por cuenta y propósito (índice único parcial `enlaces_cuenta_pendiente_key`).

**Componentes de la API (sin rutas):**

- `apps/api/src/comun/correo/`: interfaz desacoplada `CorreoTransaccional` (`enviar({ destinatario, asunto, texto })`, token `CORREO_TRANSACCIONAL`) y `CorreoModule`. La variable `CORREO_CUENTAS_CANAL` admite solo:
  - vacía (por omisión): `CorreoNoConfigurado`, que rechaza todo envío con un mensaje genérico;
  - `buzon_local`: `BuzonLocalCorreo`, un buzón en memoria (los últimos 100 mensajes) que no envía nada, no escribe en registros y solo arranca con `NODE_ENV` igual a `development` o `test`. Con cualquier otro valor, o sin `NODE_ENV`, la API no arranca.

  Cualquier otro valor de la variable impide arrancar. **El proveedor real sigue pendiente** (D84, D144): no se eligió ni se integró ninguno, y no se hace ninguna llamada externa. El buzón SMTP local de operadores (`CORREO_OPERADORES_*`) es otro canal y no cambió.
- `apps/api/src/seguridad/enlaces/`:
  - `EnlacesCuentaService.emitir`: bloquea la cuenta en su empresa, invalida el enlace pendiente del mismo propósito y crea el nuevo con un token de 32 bytes aleatorios (`crypto.randomBytes`, base64url), del que guarda solo el hash. Devuelve el token al llamador para armar el enlace. Las invitaciones van al correo actual de la cuenta, aunque esté sin verificar (se verifica al aceptar, D122 y D145); el restablecimiento solo al correo verificado (D101); el cambio de correo, al correo nuevo, que no puede ser el actual ni estar en uso en la empresa, y el correo vigente no cambia (D117, D130). Si no se puede emitir, lanza `EnlaceNoEmitido` con un motivo interno; la entrega 7 debe responder de forma genérica;
  - `EnlacesCuentaService.consumir`: busca por hash dentro de la empresa pedida y con bloqueo. Responde siempre `null`, sin distinguir la causa, si el token tiene mal formato, no existe, es de otra empresa o de otro propósito, ya se usó, fue reemplazado o venció. Al vencer, o si el correo de la cuenta cambió desde la emisión, lo marca invalidado. Si es válido lo marca usado y aplica su efecto: las invitaciones verifican el correo (D122); el cambio de correo reemplaza el correo y lo deja verificado (salvo que otra cuenta lo haya tomado, y entonces se invalida); el restablecimiento solo exige que el correo siga verificado. Elegir la contraseña, el MFA y las aceptaciones de D138 son de la entrega 7;
  - las dos operaciones aceptan la transacción del llamador, para que la entrega 7 las combine con sus pasos;
  - `EnvioEnlacesService.enviar`: compone el mensaje del propósito, con su vigencia, y pone el token en el fragmento del enlace (`#`) para que no llegue al servidor ni a sus registros. Si el envío falla responde 503 con un mensaje genérico, sin el enlace, el token ni el destinatario. Los mensajes no incluyen promociones: el correo no se conecta a promociones, que siguen separadas y opcionales (D138, D141);
  - `LimitesEnlacesService`: límites por operación y propósito sobre el almacén compartido de PostgreSQL de los límites de plataforma (las claves se guardan como hash). Emisión: por IP, empresa y cuenta (empresa y correo normalizado), en ventanas de una hora; se cuenta antes de buscar la cuenta, así que responde igual exista o no. Fallos de consumo: por IP, en ventanas de 15 minutos (hasta D224, también por empresa). Umbrales por omisión configurables con `ENLACES_EMISIONES_POR_IP` (20), `ENLACES_EMISIONES_POR_EMPRESA` (50), `ENLACES_EMISIONES_POR_CUENTA` (5) y `ENLACES_FALLOS_CONSUMO_POR_IP` (30); son provisionales hasta calibrarlos con métricas reales (D142). Al superarlos responde 429 con el mensaje genérico de intentos.

**Sigue diferido a la entrega 7:** las rutas y pantallas de invitación del primer Administrador y de empleados, aceptación con contraseña, MFA y aceptaciones (D138), restablecimiento iniciado por el administrador, cambio de correo con reautenticación y aviso al correo anterior (D117), y el retiro de los flujos heredados. La invitación del primer Administrador de la fase 15e (`invitaciones_dueno`, por teléfono y con canal simulado) no cambió. Los flujos heredados de crear usuarios con contraseña inicial, restablecer contraseñas escribiéndolas y cambiar el correo de otra persona **siguen en transición y no son conformes con D100, D101 y D123**; no se cambiaron ni se retiraron.

**Reversión.** No hay script de reversión. Revertir borraría los enlaces pendientes y la marca de verificación de los correos; necesita una decisión antes de escribirse (D147).

**Pruebas.**

- Unitarias:
  - `comun/correo/correo-transaccional.spec.ts`: buzón solo en `development` o `test`, copias, capacidad, destinatarios inválidos, canal sin configurar y canal desconocido;
  - `seguridad/enlaces/mensajes-enlaces.spec.ts`: vigencias aprobadas, token en el fragmento y mensaje por propósito sin promociones;
  - `enlaces-cuenta.service.spec.ts`: emisión con invalidación previa y solo el hash, reglas por propósito, consumo genérico, vencimiento, correo cambiado y efectos de cada propósito;
  - `envio-enlaces.service.spec.ts`: envío al buzón y 503 genérico sin el token;
  - `limites-enlaces.service.spec.ts`: umbrales, 503 sin almacén, conteo por correo normalizado, empresa y propósito, y fallos de consumo por IP.
- E2E nueva `test/enlaces-cuenta.e2e-spec.ts`, en la base:
  - correo: unicidad normalizada en la empresa y repetición entre empresas, cuentas nuevas sin verificar, verificación que se pierde al cambiar el correo;
  - emisión: hash y vigencia exacta de cada propósito, sin el token en la tabla; restablecimiento rechazado sin correo verificado; cuenta de otra empresa; correo nuevo en uso;
  - consumo: un solo uso, reemplazo, vencimiento, ligado a empresa y propósito, verificación al aceptar la invitación del primer Administrador, invalidación si cambió el correo, cambio de correo que no toca el vigente hasta verificar, correo tomado por otra cuenta;
  - envío por el buzón local, protecciones del trigger y de los `CHECK`, RLS y la migración repetida sobre datos (correos existentes sin verificar; se detiene si hay correos que chocan al normalizar).
- Actualizadas: `privilegios-base`, `aislamiento-semilla` y `aislamiento-usuarios-negocio` (tabla y llave nuevas), y `borrar-empresa-de-prueba.ts` (borra los enlaces antes que los usuarios). Dos pruebas unitarias de `seguridad` agregaron el campo nuevo a sus usuarios de ejemplo.

**Verificación.**

Todas en un PostgreSQL desechable (contenedor con datos en `tmpfs`, puerto local aleatorio, sin volúmenes y sin bases `almacenity*` previas), destruido al terminar; nunca contra la base de desarrollo ni una base real:

- suites afectadas, juntas (`enlaces-cuenta`, `privilegios-base`, `aislamiento-semilla`, `aislamiento-usuarios-negocio`, `aislamiento-restricciones` y `migracion-empresa-unicos-llaves`): 6 suites y 261 pruebas aprobadas;
- **suite e2e completa: 124 suites y 2745 de 2745 pruebas aprobadas**, en la primera corrida;
- api: 114 suites y 1759 pruebas unitarias;
- tipos de la api con las pruebas (`tsc --noEmit` sobre `src`, `test` y `prisma`) y de la web (`tsc -b`), lint y formato sin errores. No se ejecutaron las pruebas de la web, que no cambió;
- `prisma validate` y `prisma generate`; `prisma migrate diff` entre la base desechable migrada y `schema.prisma` no muestra diferencias de esta entrega (solo una anterior, el nombre de la llave `invitaciones_dueno_usuario_id_fkey`; Prisma no compara los índices sobre expresiones ni los parciales).

No se comprobó:

- la aplicación de la migración en ninguna base real ni en la de desarrollo, ni si alguna empresa tiene correos que chocan al normalizarlos (la migración se detendría);
- ningún envío real de correo: no hay proveedor;
- pantallas: no hubo cambios en la web.

### 8.4 Estado de la entrega 4 (sesiones y límites)

**Estado: infraestructura implementada y probada en una base desechable con datos ficticios** (resultados en «Verificación»). La migración **no se ha aplicado** en la base de desarrollo, en producción ni en ninguna base real. **Ningún flujo emite todavía estas sesiones:** el inicio de sesión sigue siendo el heredado, por teléfono, en el subdominio y con JWT en `localStorage`, sin cambios. La entrada central (entrega 5) creará las sesiones y fijará la cookie; hasta entonces solo las crean las pruebas. No se implementaron la entrada central, la selección de empresa, el alta, las invitaciones, el restablecimiento, el cambio de correo ni el MFA.

**Decisión adicional (D163).** D136 pide sesiones independientes por empresa con contexto por pestaña, pero una sola cookie `HttpOnly` del origen central se comparte entre todas las pestañas, y la sección 3.3 decía que un encabezado no elige la empresa (D50). El dueño del producto aprobó el 2026-12-03 una cookie por empresa, con el código público en su nombre, elegida por un encabezado por pestaña que no autoriza. Límite aceptado: una sesión por empresa en cada navegador.

**Migración creada, sin aplicar:** `apps/api/prisma/migrations/20270113120000_sesiones_cuenta`, posterior a `20270112120000_correo_enlaces_cuenta`. No modifica migraciones anteriores. Antes de aplicarla con `npm run db:deploy` en un entorno valen las comprobaciones de la sección 8.1 (D162).

**Versión de credencial (D69, D81):**

- columna `usuarios.version_credencial` (empieza en 1, `CHECK` mayor o igual que 1);
- el trigger `usuarios_version_credencial` la sube en uno al cambiar la contraseña o el correo, al desactivar la cuenta y al cambiar su rol o su clase (las condiciones de la membresía en el modelo actual, donde la cuenta es la membresía). También la sube si quien actualiza la incrementa a propósito, para revocar todas las sesiones de la cuenta. Ignora cualquier otro valor: no se puede bajar ni saltar. Los cambios de nombre o teléfono no la cambian;
- el trigger `usuarios_revocar_sesiones` cierra en el acto, con motivo `revocacion`, las sesiones abiertas de la cuenta cuando cambia la versión. Corre con los permisos de quien actualiza y RLS lo limita a la empresa de la cuenta. La validación de cada solicitud ya rechaza por la versión, así que el cierre deja constancia;
- reactivar una cuenta no revive sus sesiones.

**Tabla `sesiones_cuenta`** (tabla de negocio con RLS activo y forzado por empresa):

- guarda solo el hash SHA-256 (`identificador_hash`, único) de un identificador opaco de 32 bytes aleatorios; la cuenta, con llave compuesta hacia `usuarios(empresa_id, id)` y `RESTRICT`; la versión de credencial; y metadatos mínimos para reconocer la sesión: `descripcion` (navegador y sistema genéricos, por ejemplo «Chrome en Android», de hasta 80 caracteres), `creada_en`, `ultima_actividad_en` y `vence_en`. No guarda la IP, el agente completo ni huellas del dispositivo (D139);
- `vence_en` es siempre `creada_en + 12 horas` (`CHECK`, D81). La inactividad máxima de 60 minutos se mide con `ultima_actividad_en`, que cada solicitud válida renueva;
- el trigger `sesiones_cuenta_proteger` exige que la sesión nazca abierta y con su actividad igual a la creación, toma la versión de credencial de la cuenta, rechaza cuentas inactivas y bloquea la fila de la cuenta para contar sus sesiones abiertas: con cinco, rechaza la sexta (`sesiones_cuenta_maximo`) sin cerrar ninguna (D82, D139). Después solo deja avanzar la última actividad y registrar una vez el cierre con su motivo (`cierre` o `revocacion`); el resto de las columnas no cambia;
- una sesión abierta es la que no se cerró, no venció, no lleva 60 minutos sin actividad y conserva la versión de credencial de una cuenta activa. Las vencidas no cuentan para el máximo.

**Componentes de la API:**

- `apps/api/src/seguridad/sesiones/`:
  - `SesionesCuentaService.crear({ empresaId, usuarioId, agente })`: genera el identificador, guarda solo su hash y devuelve el identificador y el vencimiento para la cookie. Con cinco sesiones abiertas responde 409 con el código `maximo_sesiones` y un mensaje que explica cómo cerrar una (desde «Mis sesiones» en otro dispositivo) o esperar a que alguna venza. Para una cuenta inactiva no crea nada. La entrega 5 la usará después de validar la contraseña;
  - `validar(empresaId, identificador)`: una sola sentencia que comprueba la sesión, la cuenta activa y la versión de credencial dentro de la empresa, y renueva la actividad;
  - `listar`, `cerrar`, `cerrarOtras` y `revocarCuenta` (revocación desde el servidor: sube la versión de credencial);
  - `AutenticadorSesionCuenta`: exige el host del origen central (`CENTRAL_ORIGEN`; sin configurar, las rutas no existen y responden 404), el `Origin` del origen central en las escrituras (contra CSRF, porque `Lax` envía la cookie en navegaciones), el encabezado `X-Almacenity-Empresa` con un código de empresa válido y la cookie de esa empresa, sin repetir. Busca la empresa por el código, valida la sesión dentro de ella y después la cuenta, los permisos de su rol y el estado operativo de la empresa (D18), como el JWT heredado. El código no autoriza: una sesión de una empresa no vale con el código de otra, y un `empresaId` del cuerpo o de la consulta se ignora;
  - cookie `__Host-almacenity_sesion_<código>` en `https` (`almacenity_sesion_<código>` en `http` local), con `Path=/`, `HttpOnly`, `SameSite=Lax`, `Max-Age` hasta el vencimiento y `Secure`, sin `Domain`. El identificador no va nunca en `localStorage` ni en la respuesta.
- `AutenticacionGuard` (global): las rutas marcadas con `@SesionCuenta()` se autentican solo con esa cookie; el token heredado no sirve en ellas. Las demás rutas siguen igual, con el JWT heredado. `PermisosGuard` y la denegación por defecto (D107) aplican igual.
- Rutas de sesiones propias (`@SesionCuenta()` y `@SoloSesion()`), solo en el origen central:
  - `GET /api/seguridad/sesiones`: sesiones abiertas de la cuenta en esa empresa, con descripción, fechas y cuál es la actual, sin identificadores ni hashes;
  - `POST /api/seguridad/sesiones/:id/cerrar`: cierra una sesión propia (404 si es ajena o ya está cerrada); si es la actual, borra la cookie;
  - `POST /api/seguridad/sesiones/cerrar-otras`: cierra las demás sesiones propias de esa empresa;
  - `POST /api/seguridad/sesiones/cerrar-actual`: cierra la sesión actual y borra la cookie.
- `apps/api/src/seguridad/limites-cuentas/` (`LimitesCuentasService`), para la entrada central, la reautenticación y el MFA (entregas 5 a 7):
  - contadores separados por operación (`inicio_sesion`, `reautenticacion`, `verificacion_mfa`) y, en cada una, por cuenta (empresa y correo normalizado) y por IP (D142). Hasta D224 también había un total por empresa, que ahora solo tienen las operaciones de capacidad (sección 8.24);
  - cuenta: cinco fallos en 15 minutos con las demoras progresivas de plataforma (1 y 2 segundos desde el tercer fallo), fijo y no configurable (D80, D149). Un acierto borra solo el contador de la cuenta;
  - IP y operación: ventanas de 15 minutos, sin demoras progresivas ni bloqueos más largos que la ventana. **Sin umbrales por omisión:** se configuran con `LIMITES_CUENTAS_<OPERACION>_POR_IP` y, solo en las de capacidad, `LIMITES_CUENTAS_<OPERACION>_POR_OPERACION` (D224); mientras falten, la operación responde 503 en vez de usar valores inventados. Se calibran con métricas (D142, sección 7.3);
  - se cuentan con los datos de la solicitud, exista o no la cuenta, y al superarlos responde 429 con el mensaje genérico de intentos, sin el correo;
  - usan el almacén compartido y atómico de PostgreSQL de los límites de plataforma (`limites_plataforma` y sus funciones, a través de la conexión de plataforma), con claves propias (`cuentas:…`) guardadas como hash. La sección 4.4 recomendaba un almacén separado; se reutilizó el existente, como en la entrega 3, porque sus funciones ya son atómicas y su purga no borra ventanas vigentes ni pierde incrementos concurrentes.

**Impacto en lo compartido.** No cambian las sesiones ni los límites de los operadores de plataforma, ni las funciones de `limites_plataforma`. Cambios en código compartido: `AutenticacionGuard` (nueva rama para rutas con `@SesionCuenta()`), `SolicitudAutenticada` (campo `sesionCuenta`) y el modelo `Usuario` (`versionCredencial`). Los flujos heredados que cambian contraseña, correo, estado o rol suben la versión de credencial, lo que solo afecta a las sesiones nuevas (el JWT heredado no la usa).

**Configuración nueva** (`apps/api/.env.example`): `CENTRAL_ORIGEN` (vacía: rutas de sesiones de cuentas desactivadas; en producción debe ser `https`) y las seis variables `LIMITES_CUENTAS_*`, vacías.

**Pendiente:**

- entrega 5: crear la sesión al iniciar sesión en el origen central, fijar la cookie, guardar el código de empresa en `sessionStorage` por pestaña y enviar el encabezado desde la web, y configurar los umbrales de IP y operación;
- pantalla «Mis sesiones» en la web (hoy solo la API);
- purga de sesiones cerradas o vencidas: no existe; las filas se conservan;
- tiempo real y notificaciones push con la misma sesión (recomendación de la sección 3.3);
- reversión: no hay script; revertir borraría las sesiones y la versión de credencial y necesita una decisión antes de escribirse (D147).

**Pruebas.**

- Unitarias nuevas:
  - `seguridad/sesiones/reglas-sesiones.spec.ts`: identificador opaco y su hash, cookie por empresa con `__Host-`, atributos y cierre, código de la cabecera y descripción genérica del agente;
  - `sesiones-cuenta.service.spec.ts`: solo el hash, rechazo de la sexta con 409 sin cerrar ninguna, cuenta inactiva, identificadores mal formados, sesión actual en la lista y cierre ajeno con 404;
  - `autenticador-sesion-cuenta.service.spec.ts`: host y origen central, `Origin` en escrituras, encabezado y cookie de la empresa, cookie repetida, el código que no autoriza, cuenta no vigente o de otra empresa, empresa suspendida y cookie local sin `__Host-`;
  - `origen-central.service.spec.ts`;
  - `limites-cuentas/limites-cuentas.service.spec.ts`: umbral de D80, 503 sin umbrales de IP u operación, demoras progresivas y fin de la ventana, separación por cuenta, empresa, IP y operación, respuesta igual exista o no la cuenta y acierto que borra solo la cuenta;
  - `comun/guards/autenticacion.guard.spec.ts`: rutas con sesión de cuenta autenticadas por cookie y no por el token.
- E2E nueva `test/sesiones-cuenta.e2e-spec.ts`:
  - persistencia: solo el hash, columnas mínimas, 12 horas exactas, protecciones de la base y RLS;
  - vencimiento absoluto a las 12 horas, inactividad de 60 minutos con renovación, y vencidas fuera del máximo;
  - máximo de cinco: rechazo de la sexta sin cerrar ninguna, nueve altas concurrentes que dejan exactamente cinco, la base que también rechaza la sexta, cerrar una que libera lugar y máximo por cuenta;
  - revocación al cambiar contraseña (por el rol de la api), correo, estado y rol, sin revivir al reactivar, sin revocar por nombre o teléfono, y revocación desde el servidor;
  - rutas: lista propia sin identificadores, 404 fuera del origen central, token heredado rechazado, `Origin` exigido, cerrar otras, cerrar la actual con la cookie borrada y sin cerrar sesiones ajenas;
  - varias empresas en el mismo navegador: cada código elige su cookie y su cuenta, cerrar una no afecta a la otra, y la sesión de una empresa no vale con el código de otra;
  - límites en PostgreSQL: dos instancias con contadores compartidos sin perder incrementos concurrentes, bloqueo de la cuenta en todas las instancias sin afectar otras cuentas de la misma IP, y purga concurrente que no borra ventanas vigentes ni pierde incrementos.
- Actualizadas: `privilegios-base`, `aislamiento-semilla` y `aislamiento-usuarios-negocio` (tabla y llave nuevas; ahora 25 llaves), `aislamiento/inventario-rutas.ts` (las cuatro rutas), `borrar-empresa-de-prueba.ts`, `entorno-e2e.ts` y `dominio-e2e.ts` (origen central de pruebas), y dos pruebas unitarias de `seguridad` con el campo nuevo.

**Verificación.**

Todas en un PostgreSQL desechable (contenedor con datos en `tmpfs`, puerto local aleatorio, sin volúmenes y sin bases `almacenity*` previas), destruido al terminar; nunca contra la base de desarrollo ni una base real:

- `sesiones-cuenta`: 30 pruebas, aprobadas sola, con las suites corregidas y en la suite completa;
- primera corrida de la suite completa: 3 fallos en 2 suites por pruebas que enumeran todo y no conocían esta entrega. `suspension-empresa` recorría las rutas privadas con el JWT del subdominio, y las nuevas responden 404 porque solo existen en el origen central: ahora las excluye y la suspensión de estas rutas se prueba en `sesiones-cuenta`. `migracion-roles-por-empresa` reaplica una migración antigua que cambia `rol_id`, y el trigger nuevo sube `version_credencial`: su huella de usuarios ya no compara esa columna. Después, esas tres suites juntas: 46 pruebas aprobadas;
- **suite e2e completa, segunda corrida: 125 suites y 2776 de 2776 pruebas aprobadas**;
- api: 119 suites y 1807 pruebas unitarias;
- tipos de la api con las pruebas (`tsc --noEmit` sobre `src`, `test` y `prisma`) y de la web (`tsc -b`), lint y formato sin errores. No se ejecutaron las pruebas de la web, que no cambió;
- `prisma validate` y `prisma generate`; `prisma migrate diff` entre la base desechable migrada y `schema.prisma` no muestra diferencias de esta entrega (solo una anterior, el nombre de la llave `invitaciones_dueno_usuario_id_fkey`; Prisma no compara los índices parciales).

No se comprobó:

- la aplicación de la migración en ninguna base real ni en la de desarrollo;
- el comportamiento en un navegador real (cookies `__Host-`, `sessionStorage` por pestaña): no hay pantalla ni flujo que emita sesiones; las pruebas envían la cookie y el encabezado con supertest;
- pantallas: no hubo cambios en la web.

### 8.5 Estado de la entrega 5 (entrada central)

**Estado: implementada y probada en una base desechable con datos ficticios** (resultados en «Verificación»). **No hay migración nueva:** usa las tablas y funciones de las entregas 2 a 4, cuyas migraciones siguen sin aplicar en ninguna base real (D162 antes de desplegar). Al cerrar esta entrega, el inicio de sesión heredado por teléfono, subdominio y JWT seguía sin cambios, y no existían invitaciones, restablecimiento, cambio de correo, MFA, registro de clientes ni Google. Todo eso llegó con las entregas 6 a 10; el registro heredado de HU-12 se retiró (D249) y el teléfono se cierra por cuenta (D292, D294, secciones 8.32 y 8.33).

**Ruta `POST /api/seguridad/entrada`** (`apps/api/src/seguridad/entrada/`, `@Publico()`), con `{ codigoEmpresa, correo, contrasena }`:

1. Solo existe en el host de `CENTRAL_ORIGEN` (sin configurar o en otro host, 404) y exige su `Origin` (403), como las demás escrituras del origen central.
2. Normaliza el código (recorta y pasa a minúsculas) y el correo (`normalizarCorreoCuenta`, la regla de la entrega 3).
3. Exige los límites de `inicio_sesion` antes de consultar nada: por cuenta (código de empresa y correo, cinco fallos en 15 minutos con demoras progresivas, D80 y D149) y por IP, sin un total por empresa (D224). Se cuentan exista o no la empresa o la cuenta. Sin `LIMITES_CUENTAS_INICIO_SESION_POR_IP` responde 503 y el inicio de sesión queda deshabilitado en ese entorno.
4. El código solo elige la empresa: debe tener formato válido, existir, estar activa y no suspendida. La cuenta se busca solo dentro de esa empresa por el correo normalizado y debe estar activa y con el correo verificado. No se usa el teléfono, el subdominio ni Google. Con la empresa suspendida, el Administrador entra en solo lectura (D293) y las demás cuentas reciben `403 EMPRESA_SUSPENDIDA` después del paso 5 (D18, sección 8.33).
5. Verifica la contraseña siempre, también si no hay cuenta (hash simulado), para no distinguir por tiempo. Cualquier fallo (código, empresa inexistente o inactiva, cuenta inexistente, de otra empresa o inactiva, correo sin verificar o contraseña incorrecta) registra el fallo y responde el mismo 401: «No se pudo iniciar sesión con esos datos. Revisa el código de empresa, el correo y la contraseña.». No envía invitaciones ni enlaces. Solo con la contraseña correcta, una cuenta que no sea del Administrador de una empresa suspendida recibe `403 EMPRESA_SUSPENDIDA`, sin sesión, sin registrar un fallo y sin borrar el contador (sección 8.33).
6. Con éxito borra solo el contador de la cuenta, cierra la sesión que ese navegador tuviera en la misma empresa (la cookie de ese código, D163: una sesión por empresa en cada navegador) y crea la sesión de la entrega 4. La creación vuelve a comprobar, bajo el bloqueo de la cuenta, que el hash verificado y el correo verificado siguen vigentes; si no, el mismo 401. La sexta sesión responde 409 con el código `maximo_sesiones` y el mensaje que explica cómo cerrar una.
7. Fija `__Host-almacenity_sesion_<código>` (`Path=/`, `HttpOnly`, `SameSite=Lax`, `Secure`, `Max-Age` hasta el vencimiento, sin `Domain`) y responde `{ codigoEmpresa, venceEn }`, sin el identificador.

**Contraseñas (D76)** — `apps/api/src/seguridad/contrasenas/contrasena-cuenta.ts`:

- Argon2id de `node:crypto` con los parámetros de los operadores (m=19456 KiB, t=2, p=1, sal de 16 bytes, hash de 32), normalización NFKC y formato PHC;
- verifica bcrypt heredado y Argon2id. Un bcrypt correcto en la entrada central se reemplaza por Argon2id en la misma transacción que crea la sesión; el trigger de la entrega 4 sube la versión de credencial y la sesión nueva nace con la versión nueva;
- el inicio de sesión heredado y el cambio de contraseña propio verifican ambos formatos, para que una cuenta rehasheada siga entrando por el flujo heredado. **Los hashes nuevos del flujo heredado (registro, cambio y restablecimiento) siguen en bcrypt:** pendiente de conformidad con D76 hasta que la entrega 7 reemplace esos flujos. El flujo heredado no rehashea, porque eso revocaría las sesiones centrales de la cuenta.

**Autenticación por solicitud.** `AutenticacionGuard` autentica con la cookie (`AutenticadorSesionCuenta`) toda ruta privada que llegue con `X-Almacenity-Empresa`, además de las marcadas con `@SesionCuenta()`, y en ese caso no usa el JWT aunque venga. Valida en cada solicitud el host central, el `Origin` en escrituras, la sesión, la cuenta, la versión de credencial, los permisos del rol, que la empresa siga activa (nuevo en esta entrega: una empresa inactiva invalida sus sesiones) y su estado operativo (suspensión, D18). Un `empresaId` del cuerpo o de la consulta no se usa para autorizar. Cambiar la contraseña, el correo, el estado, el rol o la clase revoca las sesiones de la cuenta, incluida la actual (D69).

**Web:**

- `/iniciar-sesion` (`PaginaIniciarSesion`): única ruta de autenticación. El host decide si muestra el acceso de empresa o el de plataforma; en el host central permite identificador de cuenta, empresa y contraseña, y muestra el error genérico de API.
- La pestaña guarda solo el código en `sessionStorage` (`almacenity.empresa`) y `api/cliente.ts` envía `X-Almacenity-Empresa`; la cookie la envía el navegador. En una pestaña con código no se lee ni se envía el token heredado de `localStorage`, que se conserva para las pestañas heredadas. Al salir se llama a `cerrar-actual` y se borra el código; una sesión que ya no es válida al cargar solo borra el código. Las rutas protegidas y el botón de salir vuelven a `/iniciar-sesion` en las pestañas centrales.
- `/mis-sesiones` (`PaginaMisSesiones`): sesiones abiertas de la cuenta en esa empresa, con «Esta sesión», cerrar una, cerrar las demás y, al cerrar la actual, vuelta a `/iniciar-sesion`. Desde el 2026-12-28 es solo de los clientes, en su navegación; el personal ve sus sesiones en `/mi-cuenta` y esta ruta lo redirige allí.

**Variables operativas requeridas** (sin valores por omisión; mientras falten, el inicio de sesión central no se habilita): `CENTRAL_ORIGEN` (en producción `https`), `LIMITES_CUENTAS_INICIO_SESION_POR_IP` (el umbral lo decide la operación, D142) y `LIMITES_PLATAFORMA_ALMACEN=postgresql` con `DATABASE_URL_PLATAFORMA` para compartir los contadores entre instancias. Además, las migraciones de las entregas 1 a 4 aplicadas (D162) y correos verificados: esta entrega no verifica correos heredados ni migra cuentas, así que hoy ninguna cuenta existente puede entrar por la entrada central hasta que verifique su correo por los flujos de la entrega 7 o la migración.

**Pendiente:**

- tiempo real y notificaciones push con la sesión central (hoy esas pestañas no abren el canal de tiempo real, que usa el JWT);
- hashes nuevos del flujo heredado en Argon2id (entrega 7 o contracción);
- purga de sesiones y reversión de la migración de la entrega 4;
- MFA (implementado en la entrega 6, sección 8.6), invitaciones, restablecimiento y cambio de correo (entrega 7), registro desde el catálogo (entrega 8, D151 y D161), Google (implementado en la entrega 10, sección 8.28) y retiro del flujo heredado (contracción).

**Pruebas.**

- Unitarias nuevas: `seguridad/contrasenas/contrasena-cuenta.spec.ts` (formato y parámetros, sal distinta, bcrypt con rehash solo si es correcta, hash ausente o desconocido, NFKC) y `seguridad/entrada/entrada-central.service.spec.ts` (sesión y cookie `__Host-` sin `Domain`, normalización, rehash, cierre de la sesión anterior del navegador, el mismo 401 para ocho causas, cuenta no vigente al crear, 409 de la sexta, límites antes de consultar, 503 sin umbrales, 404 y 403 por host y `Origin`). `autenticacion.guard.spec.ts`: el encabezado lleva a la cookie en cualquier ruta privada y nunca recurre al token.
- E2E nueva `test/entrada-central.e2e-spec.ts` (contadores en PostgreSQL): sesión creada con cookie y código; el mismo 401 y el mismo cuerpo para código inexistente o inválido, cuenta inexistente, contraseña incorrecta, correo sin verificar, cuenta inactiva, cuenta de otra empresa, empresa suspendida, teléfono o código en lugar del correo; mismo correo en dos empresas con contraseñas distintas; dos cookies en el mismo navegador donde cada encabezado elige la suya y la de una empresa no vale con el código de otra; `empresaId` en la consulta ignorado; rehash de bcrypt y flujo heredado que sigue entrando; host de subdominio, sin `Origin`, otro `Origin` y teléfono rechazados; encabezado sin cookie o con token heredado rechazado; permisos del rol aplicados; cierre de la sesión anterior del navegador; sexta sesión con 409 y lugar liberado con «cerrar las demás»; revocación por contraseña, por desactivación y por cierre de la actual; suspensión posterior aplicada; contador de fallos en `limites_plataforma`, bloqueo al quinto fallo con la misma respuesta exista o no la cuenta sin afectar otras cuentas; y 503 sin umbrales.
- Web: `sesion/sesionCentral.test.tsx`, `paginas/PaginaEntrar.test.tsx`, `paginas/PaginaMisSesiones.test.tsx` y casos nuevos en `api/cliente.test.ts` y `componentes/DisenoAplicacion.test.tsx`.

**Verificación.**

En un PostgreSQL desechable (contenedor con datos en `tmpfs`, puerto local aleatorio distinto de 5432, sin volúmenes y sin bases `almacenity*` previas), destruido al terminar; nunca contra la base de desarrollo ni una base real:

- primera corrida de `entrada-central`: fallaron las altas de cuentas porque la base no admite crear una cuenta con el correo ya verificado (entrega 3); la prueba verifica el correo con una actualización posterior. Después, un fallo por un `Max-Age` de 43199 segundos; se aceptan 43190 a 43200;
- `entrada-central`, `sesiones-cuenta`, `autenticacion`, `credenciales-empresa` y `suspension` juntas: 7 suites y 127 pruebas aprobadas;
- **suite e2e completa: 126 suites y 2789 de 2789 pruebas aprobadas**;
- api: 121 suites y 1829 pruebas unitarias; web: 127 archivos y 1960 pruebas;
- tipos de la api con las pruebas (`tsc --noEmit` sobre `src`, `test` y `prisma`) y de la web (`tsc -b`), lint y formato sin errores.

No se comprobó:

- el comportamiento en un navegador real (cookies `__Host-` sobre `https`, `sessionStorage` por pestaña, dos empresas en pestañas distintas): las pruebas usan supertest y jsdom;
- las pantallas nuevas visualmente en celular, tableta y escritorio: no hubo revisión visual;
- ninguna migración en una base real o de desarrollo.

### 8.6 Estado de la entrega 6 (MFA de las cuentas de empresa)

**Estado: implementada y probada en una base desechable con datos ficticios** (resultados en «Verificación»), con la migración `20270114120000_mfa_cuentas` **sin aplicar** en la base de desarrollo ni en ninguna base real (D162 antes de desplegar). La recuperación por el soporte central cuando se perdieron todos los factores no formó parte de esta entrega; se implementó después, **sin probar ni desplegar**, y solo con las pruebas de D284 (ver «Recuperación»). Las invitaciones, el alta, el restablecimiento y el cambio de correo llegaron con la entrega 7, y Google, con la 10.

**Quién debe pasar MFA (D108, D114, D148, D152).** `requiereMfa(clase, permisos)` (`packages/tipos/src/mfa.ts`) lo exige a:

- la clase `dueno` (Administrador de la empresa);
- la clase `desarrollador`, sin hacerla administradora de empresa (D152);
- la clase `empleado` con `empleados.gestionar`, el permiso que identifica al Administrador de tienda (D113, D127, D148).

El resto de empleados y los clientes no pasan MFA y conservan su comportamiento. La regla usa los permisos efectivos de cada solicitud: si un empleado recibe `empleados.gestionar`, sus sesiones y JWT anteriores sin MFA dejan de valer desde la siguiente solicitud.

**Factores.**

- **Passkeys (preferidas).** `@simplewebauthn/server` 14 en la API y `@simplewebauthn/browser` 14 en la web; no hay implementación WebAuthn propia. Se exige verificación del usuario. Se valida el origen, el RP ID, el desafío (aleatorio, solo su hash SHA-256 guardado, de un solo uso, cinco minutos, ligado a la cuenta, a la empresa, al tipo `registro` o `autenticacion` y a la versión de credencial) y el contador de firmas. Una credencial no se registra dos veces en la empresa. El RP ID es `DOMINIO_PUBLICO` cuando el host es ese dominio o uno de sus subdominios, y el host en los demás casos. En el origen central se usa `CENTRAL_ORIGEN`; en el flujo heredado, el `Origin` de la solicitud, que debe coincidir con el host. Por eso una passkey registrada en un host solo sirve en los hosts con el mismo RP ID.
- **TOTP (alternativa).** Reutiliza `plataforma/mfa/totp.ts` (RFC 6238, 30 segundos, seis dígitos, un paso de tolerancia). El secreto se cifra con AES-256-GCM (`plataforma/mfa/cifrado-secretos.ts`) con la clave `CUENTAS_CLAVE_MFA`, distinta de `PLATAFORMA_CLAVE_MFA`, y con el contexto `totp-cuenta:<empresa>:<usuario>`, para que un secreto copiado a otra cuenta no se descifre. `ultimo_paso` impide repetir un código. Sin la clave, el TOTP responde 503 y las passkeys y los códigos siguen funcionando.
- **Códigos de recuperación.** Diez por juego, reutilizando el generador de `plataforma/mfa/codigos-recuperacion.ts`. Solo se guarda su hash, con sal y PBKDF2 desde la primera parte de D243 (sección 8.27). Cada uno sirve una sola vez, también bajo concurrencia, porque se marca usado bajo el bloqueo de la cuenta. Al usar uno se entrega otro que lo reemplaza y se avisa al correo verificado. Cada código se muestra una sola vez: al completar el primer factor, al regenerarlos y al reemplazar uno usado. Regenerar invalida el juego anterior. Con 100 fallos consecutivos se deshabilitan solo los códigos (D244).

**Almacenamiento** (migración `20270114120000_mfa_cuentas`): `mfa_totp_cuenta`, `mfa_passkeys_cuenta`, `mfa_codigos_recuperacion_cuenta`, `mfa_desafios_cuenta` y `mfa_ingresos_cuenta`.

- Todas tienen `empresa_id`, RLS forzada y la llave compuesta `(empresa_id, usuario_id)` hacia `usuarios`. Están separadas de las tablas de MFA de los operadores de plataforma, que siguen en su propia base y con su ciclo de vida.
- Un trigger impide cambiar la cuenta, el secreto, la clave pública, los hashes o los vencimientos, reusar un código o desafío, y retroceder el contador o el último paso.
- `sesiones_cuenta.mfa_verificado_en` se fija al crear la sesión y no cambia.
- **Decisión técnica de la entrega:** las llaves hacia `usuarios` usan `ON DELETE CASCADE`, porque son material de credencial y no historial de negocio; la llave hacia `empresas` sigue con `RESTRICT`.
- No se registran secretos, códigos TOTP, códigos de recuperación, URI `otpauth` ni respuestas WebAuthn: no van a los registros ni a los mensajes de error.

**Ingreso con MFA (ambos métodos).** Después de comprobar la contraseña (y, en la entrada central, el resto de la sección 8.5), si la cuenta exige MFA no se emite sesión ni JWT.

- **Ingreso pendiente.** Se crea un ingreso de un solo uso con un identificador opaco `<empresa>.<aleatorio>`, del que solo se guarda el hash SHA-256. Dura 10 minutos, está ligado a la versión de credencial y al método (`central` o `heredado`), y la respuesta es `{ mfa: { token, venceEn, requiere } }`, más `codigoEmpresa` en la entrada central. `requiere` vale `enrolamiento` si la cuenta no tiene factor y `verificacion` si lo tiene.
- **Rutas limitadas.** El identificador viaja en el encabezado `X-Almacenity-Mfa` y solo abre las rutas públicas de `/api/seguridad/mfa/ingreso`:
  - `GET` (estado);
  - enrolamiento: `POST totp`, `POST totp/confirmar`, `POST passkeys/opciones-registro`, `POST passkeys/registro`;
  - verificación: `POST totp/verificar`, `POST passkeys/opciones`, `POST passkeys/verificar` y `POST recuperacion`.

  Ninguna da datos del panel. Pedir una ruta de la fase equivocada responde 409.
- **Ámbito del ingreso.** Un ingreso central solo vale en el host de `CENTRAL_ORIGEN`, con su `Origin` en las escrituras y con la empresa activa, no suspendida y con código. Un ingreso heredado solo vale en el subdominio de su empresa, con la misma regla de host del inicio de sesión heredado. Un ingreso de una empresa no sirve en otra. Desde D293, también vale para el Administrador de una empresa suspendida; para las demás cuentas de esa empresa, el ingreso responde `403 EMPRESA_SUSPENDIDA` (D18, sección 8.33).
- **Al completar.** El ingreso se marca usado en la misma transacción en la que se confirma el factor o se verifica.
  - Central: se cierra la sesión anterior del navegador en esa empresa, se crea una sesión con `mfa_verificado_en` y se fija la cookie `__Host-almacenity_sesion_<código>` (D163).
  - Heredado: se firma un JWT con `mfa: true` y la versión de credencial (`vc`).

  La respuesta lleva `Cache-Control: no-store`.
- **En la web.** El paso MFA dentro de `/iniciar-sesion` ofrece primero la passkey y, como alternativa, la aplicación de autenticación o un código de recuperación. Muestra los códigos una sola vez al terminar el enrolamiento. El ingreso pendiente vive solo en la memoria de la pestaña: no se guarda en `localStorage` ni en `sessionStorage`, y el token de acceso o el código de empresa de la pestaña solo se guardan al completar.

**Comprobación en cada solicitud** (el JWT heredado no salta el MFA):

- `SeguridadService.validarSesion` (JWT de las rutas privadas y del tiempo real) rechaza con 401 el JWT de una cuenta que exige MFA si no trae `mfa: true` o si su `vc` no coincide con la versión de credencial vigente. Por eso los JWT de cuentas administrativas emitidos antes de esta entrega dejan de valer y hay que volver a ingresar. Las cuentas que no exigen MFA siguen con su JWT como antes.
- `AutenticadorSesionCuenta` rechaza la sesión central de una cuenta que exige MFA si no tiene `mfa_verificado_en`.
- El MFA completado en una empresa no autentica otra: cada empresa tiene su ingreso, su cookie y su sesión (D163).

**Gestión de factores** (`/api/seguridad/mfa`, `@SoloSesion`, solo con una sesión que ya pasó el MFA; las cuentas que no exigen MFA reciben 403):

- rutas: `GET` (estado sin secretos), `POST reautenticacion/opciones`, `POST totp` y `POST totp/confirmar` (agregar o sustituir el TOTP), `POST totp/eliminar`, `POST passkeys/opciones-registro`, `POST passkeys/registro`, `POST passkeys/:id/eliminar` y `POST codigos-recuperacion` (regenerar);
- **cada cambio exige reautenticación** con un factor vigente: código TOTP, código de recuperación (se consume) o passkey;
- agregar, quitar o sustituir un factor o regenerar códigos sube `version_credencial`: revoca todas las sesiones centrales y los JWT de la cuenta (D69) y devuelve un acceso nuevo solo al cliente que hizo el cambio;
- no se puede quitar el único factor (409);
- solo se gestionan los factores propios: no hay ruta para que un Administrador de la empresa o de tienda, ni el desarrollador, vea, quite o desactive el MFA de otra persona (D114, D121);
- en la web: apartado «Seguridad de la cuenta» de `/mi-cuenta` (`componentes/cuentas/SeguridadCuenta.tsx`), solo para cuentas que exigen MFA. `/seguridad-de-la-cuenta` redirige allí.

**Límites** (`LimitesCuentasService`, contadores en PostgreSQL):

- operación `verificacion_mfa` para la confirmación y la verificación del ingreso, y `reautenticacion` para la gestión;
- en ambas, por cuenta (cinco fallos en 15 minutos con demoras progresivas, D80 y D149) y por IP, sin un total por empresa (D224);
- sin `LIMITES_CUENTAS_VERIFICACION_MFA_POR_IP` o sin `LIMITES_CUENTAS_REAUTENTICACION_POR_IP`, esas operaciones responden 503.

**Recuperación (D121, D129).**

- Implementada: entrar con otra passkey registrada o con un código de recuperación de un solo uso. Con la sesión obtenida, la persona puede quitar el factor perdido y registrar uno nuevo desde «Seguridad de la cuenta», con reautenticación.
- **Sin ningún factor:** la recuperación central de D129 está implementada, **sin probar ni desplegar** (sección 8.30). Una cuenta administrativa necesita el código a su correo de recuperación y un código de recuperación guardado, con la aprobación de dos personas distintas del soporte (D284). El Administrador único necesita además que su empresa tenga un dominio verificado (D290).
- **Sin esas pruebas no hay vía** (D287): ni un documento, ni una llamada, ni la aprobación del soporte bastan. No hay bypass administrativo y nadie puede quitar el MFA de otra persona.
- Una cuenta administrativa sin factores ni códigos guardados queda sin acceso al panel. La pantalla lo dice (`AVISO_SIN_FACTORES`).
- La retención de los registros y el equipo de soporte siguen sin definir (D213, D239).

**Invitaciones (D122).** Implementadas en la entrega 7 (sección 8.7): la activación de una cuenta administrativa devuelve este ingreso pendiente con `requiere: 'enrolamiento'` y la cuenta solo queda activa al configurar el MFA.

**Variables operativas requeridas.** No tienen valores por omisión: mientras falten, el TOTP, la verificación o la gestión responden 503.

- `CUENTAS_CLAVE_MFA`: clave aleatoria de 32 bytes en base64, propia de las cuentas de empresa y distinta de `PLATAFORMA_CLAVE_MFA`. Cambiarla deja ilegibles los TOTP guardados; no hay rotación implementada.
- `LIMITES_CUENTAS_VERIFICACION_MFA_POR_IP`.
- `LIMITES_CUENTAS_REAUTENTICACION_POR_IP`. Sus umbrales los decide la operación (D142).
- `DOMINIO_PUBLICO` (RP ID de las passkeys) y `CENTRAL_ORIGEN`, ya existentes.
- Las migraciones de las entregas 1 a 4 y `20270114120000_mfa_cuentas`, aplicadas después de revisar D162.

**Valores técnicos de la entrega** (no son decisiones nuevas): el ingreso pendiente dura 10 minutos; los desafíos WebAuthn, cinco minutos; el juego de códigos tiene diez.

**Pendiente:**

- probar la recuperación por el soporte central sin factores (D129, D284), implementada en la sección 8.30;
- la rotación de `CUENTAS_CLAVE_MFA`;
- la purga de ingresos, desafíos y códigos usados o vencidos;
- la reversión de la migración;
- el MFA con Google (D109; implementado en la entrega 10, sección 8.28);
- el enrolamiento al aceptar la invitación (D122): hecho en la entrega 7 (sección 8.7);
- la revisión visual de las pantallas y la prueba de passkeys en navegadores y dispositivos reales.

**Pruebas.**

- Unitarias nuevas en `seguridad/mfa/`:
  - `reglas-mfa.spec.ts` y `factores-mfa.service.spec.ts`: TOTP cifrado y sin repetición, códigos de un solo uso y passkeys con origen, RP ID y desafío;
  - `ingresos-mfa.service.spec.ts`: fases, ámbito central y heredado, límites y consumo del ingreso;
  - `gestion-mfa.service.spec.ts`: reautenticación, último factor, renovación y 403 para cuentas sin MFA.
- Unitarias actualizadas: los casos MFA de `seguridad.service.spec.ts` y `seguridad.service.sesion.spec.ts` (JWT sin `mfa` o con `vc` viejo), `entrada-central.service.spec.ts` y `autenticador-sesion-cuenta.service.spec.ts`.
- E2E nueva `test/mfa-cuentas.e2e-spec.ts`. Cubre:
  - las tres cuentas administrativas, que reciben solo un ingreso pendiente en ambos métodos;
  - empleados y clientes, sin cambios;
  - la contraseña incorrecta, que no crea ingreso;
  - el enrolamiento con TOTP y el rechazo de un código repetido;
  - los códigos de recuperación de un solo uso;
  - los JWT forjados sin `mfa` o con `vc` viejo, rechazados;
  - el aislamiento entre empresas y entre el ingreso central y el heredado;
  - la gestión con reautenticación y la revocación de las sesiones;
  - el registro y la verificación de passkeys, con el origen, el RP ID y la repetición rechazados;
  - la entrada central sin cookie antes del MFA y la sesión central sin MFA rechazada;
  - la pérdida de las sesiones al recibir el permiso de Administrador de tienda;
  - y los límites con 429.
- E2E actualizadas: `sesiones-cuenta`, aislamiento, privilegios, semilla y rutas. `test/mfa-automatico-e2e.ts` completa el MFA real (TOTP o código de recuperación) en las demás suites que inician sesión con cuentas administrativas. Las suites de reportes que convierten al dueño en empleado con `empleados.gestionar` ahora comprueban que su token anterior queda revocado y vuelven a ingresar.
- Web:
  - `sesion/ingresoMfa.test.tsx`: no se guarda nada antes de completar, en los dos métodos;
  - `paginas/PaginaVerificacionMfa.test.tsx` y `paginas/PaginaSeguridadCuenta.test.tsx`;
  - y un caso nuevo en `paginas/PaginaEntrar.test.tsx`.

**Verificación.**

Se usó un PostgreSQL desechable, destruido al terminar: un contenedor con datos en `tmpfs`, sin volúmenes, en un puerto local aleatorio distinto de 5432 y sin bases `almacenity*` previas. Nunca se usó la base de desarrollo ni una base real.

- **Primera corrida completa:** 63 suites fallaron.
  - Las llaves `RESTRICT` hacia `usuarios` impedían borrar las cuentas de prueba; se cambiaron a `CASCADE`.
  - El ingreso heredado usaba la regla de host privada en lugar de la del inicio de sesión heredado.
  - Faltaba registrar las rutas nuevas en el inventario de aislamiento.
- **Segunda corrida:** 9 pruebas de reportes fallaron. Convertían al dueño en empleado con `empleados.gestionar` y seguían usando su token anterior, que la regla nueva revoca. Ahora comprueban la revocación y vuelven a ingresar.
- **Suite e2e completa: 127 suites y 2813 de 2813 pruebas aprobadas.**
- Unitarias: api, 126 suites y 1887 pruebas; web, 130 archivos y 1970 pruebas.
- Tipos de la api (`tsc --noEmit`, que incluye `src`, `test` y `prisma`) y de la web (`tsc -b`), lint y formato, sin errores.

No se comprobó:

- las passkeys en navegadores y autenticadores reales (las pruebas firman con un autenticador simulado);
- las pantallas nuevas visualmente en celular, tableta y escritorio;
- ninguna migración en una base real o de desarrollo.

### 8.7 Estado de la entrega 7 (alta, restablecimiento y cambio de correo)

**Estado: implementada y probada en una base desechable con datos ficticios** (resultados en «Verificación»), con la migración `20270115120000_alta_restablecimiento_correo` **sin aplicar** en la base de desarrollo ni en ninguna base real (D162 antes de desplegar). **Producción sigue bloqueada** por los textos legales (D140, D150), el proveedor de correo (D84, D144) y las variables operativas de esta sección. No se implementaron cuentas ni invitaciones de clientes (entrega 8), la migración de cuentas (entrega 9), Google (entrega 10) ni la contracción (entrega 11).

**Cuentas pendientes** (migración `20270115120000_alta_restablecimiento_correo`):

- `usuarios.activada_en` (nula mientras la cuenta está pendiente; las cuentas existentes quedan activadas); `usuarios.contrasena_hash` y `usuarios.telefono` pasan a ser opcionales;
- una cuenta invitada nace inactiva, sin contraseña y con el correo sin verificar; no puede iniciar sesión por ningún método;
- el trigger `usuarios_activacion` y las restricciones `usuarios_activacion_check` y `usuarios_contrasena_activada_check` hacen que la activación ocurra una sola vez y solo con el correo verificado, una contraseña y las dos aceptaciones registradas;
- `PATCH …/:id` con `activo` sobre una cuenta pendiente responde 409: se reenvía o se anula la invitación.

**Aceptaciones (D138).** Tabla nueva `aceptaciones_cuenta` (empresa, cuenta, finalidad `terminos` o `aviso_tratamiento`, versión y `aceptado_en`), con RLS forzada e inmutable por trigger. Las versiones y las URL vigentes vienen de `CUENTAS_TERMINOS_VERSION`, `CUENTAS_TERMINOS_URL`, `CUENTAS_AVISO_TRATAMIENTO_VERSION` y `CUENTAS_AVISO_TRATAMIENTO_URL` (las cuatro juntas o ninguna). **No se redactó ni se inventó ningún texto legal:** sin esas variables la activación responde 503, y antes de producción los textos requieren revisión jurídica (D140, D150). La activación exige aceptar exactamente las versiones vigentes; si cambiaron mientras la persona llenaba el formulario, responde 409. Las promociones no forman parte de la activación (D138, D141).

**Invitación y activación (D100, D116, D122, D131, D145).**

- Primer Administrador: `POST /api/plataforma/empresas/:id/invitaciones` (operador de plataforma) con `{ nombre, correo }`. La función `invitar_primer_administrador` crea o reutiliza la cuenta pendiente con el rol Administrador predeterminado, invalida la invitación anterior y guarda solo el hash del token nuevo, de 24 horas. Reenviarla a otro correo corrige el de la cuenta pendiente (D123). Se retiraron `emitir_invitacion_dueno`, `aceptar_invitacion_dueno`, la ruta `/api/seguridad/invitaciones/aceptar`, la página `/invitacion` y el limitador de invitaciones por teléfono; `invitaciones_dueno` queda como historial sin acceso de la API.
- Empleados: `POST /api/seguridad/usuarios/invitaciones` (Administrador de la empresa: `usuarios.gestionar` y clase `dueno`; cualquier rol de clase `dueno` o `empleado` de su empresa) y `POST /api/seguridad/empleados/invitaciones` (`empleados.gestionar` y clase `dueno` o `empleado`; siempre con el rol predeterminado «Empleado», sin elegir rol, D113, D119, D120). La invitación es de 72 horas. Ambos alcances tenían `POST …/:id/invitacion` (reenviar, con corrección opcional del correo) y `POST …/:id/invitacion/revocar`; D248 los reemplaza por repetir la invitación con el mismo correo y por `POST …/invitaciones/anular`, y D250 por las solicitudes de invitación (sección 8.27). El Administrador de tienda solo alcanza a empleados comunes de su empresa. Desde D247, invitar y reenviar, también al primer Administrador, responden 202 con un mensaje genérico (sección 8.27).
- Activación: `POST /api/seguridad/activacion/consultar` (nombre, correo, si exige MFA y textos vigentes) y `POST /api/seguridad/activacion` (nombre, contraseña y aceptaciones), solo en el host de `CENTRAL_ORIGEN` y con su `Origin`. El enlace es `https://<CENTRAL_ORIGEN>/activar-cuenta?empresa=<código>#<token>`: el token va en el fragmento y la web lo borra de la barra de direcciones al leerlo. El token es de un solo uso también bajo concurrencia. Al aceptar se verifica el correo, se guarda la contraseña con Argon2id y se registran las aceptaciones.
- **MFA antes del panel (D108, D122, D152).** Si la cuenta exige MFA (`requiereMfa`), la activación no emite sesión: devuelve el ingreso pendiente de la entrega 6 con `requiere: 'enrolamiento'`, y la cuenta solo queda activa (`activo` y `activada_en`) cuando configura el factor. Las demás cuentas quedan activas y reciben su sesión central.
- Sin código de empresa la invitación responde 409; sin canal de correo, 503.

**Restablecimiento (D101, D124).**

- Iniciado por un administrador: `POST /api/seguridad/usuarios/:id/restablecimiento` y `POST /api/seguridad/empleados/:id/restablecimiento`. Nadie ve, elige ni escribe la contraseña. Responde 202 con un mensaje genérico; la cuenta pendiente (409, reenviar la invitación) y la inactiva (409) se rechazan explícitamente porque el administrador ya ve su estado.
- Pedido por la persona: `POST /api/seguridad/restablecimiento` con código de empresa y correo, en el origen central. Responde siempre 202 con el mismo mensaje, exista o no la cuenta; la búsqueda, la emisión y el envío ocurren después de responder (`TareasCuentasService`) para que el tiempo de respuesta no revele si la cuenta existe. Excepción: con el correo en pausa responde 503 a todos por igual (D207).
- Solo se envía al correo verificado de una cuenta activada y activa. El enlace dura una hora y es de un solo uso; emitir uno nuevo invalida el anterior.
- `POST /api/seguridad/restablecimiento/completar` guarda la contraseña nueva, invalida el cambio de correo pendiente y sube `version_credencial`, que revoca las sesiones centrales y los JWT de las cuentas con MFA; desde D252 revoca también los JWT de las demás y quita el vínculo con Google (sección 8.28). Después quita el bloqueo de inicio de sesión de esa cuenta, o devuelve el ingreso pendiente si exige MFA (D225, sección 8.24).

**Cambio del correo de acceso (D117, D123, D130, D135).**

- Solo la persona titular, con sesión: `POST /api/seguridad/perfil/correo` con el correo nuevo y la contraseña actual; las cuentas con MFA confirman además un factor vigente (reautenticación de la entrega 6).
- Se envía un enlace de una hora y de un solo uso al correo nuevo y un aviso al anterior. El correo vigente no cambia hasta confirmar; si el enlace falla, vence o se invalida, sigue el anterior. Un correo ya usado en la empresa recibe la misma respuesta genérica.
- `POST /api/seguridad/correo-acceso/confirmar` cambia el correo, lo deja verificado, sube `version_credencial` (revoca sesiones) y avisa al correo anterior.
- Ningún administrador ni el desarrollador sustituye el correo de otra persona: `PATCH /api/seguridad/usuarios/:id` y `PATCH /api/seguridad/perfil` ya no aceptan `correo` (400).

**Retiro de los flujos heredados (D156, D160).** Se eliminaron `POST /api/seguridad/usuarios`, `PUT /api/seguridad/usuarios/:id/contrasena` y el cambio de correo ajeno, junto con la marca `@FlujoHeredado`. Es un control efectivo: las rutas responden 404 para todos, también para el desarrollador. Las rutas nuevas de administración rechazan al desarrollador con 403, porque exigen la clase `dueno` (alcance `usuarios`) o `dueno`/`empleado` (alcance `empleados`). Se conserva el inicio de sesión heredado por teléfono para las cuentas que tienen teléfono; la contracción (entrega 11) lo retira. El acceso comercial por defecto del desarrollador se retiró después (sección 8.29).

**Criterio de revocación y MFA al cambiar roles.** El trigger de la entrega 4 sube `version_credencial` al cambiar rol, clase, contraseña, correo o estado, y eso revoca todas las sesiones centrales. El JWT heredado lleva `vc`, pero `validarSesion` solo lo compara en las cuentas que exigen MFA, como en la entrega 6: si un empleado recibe `empleados.gestionar` por un cambio de rol o por un permiso nuevo en su rol, su JWT sin `mfa` deja de valer desde la siguiente solicitud y el siguiente ingreso exige el MFA. Para las cuentas sin MFA se conservó la regla documentada de que un cambio de rol o de permisos aplica desde la siguiente solicitud con el mismo token. **Límite conocido:** un restablecimiento o un cambio de correo no revoca el JWT heredado de una cuenta sin MFA (sí sus sesiones centrales); dura hasta su vencimiento (`JWT_EXPIRACION`) y desaparece con la contracción.

**Límites.** Emisiones de enlaces y fallos de consumo con `LimitesEnlacesService` (entrega 3, `ENLACES_*`). La activación cuenta sus fallos con las claves del propósito `invitacion_empleado` también para el primer Administrador, para que el resultado no revele el tipo de invitación. El restablecimiento y el cambio de correo usan las claves de su propósito.

**Web.**

- Públicas, en el origen central: `/activar-cuenta`, `/olvide-mi-contrasena` (enlace desde `/iniciar-sesion`), `/restablecer-contrasena` y `/confirmar-correo`.
- Administración: «Invitar usuario» (`/usuarios/nuevo`, roles de clase `dueno` y `empleado`) e «Invitar empleado» (`/empleados/nuevo`, rol «Empleado» fijo); en la ficha de la cuenta, reenviar o anular la invitación pendiente y enviar el enlace de restablecimiento (`AccionesCuenta`). Los listados marcan «Invitación pendiente». Ya no hay campos de contraseña ni de correo ajeno.
- Correo propio: tarjeta «Correo de acceso» en `/perfil` (clientes) y en `/mi-cuenta` (personal; `/correo-de-acceso` redirige allí), con reautenticación MFA cuando corresponde.

**Variables operativas requeridas** (sin valores por omisión; vacías en `.env.example`):

- `CUENTAS_TERMINOS_VERSION`, `CUENTAS_TERMINOS_URL`, `CUENTAS_AVISO_TRATAMIENTO_VERSION` y `CUENTAS_AVISO_TRATAMIENTO_URL`, con textos revisados jurídicamente (D140, D150);
- `CORREO_CUENTAS_CANAL` con un proveedor real (pendiente, D84, D144); `buzon_local` solo vale en desarrollo y pruebas;
- `CENTRAL_ORIGEN`, `ENLACES_*`, `LIMITES_CUENTAS_*` y `CUENTAS_CLAVE_MFA` de las entregas 3 a 6;
- las migraciones de las entregas 1 a 6 y `20270115120000_alta_restablecimiento_correo`, aplicadas después de revisar D162.

**Pendiente:**

- textos legales, proveedor de correo y umbrales (tareas operativas);
- probar la recuperación por el soporte central sin factores (D129), implementada después (sección 8.30);
- la revocación del JWT heredado de cuentas sin MFA al cambiar el correo (límite conocido, se resuelve con la contracción); al restablecer la contraseña ya se revoca (D252, sección 8.28), y al cambiarla desde el perfil también (D253);
- la reversión de la migración;
- la revisión visual de las pantallas.

**Pruebas.**

- Unitarias nuevas en `seguridad/cuentas/`: activación, gestión de cuentas (alcances, roles invitables y rechazos), restablecimiento, cambio de correo y textos legales; y `restablecimiento.service.spec.ts` comprueba que la emisión pública ocurre dentro de la transacción de la empresa.
- E2E nueva `test/cuentas.e2e-spec.ts`: invitaciones de 72 horas, activación con y sin MFA, alcance del Administrador de tienda (solo rol «Empleado» y solo empleados comunes), roles rechazados, reenvío con corrección del correo, anulación, concurrencia, vencimiento, 403 del desarrollador y de la encargada, 404 de las rutas heredadas, aislamiento entre empresas y enlaces que no sirven con el código de otra empresa; restablecimiento (una hora, un solo uso bajo concurrencia, revocación de sesiones, invalidación del anterior y del cambio de correo, cuentas sin verificar, pendientes o inactivas, respuesta pública genérica, vencimiento y origen); cambio de correo (reautenticación, enlace al nuevo, aviso al anterior, correo vigente hasta confirmar, correo en uso y segundo factor); y el cambio de rol que da permisos administrativos.
- E2E reescrita `test/alta-empresas.e2e-spec.ts` (invitación del primer Administrador al correo, 24 horas, MFA antes de activar, concurrencia, reenvío, versiones de aceptación, límites, privilegios y triggers) y actualizadas las de aislamiento, privilegios, enlaces, suspensión, límites de plataforma, usuarios, roles, perfil, registro y acceso por rol.
- Web: `paginas/cuentas/cuentas.test.tsx` (activar, restablecer y confirmar), `paginas/cuentas/PaginaCorreoAcceso.test.tsx` (con y sin MFA, y la reautenticación fuera del formulario del correo), `paginas/empleados/PaginaInvitarEmpleado.test.tsx` y las de usuarios, perfil y menú actualizadas.

**Verificación.**

Se usó un PostgreSQL desechable, destruido al terminar: un contenedor con datos en `tmpfs`, sin volúmenes y en un puerto local aleatorio distinto de 5432. Nunca se usó la base de desarrollo ni una base real, y el correo usó solo el buzón local de pruebas.

- **Primera corrida completa:** 28 suites y 100 pruebas fallaron. La comprobación de `vc` en todos los JWT heredados revocaba el token al cambiar de rol, y las suites que ajustan permisos cambiando el rol del usuario seguían usando el mismo token. Se volvió al criterio de la entrega 6 (solo cuentas con MFA) y se documentó el límite.
- **Segunda corrida:** falló `roles-administracion`, que aún creaba usuarios con la ruta heredada retirada; ahora invita y activa por el buzón local.
- **Suite e2e completa: 128 suites y 2829 de 2829 pruebas aprobadas.**
- Unitarias: api, 128 suites y 1926 pruebas; web, 132 archivos y 1979 pruebas. En dos corridas completas de la web falló una prueba distinta cada vez en archivos que esta entrega no tocó (`catalogo/Descuentos.test.tsx` y `cobros/PaginaCobros.completadas.test.tsx`); ambas pasan solas y la tercera corrida completa pasó entera. Parecen intermitentes por tiempos bajo carga; no se investigaron.
- Tipos de la api (`tsc --noEmit`, que incluye `src`, `test` y `prisma`), de la web (`tsc -b`) y de `packages/tipos`, lint de las tres y formato del repositorio, sin errores.

No se comprobó:

- el envío con un proveedor de correo real;
- las pantallas nuevas visualmente en celular, tableta y escritorio;
- las passkeys en dispositivos reales durante la activación;
- ninguna migración en una base real o de desarrollo.

### 8.8 Estado de la entrega 8 (compra desde el catálogo)

**Estado: implementada y probada en una base desechable con datos ficticios** (resultados en «Verificación»). La resolución de los reclamos conflictivos (D165) se implementó después (sección 8.9). Sus dos primeras migraciones, `20270116120000_compra_central` y `20270117120000_reclamo_perfiles_clientes`, **no se han aplicado** en la base de desarrollo ni en ninguna base real (D162 antes de desplegar); con las de las secciones 8.9 a 8.26 son dieciocho. Funcionan el traspaso, el registro con código, el perfil, el pedido en el dominio central, el código de resultado, las promociones y el reclamo de perfiles con prueba de control. **Producción sigue bloqueada** por los textos legales (D140, D150), el proveedor de correo (D84, D144), la designación del soporte central (D165) y las variables operativas.

#### Implementado

**Traspaso y fallo cerrado (D58, D83, D169).**

- El catálogo sigue siendo público. `GET /api/configuracion/publica` devuelve `compraCentral` con tres estados: `no_configurada` (sin `CENTRAL_ORIGEN`), `disponible` y `no_disponible` (con `CENTRAL_ORIGEN`, pero falta `DOMINIO_PUBLICO`, un umbral de inicio de sesión o el código de empresa, o la empresa está suspendida).
- Con `disponible`, el carrito muestra «Continuar compra», también a un cliente con la sesión heredada. Con `no_disponible`, o si no se puede consultar la configuración, pide intentarlo más tarde. Solo con `no_configurada` sigue el flujo local.
- Con `CENTRAL_ORIGEN` configurado, `POST /api/seguridad/registro` (HU-12) y `POST /api/ventas/pedidos` sin sesión central responden 403, aunque el flujo central no esté disponible. La web no muestra esos formularios.
- `POST /api/catalogo/compra/traspasos` (host de la tienda) guarda variantes y cantidades, sin precios, y devuelve la dirección central `/comprar?empresa=<código>#<token>`; si la compra central no está disponible, responde 503. El token es aleatorio, dura 5 minutos, sirve una vez y solo se guarda su hash. No viajan cookies, JWT ni sesiones.
- `POST /api/ventas/compra/traspasos/consumir` (origen central) lo consume con el código de empresa. Vencido, usado o de otra empresa responde el mismo 400.
- `POST /api/ventas/compra/variantes` devuelve precio y disponibilidad vigentes de la empresa del código.

**Registro de clientes (D102, D138, D168).** `POST /api/seguridad/registro-cliente/condiciones`, `POST /api/seguridad/registro-cliente` y `POST /api/seguridad/registro-cliente/verificar`, solo en el origen central.

- El registro pide solo el código de empresa y el correo. Crea una cuenta de clase `cliente` pendiente, sin contraseña, y envía un enlace aleatorio de 30 minutos y un solo uso (D228 y D231, secciones 8.25 y 8.26; antes era un código de 6 dígitos). La respuesta es siempre la misma; si el correo ya tiene una cuenta activa, se avisa a ese correo y no se crea otra.
- Hay un solo registro pendiente por empresa y correo normalizado. Repetirlo solo emite otro enlace e invalida el anterior; enviar contraseña o nombre en esa solicitud responde 400. El reenvío está limitado.
- Verificar exige el enlace, nombre, contraseña y las versiones vigentes de los términos y del aviso. En una transacción verifica el correo, guarda nombre y contraseña, registra las aceptaciones, activa la cuenta y abre la sesión central.
- La base rechaza una contraseña en una cuenta de cliente pendiente con el correo sin verificar.
- No pide teléfono ni busca perfiles: no vincula nada. Sin textos legales, umbrales o canal de correo responde 503.

**Perfil y pedido (D64, D73, D110, D154, D158, D164, D167).**

- `GET` y `PUT /api/ventas/compra/perfil`: nombre y dirección obligatorios; teléfono y correo de contacto, opcionales. Un perfil inactivo responde 403 al guardar, no crea pedidos y conserva su historial.
- `clientes.correo_contacto` es opcional y distinto del correo de acceso. También se guarda desde el panel (`POST` y `PATCH /api/ventas/clientes`) sin tocar la cuenta, sus credenciales, su rol ni su MFA. Un correo escrito por la empresa queda sin verificar, y cambiarlo quita la verificación.
- Un teléfono que ya está en otro perfil activo, o en una cuenta del personal, responde el mismo 409 genérico en el alta, la edición y la reactivación desde el panel, en el perfil de compra, en el cambio del propio teléfono y en el registro heredado. El detalle queda en `rechazos_telefono_cliente`, inmutable y sin ruta de consulta.
- El pedido se crea con `POST /api/ventas/pedidos` y la sesión central: mismas reglas de precio, stock, reserva e idempotencia que HU-13.

**Reclamo de perfiles (D137, D151, D161, D164, D165).** Solo para cuentas de cliente con sesión de esa empresa y con confirmación expresa.

- `POST /api/ventas/compra/reclamos/correo` recibe el correo de contacto y responde siempre igual. Si hay un único perfil activo con ese correo, le envía un código: 6 dígitos, 10 minutos, un solo uso y cinco intentos. El código queda atado a la empresa, la cuenta, el perfil y el correo.
- `POST /api/ventas/compra/reclamos/correo/confirmar` valida el código bajo bloqueo. Vincula el perfil solo si sigue activo, sin cuenta, con el mismo correo y sin otro perfil que lo comparta, y nunca lo separó el soporte. Desde entonces la cuenta ve los pedidos de ese perfil y empresa. Código incorrecto, vencido, usado, de otra cuenta o de otra empresa responde el mismo 400.
- Si la cuenta ya tiene un perfil, las tres rutas responden el mismo 409 sin buscar otros perfiles, sin enviar código y sin registrar un caso (D174). Se vuelve a comprobar con la cuenta bloqueada.
- Si el perfil ya es de otra cuenta o el soporte lo separó antes, no se vincula: el caso queda en `reclamos_perfil_cliente` con la prueba de control ya demostrada, y `requiere_segunda_aprobacion` solo si se juntan historiales distintos (sección 8.9). Varios perfiles con el mismo correo o uno inactivo quedan como conflicto, sin enviar código.
- `POST /api/ventas/compra/reclamos` (teléfono) solo registra el caso: un teléfono no es verificable (D144).
- La base solo permite vincular un perfil sin cuenta y con el contacto verificado, y quitar un vínculo solo dentro de una corrección completa del soporte central (sección 8.10); nunca pasarlo directamente de una cuenta a otra. Ninguna ruta vincula por coincidencia de teléfono, correo o nombre.

**Código de resultado (D73, D143).** `POST /api/ventas/compra/pedidos/:numero/resultado` emite un código de 10 minutos y un solo uso, ligado al pedido y a la tienda; emitir otro invalida el anterior sin duplicar el pedido. La dirección de regreso la calcula el servidor con el subdominio de la empresa de la cuenta y `DOMINIO_PUBLICO`, solo si la tienda está activa; ninguna petición puede indicar un destino. Sin tienda disponible, la dirección es nula y la web ofrece «Ver mi pedido». La tienda lo consume con `POST /api/catalogo/compra/resultado` en `/catalogo/resultado` y vacía el carrito.

**Promociones (D79, D141, D166).** Se guardan en `autorizaciones_promociones`, separadas de las aceptaciones legales, por empresa, perfil de cliente y canal (correo), con versión, fecha y retiro. La casilla está en los datos de entrega, es opcional y nace desmarcada; también se autoriza y se retira en `/perfil`. Sin un perfil activo no se puede autorizar. `PromocionesService.destinatario` es la única fuente de destinatarios y no devuelve ninguno después del retiro, con el perfil inactivo o sin correo verificado. No existe ningún envío de promociones.

**Web.** `/comprar` (traspaso vencido, acceso, registro en dos pasos, datos de entrega, reclamo por correo o teléfono, perfil inactivo, confirmación y pedido recibido), `/catalogo/resultado`, la tarjeta «Promociones» en `/perfil` y el correo de contacto en las páginas de clientes. Las líneas de la compra y la clave de idempotencia viven en `sessionStorage`; el token, los códigos y la contraseña no se guardan, y el fragmento se quita de la dirección al leerlo. Si la pestaña tiene la sesión de otra empresa, no se reutiliza ni se cambia sola: la persona debe entrar.

**Interpretaciones de D164 a D169** (revisar si no son las esperadas):

- **Segunda aprobación.** Reemplazada por la regla de la sección 8.9: depende de que se junten historiales distintos, no de la colisión.
- **Registro heredado.** D167 también se aplica a HU-12, que antes creaba un perfil separado y registraba un caso. Sin dominio central, un cliente que la bodega ya registró con su teléfono no puede crear su cuenta por esa vía.
- **Mensaje conservado.** HU-12 sigue respondiendo «Este teléfono ya tiene una cuenta» cuando el teléfono es el acceso heredado de una cuenta, no el de otro perfil.
- **Qué es compra local.** D169 cierra el registro y el pedido del propio cliente. Los pedidos que crea el personal y la edición y la cancelación de pedidos pendientes no cambian.

#### Bloqueado

- **Resolución de reclamos conflictivos (D165).** El mecanismo está en la sección 8.9; falta designar a las personas.
- **Clientes heredados.** Sin correo verificado no pueden usar la entrada central y, con `CENTRAL_ORIGEN` configurado, tampoco comprar por el flujo local. No conviene configurarlo en un entorno con clientes reales antes de la migración (entrega 9).
- **Textos legales** (D140, D150) y **proveedor de correo** (D84, D144).
- **Variables operativas**, sin valores por omisión y vacías en `.env.example`, además de las de la sección 8.7:
  - `CUENTAS_TERMINOS_*` y `CUENTAS_AVISO_TRATAMIENTO_*`: sin ellas el registro responde 503;
  - `CUENTAS_PROMOCIONES_CORREO_VERSION` y `CUENTAS_PROMOCIONES_CORREO_URL`: sin ellas no se ofrecen promociones;
  - `LIMITES_CUENTAS_REGISTRO_CLIENTE_*`, `LIMITES_CUENTAS_VERIFICACION_CORREO_*` y `LIMITES_CUENTAS_RECLAMO_PERFIL_*` (`POR_IP` y `POR_OPERACION`): sin ellas esa operación responde 503;
  - `DOMINIO_PUBLICO` y `LIMITES_CUENTAS_INICIO_SESION_*`: sin ellas la compra central queda `no_disponible`.

#### Migraciones no aplicadas

- `20270116120000_compra_central`, sin cambios.
- `20270117120000_reclamo_perfiles_clientes`: correo de contacto y su verificación, vínculo protegido, código de reclamo, casos con segunda aprobación, promociones por perfil, rechazos por teléfono y registro pendiente sin contraseña. Al aplicarla borra la contraseña de los registros de clientes sin verificar y retira las autorizaciones de promociones vigentes de cuentas sin perfil.

#### Pendiente

- una misma cuenta no puede ser de empleado y de cliente a la vez;
- purga de traspasos, códigos y cuentas pendientes vencidas;
- reversión de las dos migraciones.

#### Verificado

Se usó un PostgreSQL desechable, destruido al terminar: un contenedor con datos en `tmpfs`, sin volúmenes y en un puerto local aleatorio distinto de 5432. Nunca se usó la base de desarrollo ni una base real, y el correo usó solo el buzón local de pruebas.

Primera parte (commit `6d034ab`): suite e2e completa, 129 suites y 2864 de 2864 pruebas aprobadas; api, 132 suites y 1968 pruebas unitarias; web, 136 archivos y 1998 pruebas.

Segunda parte (D164 a D169):

- E2E en `test/compra-central.e2e-spec.ts`: correo de contacto en el alta y la edición sin cambiar la cuenta; reclamo correcto con acceso a los pedidos del perfil; código incorrecto, vencido, reutilizado, de otra cuenta y de otra empresa; correo cambiado después del envío; dos cuentas que confirman a la vez; perfiles repetidos e inactivos; segunda aprobación; registro pendiente repetido; teléfono duplicado sin filtración; promociones por perfil y retiro; fallo cerrado por cada dependencia; y restricciones de la base. Las suites del flujo local corren ahora sin `CENTRAL_ORIGEN`.
- Unitarias nuevas de reclamos, compra local cerrada y estado de la compra central; web, de registro en dos pasos, reclamo, promociones, correo de contacto y fallo cerrado.
- Resultados finales (2026-12-14, PostgreSQL desechable recreado con todas las migraciones y datos ficticios): suite e2e completa, 129 suites y 2885 de 2885 pruebas aprobadas; api, 134 suites y 1996 pruebas unitarias; web, 137 archivos y 2005 pruebas; `build`, `lint`, `format:check` y tipos de la api, sin errores.
- Corridas anteriores con fallos: la primera corrida dirigida encontró un defecto real, ya corregido (el registro heredado no detectaba como duplicado el teléfono de un perfil sin cuenta), y dos expectativas equivocadas de las pruebas nuevas. La primera corrida completa tuvo 43 fallos en cinco suites (`facturacion`, `facturas-detalle-cuotas`, `permisos`, `credenciales-empresa` y `perfil-propio`), todos por pruebas que suponían la compra local con el dominio central configurado, el origen central o las respuestas anteriores a D167; se ajustaron las pruebas, no el código. No se observaron fallos intermitentes, con una sola corrida completa en verde.

No se comprobó:

- el recorrido completo en un navegador real entre los dos dominios;
- las pantallas visualmente en celular, tableta y escritorio;
- el envío con un proveedor de correo real;
- las migraciones en una base real o de desarrollo, ni con datos anteriores de promociones o de registros pendientes.

### 8.9 Estado de la resolución de reclamos y de los rechazos por teléfono (D165, D170 a D173)

Implementado y probado en una base desechable. La migración `20270118120000_soporte_reclamos_rechazos` **no se ha aplicado** en la base de desarrollo ni en ninguna base real.

**Brecha encontrada.** No existía ningún rol ni permiso de soporte central: los permisos de operador solo cubrían empresas. Se creó el mecanismo mínimo con cuentas de operador de plataforma, separadas de usuarios y roles de empresa. Ninguna cuenta recibe los permisos por omisión y no se nombra a ninguna persona.

#### Permisos (D170)

| Permiso de operador | Permite |
|---|---|
| `plataforma.reclamos.ver` | consultar los casos y su historial |
| `plataforma.reclamos.revisar` | registrar la primera revisión |
| `plataforma.reclamos.aprobar` | aprobar o rechazar una vinculación que exige otra persona |
| `plataforma.rechazos_telefono.ver` | consultar las huellas de los rechazos de una empresa |

Un operador no puede tener a la vez permisos de reclamos y de empresas: lo impiden un `CHECK` y el script de aprovisionamiento. Ninguna cuenta de empresa, tampoco la del desarrollador, llega a estas rutas.

#### Rutas e interfaz

Solo en el origen reservado de plataforma, con sesión de operador, MFA completo y el permiso indicado:

- `GET /api/plataforma/reclamos` (filtro por estado, 20 por página) y `GET /api/plataforma/reclamos/:id`;
- `POST /api/plataforma/reclamos/:id/revision` con `{ decision: vincular | no_resuelto, motivo, evidenciaId }`;
- `POST /api/plataforma/reclamos/:id/aprobacion` con `{ revisionId, decision: aprobada | rechazada, motivo }`;
- `GET /api/plataforma/rechazos-telefono?empresaId=`;
- reautenticación: `POST /api/plataforma/mfa/reautenticacion/totp` y `POST /api/plataforma/mfa/passkeys/opciones-reautenticacion` y `…/reautenticacion`.

La web tiene `/plataforma` (acceso y MFA del operador), `/plataforma/reclamos`, `/plataforma/reclamos/:id` y `/plataforma/rechazos-telefono`. Las correcciones de vínculos están en las secciones 8.10 y 8.11.

El caso muestra indicadores: empresa, vía, motivo, correo declarado enmascarado, prueba de control, si el contacto sigue vigente, si el perfil es de otra cuenta, si la cuenta ya tiene perfil y si se juntan historiales distintos. No muestra pedidos, cantidades, nombres, teléfonos ni direcciones.

#### Cómo se resuelve un caso

1. **Evidencia (D172).** La única prueba aceptada es el código enviado al correo de contacto que constaba en el perfil. La API la registra sola en `evidencias_reclamo_perfil` cuando la persona confirma el código y hay un conflicto. Un reclamo por teléfono, de varios perfiles con el mismo correo o de un perfil inactivo no tiene prueba: queda pendiente o se cierra como no resuelto.
2. **Reautenticación.** Cada decisión exige TOTP o passkey en los últimos cinco minutos y la consume. Los códigos de recuperación no sirven.
3. **Revisión.** Si la vinculación no junta historiales distintos, se completa con la revisión. Si los junta, el caso espera a otra persona.
4. **Segunda aprobación (D171).** No la puede dar quien revisó; lo impiden la función y un trigger. Rechazar devuelve el caso a revisión.
5. **Vínculo.** Antes de escribir se comprueban de nuevo, bajo bloqueo y en la misma transacción, la empresa, la cuenta, el perfil, el contacto, la prueba, el estado y que el perfil no tenga cuenta. Si algo cambió, responde 409 y no vincula. Desde D174 y D175, un perfil de otra cuenta o ya separado no se vincula aquí: se revincula con una operación aparte (sección 8.11). Los pedidos no se mueven ni se fusionan: siguen en su perfil.

**Historiales distintos (D96).** Hay historiales distintos cuando el perfil reclamado tiene pedidos y, además, es de otra cuenta, el soporte lo separó de una antes o la cuenta que reclama tiene pedidos en su propio perfil. Una colisión sin pedidos no exige segunda aprobación.

**Auditoría.** `revisiones_reclamo_operador` y `aprobaciones_reclamo_operador` guardan quién, evidencia, decisión, motivo y fecha. No admiten cambios ni borrados. La api de empresas no tiene acceso a ellas.

#### Rechazos por teléfono (D173)

`rechazos_telefono_cliente` guarda `telefono_hmac` (HMAC-SHA256 de versión, empresa y dígitos) y `version_clave`. La columna `telefono` queda siempre vacía por un `CHECK` hasta que la contracción la retire. La consulta devuelve solo los primeros 16 caracteres de la huella.

- `RECHAZOS_TELEFONO_CLAVE` (32 bytes en base64) y `RECHAZOS_TELEFONO_CLAVE_VERSION` (entero desde 1). Para rotar se cambian las dos a la vez; las huellas de versiones distintas no se correlacionan. Con un valor inválido la api no arranca.
- Sin clave configurada el rechazo se registra sin huella y no se puede correlacionar.
- La migración descarta los teléfonos ya guardados, porque la base no tiene la clave para convertirlos. **Es irreversible.**

#### Interpretaciones (revisar si no son las esperadas)

- cinco minutos de vigencia para la reautenticación, la misma de los desafíos de passkeys;
- una prueba nueva después de un cierre vuelve a abrir el caso;
- el motivo es texto libre de 10 a 500 caracteres; la interfaz advierte que no se escriban datos personales, pero nada lo impide.

#### Bloqueado o pendiente

- **Cuenta que ya tiene perfil:** resuelto por D174. Un caso anterior a D174, o de una persona que creó su perfil mientras esperaba, solo se puede cerrar sin resolver.
- **Varios perfiles con el mismo correo:** la empresa debe corregir los correos de contacto y la persona, reclamar de nuevo.
- **Designación** de las personas del soporte central, al menos dos.
- **Retención de los rechazos por teléfono:** sin plazo y sin purga; debe definirse antes de producción.
- **Reversión** de la migración y retiro de la columna `telefono`.

#### Riesgos

- La empresa puede cambiar el correo de contacto de un perfil antes del reclamo. Desde D178 el soporte ve esos cambios enmascarados, pero no los anteriores a la migración ni el correo con que se creó el perfil; la prueba demuestra control del contacto actual.
- *Resuelto por D180.* La cuenta que pierde un perfil recibe un aviso.
- `reclamos_perfil_cliente.telefono_declarado` sigue guardando en claro el teléfono que escribe quien reclama; D173 no lo cubre.
- Las copias de seguridad anteriores a la migración conservan los teléfonos de los rechazos.

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo ni una base real.

- E2E nuevas en `test/soporte-reclamos.e2e-spec.ts`: permisos, MFA y reautenticación, separación de aprobadores, evidencia insuficiente, revinculación, cambios y aprobaciones simultáneas, aislamiento por empresa y huella sin el número.
- Migración aplicada aparte sobre una base con todas las anteriores y un teléfono ya guardado: el teléfono se borra, la fila se conserva y el trigger de inmutabilidad queda activo.
- Resultados finales (2026-12-15): suite e2e completa, 130 suites y 2913 de 2913 pruebas; api, 136 suites y 2023 pruebas unitarias; web, 138 archivos y 2015 pruebas; `build`, `lint`, `format:check` y tipos de la api, sin errores.
- Corridas anteriores con fallos: la primera completa tuvo 26, 25 por expectativas del esquema, las rutas y los privilegios anteriores y uno por el límite de 5 segundos. La siguiente tuvo uno, en `privilegios-base`, por el mismo límite; esa suite pasó sola. Las dos pruebas que reaplican los privilegios tienen ahora 30 segundos.

No se comprobó: las pantallas en un navegador real ni en celular, tableta y escritorio; passkeys en dispositivos reales; ni la migración en una base real o de desarrollo.

### 8.10 Estado de la regla de un perfil por cuenta y de la corrección de vínculos (D174)

Implementado y probado en una base desechable. La migración `20270119120000_correccion_vinculo_perfil` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. Después de aplicarla hay que ejecutar `npm run db:roles`.

#### Reclamo ordinario

- Una cuenta con perfil, activo o inactivo, recibe el mismo 409 en las tres rutas de reclamo. La respuesta no depende de que exista otro perfil.
- El rechazo no guarda caso, prueba ni código, así que no llega a la cola del soporte.
- La revisión ordinaria ya no separa el perfil de otra cuenta: responde 409 con `perfil_de_otra_cuenta`. Antes lo pasaba directamente a quien reclamaba.
- Las revisiones que ya esperaban la segunda aprobación sobre un perfil de otra cuenta solo se pueden rechazar.

> **Reemplazado en parte por D175 a D178 (sección 8.11).** La ruta `POST /api/plataforma/correcciones-vinculo` y la separación con la prueba de otra persona ya no existen. Lo que sigue describe la versión anterior, que ninguna base real llegó a tener.

#### Corrección excepcional

Rutas en el origen de plataforma, con sesión de operador, MFA y los permisos de D170, sin permisos nuevos:

| Ruta | Permiso |
|---|---|
| `GET /api/plataforma/correcciones-vinculo` (filtros `estado` y `reclamoId`) y `GET …/:id` | `plataforma.reclamos.ver` |
| `POST /api/plataforma/correcciones-vinculo` con `{ reclamoId, evidenciaId, motivo }` | `plataforma.reclamos.revisar` |
| `POST /api/plataforma/correcciones-vinculo/:id/aprobacion` con `{ decision, motivo }` | `plataforma.reclamos.aprobar` |

La web está en `/plataforma/correcciones-vinculo`; se propone desde un caso con prueba de control.

1. **Evidencia.** Otra cuenta, sin perfil, demostró control del correo de contacto del perfil (D172). Cada prueba sirve para una sola separación.
2. **Propuesta.** Exige reautenticación. Si el perfil no tiene pedidos, se separa en ese momento. Si los tiene, hay historiales distintos y espera a otra persona.
3. **Segunda aprobación.** Quien propuso no puede darla; lo impiden la función y un trigger. Rechazar no cambia nada.
4. **Separación.** Bajo bloqueo se comprueban otra vez la cuenta, la prueba, el contacto y el caso. El perfil queda sin cuenta y con el contacto sin verificar, y se retira su autorización de promociones. Los pedidos siguen en el perfil, sin cambios, y la cuenta deja de verlos.
5. **Después.** Quien reclamó no queda vinculado: su caso sigue pendiente y se resuelve con la revisión ordinaria. Si el perfil tiene pedidos, también exige otra persona.

`correcciones_vinculo_operador` y `aprobaciones_correccion_operador` guardan evidencia, responsables, motivos y fechas. No admiten cambios ni borrados, y la api de empresas no las lee. La base rechaza cualquier otra forma de quitar o cambiar un vínculo.

Un pedido que la cuenta esté creando termina antes de la separación: la creación bloquea el perfil en modo compartido.

#### Interpretaciones (revisar si no son las esperadas)

- un perfil que el soporte separó no vuelve a vincularse solo, aunque alguien demuestre control del contacto: pasa siempre por el soporte (`clientes.vinculo_separado_en`);
- volver a vincular un perfil separado que tiene pedidos también exige segunda aprobación;
- se reutilizan los permisos de revisar y aprobar reclamos.

#### Bloqueado

- *Resuelto por D177 cuando lo pide la cuenta vinculada (sección 8.11).* **Corrección sin otra persona que demuestre control del contacto.** Incluye a la cuenta que dice que su perfil no es suyo y a los perfiles sin correo de contacto, con varios perfiles del mismo correo o con el contacto cambiado después de la prueba. Falta decidir qué evidencia basta (sección 7.2) y cómo se registra.
- **Designación** de las personas del soporte, al menos dos.

#### Límites

- La cuenta que pierde el perfil no recibe aviso.
- Los pedidos que esa cuenta creó mientras tuvo el perfil se quedan en él; no hay forma de repartirlos.
- La empresa puede cambiar el correo de contacto antes del reclamo; desde D178 el soporte ve el cambio enmascarado (sección 8.11).
- No hay reversión de la migración.

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo ni una base real.

- E2E en `test/soporte-reclamos.e2e-spec.ts`: rechazo del segundo perfil por todas las rutas, perfil y pedidos sin cambios, casos anteriores, permisos, segunda aprobación, autoaprobación, cambios y aprobaciones simultáneas, pedido en curso y aislamiento entre empresas.
- Migración aplicada aparte sobre una base con todas las anteriores y un perfil vinculado con un pedido: perfil, vínculo y pedido quedaron iguales.
- Resultados finales (2026-12-15): suite e2e completa, 130 suites y 2930 de 2930 pruebas; api, 137 suites y 2038 pruebas unitarias; web, 138 archivos y 2020 pruebas; `build`, `lint`, `format:check` y tipos de la api, sin errores.
- Corridas anteriores con fallos: la dirigida tuvo cuatro y la primera completa uno, todos por expectativas o datos de las pruebas y por el nombre de una tabla nueva. Una prueba web de `PaginaCobros.busqueda` falló una vez en una corrida completa; después pasó sola cinco veces y en otra corrida completa. Es intermitente y no se investigó la causa.

No se comprobaron las pantallas visualmente ni en un navegador real.

### 8.11 Estado de la separación, la revinculación y los cambios del contacto (D175 a D178)

Implementado y probado en una base desechable. La migración `20270120120000_revinculacion_y_contacto_perfil` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. Después de aplicarla hay que ejecutar `npm run db:roles`, porque cambian las funciones del rol de plataforma.

> **Precisado por D176 y D179 a D182 (sección 8.12).** Desde entonces la solicitud se puede retirar, pide un factor si la cuenta tiene MFA, las cuentas afectadas reciben un aviso y todo perfil con pedidos exige otra persona, también en el primer vínculo. Los puntos de esta sección que cambiaron lo indican.

#### Dos operaciones separadas

| | Separar un vínculo (D177) | Revincular a otra cuenta (D174 a D176) |
|---|---|---|
| Quién la inicia | La cuenta vinculada, desde `/perfil` | El soporte, desde el caso de quien reclama |
| Qué la respalda | Contraseña y código enviado a su correo de acceso verificado | Código enviado al correo de contacto del perfil |
| Resultado | El perfil queda sin cuenta y nadie lo recibe | El perfil pasa a la cuenta que reclama, en una sola transacción |
| Si el perfil tiene pedidos | Aprueba otra persona | Aprueba otra persona |

En las dos, los pedidos siguen en el perfil, se retira la autorización de promociones y el soporte se reautentica en cada decisión. Quien propone no puede aprobar: lo impiden la función y un trigger.

#### Rutas

| Ruta | Quién |
|---|---|
| `GET /api/ventas/compra/perfil/separacion` | Cliente: estado de su solicitud |
| `POST /api/ventas/compra/perfil/separacion` con `{ contrasena, confirmo }` | Cliente: la pide |
| `POST /api/ventas/compra/perfil/separacion/confirmar` con `{ codigo }` | Cliente: la confirma |
| `GET /api/plataforma/correcciones-vinculo/solicitudes` y `GET …/solicitudes/:id` | `plataforma.reclamos.ver` |
| `POST /api/plataforma/correcciones-vinculo/separaciones` con `{ solicitudId, motivo }` | `plataforma.reclamos.revisar` |
| `POST /api/plataforma/correcciones-vinculo/revinculaciones` con `{ reclamoId, evidenciaId, motivo }` | `plataforma.reclamos.revisar` |
| `POST /api/plataforma/correcciones-vinculo/:id/aprobacion` con `{ decision, motivo }` | `plataforma.reclamos.aprobar` |
| `GET /api/plataforma/correcciones-vinculo` (filtros `estado`, `operacion`, `reclamoId` y `solicitudId`) y `GET …/:id` | `plataforma.reclamos.ver` |

En la web, `/plataforma/correcciones-vinculo` presenta las dos operaciones por separado, con `…/solicitudes`, `…/solicitudes/:id` y `…/revincular/:id`. No hay permisos nuevos.

#### Separación solicitada (D177)

1. La persona escribe su contraseña y marca que entiende que dejará de ver los pedidos. Con la contraseña equivocada no queda solicitud ni sale correo.
2. Recibe un código de seis dígitos, de 10 minutos y cinco intentos, en su correo de acceso, nunca en el de contacto.
3. Sin confirmar, la solicitud sigue pendiente, el soporte no puede ejecutarla (409 `sin_confirmar`) y el vínculo no cambia. La base tampoco admite marcarla confirmada sin ese código.
4. Confirmada, el soporte la ejecuta o, si hay pedidos, la propone para que otra persona la apruebe.
5. Una solicitud más reciente, o perder el vínculo, deja sin efecto la anterior.

#### Revinculación (D175, D176)

- Solo se admite con una prueba vigente: posterior al último cambio del contacto y sin usar en otra corrección.
- Sirve para un perfil de otra cuenta o ya separado. Un perfil que nunca tuvo cuenta se resuelve en el reclamo.
- La revisión ordinaria responde 409 con `perfil_de_otra_cuenta` o `perfil_separado`.
- La cuenta nueva ve los pedidos solo cuando la operación termina.

#### Cambios del contacto (D178)

- `cambios_correo_contacto` guarda el perfil, quién lo cambió, si fue el titular o el personal, la fecha, si había un reclamo en curso y los dos correos **enmascarados** (`a***@dominio`). Lo escribe un trigger. No admite cambios ni borrados.
- Un cambio invalida los códigos de reclamo pendientes del perfil y registra el caso como conflicto. También deja sin valor las pruebas anteriores, aunque el correo vuelva a ser el mismo.
- Desde entonces ningún reclamo de ese perfil se vincula solo: lo exige la api y lo impide el trigger `clientes_vinculo`.
- El soporte ve los últimos 20 cambios en el detalle del caso: tipo de autor, fecha y correos enmascarados. No ve el nombre de quien lo cambió.

#### Datos que toca la migración

No cambia ni descarta filas existentes. Las correcciones anteriores quedan marcadas como `separacion_con_prueba`; las que esperaban aprobación solo se pueden rechazar. El historial del contacto empieza vacío: no se reconstruyen cambios anteriores.

#### Interpretaciones (revisar si no son las esperadas)

- la revinculación separa y vincula en un solo paso, para que un perfil no quede sin cuenta por la prueba de otra persona;
- *reemplazada por la aplicación de D176 sin excepciones (sección 8.12):* la primera vinculación de un perfil con pedidos la decidía una sola persona;
- la reautenticación de la persona es su contraseña, con los límites de `reautenticacion` (*desde D182, también un factor si la cuenta tiene MFA*);
- un cambio también cuenta como «durante un reclamo» si otra cuenta tiene un caso abierto sobre el perfil.

#### Bloqueado

- **Revincular sin prueba vigente:** perfiles sin correo de contacto, con el mismo correo en varios perfiles o reclamados solo por teléfono. El perfil conserva su vínculo.
- **Separar sin confirmación de la cuenta vinculada:** tampoco si no tiene correo de acceso verificado o perdió el acceso a él; primero debe recuperarlo (D135).
- **Retención** de solicitudes, correcciones y cambios del contacto: sin plazo y sin purga. Bloquea producción.
- **Designación** de las personas del soporte, al menos dos.
- **Variables:** sin canal de correo o sin los umbrales `LIMITES_CUENTAS_REAUTENTICACION_*` y `LIMITES_CUENTAS_VERIFICACION_CORREO_*`, pedir la separación responde 503.

#### Límites

- *Resuelto por D179:* la persona puede retirar una solicitud pendiente. Si la segunda persona la rechaza, vuelve a quedar pendiente del soporte.
- *Resuelto por D180:* la cuenta que pierde el perfil por una revinculación recibe un aviso.
- El correo enmascarado muestra el dominio completo.
- El correo con que se crea un perfil no queda en el historial, solo sus cambios.
- La empresa no tiene pantalla para consultar el historial del contacto.
- No hay reversión de la migración.

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo ni una base real.

- E2E en `test/soporte-reclamos.e2e-spec.ts` (51 pruebas): separación confirmada, rechazo sin reautenticación, sin confirmar, segunda aprobación y autoaprobación en las dos operaciones, revinculación sin contacto verificable, contacto cambiado durante un reclamo, códigos invalidados, historial inmutable y aislamiento por empresa.
- Migración aplicada aparte sobre una base con todas las anteriores, con perfiles, un pedido, una corrección pendiente, una rechazada y un código de reclamo vigente: ninguna fila existente cambió.
- Resultados finales (2026-12-15): suite e2e completa, 130 suites y 2946 de 2946 pruebas; api, 138 suites y 2053 pruebas unitarias; web, 139 archivos y 2029 pruebas; `build`, `lint`, `format:check` y tipos de la api, sin errores.
- Corridas anteriores con fallos: cuatro pruebas usaban una cuenta sin `clientes.gestionar`, la limpieza de `compra-central` no borraba el historial nuevo (afectó a tres suites) y una prueba web esperaba la cuadrícula anterior de `/perfil`. Ninguno era del código de la aplicación.

No se comprobaron las pantallas visualmente ni en un navegador real.

### 8.12 Estado del retiro, los avisos, el contacto cambiado y la reautenticación reforzada (D176 y D179 a D182)

Implementado y probado en una base desechable. La migración `20270121120000_retiro_avisos_y_segunda_aprobacion` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. Después de aplicarla hay que ejecutar `npm run db:roles`, porque cambian las funciones de los roles de la api y de plataforma, y antes hay que cumplir D162.

> **Precisado por D183 a D185 (sección 8.13).** Las esperas de 5 minutos, 30 minutos, 2 horas y 12 horas ya no existen: se configuran. El primer vínculo con pedidos también envía aviso y cada aviso tiene un identificador estable.

#### Segunda persona siempre que el perfil tenga pedidos (D176)

| Situación | Perfil sin pedidos | Perfil con pedidos |
|---|---|---|
| Primer vínculo, contacto sin cambios | Automático con el código | Soporte y otra persona |
| Primer vínculo, el contacto cambió alguna vez (D181) | Una persona del soporte | Soporte y otra persona |
| Revinculación (D175) | Una persona del soporte | Soporte y otra persona |
| Separación solicitada (D177) | Una persona del soporte | Soporte y otra persona |

Se comprueba al decidir, no al reclamar: un pedido que llega entretanto también la exige. Los triggers `revisiones_reclamo_operador_alta` y `clientes_vinculo` rechazan el cambio aunque alguien evite la api.

#### Retiro (D179)

- `POST /api/ventas/compra/perfil/separacion/retirar` con `{ contrasena, reautenticacion? }`, solo con la sesión de la cuenta que la pidió. En la web, desde la tarjeta de `/perfil`.
- Vale sin confirmar, confirmada o a la espera de la segunda aprobación. Invalida el código, y la corrección que esperaba queda `retirada` y no se puede aprobar.
- `solicitudes_separacion_perfil` guarda `retirada_en` y `retirada_por`. La cuenta puede pedir otra después.
- Si la separación ya se ejecutó, responde 409 y la base también lo impide. Si el retiro y la aprobación coinciden, solo una vale.

#### Avisos (D180)

- `avisos_correccion_vinculo` es una cola escrita en la misma transacción que ejecuta la corrección, con un aviso por cuenta: `perfil_separado` y `perfil_recibido`. Una propuesta pendiente, rechazada o retirada no crea avisos.
- La api la procesa cada minuto (`AvisosVinculoService`). Lee el correo al enviar y solo usa el de acceso verificado. Con `AVISOS_VINCULO=desactivados` no se programa (lo usan las e2e).
- Un fallo se reintenta según las esperas configuradas (sección 8.13). Al agotarlos queda `no_entregado` y el soporte puede reenviarlo (D188, sección 8.14). Sin correo verificado espera, sin gastar intentos (D192, sección 8.15).
- Guarda estado, número de intentos, tipo de fallo y fechas. No guarda el correo, el texto, códigos ni enlaces. El soporte ve el estado en el detalle de la corrección, sin el destinatario.
- El texto no incluye nombres, otras cuentas, pedidos ni enlaces. Un fallo nunca deshace ni repite la corrección.

#### Contacto cambiado (D181)

- Cuenta cualquier fila de `cambios_correo_contacto`, también agregar un correo a un perfil que no lo tenía o volver al original.
- El código sigue sirviendo como prueba, pero el caso pasa al soporte. Un cambio durante el reclamo invalida el código y las pruebas anteriores (D178).
- El soporte ve tipo de autor, fecha y correos enmascarados. Si no hay una resolución segura, el vínculo se conserva y el caso sigue pendiente.

#### Reautenticación (D182)

- Pedir y retirar exigen la contraseña y, si la cuenta tiene TOTP confirmado o una passkey, un factor vigente: ese TOTP, esa passkey o un código de recuperación. Pedir exige además el código al correo de acceso para confirmar.
- `factor_verificado` registra si se presentó. La base no admite una solicitud sin factor de una cuenta que lo tiene.
- Las cuentas de cliente sin MFA siguen con contraseña y código: D182 no las obliga a activarlo.

#### Datos que toca la migración

Es aditiva: no cambia vínculos, pedidos, contactos ni solicitudes, y no crea avisos de correcciones anteriores. Una solicitud anterior queda con `factor_verificado` en falso y sigue siendo válida. Una revisión o corrección de una sola persona ya ejecutada no se revisa de nuevo.

#### Interpretaciones (revisar si no son las esperadas)

- D176 alcanza al reclamo automático: quien demuestra control del contacto de un perfil **con pedidos** ya no lo recibe en el momento; espera a dos personas del soporte. El automático queda solo para perfiles sin pedidos y con el contacto sin cambios;
- *confirmada por D183:* retirar no pide el código al correo, porque el vínculo no cambia;
- los avisos cubren separar y revincular, como dice D180; *desde D184 también el primer vínculo de un perfil con pedidos*;
- *reemplazada (sección 8.13):* las esperas eran valores técnicos fijos en el código.

#### Bloqueado

- **Retención** de solicitudes, evidencia y auditoría, incluidos los avisos: sin plazo y sin purga. Es una tarea operativa, por finalidad y con revisión jurídica, y bloquea producción.
- **Proveedor de correo:** sin canal, los avisos fallan y terminan en `no_entregado`; no se reenvían solos después.
- **Personas del soporte:** hacen falta al menos dos. Con una sola, ningún perfil con pedidos se puede vincular, separar ni revincular.
- Siguen los bloqueos de la sección 8.11: revincular sin prueba vigente y separar sin confirmación.

#### Límites

- Si la api se detiene entre enviar un aviso y marcarlo, el correo puede llegar dos veces; la corrección no se repite (aceptado por D185).
- El historial del contacto empieza con la migración `20270120120000_revinculacion_y_contacto_perfil`. `correo_contacto` nace en la `20270117120000_reclamo_perfiles_clientes`: si un entorno las aplica en momentos distintos, los cambios intermedios no quedan registrados.
- No hay reenvío manual de un aviso ni reversión de la migración.

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo ni una base real.

- E2E en `test/soporte-reclamos.e2e-spec.ts` (69 pruebas) y `test/compra-central.e2e-spec.ts`: segunda persona en el primer vínculo y en la revinculación con pedidos, retiro en cada estado y después de ejecutar, reautenticación con y sin MFA, avisos a las dos cuentas, fallo, reintento y agotamiento, contacto cambiado antes y durante un reclamo, y aislamiento por empresa.
- Migración aplicada aparte sobre una base con todas las anteriores, con perfiles, pedidos, una solicitud sin confirmar, una corrección a la espera, una ejecutada y un cambio de contacto: las 152 filas se conservaron, sin otra diferencia que las tres columnas nuevas, y no se crearon avisos. Sobre esos datos, lo pendiente se pudo retirar y lo ejecutado no.
- Resultados finales (2026-12-15): suite e2e completa, 130 suites y 2966 de 2966 pruebas; api, 140 suites y 2072 pruebas unitarias; web, 139 archivos y 2033 pruebas; `build`, `lint`, `format:check` y tipos de la api con sus pruebas, sin errores.
- Corridas anteriores con fallos: tres funciones de trigger nuevas se podían ejecutar con el rol público, y se corrigió en la migración. Los demás fallos eran expectativas anteriores a D176 y D180 y dos pruebas nuevas que chocaban con la demora de un segundo entre intentos.

No se comprobaron las pantallas visualmente ni en un navegador real, ni el factor con una passkey real.

### 8.13 Estado del retiro, el aviso del primer vínculo y la entrega de avisos (D183 a D185)

Implementado y probado en una base desechable. La migración `20270122120000_avisos_primer_vinculo` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. Antes de aplicarla hay que cumplir D162 y después ejecutar `npm run db:roles`, porque agrega una función del rol de plataforma.

> **Reemplazado en parte por D186 a D188 (sección 8.14).** Ya no valen los cinco intentos de D80, los límites de 60 a 900 segundos, las cuatro esperas como máximo ni la falta de reenvío manual. La clave de idempotencia es la de cada generación.

#### Retiro (D183)

El código ya cumplía la decisión; se añadieron pruebas. Retirar exige la sesión de la cuenta solicitante, la contraseña y, con MFA, un factor. No pide ni envía un código. Solo cambian `retirada_en` y `retirada_por`: el perfil, el vínculo y los pedidos quedan iguales. Una corrección que esperaba aprobación queda `retirada`; una ejecutada responde 409.

#### Aviso del primer vínculo (D184)

- `aprobar_reclamo_operador` vincula y crea el aviso en la misma transacción. Solo ocurre con la segunda aprobación de D176, aunque el perfil nunca haya tenido cuenta.
- El aviso es uno por caso, de tipo `perfil_recibido`, y apunta al reclamo en `avisos_correccion_vinculo.reclamo_id`. Un aviso nace de una corrección o de un reclamo, nunca de ambos.
- Lo recibe el correo de acceso verificado de la cuenta, nunca el correo de contacto del perfil. El texto no nombra pedidos, personas ni enlaces.
- Agotados los intentos, queda `no_entregado` y el vínculo se conserva. *Desde D192, sin correo verificado espera en la cola.* El soporte ve el estado en el detalle del caso.
- El primer vínculo de un perfil **sin** pedidos no envía aviso.

#### Entrega al menos una vez (D185)

- `identificador` es un UUID que nace con el aviso y no cambia. Cada intento lo envía como `claveIdempotencia` en `MensajeTransaccional`. No deriva de datos de la persona.
- **Todavía no hay proveedor de correo.** El adaptador que se elija debe pasar esa clave si el proveedor la admite. El buzón local no descarta repetidos.
- Si el proveedor no la admite, o la recuerda menos tiempo del que duran los reintentos, el correo puede llegar dos veces. El contenido es el mismo y no pide ninguna acción.
- Reintentar solo toca la fila del aviso. Ningún intento vuelve a ejecutar el vínculo ni la corrección.

#### Intentos y esperas (D80, D142)

- El máximo es el de D80: cinco intentos (`FALLOS_POR_CUENTA`). Si la api se detiene en el último, el aviso se cierra como `no_entregado` sin enviar otro.
- Las esperas se configuran en `AVISOS_VINCULO_ESPERAS_SEGUNDOS`: de una a cuatro, separadas por comas, sin disminuir. Si hay menos de cuatro, se repite la última.
- Cada espera va de 60 segundos, el intervalo con que se revisa la cola, a 900, la ventana de 15 minutos de D80. Un valor fuera de esos límites impide arrancar la api.
- **No hay valor por omisión.** Sin la variable, la api lo registra al arrancar y los avisos quedan pendientes, sin perderse. Los valores de las e2e no son una recomendación.

#### Datos que toca la migración

Es aditiva: agrega `identificador` y `reclamo_id`, hace opcional `correccion_id` y reemplaza tres funciones. Los avisos existentes conservan su estado y reciben un identificador. No crea avisos de vínculos anteriores.

#### Pendiente y bloqueado

- **Calibración** de las esperas con métricas reales (D142).
- **Retención** de solicitudes, evidencias y auditoría, incluidos los avisos: sin plazo y sin purga. Requiere revisión jurídica por finalidad y bloquea producción.
- **Proveedor de correo** y, con él, la comprobación real de la idempotencia.
- Los demás bloqueos de la sección 8.12.

#### Límites

- Con cuatro esperas de 15 minutos como máximo, una caída del correo de más de una hora puede agotar los intentos. No hay reenvío manual.
- Un aviso cerrado tras un corte en el último intento queda `no_entregado`, aunque el correo pudo haber salido.
- No hay reversión de la migración.

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo ni una base real.

- E2E nuevas: en `test/soporte-reclamos.e2e-spec.ts`, retiro sin código adicional y sin cambiar el vínculo, aviso del primer vínculo solo después de la segunda aprobación y solo a la cuenta que lo recibe, rechazo y perfil sin pedidos sin aviso, correo sin verificar, fallo y reintento, duplicado por un corte con la misma clave y sin repetir el vínculo, cierre al agotar los intentos, esperas configuradas y aislamiento por empresa; y, en `test/aislamiento-restricciones.e2e-spec.ts`, la llave foránea nueva.
- Migración aplicada aparte sobre una base con todas las anteriores, con un aviso pendiente y otro enviado: las 154 filas se conservaron, sin otra diferencia que las dos columnas nuevas. El aviso pendiente se pudo cerrar y el enviado siguió inmutable.
- Resultados finales (2026-12-15): suite e2e completa, 130 suites y 2975 de 2975 pruebas; api, 141 suites y 2090 pruebas unitarias; web, 139 archivos y 2034 pruebas; `build`, `lint`, `format:check` y tipos de la api con sus pruebas, sin errores.
- Corridas anteriores con fallos: la prueba nueva de la llave foránea usaba un caso incompleto, que la base rechazó como debía, y una prueba unitaria no cumplía `lint`. Ninguno era del código de la aplicación.

No se comprobaron las pantallas visualmente ni en un navegador real, ni la entrega con un proveedor de correo real.

### 8.14 Estado de los reintentos y el reenvío de avisos (D186 a D188)

Implementado y probado en una base desechable. La migración `20270123120000_reenvio_avisos_vinculo` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. Antes de aplicarla hay que cumplir D162 y después ejecutar `npm run db:roles`, porque agrega dos funciones del rol de plataforma.

> **Reemplazado en parte por D189 a D193 (sección 8.15).** Ya no valen las diez esperas, el tope de 86400 segundos, la variación sobre `Retry-After`, el permiso de revisar casos para reenviar, el cierre inmediato sin correo verificado ni la falta de máximo de reenvíos.

#### Dos políticas separadas (D186)

Los reintentos del correo ya no usan ninguna constante ni contador de `limites-cuentas`. Los fallos de una persona al verificarse no gastan intentos de un aviso, y los fallos del correo no bloquean a nadie.

#### Calendario (D187)

| Intento | Espera mínima después de un fallo |
|---|---|
| 1 | 60 segundos |
| 2 | 300 segundos (5 minutos) |
| 3 | 900 segundos (15 minutos) |
| 4 | 3600 segundos (1 hora) |
| 5 | 21600 segundos (6 horas) |
| 6 | Ninguna: el aviso queda `no_entregado` |

- El número de intentos sale del calendario: el primero y uno por cada espera.
- La variación aleatoria solo alarga la espera, hasta un 20 %. Se aplica también sobre `Retry-After`, así que nunca se reintenta antes de lo que pide el proveedor. El 20 % es un valor técnico de la implementación, no parte de la decisión.
- `ErrorCorreoTransaccional.reintentarEnSegundos` lleva el `Retry-After` hasta el trabajador. `segundosDeRetryAfter` lee el encabezado en segundos o como fecha, para el adaptador futuro. Se ignora un valor inválido o de más de un año.
- `AVISOS_VINCULO_ESPERAS_SEGUNDOS` admite de una a diez esperas enteras, sin disminuir, de 60 a 86400 segundos. Son topes técnicos contra errores de escritura. Un valor inválido impide arrancar la api.

#### Bloqueos operativos

Los avisos quedan pendientes, sin gastar intentos, en dos casos: `sin_calendario` (falta la variable) y `sin_canal` (falta `CORREO_CUENTAS_CANAL`). La api lo registra al arrancar y el detalle del caso o de la corrección lo muestra en el panel de soporte (`bloqueoAvisos`).

#### Reenvío por el soporte (D188)

- `avisos_correccion_vinculo.identificador` sigue siendo la identidad del aviso. `generacion` empieza en 1 y la clave de idempotencia es `identificador:generacion`: no cambia entre los reintentos de una generación y es otra en la siguiente.
- `POST /api/plataforma/avisos-vinculo/:id/reenvio` recibe la generación vista y un motivo de 10 a 500 caracteres. Exige `plataforma.reclamos.revisar` y reautenticación reciente. Responde 409 si el aviso no está `no_entregado` o si la generación cambió, de modo que dos reenvíos simultáneos abren una sola.
- `reenvios_aviso_vinculo` guarda operador, fecha, motivo, generación y el resultado de la generación anterior (intentos, fallo y cuándo se cerró). El resultado de la última está en el aviso. Es inmutable y la api no puede leerla ni escribirla.
- La función `reenviar_aviso_operador` solo toca el aviso, su auditoría y la reautenticación de la sesión. Un trigger impide reabrir un aviso sin su reenvío registrado. El perfil, la cuenta, el vínculo, los pedidos y las decisiones no cambian.
- Un intento tardío de una generación anterior no modifica la nueva.
- El texto del correo es el mismo en cada envío, sin nombres, pedidos, enlaces ni acciones que pedir: recibirlo más de una vez no tiene efecto.

#### Interpretaciones resueltas por D189 a D193

- Se reutiliza el permiso de revisar casos; no hay uno propio para reenviar.
- También se puede reenviar un aviso cerrado por falta de correo verificado. El correo se vuelve a leer al enviar; si sigue sin verificar, se cierra otra vez.
- No hay máximo de reenvíos por aviso.

#### Datos que toca la migración

Es aditiva: agrega `generacion` (1 en los avisos existentes), un índice único, la tabla de reenvíos y dos funciones, y reemplaza dos funciones de trigger. Conserva las dos consultas anteriores del panel, que la api nueva ya no usa, para no romper la versión previa durante un despliegue; se retiran en una contracción posterior.

#### Pendiente y bloqueado

- **Calibración** del calendario con métricas reales (D142, D187).
- **Retención** de solicitudes, evidencias y auditoría, incluidos los avisos y sus reenvíos: sin plazo y sin purga. Requiere revisión jurídica por finalidad y bloquea producción.
- **Proveedor de correo.** No hay ninguno configurado. Ni la idempotencia ni `Retry-After` se han comprobado contra uno real.
- Designar al menos dos personas del soporte, y los demás bloqueos de la sección 8.12.

#### Límites

- Un aviso `no_entregado` pudo haber salido, si la api se detuvo antes de marcarlo. Como un reenvío usa otra clave, el proveedor no lo descarta y la persona puede recibirlo otra vez.
- Si la api se detiene en el último intento, el aviso se cierra al vencer la última espera, no de inmediato.
- No hay una lista global de avisos sin entregar: se ven en el detalle de cada caso o corrección.
- No hay reversión de la migración.

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo ni una base real.

- E2E nuevas en `test/soporte-reclamos.e2e-spec.ts`: calendario con variación, `Retry-After`, contadores de D80 separados, aviso conservado al agotar los intentos, reenvío auditado y repetido, misma clave dentro de una generación y otra en la siguiente, permiso, reautenticación y generación vigente, dos reenvíos simultáneos, intento tardío de una generación anterior, bloqueo por canal, inmutabilidad y perfil, cuenta, pedidos y decisiones sin cambios. En `test/aislamiento-restricciones.e2e-spec.ts`, la llave foránea nueva.
- El bloqueo por falta de calendario se probó en el trabajador y en el servicio del panel por separado, no con la api completa arrancada sin la variable.
- Migración aplicada aparte sobre una base con todas las anteriores, con un aviso pendiente y otro enviado: las 154 filas se conservaron, sin otra diferencia que la columna `generacion`.
- Resultados finales (2026-12-15): suite e2e completa, 130 suites y 2985 de 2985 pruebas; api, 142 suites y 2122 pruebas unitarias; web, 139 archivos y 2039 pruebas; `build`, `lint`, `format:check` y tipos de la api con sus pruebas, sin errores.
- Corridas anteriores con fallos: expectativas de prueba sin los campos nuevos; tiempos agotados por la lentitud del disco, que desaparecieron al desactivar `fsync` en la base desechable (así se obtuvo el resultado final); y un fallo intermitente de la prueba del calendario por redondeo de milisegundos, corregido en la prueba.

No se comprobaron las pantallas visualmente ni en un navegador real, ni la entrega con un proveedor de correo real.

### 8.15 Estado de los límites del calendario y del reenvío (D189 a D193)

Implementado y probado en una base desechable. La migración `20270124120000_limites_reenvio_avisos` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. Antes de aplicarla hay que cumplir D162 y después ejecutar `npm run db:roles`, porque agrega una función del rol de plataforma.

> **Precisado por D194 a D198 (secciones 8.16 y 8.17).** Esta sección describe el código de D189 a D193. La sección 8.17 agrega la auditoría de los rechazos, la revisión operativa y el plazo guardado.

#### Calendario y variación (D189, D193)

- `AVISOS_VINCULO_ESPERAS_SEGUNDOS` admite de una a cinco esperas enteras, sin disminuir, entre 60 y 21600 segundos: el menor y el mayor valor de D187. Fuera de eso la api no arranca. La secuencia inicial sigue siendo `60,300,900,3600,21600`.
- La espera es la mayor entre la configurada, alargada al azar hasta un 20 %, y `Retry-After`. `Retry-After` no se alarga. Puede superar las 6 horas si el proveedor lo pide; entonces se ignoraba si pasaba de un año (*corregido, sección 8.17*).

#### Permiso (D190)

- `POST /api/plataforma/avisos-vinculo/:id/reenvio` exige `plataforma.avisos_vinculo.reenviar`. Lo comprueban en cada solicitud el guard y la función de la base, además de la sesión con MFA y la reautenticación reciente.
- Es una función del soporte central, así que tampoco se combina con permisos de empresas (D170).
- **La migración no lo concede a nadie.** Quien hoy puede revisar casos deja de poder reenviar hasta recibirlo con `operadores:aprovisionar`, con la precaución de la sección 8.16. Para ver los avisos en el panel hace falta además `plataforma.reclamos.ver`.

#### Límites del reenvío (D191)

- Se cuentan los reenvíos aceptados de cada aviso, de cualquier operador: tres en 24 horas móviles y 15 minutos desde el último. Al superarlos responde 429 y el panel muestra desde cuándo se puede (`reenvioDisponibleEn`).
- La función bloquea la fila del aviso antes de contar, de modo que dos operadores simultáneos no los exceden.
- `reenvios_aviso_vinculo` guarda quién y cuándo pidió cada reenvío aceptado. Una solicitud rechazada no abre una generación, no cuenta y no se guarda como reenvío (*desde D197 se audita aparte, sección 8.17*).

#### Destinatario (D192)

- El correo se lee de la cuenta al enviar. La ruta no acepta una dirección: un campo adicional responde 400.
- Un aviso pendiente sin correo verificado sigue pendiente y no gasta intentos. Se envía solo cuando la persona verifica uno.
- Un aviso `no_entregado` conserva su estado. Reenviarlo responde 409, sin gastar un reenvío, hasta que haya un correo verificado.
- El panel muestra el bloqueo (`destinatarioVerificado`), sin el correo ni la cuenta.

#### Sin cambios

La identidad del aviso, una clave de idempotencia por generación (D185, D188) y los avisos pendientes si falta el calendario o el proveedor siguen como en la sección 8.14. Ningún reintento ni reenvío toca el perfil, la cuenta, el vínculo ni los pedidos.

#### Datos que toca la migración

Es aditiva y no cambia filas: amplía el `CHECK` de permisos de operador, agrega otro que separa el permiso nuevo de los de empresas, crea tres funciones y reemplaza `reenviar_aviso_operador`. La api anterior no puede reenviar después de aplicarla, porque exige el permiso nuevo. No hay reversión.

#### Pendiente y bloqueado

- **Retención** de solicitudes, evidencias y auditoría, incluidos los avisos y sus reenvíos: sin plazo y sin purga. Requiere revisión jurídica por finalidad y bloquea producción.
- **Proveedor de correo.** No hay ninguno; ni la idempotencia ni `Retry-After` se han comprobado contra uno real.
- **Calibración** del calendario con métricas (D142, D187).
- Designar al menos dos personas del soporte y decidir quién recibe el permiso de reenviar, y los demás bloqueos de la sección 8.12.

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con `fsync` desactivado por la lentitud del disco, datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo ni una base real.

- Unitarias: calendario válido e inválido, máximo de cinco esperas, variación de hasta 20 % y `Retry-After`.
- E2E en `test/soporte-reclamos.e2e-spec.ts`: permiso propio y su separación, espera mínima de 15 minutos, tres reenvíos en 24 horas con dos operadores simultáneos, ventana móvil, correo sin verificar en la cola y al reenviar, dirección enviada por el operador rechazada, y perfil, cuenta, pedidos y decisiones sin cambios.
- Los intervalos de D191 se probaron atrasando las fechas en la base, no esperando el tiempo real.
- Migración aplicada aparte sobre una base con todas las anteriores: las 154 filas quedaron idénticas.
- Resultados finales (2026-12-15): suite e2e completa, 130 suites y 2989 de 2989 pruebas; api, 142 suites y 2125 pruebas unitarias; web, 139 archivos y 2041 pruebas; `build`, `lint`, `format:check` y tipos de la api con sus pruebas, sin errores.

No se comprobaron las pantallas visualmente ni en un navegador real, ni la entrega con un proveedor de correo real.

### 8.16 Estado de los reenvíos rechazados, el permiso y `Retry-After` (D194 a D196)

> **Historial, salvo el procedimiento para asignar permisos, que sigue vigente.** D197 y D198 resolvieron lo que faltaba definir, excepto la retención, y la sección 8.17 corrigió las diferencias que se describen aquí.

Decisiones registradas solo en la documentación: no cambiaron el código, el esquema ni la configuración. El estado sale de revisar el código, sin ejecutar pruebas nuevas.

| Decisión | Ya lo cumple el código | Falta implementar |
|---|---|---|
| D194 | Un rechazo no abre una generación, no cuenta para D191 y no se registra como reenvío aceptado | La auditoría limitada de los rechazos relevantes para seguridad |
| D195 | Permiso propio, incompatible con los de empresas en el catálogo y en la base; MFA, reautenticación y límites en cada solicitud; ninguna migración lo concede | Nada |
| D196 | `Retry-After` se respeta si es mayor que la espera local, aunque supere las 6 horas de D189 | El máximo, el estado para revisión operativa y los dos casos siguientes |

#### Diferencias entre el código y D196

- **Más de un año.** El código ignora un `Retry-After` mayor que 31536000 segundos y usa la espera local, es decir, reintenta antes de lo pedido. Ese tope es un valor técnico de la implementación, **no un máximo aprobado**.
- **Último intento automático.** Si el último intento falla con `Retry-After`, el aviso pasa a `no_entregado` sin guardar ese plazo. Un reenvío manual podría salir antes de que venza. Falta confirmar si D196 también obliga al reenvío manual.

#### Pendiente de definir

- El máximo de `Retry-After` para reintentos automáticos: sin valor aprobado (sección 7.3).
- Qué rechazos son relevantes para seguridad. Recomendación, no decisión: falta de permiso, reautenticación ausente o vencida y límite de D191 alcanzado.
- El motivo que se registra. Recomendación, no decisión: un código fijo del rechazo, no el texto que escribió el operador, que podría contener datos personales.
- El tope de registros. Recomendación, no decisión: agrupar los rechazos iguales del mismo operador y aviso en un periodo, con un contador.
- La retención de esa auditoría, con revisión jurídica. No hay ningún plazo propuesto.

#### Procedimiento: asignar permisos a un operador

Es una precaución operativa, no una decisión de producto. `operadores:aprovisionar -- permisos` **reemplaza la lista completa**: un permiso omitido se retira de inmediato. El comando no muestra la lista anterior ni pide confirmación, y no queda historial de cambios.

1. Consultar y anotar los permisos actuales de `operadores_plataforma.permisos` para ese correo, en modo de solo lectura. El propio operador también ve los suyos en la respuesta de `GET /api/plataforma/sesion`.
2. Escribir la lista nueva: los permisos actuales que sigue necesitando más, únicamente, el nuevo autorizado.
3. Comparar las dos listas. La única diferencia debe ser el permiso autorizado. Si falta o sobra otro, detenerse.
4. Comprobar que no se mezclan permisos del soporte con los de empresas. Si el operador administra empresas, hace falta otro operador para el soporte (D170, D195).
5. Ejecutar el comando con la lista completa y contrastar los permisos que muestra al terminar con la lista preparada.

### 8.17 Estado del plazo del proveedor y de la auditoría de rechazos (D197 y D198)

Implementado y probado en una base desechable. La migración `20270125120000_plazo_proveedor_y_rechazos_reenvio` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. D195 y los permisos de los operadores no cambian.

> **Precisado por D199 a D202 (sección 8.18).** Ya no valen el plazo guardado solo por aviso, la falta de un listado general, la falta de un recuento de los rechazos omitidos ni el reintento automático después de perder la respuesta del proveedor.

#### Plazo del proveedor (D198)

- `segundosDeRetryAfter` acepta segundos y los tres formatos de fecha HTTP, en GMT. Un valor inválido (negativo, decimal, con otra zona o con una fecha inexistente) se descarta y rige el calendario local.
- Un número demasiado grande ya no se ignora ni desborda la base: se guarda como 250000000000 segundos, unos 7900 años. Es el límite técnico de representación, no un máximo de negocio.
- El plazo se guarda en `avisos_correccion_vinculo.no_reintentar_antes_de` con cada fallo, también en el último intento y cuando la respuesta llega tarde, de un intento o una generación anterior. Un trigger impide acortarlo.
- El trabajador no toma un aviso antes de esa fecha, y el trigger lo rechaza aunque otro proceso lo intente. `reenviar_aviso_operador` la comprueba con la fila del aviso bloqueada: responde 409 con `impedimento: "plazo_proveedor"`, sin gastar un reenvío.
- Hasta 24 horas exactas se programa solo. La espera es la mayor entre la local de D189, con su variación, y el plazo, que no lleva variación.

#### Revisión operativa (D198)

- Con más de 24 horas el aviso sigue `pendiente` y queda marcado en `revision_desde`, también si era el último intento. El trabajador ya no lo toma ni lo cierra.
- **Interpretación:** al vencer el plazo no se envía solo. Sale de revisión con un reenvío manual, que exige lo mismo que cualquier otro: permiso, reautenticación, motivo, correo verificado y límites de D191. Si el proveedor confirma tarde un envío anterior, queda `enviado`.
- El panel muestra «En revisión», hasta cuándo pidió esperar el proveedor (`plazoProveedorEn`, `enRevision`) y oculta el botón hasta entonces. No hay un listado general de avisos en revisión ni una alerta: se ven en el detalle de cada caso o corrección.

#### Auditoría de rechazos (D194, D197)

- `rechazos_reenvio_aviso` guarda operador, número de aviso, código y fecha. Es inmutable, y ni la api de las empresas ni el rol de plataforma pueden leerla: no hay ruta ni pantalla.
- Códigos: `sin_permiso`, `sin_reautenticacion`, `aviso_inexistente`, `estado_no_admitido`, `sin_correo_verificado`, `plazo_proveedor` y `limite_reenvios`. No se registran los errores de formato (400) ni las solicitudes sin una sesión válida con MFA. La lista es una interpretación de «relevantes para seguridad».
- El rechazo por falta de permiso lo decide el guard, que pide a la base registrarlo. Si ese registro falla, la respuesta sigue siendo 403 y queda una advertencia sin datos en el log.
- **Topes técnicos, no valores aprobados:** un registro por operador, aviso y código cada 15 minutos, y 20 por operador y código en 24 horas móviles. Se cuentan con la fila del operador bloqueada. Un rechazo por encima del tope se responde igual, pero no se registra.
- D191 cuenta solo `reenvios_aviso_vinculo`, así que un rechazo no gasta la cuota.

#### Datos que toca la migración

Agrega dos columnas vacías, una tabla, un tipo, dos `CHECK` (uno reemplaza al de `reenvios_aviso_vinculo` y admite cero intentos anteriores) y tres funciones, y reemplaza otras tres sin cambiar su firma. No cambia filas. Conserva las firmas que usa la api anterior, pero no se probó esa combinación, y no conviene dejarla trabajando junto a la nueva: no conoce el plazo ni la revisión. No hay reversión.

#### Despliegue

1. Cumplir D162: comprobar el historial de migraciones del entorno y detenerse si aplicó la versión editada de la primera. Si el entorno tiene datos reales, contar con una copia restaurable y probada (D214).
2. Detener la api anterior y ejecutar `npm run db:deploy`.
3. Ejecutar `npm run db:roles`: hay dos funciones nuevas del rol de plataforma. Sin este paso fallan el detalle de los casos y el registro de los rechazos por falta de permiso.
4. Iniciar la api nueva y publicar la web.
5. Mantener sincronizados los relojes de la api y de la base: una fecha HTTP se convierte con el de la api y se compara con el de la base.

No hay variables nuevas. El permiso de reenviar se concede con el procedimiento de la sección 8.16.

#### Riesgos y pendientes

- **Retención** de los rechazos: sin plazo y sin purga. Requiere revisión jurídica y bloquea producción.
- Si la api o la base caen después de recibir la respuesta del proveedor y antes de guardarla, ese plazo se pierde y rige la espera local ya reservada.
- El plazo es de cada aviso. Si el proveedor limita toda la cuenta, los demás avisos se siguen intentando.
- Los topes pueden omitir rechazos repetidos: la auditoría muestra que ocurrieron, no cuántos.
- **Proveedor de correo.** No hay ninguno y `Retry-After` no se ha comprobado contra uno real.

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con `fsync` y `synchronous_commit` desactivados por la lentitud del disco, datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo ni una base real.

- E2E en `test/soporte-reclamos.e2e-spec.ts`: segundos y fechas HTTP, valores inválidos, 24 horas exactas y un segundo más, más de un año, 400 dígitos, último intento, servicio creado de nuevo, respuestas tardías, reenvío rechazado antes del plazo, dos operadores simultáneos, los siete códigos, columnas sin datos sensibles, cuota de D191 intacta y topes con solicitudes simultáneas.
- El vencimiento de los plazos se probó cambiando las fechas en la base, no esperando el tiempo real.
- Migración aplicada aparte sobre una base con todas las anteriores: las 154 filas conservaron sus valores, con las dos columnas nuevas vacías. La comparación con el esquema de Prisma solo muestra la diferencia de nombre de una llave de `invitaciones_dueno` que ya existía.
- Resultados finales (2026-12-15): suite e2e completa, 130 suites y 3009 de 3009 pruebas; api, 142 suites y 2161 pruebas unitarias; web, 139 archivos y 2044 pruebas; `build`, `lint`, `format:check` y tipos de la api con sus pruebas, sin errores.

No se comprobaron las pantallas visualmente ni en un navegador real.

### 8.18 Estado del contador, el plazo compartido, el resultado incierto y la vista general (D199 a D202)

Implementado y probado en una base desechable, con dobles del proveedor. La migración `20270126120000_resultado_incierto_y_plazo_compartido` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. No se encontró ninguna contradicción con D197 ni D198.

#### Contador de rechazos suprimidos (D199)

- Los topes de la sección 8.17 no cambian. Cuando uno impide registrar un rechazo, `rechazos_reenvio_suprimidos` suma uno, en la misma transacción.
- Hay una fila por motivo, tope (`repetido` por los 15 minutos, `maximo` por los 20 en 24 horas) y día UTC: como máximo 16 filas al día, sin importar cuántas solicitudes lleguen. Solo guarda el motivo, el tope, la ventana y el total. No guarda operador ni aviso.
- Un trigger solo admite sumar de uno en uno e impide borrar. Ni la api de las empresas ni el rol de plataforma pueden leer la tabla: no hay ruta ni pantalla.

#### Plazo compartido del proveedor (D200)

- **Ámbito real hoy:** no hay ningún proveedor configurado. El único canal que entrega es `buzon_local`, en memoria y solo para desarrollo y pruebas, así que su ámbito es la instancia. Qué limita el proveedor real se define al integrarlo.
- Cada adaptador declara su ámbito (`cuenta`, `credencial` o `instancia`) en `CorreoTransaccional.ambito`. La base solo guarda su huella SHA-256, en `plazos_proveedor_correo`.
- La fecha se amplía con una sola sentencia que conserva la mayor, y un trigger impide acortarla o borrarla. El trabajador la lee con un bloqueo compartido antes de tomar un aviso, de cualquier empresa; el trigger de los intentos la vuelve a comprobar, y el reenvío manual también (409, `plazo_proveedor`).
- Hasta 24 horas, los demás avisos siguen pendientes y salen solos al vencer. **Interpretación:** con más de 24 horas, cada aviso al que le toca salir pasa a revisión y después exige un reenvío manual. Un plazo largo puede dejar muchos avisos por reenviar uno a uno.
- Se conserva el plazo propio del aviso (D198): rige el mayor de los dos.

> **Precisado por D203 a D205 (sección 8.19).** Un plazo largo ya no obliga a reenviar uno a uno, un aviso incierto se puede cerrar sin reenviarlo y los demás correos también respetan la pausa.

#### Resultado incierto (D201)

- `intentos_aviso_vinculo` guarda cada intento, y se confirma en la base antes de llamar al proveedor. La clave de idempotencia sigue siendo `identificador:generacion`.
- Solo un `ErrorCorreoTransaccional` del adaptador cuenta como rechazo y vuelve al calendario. Cualquier otro error, como una conexión cortada, deja el resultado incierto.
- Si no se puede guardar la respuesta, se prueba una vez más y después se marca incierto. Si el proceso cae, la revisión siguiente marca incierto el intento sin respuesta cuando vence su reserva, de al menos 60 segundos. **El adaptador real debe cortar sus llamadas antes de 60 segundos.**
- Un aviso incierto no se reintenta ni se cierra solo; lo impide también un trigger. Una respuesta tardía del mismo intento sí lo resuelve.
- **Reconciliación:** el adaptador puede ofrecer `consultar`, que responde `aceptado`, `no_enviado` o `desconocido`. Hoy ningún canal la ofrece y solo se probó con dobles. Se consulta como máximo una vez más que las esperas del calendario, sin enviar ningún correo. `no_enviado` debe ser definitivo: devuelve el aviso al calendario.
- **Reenvío:** el panel explica la incertidumbre. Reenviar exige `aceptaDuplicado: true`; sin él responde 409 con `impedimento: "resultado_incierto"` y el rechazo se audita con ese código. La aceptación queda en `reenvios_aviso_vinculo.acepto_duplicado`. El reenvío abre otra generación, con otra clave, así que el proveedor no puede reconocerlo como duplicado.

#### Vista general (D202)

- `GET /api/plataforma/avisos-vinculo/en-revision`, con `plataforma.reclamos.ver` y MFA; en la web, `/plataforma/avisos-en-revision`. Filtra por motivo y pagina de 20 en 20, del más antiguo al más reciente.
- Muestra la empresa, el motivo, desde cuándo está en revisión, la fecha límite, el último intento, si la cuenta tiene un correo verificado y desde cuándo se puede reenviar. No devuelve correos, cuentas, perfiles ni el identificador del aviso.
- No cambia nada: enlaza al caso o a la corrección, donde está el reenvío, con su propio permiso, reautenticación, motivo y registro. Ningún permiso se concede ni se combina.

#### Datos que toca la migración

Agrega tres tablas, tres tipos, tres valores a tipos existentes y dos columnas con `false` por omisión, reemplaza el `CHECK` de revisión de los avisos, crea funciones y reemplaza otras sin cambiar su firma. No cambia filas. La api anterior conserva las funciones que llama, pero no se probó contra el esquema nuevo y no registra intentos: no debe trabajar junto a la nueva. No hay reversión.

Los intentos anteriores a la migración no tienen registro. Si la api se detiene mientras envía uno, ese aviso se reintenta como antes y puede llegar dos veces.

#### Despliegue

1. Cumplir D162: comprobar el historial de migraciones del entorno y detenerse si aplicó la versión editada de la primera. Si el entorno tiene datos reales, contar con una copia restaurable y probada (D214).
2. Detener la api anterior de forma ordenada, para que termine los envíos en curso, y ejecutar `npm run db:deploy`.
3. Ejecutar `npm run db:roles`: hay dos funciones nuevas para el rol de la api y tres para el de plataforma. Sin este paso no salen avisos y fallan los detalles del soporte, la vista general y el reenvío.
4. Iniciar la api nueva y publicar la web.
5. Mantener sincronizados los relojes de la api y de la base.

No hay variables nuevas. El permiso de reenviar se concede con el procedimiento de la sección 8.16.

#### Riesgos y pendientes

- **Retención** de los rechazos, el contador y los intentos: sin plazo y sin purga. Requiere revisión jurídica y bloquea producción.
- **Proveedor real.** No se han comprobado su ámbito, su idempotencia, su `Retry-After` ni si permite consultar un envío.
- **Sin decidir:** un aviso incierto que sí llegó sigue en revisión hasta que se reenvíe, porque no hay una acción para cerrarlo sin enviar.
- Los demás correos (invitaciones, restablecimientos y códigos) usan el mismo proveedor, pero ni registran ni respetan el plazo compartido.
- Un envío que ya había salido cuando llega el plazo no se puede detener.
- No hay alertas: el soporte tiene que abrir la vista general.

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con `fsync` y `synchronous_commit` desactivados, datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo, una base real ni un servicio de correo.

- Contador (`test/rechazos-reenvio-aviso.e2e-spec.ts`): la lógica está en SQL, así que se prueba la función aislada en transacciones revertidas: los dos topes, 520 rechazos en una sola fila, cambio de día, columnas y solo crecimiento. En `test/soporte-reclamos.e2e-spec.ts`, con solicitudes simultáneas.
- Plazo compartido: otros avisos, servicio creado de nuevo, reenvío manual, más de 24 horas, 20 actualizaciones concurrentes desde dos empresas, envío que espera a una actualización en curso y otro ámbito que no lo hereda.
- Resultado incierto: corte después de la respuesta del proveedor, con y sin poder registrar la incertidumbre, sin otro correo; intento visible en la base durante la llamada; respuesta tardía; consulta con resultado aceptado, no enviado, desconocido y con `Retry-After`; y reenvío con y sin aceptación. Las caídas se simularon haciendo fallar la escritura, sin matar el proceso, y los vencimientos, cambiando fechas.
- Vista general: filtro, paginación, permisos, MFA, origen y ausencia de datos sensibles.
- Migración aplicada aparte sobre una base con todas las anteriores y avisos en cada estado: las 154 filas conservaron sus valores, con las dos columnas nuevas en `false`. La comparación con el esquema de Prisma solo muestra la diferencia de nombre de una llave de `invitaciones_dueno` que ya existía.
- Resultados finales (2026-12-16): suite e2e completa, 131 suites y 3031 de 3031 pruebas; api, 142 suites y 2177 pruebas unitarias; web, 139 archivos y 2047 pruebas; `build`, `lint`, `format:check` y tipos de la api con sus pruebas, sin errores.
- Dos pruebas ajenas a este cambio fallaron de forma intermitente y pasaron al repetirlas. `cifrado-secretos.spec.ts` falló en 2 de 25 repeticiones: altera el último carácter en base64, que a veces decodifica a los mismos bytes. `FlujoPedidoCliente.test.tsx` falló una vez por tiempo de espera. No se corrigieron.

No se comprobaron las pantallas visualmente ni en un navegador real.

### 8.19 Estado del cierre, la reanudación conjunta y la pausa de todos los correos (D203 a D205)

Implementado y probado en una base desechable, con dobles del proveedor. La migración `20270127120000_cierre_y_reanudacion_avisos` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. No se encontró ninguna contradicción con D197 a D202.

> **Precisado por D206 a D209 (sección 8.20):** permiso propio para cerrar, `Retry-After` en las respuestas de la pausa y auditoría de las acciones rechazadas.

#### Cierre sin reenvío (D203)

- `POST /api/plataforma/avisos-vinculo/:id/cierre`, con `generacion`, `resultado` y `motivo`. El aviso pasa a `cerrado`, un estado final: no se reintenta, no se reenvía y una respuesta tardía ya no lo cambia.
- `entrega_no_confirmada` no consulta nada. El panel dice «Cerrado sin reenvío; entrega no confirmada».
- `entrega_confirmada` hace que la api le pregunte al proveedor en ese momento por ese envío. Solo sirve la respuesta `entregado`: `aceptado` significa que recibió el mensaje, no que llegó. Sin ella responde 409 con `impedimento: "sin_evidencia"` y el aviso no cambia. No se admite evidencia escrita a mano ni un identificador sin comprobar.
- **Ningún canal actual puede consultar**, así que hoy solo se puede cerrar sin confirmar. El panel no ofrece la otra opción.
- `cierres_aviso_vinculo` guarda aviso, generación, intento, resultado, tipo y fecha de la evidencia, motivo, operador y fecha. Es inmutable, con RLS y sin acceso para la api de las empresas.
- Exige `plataforma.avisos_vinculo.cerrar` (D206; al principio usaba el permiso de reenviar), MFA, reautenticación reciente y la generación vigente.

#### Reanudación conjunta (D204)

- `GET /api/plataforma/cola-correo` (con `plataforma.reclamos.ver`) muestra cada ámbito detenido: tipo, plazo, avisos, cuántos se pueden reanudar y la última reanudación. No muestra la huella ni datos de empresas. En la web está en `/plataforma/avisos-en-revision`.
- `POST /api/plataforma/cola-correo/:id/reanudacion` exige el permiso nuevo `plataforma.cola_correo.reanudar`, MFA, reautenticación y motivo. El catálogo no tenía ninguno adecuado: el de reenviar autoriza un aviso, no una cola de todas las empresas. Ninguna migración lo concede, y un `CHECK` impide combinarlo con los de empresas.
- Con el plazo vigente responde 409 (`plazo_proveedor`), sin dejarla programada. Los avisos inciertos no se incluyen, ni los que tengan un plazo propio vigente.
- Los avisos vuelven a la cola; nada se envía en esa operación. Si un aviso ya había gastado intentos, abre otra generación con su clave, porque el proveedor había rechazado la anterior. No cuenta como reenvío manual de D191.
- **Salida gradual:** `AVISOS_VINCULO_POR_MINUTO` limita cuántos avisos empiezan por minuto en cada ámbito, sumando todas las empresas y todos los procesos. Sin valor son 20; un valor fuera de 1 a 1000 impide arrancar. Cada vuelta reparte por turnos entre las empresas. El límite vale siempre, no solo después de reanudar.
- `reanudaciones_cola_correo` guarda ámbito, motivo, operador, fecha y número de avisos, y es inmutable.
- Los avisos que ya estaban en revisión sin ningún intento registrado no tienen ámbito conocido: se resuelven uno a uno.

#### Pausa de todos los correos (D205)

- `CorreoSalienteService` (`comun/correo`) es ahora la única entrada al proveedor. Antes de cada mensaje comprueba el plazo del ámbito y el vencimiento, y guarda el `Retry-After` de cualquier correo. Si no puede comprobar el plazo, no envía.
- **Nada espera en una cola salvo los avisos.** De los enlaces y códigos la base solo guarda el hash, así que no se pueden enviar después. Durante la pausa, pedir uno responde 503 antes de crear nada: no gasta límites ni invalida el enlace o código anterior, que conserva su vencimiento. Al terminar, se pide de nuevo por el camino habitual.
- Alcanza a invitaciones (también la del primer Administrador), restablecimientos, cambio de correo, registro de clientes, reclamos y separaciones.
- El restablecimiento pedido por la persona responde 503 en vez de su 202 genérico. Es igual para todos y se decide antes de buscar la cuenta, así que no revela si existe (confirmado por D207).
- Confirmar un cambio de correo también espera, para no cambiarlo sin poder avisar al correo anterior (D117; confirmado por D208). El enlace no se consume, pero puede vencer.

#### Motivos

Los motivos de estas dos acciones tienen de 10 a 500 caracteres y no admiten correos, enlaces, seis dígitos seguidos, teléfonos en grupos ni cadenas largas como un token. Es un filtro de formas conocidas: no detecta nombres ni direcciones. Los motivos de las demás acciones del soporte no cambian.

#### Datos que toca la migración

Agrega dos tablas, dos tipos, un estado, tres columnas, dos `CHECK` de permisos y ocho funciones, y reemplaza el trigger de los avisos. Solo escribe en los avisos ya en revisión, para anotar el ámbito de su último intento. Ninguna función cambia de firma. No se probó la api anterior contra el esquema nuevo: no debe trabajar junto a la nueva, porque no respeta el cupo ni la pausa. No hay reversión.

#### Despliegue

1. Cumplir D162: comprobar el historial de migraciones del entorno y detenerse si aplicó la versión editada de la primera. Si el entorno tiene datos reales, contar con una copia restaurable y probada (D214).
2. Decidir si se define `AVISOS_VINCULO_POR_MINUTO`. Es opcional.
3. Detener la api anterior de forma ordenada y ejecutar `npm run db:deploy`.
4. Ejecutar `npm run db:roles`: hay una función nueva para el rol de la api y cinco para el de plataforma. Sin este paso no salen avisos y falla el panel del soporte.
5. Iniciar la api nueva y publicar la web.
6. Asignar `plataforma.cola_correo.reanudar` a quien se designe, con el procedimiento de la sección 8.16. Para ver el panel necesita también `plataforma.reclamos.ver`.

#### Riesgos y pendientes

- **Retención** de cierres, reanudaciones, rechazos, contador e intentos: sin plazo y sin purga. Requiere revisión jurídica y bloquea producción.
- **Proveedor real.** Sin elegir. No se han comprobado su ámbito, su `Retry-After`, su capacidad por minuto ni si confirma entregas.
- La base no puede comprobar la respuesta del proveedor: confía en lo que la api le pasa al cerrar con evidencia.
- Un correo que ya salió cuando llega el plazo no se puede detener. Si la pausa empieza entre crear un enlace o código y enviarlo, ese mensaje se pierde y hay que pedir otro.
- Los avisos de seguridad sin cola («cambio de correo solicitado», «correo cambiado» y «registro existente») también se pierden en ese caso.
- Un aviso tomado justo antes de una pausa ajena gasta ese intento sin enviarse.
- Los demás correos no cuentan para el cupo por minuto.
- Los intentos rechazados de cerrar o reanudar se auditan desde D209 (sección 8.20).

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con `fsync` y `synchronous_commit` desactivados, datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo, una base real ni un servicio de correo.

- Cierre: con y sin evidencia, respuesta `aceptado`, permiso, MFA, segundo factor, generación, motivos no admitidos, dos cierres simultáneos, respuesta tardía, inmutabilidad y negocio sin cambios.
- Reanudación: antes y después del plazo, cupo con dos procesos a la vez y con el servicio creado de nuevo, otro plazo largo después de reanudar, intentos agotados, dos operadores simultáneos, otro ámbito sin tocar, permisos y auditoría.
- Pausa: avisos, invitaciones de empleado y de primer Administrador, restablecimiento y códigos de registro, reclamo y separación detenidos por el plazo de un aviso, sin filas nuevas, y todos menos la invitación de primer Administrador enviados después; plazo originado en un restablecimiento; y enlaces y códigos vencidos que no salen. La concurrencia del plazo sigue cubierta por las pruebas de la sección 8.18. El cambio de correo solo tiene pruebas unitarias.
- Los reinicios se simularon creando de nuevo el servicio, y los vencimientos, cambiando fechas.
- Migración aplicada aparte sobre una base con todas las anteriores y avisos en cada estado: las 161 filas conservaron sus valores, salvo las columnas nuevas. La comparación con el esquema de Prisma solo muestra la diferencia de nombre de una llave de `invitaciones_dueno` que ya existía.
- Resultados finales (2026-12-16): suite e2e completa, 131 suites y 3048 de 3048 pruebas; api, 143 suites y 2224 pruebas unitarias; web, 139 archivos y 2053 pruebas; `build`, `lint`, `format:check` y tipos de la api con sus pruebas, sin errores.

No se comprobaron las pantallas visualmente ni en un navegador real.

### 8.20 Estado del permiso de cierre, las respuestas en pausa y la auditoría de rechazos (D206 a D209)

Implementado y probado en una base desechable, con dobles del proveedor. La migración `20270128120000_permiso_cierre_y_rechazos_soporte` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. No se encontró ninguna contradicción con D197 a D205.

#### Permisos (D206)

| Acción | Permiso | Además |
|---|---|---|
| Ver casos, avisos en revisión y colas | `plataforma.reclamos.ver` | MFA |
| Reenviar un aviso | `plataforma.avisos_vinculo.reenviar` | MFA, reautenticación y motivo |
| Cerrar un aviso incierto | `plataforma.avisos_vinculo.cerrar` | MFA, reautenticación y motivo |
| Reanudar una cola | `plataforma.cola_correo.reanudar` | MFA, reautenticación y motivo |

- Lo comprueban el guard y la función de la base en cada solicitud. Un `CHECK` impide combinar el permiso de cerrar con los de empresas. Una misma persona puede tener cerrar y reenviar, si se le asignan los dos.
- **Ninguna migración lo concede.** Quien tiene el de reenviar no puede cerrar hasta recibir el nuevo. El panel solo ofrece las acciones que cada persona tiene permitidas.
- Los cierres aceptados siguen en `cierres_aviso_vinculo`, inmutable (sección 8.19).

#### Respuestas durante la pausa (D207, D208)

| Ruta | Durante la pausa |
|---|---|
| Invitaciones de empleados, de la empresa y de la tienda, y sus reenvíos | 503 |
| Invitación del primer Administrador | 503 |
| Restablecimiento, pedido por la persona o iniciado por un administrador | 503 |
| Códigos de registro, reclamo y separación | 503 |
| Solicitar y confirmar un cambio de correo | 503 |

- Todas llevan `Retry-After` en segundos. Lo calcula la base con su propio reloj a partir del plazo guardado y se redondea hacia arriba, así que nunca invita a volver antes de tiempo. El cuerpo es fijo y no incluye el plazo.
- La pausa se comprueba antes de buscar la cuenta, la empresa o el enlace. El permiso de quien invita se comprueba antes, porque no depende de la cuenta de destino.
- No se crean cuentas, enlaces, códigos ni solicitudes, y no se gastan los límites de emisión ni de verificación.
- **Limitación general:** sigue siendo la de toda la api, `LIMITE_PETICIONES_POR_MINUTO` (1000 por minuto e IP sin valor propio, en memoria de cada proceso). Al superarla responde 429 con su propio `Retry-After`, también en pausa. No cambió.
- Si no se puede comprobar el plazo, responde 503 sin `Retry-After`: no se inventa una fecha.
- **Cambio de correo:** un enlace válido, uno inventado y un código de empresa inexistente reciben la misma respuesta. El enlace conserva su hora de vigencia; si vence durante la pausa, después responde el 400 de siempre y hay que pedir otro cambio.

#### Auditoría de rechazos (D209)

- `rechazos_accion_soporte` guarda operador, acción (`cierre_aviso` o `reanudacion_cola`), número de aviso o identificador de la cola, código y fecha. Es inmutable y no la pueden leer ni la api de las empresas ni el rol de plataforma: no hay ruta ni pantalla.
- Códigos: `sin_permiso`, `sin_reautenticacion`, `objeto_inexistente`, `estado_no_admitido`, `plazo_proveedor`, `sin_evidencia` (solo al cerrar) y `motivo_no_admitido`, que no guarda el motivo. `estado_no_admitido` incluye una cola sin avisos por reanudar.
- No se registran los errores de formato, las sesiones inválidas o sin MFA, ni una consulta al proveedor que falla. La lista es una interpretación de «relevantes».
- `rechazos_accion_suprimidos` cuenta lo que los topes no dejan registrar, por acción, código, tope y día UTC: como máximo 28 filas al día.
- El registro lo pide la api después de decidir el rechazo. Si falla, la respuesta no cambia y sale una alerta estructurada (D211, sección 8.21).

**Topes.** Son configuración operativa, separada de la de los reenvíos. Los valores iniciales son técnicos, no decisiones aprobadas:

| Variable | Sin valor | Rango | Criterio |
|---|---|---|---|
| `SOPORTE_RECHAZOS_REPETICION_MINUTOS` | 5 | 1 a 1440 | Lo que dura una reautenticación: repetir lo mismo en ese tiempo es el mismo episodio |
| `SOPORTE_RECHAZOS_CIERRE_MAXIMO_DIARIO` | 40 | 1 a 1000 | Dos páginas de la vista general de avisos |
| `SOPORTE_RECHAZOS_REANUDACION_MAXIMO_DIARIO` | 24 | 1 a 1000 | Hay muy pocas colas: uno por hora basta para reconstruir un día |

Los máximos son por operador, acción y código en 24 horas móviles. Un valor fuera de rango impide arrancar, y la base también lo rechaza.

#### Datos que toca la migración

Agrega dos tablas, dos tipos y dos `CHECK` de permisos, crea dos funciones y reemplaza dos para que exijan el permiso nuevo. No cambia filas ni firmas. La api anterior no puede cerrar avisos después de aplicarla. No hay reversión.

#### Despliegue

1. Cumplir D162: comprobar el historial de migraciones del entorno y detenerse si aplicó la versión editada de la primera. Si el entorno tiene datos reales, contar con una copia restaurable y probada (D214).
2. Decidir si se definen los tres topes. Son opcionales.
3. Detener la api anterior de forma ordenada y ejecutar `npm run db:deploy`.
4. Ejecutar `npm run db:roles`: hay una función nueva del rol de plataforma. Sin este paso los rechazos no se registran.
5. Iniciar la api nueva y publicar la web.
6. Asignar `plataforma.avisos_vinculo.cerrar` a quien se designe, con el procedimiento de la sección 8.16.

#### Riesgos y pendientes

- **Retención** de las dos tablas nuevas y del resto de la auditoría: sin plazo y sin purga. Requiere revisión jurídica y bloquea producción.
- **Proveedor real.** Sin elegir. `Retry-After` y la confirmación de entregas no se han comprobado contra uno.
- Si la pausa empieza justo cuando se envía, el enlace o código ya se creó y el límite ya se gastó. La respuesta también es 503 con `Retry-After`, salvo en los envíos que ocurren después de responder; hay que pedir otro.
- Si la api cae entre decidir un rechazo y registrarlo, ese rechazo no queda auditado.
- La limitación general vive en memoria: se pierde al reiniciar y no se comparte entre procesos. Desde D210, las operaciones sensibles tienen además un límite compartido (sección 8.21).

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con `fsync` y `synchronous_commit` desactivados, datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo, una base real ni un servicio de correo.

- Permiso: quien solo reenvía no cierra y quien solo cierra no reenvía, MFA, segundo factor e incompatibilidad con los de empresas.
- Pausa (`test/pausa-correo.e2e-spec.ts` y `test/soporte-reclamos.e2e-spec.ts`): mismo estado, cuerpo y encabezados para una cuenta existente, una inexistente y una empresa inexistente; `Retry-After` comparado con el plazo guardado; límite propio intacto y límite general activo; y todas las rutas de la tabla, salvo los reenvíos de invitación, el restablecimiento iniciado por un administrador y la solicitud de cambio de correo, que solo tienen pruebas unitarias.
- Cambio de correo: la cuenta y el enlace quedan idénticos, se confirma después de la pausa, y un enlace vencido durante ella obliga a pedir otro. El vencimiento se simuló cambiando fechas.
- Auditoría: cada código, topes con solicitudes simultáneas, contador, inmutabilidad, columnas y ausencia del motivo, correos y teléfonos.
- Migración aplicada aparte sobre una base con todas las anteriores: las 163 filas quedaron idénticas. La comparación con el esquema de Prisma solo muestra la diferencia de nombre de una llave de `invitaciones_dueno` que ya existía.
- Resultados finales (2026-12-16): suite e2e completa, 132 suites y 3054 de 3054 pruebas; api, 145 suites y 2256 pruebas unitarias; web, 139 archivos y 2055 pruebas; `build`, `lint`, `format:check` y tipos de la api con sus pruebas, sin errores.

No se comprobaron las pantallas visualmente ni en un navegador real.

### 8.21 Estado de la preparación para producción (D210 a D214)

El código está implementado y probado en una base desechable. La migración `20270129120000_limite_operaciones_y_metricas` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. No se encontró ninguna contradicción con D197 a D209. Las tareas que dependen de personas, del proveedor o de revisión jurídica están en `preparacion-produccion.md` y **siguen sin hacerse**.

> **Precisado por D215 a D219 (sección 8.22):** segunda dimensión por identificador, claves con HMAC, límite general compartido en producción y esperas finitas.

#### Límite por operación sensible (D210)

- `@LimiteOperacion(operacion)` marca las rutas y `GuardLimiteOperacion` las cuenta por IP y minuto, antes de autenticar. Usa `limites_plataforma`, el almacén compartido que ya existía (D57), con claves propias y solo huellas.

| Operación | Rutas |
|---|---|
| `inicio_sesion` | Inicio de sesión heredado y entrada central |
| `registro` | Registro heredado, y pedir y verificar el registro de clientes |
| `activacion` | Consultar y activar una invitación |
| `restablecimiento` | Pedir y completar un restablecimiento |
| `credenciales_propias` | Cambiar la contraseña propia, y pedir y confirmar un cambio de correo |
| `mfa` | Ingreso y gestión de factores |
| `invitacion` | Invitar, reenviar e iniciar restablecimientos, también del primer Administrador |
| `reclamo_perfil` | Reclamos y separaciones |
| `sesion_operador` | Inicio de sesión, verificación de correo y factores de operadores |
| `soporte` | Revisar, aprobar, reenviar, cerrar, reanudar y corregir |

- La base suma y devuelve el total en la misma operación, así que dos instancias a la vez dejan pasar exactamente el umbral. La ventana es fija, de un minuto, como la del límite general.
- `LIMITE_OPERACION_<OPERACION>_POR_MINUTO`: sin valor, la operación solo tiene el límite general; con `NODE_ENV=production` faltar uno impide arrancar.
- Al superarlo responde 429 con `Retry-After`. Si el almacén no responde, 503 sin `Retry-After`.
- Cuenta solicitudes, no fallos. Es independiente de los límites propios de verificación, recuperación y enlaces, y durante una pausa del correo sigue contando (D207).
- Los límites general, público y del inicio de sesión heredado siguen en memoria. Las rutas públicas de traspaso de compra solo tienen los de memoria.

#### Alertas (D211)

- `AlertasService` (`comun/alertas`) escribe una línea JSON con nivel de error. Eventos: `auditoria_no_registrada`, `limitador_no_disponible` y `limite_operacion_alcanzado`. Los dos últimos salen como máximo una vez por minuto, proceso y operación, con cuántos se omitieron.
- También cubre los reenvíos rechazados por falta de permiso (D197). Los demás rechazos de reenvíos se guardan en la misma transacción que los decide: si la base cae, la respuesta es 503.
- Qué se pierde según el momento de la caída: sección 3 de `preparacion-produccion.md`.

#### Métricas (D212)

- `GET /api/plataforma/metricas-auditoria?dias=`, con `plataforma.reclamos.ver` y MFA: de 1 a 31 días, 7 sin valor. Totales por día UTC, acción, resultado, código y tope. No devuelve operadores, avisos, colas, empresas ni motivos, y no tiene pantalla.
- Se calculan de las tablas de auditoría: son comunes a todos los procesos y sobreviven a un reinicio. No incluyen los eventos perdidos.

#### Datos que toca la migración

Crea dos funciones. No agrega tablas ni columnas, no cambia filas ni reemplaza funciones. Requiere `npm run db:roles` después: sin él, las operaciones con límite responden 503 y las métricas fallan.

#### Riesgos y pendientes

- No hay auditoría duradera fuera de PostgreSQL, ni un destino para las alertas.
- Cada solicitud a una operación con límite escribe una fila en PostgreSQL. No se ha medido con carga real.
- Si la sesión del operador se cierra entre el rechazo y su registro, la base no lo guarda y no hay alerta.
- Las conexiones a PostgreSQL no tienen un tiempo máximo de espera propio.

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con `fsync` y `synchronous_commit` desactivados, datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo, una base real ni un servicio de correo.

- Límites (`test/limites-operaciones.e2e-spec.ts`): 24 solicitudes simultáneas repartidas entre dos instancias dejan pasar 5 de 5; una instancia nueva recuerda el conteo; otra IP y otra operación no se afectan; con el almacén en un puerto cerrado responde 503 y `/api/salud` sigue; y toda escritura pública y acción del soporte declara su operación, salvo las cinco excepciones escritas en la prueba.
- Auditoría: con el registro apuntando a un puerto cerrado, la respuesta no cambia, no se guarda nada y sale una sola alerta sin datos del operador ni del aviso. No se detuvo el servidor de PostgreSQL durante una solicitud.
- Métricas: suman un cierre aceptado, uno rechazado y dos suprimidos, sin identificar a nadie.
- Migración aplicada aparte sobre una base con todas las anteriores: las 165 filas quedaron idénticas. La comparación con el esquema de Prisma solo muestra la diferencia de nombre de una llave de `invitaciones_dueno` que ya existía.
- Resultados finales (2026-12-16): suite e2e completa, 133 suites y 3059 de 3059 pruebas; api, 147 suites y 2268 pruebas unitarias; web, 139 archivos y 2055 pruebas; `build`, `lint`, `format:check` y tipos de la api con sus pruebas, sin errores.

### 8.22 Estado de los límites por identificador, los proxies, las esperas y el destino de alertas (D215 a D219)

Implementado y probado en una base desechable, **sin migración nueva**: usa la función de conteo de D210. No se encontró ninguna contradicción con D197 a D214. Las tareas humanas siguen en `preparacion-produccion.md`, sin hacer.

> **Precisado por D220 a D222 (sección 8.23):** salud separada, rotación de la clave sin reiniciar contadores y tiempo máximo de las consultas.

#### Límite por identificador (D215)

- `@IdentificadorLimite(tipo)` acompaña a `@LimiteOperacion`. El guard cuenta por IP antes de autenticar; un interceptor cuenta por identificador después de autenticar y antes de validar el cuerpo. Cada dimensión tiene su clave y su umbral.

| Tipo | Identificador | Dónde |
|---|---|---|
| `correo_empresa` | Código de empresa y correo normalizados | Entrada central, registro de clientes y pedir un restablecimiento |
| `telefono` | Teléfono sin espacios | Inicio de sesión y registro heredados |
| `cuenta` | Empresa y cuenta de la sesión | Credenciales propias, gestión de MFA, invitaciones y reclamos |
| `correo_operador` | Correo normalizado | Inicio de sesión de operadores |
| `operador` | Operador de la sesión | MFA de operadores, invitación del primer Administrador y soporte |

- Solo tienen límite por IP las rutas que llegan con un enlace o un ingreso pendiente y todavía no dicen de qué cuenta son: activar, completar un restablecimiento, confirmar un correo, el ingreso con MFA y la verificación de correo de un operador. Sus límites de fallos (D80) siguen igual.
- Cuenta lo que la persona escribe, exista o no la cuenta: las respuestas son idénticas. Quien conozca un correo puede gastar su límite, como máximo durante una ventana de un minuto.
- El teléfono no incluye la empresa, porque el encabezado `Host` lo elige quien llama. Si una persona usa el mismo teléfono en dos empresas, las dos cuentas comparten ese límite.
- Variables: `LIMITE_OPERACION_<OPERACION>_POR_IDENTIFICADOR`, para todas menos `activacion`.

#### Secreto de las claves (D215)

- `LIMITES_CLAVE`, 32 bytes aleatorios en base64. Todas las claves de `limites_plataforma`, también las de los límites anteriores, se guardan como HMAC-SHA-256. Antes eran SHA-256 sin secreto, que se puede adivinar probando correos, teléfonos o direcciones.
- Es obligatoria en producción. Fuera de ella, sin valor, se usa SHA-256.
- No se comparte con `RECHAZOS_TELEFONO_CLAVE` ni con las claves de MFA. Debe ser la misma en todas las instancias.
- **Rotación:** desde D221 se hace sin reiniciar los contadores (sección 8.23).

#### Proxies de confianza (D216)

- `CONFIAR_PROXY` admite `0`, direcciones, rangos CIDR y `loopback`, `linklocal` o `uniquelocal`, separados por comas. No admite un rango que abarque todas las direcciones.
- La IP es la primera, de derecha a izquierda, que no pertenece a la lista. Lo que el cliente escriba a la izquierda de `X-Forwarded-For` no cuenta, y si quien se conecta no está en la lista, el encabezado se ignora.
- Un número de saltos solo vale fuera de producción: confía en cualquiera que llegue al puerto de la api.

#### Límite general (D217)

- `LIMITE_GENERAL_ALMACEN`: sin valor, `memoria` en desarrollo y `postgresql` en producción, donde `memoria` impide arrancar. Comparte también los límites público y del inicio de sesión heredado, que usan el mismo mecanismo.
- Con PostgreSQL la ventana es fija: al superarlo se espera lo que falte del minuto, no un minuto completo.
- Un límite de 0 o un texto ya no se acepta. Antes un valor inválido lo desactivaba.
- **Costo:** cada solicitud de la api escribe en PostgreSQL. No se ha medido con carga real. Si el almacén falla, toda la api responde 503, incluida `/api/salud`.
- Siguen en memoria los fallos por IP del inicio de sesión heredado, las altas del registro heredado y los pedidos por hora.

#### Esperas de PostgreSQL (D218)

| Espera | Variable | En desarrollo | Alcance |
|---|---|---|---|
| Conectar y conseguir una conexión libre | `POSTGRES_ESPERA_CONEXION_MS` | 5000 | Los dos pools de la api |
| Conectar, esperar y contar un límite | `LIMITES_ESPERA_OPERACION_MS` | 2000 | Pool propio de los límites |
| Transacciones | Ya existían | 5 s, o 15 s en ventas, inventario y finanzas | Prisma |

- Van de 100 a 60000 milisegundos y son obligatorias en producción. Los valores de desarrollo son técnicos, no aprobados.
- El pool de los límites corta también las consultas, en el servidor y en el cliente, porque son siempre cortas. Al cortarse una, esa conexión se descarta.
- Los otros dos pools no tenían un tiempo máximo por consulta. Lo tienen desde D222 (sección 8.23).
- **Relación con HTTP:** la api no tiene un tiempo máximo por solicitud; lo pone el proxy. Contar un límite puede tardar hasta dos veces su espera, y una solicitud sensible cuenta hasta cuatro límites: general, público o de identidad, IP e identificador. El primero que falla corta la solicitud con 503. El tiempo del proxy debe ser mayor que esa suma más la transacción más larga; si no, la persona ve un error del proxy aunque la api termine el trabajo.

#### Destino de alertas (D219)

- `DestinoAlertas` (`comun/alertas/destino-alertas.ts`) tiene un solo método, `entregar(alerta)`. Recibe la misma línea de D211, sin datos añadidos. No se espera su respuesta para contestar al cliente.
- **No hay ningún adaptador.** `ALERTAS_DESTINO` debe quedar vacío; otro valor impide arrancar. En producción, al arrancar sin destino sale `sin_destino_externo`.
- Si la entrega falla sale `alerta_no_entregada`, sin el error y sin reintento. La línea original ya quedó en la salida de la api.
- Un adaptador debe tener su propio tiempo máximo, no escribir sus credenciales en los errores y no agregar datos a la alerta.

#### Despliegue

Igual que en la sección 8.21. No hay migración nueva, pero la de D210 tiene que estar aplicada, con `npm run db:roles` después: en producción, sin ella, toda la api responde 503.

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con `fsync` y `synchronous_commit` desactivados, datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo, una base real ni un servicio externo.

- Identificador: desde la misma IP, una cuenta agotó su límite y las demás siguieron; cambiar de IP no lo evitó; una cuenta existente y una inexistente recibieron los mismos estados y el mismo cuerpo; el límite por IP siguió actuando; y la clave guardada fue el HMAC.
- Proxies: direcciones falsas delante de la real no evitaron el límite, y sin un proxy de confianza se ignoró el encabezado.
- General: 20 solicitudes simultáneas entre dos instancias dejaron pasar 6 de 6, y sin el almacén respondió 503 con una alerta sin la IP.
- Esperas: un conteo bloqueado por otra transacción, una red que deja de responder antes y durante una consulta, y un pool lleno terminaron dentro del tiempo configurado; una consulta larga del pool principal no se cortó.
- Alertas: con un destino de prueba que falla, sin datos sensibles ni bucles. No se probó ningún destino real.
- Arranque de la api compilada con `NODE_ENV=production`: se detuvo al faltar las esperas, los umbrales o la clave, con un proxy por saltos y con el límite general en memoria; completa, arrancó y respondió `/api/salud`.
- Resultados finales (2026-12-16): suite e2e completa, 133 suites y 3066 de 3066 pruebas; api, 151 suites y 2308 pruebas unitarias; web, 139 archivos y 2055 pruebas; `build`, `lint`, `format:check` y tipos de la api con sus pruebas, sin errores. La suite e2e usa los límites en memoria, salvo las pruebas de límites, que usan PostgreSQL.

### 8.23 Estado de la salud, la rotación de la clave y los tiempos de consulta (D220 a D222), y el bloqueo del titular

D220 a D222 están implementadas y probadas en una base desechable. La migración `20270130120000_claves_limites_versionadas` **no se ha aplicado** en la base de desarrollo ni en ninguna base real. El bloqueo del titular se resolvió después, con D223 a D226 (sección 8.24).

> **Resuelto por D223 a D226 (sección 8.24).** La propuesta de esta sección se rechazó: no hay cookie de navegador reconocido y un código nuevo no reinicia los fallos. Lo que sigue es el análisis previo, como historial.

#### Bloqueo del titular: contradicción sin resolver

Se pidió que unos intentos fallidos ajenos no impidan al titular demostrar credenciales válidas y completar MFA. Eso choca con dos reglas aprobadas, y por eso no se implementó:

- **D215** dice que se deben cumplir los dos límites. Dejar pasar al titular con el límite por identificador agotado es dejar de exigir uno.
- **D149** dice que las protecciones de D80 no se reducen sin evidencia y una decisión aprobada. Comprobar contraseñas después de cinco fallos permite probar sin ese límite desde muchas direcciones IP: solo quedarían los límites por IP.

A la vez, D80 exige que no haya «bloqueo indefinido por intentos ajenos», y hoy no se cumple del todo: cada bloqueo termina, pero quien conozca el correo puede renovarlo.

| Operación | Qué basta conocer | Efecto en el titular | Renovable |
|---|---|---|---|
| Inicio de sesión central y de operadores | Correo, y código de empresa, que es público | Cinco fallos lo dejan fuera hasta 15 minutos; el límite de D215, hasta un minuto | **Sí** |
| Inicio de sesión heredado | Teléfono | Solo el límite de D215, hasta un minuto. Los demás son por IP | **Sí** |
| Código de registro | Correo | Cinco códigos errados impiden verificarlo hasta 15 minutos | **Sí** |
| Pedir un restablecimiento | Correo | No puede pedir otro, pero los enlaces le llegan a él. El último sigue sirviendo | Sí, sin dejarlo fuera |
| Ingreso con MFA | Haber acertado la contraseña | No afecta a quien solo conoce el correo | No |
| Credenciales propias, reclamos, invitaciones y soporte | Tener la sesión | No afecta a terceros | No |

**Además, cualquiera puede afectar a una empresa entera.** Los límites por operación cuentan los fallos de toda la empresa, y el código de empresa es público. Con varias direcciones IP se puede agotar `LIMITES_CUENTAS_INICIO_SESION_POR_OPERACION`, o los 100 fallos de enlaces por empresa, y nadie de esa empresa podría entrar o activar su cuenta durante la ventana.

**Aclaración mínima propuesta, sin aprobar:**

1. Un navegador que ya completó un ingreso de esa cuenta, con MFA si lo exige, recibe una cookie firmada que lo reconoce. Sus intentos usan contadores propios de D80 y D215, con los mismos umbrales. Los demás siguen con los actuales, así que adivinar contraseñas no se vuelve más fácil.
2. Completar un restablecimiento, que demuestra el control del correo, también deja reconocido el navegador. Así el titular siempre tiene una salida desde un equipo nuevo.
3. Los límites por empresa no se aplican a un navegador reconocido.

Los códigos de registro no tienen esa salida, porque la cuenta aún no existe. Ahí bastaría que pedir un código nuevo reinicie los fallos de verificación, dentro del límite de emisiones.

#### Salud (D220)

| Endpoint | Para qué | Con PostgreSQL caído |
|---|---|---|
| `GET /api/salud/vida` | Decidir si se reinicia el proceso | 200 |
| `GET /api/salud/disponibilidad` | Decidir si recibe tráfico: balanceador, proxy y avisos | 503, con qué dependencia falla |
| `GET /api/salud` | El anterior; se conserva por compatibilidad | 503 |

- Las dos primeras no gastan el límite general, porque las llama siempre la misma dirección. La de disponibilidad comprueba como máximo una vez por segundo y proceso, y responde en el tiempo de `LIMITES_ESPERA_OPERACION_MS` aunque la base no conteste.
- No dan nombres de servidores, errores ni versiones.
- Con el proceso ya iniciado, una caída no lo detiene: vuelve a estar disponible solo cuando la base regresa. También arranca sin PostgreSQL y queda no disponible.

#### Rotación de `LIMITES_CLAVE` (D221)

- `LIMITES_CLAVE` sigue siendo la activa, con el mismo formato: una instalación que ya la usa no cambia nada. `LIMITES_CLAVES_ANTERIORES` admite hasta tres, separadas por comas.
- Se suman los contadores de todas las claves. Al combinar dos ventanas se espera lo que falte de la más larga, así que durante el solapamiento se puede esperar de más, nunca pasar de más.
- Cada contador anota un identificador de su clave, que no permite conocerla. En producción la api no arranca si hay contadores vigentes de una clave que no conoce, y dice hasta cuándo conservarla. La ventana más larga de hoy es de una hora.
- Si el almacén no responde al arrancar, esa revisión no se hace y sale `limitador_no_disponible`.
- Los contadores escritos antes de la migración no tienen identificador: esperar una hora después de aplicarla antes de la primera rotación.

Pasos:

1. Generar la clave nueva y agregarla a `LIMITES_CLAVES_ANTERIORES` en **todas** las instancias, sin cambiar la activa. Desplegar. Así ninguna ignora lo que cuenten las demás.
2. Poner la nueva en `LIMITES_CLAVE` y la vieja en `LIMITES_CLAVES_ANTERIORES`. Desplegar.
3. Pasada una hora, quitar la vieja y desplegar. Si es pronto, la api lo dice y no arranca.

Con una sola instancia se puede empezar por el paso 2. Mientras se despliega el paso 2, dos solicitudes simultáneas en instancias distintas pueden no verse entre sí y pasar del límite por unas pocas.

#### Tiempos de las consultas (D222)

| Tiempo | Variable | En desarrollo | Qué hace al vencer |
|---|---|---|---|
| Consulta fuera de una transacción, lote o panel de plataforma | `POSTGRES_ESPERA_CONSULTA_MS` | 15000 | PostgreSQL la cancela y la conexión vuelve al pool |
| Transacción | El de cada una: 5 o 15 segundos | Igual | PostgreSQL cancela la consulta que siga en curso |
| Red que deja de responder durante una consulta | `POSTGRES_ESPERA_RED_MS` | 30000 | Se cierra la conexión y el pool crea otra |
| Contar un límite | `LIMITES_ESPERA_OPERACION_MS` | 2000 | 503, como antes |

- El tiempo se fija en cada operación y no queda en la conexión. `fueraDeEmpresa` admite otro como tercer argumento, para una consulta larga legítima. El pool de plataforma lo tiene fijo, porque solo ejecuta las funciones cortas del panel.
- `POSTGRES_ESPERA_RED_MS` debe ser mayor que la consulta y la transacción más largas; si no, la api no arranca.
- Para poder cancelarlas, las consultas sueltas de `fueraDeEmpresa` ahora van en una transacción corta. Son tres viajes más a la base en cada una.
- Una transacción que vence mientras ejecuta una consulta deja esa consulta, como máximo, otro tanto de su tiempo en PostgreSQL.

#### Despliegue

1. Cumplir D162. Si el entorno tiene datos reales, contar con una copia restaurable y probada (D214).
2. Definir `POSTGRES_ESPERA_CONSULTA_MS` y `POSTGRES_ESPERA_RED_MS`, además de las variables de la sección 8.22.
3. Detener la api anterior y ejecutar `npm run db:deploy` y después `npm run db:roles`: hay tres funciones nuevas del rol de plataforma. Sin ellas, con `LIMITES_CLAVE` definida, los límites responden 503.
4. Iniciar la api nueva y apuntar cada monitor a su endpoint.

El entorno local sigue funcionando sin ninguna variable nueva.

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con `fsync` y `synchronous_commit` desactivados, datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo, una base real ni un servicio de correo.

- Bloqueo del titular: una prueba deja constancia del comportamiento actual. Desde otras direcciones se agotan los cinco fallos, y por separado el límite de D215; el titular recibe 429 con su contraseña correcta, igual que una cuenta que no existe.
- Salud: con la conexión cortada y congelada, dentro de las pruebas; y con la api compilada en modo producción, pausando y deteniendo el servidor. La vida respondió 200 siempre, lo demás 503, y el proceso siguió vivo.
- Rotación: suma de contadores, registro con la activa, instancias mezcladas, un límite agotado que sigue agotado, retiro anticipado rechazado, retiro después de la ventana sin bloqueos viejos, y ninguna clave en los mensajes ni en los registros.
- Tiempos: consultas sueltas, por lotes, del panel y en transacciones, canceladas y comprobadas en `pg_stat_activity`; pool lleno; una operación con más tiempo que no lo deja en la conexión; y una red que muere a mitad de una consulta, sin conexiones colgadas.
- Migración aplicada aparte sobre una base con todas las anteriores: las 165 filas conservaron sus valores, con la columna nueva vacía. La comparación con el esquema de Prisma solo muestra la diferencia de nombre de una llave de `invitaciones_dueno` que ya existía.
- Resultados finales (2026-12-16): suite e2e completa, 134 suites y 3079 de 3079 pruebas; api, 153 suites y 2323 pruebas unitarias; web, 139 archivos y 2055 pruebas; `build`, `lint`, `format:check` y tipos de la api con sus pruebas, sin errores.

### 8.24 Estado de los límites por empresa y la salida del titular (D223 a D226)

D223 a D226 están implementadas y probadas en una base desechable. No hay migración nueva. Resuelven lo que la sección 8.23 dejó abierto, sin reducir D80, D149 ni D215.

#### Qué había

- No existía ninguna cookie de navegador reconocido, solo la propuesta: no hubo nada que retirar del código.
- **Sí existían contadores de autenticación por empresa:** `LIMITES_CUENTAS_<OPERACION>_POR_OPERACION`, en el inicio de sesión, la reautenticación, el MFA y los códigos, y `ENLACES_FALLOS_CONSUMO_POR_EMPRESA`, en los enlaces. Con el código público y varias IP se podía dejar fuera a toda la empresa.
- Los restablecimientos pedidos para correos inventados gastaban el límite de emisión de la empresa y podían impedir el de los demás.
- Pedir un código ya invalidaba el anterior sin reiniciar los fallos. Faltaban las pruebas.

#### Qué límites quedan

| Operación | Cuenta | IP | Empresa (capacidad) |
|---|---|---|---|
| Inicio de sesión central, reautenticación y MFA | 5 en 15 minutos | Sí | No |
| Verificar enlaces de registro (D228) y códigos de separación | 5 en 15 minutos | Sí | No |
| Confirmar un reclamo | 5 en 15 minutos | Sí | No |
| Pedir un registro o un reclamo | 5 en 15 minutos | Sí | Sí |
| Usar un enlace de cuenta | No: el enlace es de un solo uso | Sí | No |
| Pedir el propio restablecimiento | 5 por hora | Sí | Solo si la cuenta existe, después de responder |
| Invitaciones, restablecimientos iniciados por un administrador y cambio de correo | 5 por hora | Sí | Sí |

Los límites por minuto de D210 y D215 se aplican además, sin cambios.

Al agotarse la capacidad de restablecimientos de una empresa, la respuesta sigue siendo la genérica, no se envía el enlace y sale la alerta `limite_operacion_alcanzado` con `dimension: "capacidad_empresa"`, sin decir qué empresa.

#### Restablecimiento (D225)

- `POST /api/seguridad/restablecimiento/completar` ahora responde 200 con `{ codigoEmpresa, mfa }`. Antes respondía 204.
- Si la cuenta no exige MFA, `mfa` es nulo y el bloqueo se quita al guardar la contraseña.
- Si lo exige, `mfa` trae el ingreso pendiente de la sección 8.6. La web sigue dentro de `/iniciar-sesion`, y el bloqueo se quita al completar el factor, que también abre la sesión. Si la persona abandona, la contraseña ya cambió, pero el bloqueo dura hasta el fin de su ventana.
- Solo se borra el contador `inicio_sesion` de esa empresa y correo. Si el almacén de límites falla en ese momento, el cambio de contraseña no se informa como error y el bloqueo vence solo.

#### Relación con D80, D149 y D215

- **D80:** sigue el umbral de cinco fallos. «Sin bloqueo indefinido por intentos ajenos» se cumple con una salida que depende del titular, no evitando que un tercero vuelva a bloquear.
- **D149:** no se reduce ninguna protección por cuenta. «Por operación» significa contadores separados por operación, no un total por empresa que bloquee credenciales.
- **D215:** los dos límites se exigen siempre. El restablecimiento no borra el del identificador, que dura un minuto.

#### Limitaciones que permanecen

- Quien conozca el correo puede volver a bloquear la cuenta después de un restablecimiento. Una cuenta con MFA entra en el mismo paso; una sin MFA debe entrar antes de que la bloqueen otra vez.
- *Resuelto por D228:* los códigos de registro no tenían esa salida, y un tercero podía impedir verificar un correo.
- *Reducido por D229:* quien conozca correos reales puede agotar la capacidad de restablecimientos de la empresa. Antes bastaban diez cuentas, a cinco solicitudes por hora.
- *Reducido por D229:* cualquiera puede agotar la capacidad de registros nuevos de una empresa. No afecta a las cuentas que ya existen.
- Ya no se limita la suma de intentos contra muchas cuentas de una empresa desde muchas IP. Quedan los límites por cuenta y por IP. Desde D230 ese patrón se detecta, sin bloquear.
- El ingreso de los operadores de plataforma no cambió: no tienen restablecimiento por enlace y esperan el fin de la ventana.

#### Despliegue

- Ya no se usan, y se pueden borrar: `LIMITES_CUENTAS_INICIO_SESION_POR_OPERACION`, `LIMITES_CUENTAS_REAUTENTICACION_POR_OPERACION`, `LIMITES_CUENTAS_VERIFICACION_MFA_POR_OPERACION`, `LIMITES_CUENTAS_VERIFICACION_CORREO_POR_OPERACION` y `ENLACES_FALLOS_CONSUMO_POR_EMPRESA`. Si quedan definidas, se ignoran.
- Siguen obligatorias `LIMITES_CUENTAS_REGISTRO_CLIENTE_POR_OPERACION` y `LIMITES_CUENTAS_RECLAMO_PERFIL_POR_OPERACION`, que son de capacidad.
- Desplegar la api y la web juntas, porque cambió la respuesta de `completar`.
- El aviso de privacidad no cambia por esto: no se guarda ningún dato del dispositivo.

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con `fsync` y `synchronous_commit` desactivados, datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo, una base real ni un servicio de correo.

Las pruebas nuevas están en `apps/api/test/bloqueo-titular.e2e-spec.ts`:

- veinte rondas desde IP distintas, solo con el código público, contra el ingreso, los enlaces, los códigos y el restablecimiento: el titular entra, pide su enlace y lo completa;
- la capacidad agotada rechaza el registro siguiente y no envía el restablecimiento siguiente, con la misma respuesta, y las cuentas siguen entrando;
- cinco fallos bloquean una cuenta real y una inventada con la misma respuesta, también desde otra IP, otro navegador o con una cookie inventada, y al entrar solo se crea la cookie de sesión;
- pedir el enlace o usar uno falso no quita el bloqueo; completarlo sí, y los demás contadores conservan su valor, incluidos el de una IP agotada y el de otra cuenta bloqueada;
- con MFA, el bloqueo sigue después de cambiar la contraseña y de un código errado, y se quita al completar el factor;
- el límite por identificador de D215 sigue agotado después del restablecimiento;
- con códigos nuevos, los anteriores fallan, los fallos se suman hasta el 429 y el último código correcto también se rechaza, también desde otra IP; y lo mismo con una IP agotada.

La página de la web se probó con Vitest, sin revisión visual. No se probó con passkeys ni con dispositivos reales.

Resultados finales (2026-12-16): suite e2e completa, 135 suites y 3085 de 3085 pruebas; api, 153 suites y 2334 pruebas unitarias; web, 139 archivos y 2056 pruebas; `build`, `lint`, `format:check` y tipos de la api con sus pruebas, sin errores. En la primera pasada completa fallaron dos pruebas que comprobaban los contadores por empresa retirados; se ajustaron a D224 y se repitió toda la suite.

### 8.25 Estado de los bloqueos repetidos, el enlace de registro, la capacidad y la detección (D227 a D230)

D227 a D230 están implementadas y probadas en una base desechable. Las migraciones `20270131120000_proposito_enlace_registro` y `20270131130000_enlace_registro_y_detecciones` **no se han aplicado** en la base de desarrollo ni en ninguna base real. No hubo conflicto con D80, D149, D215, D224 ni D226: ninguna cambió.

**El sistema no está listo para producción.** Faltan la aprobación sobre los bloqueos repetidos, el destino externo de las alertas y la calibración de los valores, además de lo que ya bloqueaba (sección 7.6).

#### Bloqueos repetidos (D227)

- El quinto fallo de una cuenta suma uno a `bloqueo_cuenta`. Si la misma cuenta se bloquea `DETECCION_BLOQUEOS_POR_CUENTA` veces dentro de `DETECCION_BLOQUEOS_VENTANA_MINUTOS`, suma a `bloqueos_repetidos` y sale una alerta.
- Se aplica al inicio de sesión central, la reautenticación, el MFA y la verificación de correos.
- **Riesgo que permanece:** quien conozca el código de la empresa y el correo de una persona puede bloquearla hasta 15 minutos y repetirlo. Ahora se ve, pero no se impide.
- **Pendiente de aprobación operativa antes de producción:** aceptar ese riesgo temporal, con el restablecimiento de D225 como salida, o adoptar otro factor alternativo. No está decidido, y el código no favorece ninguna opción.

#### Enlace de registro (D228)

| | Antes | Ahora |
|---|---|---|
| Secreto | Código de 6 dígitos, unos 20 bits | Token aleatorio de 256 bits |
| En la base | SHA-256 del código: con una copia de la base se podía probar el millón de valores | SHA-256 del token, imposible de recorrer |
| Vencimiento | 10 minutos | 10 minutos; 30 desde D231 (sección 8.26) |
| Usos | Uno, con cinco intentos | Uno |
| Fallos de un tercero sin el correo | Contaban contra la cuenta | Cuentan solo contra su IP |

- `POST /api/seguridad/registro-cliente/verificar` recibe `token` en lugar de `codigo`. El correo lleva a `/confirmar-registro`, en el origen central, donde la persona escribe nombre y contraseña y acepta los textos. La compra sigue en la pestaña donde empezó.
- Un enlace desconocido, vencido, usado, reemplazado, de otro propósito o de otra empresa responde el mismo 400.
- Un enlace auténtico que ya no sirve sí cuenta contra su cuenta, hasta cinco en 15 minutos. Pedir otro no borra esos fallos ni los de la IP.
- Solicitar un registro conserva sus límites: por IP, cinco por destinatario en 15 minutos, y por identificador (D215).
- Los reclamos de perfil y las separaciones siguen con código, porque D151, D164 y D177 lo aprobaron así. Exigen una sesión abierta, así que un tercero no puede gastar sus intentos.
- El valor `registro_cliente` de los códigos queda sin uso. Los códigos pendientes al desplegar dejan de servir: hay que pedir un enlace.

#### Capacidad de correos (D229)

El orden de cada solicitud es:

1. Los límites propios de la IP y del destinatario. Si están agotados, no gasta nada de la empresa.
2. La capacidad de la empresa, la de D224.
3. Si esa capacidad está agotada, solo pasa quien no la haya usado en esa ventana, con un cupo aparte llamado **excedente**. En un restablecimiento cuenta el destinatario; en un registro o un reclamo, el destinatario y la IP. Las invitaciones y los cambios de correo no usan el excedente.
4. El límite global por hora, para todas las empresas juntas.

| Variable | Qué limita |
|---|---|
| `CORREO_CAPACIDAD_GLOBAL_POR_HORA` | Solicitudes que envían correos, de todas las empresas |
| `CORREO_CAPACIDAD_EXCEDENTE_POR_HORA` | Parte del global para quien no ha usado la capacidad de una empresa agotada; debe ser menor que el global |

- En producción son obligatorias: sin ellas la api no arranca. En desarrollo, sin valor, no hay límite global ni excedente.
- *Precisado por D232 y D234 (sección 8.26):* en cada empresa, cada destinatario usa como máximo un excedente por tipo de operación en 24 horas.
- El excedente es una interpretación técnica de «reparto justo» para solicitudes que se aceptan o rechazan en el momento. No hay una cola de restablecimientos.
- La única cola compartida, la de avisos de vinculación, ya se repartía por turnos entre empresas, con un máximo global por minuto (`AVISOS_VINCULO_POR_MINUTO`, D204). No se cambió.
- Las solicitudes rechazadas conservan su respuesta: la genérica en el restablecimiento y 429 en el registro. Ninguna revela si la cuenta existe.

#### Detección (D230)

| Tipo | Se registra cuando |
|---|---|
| `identificadores_por_origen` | Una IP falla con `DETECCION_IDENTIFICADORES_POR_ORIGEN` cuentas distintas |
| `origenes_por_empresa` | `DETECCION_ORIGENES_POR_EMPRESA` IP distintas fallan contra una misma empresa |

- La ventana es `DETECCION_VENTANA_MINUTOS`. Cuentan los fallos y los intentos rechazados con 429, en cada operación por separado.
- Los contadores son huellas HMAC en `limites_plataforma`, vencen solos y admiten la rotación de D221.
- `detecciones_acceso` guarda solo totales por día, tipo y operación. `GET /api/plataforma/metricas-auditoria` los devuelve en `detecciones`.
- La alerta es `deteccion_acceso`, con `tipo`, `operacion` y `umbral`. Las iguales se agrupan para no repetirse.
- La detección corre después de responder. Si falla, no cambia la respuesta y sale `limitador_no_disponible`.
- Las cinco variables `DETECCION_*` son obligatorias en producción. Sin ellas, en desarrollo, solo se cuentan los bloqueos simples.
- **Las alertas se generan, pero todavía no se entregan fuera de la api**: no hay ningún destino externo configurado (D219).

#### Limitaciones que permanecen

- Ni las alertas ni las métricas dicen qué cuenta, IP o empresa está afectada. Saberlo exige datos que D230 no permite guardar.
- Un ataque lento, por debajo de los umbrales o repartido en más tiempo que la ventana, no se detecta.
- El inicio de sesión heredado por teléfono no pasa por esta detección.
- Muchas personas detrás de una misma IP, como el Wi-Fi de una bodega, pueden parecer un ataque si el umbral es bajo.
- Con muchas IP y muchos correos reales todavía se pueden agotar el excedente y el límite global. En ese caso no salen restablecimientos de ninguna empresa hasta que pase la ventana, y queda la alerta.
- Pedir códigos de separación suma en la operación `verificacion_correo`, lo que añade algo de ruido a esa métrica.
- `detecciones_acceso` no se purga (D213). Crece, como máximo, unas pocas filas por día.

#### Despliegue

1. Cumplir D162 y aplicar las dos migraciones con `npm run db:deploy`. La primera solo agrega el valor del tipo, que PostgreSQL no deja usar en la misma transacción.
2. Ejecutar `npm run db:roles`. Sin este paso no se registran las detecciones.
3. Definir las siete variables nuevas en producción.
4. Publicar la api y la web juntas, porque cambió la verificación del registro.

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con `fsync` y `synchronous_commit` desactivados, datos ficticios y destruido al terminar. Nunca se usó la base de desarrollo, una base real ni un servicio de correo.

- **Bloqueo y recuperación** (`bloqueo-titular.e2e-spec.ts`): el bloqueo de una cuenta no alcanza a otra de su empresa, el restablecimiento completado recupera solo esa cuenta, y pedir enlaces nuevos no reinicia los fallos de la cuenta ni de la IP. Veinte enlaces inventados no impiden verificar un registro.
- **Enlace** (`compra-central.e2e-spec.ts`): solo se guarda el hash, dura 10 minutos, se usa una vez también con dos solicitudes simultáneas, no sirve para otro propósito ni otra empresa, y todos los fallos responden igual.
- **Capacidad** (`capacidad-y-deteccion.e2e-spec.ts`): con dos instancias y solicitudes simultáneas no se pasan los topes; quien insiste no recibe más y quienes no habían pedido sí; una IP no agota los registros de las demás; y el límite global detiene el resto sin impedir iniciar sesión.
- **Detección** (el mismo archivo): se registran el bloqueo repetido, muchos identificadores desde una IP y muchas IP contra una empresa, con una sola detección por ventana; las demás cuentas siguen entrando; y no hay correos, dominios, direcciones IP ni códigos de empresa en las dos tablas, ni tampoco en las alertas.
- **Migraciones:** aplicadas sobre una base con las anteriores y datos ficticios, las filas de las 71 tablas existentes no cambiaron. El diff de Prisma solo muestra el cambio de nombre de una llave de `invitaciones_dueno`, que ya existía.

La falta de las variables en producción se probó con pruebas unitarias, no arrancando un servidor de producción. La página web se probó con Vitest, sin revisión visual. Los límites compartidos (D217), la salud (D220), la rotación (D221) y los tiempos de consulta (D222) siguen cubiertos por la suite completa, sin cambios.

Resultados finales (2026-12-16): suite e2e completa, 136 suites y 3092 de 3092 pruebas; api, 155 suites y 2352 pruebas unitarias; web, 140 archivos y 2060 pruebas; `build`, `lint`, `format:check` y tipos de la api con sus pruebas, sin errores.

Durante el trabajo, las e2e encontraron un error que las pruebas unitarias no veían: la capacidad y la detección no se conectaban al servicio de límites al arrancar. Ahora son dependencias obligatorias. Además, un caso de detección falló de forma intermitente porque una prueba anterior del mismo archivo ya había emitido la misma alerta, que se agrupa. Se separaron los umbrales y el archivo pasó 14 veces seguidas; la suite completa se repitió después de ese ajuste.

### 8.26 Estado de la vigencia del registro, el excedente por destinatario y la protección del token (D231 a D234)

D231 a D234 están implementadas y probadas en una base desechable. Hay una migración nueva, `20270201120000_vigencia_enlace_registro`. No cambió ninguna decisión anterior. **El sistema sigue sin estar listo para producción** (sección 7.6).

#### Qué existía y qué cambió

| Control | Antes | Ahora |
|---|---|---|
| Token de 256 bits, un solo uso, solo el hash en la base | Sí | Igual |
| Otro enlace invalida el anterior sin reiniciar fallos ni límites | Sí | Igual |
| Vigencia del enlace de registro | 10 minutos | **30 minutos** (D231) |
| Excedente | Una vez por destinatario en la ventana de su operación: una hora o 15 minutos | **Además, una vez en 24 horas** (D232) |
| Token solo en el fragmento (`#`), que el navegador no envía al servidor ni en `Referer` | Sí | Igual |
| Origen del enlace | `CENTRAL_ORIGEN`, nunca `Host`; un `Host` u `Origin` ajeno se rechaza | Igual, y **se comprueba otra vez antes de enviar** |
| HTTPS | Obligatorio con `NODE_ENV=production` | **En cualquier entorno**; `http` solo en el propio equipo (`localhost`, `127.0.0.1`, `::1`) |
| `Referrer-Policy: no-referrer` | Solo en la API | **También en la página web** y en los servidores de Vite |
| Scripts de terceros en la web | No había ninguno | **El build los bloquea** con una política de contenido |
| Limpieza de la URL | Al abrir la página, después de pintarla | **Antes de la primera petición** |
| Registro de errores inesperados | Guardaba la ruta con su consulta | **Guarda la ruta sin la consulta** |

#### Vigencia (D231)

- Los enlaces de 10 minutos ya emitidos conservan ese plazo. La restricción de la base acepta 10 o 30 minutos, solo para este propósito. Sin eso no se podrían usar, reemplazar ni restaurar desde una copia.

#### Excedente por destinatario (D232)

- El cupo se cuenta con `contar_limite_operacion`, en la misma tabla y con el mismo HMAC que los demás límites. La ventana empieza con la emisión y los rechazos no la alargan.
- Sigue el orden de D229: primero la IP y el destinatario, después la empresa, luego este cupo, el excedente común y el global. Si uno de los dos últimos rechaza la solicitud, el destinatario recupera su cupo.
- **Aprobado en D234:** el cupo es independiente por empresa, destinatario y tipo de operación, hasta tres correos excedentes al día por empresa. La clave del contador (`claveExcedenteDestinatario`) incluye la operación, la empresa y el destinatario, y se guarda como HMAC. La empresa es su identificador interno o, en el registro, su código, que no cambia ni se reutiliza (D133). No hubo migración. Entre empresas, la suma solo la acotan el excedente común y el límite global, ambos por hora.
- **En un reclamo cuenta el correo que recibe el código**, no la cuenta que lo pide. Hasta el 2026-12-16 la ruta contaba la cuenta, así que varias cuentas de una empresa podían enviar varios excedentes al mismo correo. La prueba HTTP lo detectó y se corrigió. La cuenta conserva su límite propio de cinco solicitudes en 15 minutos. El cupo se gasta antes de buscar el perfil, así que el 429 no revela si existe.
- **Efecto del cambio de clave al desplegar.** Los contadores de 24 horas guardados con la clave anterior, sin la empresa o, en un reclamo, con la cuenta, no se consultan y vencen solos. Durante las 24 horas siguientes al despliegue, quien ya había usado su excedente podría recibir uno más por empresa y operación. Los límites por IP, el excedente común y el global siguen vigentes. No hay estrategia de transición; agregar una exige documentar antes su impacto en D234.
- **Por qué un cupo por operación.** Compartirlo entre restablecimiento, registro y reclamo revelaría si una cuenta existe: un restablecimiento solo gasta cupo si la cuenta existe, y el registro responde 429 al agotarse.
- El cupo se gasta al autorizar la solicitud. Si después falla el proveedor, no se devuelve.
- Los reclamos por teléfono no envían correo y no usan este cupo.
- Rotar `LIMITES_CLAVE` exige conservar la clave anterior hasta 24 horas, lo que duran estos contadores. La API ya no arranca en producción si se retira antes (D221).

#### Protección del token (D233)

- La comprobación del origen, la política de `Referer` y la limpieza de la URL protegen todos los enlaces de cuenta, no solo el de registro.
- La página guarda el token solo en memoria. Si se recarga, hay que volver a abrir el enlace del correo, que sigue sirviendo si no se ha usado.
- Se interpretó «limpiar después de intercambiarlo» como pasar el token a memoria y limpiar la URL de inmediato, antes de enviarlo. Esperar a la respuesta lo dejaría más tiempo en la barra y en el historial.
- El token viaja una vez, en el cuerpo de la petición de verificación.
- La política de contenido (`script-src 'self'; object-src 'none'; base-uri 'none'`) está en la página del build, así que se aplica a toda la web. No limita imágenes ni estilos.

#### Pendiente de validar

Con el proveedor de correo real:

- **Desactivar el seguimiento de clics y de aperturas.** Si el proveedor reescribe los enlaces, recibe el token.
- Que entregue el enlace completo, con su fragmento, en texto plano.
- Que sus registros y paneles no muestren el contenido de los mensajes, o quién puede verlo y por cuánto tiempo.

Con el alojamiento de la web, que no está elegido:

- Que envíe `Referrer-Policy: no-referrer` como cabecera. Hoy, fuera de Vite, solo lo garantiza la página.
- Que no inserte scripts ni analítica, y que redirija de `http` a `https`.

Con navegadores reales: la ausencia de `Referer` y la política de contenido **no se probaron en un navegador**.

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con `fsync` y `synchronous_commit` desactivados, datos ficticios y dobles del proveedor. No se envió ningún correo real.

- **Vigencia:** el enlace sirve a los 29 minutos y no a los 30; se usa una vez, también con dos solicitudes simultáneas; otro enlace invalida el anterior; los de 10 minutos se pueden usar y reemplazar, y la base rechaza otros plazos.
- **Excedente** (D232, D234): con seis solicitudes simultáneas por operación, en dos instancias, el mismo destinatario obtiene una emisión por cada una de las tres operaciones en una empresa; una hora después no obtiene más en ella, pero sí una por operación en otra. A las 24 horas recupera el cupo. La base no contiene el correo.
- **Global entre empresas** (D234): con solicitudes simultáneas de varias empresas para un mismo destinatario, la suma de ordinarias y excedentes se detiene en el límite global.
- **Otros límites:** una IP agotada recibe 429 y no usa el excedente; con el global agotado no sale el correo y el destinatario conserva su cupo.
- **Token:** no aparece en la salida de la API, ni su hash, con enlaces rechazados, un error inesperado y un proveedor que falla incluyendo el mensaje en su error. Tampoco en las respuestas.
- **Origen:** `Host` ajeno, 404; `Origin` ajeno, 403; ninguno envía nada. Una base de otro dominio, con otro puerto o con `http` se rechaza antes de llegar al proveedor.
- **Web:** la dirección está limpia en la primera petición; el token solo va en el cuerpo de la verificación y no queda en el almacenamiento, el historial ni la consola. El servidor de vista previa del build respondió con `Referrer-Policy: no-referrer`.
- **Migración:** aplicada sobre una base con las anteriores y datos ficticios, no cambió filas en 72 tablas. El diff de Prisma solo muestra el cambio de nombre de una llave de `invitaciones_dueno`, que ya existía.

Resultados finales (2026-12-16): suite e2e completa, 137 suites y 3101 de 3101 pruebas; API, 155 suites y 2362 pruebas unitarias; web, 142 archivos y 2064 pruebas; `build`, `lint`, `format:check` y tipos de la API con sus pruebas, sin errores.

Después de separar el excedente por empresa (D234, 2026-12-16): suite e2e completa, 137 suites y 3102 de 3102 pruebas; API, 155 suites y 2363 pruebas unitarias. La web no cambió y sus pruebas no se repitieron. Al quitar la empresa o la operación de la clave, las pruebas nuevas fallan, como se esperaba.

Verificación por HTTP de D234 (2026-12-16, `capacidad-por-empresa.e2e-spec.ts`): recorre `POST /api/seguridad/registro-cliente`, `POST /api/seguridad/restablecimiento` y `POST /api/ventas/compra/reclamos/correo` con dos empresas, el mismo destinatario, dos instancias y solicitudes simultáneas.

- En cada empresa llega un excedente por operación; gastar el de una no gasta el de las otras, y vuelve a las 24 horas.
- El límite global suma las dos empresas. Si rechaza, no sale el correo y el destinatario conserva su cupo.
- Las respuestas son las genéricas: 202 siempre en el restablecimiento, y 202 o 429 en las otras dos. El correo no aparece en las respuestas, los registros de la API ni los contadores.
- La prueba falla si se quita la empresa, la operación, el cupo de 24 horas o el límite global.

Resultados: suite e2e completa, 138 suites y 3105 de 3105 pruebas; API, 155 suites y 2364 pruebas unitarias.

- En una pasada completa de la web falló una prueba de `PaginaCobros.completadas.test.tsx`, que este cambio no toca. Pasó en cinco repeticiones aisladas y en la siguiente pasada completa. Es intermitente y su causa no se investigó.
- Una prueba e2e de notificaciones push (`rls-usuarios`) necesitaba claves VAPID en el entorno; la suite se ejecutó con claves efímeras. Corregido con D245: `test/entorno-e2e.ts` define siempre claves de prueba fijas.

**Contacto con la base de desarrollo.** Durante la comprobación de la migración, un `prisma migrate deploy` y un `prisma migrate diff` se conectaron por error a la base de desarrollo, porque `DATABASE_URL_MIGRACIONES` del `.env` tiene prioridad sobre `DATABASE_URL`. El primero respondió que no había migraciones pendientes, así que no aplicó nada; el segundo solo lee. Esa respuesta indica que la base de desarrollo **ya tenía aplicadas todas las migraciones, incluida la nueva**, aunque las secciones anteriores digan lo contrario. No se consultó cuándo ni quién las aplicó. Por eso `20270201120000_vigencia_enlace_registro` no debe editarse. Para apuntar Prisma a otra base hay que definir las dos variables.

### 8.27 Estado de la entrega 9 (migración de las cuentas actuales, D134 y D147)

**Estado vigente desde D296: retirada.** No se ejecutará la migración de cuentas ni se conservará su migrador, sus tablas, sus enlaces o sus decisiones como requisitos vigentes. No hay usuarios ni datos reales que deban conservarse. Las subsecciones que describen el procedimiento anterior quedan como historial y no autorizan ejecutar esos comandos. El retiro del esquema se hace con `20270218120000_retiro_acceso_telefono`; no se editan las migraciones anteriores.

**Estado: implementada y probada en una base desechable con datos ficticios.** No se ha ejecutado en ningún entorno. Las migraciones `20270202120000_proposito_migracion_cuenta` y `20270202130000_migracion_cuentas_empresa` **no se han aplicado** en la base de desarrollo ni en ninguna base real (D162 antes de desplegar). Los tres puntos que faltaban se aprobaron como D235 a D237, D238 amplía después el alcance de D237, D239 define cómo se comprueba la identidad y D240 exige una matriz de evidencia aprobada. D235, D236 y D244 a D251 están implementadas y probadas en una base desechable. La recuperación central de D237 a D243 está implementada, **sin probar ni desplegar**, y solo para cuentas con las pruebas de D284 (sección 8.30).

#### Qué cambia para cada cuenta

La migración no mueve datos. Cada cuenta ya pertenece a una empresa; lo que le falta para la entrada central es un correo verificado.

| Situación | Cuándo | Qué ocurre |
|---|---|---|
| `invitable` | Activa, con un correo bien escrito y sin verificar | Recibe una invitación de 72 horas |
| `sin_correo` | Activa, sin correo | **Bloqueada para revisión.** La persona puede agregarlo con su sesión y su contraseña (`POST /api/seguridad/perfil/correo`, de la entrega 7) |
| `correo_no_valido` | Activa, con un correo mal escrito | Igual que la anterior |
| `verificada` | Ya tiene el correo verificado | Nada. En su primer acceso central acepta los textos vigentes (D235) |
| `inactiva` | Desactivada | Nada: no se invita ni se reactiva |
| `pendiente_activacion` | Invitada y todavía sin activar | Nada: sigue con su propia invitación |

- «Bloqueada» significa que no tiene acceso central. Esas cuentas conservan el acceso heredado por teléfono (D292).
- Ninguna orden asigna, corrige ni verifica un correo. Tampoco compara teléfonos ni cuentas de empresas distintas: un mismo correo o teléfono en dos empresas son dos cuentas, y cada una se migra por separado.

#### Aceptar la invitación

- Usa la página `/activar-cuenta` y las rutas de activación que ya existían. La web no cambió.
- La persona confirma su nombre, elige una contraseña nueva y acepta los textos (D138). En la misma transacción se verifica el correo. La cuenta conserva su identificador, rol, perfil, teléfono y fecha de activación.
- **Al aceptar se cierra el acceso por teléfono de esa cuenta** (D292, sección 8.32), también con la contraseña nueva. La anterior deja de servir.
- Las cuentas administrativas completan el MFA antes de tener sesión.
- El enlace deja de servir si se usa, vence, la cuenta se desactiva, su correo cambia o ya se verificó.

#### Órdenes

`npm run cuentas:migrar -- <orden> --base <nombre> --empresa <código>`

| Orden | Qué hace |
|---|---|
| `preparar` | Registra la situación de cada cuenta, el perfil vinculado y los conteos iniciales. Exige `--copia <referencia>` o `--datos-ficticios` (D214) |
| `invitar` | Envía las invitaciones que faltan. Se puede repetir |
| `comprobar` | Compara con los datos iniciales y guarda el resultado |
| `revertir` | Anula las invitaciones pendientes y cierra la migración de esa empresa |

- `--base` debe coincidir con la base conectada; si no, no hace nada. **La orden lee `apps/api/.env`:** para un ensayo hay que definir antes en el entorno las variables de conexión de la base desechable.
- Termina con 0 si todo está bien, 1 si se detuvo y 2 si hay diferencias o faltan invitaciones.
- Muestra identificadores y totales, nunca correos, teléfonos ni enlaces.
- `--copia` solo guarda la referencia. El programa no puede comprobar que la copia exista ni que se haya restaurado.
- `invitar` respeta la capacidad de correos por empresa y global. Al agotarla se detiene e informa cuántas faltan. Si falla un envío, anula esa invitación y se detiene.
- `invitar` se detiene antes de empezar sin `CENTRAL_ORIGEN`, textos legales o canal de correo, o con el correo en pausa.

#### Comprobación

- `comprobar` calcula una huella de las filas que existían al preparar: usuarios, perfiles, pedidos, detalles de pedidos entregados, facturas, pagos, devoluciones, cuadres, movimientos, historial de estado de perfiles y aceptaciones. Solo incluye columnas que el uso normal no cambia, así que se puede seguir trabajando.
- También avisa si un perfil cambió de cuenta, salvo que lo haya separado el soporte central.
- **Conviene ejecutar `preparar` sin uso del sistema.** Una venta que se guarde en ese instante puede aparecer después como una diferencia que no es un error.
- Los resultados quedan en `migraciones_cuentas`, `migraciones_cuentas_detalle` y `comprobaciones_migracion_cuentas`: con RLS, sin borrado y sin cambios, salvo pasar una migración a `revertida`.

#### Reversión

1. **Por empresa (D236):** `revertir` anula las invitaciones pendientes. Quien no aceptó queda como estaba. Quien ya aceptó conserva su correo verificado, su contraseña nueva y sus aceptaciones, y entra solo por el acceso central: su teléfono sigue cerrado (D292). Después se puede preparar otra vez.
2. **Del esquema:** `apps/api/prisma/reversiones/20270202130000_migracion_cuentas_empresa.sql`, solo antes de preparar la primera empresa. Después se detiene sin cambios, porque borraría el registro.
3. **De los datos:** restaurar la copia de D214. No forma parte de revertir una empresa (D236): es una recuperación ante un desastre, afecta a toda la base y pierde todo lo posterior a la copia.

#### Procedimiento para un entorno con datos reales

1. Configurar los textos legales ya revisados por un profesional jurídico (D140, D150, D235) y cumplir las condiciones de la sección 7.6.
2. Comprobar el historial de migraciones (D162). Hacer la copia y probar su restauración (D214).
3. Ensayar todo en un entorno aislado con datos ficticios.
4. Aplicar las migraciones y asignar código a las empresas que no lo tengan (D153). Una empresa suspendida no se puede preparar.
5. Por cada empresa: `preparar`, `invitar`, `comprobar`. Seguir con la siguiente solo si el resultado es correcto; si no, `revertir` e investigar.
6. Revisar las cuentas bloqueadas que informa la orden. Quien todavía entra por teléfono puede agregar o corregir su correo con su sesión. Las que no tengan correo, sesión ni factores, o tengan un correo que la persona no puede verificar, solo se recuperan con las pruebas de D284; sin ellas no hay vía (D287) y conservan el acceso por teléfono (D292).

#### Riesgo que conviene conocer

Los correos actuales los escribió otra persona y nunca se verificaron. Si uno está mal escrito y pertenece a alguien más, esa persona recibe la invitación y, si la acepta, se queda con la cuenta: la contraseña anterior deja de servir. D147 aprueba invitar a esos correos, y un administrador no puede corregirlos (D123). Conviene que cada empresa pida a su personal revisar su correo antes de `invitar`; quien lo encuentre mal lo cambia con su sesión.

#### Decisiones aprobadas después de implementar (D235 a D251)

> **Precisada por D284 a D292 (2026-12-19, secciones 8.30 a 8.32).** La matriz de evidencia está aprobada y la recuperación central está implementada, sin probar ni desplegar. No hay vía excepcional para quien no tenga las pruebas (D287).

Esta entrega dejó tres casos sin regla, que se aprobaron el 2026-12-16 como D235 a D237. Con la misma fecha, D238 amplía el alcance de D237, D239 define cómo se comprueba la identidad y D240 exige una matriz de evidencia aprobada:

| Decisión | Estado en el código |
|---|---|
| D235, aceptaciones en el primer acceso central | Implementada y probada en una base desechable. Textos pendientes de revisión jurídica |
| D236, reversión después de la aceptación | Implementada |
| D237, revisión central sin correo, sesión ni factores | **En parte, sin probar** (sección 8.30). Solo para cuentas con las pruebas de D284; las demás no tienen vía (D287) |
| D238, alcance de esa revisión con el correo sin verificar o sin control demostrable | **En parte, sin probar.** Con el mismo límite |
| D239, comprobación de identidad en recuperaciones centrales | **En parte, sin probar.** Permisos propios, auditoría y dos personas distintas. Solo valen las pruebas de D284: no hay revisión de documentos. Equipo sin designar |
| D240, matriz de evidencia aprobada | **Cumplida** con D284 y D285; implementada, sin probar |
| D241, contacto de recuperación y evidencia corroborativa | **Implementada, sin probar** (sección 8.30). No hay vía excepcional (D287) |
| D242, registro y uso del contacto de recuperación | Registrarlo y cambiarlo, con D245, **probado en una base desechable**. Usarlo para recuperar la cuenta, **implementado, sin probar** |
| D243, AAL2 como objetivo de las cuentas administrativas | Códigos guardados corregidos, con el tope de D244. Recuperación con dos pruebas **implementada, sin probar**. El sistema no se ha evaluado frente a AAL2 |
| D244, límite de fallos consecutivos de los códigos guardados | Implementada; migración sin aplicar en ninguna base real |
| D245, correos de recuperación | **Implementada** y probada en una base desechable; migración sin aplicar en ninguna base real. La recuperación que los usa está implementada, sin probar. La unicidad entre cuentas la fija D246 |
| D246, unicidad de las direcciones | **Implementada** en la base y la API; migración sin aplicar en ninguna base real |
| D247, invitaciones y conflictos de direcciones | **Implementada** en la API y la web, sin migración. Los conflictos de quien no pueda autenticarse dependen de la recuperación central, sin probar y solo con las pruebas de D284 |
| D248, invitaciones y registro heredado sin revelar correos | **Implementada** en la API y la web, sin migración. Probada en una base desechable. Precisada por D249 a D251: el registro heredado y `…/invitaciones/anular` se retiraron |
| D249, registro de clientes solo por correo | **Implementada**, sin migración. Probada en una base desechable |
| D250, solicitudes de invitación | **Implementada** en la API y la web. Migración sin aplicar en ninguna base real; retención sin definir |
| D251, rol de las invitaciones | **Implementada**. Probada en una base desechable, también con solicitudes simultáneas |

**D235.** Sin las aceptaciones vigentes no se crea ninguna sesión central. Usa la tabla `aceptaciones_cuenta` y las versiones `CUENTAS_TERMINOS_*` y `CUENTAS_AVISO_TRATAMIENTO_*` de la entrega 7; no necesitó migraciones.

| Momento | Qué ocurre si falta una aceptación |
|---|---|
| Entrada sin MFA | Con la contraseña correcta responde 409 con `codigo: "aceptaciones_pendientes"` y los textos que faltan. La web los muestra y repite la entrada con `aceptaciones: { terminos, avisoTratamiento }` |
| Entrada con MFA, o restablecimiento que abre el MFA | El ingreso pendiente informa los textos en `GET /api/seguridad/mfa/ingreso`. Se aceptan antes de ver los factores y viajan con la confirmación del factor. Sin ellas responde 409, sin guardar el factor ni gastar el código |
| Sesión central ya abierta | Responde 401 y la sesión queda cerrada. La persona vuelve a entrar y acepta |
| Textos sin configurar | 503 en la entrada, en el ingreso con MFA y en las sesiones abiertas. Nadie entra por el acceso central |

- Solo se pide lo que falta. Si cambia la versión de un texto, se pide ese texto y se conserva el registro anterior. **Publicar una versión nueva cierra las sesiones centrales abiertas** a medida que se usan.
- La aceptación se registra en la misma transacción que crea la sesión o confirma el factor, con la cuenta bloqueada: dos entradas simultáneas no la repiten. Guarda empresa, cuenta, finalidad, versión y fecha.
- La creación de la sesión lo comprueba siempre, sea cual sea la ruta. Una contraseña incorrecta recibe el 401 genérico, sin textos.
- La activación por invitación y el registro de clientes no cambiaron: quien ya aceptó ahí la versión vigente no la acepta otra vez.
- **El acceso heredado por teléfono no pide aceptaciones**, porque no es acceso central. Solo lo conservan las cuentas que no completaron su transición (D292).

**La revisión jurídica de los textos sigue pendiente (D140, D150):** no hay textos definitivos y las pruebas usan versiones ficticias. Sin ella no se puede habilitar producción.

**D236.** Qué cambia al revertir una empresa:

| Se revierte | Permanece |
|---|---|
| Las invitaciones pendientes dejan de servir | El correo verificado de quien ya aceptó |
| La migración de la empresa queda cerrada como `revertida` | La contraseña que estableció, solo para el acceso central (D292) |
| | Sus aceptaciones, sus datos, su perfil, sus pedidos y su historial |
| | Las cuentas que no aceptaron, tal como estaban |
| | El registro de la migración y de sus comprobaciones |

El hash anterior no se guarda, así que no se puede restaurar. Después de revertir, la empresa se puede preparar otra vez.

**D237.** Quien revisa un caso y quien lo aprueba son personas distintas, del soporte central y nunca de la empresa (D86). Mientras el caso no se complete, la cuenta sigue bloqueada para el acceso central. La comprobación de identidad la define D239. Los plazos de retención y las personas concretas siguen sin definir.

**D238.** La misma revisión se aplica a estos casos, según D237 y D238:

| Caso | Por qué llega a la revisión |
|---|---|
| Sin correo, sesión ni factores | No hay adónde enviar un enlace ni forma de reautenticar (D237) |
| Correo guardado y sin verificar | La persona no puede completar la verificación, por ejemplo porque está mal escrito o es de otra persona (D238) |
| Correo que la persona ya no controla, sin sesión ni factor válido | No puede usar el cambio de correo de D135 (D238) |

Quien sí recibe y acepta la invitación verifica su correo por esa vía (D147) y no necesita la revisión.

**D239.** Con qué se comprueba la identidad en una recuperación central:

| Medio | Qué vale |
|---|---|
| Sesión activa o factor previamente verificado | Se intenta usar primero |
| Evidencia independiente que ya existía antes de la solicitud | Sin sesión ni factores, es la base para que dos personas autorizadas distintas revisen y aprueben |
| Documento de identidad, revisado presencialmente | Último recurso, solo si es necesario. No se conserva copia |
| Llamada al teléfono heredado o confirmación de un Administrador de la empresa | Solo corroboran. Ni por separado ni juntas bastan para aprobar |
| Verificación de un correo nuevo | Demuestra control de ese correo, no la titularidad de la cuenta |

- **Quién:** un equipo de Almacenity, separado de los Administradores de las empresas, con permisos limitados y auditoría y sin acceso general a datos comerciales.
- **Si no se puede comprobar la identidad:** la recuperación no se aprueba. La cuenta conserva el acceso heredado mientras exista, no obtiene acceso central y no se le retira el teléfono hasta resolver el caso.
- **Evidencia independiente:** D239 no enumera qué evidencia concreta cumple esa condición; la fijó D284. Aunque D239 menciona el documento de identidad como último recurso, D287 no permite dar acceso con solo un documento y el sistema no tiene cómo presentarlo.

**D240.** Ninguna recuperación se aprueba con criterios improvisados. La matriz aprobada es la de D284 (sección 8.30):

| Perfil | Evidencia exigida |
|---|---|
| Empleado | Código a un contacto de recuperación, con las condiciones de D242 y D245 |
| Administrador de tienda | Código a un contacto de recuperación (D242) y, además, un código de recuperación guardado (D243) |
| Administrador de la empresa | Código a un contacto de recuperación (D242) y, además, un código de recuperación guardado (D243) |
| Administrador único de una empresa | Las mismas dos pruebas, con un contacto independiente de la empresa según D289 y D290 |

En todos los casos aprueban dos personas distintas del soporte. Está implementada, sin probar. La propuesta original se conserva como historial en `propuesta-matriz-evidencia.md`. Las cuentas de clientes y las de la clase `desarrollador` quedan fuera (D288).

**D241.** Qué vale cada evidencia de la propuesta, según lo confirmaron D284 y D285:

| Evidencia | Papel |
|---|---|
| P1, P3, P5 y P7: código a un contacto de recuperación | Puede servir como vía solo si el contacto se registró y verificó antes de la solicitud y no es el que se intenta cambiar. El del Administrador único (P7) debe ser independiente de la empresa |
| P2, P4, P6 y P8: documentos laborales, historial de rol, responsable registrado y registros públicos | Solo corroboran. No bastan para aprobar |

- **Sin factor ni contacto verificado previamente:** la cuenta sigue bloqueada para el acceso central y conserva su acceso heredado por teléfono. La aprobación de dos personas no suple la evidencia que falta.
- **Consecuencia actual:** quien ya perdió el acceso sin haber registrado un contacto no se puede recuperar. D287 resolvió que no hay vía excepcional.

**D242.** Cómo se registra, se cambia y se usa el contacto de recuperación:

| Momento | Qué se exige |
|---|---|
| Registrarlo | Tener todavía acceso a la cuenta, reautenticarse y verificar el contacto |
| Cambiarlo | Reautenticarse, verificar el nuevo y notificar el cambio a los contactos pertinentes |
| Usarlo para recuperar la cuenta | Que se haya registrado y verificado antes de la solicitud y no sea el que se intenta cambiar. El código puede bastar como evidencia, pero siempre revisan y aprueban dos personas distintas del soporte |

D245 resolvió los detalles que D242 dejó abiertos: la espera, los factores, quién recibe los avisos, el tipo de contacto y la sesión heredada. D289 y D290 fijaron cómo se comprueba que el contacto del Administrador único es independiente de la empresa (sección 8.31). Si una dirección puede pertenecer a más de una cuenta lo resolvió D246.

**D243.** AAL2 es el nivel objetivo del Administrador de la empresa, el Administrador de tienda y el Administrador único. Así limita D242:

| Cuentas | Evidencia exigida | Aprobación |
|---|---|---|
| Empleados sin rol administrativo | Código al contacto de recuperación (D242) | Dos personas distintas del soporte |
| Administrador de la empresa, Administrador de tienda y Administrador único | Código al contacto de recuperación **y** código de recuperación guardado, de un solo uso | Las mismas dos personas, además de las dos pruebas |
| Clientes y clase `desarrollador` | Fuera de alcance (D288) | No aplica |

**Códigos guardados: primera parte de D243, implementada** y probada en una base desechable. Corrige los códigos de la entrega 6 para que sirvan como una de las dos pruebas. Esa primera parte no incluía la recuperación ni el proceso del soporte, que llegaron con D284 a D288 (sección 8.30); el contacto de D242 llegó con D245.

| Requisito de NIST SP 800-63B-4 | Antes | Ahora |
|---|---|---|
| Al menos 64 bits de un generador aprobado (4.2.1.1, 3.2.12) | 80 bits de `randomBytes`, el generador criptográfico de OpenSSL | Igual. No se usa un módulo con validación FIPS ni se afirma esa validación |
| Hash con sal y función aprobada para contraseñas (3.1.1.2) | SHA-256 sin sal | PBKDF2-HMAC-SHA-256, 600.000 iteraciones y sal aleatoria de 16 bytes por código. El esquema, el costo y la sal se guardan con el hash |
| Un solo uso (4.2.1.1) | Atómico para el código, pero la sesión se creaba después y podía fallar con el código ya gastado | El código, su reemplazo y la sesión (o el cambio pedido) se confirman en una sola transacción |
| Límite de intentos (3.2.2) | Cinco fallos por cuenta en 15 minutos y un límite por IP | Lo mismo y, además, un tope de 100 fallos consecutivos que deshabilita el conjunto de códigos (D244) |
| Código nuevo después de usar uno (4.2.1.1) | No | Se entrega en la misma respuesta, con `Cache-Control: no-store`; los demás siguen vigentes |
| Aviso a la persona (4.6) | No | Correo a la dirección verificada al usar un código y al generar una lista nueva, sin códigos ni enlaces. **Cumple solo en parte** (ver abajo) |

Cómo funciona:

- **Dónde aplica:** al entrar con un código, al reautenticarse para cambiar factores, al pedir el cambio de correo y al pedir o retirar la separación del perfil.
- **Si algo falla:** si no se puede guardar el reemplazo, abrir la sesión (por ejemplo, la sexta) o hacer el cambio pedido, todo se deshace y el código sigue sirviendo.
- **Si el correo falla o está en pausa:** la persona entra igual, porque ya tiene el reemplazo. El aviso se pierde.
- **Excepción:** al preparar otra app, agregar una llave o pedir el cambio de correo, el código se gasta antes del paso siguiente. La respuesta ya trae el reemplazo.
- **Códigos anteriores:** los guardados con SHA-256 siguen sirviendo una vez, porque no se pueden convertir y borrarlos dejaría a personas sin acceso. Su reemplazo usa el formato nuevo. **La recuperación de D243 debe aceptar solo códigos con el formato nuevo.**
- **Migración:** `20270203120000_codigos_recuperacion_con_sal` solo amplía la restricción del formato y no cambia filas. **No se ha aplicado** en la base de desarrollo ni en ninguna base real. Debe aplicarse antes de desplegar esta versión de la API: sin ella, crear o reemplazar códigos falla. Su reversión se niega si ya hay códigos con el formato nuevo.
- **Fuera de alcance:** los códigos de los operadores de plataforma no cambiaron.

**D244. Límite de fallos consecutivos, implementado.** El contador está en `usuarios.codigos_recuperacion_fallos`, en la misma fila que se bloquea al canjear un código.

| Situación | Contador |
|---|---|
| Código equivocado, ya usado o mal escrito, al entrar o al reautenticarse | Suma uno, hasta 100 |
| Intento rechazado por el freno de 15 minutos (429) | No cambia: el código no se comprueba |
| Código válido que completa el ingreso o el cambio | Vuelve a cero, en la misma transacción |
| Código válido cuya operación se deshace, por ejemplo por la sexta sesión | No cambia |
| Generar una lista nueva después de reautenticarse con una passkey o TOTP | Vuelve a cero |
| Esperar, entrar con otro factor, restablecer la contraseña o recibir códigos al configurar un primer factor | No cambia |

- **Con 100 fallos:** un código correcto responde lo mismo que uno equivocado, sin indicar que el conjunto está deshabilitado. La cuenta, las passkeys y el TOTP siguen funcionando.
- **Solicitudes simultáneas:** la suma es una sola sentencia que no pasa de 100. El canje vuelve a comprobar el tope con la cuenta bloqueada, así que un código correcto que llega después del fallo 100 no entra.
- **Lista nueva con un código válido como reautenticación:** también deja el contador en cero, porque ese código ya lo reinició. Con el conjunto deshabilitado, ningún código sirve para reautenticarse.
- **Qué ve la persona:** `GET /api/seguridad/mfa` agrega `codigosRecuperacionDeshabilitados` y, en ese caso, informa cero códigos disponibles. La página «Seguridad de la cuenta» lo explica y solo ofrece confirmar con otro factor. Durante el ingreso, después de la contraseña, solo se informan cero códigos disponibles.
- **Sin otro factor:** no hay ruta que vuelva a habilitar el conjunto y el acceso central sigue bloqueado. Con el conjunto deshabilitado tampoco se puede usar la recuperación central, y D287 no ofrece otra vía.
- **Riesgo que queda:** quien conozca la contraseña puede agotar los 100 fallos, en unas cinco horas por el freno de 15 minutos, y dejar a la persona sin códigos, pero no sin sus otros factores.
- **Alcance:** vale para toda cuenta de empresa con códigos, también de clientes y de la clase `desarrollador`. Los códigos de los operadores de plataforma no cambiaron.
- **Migración:** `20270204120000_limite_fallos_codigos_recuperacion` agrega la columna en cero y su restricción de 0 a 100. **No se ha aplicado** en la base de desarrollo ni en ninguna base real. Va antes que esta versión de la API, que sin ella falla al consultar usuarios. Su reversión se niega si hay fallos registrados.

Lo que falta en los códigos guardados:

- **Aviso sin garantía de entrega.** Se envía una vez, sin cola ni reintentos, como el aviso de cambio de correo. Falta decidir si debe reintentarse.
- **Contacto de ayuda.** NIST 4.6 pide indicar cómo rechazar un cambio que la persona no hizo, con datos de contacto. No existe un contacto del soporte que incluir. Las direcciones de aviso ya pueden ser varias (D245).
- **Cuentas sin correo verificado.** Con el acceso heredado pueden usar un código, pero no reciben el aviso: no hay un canal verificado.
- **Respuesta perdida.** Si la conexión se corta después de confirmar, el reemplazo no se vuelve a mostrar. Los demás códigos sirven y se puede generar una lista nueva.
- **Clave secreta adicional.** NIST la recomienda, sin exigirla, para el hash. No se implementó.

Pruebas: `test/codigos-recuperacion-cuentas.e2e-spec.ts` cubre el uso simultáneo, los intentos agotados, el reemplazo, el aviso, los fallos a mitad de la operación, el formato anterior, el aislamiento entre empresas, los registros sin códigos y la reversión. Resultados de la primera parte (2026-12-17): suite e2e completa, 141 suites y 3170 pruebas; API, 160 suites y 2449 pruebas unitarias, después de una primera corrida con un tiempo agotado en `canal-correo.spec.ts`, ajeno a este cambio, que no se repitió; web, 143 archivos y 2081 pruebas; `build`, `lint`, `format:check` y tipos, sin errores. Sin revisión visual de las pantallas.

Pruebas de D244, en el mismo archivo: fallos repartidos entre códigos, freno de 15 minutos independiente, esperar o recibir códigos sin borrar los fallos, deshabilitación exactamente en 100, passkeys y TOTP vigentes, reinicio con un código válido y con una lista nueva, concurrencia, rutas alternativas sin otro factor y reversión.

Resultados (2026-12-17):

- **E2e completa:** 141 suites; 3182 de 3183 pruebas. La única que falló, la suscripción push de `rls-usuarios.e2e-spec.ts`, es ajena a D244: necesita claves VAPID que ese entorno no tenía. Con claves ficticias pasó. Desde D245 la suite define sus propias claves de prueba.
- **Suite de los códigos:** 31 pruebas. En una corrida, una de las nuevas superó los 5 segundos que Jest da por omisión; con 30 segundos pasó tres veces seguidas.
- **API:** 160 suites y 2451 pruebas unitarias.
- **Web:** 143 archivos y 2083 pruebas en la segunda corrida. En la primera, bajo carga, falló una de `PaginaCobros.completadas.test.tsx`, ajena al cambio, que después pasó tres veces sola.
- **`build`, `lint`, `format:check` y tipos:** sin errores. Sin revisión visual de las pantallas.

**D245. Correos de recuperación, implementados en parte.** Código en `seguridad/correos-recuperacion/`; pantalla en «Correo de acceso».

| Paso | Qué exige y qué hace |
|---|---|
| Pedir (`POST /api/seguridad/correos-recuperacion`) | Sesión central y contraseña; si la cuenta tiene passkey o TOTP, también ese factor, obligatorio en las administrativas. Envía un código de seis dígitos a la dirección nueva, que vence en 10 minutos y admite cinco intentos. Nada cambia todavía |
| Confirmar (`POST …/confirmar`) | Sesión central y el código. La dirección queda verificada y empieza la espera de 24 horas |
| Consultar (`GET …`) | Sesión central. Muestra las direcciones enmascaradas, como `r***@dominio`, y su situación |

Qué ocurre con la dirección anterior al cambiarla:

| Situación de la anterior | Hasta cuándo sirve |
|---|---|
| Ya se podía usar | Hasta que la nueva cumpla sus 24 horas |
| Todavía estaba en espera | Se retira al verificar la nueva y nunca llega a servir. Si a su vez reemplazaba a otra que sí servía, esa se mantiene hasta que la nueva pueda usarse |

- **Alcance:** cuentas de clase `dueno` y `empleado`. Los clientes y la clase `desarrollador` reciben 403, y la base lo impide también.
- **Cantidad:** hasta dos direcciones por cuenta, sin contar la que se está reemplazando. D245 exige dos como mínimo para las administrativas. El tope de dos, y aplicarlo al resto del personal, es un valor técnico. Registrarlas no es obligatorio.
- **Los códigos de recuperación guardados no sirven para reautenticarse aquí.** Si sirvieran, quien tuviera la contraseña y un código guardado podría registrar su propio correo y reunir las dos pruebas de D243 con una sola.
- **Concurrencia:** cada operación bloquea la fila de la cuenta. Hay un solo pendiente por cuenta, y un código nuevo invalida el anterior.
- **La base fija las horas:** un trigger calcula la verificación y la disponibilidad con su propio reloj y exige un código usado en esa misma transacción. Nadie acorta la espera ni reactiva una dirección con un `UPDATE` común.
- **Auditoría:** `correos_recuperacion_historial` guarda cada solicitud, anulación, verificación y reemplazo. La escribe un trigger, es inmutable y no contiene la dirección. No hay pantalla para consultarla.
- **Correo de acceso:** no puede coincidir con una dirección de recuperación vigente de la misma cuenta, en ningún sentido. D246 lo extiende a todas las cuentas de la empresa.
- **Avisos:** al agregar o cambiar se escribe al correo de acceso verificado, a las direcciones verificadas vigentes y a la nueva. Los avisos que ya existían (código guardado usado, lista nueva y cambio del correo de acceso) también llegan ahora a las direcciones de recuperación.
- **Pausa del correo:** pedir y confirmar responden 503 sin cambiar nada, como en D207 y D208.
- **Para la recuperación futura:** `CorreosRecuperacionService.correoParaRecuperar` solo devuelve una dirección verificada, vigente y que ya había cumplido la espera cuando se hizo la solicitud, e indica si la cuenta exige además el código guardado. **Ninguna ruta la usa todavía.** Desde D284 la usa la recuperación central (sección 8.30).
- **Migración:** `20270205120000_correos_recuperacion_cuenta`, aditiva. **No se ha aplicado** en la base de desarrollo ni en ninguna base real. Va antes que esta versión de la API, que sin ella falla al canjear códigos guardados, generar una lista nueva o cambiar el correo de acceso. Su reversión se niega si hay alguna dirección registrada.

**D246. Unicidad dentro de la empresa, implementada.** Resuelve lo que D245 dejó abierto: si una dirección podía pertenecer a más de una cuenta.

Los correos de acceso están en `usuarios` y los de recuperación en `correos_recuperacion_cuenta`. Un índice único cubre una sola tabla, así que no puede impedir un choque entre las dos. Por eso cada dirección en uso ocupa una fila de `direcciones_correo_empresa`, cuya llave primaria es `(empresa_id, correo)`:

- **Por qué no hay duplicados:** la unicidad la da el índice de esa llave. Si dos transacciones ocupan la misma dirección a la vez, la segunda espera a la primera y falla. No depende de una consulta previa, y se probó con los tres niveles de aislamiento de PostgreSQL.
- **Por qué no compara empresas:** `empresa_id` es parte de la llave. La misma dirección en dos empresas son dos llaves distintas.
- **Escrituras que evitan la API:** la tabla la escriben triggers de las otras dos, así que un `INSERT` o `UPDATE` directo pasa por la misma regla. El rol de la API no tiene ningún privilegio sobre ella. Solo quien administra la base puede saltarse la regla, desactivando los triggers.
- **El error** no contiene la dirección ni la cuenta que la tiene.

Qué cuenta como dirección en uso:

| Dirección | ¿Ocupa? |
|---|---|
| Correo de acceso de cualquier cuenta, también inactiva, pendiente o sin verificar | Sí |
| Correo de recuperación verificado, en espera o disponible | Sí |
| Correo de recuperación reemplazado que todavía sirve | Sí, hasta que deja de servir |
| Correo de recuperación solicitado y sin verificar | No: si ocupara, cualquiera podría apartar el correo de otra persona sin demostrar que lo controla |
| Correo de acceso anterior, después de cambiarlo | No: queda libre |

Qué responde la API cuando la dirección ya está en uso en la empresa:

| Operación | Respuesta |
|---|---|
| Pedir un correo de recuperación | El mismo 202 y el mismo estado que con una dirección libre. No se envía un código: la dirección recibe un aviso de que no se puede usar, sin decir por qué ni nombrar la empresa o la cuenta |
| Confirmar el código, si otra cuenta la registró entretanto | 409 «No se pudo registrar esa dirección. Usa otra.», sin guardar nada |
| Cambiar el correo de acceso | 202 genérico, sin enlace. Si se ocupó después de enviarlo, el enlace responde como no válido |
| Registrarse como cliente | La misma respuesta de siempre; la dirección recibe el aviso y no se crea la cuenta |
| Invitar a un empleado o al primer Administrador | 409, el mismo que ya había para un correo de acceso repetido. D247 lo reemplaza por un 202 genérico |

Si la dirección es de la propia cuenta, la respuesta sigue siendo específica: no revela nada de otra persona.

- **Migración:** `20270206120000_unicidad_correos_recuperacion`. Bloquea las dos tablas y busca conflictos antes de crear nada. Si hay alguno, se detiene sin cambios e informa cuántos hay de cada tipo, sin direcciones: `recuperacion_repetida` o `recuperacion_igual_a_acceso`. No borra, fusiona ni reasigna nada. **No se ha aplicado** en la base de desarrollo ni en ninguna base real.
- **Orden:** va después de `20270205120000_correos_recuperacion_cuenta` y antes de esta versión de la API. Sin ella, la API comprueba la regla, pero una carrera o una escritura directa podrían saltarla.
- **Si se detiene:** Prisma la marca como fallida. Se buscan las cuentas con la consulta de abajo, cada persona cambia su dirección, se ejecuta `prisma migrate resolve --rolled-back 20270206120000_unicidad_correos_recuperacion` y se aplica de nuevo. Quién atiende esos casos lo define D247: cada titular, con su propia sesión.
- **Reversión:** `apps/api/prisma/reversiones/20270206120000_unicidad_correos_recuperacion.sql`. No pierde datos, porque la tabla solo repite los de las otras dos, pero la regla deja de cumplirse. Va antes que la reversión de D245.

Consulta para localizar los conflictos, solo con identificadores. Se ejecuta con el rol de migraciones, porque con otro RLS oculta filas:

```sql
WITH vigentes AS (
  SELECT empresa_id, usuario_id, correo FROM correos_recuperacion_cuenta
  WHERE verificado_en IS NOT NULL AND (vigente_hasta IS NULL OR vigente_hasta > now())
)
SELECT 'recuperacion_repetida' AS tipo, empresa_id, array_agg(DISTINCT usuario_id) AS cuentas
FROM vigentes GROUP BY empresa_id, correo HAVING count(DISTINCT usuario_id) > 1
UNION ALL
SELECT 'recuperacion_igual_a_acceso', v.empresa_id, ARRAY[v.usuario_id, u.id]
FROM vigentes v
JOIN usuarios u ON u.empresa_id = v.empresa_id AND lower(btrim(u.correo)) = v.correo;
```

Consecuencias y límites de D246:

- **Una persona con dos cuentas en la misma empresa,** por ejemplo empleada y clienta, no puede usar el correo de acceso de una como recuperación de la otra.
- **Quien invita puede deducir** que una dirección está en uso, porque recibe un 409. No sabe en qué cuenta ni si es de acceso o de recuperación. Para un correo de acceso ya era así. D247 quita el 409; lo que todavía se puede deducir está en su sección.
- **Quien controla el correo** se entera por el aviso de que no está disponible en alguna empresa.
- **No comprueba independencia:** impide que el Administrador único use el correo de acceso de otra cuenta, pero no que use otro buzón de la empresa.

Pruebas de D246, en `test/correos-recuperacion-cuentas.e2e-spec.ts` y `test/alta-empresas.e2e-spec.ts`: duplicado entre dos cuentas, coincidencia con un correo de acceso, coincidencia entre empresas, respuestas sin la cuenta propietaria, solicitudes y confirmaciones simultáneas, escrituras directas en la base con los tres niveles de aislamiento, liberación de direcciones, conflictos previos de los dos tipos en la migración y reversión.

Resultados de D246 (2026-12-17):

- **E2e completa:** 142 suites y 3234 pruebas, sin fallos. Dos corridas anteriores fallaron porque el teléfono ficticio del dueño no era el `3000000000` que varias pruebas esperan; era un error del entorno, no del código.
- **API:** 162 suites y 2467 pruebas unitarias.
- **Web:** 144 archivos y 2090 pruebas en la segunda corrida completa. En la primera falló una de `FlujoPedidoCliente.test.tsx`, ajena al cambio, que después pasó tres veces sola.
- **`build`, `lint`, `format:check` y tipos:** sin errores. Sin revisión visual de las pantallas.

**D247. Invitaciones sin revelar correos y conflictos resueltos por su titular.** Precisa D246, cuyo texto se conserva. No necesitó migraciones.

Invitaciones. Las tres rutas que invitan, `POST /api/seguridad/usuarios/invitaciones`, `POST /api/seguridad/empleados/invitaciones` y `POST /api/plataforma/empresas/:id/invitaciones`, y las dos de reenvío, `POST …/:id/invitacion`, responden 202 y solo `{ mensaje }`:

| Paso | Qué ocurre |
|---|---|
| Antes de responder | Permiso y clase, pausa del correo, formato del correo, límites de solicitudes, rol, teléfono de contacto y código de empresa. Sus errores no dependen de si el correo está en uso, así que no lo revelan |
| Después de responder | Comprobar el correo y, si está libre, crear la cuenta pendiente y enviar el enlace. Así el tiempo de respuesta no depende del resultado |
| Correo en uso, también si se ocupa en una carrera | No se crea nada, no se envía nada y no se avisa a nadie |
| Reenvío con un correo corregido que está en uso | La invitación anterior no cambia y su enlace sigue sirviendo |
| Reenvío sin cambiar el correo | Se envía antes de responder, como antes, y un fallo del proveedor responde 503: no hay ninguna dirección que revelar |
| Primer Administrador | La función `invitar_primer_administrador` comprueba y crea antes de responder, porque también decide los demás errores. Solo el envío queda para después |

La web muestra el mensaje de la API y no dice que la invitación se envió ni a qué correo. Después de reenviar, la ficha no vuelve a cargar la cuenta.

Conflictos previos a la migración de D246. Los resuelve cada titular con su propia sesión:

| Qué choca | Qué cambia su titular | Cuándo termina el conflicto |
|---|---|---|
| La dirección de recuperación | `/api/seguridad/correos-recuperacion`, indicando la que reemplaza | Al confirmar la nueva, si la anterior estaba en espera. Si ya servía, 24 horas después, porque sigue vigente hasta entonces (D245) |
| El correo de acceso | `/api/seguridad/perfil/correo` y el enlace que llega al correo nuevo | Al confirmar el enlace |

- **Basta con que cambie una de las cuentas** en conflicto. Nadie elige cuál por ellas, y la migración tampoco.
- **Ni el Administrador ni el soporte** tienen una ruta para reasignar, liberar o cambiar la dirección de otra persona. No se debe hacer tampoco con una consulta directa a la base.
- **Quien no pueda autenticarse** solo puede usar la recuperación central, implementada sin probar, si tiene las pruebas de D284; sin ellas queda bloqueado (D287). Mientras dure, la migración sigue detenida en toda esa base, no solo en su empresa.
- **Cuándo puede haber conflictos:** solo si alguien registró direcciones con D245 antes de aplicar D246. Donde `20270205120000_correos_recuperacion_cuenta` y `20270206120000_unicidad_correos_recuperacion` se aplican juntas no los hay, porque la tabla está vacía.
- **Sin definir:** cómo se entera cada titular de que debe cambiar su dirección. La consulta de D246 solo da identificadores.

Límites de D247:

- **Quien ve la lista de cuentas puede deducirlo.** Si la invitación no aparece como cuenta pendiente, o el correo corregido no cambia en la ficha, la dirección no se pudo usar. El Administrador de la empresa ya ve los correos de acceso de su empresa; el Administrador de tienda podría deducir así que una dirección pertenece a una cuenta fuera de su alcance. La respuesta de la invitación no lo dice, pero la lista existe para gestionar esas cuentas.
- **Quien invita ya no ve los fallos del envío** en una invitación nueva ni al corregir el correo: quedan en el registro de la API, sin el correo. La cuenta queda pendiente y la invitación se puede reenviar.
- **El teléfono de contacto repetido** sigue respondiendo 409, igual con un correo libre que con uno en uso.
- **El registro heredado de clientes** (HU-12) sigue respondiendo 409 con un correo repetido. No es una invitación y no funciona con `CENTRAL_ORIGEN` configurado (D169).

*Nota (D248):* los límites de la lista de cuentas, de los fallos del envío y del registro heredado se corrigieron con D248, más abajo. El teléfono repetido de una cuenta ya activada sigue respondiendo 409, pero ya no depende de una invitación pendiente.

Pruebas de D247: en `test/cuentas.e2e-spec.ts`, `test/alta-empresas.e2e-spec.ts` y `test/correos-recuperacion-cuentas.e2e-spec.ts`, más las unitarias de los dos servicios y las de las pantallas. Cubren la misma respuesta con una dirección libre y una en uso, en los dos alcances y en la plataforma; que la dirección en uso no recibe nada; invitaciones simultáneas; la corrección a una dirección en uso; la resolución de los dos tipos de conflicto por sus titulares; que un Administrador no cambia la dirección de otra persona; y que la migración detenida deja iguales las cuentas, las direcciones y su historial.

Resultados de D247 (2026-12-17):

- **E2e completa:** 142 suites y 3238 pruebas, sin fallos. En una corrida parcial anterior falló una de `cuentas.e2e-spec.ts`, porque buscaba el enlace sin esperar el envío en segundo plano; se corrigió la prueba.
- **API:** 162 suites y 2474 pruebas unitarias.
- **Web:** 144 archivos y 2090 pruebas, sin fallos en la única corrida.
- **`build`, `lint`, `format:check` y tipos:** sin errores. Sin revisión visual de las pantallas.

**D248. Lista de cuentas y registro heredado sin revelar correos.** Precisa D247, cuyo texto se conserva. Sin migración ni tablas nuevas: se resolvió con los registros existentes, así que no se guardan datos personales nuevos.

Invitaciones. Una invitación es una cuenta sin activar (`usuarios.activada_en` nulo). D248 la saca de toda vista del personal:

| Qué | Antes | Con D248 |
|---|---|---|
| `GET /api/seguridad/empleados` y `GET /api/seguridad/usuarios`, con su búsqueda y el filtro por rol | Mostraban la invitación como «Invitación pendiente» | Solo cuentas activadas. `pendienteActivacion` se quitó de `UsuarioResumen` |
| Ficha, edición, restablecimiento y permisos de una cuenta sin activar (`GET`/`PATCH …/:id`, `…/:id/restablecimiento`, `…/:id/permisos` y su historial) | 409 o los datos de la invitación | El mismo 404 que una cuenta que no existe |
| Conteos de usuarios de `GET /api/seguridad/roles` y el mensaje al eliminar un rol | Contaban las invitaciones | Solo cuentas activadas. Al eliminar un rol, sus invitaciones pasan al rol «Empleado» |
| Reenviar o corregir una invitación (`POST …/:id/invitacion`) | Por id | Ruta retirada (404). Se repite la invitación con el mismo correo |
| Anular una invitación (`POST …/:id/invitacion/revocar`) | Por id, devolvía la cuenta | Ruta retirada (404). `POST …/usuarios/invitaciones/anular` y `POST …/empleados/invitaciones/anular` reciben `{ correo }` y responden 202 con el mismo mensaje exista o no la invitación |

- **Repetir una invitación** a un correo con una invitación sin activar dentro del alcance de quien invita invalida el enlace anterior y envía otro con los datos de la nueva solicitud: nombre, teléfono y rol. Desde la tienda el rol es siempre «Empleado», aunque la invitación anterior tuviera otro. Si el correo es de una cuenta activada o fuera del alcance, no se hace nada. La respuesta es la misma.
- **Anular** invalida el enlace y borra la contraseña a medio elegir, sin enviar nada. La cuenta sin activar se conserva y su correo sigue ocupado; una invitación nueva al mismo correo la reutiliza.
- **Teléfono de contacto.** Una invitación sin activar ya no reserva su teléfono: solo responde 409 el teléfono de una cuenta activada. Si otra solicitud usa ese teléfono (otra invitación, el registro heredado o el perfil propio), se le quita a la invitación. Así ni repetir la solicitud ni cambiar el propio teléfono revelan si la invitación se creó.
- **Inicio de sesión heredado:** una cuenta sin contraseña compara contra el hash simulado, como una inexistente.
- **Clientes:** la búsqueda de teléfonos de `ventas/clientes` tampoco cuenta las invitaciones.
- **La web** ya no muestra invitaciones: las listas explican que la cuenta aparece al activarse, y «Invitar usuario» e «Invitar empleado» tienen «Anular una invitación», con el mensaje de la API.

Fallos del envío. Quien invita recibe siempre el 202. Si una tarea de cuentas en segundo plano falla, `TareasCuentasService` registra un aviso con el nombre de la tarea y emite la alerta agrupada `tarea_cuentas_fallida` de `AlertasService`, con la tarea y la causa (`servicio_no_disponible` u `otra`). No lleva correo, cuenta, empresa ni motivo del conflicto. Mientras no haya destino externo de alertas (D219) solo queda en el registro de la API.

Registro heredado de clientes (`POST /api/seguridad/registro`, HU-12):

| Qué | Antes | Con D248 |
|---|---|---|
| Correo en uso en la empresa | 409 «El correo ya está registrado» | El mismo 201 con sesión que un correo libre |
| Qué se guarda | El correo como correo de acceso, sin verificar | Nunca se guarda: la cuenta se crea sin correo, con su teléfono |
| Perfil (`GET /api/seguridad/perfil`) | Mostraba el correo | `correo: null` en los dos casos |
| Canal para quien controla el correo | Ninguno | Después de responder, si hay canal de correo, se envía el mismo aviso `correo_en_registro` a la dirección, esté libre o no, con el cupo de capacidad de `registro_cliente`. No lleva enlaces ni dice si existe una cuenta |

- **No crea una cuenta con ese correo, no cambia la existente ni vincula perfiles.** La cuenta nueva es la del teléfono, igual que si no se hubiera escrito correo. Que se cree en los dos casos es necesario: si un correo en uso impidiera el registro, el inicio de sesión con ese teléfono revelaría el resultado.
- **El teléfono** conserva su 409 (de cuenta activada o de otro perfil, D167): no depende del correo.
- **Límites:** se conservan `@LimitarAltas`, `@LimiteOperacion('registro')` y `@IdentificadorLimite('telefono')`. El aviso además pasa por `registrarCapacidad`.
- **La web** dice junto al campo que se entra con el teléfono y que el correo no queda asociado.

Límites de D248:

- **Cuando la cuenta se activa aparece en la lista.** Si nunca aparece, quien invitó solo sabe que la persona no activó la cuenta, por la razón que sea.
- **Ya nadie del personal ve las invitaciones pendientes** ni puede corregir el correo de una: se anula y se invita al correo correcto. Una invitación anulada sigue ocupando su correo hasta que se reutilice; liberarlo exigiría una migración o una purga, que no existen.
- **Repetir una invitación desde la tienda** cambia al rol «Empleado» la invitación pendiente que hubiera hecho el Administrador de la empresa con otro rol. Es el resultado con menos privilegios.
- **Eliminar el rol «Empleado»** con invitaciones en él responde 409, porque no hay otro rol al que pasarlas, y eso sí revela al Administrador de la empresa que hay invitaciones en el rol.
- **Los identificadores** de las cuentas son una secuencia común a todas las empresas: una cuenta activada después puede mostrar un salto. No se puede ligar a un correo concreto.
- **Los correos del registro heredado** que ya estaban guardados no se borran.
- **El registro heredado sin canal de correo** no envía nada: el correo escrito se descarta.
- **No hay registro duradero** de los fallos del envío ni consulta para el soporte: solo la alerta en el registro de la API.

Pruebas de D248: `test/cuentas.e2e-spec.ts` compara, en los dos alcances, las respuestas con un correo libre y uno de una cuenta fuera del alcance, y que las listas, las búsquedas, los filtros, el filtro por rol y los conteos de roles no cambian; que la ficha, la edición, el restablecimiento, los permisos y las rutas retiradas responden igual con una invitación que con una cuenta inexistente; repetir y anular una invitación; anular con una invitación, una cuenta activada, una fuera del alcance y ninguna; y que un fallo del proveedor no llega a quien invita y la alerta no lleva datos de la cuenta. `test/registro.e2e-spec.ts` compara el registro con un correo libre, uno de una cuenta activada y uno de una invitación (código, cabeceras, cuerpo, perfil y aviso), que no cambia ninguna cuenta ni perfil y que el teléfono de una invitación se registra como libre; `test/credenciales-empresa.e2e-spec.ts`, con dos empresas. Unitarias de los servicios y pruebas de las pantallas. Siguen las de D247.

Resultados de D248 (2026-12-17):

- **E2e completa:** 142 suites y 3241 pruebas, sin fallos. Antes, una corrida parcial falló por pruebas que aún usaban las rutas retiradas y se ajustaron; otra corrida completa se interrumpió al cerrarse la sesión, sin resultado.
- **API:** 163 suites y 2478 pruebas unitarias.
- **Web:** 144 archivos y 2093 pruebas. En una corrida anterior falló la prueba nueva del registro, que no esperaba a que cargara la página; se corrigió la prueba.
- **`build`, `lint`, `format:check` y tipos:** sin errores. El primer `lint` encontró dos importaciones sin uso, que se quitaron. Sin revisión visual de las pantallas.

**D249 a D251. Registro de clientes solo por correo, solicitudes de invitación e integridad de su rol.** Aprobadas el 2026-12-17. Precisan D248, cuyo texto se conserva; lo que la sección de D248 describe del registro heredado, de `…/invitaciones/anular` y de repetir desde la tienda ya no rige.

**D249. Registro de clientes.**

| Qué | Con D248 | Con D249 |
|---|---|---|
| `POST /api/seguridad/registro` (HU-12) | 201 con sesión; con un correo en uso creaba la cuenta del teléfono y descartaba el correo | Ruta retirada: 404 para todos, con o sin `CENTRAL_ORIGEN`. No se crea nada |
| Aviso `correo_en_registro` y `AvisoRegistroService` | Se enviaban después del registro | Retirados |
| Registro de un cliente | Heredado (teléfono) o central (correo) | Solo el central: `POST /api/seguridad/registro-cliente`, con el enlace de 30 minutos y las aceptaciones de D228 y D231 |
| Correo de una cuenta de la empresa en el registro central | 202 genérico y aviso `registro_existente` | Igual. El aviso, sin enlace ni código, dice que no se creó otra cuenta y que puede entrar con ese correo (o restablecer la contraseña) y completar sus datos antes del pedido |
| Web `/registro` | Formulario del registro heredado | Solo explica cómo crear la cuenta: al comprar desde el catálogo, si la compra central está disponible; si no, que el registro no está habilitado y que se puede pedir por WhatsApp |

- **La cuenta existente** entra con `POST /api/seguridad/entrada` y completa su perfil con `PUT /api/ventas/compra/perfil`. No se crea otra cuenta ni otro perfil y no cambia ningún vínculo.
- **El teléfono** sigue siendo contacto del perfil y acceso heredado de las cuentas que ya lo tenían; ya no hay forma de crear una cuenta con él.
- **Límites:** el registro central conserva los suyos (`registro_cliente`, capacidad y excedente). `@LimitarAltas` quedó sin uso.
- **Sin `CENTRAL_ORIGEN`** ningún cliente se registra solo. El personal sigue creando perfiles sin cuenta (HU-14) y la compra va por WhatsApp (HU-11).

**D250. Solicitudes de invitación.** Cada invitación válida del personal (`POST …/usuarios/invitaciones` o `…/empleados/invitaciones`) deja una fila en `solicitudes_invitacion`, se cree o no una invitación. Migración `20270207120000_solicitudes_invitacion`, **sin aplicar** en la base de desarrollo ni en ninguna base real (D162 antes de desplegar).

| Pregunta | Respuesta |
|---|---|
| Qué se guarda | Identificador UUID aleatorio; empresa; alcance (`empresa` o `tienda`); el nombre escrito; el correo enmascarado (primera letra y dominio, como en D245); el rol pedido; quién la pidió y cuándo; vencimiento (72 horas, se renueva al reintentar); número de reintentos; si se anuló, quién y cuándo, y si fue por una corrección. `usuario_id` enlaza, solo para la API, la invitación que la solicitud mantiene. No se guardan el correo completo, el teléfono, el resultado, el motivo ni los errores de entrega |
| Quién lo consulta | El Administrador de la empresa ve las de los dos alcances (`GET /api/seguridad/solicitudes-invitacion/empresa`); quien tiene `empleados.gestionar` y es de clase `dueno` o `empleado` ve solo las de la tienda (`…/tienda`). El desarrollador y la Encargada reciben 403. La respuesta nunca incluye `usuario_id`. Sin acceso entre empresas (RLS) |
| Para qué | Que quien invita pueda seguir, reintentar, anular y corregir sus solicitudes sin saber si el correo pertenece a una cuenta |
| Retención | **Sin definir.** No hay purga ni plazos hasta aprobar la política de D213, con revisión jurídica. La tabla no admite borrar filas ni cambiar sus datos |
| Integridad | Las referencias a cuentas (`usuario_id`, `solicitada_por`, `anulada_por`) son llaves compuestas hacia `usuarios(empresa_id, id)` con `RESTRICT`. `rol_id` no tiene llave, como `roles_historial`, para no impedir eliminar un rol; la lista lo muestra como «Rol eliminado» |

Acciones, todas con `POST /api/seguridad/solicitudes-invitacion/:alcance/:id/…`, 202 y un mensaje fijo, también con un identificador inexistente, anulado o fuera del alcance (un identificador mal formado responde 400):

| Acción | Qué hace en segundo plano |
|---|---|
| `reintento` | Renueva el vencimiento y suma un reintento. Si la solicitud mantiene una invitación sin activar que quien actúa puede operar, invalida el enlace anterior y envía otro, sin cambiar nombre, teléfono ni rol |
| `anulacion` | Marca la solicitud anulada y suelta la invitación; si nadie más la mantiene y quien actúa puede operarla, invalida su enlace. La cuenta sin activar se conserva, como con D248 |
| `correccion` | Recibe los datos de una invitación nueva (en la tienda, sin rol), anula la solicitud como corregida y crea otra. La nueva sigue las reglas de cualquier invitación |

- **Estados:** `solicitada`, `vencida` (pasó el vencimiento), `anulada` y `corregida`. Son los de la solicitud, no los de la cuenta: con un correo libre o en uso la fila es la misma, salvo el identificador, el correo enmascarado y las fechas.
- **Una invitación** está enlazada a una sola solicitud: la última que la emitió. Las anteriores conservan su estado, pero reintentarlas o anularlas ya no la afecta.
- **Fallos de entrega:** siguen como la alerta `tarea_cuentas_fallida` de D248, sin datos de la cuenta. El personal no los ve.
- **Límites:** invitar y corregir cuentan como emisión del correo (cinco por correo, `ENLACES_EMISIONES_POR_CUENTA`), como antes; reintentar cuenta por solicitud. Las tres acciones llevan `@LimiteOperacion('invitacion')`.
- **Web:** «Solicitudes de invitación» en «Invitar usuario» (`/usuarios/nuevo`) e «Invitar empleado» (`/empleados/nuevo`), con «Reintentar», «Corregir» y «Anular» (con confirmación). Después de invitar, la página se queda y muestra el mensaje de la API.

**D251. Rol de las invitaciones.** Desde la tienda solo se opera una invitación sin activar con el rol predeterminado «Empleado» cuya solicitud enlazada sea de la tienda o no exista. Una invitación del Administrador de la empresa (con cualquier rol, también «Empleado») no la toca una invitación, un reintento, una anulación ni una corrección de la tienda: la tienda recibe el mismo 202 y no cambia el rol, el nombre, el teléfono ni el enlace. El Administrador de la empresa opera cualquier invitación de su empresa. La regla se comprueba dentro del bloqueo de la cuenta. Si dos emisiones al mismo correo chocan, la que pierde vuelve a intentar una vez con la cuenta ya creada y aplica la regla.

Límites de D249 a D251:

- **La migración no se ha aplicado** en ninguna base real. Las invitaciones pendientes anteriores a ella no tienen solicitud: la tienda puede operarlas si tienen el rol «Empleado», y el Administrador las sigue invitando de nuevo al mismo correo.
- **Una invitación del Administrador con el rol «Empleado»** solo queda protegida mientras su solicitud la mantenga; si el Administrador anula esa solicitud, la tienda puede volver a invitar a ese correo.
- **El estado no informa si la persona activó la cuenta:** eso se ve cuando aparece en la lista.
- **No hay vista para el soporte** de los fallos de entrega: solo la alerta en el registro de la API (D219).
- **Los clientes heredados** sin correo verificado siguen dependiendo de la entrega 9 para entrar por el acceso central.
- **El conteo de capacidad del reintento** usa la solicitud, no el correo, porque la API no lo conoce; el límite global y el de la empresa siguen rigiendo.
- **Sin revisión visual** de las pantallas.

Pruebas de D249 a D251: `test/registro.e2e-spec.ts` (el mismo 404 con correo libre, ocupado, sin correo o con el teléfono de una cuenta; nada creado ni cambiado; un teléfono nuevo no entra), `test/compra-central.e2e-spec.ts` (el registro central responde igual con un correo libre y uno de una cuenta, el aviso no lleva enlaces, códigos ni el código de empresa, y la cuenta existente entra, completa su perfil y pide sin duplicados), `test/cuentas.e2e-spec.ts` (repetir y anular por solicitud; la lista y las acciones iguales con un correo libre y uno ocupado; corrección; identificadores ajenos, anulados, inexistentes y mal formados; la tienda no altera la invitación del Administrador, también con invitaciones, reintentos y correcciones simultáneas, y una carrera entre el Administrador y la tienda termina con el rol del Administrador y un solo enlace), `test/usuarios.e2e-spec.ts` (403 de la Encargada en las rutas nuevas), y unitarias del servicio y de las pantallas.

Resultados de D249 a D251 (2026-12-17):

- **E2e completa:** 142 suites y 3238 pruebas, sin fallos, en la tercera corrida completa. Antes: una corrida parcial no arrancó porque al entorno aislado le faltaban las variables ficticias de la semilla; otra parcial tuvo 4 fallos, 3 porque la prueba creaba una cuenta ya verificada (la base lo impide) y 1 porque la prueba concurrente superaba el límite de cinco emisiones por correo (429), que se conserva: se ajustaron las pruebas. La primera completa tuvo 8 fallos en 3 suites, porque los inventarios de llaves e índices no conocían la tabla nueva. Además, `prisma migrate diff` mostró que las llaves con `SET NULL ("columna")` no se podían representar en `schema.prisma`; se cambiaron a `RESTRICT` hacia usuarios, `rol_id` quedó sin llave y se añadieron índices. Con eso, la segunda completa tuvo 10 suites con fallos: dos limpiezas de pruebas no borraban las solicitudes antes que las cuentas, y las demás fallaron en cadena por los datos que quedaron. Se corrigieron las limpiezas.
- **API:** 161 suites y 2481 pruebas unitarias.
- **Web:** 145 archivos y 2092 pruebas.
- **`build`, `lint`, `format:check`, tipos de la API (con las pruebas), de la web y de `packages/tipos`, y `git diff --check`:** sin errores. El build solo avisa de un paquete de más de 500 kB y de una opción obsoleta, como antes.
- **Migraciones:** aplicadas desde cero en la base desechable. `prisma migrate diff` solo muestra la diferencia anterior de `invitaciones_dueno`; Prisma no compara el índice parcial de `usuario_id`.
- Todas las suites se repitieron completas después del último cambio de código. Sin revisión visual de las pantallas.


Diferencias con NIST SP 800-63B-4, secciones 4.2 y 4.6 (consultadas el 2026-12-17):

| Tema | NIST | D245 |
|---|---|---|
| Nombre | «Recovery contact» es una persona de confianza. Una dirección propia es una «recovery address» que recibe un código emitido (4.2.1.2) | El «contacto de recuperación» de D242 es una dirección propia |
| Cuántas direcciones de recuperación | Permitir al menos dos en toda cuenta que use este método | Lo exige para las administrativas. El sistema admite dos en todas las del personal; clientes y `desarrollador` quedan fuera |
| Direcciones de aviso | Admitir al menos dos por cuenta y enviar cada aviso a todas (4.6) | Las administrativas pueden tener tres: la de acceso y dos de recuperación. No se exige registrarlas |
| Código enviado por correo | Al menos seis dígitos y 24 horas como máximo | Seis dígitos y 10 minutos para verificar la dirección y también para la recuperación (sección 8.30) |
| Espera de 24 horas | No la pide | D245 es más estricta |
| Contenido del aviso | Instrucciones claras y datos de contacto para rechazar el cambio | Explica qué hacer, pero no hay un contacto del soporte que incluir |
| Aviso de toda recuperación | Obligatorio (4.2.3) | Implementado, sin probar: avisa a las direcciones verificadas (sección 8.30) |

Límites conocidos:

- **No se puede quitar una dirección,** solo cambiarla: D245 regula agregar y cambiar.
- **Los avisos se envían una vez,** sin cola ni reintentos. Si fallan, el cambio se conserva y el aviso se pierde.
- **Quien ya entró y conoce la contraseña y un factor** puede cambiar las direcciones. La espera y los avisos dan 24 horas para reaccionar, pero no hay un botón para rechazar el cambio: la persona reemplaza la dirección.
- **Administrador único:** la pantalla recomienda un correo que no dependa de la empresa. Desde D289 y D290, la base comprueba al recuperar que su dominio sea distinto de los verificados de la empresa (sección 8.31, sin probar). Eso no demuestra quién controla el buzón.

Pruebas: `test/correos-recuperacion-cuentas.e2e-spec.ts` cubre el alta y la verificación, la reautenticación y el MFA, el rechazo de sesiones heredadas, la espera, la conservación de la anterior, los avisos, el aislamiento entre empresas, la concurrencia, los registros sin direcciones y la reversión. Que la recuperación no acepte contactos en espera se probó sobre `correoParaRecuperar`, no sobre una recuperación completa.

Claves VAPID de las pruebas: `test/entorno-e2e.ts` define siempre un par fijo derivado de un texto público. La suite no depende de `apps/api/.env`, del CI ni de secretos reales, y esas claves no sirven fuera de las pruebas.

Resultados (2026-12-17):

- **E2e completa:** 142 suites y 3213 pruebas, sin fallos y sin claves VAPID externas.
- **API:** 162 suites y 2461 pruebas unitarias.
- **Web:** 144 archivos y 2090 pruebas en la segunda corrida completa. En la primera, con la e2e en paralelo, falló una de `PaginaCobros.completadas.test.tsx`, ajena al cambio, que ya había fallado así con D244.
- **`build`, `lint`, `format:check` y tipos:** sin errores. Sin revisión visual de las pantallas.
- **Migraciones:** aplicadas desde cero en la base desechable. El diff de Prisma solo muestra el cambio de nombre de una llave de `invitaciones_dueno`, que ya existía.

**Antes de afirmar conformidad con AAL2** falta evaluar, como mínimo: los autenticadores admitidos y sus combinaciones, la opción resistente a la suplantación (phishing), los verificadores y el cifrado, la reautenticación y la duración de las sesiones, la vinculación y la revocación de autenticadores, los límites de intentos, la recuperación, los avisos a la persona y los registros. Tener MFA no equivale a AAL2, y D242 por sí sola no equivale a la recuperación AAL2.

**Sin vía definida** (D287 lo confirma: no hay otra vía)**:** una cuenta administrativa que haya perdido el código guardado, o que no tenga contacto de recuperación, no puede reunir las dos pruebas. Su recuperación no se aprueba.

**Estado.** De D237 a D251 están implementadas y probadas en una base desechable la corrección de los códigos guardados (D243), su límite de fallos (D244), los correos de recuperación (D245) y su unicidad (D246), las invitaciones que no revelan correos en uso (D247, D248), el registro de clientes solo por correo (D249), las solicitudes de invitación (D250) y la integridad de su rol (D251). La revisión del soporte y la recuperación de D237 a D243 están implementadas, **sin probar ni desplegar** (sección 8.30). **El inicio por teléfono no se puede retirar de forma global** mientras haya cuentas sin las pruebas de D284 (D287). Siguen pendientes la designación del equipo y la revisión jurídica de la retención. No se purga nada hasta aprobar una política (D213).

#### Verificado

Se usó un PostgreSQL desechable en un puerto local aleatorio, con `fsync` y `synchronous_commit` desactivados, datos ficticios y un buzón en memoria. No se envió ningún correo real.

- **Dos empresas:** con el mismo correo y teléfono en ambas, migrar una no cambia la cuenta de la otra. Un enlace con el código de otra empresa no sirve.
- **Datos:** perfiles, pedidos, detalles, facturas, pagos, movimientos, roles y permisos quedan idénticos después de preparar, aceptar y revertir. Un cliente consulta su pedido anterior con la sesión central.
- **Aceptación:** dos a la vez dejan una sola válida; un enlace vencido no verifica nada; un Administrador no tiene sesión hasta completar el MFA.
- **Cuentas bloqueadas:** no reciben mensajes ni entran por el acceso central. Una cuenta sin correo lo agregó con su sesión y solo valió al confirmarlo.
- **Invitaciones:** un fallo de envío y la falta de capacidad detienen la orden, que después continúa sin repetir mensajes.
- **Comprobación:** detecta un pedido alterado y un perfil que cambió de cuenta.
- **Reversión:** las invitaciones pendientes dejan de servir y las de la otra empresa siguen vigentes. El esquema se revierte y se vuelve a aplicar sin diferencias antes de usarlo, y se niega después.
- **Orden de consola:** ejecutada como proceso aparte contra la base desechable; con otro nombre de base no hace nada.

- **Migraciones:** aplicadas desde cero y, después de revertirlas, otra vez sobre la base con datos ficticios. No se ensayaron sobre una copia de datos reales. El diff de Prisma solo muestra el cambio de nombre de una llave de `invitaciones_dueno`, que ya existía.

Resultados (2026-12-16): suite e2e completa, 139 suites y 3129 de 3129 pruebas; la suite nueva pasó además tres veces aislada; API, 158 suites y 2414 pruebas unitarias; `build`, `lint`, `format:check` y tipos de la API con sus pruebas, sin errores. La web no cambió y sus pruebas no se repitieron. Una pasada completa anterior tuvo 20 fallos por los datos que las pruebas nuevas dejaban o suponían; se corrigieron en las pruebas, sin cambiar el código.

### 8.28 Estado de la entrega 10 (Google, D109, D252 y D253)

**Estado: implementada y probada en una base desechable con datos ficticios y un Google simulado.** No se probó con Google real ni con credenciales reales. La migración `20270208120000_google_cuentas` **no se ha aplicado** en la base de desarrollo ni en ninguna base real (D162 antes de desplegar) y va antes que esta versión de la API, igual que `20270209120000_version_minima_token` (D252), también sin aplicar. No había ninguna integración previa con Google para iniciar sesión.

#### Vincular

1. La persona entra con su código de empresa, correo y contraseña (y MFA si su cuenta lo exige). El acceso heredado por teléfono no sirve.
2. En «Mi cuenta» (personal) o «Perfil» (clientes) escribe su contraseña y, si tiene TOTP o passkey, usa ese factor. Un código de recuperación guardado no vale, como en D245.
3. Va a Google y vuelve. La API guarda el vínculo entre la cuenta de empresa y el `sub`.
4. Como es un cambio de credenciales (D69, D252), se cierran todas las sesiones de la cuenta, este navegador recibe una nueva y se avisa al correo de acceso y a los de recuperación.

Cada cuenta admite una identidad de Google y cada identidad, una cuenta por empresa. La misma identidad puede vincularse en otra empresa, después de autenticar esa otra cuenta; ningún mensaje lo menciona. Nadie vincula Google a la cuenta de otra persona.

#### Entrar

**Cambiado por D300 y D303:** la web usa «Continuar con Google» sin pedir la empresa (secciones 8.39 y 8.41). Lo que sigue describe la entrada con código, que la API conserva y la web ya no usa.

1. En `/iniciar-sesion` la persona escribe el código de empresa y elige «Entrar con Google». En `/comprar` el código sale del traspaso y la compra se conserva.
2. La API busca solo un vínculo de esa empresa con ese `sub`. No usa el correo de Google para nada.
3. Una cuenta que exige MFA recibe solo el ingreso pendiente de la sección 8.6, sin sesión ni cookie de sesión. Las demás reciben la sesión central de siempre, con su cookie por empresa (D163), el máximo de cinco (D82, D139) y las aceptaciones vigentes (D235).

Un `sub` sin vincular, una cuenta inactiva o sin correo verificado, otra empresa, una empresa suspendida o desconocida, un token inválido y una cancelación reciben el mismo 401. No se crea ninguna cuenta.

#### Protecciones

- **Protocolo:** OpenID Connect con flujo de código en el servidor, mediante `openid-client`. Usa `state`, `nonce` y PKCE S256. Las dos páginas de Google consultadas no describen PKCE; su documento de descubrimiento sí declara `S256`.
- **`state`:** de un solo uso, vence en 10 minutos y queda ligado a la empresa y al navegador por una cookie `HttpOnly`. En la base solo queda su hash. El `nonce` y el verificador de PKCE se derivan del secreto de esa cookie y no se guardan.
- **Token de identidad:** se comprueban la firma RS256 con las claves publicadas por Google, `iss`, `aud`, `azp`, `exp` y `nonce`.
- **Retorno (D233):** Google vuelve a `GET /api/seguridad/google/retorno`. La API canjea el código y redirige siempre a `/google`, sin parámetros. La dirección no sale de la petición, así que no hay redirección abierta. El código nunca llega a la aplicación web.
- **Qué se guarda:** el `sub`, en el vínculo y, hasta 10 minutos, en el intento. No se guardan correo, nombre, código ni tokens de Google, y no se pide acceso sin conexión.
- **Base:** las restricciones únicas por empresa deciden entre dos vínculos simultáneos. Un vínculo no cambia de cuenta ni de identidad; solo se crea o se borra. Las dos tablas tienen RLS.
- **Límites:** los de `inicio_sesion` por IP. Se respeta el bloqueo de la cuenta por contraseñas equivocadas y entrar con Google no lo quita: la salida del titular de D225 no incluye Google.

Un intento vencido se borra al empezar otro en la misma empresa. No hay otra purga.

#### Rutas

| Ruta | Acceso |
|---|---|
| `GET /api/seguridad/google/disponibilidad` | Público, solo en el origen central |
| `POST /api/seguridad/google/entrada` y `…/entrada/completar` | Público, solo en el origen central y con su `Origin` |
| `GET /api/seguridad/google/retorno` | Público; solo lo usa el regreso desde Google |
| `GET /api/seguridad/google`, `POST …/vinculo`, `…/vinculo/completar` y `…/desvinculo` | Sesión central de la propia cuenta |

#### Configuración

| Variable | Valor |
|---|---|
| `GOOGLE_CLIENTE_ID` | Identificador del cliente OAuth de tipo aplicación web |
| `GOOGLE_CLIENTE_SECRETO` | Su secreto. Solo en el servidor |
| `GOOGLE_RETORNO` | Exactamente `<CENTRAL_ORIGEN>/api/seguridad/google/retorno`, registrado igual en Google |

Son opcionales. Si falta una o no es válida, Google responde 503, la web no muestra el botón y los demás métodos siguen funcionando. Si hay alguna definida, la API avisa en su registro al arrancar, sin mostrar valores. Para desarrollo local, el retorno es `http://localhost:5173/api/seguridad/google/retorno`; debe registrarse exactamente como URI de redirección autorizada en el cliente OAuth de tipo aplicación web. `GOOGLE_CLIENTE_ID` y `GOOGLE_CLIENTE_SECRETO` se obtienen de ese cliente; el secreto solo se configura en el entorno local de la API y nunca se comparte ni se versiona.

#### Quitar el vínculo (D252)

La persona lo quita con «Quitar Google», en la misma tarjeta desde la que lo vinculó. La pantalla explica que se cerrarán las demás sesiones y solo continúa con la contraseña y, si la cuenta tiene TOTP o passkey, ese factor. Un código de recuperación guardado no vale, igual que al vincular. También funciona si Google no está configurado.

Para cambiar de cuenta de Google se quita el vínculo y se vincula la otra.

| Operación | Vínculo | Sesiones | Aviso |
|---|---|---|---|
| Vincular | Se crea | Se cierran todas; este navegador recibe una nueva | «Se vinculó Google» |
| Desvincular | Se borra | Se cierran todas; este navegador recibe una nueva | «Se desvinculó Google» |
| Completar un restablecimiento | Se borra | Se cierran todas, sin excepción | «Se restableció tu contraseña y se desvinculó Google», solo si había vínculo |
| Cambiar la contraseña desde la cuenta (D253) | Se borra | Se cierran todas, también la que hizo el cambio | «La contraseña […] cambió y se desvinculó Google», o «La contraseña […] cambió» si no había vínculo |

- **Avisos:** salen al correo de acceso y a los de recuperación verificados, sin datos de Google. Si el envío falla, el cambio se conserva y sale la alerta `tarea_cuentas_fallida`.
- **JWT del acceso por teléfono:** antes, el de una cuenta sin MFA sobrevivía a un restablecimiento. La columna `usuarios.version_minima_token` lo corrige: esas operaciones la igualan a la versión nueva y `validarSesion` rechaza los JWT anteriores. Un cambio de rol sigue sin cerrar ese acceso, como decidió la entrega 7.
- **Simultaneidad:** todas bloquean la fila de la cuenta. Un vínculo solo se completa con la versión de credencial que tenía la cuenta antes de confirmar la contraseña, así que el que termina después de un restablecimiento se rechaza y el que termina antes se borra.
- **Qué no quita el vínculo:** pedir un restablecimiento sin completarlo, que falle, o un cambio de contraseña rechazado.
- **Cuentas con MFA:** el vínculo se quita al guardar la contraseña nueva, antes del factor. Si la persona no completa el factor, el vínculo ya no existe.
- **Historial:** el vínculo se borra y no queda un registro en la base, solo los avisos.

#### Cambiar la contraseña (D253)

`PUT /api/seguridad/perfil/contrasena` (`cuentas/cambio-contrasena.service.ts`) sigue pidiendo la contraseña actual y la nueva, sin factor adicional. En una sola transacción, con la fila de la cuenta bloqueada:

1. comprueba que la contraseña guardada sigue siendo la que se verificó. Si otro cambio o un restablecimiento terminó antes, responde 409 y no toca nada;
2. guarda la nueva y sube `version_credencial` y `version_minima_token`, que cierran todas las sesiones centrales y anulan los JWT;
3. borra el vínculo con Google, si existe.

- **Sesión actual:** también se cierra y no se emite otra. La web lo advierte antes de enviar y lleva a la página de entrada con un aviso.
- **Misma contraseña:** si la nueva es igual a la actual, responde 400 y conserva el vínculo y las sesiones. Antes se aceptaba.
- **Aviso:** sale siempre que cambia la contraseña, con o sin vínculo, y nunca lleva datos de Google. Si falla, el cambio se conserva y sale `tarea_cuentas_fallida`.
- **Quién puede usarla:** cualquier cuenta con sesión central válida. Si la cuenta exige MFA, esa sesión solo existe después de completarlo. El JWT del acceso por teléfono se rechaza: 404 en el dominio de la empresa y 401 en el origen central (`@SesionCuenta()`). Sin `CENTRAL_ORIGEN` la ruta no está disponible.
- **Pantalla:** el personal, incluidos los administradores, la cambia en `/mi-cuenta`, que se abre desde su nombre y foto (`/cambiar-contrasena` redirige allí). Los clientes usan el mismo formulario en «Perfil». Pide la contraseña actual, la nueva y su confirmación, y advierte antes de enviar que se desvinculará Google y se cerrarán todas las sesiones. Al terminar lleva a `/iniciar-sesion` con la confirmación; ante un error conserva la sesión y lo escrito.
- **Con la sesión del acceso por teléfono:** la pantalla explica que hay que entrar con el código de empresa, el correo y la contraseña. **Límite:** quien no tiene un correo verificado no puede entrar así ni usar «Olvidé mi contraseña», de modo que no puede cambiar su contraseña hasta verificarlo. Puede agregarlo y verificarlo desde su sesión, en «Correo de acceso» o «Perfil».

Esto no evalúa AAL2 ni permite afirmar que Almacenity lo cumple (D243).

#### Pruebas sin red externa

`test/sin-red-externa.ts` corta toda conexión que no sea al propio equipo en las unitarias, la e2e y la auditoría de identidades de la API, y en las pruebas de la web. Además registra el intento y hace fallar la prueba, aunque el código capture el error. No cubre los procesos aparte que lanzan algunas suites.

#### Pendiente

- Crear el cliente OAuth y la pantalla de consentimiento, y probar con cuentas de ensayo reales.
- Comprobar que el proxy no guarda la consulta de `/api/seguridad/google/retorno`: lleva el código y el `state`.
- Escribir la reversión de las dos migraciones.
- Protección entre cuentas de Google (avisos de cuenta comprometida): no implementada.
- Revisión visual de las pantallas.

#### Verificado

Resultados (2026-12-18), con un PostgreSQL desechable ya eliminado:

- **E2e completa:** 143 suites y 3268 pruebas, sin fallos. La suite nueva, `google-cuentas.e2e-spec.ts`, tiene 28.
- **API:** 163 suites y 2502 pruebas unitarias.
- **Web:** 146 archivos y 2109 pruebas en la segunda corrida completa. En la primera, con la e2e en paralelo, falló una de `PaginaCobros.busqueda.test.tsx`, ajena al cambio.
- **`build`, `lint`, `format:check` y tipos:** sin errores. Sin revisión visual de las pantallas.
- **Migraciones:** aplicadas desde cero. El diff de Prisma solo muestra el cambio de nombre de una llave de `invitaciones_dueno`, que ya existía.

La primera corrida de la suite nueva tuvo 25 fallos porque el Google simulado no estaba conectado: llegó a pedir a Google real su configuración con un cliente ficticio. Se corrigió registrando `FETCH_GOOGLE` en el módulo, y las pruebas e2e dejan vacías las variables de Google salvo en esa suite.

Resultados de D252 (2026-12-18), con otro PostgreSQL desechable, también eliminado:

- **E2e completa:** 143 suites y 3282 pruebas, sin fallos. `google-cuentas.e2e-spec.ts` pasó a tener 42.
- **API:** 164 suites y 2507 pruebas unitarias.
- **Web:** 147 archivos y 2111 pruebas.
- **Auditoría de identidades:** 9 pruebas, porque su configuración cambió.
- **`build`, `lint`, `format:check` y tipos:** sin errores. Sin revisión visual.
- **Migraciones:** aplicadas desde cero, con el mismo resultado del diff de Prisma.

Fallos intermedios: 7 de las 42 pruebas de Google en su primera corrida, por errores de las pruebas. En la primera e2e completa, una prueba de `suspension-empresa.e2e-spec.ts` superó su límite de 5 segundos mientras corrían en paralelo la web y la auditoría; esa corrida se detuvo, y la completa pasó al repetirla sola, sin cambios en el código.

Resultados de D253 (2026-12-18), con otro PostgreSQL desechable, también eliminado:

- **E2e completa:** 143 suites y 3297 pruebas, sin fallos. `google-cuentas.e2e-spec.ts` pasó a tener 57.
- **API:** 165 suites y 2511 pruebas unitarias.
- **Web:** 147 archivos y 2113 pruebas.
- **`build`, `lint`, `format:check` y tipos:** sin errores. Sin revisión visual.
- **Migraciones:** D253 no agrega ninguna; el diff de Prisma da el mismo resultado.

Fallos intermedios, solo en las pruebas de `PaginaPerfil`: dos por dobles mal preparados y uno por un defecto real de la web, ya corregido. Al cerrar la sesión, la redirección de la ruta protegida borraba el aviso de la página de entrada.

Resultados de la pantalla del personal y de la exigencia de sesión central (2026-12-18), con otro PostgreSQL desechable, también eliminado:

- **E2e completa:** 144 suites y 3308 pruebas, sin fallos. La suite nueva, `cambio-contrasena.e2e-spec.ts`, tiene 14.
- **API:** 165 suites y 2511 pruebas unitarias.
- **Web:** 148 archivos y 2130 pruebas.
- **`build`, `lint`, `format:check` y tipos:** sin errores. Sin revisión visual.
- **Migraciones:** ninguna nueva.

No hubo fallos intermedios. Las pruebas que cambiaban la contraseña con el JWT heredado se adaptaron, porque la ruta ya no lo acepta.

### 8.29 Estado del acceso comercial del desarrollador (D156)

**Implementado, sin migración.** D156 no enumera qué operaciones de plataforma conserva la clase `desarrollador`, así que conserva solo los permisos que el catálogo marca con ámbito `plataforma`. Hoy es uno: `permisos.administrar`.

**Permisos.** `calcularPermisosDeRol` devuelve `PERMISOS_DESARROLLADOR` (`packages/tipos/src/permisos.ts`), que sale del ámbito del catálogo. No hay excepciones por clase en los guards ni en los servicios. Los permisos se leen en cada petición, así que aplica a las sesiones abiertas desde que se despliega esta versión.

**Qué conserva:**

- `GET /api/seguridad/permisos/catalogo`, `GET /api/seguridad/usuarios/:id/permisos` y `GET …/permisos/historial`;
- su perfil, sus factores, su correo de acceso, su contraseña y sus sesiones (`@SoloSesion`);
- el MFA obligatorio (D152), que depende de la clase y no de los permisos.

**Qué pierde:** las demás rutas que exigen un permiso responden 403, también con llamadas directas a la API:

- productos, costos, movimientos, ubicaciones, pedidos, facturas, entregas, cobros, devoluciones, reportes y clientes;
- listar, ver y editar cuentas de usuario, y leer los roles, que son permisos de ámbito `dueno`.

Tampoco recibe las notificaciones push de pedidos, aunque conserve una suscripción, ni puede quedar como receptor al entregar a la bodega el efectivo de una excepción de pago.

**Web.** El desarrollador no ve ninguna sección de la empresa y sus rutas llevan a «Sin permiso». El inicio explica que la cuenta no tiene acceso a la información comercial. Conserva las páginas de su cuenta. La consulta de permisos sigue sin pantalla.

**Consecuencias que requieren decisión:**

- **Nadie administra cuentas de desarrollador desde la aplicación.** Antes un desarrollador podía cambiar el nombre de otro o desactivarlo. La API ya se lo niega, y un Administrador de la empresa nunca pudo. Las reglas del servicio («solo un desarrollador» y «debe quedar uno activo») se conservan, sin ninguna ruta que las alcance. No hay un reemplazo aprobado.
- **El soporte con acceso a datos de una empresa (D6, D148) sigue sin diseñar.** Este cambio no lo sustituye ni crea una forma de conceder acceso comercial al desarrollador.

Los pedidos, cobros y demás registros que un desarrollador creó antes conservan su autoría.

**Pruebas.** `desarrollador-sin-acceso-comercial.e2e-spec.ts` recorre todas las rutas que exigen un permiso, las llama directamente con la sesión de un desarrollador y comprueba el 403 y que las tablas comerciales no cambian. Una ruta nueva queda cubierta sin editar la prueba; si acepta un permiso de plataforma, la prueba falla hasta que se revise. También comprueba que los cinco roles con cuenta en la semilla conservan sus permisos exactos.

Resultados (2026-12-18), con un PostgreSQL desechable, ya eliminado:

- **E2e completa:** 146 suites y 3325 pruebas, sin fallos.
- **API:** 166 suites y 2527 pruebas unitarias.
- **Web:** 149 archivos y 2167 pruebas.
- **`build`, `lint`, `format:check` y tipos:** sin errores. Sin revisión visual.
- **Migraciones:** ninguna nueva.

Fallos intermedios: al cambiar el cálculo fallaron 69 pruebas e2e, 7 unitarias y 14 de la web que daban por hecho el acceso del desarrollador, y se adaptaron. Después fallaron dos e2e que esperaban el mensaje del servicio; ahora rechaza antes el guard.

### 8.30 Estado de la recuperación central (D284 a D288)

**Corrección vigente por D296:** las cuentas sin pruebas siguen sin vía excepcional de recuperación (D287), pero ya no conservan acceso de inicio por teléfono mientras esperan. D237 y D239 siguen exigiendo revisión y pruebas aprobadas para recuperar; ninguna llamada al número telefónico habilita acceso. El teléfono almacenado continúa siendo dato de contacto. El flujo de recuperación de cuenta por empresa permanece separado de la autenticación del operador.

**Implementada en la API, la base y la web, sin probar.** No se agregaron ni se ejecutaron pruebas, los flujos no se recorrieron y no hubo revisión visual. Las migraciones no se han aplicado en ninguna base persistente.

**Matriz aprobada (D284).**

| Perfil | Pruebas exigidas | Aprobación | Estado |
|---|---|---|---|
| Empleado | Código al correo de recuperación | Dos personas distintas del soporte | Implementada |
| Administrador de tienda | Ese código y un código de recuperación guardado | Las mismas dos | Implementada |
| Administrador de la empresa, si hay otro activo | Ese código y un código de recuperación guardado | Las mismas dos | Implementada |
| Administrador único | Ese código, con un correo independiente de la empresa, y un código de recuperación guardado | Las mismas dos | Implementada si la empresa tiene un dominio verificado; si no, **bloqueada** (D289, D290) |
| Clientes y clase `desarrollador` | Fuera de alcance (D288) | No aplica | No disponible |

El correo debe cumplir D245: verificado antes de la solicitud, con la espera de 24 horas ya cumplida y todavía vigente. El código guardado debe tener el formato con sal de D243; los anteriores, en SHA-256, no sirven aquí.

**Solo corroboran (D285):** P2, P4, P6, P8, el teléfono heredado y la confirmación de la empresa. El sistema no tiene un campo para presentarlas y ninguna permite aprobar una solicitud sin las pruebas.

**Administrador único (D286, D289, D290).** La base compara el dominio de su correo de recuperación con los dominios verificados de la empresa (sección 8.31). Si no cumple el criterio, o la empresa no tiene ningún dominio verificado:

- Al pedir la recuperación se responde el mismo 202, no se abre ninguna solicitud y ese correo recibe un aviso en lugar de un código.
- Si deja de cumplirlo antes de confirmar el código, recibe un 409 con la explicación y no se gasta ningún código guardado.
- Si la solicitud ya está en revisión, el soporte solo puede rechazarla, y un enlace ya enviado deja de servir.

**Sin vía alternativa (D287).** Estas cuentas no se pueden recuperar por el soporte y conservan temporalmente el acceso por teléfono:

- las que no tienen un correo de recuperación verificado antes de la solicitud;
- las administrativas sin un código guardado utilizable: perdido, deshabilitado por D244 o en formato SHA-256;
- las de D237 y D238 que estén en alguno de esos casos.

**Cómo funciona.**

| Paso | Ruta | Qué ocurre |
|---|---|---|
| 1. Pedirla | `POST /api/seguridad/recuperacion-cuenta` | Recibe el código de empresa y el correo de recuperación. Responde siempre el mismo 202 y, si corresponde, envía un código de 10 minutos a ese correo |
| 2. Dar las pruebas | `POST …/confirmar` | Comprueba el código y, si la cuenta es administrativa, el guardado, que se reemplaza en la misma respuesta. El caso queda en revisión y se avisa a las direcciones verificadas |
| 3. Revisar | `POST /api/plataforma/recuperaciones/:id/revision` | Una persona del soporte la da por favorable o la rechaza, con motivo |
| 4. Aprobar | `POST /api/plataforma/recuperaciones/:id/aprobacion` | Otra persona la aprueba o la rechaza. Al aprobar se envía un enlace de una hora al correo de recuperación |
| 5. Completar | `POST /api/seguridad/recuperacion-cuenta/completar` | La persona establece su contraseña. Si la cuenta exige MFA, debe configurar un factor nuevo antes de entrar |

Pantallas: `/recuperar-cuenta`, `/completar-recuperacion` y `/plataforma/recuperaciones`. Las rutas de la persona solo funcionan en el origen central.

**Qué cambia al completarla:** se retiran todos los factores, los códigos guardados y el vínculo con Google, se cierran las sesiones, dejan de valer los JWT anteriores y los enlaces pendientes, y se avisa a las direcciones verificadas. No cambian el correo de acceso, el rol, los permisos ni los datos.

**Qué garantiza la base:**

- Sin las pruebas, la revisión favorable y la aprobación, el enlace no sirve.
- Quien revisó no puede aprobar.
- Las revisiones y las aprobaciones no se editan ni se borran.
- Una solicitud deja de servir si la contraseña, el correo, el estado o el rol de la cuenta cambian después de las pruebas, o si el contacto deja de estar vigente.

**Soporte.** Permisos nuevos: `plataforma.recuperaciones.ver`, `.revisar` y `.aprobar`. Ninguna migración los concede y no se combinan con los de empresas. Decidir exige MFA y reautenticación reciente. El soporte ve la empresa, el perfil, el correo de recuperación enmascarado y las fechas de las pruebas; no ve teléfonos, datos comerciales ni códigos.

**Límites de intentos.** Usa los umbrales que ya existían: `LIMITE_OPERACION_RESTABLECIMIENTO_*`, `LIMITES_CUENTAS_VERIFICACION_CORREO_*`, `LIMITES_CUENTAS_VERIFICACION_MFA_*` y los de los enlaces. No hay variables nuevas.

**Límites conocidos.**

- Si la solicitud se rechaza, el enlace vence o su envío falla, la persona debe empezar de nuevo. El rechazo no se le comunica por correo.
- El correo de acceso no cambia. Si otra persona lo controla, la titular debe cambiarlo en cuanto entre; hasta entonces, ese correo puede pedir otro restablecimiento.
- La recuperación de un empleado depende de un solo buzón y del criterio de las dos personas del soporte.
- El equipo, la retención de estos registros (D213), los textos legales, el proveedor de correo y los umbrales siguen sin definir.
- AAL2 sigue sin evaluar (D243).

**Migraciones, sin aplicar:** `20270215120000_propositos_recuperacion_cuenta` y `20270215130000_recuperacion_central_cuentas`. Van, junto con `npm run db:roles`, antes que esta versión de la API. La reversión de la segunda se detiene si hay solicitudes o si algún operador tiene los permisos nuevos; la primera no se revierte y sus valores quedan sin uso.

**Comprobado:** tipos, `build`, `lint` y formato. En un PostgreSQL desechable, ya eliminado, las migraciones se aplicaron desde cero y la reversión terminó sin errores. **Sin comprobar:** las funciones de la base, las rutas y las pantallas. Las pruebas que enumeran tablas, rutas, permisos o propósitos pueden fallar hasta que se actualicen.

**Esto no autoriza retirar el acceso por teléfono de forma global.** Las cuentas bloqueadas por D287, D289 y D290 lo siguen necesitando. Completar una recuperación sí lo cierra para esa cuenta (D292, sección 8.32).

### 8.31 Estado del correo independiente del Administrador único (D289 a D291)

**Implementada en la API, la base y la web, sin probar.** No se agregaron ni se ejecutaron pruebas, los flujos no se recorrieron, no se consultó ningún DNS y no hubo revisión visual. La migración `20270216120000_dominios_corporativos` no se ha aplicado en ninguna base persistente.

**Qué demuestra y qué no.** Verificar un dominio demuestra que alguien pudo publicar en su DNS en ese momento. **No** es prueba de control de ningún correo. Que el correo de recuperación sea de otro dominio **no** demuestra quién controla el buzón ni que sea independiente de la empresa: puede ser de la empresa en otro proveedor, compartido o de otra persona. Por eso se mantienen el código guardado y las dos aprobaciones del soporte.

**Antes de D290.** D289 quedó aprobada sin implementar porque ningún dato existente servía: el subdominio y el código son de Almacenity, los correos de usuarios pueden ser personales y la tabla `dominios` de la arquitectura multiempresa está pospuesta (D2). D290 crea ese dato y sigue excluyendo esos sustitutos.

**Verificar un dominio.**

| Paso | Ruta (`/api/plataforma/dominios`) | Qué ocurre |
|---|---|---|
| 1. Elegir la empresa | `GET /empresas` y `GET /empresas/:id` | Nombre, número de dominios verificados e historial. No muestra cuentas, correos ni datos comerciales |
| 2. Iniciar | `POST /empresas/:id` | Crea un desafío para esa empresa y ese dominio. Si había otro sin usar, queda retirado |
| 3. Publicar | Fuera del sistema | La empresa publica el TXT `_almacenity-verificacion.<dominio>` con el valor `almacenity-verificacion=<desafío>` |
| 4. Comprobar | `POST /:id/verificacion` | La API consulta el DNS y la base compara el valor exacto. Si no coincide, nada cambia y se puede repetir hasta que venza |
| 5. Retirar | `POST /:id/retiro` | Exige motivo y segundo factor reciente. La fila queda en el historial |

Pantallas: `/plataforma/dominios` y `/plataforma/dominios/:id`.

**Desafío.** Son 32 bytes aleatorios, vence a las 72 horas (D291) y sirve una sola vez. El desafío no es secreto, porque se publica, y no contiene datos de la empresa ni de recuperación.

**Permiso.** `plataforma.dominios.gestionar` es exclusivo: la base rechaza un operador que lo tenga junto con cualquier otro permiso. Ninguna migración lo concede. Hace falta una cuenta de operador propia, con MFA.

**Consulta al DNS.** Solo usa los servidores de `DOMINIOS_DNS_SERVIDORES`, de una a cuatro direcciones IP separadas por comas. Si hay varios, todos deben devolver el valor. Sin esa variable, o si un servidor no responde, verificar responde 503 y nada cambia. No existe una forma manual de marcar un dominio como verificado.

**Comparación.** Los dominios se guardan en minúsculas y en su forma ASCII (punycode), sin punto final. Se comparan etiquetas completas: `empresa.com` incluye `correo.empresa.com`, pero no `otraempresa.com`. Una dirección cuyo dominio no tiene esa forma se rechaza. No se puede registrar el dominio de Almacenity ni sus subdominios.

**Dónde se aplica al Administrador único,** siempre en el servidor:

| Momento | Regla |
|---|---|
| Pedir y confirmar un correo de recuperación | 409 si es de un dominio de la empresa. Depende solo del dominio y no revela si otra cuenta usa la dirección |
| Cambiar un correo de recuperación | 409 mientras haya una recuperación pendiente. Después se verifica de nuevo y espera 24 horas (D245) |
| Pedir la recuperación | Sección 8.30 |
| Confirmar, revisar, aprobar y completar | La base vuelve a comprobar el criterio en cada paso |

Sin un dominio verificado se puede registrar el correo, porque también recibe avisos de seguridad, pero no sirve para recuperar la cuenta. La pantalla de la persona lo indica. Lo mismo ocurre con un correo registrado cuando había otro Administrador: si no cumple el criterio, hay que cambiarlo.

Una recuperación está pendiente desde que se dan las pruebas hasta que se rechaza, se completa o vence su enlace. Si la persona titular no la pidió, cambiar su contraseña la detiene.

**Riesgos y límites conocidos.**

- **Dominio equivocado.** El sistema no sabe si el dominio es el que la empresa usa de verdad. Verificar uno secundario habilita la recuperación aunque falte el principal. Quien opera debe registrar todos los dominios de correo de la empresa.
- **Dominio principal.** Registrar `correo.empresa.com` no incluye `empresa.com`.
- **Una sola persona.** Un operador puede verificar y retirar dominios sin segunda aprobación. Queda auditado.
- **Sin revisión periódica.** Un dominio que la empresa pierde sigue verificado hasta que se retire.
- **DNS.** La API no valida DNSSEC: depende de los servidores configurados y de la red hasta ellos. Los cambios pueden tardar en verse.
- **Rechazos.** Los intentos fallidos de verificar no se guardan en el historial.

**Migración, sin aplicar:** `20270216120000_dominios_corporativos`. Va después de las de la sección 8.30 y, con `npm run db:roles`, antes que esta versión de la API. La reversión se detiene si hay dominios registrados o si algún operador tiene el permiso.

**Comprobado:** tipos, `build`, `lint` y formato. En un PostgreSQL desechable, ya eliminado, las migraciones se aplicaron desde cero, el esquema de Prisma no mostró diferencias nuevas, los privilegios de las funciones quedaron como se esperaba y la reversión terminó sin errores. **Sin comprobar:** el comportamiento de las funciones, las rutas, la consulta real al DNS y las pantallas. Las pruebas que enumeran tablas, rutas o permisos pueden fallar hasta que se actualicen.

### 8.32 Estado de la contracción por cuenta del acceso por teléfono (D292)

**Histórico reemplazado por D296.** No existe transición por cuenta ni periodo en que se conserve el inicio por teléfono: el acceso heredado se retira globalmente. La migración 20270218120000 elimina los campos y estructuras que solo servían para esa transición. El teléfono sigue en la cuenta, el perfil del cliente y los datos comerciales como contacto.

**Implementada en la API y la web, sin probar.** No se agregaron ni se ejecutaron pruebas, los flujos no se recorrieron y no hubo revisión visual. No tiene migración propia.

**Regla.** Una cuenta que completó su migración o su recuperación central ya no entra por teléfono. Desde D294, tampoco la que completó su primer acceso central (sección 8.33). Las demás lo conservan hasta resolver su caso. **El inicio por teléfono no se retira de forma global.**

**Cómo se sabe que una cuenta terminó.** Se calcula en cada petición.

| Transición | Dato | Qué garantiza |
|---|---|---|
| Migración (D147) | Enlace `migracion_cuenta` con `usado_en` en `enlaces_cuenta` | Se marca una sola vez, al verificar el correo, fijar la contraseña y registrar las aceptaciones |
| Recuperación central (D284) | `completada_en` en `recuperaciones_cuenta` | Lo fija la base, después de las pruebas y las dos aprobaciones |
| Primer acceso central (D294) | `usuarios.acceso_heredado_cerrado_en` | Lo fija la base al guardar la primera sesión central |

La regla está en `ACCESO_HEREDADO_CERRADO` (`seguridad/cuentas/acceso-heredado.ts`).

#### Puntos de entrada revisados

| Punto | Antes | Ahora |
|---|---|---|
| `POST /api/seguridad/iniciar-sesion` (teléfono y subdominio) | Cualquier cuenta con teléfono | Una cuenta cerrada recibe el mismo 401 que un teléfono inexistente |
| Ingreso pendiente de MFA de ese inicio | Emitía un JWT al confirmar el factor | No lo emite si la cuenta se cerró entre tanto |
| Rutas privadas con un JWT ya emitido | Válido hasta vencer | 401 desde la siguiente petición |
| Conexión de tiempo real con ese JWT | Abierta | Se cierra en su siguiente comprobación |
| Entrada central, Google, MFA y sesiones centrales | Código de empresa y correo | Sin cambios |
| Catálogo, configuración pública y traspaso de compra | Tienda por subdominio | Sin cambios |

**No revela si una cuenta migró.** La API trata una cuenta cerrada como un teléfono inexistente: el mismo 401, también con la contraseña correcta o con la empresa suspendida, y las mismas consultas. La comprobación de la contraseña usa el mismo hash simulado. No se midieron los tiempos de respuesta.

**En la web,** `/iniciar-sesion` conserva el formulario y muestra a todas las personas el mismo aviso, con un enlace a la entrada central. Los correos de migración y de recuperación avisan de que el teléfono dejará de servir para entrar.

**Qué no cambia.** No se borró ningún dato. El teléfono sigue en la cuenta, en los perfiles de clientes y en las entregas como dato de contacto.

#### Pasos que siguen bloqueados

| Paso | Por qué |
|---|---|
| Retirar el inicio por teléfono y subdominio para todas las cuentas | Lo necesitan las cuentas sin correo, con uno mal escrito o sin verificar, y las bloqueadas por D287, D289 y D290 |
| Retirar el JWT en `localStorage` | Es la sesión de esas cuentas |
| Retirar los límites en memoria del inicio heredado | Protegen ese inicio mientras exista |
| Retirar el uso de `usuarios.telefono` para entrar | Lo mismo. El dato de contacto se conserva en cualquier caso |
| Clientes y clase `desarrollador` sin correo utilizable | D288 los deja fuera de la recuperación central y no hay otra vía |

La gestión de contraseñas por el Administrador de la empresa ya se había retirado en la entrega 7.

**Resuelto después.** Cómo entra el Administrador con la empresa suspendida (D293) y qué pasa con las cuentas que llegaron al acceso central por otra vía (D294). Detalle en la sección 8.33.

#### Riesgos

- **Sin vuelta atrás por cuenta.** Revertir la migración de una empresa (D236) no reabre el teléfono de quien ya aceptó.
- **Dependencia de la entrada central.** Si no está configurada o falla, una cuenta cerrada no puede entrar.
- **Funciones que faltan en la sesión central.** El tiempo real y las notificaciones push con la sesión central siguen diferidos (sección 8.5).
- **Purga de enlaces.** Borrar un enlace `migracion_cuenta` usado reabriría el teléfono de esa cuenta. La base no impide ese borrado y hoy ningún código lo hace. Una purga futura debe conservarlos.
- **Correo equivocado.** Si otra persona acepta una invitación enviada a un correo mal escrito (sección 8.27), quien tenía la cuenta ya no puede volver por teléfono. La contraseña anterior tampoco servía.

**Migraciones.** No agrega ninguna, pero la API consulta `enlaces_cuenta` y `recuperaciones_cuenta` en cada petición autenticada. Todas las pendientes hasta `20270217120000_cierre_telefono_primer_acceso` (D294), y `npm run db:roles`, van antes que esta versión de la API. Sin ellas, falla todo inicio de sesión.

#### Comprobación manual

Usa un entorno con datos ficticios.

1. **Estado de las cuentas.** Con un usuario administrador de PostgreSQL, porque los demás roles están limitados por RLS. La consulta solo lee y no muestra teléfonos ni correos:

```sql
BEGIN READ ONLY;
SELECT e.id AS empresa, e.codigo_empresa, e.estado_operativo, u.id AS cuenta, u.clase,
  CASE
    WHEN EXISTS (
      SELECT 1 FROM enlaces_cuenta l
      WHERE l.empresa_id = u.empresa_id AND l.usuario_id = u.id
        AND l.proposito = 'migracion_cuenta' AND l.usado_en IS NOT NULL
    ) THEN 'cerrado: migración completada'
    WHEN EXISTS (
      SELECT 1 FROM recuperaciones_cuenta r
      WHERE r.empresa_id = u.empresa_id AND r.usuario_id = u.id AND r.completada_en IS NOT NULL
    ) THEN 'cerrado: recuperación completada'
    WHEN u.acceso_heredado_cerrado_en IS NOT NULL THEN 'cerrado: primer acceso central'
    WHEN NOT u.activo THEN 'sin acceso: cuenta inactiva o pendiente'
    WHEN u.correo IS NULL THEN 'abierto: sin correo'
    WHEN u.correo_verificado_en IS NULL THEN 'abierto: correo sin verificar'
    ELSE 'abierto: correo verificado por otra vía'
  END AS acceso_por_telefono
FROM usuarios u
JOIN empresas e ON e.id = u.empresa_id
WHERE u.telefono IS NOT NULL
ORDER BY e.id, acceso_por_telefono, u.id;
ROLLBACK;
```

2. **Cuenta cerrada.** Anota su teléfono y entra con él antes de aceptar la migración. Conserva esa sesión, acepta el enlace y comprueba:
   - la sesión anterior responde 401 en la siguiente petición;
   - `POST /api/seguridad/iniciar-sesion` en el subdominio de la empresa, con ese teléfono y la contraseña **nueva**, responde 401 «Credenciales inválidas»;
   - el estado y el cuerpo son iguales con una contraseña equivocada y con un teléfono que no existe;
   - `/iniciar-sesion`, con el identificador de cuenta, la empresa y la contraseña nueva, permite entrar y pide MFA dentro del flujo si la cuenta lo exige.
3. **Cuenta recuperada.** Repite el punto 2 después de completar una recuperación central.
4. **Cuenta bloqueada.** Una cuenta que figure como `abierto` entra por teléfono como antes.
5. **MFA a medias.** Inicia por teléfono con una cuenta administrativa y detente antes del factor. Completa su migración en otro navegador y confirma el factor en el primero: no debe entrar.
6. **Catálogo.** `/catalogo` y `GET /api/configuracion/publica` responden en el subdominio sin iniciar sesión.
7. **Datos.** El teléfono de la cuenta, del perfil de cliente y de sus pedidos sigue igual.

El retiro global solo se puede plantear cuando la consulta no muestre ninguna cuenta `abierto` en ninguna empresa, y requiere su propia decisión.

**Comprobado:** tipos, `build`, `lint` y formato. En un PostgreSQL desechable y sin cuentas, ya eliminado, se aplicaron todas las migraciones y la consulta anterior y la de la API, esta con el rol de la API, se ejecutaron sin errores. **Sin comprobar:** todos los puntos de la lista anterior.

### 8.33 Estado de la empresa suspendida y del cierre en el primer acceso central (D293 a D295)

**Implementadas en la API, la base y la web, sin probar.** No se agregaron ni se ejecutaron pruebas, los flujos no se recorrieron y no hubo revisión visual. La migración `20270217120000_cierre_telefono_primer_acceso` no se ha aplicado en ninguna base persistente.

#### Administrador con la empresa suspendida (D293 y D295)

La entrada central con código de empresa, correo y contraseña admite a la clase `dueno` de una empresa suspendida. Antes la rechazaba, en contra de D18.

| Momento | Regla |
|---|---|
| Correo y contraseña | Los mismos límites y el mismo 401 genérico que con la empresa activa cuando algún dato es incorrecto |
| MFA | Obligatorio. Solo después se crea la sesión. Si no tiene ningún factor, lo configura en ese paso |
| Textos vigentes | Deben quedar aceptados antes de crear la sesión (D235) |
| Con la sesión | Solo `GET`, `HEAD` y cerrar esa misma sesión (`POST /api/seguridad/sesiones/cerrar-actual`, D295). Cualquier otra petición responde `403 EMPRESA_SUSPENDIDA` en el guard, antes de llegar a la ruta |
| Cuenta invitada sin activar | No puede entrar ni activarse |
| Administradores de tienda, empleados, clientes y `desarrollador` | Con algún dato incorrecto, el mismo 401 genérico, que cuenta como fallo. Con la contraseña correcta, `403 EMPRESA_SUSPENDIDA` (D18), sin sesión ni ingreso de MFA. Ese rechazo no cuenta como fallo ni borra los fallos anteriores de la cuenta. También las cuentas invitadas que ya tienen contraseña y correo verificado |
| Ingreso de MFA ya abierto cuando se suspende la empresa | El del Administrador sigue. El de las demás cuentas responde `403 EMPRESA_SUSPENDIDA` en cualquier paso, sin contar un fallo |

El guard comprueba la empresa en cada petición. Una sesión abierta antes de la suspensión pasa a solo lectura si es del Administrador y deja de servir para los demás.

Para entrar, el sistema sí guarda lo imprescindible: la sesión, las aceptaciones, el factor de MFA, los límites de intentos y, si hace falta, el hash de la contraseña en su formato nuevo.

**Límites.**

- **Otras sesiones.** Solo puede cerrar la sesión que está usando (D295). Para cerrar las de otros navegadores tiene que hacerlo desde cada uno o esperar a que venzan.
- **Google.** No sirve mientras la empresa esté suspendida. Hay que usar la contraseña.
- **Contraseña olvidada.** El restablecimiento y la recuperación central siguen sin funcionar con la empresa suspendida. Quien la olvidó espera a la reactivación.
- **Respuesta a las demás cuentas (D18, corregida el 2026-12-20).** Antes recibían el 401 genérico, que contaba como fallo. Ahora la entrada central responde como el inicio por teléfono. El orden es este:
  1. Los límites de `inicio_sesion` se exigen antes de consultar nada. Una cuenta bloqueada recibe 429, también con la empresa suspendida.
  2. Se comprueban el código, la cuenta, el correo verificado y la contraseña. Un fallo responde el 401 genérico, igual con la empresa activa o suspendida, y cuenta como fallo.
  3. Solo con todo correcto se mira la suspensión. Para una clase distinta de `dueno`, responde 403 y no registra nada en los límites. La regla está en `suspensionImpideEntrada` (`comun/suspension/`).
  4. Si la empresa se suspende después del paso 3, la consulta de la cuenta vigente vuelve a comprobarlo antes del MFA. Si es aún más tarde, el guard rechaza la sesión en la primera petición.

  El 403 revela que la contraseña era correcta y que la empresa está suspendida, pero solo a quien ya la conoce, como prevé D18. El límite general por IP e identificador (`@LimiteOperacion`) cuenta todas las peticiones, también esta, porque mide peticiones, no fallos.
- **Administrador invitado sin activar.** Con la contraseña correcta recibe el 401 genérico y cuenta como fallo, como antes. D18 y D293 no prevén que active su cuenta con la empresa suspendida. Este caso no cambió.
- **Google.** Con la empresa suspendida, toda entrada con Google sigue respondiendo el 401 genérico, también para las demás cuentas. D18 habla de credenciales, y esta corrección no tocó Google.
- **Mensaje del 403 (D118, 2026-12-20).** `MENSAJE_EMPRESA_SUSPENDIDA` (`@almacenity/tipos`) dice «La empresa está suspendida. Solo el Administrador de la empresa puede consultar la información, sin hacer cambios.». Antes decía «el dueño». Lo comparten el guard, la entrada central, el ingreso de MFA, el inicio por teléfono y la web, que muestra el mensaje de la API. El código `EMPRESA_SUSPENDIDA`, el estado 403 y el comportamiento no cambiaron.
- **Migración.** `cuentas:migrar` sigue rechazando a una empresa suspendida.

#### Cierre del teléfono en el primer acceso central (D294)

La primera sesión central de una cuenta cierra su inicio por teléfono. Completa D292 para las cuentas que no tienen un enlace de migración ni una recuperación.

**Cuándo ocurre.** Un trigger fija `usuarios.acceso_heredado_cerrado_en` en la misma transacción que guarda la sesión. La sesión solo se guarda después de comprobar todo lo demás:

| Situación | Teléfono |
|---|---|
| Solo verificó el correo | Abierto |
| Contraseña correcta, textos sin aceptar | Abierto |
| Contraseña correcta, MFA pendiente o fallido | Abierto |
| Ya tiene cinco sesiones y la sexta se rechaza | Abierto, si no se había cerrado antes |
| Recibe la sesión central | Cerrado, de forma definitiva |

Al crear la sesión se vuelve a comprobar si la cuenta exige MFA. Si lo exige y no se completó, no hay sesión ni cierre. Esto cubre a quien recibe un rol administrativo mientras está entrando.

**A qué cuentas se aplica.** A cualquiera que tenga teléfono y reciba una sesión central, también a las que nacieron por invitación o por registro central, y por cualquier vía: contraseña, Google o activación.

**Solicitudes simultáneas.**

- Dos accesos centrales a la vez se ordenan por el bloqueo de la cuenta. El primero fija la fecha y el segundo no la cambia.
- Si un inicio por teléfono coincide con el cierre, puede emitir un JWT, pero este responde 401 en la primera petición posterior.
- Si la transacción de la sesión falla, el cierre también se deshace.

**Protección.** La base rechaza quitar o cambiar la fecha, y también ponerla sin correo verificado o sin una sesión central de esa cuenta.

**El teléfono no se toca.** Sigue en la cuenta, en los perfiles y en las entregas. La respuesta del inicio por teléfono es la misma de D292.

**En la web,** `/iniciar-sesion` avisa a todas las personas de que, después de entrar por primera vez, ya no podrán usar el teléfono.

#### Riesgos

- **Entrar una vez basta.** Quien prueba el acceso central ya no vuelve al teléfono. Si después pierde el acceso a su correo y su contraseña, depende de la recuperación central, que no cubre a clientes ni a `desarrollador` (D288).
- **Cuentas con sesiones centrales anteriores a la migración.** No se cierran de forma retroactiva, sino en su siguiente acceso central. No debería haber ninguna, porque estas migraciones van juntas.
- Siguen vigentes los de la sección 8.32.

#### Migración

`20270217120000_cierre_telefono_primer_acceso` agrega una columna opcional, dos funciones y dos triggers. No cambia filas. Va después de `20270216120000_dominios_corporativos` y, con `npm run db:roles`, antes que esta versión de la API: sin ella falla todo inicio de sesión. La reversión se detiene si alguna cuenta ya cerró su teléfono de esta forma, porque lo reabriría.

#### Comprobación manual

Usa un entorno con datos ficticios. La consulta de la sección 8.32 muestra el estado de cada cuenta.

**Empresa suspendida:**

1. Con la empresa activa, entra por `/iniciar-sesion` con un Administrador de la empresa, un Administrador de tienda, un empleado y un cliente. Déjalos con la sesión abierta.
2. Suspende la empresa desde `/plataforma/empresas`.
3. Recarga cada sesión. La del Administrador muestra el aviso de solo lectura. Las demás dejan de funcionar.
4. Entra de nuevo con el Administrador en otro navegador. Debe pedir el MFA y, si hay una versión nueva de los textos, su aceptación.
5. Con esa sesión, abre pedidos, facturas y productos. Deben verse.
6. Desde las herramientas del navegador, con el encabezado `X-Almacenity-Empresa`, envía al menos estas peticiones. Todas deben responder `403 EMPRESA_SUSPENDIDA` y no cambiar nada:
   - `POST /api/seguridad/usuarios/invitaciones`;
   - `POST /api/seguridad/roles`;
   - `POST /api/inventario/categorias`;
   - `POST /api/ventas/pedidos/por-cliente`;
   - `PUT /api/seguridad/perfil/contrasena`;
   - `POST /api/seguridad/sesiones/cerrar-otras`.
7. Intenta entrar por `/iniciar-sesion` con las otras tres cuentas:
   - con una contraseña incorrecta, el 401 genérico, el mismo que con la empresa activa;
   - con la contraseña correcta, `403 EMPRESA_SUSPENDIDA` y el mensaje «La empresa está suspendida. Solo el Administrador de la empresa puede consultar la información, sin hacer cambios.», sin cookie de sesión y sin pasar a la verificación en dos pasos;
   - repite seis veces el intento correcto de la misma cuenta, dentro de 15 minutos, y comprueba que la cuenta no queda bloqueada por fallos: si aparece un 429, debe venir del límite general de peticiones (`LIMITE_OPERACION_INICIO_SESION_…`), no del de cinco fallos. Después, reactiva la empresa y comprueba que entra al primer intento;
   - con el Administrador de tienda, empieza a entrar con la empresa activa y detente en la verificación en dos pasos. Suspende la empresa y completa el factor: `403 EMPRESA_SUSPENDIDA`.

   Intenta entrar por teléfono con el Administrador: «Credenciales inválidas».
8. Copia la cookie de la sesión del Administrador y usa «Cerrar sesión». `cerrar-actual` debe responder 204, y una petición con la cookie copiada, 401.
9. Reactiva la empresa y comprueba que todas las cuentas entran por el acceso central.

**Primer acceso central:**

1. Prepara una cuenta con teléfono que haya verificado su correo desde su sesión, sin enlace de migración. La consulta muestra `abierto: correo verificado por otra vía`. Entra por teléfono y conserva la sesión.
2. En otro navegador, empieza por `/iniciar-sesion` y detente cuando pida los textos. La consulta sigue mostrando `abierto` y el teléfono sigue sirviendo. Con una cuenta administrativa, repítelo deteniéndote en el MFA dentro de la misma pantalla.
3. Completa el acceso. La consulta muestra `cerrado: primer acceso central`.
4. La sesión abierta por teléfono responde 401 en la siguiente petición. Entrar por teléfono responde lo mismo que con un teléfono inexistente.
5. Con otra cuenta, completa dos accesos centrales a la vez en dos navegadores. Ambos deben funcionar y la fecha no debe cambiar después.
6. Comprueba que el teléfono sigue igual en la cuenta, el perfil y los pedidos.

**Histórico de verificaciones anteriores:** esta afirmación corresponde al estado previo a D296 y no verifica los cambios actuales.

### 8.34 Retiro global del acceso heredado y lista de verificación (D296)

**Desde D301 no hay un host de plataforma aparte.** Donde los pasos 1, 2 y 4 dicen «host de plataforma» o «mismo host», usa el origen central; lo que hay que comprobar es que las cookies y los factores de operador y de empresa no se intercambian. En el paso 1 se entra con `usuario@empresa`.

**Implementada, sin ejecutar pruebas ni herramientas de validación.** La interfaz central, las redirecciones, el cambio de tiempo real y push a sesión central y la eliminación principal de la ruta/API heredadas están en el código (`a3b58f9` y siguientes). La migración nueva elimina el propósito de enlace de migración, las tablas de migración y los campos `version_minima_token` y `acceso_heredado_cerrado_en`. El teléfono no se elimina de cuentas, clientes ni pedidos.

**Pruebas que ejecutará el dueño del producto después de revisar el diff:**

**Adaptación de pruebas:** los E2E de API crean sesiones centrales reales y el transporte de Supertest convierte sus identificadores de fixture en la cookie y el encabezado de empresa que espera la API. Los casos que aún envían `/api/seguridad/iniciar-sesion` verifican que la ruta retirada responde 404. Las pruebas web de sesión y acceso ahora usan `entrarCentral`, y se retiraron las expectativas de respuesta JWT que ya no forman parte del contrato. Se eliminaron también las comprobaciones de enlaces de migración y del servicio telefónico que quedaron sin implementación.

Las suites no se ejecutaron porque la instrucción de trabajo prohíbe ejecutar pruebas, linters, compilación, Prettier y comandos de base de datos. Por eso no se declara que estén listas para ejecutarse ni que pasen; la lista manual de arriba queda pendiente.

1. Iniciar sesión de empresa y cliente en el host central; comprobar código de empresa, correo, contraseña y retorno al destino original.
2. Abrir `/iniciar-sesion` y `/plataforma` en el host de plataforma; comprobar el flujo de operador, MFA y passkey. Confirmar que sus cookies y factores no sirven en el host central y viceversa.
3. Comprobar que `/entrar` y `/verificacion-en-dos-pasos` ya no están registradas y que el inicio y MFA funcionan solo mediante `/iniciar-sesion`.
4. Confirmar que `/plataforma` sin sesión redirige al acceso en el mismo host y vuelve a la ruta de plataforma después de autenticar.
5. Probar contraseña, MFA, aceptación de textos, activación y recuperación para cuentas de empresa. Verificar que Google de empresa requiere configuración y vínculo explícito.
6. Probar sesiones de empresa (crear, renovar, cerrar actual y cerrar otras), cambios de contraseña y revocación.
7. Probar eventos de tiempo real y sus reconexiones con cookie de sesión central; comprobar que al cerrar la sesión se corta el canal.
8. Probar alta, renovación y retiro de suscripciones push autenticadas por sesión central.
9. Comprobar que las rutas/API de inicio por teléfono, el JWT heredado y el migrador ya no existen; verificar que el teléfono de contacto no cambia.
10. Aplicar la migración nueva en una base desechable y verificar que desaparecen tablas, enum/valor y columnas de transición, que el esquema Prisma coincide y que las operaciones de sesión/contraseña siguen funcionando.

### 8.35 Acceso de empresa por nombre de usuario y Google explícito (D297)

*La pantalla solo ofrece `usuario@empresa` desde D299; el correo con código de empresa solo lo admite la API.*

El identificador puede ser el correo con el código de empresa o el nombre de usuario compuesto `nombreUsuario@identificadorEmpresa`, por ejemplo `sofia@supertoys`, con la contraseña. El sufijo es el identificador estable de empresa (`empresas.identificador`), no su nombre visible ni el código público de sesión. La API resuelve el sufijo a la empresa y obtiene de ella el código interno necesario para crear la sesión. El nombre de usuario se normaliza a minúsculas, admite de 3 a 40 caracteres (`a-z`, números, punto, guion y guion bajo) y es único dentro de la empresa. No requiere correo. El Administrador de la empresa crea empleados activos con rol de empleado, nombre de usuario y contraseña inicial; conserva la autorización por rol y permisos. El empleado cambia su contraseña desde su perfil. Un correo es opcional y queda disponible para avisos o recuperación cuando se verifique.

Google se mantiene como método opcional para cualquier clase de cuenta de empresa. El titular debe iniciar una vinculación autenticada y completar el consentimiento del proveedor; la coincidencia entre correo de Google y correo de Almacenity no crea vínculos ni permite entrar a una cuenta sin vínculo previo. El flujo de operador de plataforma conserva su contexto y factores separados; D297 no mezcla identidades de empresa y plataforma.

**Cobertura añadida, pendiente de ejecución:** inicio central por correo y nombre de usuario; normalización y rechazo de nombre repetido en la misma empresa; creación de empleado sin correo, autenticación y cambio de contraseña; Google para empleados además de los roles ya cubiertos; aislamiento de las cuentas por empresa y de la vinculación explícita. No se ejecutaron pruebas ni herramientas de validación.

### 8.36 URL canónica de acceso local (D298)

En desarrollo la API fuerza `CENTRAL_ORIGEN=http://localhost:5173`, aunque `.env` conserve un valor anterior. La URL de acceso de empresa es `http://localhost:5173/iniciar-sesion`. En la web solo se registra `/iniciar-sesion`; `/entrar` y `/verificacion-en-dos-pasos` quedan sin ruta y MFA ocurre como parte del flujo de esa página. Las acciones de salir, cambiar contraseña, Google y retorno a una cuenta usan la ruta canónica. *(Reemplazado por D301: la plataforma usa el mismo origen.)*

Reinicia la API y abre la URL canónica. No se ejecutaron pruebas.

**No se ejecutaron** pruebas, linters, compilación, Prettier ni comandos de base de datos. El cliente Prisma se regeneró desde el esquema actualizado con `npm run prisma:generate --workspace=@almacenity/api`; ese comando no se conectó a una base.

### 8.37 Identificador compuesto en un solo campo (D299)

El acceso de empresa pide el identificador compuesto `nombreUsuario@identificadorEmpresa` y la contraseña; no pide un código de empresa aparte. El sufijo resuelve la empresa tanto para el inicio con contraseña como para preparar el flujo Google. *(Reemplazado por D300: «Continuar con Google» no usa el identificador.)* La persona que usa Google escribía un identificador con el sufijo de su empresa y luego elegía «Entrar con Google». El servidor sigue exigiendo el vínculo explícito preexistente de la cuenta; no crea un vínculo por coincidencia de correo. El operador entra en la misma pantalla con su correo (D301) y no comparte factores.

**Pendiente de ejecutar:** comprobar inicio con `sofia@supertoys`, inicio Google de administrador usando un identificador compuesto de `supertoys`, vínculo explícito y error genérico para un identificador o contraseña no válido. No se ejecutaron pruebas ni compilación.

### 8.38 Configuración de Google en desarrollo

El flujo OIDC ya está implementado. Para activarlo localmente hay que crear un cliente OAuth web de Google, registrar como URI de redirección autorizada `http://localhost:5173/api/seguridad/google/retorno` y configurar `GOOGLE_CLIENTE_ID`, `GOOGLE_CLIENTE_SECRETO` y `GOOGLE_RETORNO` en el entorno de la API. El secreto no se guarda en el repositorio. La API oculta el botón si falta configuración o si el retorno no coincide exactamente con el origen central. El acceso de Google queda habilitado después de aplicar la migración `20270208120000_google_cuentas` y vincular la cuenta desde una sesión autenticada. No se inspeccionó el entorno local ni se aplicaron migraciones.

### 8.39 Registro inicial con Google y suscripción pendiente (D300)

«Registrarme con Google» inicia OIDC sin pedir empresa. El servidor valida `state`, `nonce` y PKCE; después busca el `sub` verificado bajo una política RLS que solo permite consultar vínculos de ese mismo sujeto. Si existe un único vínculo, el flujo continúa como inicio de sesión de esa cuenta; si existen varios, vuelve al acceso para seleccionar empresa con `usuario@empresa`. Si no existe ninguno, redirige a `/registro-google`, que confirma la identidad y deja la suscripción pendiente. Esta pantalla es provisional: no crea cuenta ni empresa, y la suscripción aún no está habilitada. La migración nueva `20270220120000_google_registro_suscripcion` añade la política de consulta exacta; debe aplicarse junto con las migraciones pendientes antes de probarlo. No se ejecutaron pruebas ni compilación.

### 8.40 Permiso de desarrollador dentro de las funciones SQL (D302)

La API ya expandía `plataforma.desarrollador` al catálogo completo de permisos, pero la función SQL `operador_con_permiso` solo aceptaba permisos explícitos. Las operaciones respaldadas por funciones `SECURITY DEFINER`, como cambiar el subdominio, seguían denegadas. La migración nueva `20270222120000_permiso_desarrollador_en_funciones_plataforma` hace que esa comprobación SQL reconozca la marca de desarrollador. Se añadió un caso e2e para el cambio de subdominio. La migración y las pruebas están pendientes; no se ejecutó ninguna prueba ni comando de base de datos.

### 8.41 Estado actual de la entrada única (D296 a D303)

Registrado el 2026-12-22 a partir del informe del propietario y contrastado con el código por lectura, sin ejecutar pruebas, compilar, abrir el navegador ni consultar ninguna base.

#### Quién entra y cómo

Todos usan `/iniciar-sesion` en el origen central. La pantalla distingue el tipo de cuenta por lo que se escribe.

| Quién | Qué escribe | Ruta de la API | Después |
|---|---|---|---|
| Cuenta de empresa | `usuario@empresa` y contraseña | `POST /api/seguridad/entrada` | MFA si la cuenta lo exige, textos pendientes y sesión con cookie de su empresa |
| Operador de plataforma | Su correo completo y contraseña | `POST /api/plataforma/sesion/iniciar` | MFA de operador y `/plataforma` |
| Cualquiera con Google | Nada: «Continuar con Google» | `POST /api/seguridad/google/registro` | Según el resultado de la tabla siguiente |

- El sufijo de `usuario@empresa` es `empresas.identificador`. No es el código de empresa ni el subdominio, aunque a menudo coincidan. La empresa necesita además un código asignado (D153); sin él, la entrada responde 401.
- `/plataforma` sin sesión lleva a `/iniciar-sesion` y vuelve a la ruta pedida.
- Las cookies, las sesiones, los factores y las passkeys de operador y de empresa están separados.

| Resultado de Google | Destino |
|---|---|
| El `sub` está vinculado a una empresa | `/google?empresa=<código>`, que completa la entrada |
| Está vinculado a varias | `/iniciar-sesion?google=empresa` |
| No está vinculado y cumple D303 | Sesión de operador e `/iniciar-sesion?operador=google`, donde completa su MFA |
| No está vinculado | `/registro-google`, provisional: no crea cuenta, empresa ni vínculo |

Un vínculo de empresa tiene prioridad: si el Google del operador desarrollador se vincula a una cuenta de empresa, deja de abrir la sesión de operador.

#### Operador desarrollador (D302, D303)

- `plataforma.desarrollador` se asigna solo, sin otros permisos, con `npm run operadores:aprovisionar -- permisos`. Ninguna migración lo concede.
- El propietario informó que su operador ya está creado, con el correo verificado y el permiso asignado en su base local. No se comprobó.
- Para entrar con Google hace falta `OPERADOR_DESARROLLADOR_GOOGLE_CORREO` en el entorno de la API y reiniciarla. El correo no se escribe en el código ni en esta documentación.
- Reúne permisos que D195, D206 y D290 mantienen separados en las demás cuentas. Las aprobaciones que exigen dos personas distintas siguen exigiéndolas.

#### Origen

| Commit | Qué hizo |
|---|---|
| `a3b58f9` | Retiró el acceso por teléfono y el migrador, con `20270218120000_retiro_acceso_telefono` |
| `e203c75` | Nombre de usuario por empresa y alta con credenciales |
| `7182da4`, `0e34c17`, `2f69da3` y `fe18e52` | Origen local único, un solo campo y un solo origen para empresas y operadores |
| `014adbd` y `9019bdb` | Google sin empresa y página provisional de suscripción |
| `80c8695` y `f78b7e9` | Permiso de desarrollador, en la API y en las funciones de la base |
| `654e56a` | Google para el operador desarrollador |
| `78869dc` y `b3d7e8e` | Consultas repetidas y bucle al entrar en el panel |
| `4ced024` | Pruebas de la web adaptadas al acceso central |

Se retiraron `PaginaEntrar.tsx`, `PaginaVerificacionMfa.tsx`, `RedireccionInicioSesion.tsx` y `prisma/migrar-cuentas.ts`. La pantalla está en `paginas/acceso/AccesoCuentaEmpresa.tsx`, el MFA de empresa en `paginas/acceso/PasoVerificacionMfa.tsx` y el del operador en `paginas/plataforma/AccesoPlataforma.tsx`.

#### Defectos corregidos el 2026-12-29 (D308)

1. **Entrada sin nombre de usuario.** Con `/iniciar-sesion?empresa=<código>` la pantalla muestra la tienda y admite el correo de la cuenta. El catálogo enlaza así «Iniciar sesión» (`entradaCentral` de la configuración pública) y las páginas de registro, activación y restablecimiento conservan la empresa. El navegador recuerda la última tienda del cliente (`almacenity.tienda` en `localStorage`, solo el código público) y «Usar otra cuenta» la olvida. Sin tienda, un correo completo sigue siendo de un operador.
2. **Nombre de usuario al activar.** `POST /api/seguridad/activacion` exige `nombreUsuario`. Uno ocupado responde 409 y uno mal escrito, 400; ninguno gasta el enlace. Aplica al primer Administrador y a toda persona invitada.
3. **Google en varias empresas.** Con `?google=empresa` la persona escribe `@empresa` y el botón usa `POST …/google/entrada` con ese código.
4. **Invitar a otro Administrador de la empresa.** `/usuarios/nuevo` ofrece ese rol y lo invita por correo; los demás empleados se crean con credenciales.
5. **Identificador de la empresa.** El perfil incluye `identificadorEmpresa`; «Mi cuenta» muestra el usuario completo.
6. Si el operador desarrollador no está activo, verificado o autorizado, el retorno de Google vuelve a `/iniciar-sesion?google=rechazado`.
7. **Cuentas creadas con credenciales y sin correo.** La API rechazaba su sesión por no tener el correo verificado, así que no podían entrar. Una cuenta con nombre de usuario ya no necesita correo verificado; las demás sí (`conNombreUsuario`, `entrada-central.service.ts`).
8. **Notificaciones push.** Registrar un dispositivo que ya usaba otra empresa respondía 500; responde 409 con su explicación (`push.repository.ts`).
9. **Fotos en el panel.** El dominio central respondía 404 a todas las fotos de productos, porque solo se servían en el subdominio de su empresa. Ahora también las sirve ese dominio (`servidor-archivos.ts`); una tienda sigue sin servir las de otra y las de devoluciones siguen exigiendo una URL firmada.

#### Límites que siguen

1. Las cuentas activadas antes de D308 sin nombre de usuario entran con su correo desde la tienda o desde un enlace con `?empresa=`. No hay ruta ni pantalla para asignarles uno.
2. En desarrollo no se puede entrar desde otro equipo por la dirección IP de la red local: el origen central es siempre `http://localhost:5173`.

#### Pruebas

El 2026-12-29 pasaron, en bases desechables, las 151 suites de extremo a extremo de la API (3397 pruebas), sus 2561 pruebas unitarias y las 2215 de la web. No se ejecutó el CI ni se abrió la aplicación en un navegador.

- `recuperacion-central.e2e-spec.ts` es nueva: recuperación de un empleado, de un Administrador de tienda y del Administrador único (D284 a D287), dos personas distintas del soporte, rechazo, dominios corporativos con un DNS simulado (D290) y permisos.
- `suspension-empresa` comprueba la entrada central con la empresa suspendida (D18, D293 y D295).
- `aislamiento-rutas` falla si una ruta privada nueva no está clasificada en `test/aislamiento/inventario-rutas.ts`.
- `npm run test:e2e` se detiene en Windows al llamar a `npm` desde Node; en el CI, con Linux, no pasa.

#### Comprobación manual

1. Entrar con `usuario@empresa` como Administrador, Administrador de tienda, empleado y cliente de la semilla de demostración (`semilla-demo.md`). Los dos primeros deben pasar por el MFA.
2. Entrar como operador con correo y contraseña, y volver a la ruta de `/plataforma` pedida.
3. Con Google: una cuenta vinculada, una sin vínculo, una cancelación y el operador desarrollador. Comprobar que coincidir en el correo no abre ninguna cuenta de empresa.
4. Crear un empleado con credenciales, entrar con él y cambiar su contraseña.
5. Registrarse como cliente desde una tienda, salir y volver a entrar con el correo. Aceptar una invitación, elegir el usuario, salir y entrar con `usuario@empresa`.
6. Abrir `/entrar` y `/verificacion-en-dos-pasos`: deben mostrar la página no encontrada. `POST /api/seguridad/iniciar-sesion` debe responder 404.
