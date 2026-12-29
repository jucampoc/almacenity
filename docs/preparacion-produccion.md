# Preparación para producción

**Actualización D296 (2026-12-21):** el acceso heredado por teléfono y la migración de cuentas quedan retirados globalmente. No hay usuarios ni datos reales que deban conservarse. Las casillas y filas históricas de D237, D239, D287, D292 y entrega 9 que indiquen que el teléfono debe seguir habilitado quedan reemplazadas por D296. El teléfono permanece como dato de contacto. La migración aditiva nueva es `20270218120000_retiro_acceso_telefono`; no se editaron migraciones anteriores. Ejecutar primero en una base desechable y revisar el diff; no se ha aplicado a ninguna base.

**Actualización D297 (2026-12-21):** la entrada central acepta correo con código de empresa o usuario compuesto `nombreUsuario@identificadorEmpresa`, por ejemplo `sofia@supertoys`. El nombre de usuario es único por empresa y se normaliza en minúsculas. El Administrador puede crear empleados con credenciales sin correo; el correo opcional sirve para avisos y recuperación tras verificación. Google queda disponible para las clases de cuentas de empresa por vínculo explícito, nunca por coincidencia de correo. La migración nueva `20270219120000_nombre_usuario_empresa` agrega el campo y la unicidad; falta aplicarla solo en el proceso de despliegue aprobado.

**Actualización D298 (2026-12-21):** el único acceso local central es `http://localhost:5173/iniciar-sesion`, configurado con `CENTRAL_ORIGEN=http://localhost:5173`. Los alias `/entrar` y `/verificacion-en-dos-pasos` se retiraron; la MFA ocurre dentro del flujo canónico. La configuración `.env` local se debe ajustar manualmente y reiniciar la API.

**Actualización D299 a D303 (2026-12-22):** empresas y operadores entran en la misma pantalla y el mismo origen: `usuario@empresa` o el correo del operador. Google no pide la empresa y, sin vínculo, lleva a una página provisional. El operador desarrollador tiene un permiso total y puede entrar con Google si se configura `OPERADOR_DESARROLLADOR_GOOGLE_CORREO`. **Hay defectos conocidos que bloquean la publicación:** sección 8.41 de `autenticacion-centralizada.md`.

**Lista de comprobaciones de D296 y D297, pendiente de ejecución** (desde D301, «host de plataforma» es el origen central): acceso central de empresa y cliente por correo y de empleado por nombre de usuario; unicidad y normalización por empresa; alta de empleado sin correo y cambio de contraseña; Google vinculado explícitamente para distintos roles de empresa; acceso de operador y MFA/passkeys en host plataforma; separación de cookies, passkeys y factores; destinos en redirecciones; `/plataforma` sin sesión en el mismo host; sesiones, tiempo real y push bajo sesión central; ausencia del acceso telefónico heredado; conservación de teléfonos de contacto; aplicación de las migraciones nuevas en base desechable y correspondencia del esquema Prisma. El detalle está en las secciones 8.34 y 8.35 de `autenticacion-centralizada.md`.

Lista de lo que falta para usar el sistema con datos reales, a partir de D97 a D303. Estados contrastados con el código el 2026-12-19, y los del acceso el 2026-12-22, sin ejecutar pruebas ni consultar ninguna base. El detalle técnico está en las secciones 8.1 a 8.41 de `autenticacion-centralizada.md` y 10.3 a 10.7 de `arquitectura-multiempresa.md`. **El orden de trabajo está en la sección 8.**

**Cuándo se marca una casilla.** Solo cuando la tarea terminó y hay evidencia. Que esté documentada aquí no basta:

| Tipo de tarea | Se marca cuando |
|---|---|
| Decisión | Está aprobada y registrada con su número (D…). No significa que esté implementada ni probada |
| Código | Está implementado **y** sus pruebas pasaron. «Implementado, sin probar» sigue sin marcar |
| Migración | Se aplicó en el entorno y se comprobó. Se anota el entorno y la fecha |
| Operativa o comprobación manual | Alguien la hizo y dejó el resultado por escrito, con responsable y fecha |

Las casillas marcadas hoy son decisiones registradas y código probado en una base desechable. **Ninguna tarea operativa, ninguna migración en un entorno real y ninguna comprobación manual consta como hecha.**

## 1. Bloqueos de producción

- [ ] Política de retención revisada por un profesional jurídico y aprobada (sección 4).
- [ ] Textos legales para Colombia revisados (D140, D150).
- [ ] Proveedor de correo elegido, configurado y validado, con sus credenciales custodiadas (sección 6).
- [ ] Al menos dos personas de soporte designadas, con sus permisos asignados a mano (sección 5).
- [ ] Límites por IP y por identificador calibrados, y los demás parámetros obligatorios definidos: sin ellos la api no arranca con `NODE_ENV=production` (sección 2).
- [ ] **Aprobación sobre los bloqueos repetidos de una cuenta** (D227, sección 2). **Sin decidir.**
- [ ] Capacidad de correos y umbrales de detección calibrados (D229, D230, sección 2).
- [ ] Destino externo para las alertas, configurado y probado (sección 3). Hoy las alertas se generan, pero no salen de la api.
- [ ] Copia restaurable y restauración probada, si el entorno tiene datos reales (sección 7).
- [ ] **Las cuentas sin nombre de usuario pueden volver a entrar** (defecto 1 de la sección 8.41 de `autenticacion-centralizada.md`). Hoy un cliente que se registra o el primer Administrador de una empresa no pueden entrar con contraseña desde la web después de su primera sesión. **Sin corregir.**
- [ ] D284 a D303 probadas y recorridas a mano: recuperación central, dominios, empresa suspendida y entrada única (secciones 8.30 a 8.41 de `autenticacion-centralizada.md`). Están implementadas, **sin probar**.

## 2. Límites de tráfico (D210, D215 a D217)

| Límite | Alcance | Dónde se guarda en producción | Valor |
|---|---|---|---|
| General | Todas las rutas, por IP | PostgreSQL, compartido | `LIMITE_PETICIONES_POR_MINUTO`; 1000 sin valor, **sin calibrar** |
| Público | Catálogo y configuración, por IP | PostgreSQL, compartido | `LIMITE_PUBLICO_POR_MINUTO`; 120 sin valor, **sin calibrar** |
| Por operación e IP | Cada operación sensible, por IP | PostgreSQL, compartido | `LIMITE_OPERACION_*_POR_MINUTO`; obligatorio |
| Por operación e identificador | Cada operación sensible, por cuenta, correo, teléfono u operador | PostgreSQL, compartido | `LIMITE_OPERACION_*_POR_IDENTIFICADOR`; obligatorio |
| Fallos de cuentas, enlaces y operadores | Cuenta e IP, sin un total por empresa | PostgreSQL, compartido | Secciones 8.3, 8.4 y 8.24 |
| Capacidad por empresa | Registros, reclamos y emisión de enlaces | PostgreSQL, compartido | Sección 8.24; no bloquea credenciales |
| Capacidad global de correos | Todas las empresas juntas, por hora | PostgreSQL, compartido | `CORREO_CAPACIDAD_GLOBAL_POR_HORA`; obligatorio |
| Excedente | Quien no ha usado la capacidad de una empresa agotada, por hora | PostgreSQL, compartido | `CORREO_CAPACIDAD_EXCEDENTE_POR_HORA`; obligatorio y menor que el global |

- En desarrollo, el general y el público siguen en la memoria del proceso, y una operación sin valor solo tiene el general.
- Si PostgreSQL no responde, la api responde 503: no deja pasar sin contar.

### Riesgo que permanece: bloquear a otra persona (D223 a D227)

Con el código público de una empresa ya no se puede bloquear a todos sus usuarios. Pero quien conozca además el correo de una persona puede bloquear su cuenta hasta 15 minutos, y repetirlo. La salida es «Olvidé mi contraseña»: al completarlo, con su MFA si lo exige, se quita ese bloqueo. Detalle y límites en la sección 8.24 de `autenticacion-centralizada.md`.

Desde D227 estos bloqueos repetidos se miden y generan una alerta, pero **no se impiden**. La alerta no dice qué cuenta es.

- [ ] **Decidir y aprobar por escrito, con responsable y fecha, una de estas opciones. Sin decidir:**
  - aceptar el riesgo temporal, con el restablecimiento como salida;
  - adoptar otro factor alternativo, que necesita una decisión nueva y su desarrollo.
- [ ] Definir cómo atenderá el soporte a quien quede bloqueado: indicarle el restablecimiento, sin pedirle ni cambiarle la contraseña.
- [ ] Tener el proveedor de correo funcionando: sin correo no hay esa salida.
- [ ] Calibrar la capacidad por empresa: `LIMITES_CUENTAS_REGISTRO_CLIENTE_POR_OPERACION`, `LIMITES_CUENTAS_RECLAMO_PERFIL_POR_OPERACION` y `ENLACES_EMISIONES_POR_EMPRESA` (50 por hora sin valor).
- [ ] Calibrar `CORREO_CAPACIDAD_GLOBAL_POR_HORA` con la cuota del proveedor, dejando margen para los avisos, que no cuentan en ese total, y `CORREO_CAPACIDAD_EXCEDENTE_POR_HORA` como una parte menor. En cada empresa, cada destinatario usa como máximo un excedente por tipo de operación en 24 horas: registro, restablecimiento y reclamo, hasta tres al día por empresa (D232, D234). Ese límite es fijo, no se calibra y no sustituye el global.
- [ ] Al desplegar D234 sobre una versión anterior, contar con que durante 24 horas algún destinatario puede recibir un excedente adicional: los contadores con la clave anterior no se consultan (sección 8.26).
- [ ] Vigilar la alerta `limite_operacion_alcanzado` con estas dimensiones: `capacidad_empresa`, la empresa agotó su cupo y se usa el excedente; `capacidad_excedente` y `capacidad_global`, hay correos que no se están enviando.
- [ ] Borrar de cada entorno las cinco variables retiradas (sección 8.24).

### Calibrar los valores

Ningún valor está aprobado. Pasos:

1. [ ] Designar a la persona responsable de la operación técnica. **Sin designar.**
2. [ ] Reunir en el proxy, durante un uso normal, las solicitudes por minuto, IP y ruta. La api no las guarda.
3. [ ] Para los límites por IP, partir del máximo de una bodega completa: todo su personal comparte la IP del Wi-Fi.
4. [ ] Para los límites por identificador, partir de lo que hace una sola persona. Deben ser menores que los de IP, o no protegerán nada.
5. [ ] Contrastar 1000 y 120 por minuto con esas medidas.
6. [ ] Probar los valores en un entorno de ensayo con carga parecida. Medir también cuánto tarda PostgreSQL: en producción cada solicitud escribe en él.
7. [ ] Aprobarlos por escrito, con fecha y responsable.
8. [ ] Después de publicar, revisar las alertas `limite_operacion_alcanzado`, que dicen la operación y la dimensión, y ajustar.

| Operación | Por IP | Por identificador |
|---|---|---|
| `INICIO_SESION` | [ ] | [ ] |
| `REGISTRO` | [ ] | [ ] |
| `ACTIVACION` | [ ] | No aplica |
| `RESTABLECIMIENTO` | [ ] | [ ] |
| `CREDENCIALES_PROPIAS` | [ ] | [ ] |
| `MFA` | [ ] | [ ] |
| `INVITACION` | [ ] | [ ] |
| `RECLAMO_PERFIL` | [ ] | [ ] |
| `SESION_OPERADOR` | [ ] | [ ] |
| `SOPORTE` | [ ] | [ ] |

### Calibrar la detección (D227, D230)

La detección no bloquea a nadie: un valor malo produce ruido o silencio, no cuentas bloqueadas. Ningún valor está propuesto.

| Variable | Rango | Cómo calibrarla |
|---|---|---|
| [ ] `DETECCION_BLOQUEOS_VENTANA_MINUTOS` | 31 a 1440 | Tiempo en que se suman los bloqueos de una cuenta |
| [ ] `DETECCION_BLOQUEOS_POR_CUENTA` | Desde 2 | Más de los que tiene una persona que olvidó su contraseña |
| [ ] `DETECCION_VENTANA_MINUTOS` | 1 a 1440 | Tiempo en que se suman cuentas u orígenes distintos |
| [ ] `DETECCION_IDENTIFICADORES_POR_ORIGEN` | Desde 2 | Más que las personas de una bodega que se equivocan detrás del mismo Wi-Fi |
| [ ] `DETECCION_ORIGENES_POR_EMPRESA` | Desde 2 | Más que los orígenes normales de una empresa: los celulares con datos cambian de IP |

- [ ] Medir primero en un entorno de ensayo con `GET /api/plataforma/metricas-auditoria`, en `detecciones`.
- [ ] Definir quién recibe las alertas `deteccion_acceso` y qué hace con ellas.

### Otros parámetros obligatorios

La api no arranca con `NODE_ENV=production` si falta alguno:

- [ ] `LIMITES_CLAVE`: 32 bytes aleatorios en base64 (`openssl rand -base64 32`), igual en todas las instancias y distinta de las demás claves. Definir quién la custodia y cada cuánto se rota, con los tres pasos de la sección 8.23. Los contadores del excedente duran 24 horas: la clave anterior se conserva al menos ese tiempo. Las claves en rotación van en `LIMITES_CLAVES_ANTERIORES`.
- [ ] `CONFIAR_PROXY`: las direcciones del proxy, como `loopback` si está en el mismo servidor, o `0` si no hay. Comprobar desde fuera que un `X-Forwarded-For` falso no cambia la IP.
- [ ] `ALMACENAMIENTO`: `r2` o `local`. Con `r2` son obligatorias además `R2_CUENTA_ID`, `R2_BUCKET`, `R2_CLAVE_ACCESO_ID` y `R2_CLAVE_ACCESO_SECRETA` (secciones 4 y 6 de [almacenamiento-r2.md](almacenamiento-r2.md)). Con `local`, el disco del servidor debe ser persistente.
- [ ] Tiempos de PostgreSQL, de 100 a 60000 milisegundos. Los de desarrollo son técnicos, **sin aprobar ni calibrar**:

  | Variable | En desarrollo | Cómo calibrarla |
  |---|---|---|
  | `POSTGRES_ESPERA_CONEXION_MS` | 5000 | Más que el máximo normal para conectarse con el pool ocupado |
  | `POSTGRES_ESPERA_CONSULTA_MS` | 15000 | Más que la consulta suelta más lenta en un uso normal |
  | `POSTGRES_ESPERA_RED_MS` | 30000 | Mayor que la anterior y que 15000, la transacción más larga |
  | `LIMITES_ESPERA_OPERACION_MS` | 2000 | Baja: cada solicitud espera por ella |

- [ ] Tiempo máximo por solicitud en el proxy, mayor que la suma de las esperas y de la transacción más larga, que es de 15 segundos (sección 8.22).

### Monitores (D220)

| Quién pregunta | Endpoint | Qué hace si falla |
|---|---|---|
| Supervisor del proceso o del contenedor | `GET /api/salud/vida` | Reiniciar la api |
| Balanceador o proxy | `GET /api/salud/disponibilidad` | Dejar de enviarle tráfico, **sin reiniciarla** |
| Aviso a una persona | `GET /api/salud/disponibilidad` | Revisar PostgreSQL |

- [ ] Configurar cada monitor con su endpoint. Nunca reiniciar por la disponibilidad: una caída de la base reiniciaría la api sin arreglar nada.
- [ ] Dar al monitor más tiempo que `LIMITES_ESPERA_OPERACION_MS`, y pedir varios fallos seguidos antes de actuar.
- [ ] Probarlo en un entorno de ensayo deteniendo PostgreSQL: la api no debe reiniciarse y debe volver sola.

## 3. Auditoría y alertas (D209, D211, D212)

### Qué pasa si PostgreSQL falla al rechazar una acción

| Momento de la caída | Respuesta | Auditoría |
|---|---|---|
| Antes de decidir | 503; no se acepta ni se rechaza nada | Nada que registrar |
| Después de rechazar y antes de registrar | La del rechazo, sin cambios | **Se pierde el evento**; queda la alerta |
| El proceso también cae | Sin respuesta | Se pierden el evento y la alerta |

La alerta es una línea JSON en la salida de errores de la api, por ejemplo:

```json
{"registro":"rechazos_accion_soporte","accion":"cierre_aviso","codigo":"sin_evidencia","alerta":"auditoria_no_registrada","fecha":"2026-12-16T15:00:00.000Z"}
```

No lleva operador, aviso, cola, correos, códigos, factores ni el error de la base. Por eso permite saber que se perdió un evento, pero no reconstruirlo.

**No hay auditoría duradera fuera de PostgreSQL.** La salida de la api es temporal y depende de quien la recoja. Mientras no haya un destino externo, una caída de la base puede ocultar intentos rechazados sin que nadie se entere.

### Elegir y validar el destino externo (D219)

La api tiene una interfaz para entregar las alertas, pero **ningún adaptador y ningún destino**. Al arrancar en producción lo avisa con `sin_destino_externo`.

1. [ ] Elegir el destino, fuera del servidor de la base, y quién lo paga y administra. **Sin elegir.**
2. [ ] Programar su adaptador: una clase que cumpla `DestinoAlertas` (`apps/api/src/comun/alertas/destino-alertas.ts`), con su propio tiempo máximo, sin agregar datos a la alerta ni escribir credenciales en los errores. Registrarlo en `crearDestinoAlertas` con un nombre para `ALERTAS_DESTINO`.
3. [ ] Guardar sus credenciales fuera del repositorio y definir cómo se rotan.
4. [ ] Hacer que una persona reciba aviso de `auditoria_no_registrada`, `limitador_no_disponible`, `alerta_no_entregada` y `deteccion_acceso`.
5. [ ] Probarlo en un entorno de ensayo: detener PostgreSQL, hacer una solicitud y comprobar que llega `limitador_no_disponible`; después cortar el destino y comprobar que la api sigue respondiendo y que sale `alerta_no_entregada`.
6. [ ] Comprobar en el destino que las alertas no llevan correos, direcciones IP, códigos ni nombres.
7. [ ] Definir cuánto tiempo las guarda, con la revisión de la sección 4.

Si la entrega falla, la api no la reintenta: la línea solo queda en su salida.

### Métricas y topes por calibrar

`GET /api/plataforma/metricas-auditoria?dias=7` da los totales por día, acción y código de los eventos aceptados, rechazados y suprimidos, hasta 31 días. Exige `plataforma.reclamos.ver`. No tiene pantalla y no cuenta los eventos perdidos, que solo dejan la alerta.

| Tope | Valor actual | Situación |
|---|---|---|
| Reenvíos rechazados: repetición y máximo diario | 15 minutos y 20 | Constantes conservadas por D199 |
| `SOPORTE_RECHAZOS_REPETICION_MINUTOS` | 5 | Técnico, sin calibrar |
| `SOPORTE_RECHAZOS_CIERRE_MAXIMO_DIARIO` | 40 | Técnico, sin calibrar |
| `SOPORTE_RECHAZOS_REANUDACION_MAXIMO_DIARIO` | 24 | Técnico, sin calibrar |

Un número alto de suprimidos con tope `maximo` indica que el tope oculta actividad; con tope `repetido`, que alguien insiste sobre lo mismo.

- [ ] Revisión de los topes por las personas responsables de la operación técnica y del soporte, antes de producción. **Sin designar.**

## 4. Retención de registros (D213)

Esta sección reúne información para la revisión. **No es asesoría legal y la revisión no se ha hecho.** No se propone ningún plazo. Salvo lo que indica la nota después de la tabla, el código no purga ninguna de estas categorías, y no debe hacerlo hasta que haya una política aprobada.

| Categoría | Tablas | Finalidad | Datos personales |
|---|---|---|---|
| Reclamos de perfiles | `reclamos_perfil_cliente`, `evidencias_reclamo_perfil`, `revisiones_reclamo_operador`, `aprobaciones_reclamo_operador` | Justificar por qué un perfil se vinculó o no a una cuenta | Cuenta, perfil, operador, contacto declarado y motivo escrito |
| Separaciones y correcciones | `solicitudes_separacion_perfil`, `correcciones_vinculo_operador`, `aprobaciones_correccion_operador` | Justificar un cambio de vínculo y quién lo pidió y aprobó | Cuenta, perfil, operador y motivo escrito |
| Cambios de contacto | `cambios_correo_contacto` | Detectar cambios antes de un reclamo | Correo enmascarado y quién lo cambió |
| Avisos y sus intentos | `avisos_correccion_vinculo`, `intentos_aviso_vinculo` | Demostrar que se intentó avisar | Cuenta, sin el correo |
| Acciones del soporte | `reenvios_aviso_vinculo`, `cierres_aviso_vinculo`, `reanudaciones_cola_correo` | Saber quién actuó, cuándo y por qué | Operador y motivo escrito |
| Acciones rechazadas | `rechazos_reenvio_aviso`, `rechazos_accion_soporte` | Detectar abusos o permisos mal asignados | Operador |
| Contadores | `rechazos_reenvio_suprimidos`, `rechazos_accion_suprimidos` | Calibrar los topes | Ninguno directo |
| Detección de accesos | `detecciones_acceso` | Ver bloqueos repetidos e intentos repartidos | Ninguno directo: totales por día |
| Rechazos por teléfono | `rechazos_telefono_cliente` | Explicar un rechazo genérico | Huella del teléfono, con clave |
| Aceptaciones y autorizaciones | `aceptaciones_cuenta`, `autorizaciones_promociones` | Probar qué aceptó cada persona y cuándo | Cuenta y versión del texto |
| Estado de perfiles | `clientes_estado_historial` | Saber quién desactivó o reactivó un perfil | Usuario y perfil |
| Recuperaciones centrales | `recuperaciones_cuenta`, `revisiones_recuperacion_operador`, `aprobaciones_recuperacion_operador` | Justificar por qué se recuperó o no una cuenta, y quién lo decidió | Cuenta, operador y motivo escrito |
| Correos de recuperación | `correos_recuperacion_cuenta`, `correos_recuperacion_historial`, `direcciones_correo_empresa` | Recuperar la cuenta, avisar y evitar direcciones repetidas | Correo completo, salvo en el historial, y cuenta |
| Dominios corporativos | `dominios_empresa` | Saber quién verificó o retiró un dominio y por qué | Operador y motivo escrito |
| Solicitudes de invitación | `solicitudes_invitacion` | Seguir una invitación sin revelar su resultado | Nombre escrito, correo enmascarado y quién invitó |
| Enlaces, códigos y sesiones de cuentas | `enlaces_cuenta`, `codigos_verificacion_cuenta`, `sesiones_cuenta`, `mfa_ingresos_cuenta`, `mfa_desafios_cuenta` | Comprobar que cada acceso se usa una vez y dentro de su plazo | Cuenta; correo en los enlaces y en los códigos de reclamo; navegador genérico en las sesiones |
| Factores de MFA | `mfa_totp_cuenta`, `mfa_passkeys_cuenta`, `mfa_codigos_recuperacion_cuenta` | Verificar a la persona al entrar | Cuenta y credenciales protegidas |
| Google | `vinculos_google_cuenta`, `intentos_google_cuenta` | Entrar con Google | Identificador de la cuenta de Google |
| Compra central | `traspasos_compra`, `codigos_resultado_compra` | Pasar la compra entre la tienda y el dominio central | Cuenta y pedido en los códigos; productos en los traspasos |
| Migración de cuentas | `migraciones_cuentas`, `migraciones_cuentas_detalle`, `comprobaciones_migracion_cuentas` | Demostrar el resultado de migrar cada empresa y poder revertir | Identificadores de cuenta y perfil |
| Roles y permisos | `roles_historial`, `usuario_permisos_historial` | Saber quién cambió un rol o un permiso | Usuario |
| Estado, código y subdominio de empresas | `eventos_estado_empresa`, `codigos_empresa`, `cambios_subdominio_empresa`, `invitaciones_dueno` | Saber quién cambió cada dato y por qué | Operador y motivo; teléfono en las invitaciones anteriores a la entrega 7 |
| Suscripciones y cobros | `suscripciones`, `cobros_suscripcion`, `saldos_suscripcion`, `terminaciones_suscripcion`, `avisos_suscripcion`, `pruebas_correo_cobros` | Demostrar qué se contrató, se cobró y se avisó | Operador, Administrador avisado, referencia del pago y motivos escritos |
| Operadores de plataforma | `sesiones_operador`, `verificaciones_correo_operador`, `desafios_webauthn_operador` y sus factores | Controlar el acceso de los operadores | Operador |
| Notificaciones push | `suscripciones_push` | Enviar avisos a un dispositivo | Usuario y dirección del dispositivo |
| Alertas de la api | Salida de la api, fuera de la base | Saber que se perdió un evento | Ninguno directo |

`limites_plataforma` no es auditoría. Guarda huellas de IP y de cuentas solo mientras dura cada ventana, y su purga actual sigue igual.

**Qué borra ya el código, fuera de esta política:**

- las sesiones de operadores, con su propia purga;
- los intentos de Google vencidos, al crear otro;
- lo que se quita o se reemplaza por su uso: factores de MFA, vínculos de Google y suscripciones push.

**Un límite para cualquier purga futura:**

- Los datos de negocio de una empresa (clientes, pedidos, facturas, pagos, devoluciones y fotos) no están en esta tabla. Su conservación y su cierre son de D7 y D9, en la fase 21, también sin plazos.

1. [ ] Contratar o designar la asesoría jurídica. **Sin designar.**
2. [ ] Entregarle esta tabla, las secciones 8.1 a 8.33 de `autenticacion-centralizada.md` y las secciones 10.3 a 10.7 de `arquitectura-multiempresa.md`.
3. [ ] Definir por cada categoría: finalidad, base legal, plazo, y qué pasa si una persona pide borrar sus datos.
4. [ ] Aprobar la política por escrito, con responsable y fecha.
5. [ ] Solo después: diseñar la purga, probarla con datos ficticios y aprobarla como decisión nueva.

### Textos legales (D138, D140, D150)

1. [ ] Redacción o revisión jurídica para Colombia de los términos, el aviso de tratamiento, la política de tratamiento y la autorización de promociones.
2. [ ] Publicarlos en direcciones estables y numerar cada versión.
3. [ ] Definir `CUENTAS_TERMINOS_*`, `CUENTAS_AVISO_TRATAMIENTO_*` y, si hay promociones, `CUENTAS_PROMOCIONES_CORREO_*`. Sin los dos primeros no se pueden activar cuentas.
4. [ ] Comprobar en la web que cada enlace abre la versión que se acepta, y que las promociones siguen opcionales y desmarcadas.
5. [ ] Definir qué se hace con quienes ya aceptaron cuando cambie una versión.

## 5. Soporte y permisos

- [ ] Designar al menos **dos** personas: quien revisa un caso no puede aprobarlo (D171, D174, D176, D284).
- [ ] Crear para cada una su propia cuenta de operador, con MFA. Nunca una cuenta compartida.
- [ ] Asignar a mano solo lo que cada función necesita.

| Función | Permisos |
|---|---|
| Revisar casos | `plataforma.reclamos.ver`, `plataforma.reclamos.revisar` |
| Aprobar casos y correcciones | `plataforma.reclamos.ver`, `plataforma.reclamos.aprobar` |
| Reenviar avisos | `plataforma.reclamos.ver`, `plataforma.avisos_vinculo.reenviar` |
| Cerrar avisos inciertos | `plataforma.reclamos.ver`, `plataforma.avisos_vinculo.cerrar` |
| Reanudar colas detenidas | `plataforma.reclamos.ver`, `plataforma.cola_correo.reanudar` |
| Consultar rechazos por teléfono | `plataforma.rechazos_telefono.ver` |
| Revisar recuperaciones de cuentas | `plataforma.recuperaciones.ver`, `plataforma.recuperaciones.revisar` |
| Aprobar recuperaciones de cuentas | `plataforma.recuperaciones.ver`, `plataforma.recuperaciones.aprobar` |
| Administrar dominios corporativos | `plataforma.dominios.gestionar` |
| Desarrollador de la plataforma (D302) | `plataforma.desarrollador`, solo. Incluye todos los demás |

- Una persona puede tener varias funciones. Aunque tenga las de revisar y aprobar, la base no le deja aprobar lo que ella misma revisó o propuso.
- Ninguno de estos permisos de reclamos, recuperaciones, avisos y colas se combina con los de administración de empresas: hace falta otra cuenta de operador.
- `plataforma.dominios.gestionar` no se combina con ningún otro permiso: la base lo rechaza. Necesita una cuenta de operador propia (D290).
- Ninguna migración ni script concede permisos por su cuenta. Se asignan con el procedimiento de la sección 8.16, porque el comando reemplaza la lista completa.
- [ ] Anotar quién recibió cada permiso, quién lo autorizó y cuándo. El sistema no guarda ese historial.
- [ ] Definir qué hacer si una de las dos personas no está: sin la segunda, los casos que exigen aprobación quedan en espera.

## 6. Validación del proveedor de correo

No hay proveedor elegido ni configurado, y la api solo entrega a un buzón local de desarrollo. La validación y las credenciales **bloquean producción**. Compruébalo con la documentación del proveedor y con una cuenta de ensayo:

- [ ] **Ámbito de la cuota:** si limita la cuenta, la credencial o la instancia. El adaptador lo declara en `ambito`.
- [ ] **`Retry-After`:** si lo envía, en qué respuestas y con qué formato. Comparar con el umbral de 24 horas (D198).
- [ ] **Idempotencia:** si acepta una clave por mensaje, cuánto la recuerda y qué responde si se repite.
- [ ] **Consulta de entrega:** si se puede preguntar por un envío y si distingue «aceptado» de «entregado». Solo «entregado» permite confirmar una entrega (D203).
- [ ] **Rechazo definitivo:** qué respuestas aseguran que el mensaje no salió. Solo esas pueden ser `ErrorCorreoTransaccional`.
- [ ] **Límite por minuto:** ajustar `AVISOS_VINCULO_POR_MINUTO` (20 sin valor) y contar también los demás correos.
- [ ] **Tiempo máximo de espera:** el adaptador debe cortar cada llamada **antes de 60 segundos**.
- [ ] **Recuperación de fallos:** cortar la red durante un envío, reiniciar la api y agotar la cuota. Ningún mensaje debe salir dos veces sin una acción del soporte.
- [ ] **Seguimiento de clics y aperturas desactivado** (D233): si el proveedor reescribe los enlaces, recibe el token. Comprobarlo con un mensaje real de ensayo: el enlace debe llegar igual, con todo lo que sigue a `#`.
- [ ] **Contenido de los mensajes:** si sus registros o paneles lo muestran, quién puede verlo y por cuánto tiempo. Incluye enlaces y códigos vigentes.
- [ ] **Credenciales:** quién las custodia, cómo se rotan y cómo se revocan. Nunca en el repositorio.
- [ ] **Dominio de envío:** autenticación del dominio y prueba de entrega en los buzones más usados.
- [ ] **Tratamiento de datos:** dónde guarda los correos y por cuánto tiempo, para la revisión jurídica.

## 7. Despliegue

1. Cumplir D162: comprobar el historial de migraciones del entorno. Detenerse si aplicó la versión editada de `20270107120000_roles_administrador_tienda`.
2. **Si el entorno tiene datos reales**, contar con una copia y haberla restaurado con éxito en otro servidor (D214). Las bases locales actuales solo tienen datos ficticios o de migraciones, según informó el dueño del proyecto, y no la necesitan.
3. Definir las variables. En producción son obligatorias las de la sección 2: diecinueve límites, los dos de capacidad de correos, los cinco de detección, la clave, el proxy, el almacenamiento y los cuatro tiempos de PostgreSQL. Instalar con `npm ci --include=dev` y compilar con `npm run build`: Prisma y TypeScript hacen falta para compilar y migrar. Conservar `node_modules` junto a lo compilado.
4. Detener la api anterior de forma ordenada, para que termine los envíos en curso.
5. Ejecutar `npm run db:deploy`, que aplica en orden las migraciones de «Migraciones pendientes», más abajo.
6. Ejecutar **después** `npm run db:roles`. Sin este paso fallan los límites compartidos y, en producción, toda la api responde 503.
7. Iniciar la api nueva y publicar la web, juntas. Comprobar en el alojamiento de la web (D233):
   - [ ] envía la cabecera `Referrer-Policy: no-referrer`;
   - [ ] redirige de `http` a `https`;
   - [ ] no inserta scripts ni analítica propios;
   - [ ] en un navegador real, al abrir un enlace de registro la barra queda sin el token, la consola no muestra errores de la política de contenido y las peticiones no llevan `Referer`.
8. Asignar los permisos de la sección 5.
9. Comprobar `GET /api/salud/disponibilidad`, un inicio de sesión y que las alertas llegan a su destino.
10. Con `ALMACENAMIENTO=r2`, completar la comprobación manual de la sección 6.4 de [almacenamiento-r2.md](almacenamiento-r2.md) antes de admitir fotos reales. Que la API arranque no prueba el acceso al bucket.

### Railway: un solo servicio

Con `NODE_ENV=production`, la API sirve también la web compilada (`apps/api/src/comun/web/servir-web.ts`), con `Referrer-Policy: no-referrer`. **Sin probar ni desplegar.** Los datos de Railway salen de su documentación, consultada el 2026-12-22.

| Ajuste del servicio | Valor |
|---|---|
| Directorio raíz | La raíz del repositorio, no `apps/api` |
| Comando de compilación | `npm run build` |
| Comando de inicio | `npm run start:prod -w @almacenity/api` (`npm start` hace lo mismo) |
| Ruta de comprobación de salud | `/api/salud/vida` |

- No uses `npm run build -w @almacenity/api`: no compila la web y la API no arranca.
- No uses `/api/salud/disponibilidad` como comprobación: Railway la repite después del despliegue y reiniciaría la API por una caída de la base.
- No actives `RAILPACK_PRUNE_DEPS`: `db:deploy` necesita Prisma, que es una dependencia de desarrollo.
- No hay `railway.json`: Railway lo declaró obsoleto y solo lo admite hasta el 2027-01-01. Los valores se escriben en el panel.
- [ ] `CONFIAR_PROXY`: la documentación consultada no publica las direcciones de su proxy. Averiguarlas antes de abrir el servicio. Con `0`, todas las personas compartirían la IP del proxy y, con ella, los límites por IP.
- [ ] Con `ALMACENAMIENTO=local` hace falta un volumen persistente. Sin él, las fotos se pierden en cada despliegue.
- [ ] Asociar al mismo servicio el dominio de `CENTRAL_ORIGEN` y los de las tiendas. Para las tiendas sirve un solo dominio comodín, `*.` seguido de `DOMINIO_PUBLICO`: Railway lo admite, pide dos registros CNAME y un TXT, y emite el certificado. Limita los dominios por servicio (2 en Hobby; 20 en Pro, ampliables si se piden), así que un dominio por tienda no escala. Documentación consultada el 2026-12-28, sin probar.

### Migraciones pendientes

Son 53, desde `20270107120000_roles_administrador_tienda` hasta `20270225120000_catalogo_mayorista`. **Ninguna consta como aplicada en un entorno real.** La base de desarrollo respondió el 2026-12-16 que no tenía migraciones pendientes; y el propietario ejecutó allí `db:deploy` y `db:roles` el 2026-12-22, sin que se haya comprobado el resultado.

- Van todas juntas, en orden y seguidas de `npm run db:roles`, **antes** de iniciar esta versión de la API. Sin ellas falla todo inicio de sesión.
- Hacen falta aunque no se use la función. Por ejemplo, las de Google y las de planes.

| Aplicada | Migraciones | Qué agregan | Antes de aplicar | Reversión |
|---|---|---|---|---|
| [ ] | `20270107120000_roles_administrador_tienda`, `20270108120000_permiso_clientes_gestionar`, `20270109120000_clientes_estado_historial` | Roles, permisos y estado de perfiles | **D162.** La primera se detiene si una empresa ya tiene un rol con esos nombres | No |
| [ ] | `20270110120000_limites_plataforma_concurrencia` | Corrección de los límites | — | No |
| [ ] | `20270111120000_codigo_empresa` | Código de empresa | Después, asignar los códigos pendientes (D153) | No |
| [ ] | `20270112120000_correo_enlaces_cuenta`, `20270113120000_sesiones_cuenta`, `20270114120000_mfa_cuentas`, `20270115120000_alta_restablecimiento_correo` | Correo, sesiones, MFA e invitaciones | — | No |
| [ ] | Las dieciocho de `20270116120000_compra_central` a `20270201120000_vigencia_enlace_registro` | Compra, reclamos, avisos, límites y detección | `20270118120000_soporte_reclamos_rechazos` borra de forma irreversible los teléfonos ya guardados en los rechazos | No |
| [ ] | `20270202120000_proposito_migracion_cuenta` | Enlace de migración | — | No |
| [ ] | `20270202130000_migracion_cuentas_empresa` | Migración de cuentas | — | Sí, antes de usarla |
| [ ] | `20270203120000_codigos_recuperacion_con_sal`, `20270204120000_limite_fallos_codigos_recuperacion`, `20270205120000_correos_recuperacion_cuenta` | Códigos guardados y correos de recuperación | — | Sí, sin datos nuevos |
| [ ] | `20270206120000_unicidad_correos_recuperacion` | Una dirección por cuenta | Buscar conflictos con la consulta de la sección 8.27 de `autenticacion-centralizada.md`: con alguno, se detiene sin cambios. Aplicada junto con la anterior no puede haberlos | Sí. Deja de cumplirse la regla |
| [ ] | `20270207120000_solicitudes_invitacion`, `20270208120000_google_cuentas`, `20270209120000_version_minima_token` | Solicitudes, Google y versión del token | — | No |
| [ ] | `20270210120000_planes_suscripciones`, `20270211120000_cobros_y_suspension_impago`, `20270212120000_ciclos_saldos_y_avisos_suscripcion`, `20270213120000_cierre_cobros_manuales` | Planes, cobros y suspensión | — | Sí, sin datos nuevos |
| [ ] | `20270214120000_cierre_terminaciones_programadas` | Cierre de terminaciones | — | Sí |
| [ ] | `20270215120000_propositos_recuperacion_cuenta` | Enlace y código de recuperación | — | No |
| [ ] | `20270215130000_recuperacion_central_cuentas` | Recuperación central | — | Sí, sin solicitudes ni operadores con sus permisos |
| [ ] | `20270216120000_dominios_corporativos` | Dominios verificados | — | Sí, sin dominios ni operadores con su permiso |
| [ ] | `20270217120000_cierre_telefono_primer_acceso` | Cierre del teléfono en el primer acceso central (D294) | — | Sí, si ninguna cuenta se cerró así |
| [ ] | `20270218120000_retiro_acceso_telefono` | D296: retira tablas/columnas/enlace de migración y cierre gradual del teléfono | Confirmar que el entorno no contiene datos reales de migración; aplicar primero en una base desechable | No, es una contracción irreversible |
| [ ] | `20270219120000_nombre_usuario_empresa` | Nombre de usuario opcional, único por empresa | — | No |
| [ ] | `20270220120000_google_registro_suscripcion` | D300: lectura de los vínculos del sujeto de Google verificado | — | No |
| [ ] | `20270221120000_permiso_desarrollador_plataforma`, `20270222120000_permiso_desarrollador_en_funciones_plataforma` | D302: permiso de desarrollador de la plataforma, sin asignarlo a nadie | — | No |
| [ ] | `20270223120000_archivos_por_eliminar_y_consumo` | Archivos por borrar y consumo de fotos. Sin ella falla la subida de fotos, también en disco | — | Sí |
| [ ] | `20270224120000_bienvenida_y_subdominio_propio` | Página de bienvenida y cambio del subdominio por la empresa (D304 y D306). Sin ella fallan esas dos pantallas y la limpieza de archivos | — | No |
| [ ] | `20270225120000_catalogo_mayorista` | Catálogo mayorista (D305). Sin ella fallan los productos, el catálogo y los pedidos | — | No |

**Reversión.** Catorce de las 53 tienen un archivo en `apps/api/prisma/reversiones/`. Casi todos se detienen si ya hay datos, y hay que ejecutarlos en orden inverso, con el procedimiento que explica cada archivo. Las otras 39 no tienen. Por eso, **con datos reales, volver atrás es restaurar la copia** (D214). La carpeta tiene además dos reversiones de migraciones anteriores (`20261209120000_roles_contraccion` y `20270104120000_varias_empresas`).

### Google (D109, D252 y D253)

Es opcional: sin configurarlo, los demás métodos funcionan igual. Detalle en la sección 8.28 de `autenticacion-centralizada.md`.

- [x] Decidir cómo se quita un vínculo y si restablecer la contraseña lo quita. **Resuelto por D252:** lo quita su titular con contraseña y, si la cuenta exige MFA, un factor; completar un restablecimiento también lo quita. Implementado y probado en una base desechable.
- [x] Decidir si cambiar la contraseña desde el perfil quita el vínculo. **Resuelto por D253:** sí, y cierra todas las sesiones. Implementado y probado en una base desechable, sin migración nueva. El personal la cambia en «Mi cuenta» y los clientes en «Perfil».
- [ ] Comprobar, antes de desplegar, qué cuentas no tienen un correo verificado: cambiar la contraseña exige la sesión central, así que no podrán hacerlo ni usar «Olvidé mi contraseña» hasta verificarlo. **Sin comprobar.**
- [ ] Decidir si hace falta un historial de vínculos y desvínculos. **Sin decidir.** Hoy solo quedan los avisos por correo.
- [ ] Definir el registro y la suscripción que reemplazarán la página provisional `/registro-google` (D300). **Sin definir.**
- [ ] Permitir entrar con un Google vinculado a varias empresas (defecto 2 de la sección 8.41). **Sin corregir.**
- [ ] Configurar `OPERADOR_DESARROLLADOR_GOOGLE_CORREO` donde el operador desarrollador deba entrar con Google (D303). **Sin comprobar.**
- [ ] Crear en Google Cloud un cliente OAuth de aplicación web y su pantalla de consentimiento, con los alcances `openid` y `email`. Registrar como única dirección de retorno `<CENTRAL_ORIGEN>/api/seguridad/google/retorno`. **Sin hacer.**
- [ ] Definir quién custodia `GOOGLE_CLIENTE_SECRETO`, cómo se rota y cómo se revoca. Nunca en el repositorio. **Sin definir.**
- [ ] Configurar el proxy para que no guarde la consulta de esa dirección: lleva el código de Google. **Sin comprobar.**
- [ ] Permitir que la API salga por HTTPS hacia Google. **Sin comprobar.**
- [ ] Probar con cuentas de ensayo reales: vincular, entrar, cancelar, quitar el vínculo y entrar con una cuenta administrativa. **Sin hacer;** las pruebas usan un Google simulado.
- [ ] Revisar las pautas de marca de Google para el botón, que hoy solo lleva texto, y si la revisión jurídica de los textos debe mencionar a Google (D150). **Sin hacer.**

### Planes, cobros y suspensión por impago (D254 a D283)

Detalle en `arquitectura-multiempresa.md`, secciones 10.3 a 10.7. Nada de esto se ha hecho en un entorno real.

1. Aplicar las migraciones pendientes, antes de desplegar esta versión de la API.
2. Aprobar por escrito nombres, precios, límites e impuestos, y cargarlos con una migración propia. Hasta entonces los planes siguen vacíos y no hay límites ni suspensión automática. La propuesta de valores, sin aprobar, y lo que falta para la modalidad anual están en [propuesta-planes.md](propuesta-planes.md). La página pública `/planes` los muestra sin avisar que son provisionales: no la publiques en producción antes de aprobarlos.
3. Medir las fotos reales con `npm run fotos:medir -- --base <nombre>` antes de decidir el límite de almacenamiento (D271). Hasta entonces no se exige; exigirlo necesita aprobar el valor (D280) y una migración nueva.
4. Antes de registrar la primera suscripción, acordar quién registra los cobros y en qué plazo. Un cobro sin registrar suspende a la empresa a los 7 días del vencimiento real, aunque la suscripción se haya registrado tarde (D273).
5. Conceder `plataforma.empresas.suscripcion` a quien corresponda; ninguna migración lo concede.
6. Configurar el proveedor de correo (D84, D144) y `AVISOS_VINCULO_ESPERAS_SEGUNDOS` **antes de cargar planes**: sin ellos no sale ningún aviso (D270) y la API no deja contratar ni cobrar (D279). Después, un operador confirma la prueba de envío desde la ficha de una empresa; hay que repetirla si cambia el proveedor o su credencial. Comprobar que cada Administrador tenga su correo de acceso verificado.
7. Resolver las decisiones abiertas de la sección 10.6, en especial qué pasa con una empresa después de terminar su suscripción: hoy queda activa, sin plan ni límites.
8. Piloto, antes de empezar la pasarela (D272, D283). Dejar por escrito:
   - [ ] Qué empresas participan, elegidas una por una y con su aceptación. **Sin elegir.**
   - [ ] Qué evidencia validará los cobros manuales, con cuántos ciclos o cuánto tiempo. **Sin definir.**
   - [ ] Quién revisa la evidencia y aprueba el paso a la pasarela. **Sin designar.**

`SUSPENSION_IMPAGO=desactivada` detiene la suspensión automática por impago y los avisos de vencimiento y de gracia que la anuncian. No cambia el estado comercial ni reactiva a nadie, y anular un cobro sigue suspendiendo si la suscripción queda vencida. Las terminaciones se cierran igual al final del periodo pagado: son otro proceso, sin interruptor. `AVISOS_SUSCRIPCION=desactivados` detiene el envío de avisos.

### Migración de las cuentas actuales (D134, D147)

**Retirada por D296:** no hay cuentas reales que migrar, y el migrador y sus tablas ya no existen. Las casillas sobre invitar, comprobar, revertir o conservar el acceso por teléfono quedan como historial. Siguen vigentes las de textos legales, recuperación central, dominios, empresa suspendida, invitaciones y retención.

Órdenes, situaciones y reversión en la sección 8.27 de `autenticacion-centralizada.md`. Las migraciones de la base están en la tabla de «Migraciones pendientes».

- [ ] Revisión jurídica de los textos que se aceptan en el primer acceso central (D235, D140, D150). **Pendiente.** El control ya está implementado y probado en una base desechable; sin los textos configurados, el acceso central responde 503.
- [ ] Avisar antes de publicar una versión nueva de un texto: cierra las sesiones centrales abiertas hasta que cada persona la acepte (D235).
- *Historial, reemplazado por D296:* informar a cada empresa qué hace la reversión (D236): cancela las invitaciones pendientes, pero quien ya aceptó conserva su correo verificado y su contraseña nueva.
- [x] Aprobar la matriz de evidencia por perfil que exige D240. **Resuelto por D284 y D285** (sección 8.30 de `autenticacion-centralizada.md`).
- [x] Decidir los detalles del contacto de recuperación que D242 dejó abiertos. **Resuelto por D245:** correo secundario, sesión central, MFA en las cuentas administrativas, espera de 24 horas y avisos a las direcciones verificadas.
- [x] Decidir si una dirección de recuperación puede pertenecer a más de una cuenta. **Resuelto por D246:** una sola cuenta por empresa, sin coincidir con ningún correo de acceso de ella; entre empresas puede repetirse. Implementado y probado en una base desechable.
- [x] Definir cómo se comprueba que el contacto del Administrador único es independiente de la empresa (D241, D242, D286). **Resuelto por D289 y D290; implementado, sin probar** (sección 8.31). Un dominio distinto no demuestra por sí solo quién controla el buzón.
- [x] Definir el dato del dominio corporativo de cada empresa: quién lo registra, cómo se comprueba, quién lo cambia y qué pasa con las empresas que no tienen uno. **Resuelto por D290; implementado, sin probar** (sección 8.31).
- [ ] Elegir servidores DNS de confianza y ponerlos en `DOMINIOS_DNS_SERVIDORES`. **Sin configurar.** Sin ellos no se verifica ningún dominio. La API no valida DNSSEC.
- [ ] Designar a quien administra los dominios y crear su cuenta de operador (D290). **Sin designar.**
- [ ] Registrar **todos** los dominios de correo de cada empresa, empezando por el principal. Con uno solo verificado ya se habilita la recuperación del Administrador único. **Sin hacer.**
- [x] Confirmar las 72 horas de vigencia del desafío DNS. **Resuelto por D291.**
- [ ] Decidir si los dominios verificados se vuelven a comprobar cada cierto tiempo. **Sin decidir.** Hoy siguen verificados hasta que se retiren.
- [ ] Probar la verificación de dominios y la regla del Administrador único antes de habilitarlas. **Sin probar.**
- [ ] Evaluar el sistema frente a todos los controles aplicables de AAL2, el nivel objetivo de las cuentas administrativas (D243). **Sin evaluar.** Hasta terminar, no afirmar que Almacenity cumple AAL2.
- [x] Comprobar los códigos de recuperación guardados frente a NIST y corregir el almacenamiento, el reemplazo, el consumo y el aviso (D243). **Implementado y probado en una base desechable** (sección 8.27).
- [x] Limitar a 100 los fallos consecutivos de los códigos guardados (D244). **Implementado y probado en una base desechable** (sección 8.27).
- [ ] Decidir si los avisos de seguridad se reintentan y qué contacto de soporte llevan. **Sin decidir.** Ya llegan a todas las direcciones verificadas de la cuenta (D245).
- [x] Decidir qué pasa con una cuenta administrativa que perdió el código guardado, tiene sus códigos deshabilitados por D244 sin otro factor o no tiene contacto de recuperación. **Resuelto por D284 y D287:** no se recupera por el soporte, y desde D296 tampoco conserva el acceso por teléfono.
- [x] Implementar el registro, la verificación y el cambio de los correos de recuperación (D242, D245). **Implementado y probado en una base desechable** (sección 8.27). Sin revisión visual.
- [ ] Antes de aplicar `20270206120000_unicidad_correos_recuperacion`, buscar direcciones en conflicto con la consulta de la sección 8.27. **Sin ejecutar.** Con algún conflicto, la migración se detiene sin cambios. Cada titular cambia su propia dirección con su sesión; ni el Administrador, ni el soporte, ni un script lo hacen por otra persona (D247). Quien no pueda autenticarse solo tiene la recuperación central, sin probar y con las pruebas de D284; sin ellas, la migración sigue detenida.
- [ ] Definir cómo se avisa a cada titular de que su dirección está en conflicto. **Sin definir.** Aplicar juntas las migraciones de D245 y D246 evita los conflictos, porque la tabla está vacía.
- [ ] Vigilar en el registro de la API las invitaciones cuyo envío falla: desde D247, quien invita ya no recibe ese error. **Sin hacer.** Desde D248 salen como alerta `tarea_cuentas_fallida`, sin datos de la cuenta; falta un destino externo de alertas (D219) y decidir si hace falta un registro duradero.
- [ ] Decidir si se purgan las invitaciones anuladas o vencidas, que siguen ocupando su correo (D248). **Sin decidir**, y sin plazos hasta aprobar la retención (D213).
- [ ] Definir la retención de `solicitudes_invitacion` (nombre escrito, correo enmascarado, rol, quién y cuándo) y si se purgan las anuladas, corregidas y vencidas (D250). **Sin definir**, y sin purga hasta aprobar la retención (D213).
- [ ] Decidir si el soporte necesita una vista de los fallos de entrega de las invitaciones, sin correos completos (D250). **Sin decidir.** Hoy solo queda la alerta `tarea_cuentas_fallida` en el registro de la API.
- [ ] Quitar `@LimitarAltas` y su configuración, sin uso desde que D249 retiró el registro heredado de clientes. **Sin hacer.**
- [ ] Con el registro solo por correo (D249), configurar `CENTRAL_ORIGEN` antes de que los clientes puedan crear su cuenta. **Sin configurar.** Sin él, nadie se registra solo y la compra va por WhatsApp.
- [ ] Probar la recuperación central antes de habilitarla: funciones de la base, permisos, las dos personas distintas, enlaces, concurrencia y pantallas. **Sin probar.** También hay que actualizar las pruebas que enumeran tablas, rutas, permisos y propósitos.
- [x] Definir la vía excepcional para las cuentas sin factores ni contactos de recuperación previos (D241). **Resuelto por D287: no hay ninguna.** Siguen sin acceso, también por teléfono desde D296.
- [ ] Decidir qué criterios se aplican a las cuentas de clientes y de la clase `desarrollador`, que D240 no incluye. **Sin decidir.** D288 las deja fuera de la recuperación central.
- [ ] Recuperación central de D237 a D243, con la matriz de D284 a D291. **Implementada, sin probar ni desplegar** (secciones 8.30 y 8.31 de `autenticacion-centralizada.md`). Cubre a empleados y cuentas administrativas con las pruebas exigidas, y al Administrador único solo si su empresa tiene un dominio verificado. Para las demás **no hay vía excepcional** (D287).
- [ ] Designar el equipo de soporte central de Almacenity, separado de los Administradores de las empresas, con al menos dos personas autorizadas distintas (D237, D239). **Sin designar.**
- [ ] Asignar los permisos de ese equipo y comprobar que no ve datos comerciales (D239). Los permisos existen en el código (sección 5) y ninguna migración los concede. **Sin asignar.**
- [ ] Definir la retención de los registros de esas revisiones, con revisión jurídica (D213, D239). **Sin definir.**
- *Historial, reemplazado por D296:* resolver todas esas cuentas antes de retirar el acceso por teléfono de forma global. D239 no autoriza retirarlo antes: una cuenta cuya identidad no se pudo comprobar conserva su acceso heredado y no pierde el teléfono hasta resolver su caso.
- *Historial, reemplazado por D296:* comprobar el cierre del acceso por teléfono por cuenta (D292) con el procedimiento de la sección 8.32 de `autenticacion-centralizada.md`. **Implementado, sin probar.** El retiro global sigue bloqueado por las cuentas sin resolver.
- [x] Decidir cómo entra el Administrador con la empresa suspendida (D18). **Resuelto por D293:** en solo lectura, por el acceso central.
- [x] Decidir si también se cierra el teléfono de las cuentas sin enlace de migración. **Resuelto por D294:** sí, con su primer acceso central completo.
- [ ] Comprobar D293 a D295 con el procedimiento de la sección 8.33 de `autenticacion-centralizada.md`. **Implementadas, sin probar.**
- [ ] Comprobar la respuesta de D18 en la entrada central: con la empresa suspendida y la contraseña correcta, los roles distintos del Administrador reciben `403 EMPRESA_SUSPENDIDA`, sin contar un fallo (paso 7 de la comprobación manual de la sección 8.33 de `autenticacion-centralizada.md`). **Implementado, sin probar.** Dos pruebas existentes esperan todavía el 401 anterior y deben actualizarse: el caso «empresa suspendida» de `entrada-central.service.spec.ts` y el de `entrada-central.e2e-spec.ts`.
- [ ] Decidir si se exige registrar un correo de recuperación, por ejemplo al Administrador único. **Sin decidir.** Hoy es voluntario, y sin él no hay recuperación (D287).
- [ ] Ensayo completo en un entorno aislado con datos ficticios, con su reversión.
- [ ] Designar quién ejecuta las órdenes y quién revisa las cuentas bloqueadas. **Sin designar.**
- [ ] Código asignado a cada empresa (D153).
- [ ] Pedir al personal y a los clientes de cada empresa que revisen su correo antes de invitar: quien reciba una invitación en un correo mal escrito puede quedarse con la cuenta.
- *Historial, reemplazado por D296:* por cada empresa, guardar la referencia de la copia y el resultado de `comprobar`.

## 8. Lista priorizada de pendientes

Resultado de la auditoría del 2026-12-19, actualizado el 2026-12-22 con la entrada única, en el orden recomendado. El detalle y las casillas están en las secciones anteriores; aquí solo van el orden, las dependencias y cómo se cierra cada punto. **Bloquea** indica que sin él no se puede pasar a producción.

### A. Antes de cualquier despliegue

| N.º | Pendiente | Tipo | Depende de | Se cierra cuando |
|---|---|---|---|---|
| 0 | Corregir los defectos 1 a 4 de la sección 8.41 de `autenticacion-centralizada.md`. El 1 deja sin acceso a clientes y Administradores | Decisión y código. **Bloquea** | — | Cada tipo de cuenta sale y vuelve a entrar desde la web |
| 1 | Actualizar las pruebas que enumeran rutas, tablas, permisos y propósitos, y las que aún usan el JWT o las tablas retiradas (sección 8.41). No incluyen las rutas de recuperación ni de dominios, así que, por lectura, `aislamiento-rutas.e2e-spec.ts` debe fallar | Código. **Bloquea** | — | Suites y CI en verde |
| 2 | Probar D284 a D303: dos personas distintas, enlaces, concurrencia, DNS simulado, empresa suspendida y entrada única | Código. **Bloquea** | 1 | Cada regla tiene una prueba que pasó en una base desechable |
| 3 | Recorrer las pantallas y los procedimientos de las secciones 8.33, 8.34 y 8.41 de `autenticacion-centralizada.md` | Comprobación manual. **Bloquea** | 2 | Resultado escrito, en celular, tableta y escritorio |
| 4 | Comprobar el tiempo real y las notificaciones push con la sesión central. Implementados con D296, sin probar | Comprobación manual | 1 | Los avisos llegan con una sesión central |
| 5 | Anular facturas desde la web. La API existe y la pantalla no | Código | — | Se anula con motivo desde la ficha de la factura |

### B. Migraciones

| N.º | Pendiente | Tipo | Depende de | Se cierra cuando |
|---|---|---|---|---|
| 6 | D162: revisar el historial de migraciones de cada entorno | Operativa. **Bloquea** | — | Hay un resultado escrito por entorno. Si alguno aplicó la versión editada, el despliegue se detiene |
| 7 | Copia restaurada con éxito, si hay datos reales (D214) | Operativa. **Bloquea** | — | Restauración probada en otro servidor |
| 8 | Aplicar las 53 migraciones y `db:roles` (sección 7) | Migración. **Bloquea** | 2, 6, 7 | `GET /api/salud/disponibilidad` correcto e inicio de sesión comprobado |

### C. Decisiones abiertas

| N.º | Decisión | Qué detiene |
|---|---|---|
| 9 | Aceptar los bloqueos repetidos de una cuenta o adoptar otro factor (D227, sección 2) | **Producción** |
| 10 | Retención, con revisión jurídica (D213, sección 4) | **Producción** |
| 11 | Proveedor de correo (D84, D144) y destino de alertas (D219) | **Producción** |
| 12 | Nombres, precios, límites, impuestos y periodo de prueba de los planes (D282) | Cobros |
| 13 | Qué pasa con una empresa al terminar su suscripción (D7) | Cobros |
| 14 | Empresas, evidencia y responsable del piloto (D283) | Piloto y pasarela |
| 15 | Valor y fecha del límite de almacenamiento (D280) | Ese límite |
| 16 | Clientes y clase `desarrollador` sin factores, fuera de la recuperación central (D288) | Esos casos |
| 17 | *Resuelta el 2026-12-20 sin decisión nueva:* la entrada central aplica D18. Falta probarla (sección 7) | Nada |
| 18 | Otras, sin efecto inmediato: exigir un correo de recuperación, aviso a titulares en conflicto, historial de Google, nueva comprobación de dominios, reintento de los avisos de seguridad, vista de invitaciones fallidas, purga de invitaciones anuladas, qué hacer con quien ya aceptó al cambiar un texto, cobro de los días de gracia y anticipación de los avisos de cobro | Nada inmediato |

### D. Producción

| N.º | Pendiente | Tipo | Depende de | Se cierra cuando |
|---|---|---|---|---|
| 19 | Textos legales (D140, D150, sección 4). Sin ellos el acceso central responde 503 | Operativa. **Bloquea** | Revisión jurídica | Versión y dirección aprobadas y configuradas |
| 20 | Adaptador del proveedor de correo | Código. **Bloquea** | 11 | Pasa la sección 6 |
| 21 | Adaptador del destino de alertas | Código. **Bloquea** | 11 | Pasa la sección 3 y una persona recibe la alerta de ensayo |
| 22 | Almacenamiento de fotos en Cloudflare R2. Adaptador escrito y sin probar; faltan bucket, credenciales y las decisiones de `almacenamiento-r2.md` | Operativa | Alojamiento elegido | Comprobación manual de la sección 6.4 y restauración ensayada (6.5) de ese documento, con las decisiones que bloquean resueltas |
| 23 | Entorno de despliegue. Railway como un solo servicio (sección 7), sin crear ni probar | Operativa. **Bloquea** | — | Ensayo con HTTPS, proxy y monitores (sección 2) |
| 24 | Personas y permisos de soporte, y una cuenta exclusiva para dominios (sección 5) | Operativa. **Bloquea** | 8 | Permisos asignados a mano, con MFA |
| 25 | Calibrar límites, capacidad, detección y tiempos, y definir claves y proxy (sección 2) | Operativa. **Bloquea** | 23 | Valores aprobados por escrito y la API arranca en producción |
| 26 | Servidores DNS y dominios de cada empresa (D290) | Operativa | 8, 24 | Cada empresa tiene verificados sus dominios de correo |
| 27 | Purga de registros vencidos | Código | 10 | Respeta la política y los límites de la sección 4 |
| 28 | Ensayo completo con datos ficticios, con su reversión | Comprobación manual. **Bloquea** | 3, 8, 19 a 26 | Acta con resultados |

### E. Cuentas, cobros y después

| N.º | Pendiente | Tipo | Depende de | Se cierra cuando |
|---|---|---|---|---|
| 29 | Asignar código a las empresas que no lo tengan (D153) | Operativa | 8 | Todas tienen código |
| 30 | *Retirado por D296:* no hay cuentas reales que migrar | — | — | — |
| 31 | *Hecho en el código por D296:* retiro global del acceso por teléfono. Falta probarlo (puntos 1 a 3) | — | — | — |
| 32 | Cargar los planes y medir las fotos reales | Migración y operativa | 12, 20 | Planes aprobados visibles y correo de cobros probado |
| 33 | Piloto de cobros manuales | Operativa | 13, 14, 32 | Evidencia aprobada por quien se designe |
| 34 | Fases 16 (acceso de soporte), 17 (demo por empresa), 19 (pasarela) y 21 (exportación y cierre) | Código | La 19, del punto 33; la 21, de sus plazos (D7, D9) | Cada fase con sus pruebas |
| 35 | Evaluar AAL2 (D243) | Operativa | 2 | Informe completo. Hasta entonces no se afirma que se cumpla |
| 36 | Deuda técnica: consulta de permisos por usuario en la web, carga de páginas bajo demanda, revisión de tipos de las pruebas en el CI y retiro de `@LimitarAltas` | Código | — | Cada punto resuelto |
