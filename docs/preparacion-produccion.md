# Preparación para producción

Lista de lo que falta para usar el sistema con datos reales, a partir de D197 a D253. Parte del código revisado el 2026-12-16; el detalle técnico está en las secciones 8.17 a 8.28 de `autenticacion-centralizada.md`.

**Una casilla se marca cuando alguien hizo la tarea y dejó evidencia, no porque esté documentada aquí.** Hoy ninguna está hecha.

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
- [ ] Cuentas actuales migradas por empresa (D134, D147) (sección 8.27 de `autenticacion-centralizada.md`). Sin correo verificado nadie entra por el acceso central.

## 2. Límites de tráfico (D210, D215 a D217)

| Límite | Alcance | Dónde se guarda en producción | Valor |
|---|---|---|---|
| General | Todas las rutas, por IP | PostgreSQL, compartido | `LIMITE_PETICIONES_POR_MINUTO`; 1000 sin valor, **sin calibrar** |
| Público | Catálogo, configuración y registro heredado, por IP | PostgreSQL, compartido | `LIMITE_PUBLICO_POR_MINUTO`; 120 sin valor, **sin calibrar** |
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

Esta sección reúne información para la revisión. **No es asesoría legal y la revisión no se ha hecho.** No se propone ningún plazo. El código no purga ninguna de estas categorías, y no debe hacerlo hasta que haya una política aprobada.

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
| Alertas de la api | Salida de la api, fuera de la base | Saber que se perdió un evento | Ninguno directo |

`limites_plataforma` no es auditoría. Guarda huellas de IP y de cuentas solo mientras dura cada ventana, y su purga actual sigue igual.

1. [ ] Contratar o designar la asesoría jurídica. **Sin designar.**
2. [ ] Entregarle esta tabla y las secciones 8.8 a 8.26 de `autenticacion-centralizada.md`.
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
3. Definir las variables. En producción son obligatorias las de la sección 2: diecinueve límites, los dos de capacidad de correos, los cinco de detección, la clave, el proxy y los cuatro tiempos de PostgreSQL.
4. Detener la api anterior de forma ordenada, para que termine los envíos en curso.
5. Ejecutar `npm run db:deploy`.
6. Ejecutar **después** `npm run db:roles`. Sin este paso fallan los límites compartidos y, en producción, toda la api responde 503.
7. Iniciar la api nueva y publicar la web, juntas. Comprobar en el alojamiento de la web (D233):
   - [ ] envía la cabecera `Referrer-Policy: no-referrer`;
   - [ ] redirige de `http` a `https`;
   - [ ] no inserta scripts ni analítica propios;
   - [ ] en un navegador real, al abrir un enlace de registro la barra queda sin el token, la consola no muestra errores de la política de contenido y las peticiones no llevan `Referer`.
8. Asignar los permisos de la sección 5.
9. Comprobar `GET /api/salud/disponibilidad`, un inicio de sesión y que las alertas llegan a su destino.

Las migraciones no tienen reversión: con datos reales, volver atrás es restaurar la copia.

### Google (D109, D252 y D253)

Es opcional: sin configurarlo, los demás métodos funcionan igual. Detalle en la sección 8.28 de `autenticacion-centralizada.md`.

- [ ] Aplicar `20270208120000_google_cuentas` antes de desplegar esta versión de la API, **aunque no se use Google**. Sin ella falla la consulta del vínculo en «Correo de acceso» y «Perfil». **Sin aplicar.**
- [x] Decidir cómo se quita un vínculo y si restablecer la contraseña lo quita. **Resuelto por D252:** lo quita su titular con contraseña y, si la cuenta exige MFA, un factor; completar un restablecimiento también lo quita. Implementado y probado en una base desechable.
- [x] Decidir si cambiar la contraseña desde el perfil quita el vínculo. **Resuelto por D253:** sí, y cierra todas las sesiones. Implementado y probado en una base desechable, sin migración nueva. El personal la cambia en «Contraseña» y los clientes en «Perfil».
- [ ] Comprobar, antes de desplegar, qué cuentas no tienen un correo verificado: cambiar la contraseña exige la sesión central, así que no podrán hacerlo ni usar «Olvidé mi contraseña» hasta verificarlo. **Sin comprobar.**
- [ ] Aplicar `20270209120000_version_minima_token` antes de desplegar esta versión de la API, **aunque no se use Google**. Sin ella la API falla al consultar usuarios. **Sin aplicar.**
- [ ] Decidir si hace falta un historial de vínculos y desvínculos. **Sin decidir.** Hoy solo quedan los avisos por correo.
- [ ] Crear en Google Cloud un cliente OAuth de aplicación web y su pantalla de consentimiento, con los alcances `openid` y `email`. Registrar como única dirección de retorno `<CENTRAL_ORIGEN>/api/seguridad/google/retorno`. **Sin hacer.**
- [ ] Definir quién custodia `GOOGLE_CLIENTE_SECRETO`, cómo se rota y cómo se revoca. Nunca en el repositorio. **Sin definir.**
- [ ] Configurar el proxy para que no guarde la consulta de esa dirección: lleva el código de Google. **Sin comprobar.**
- [ ] Permitir que la API salga por HTTPS hacia Google. **Sin comprobar.**
- [ ] Probar con cuentas de ensayo reales: vincular, entrar, cancelar, quitar el vínculo y entrar con una cuenta administrativa. **Sin hacer;** las pruebas usan un Google simulado.
- [ ] Revisar las pautas de marca de Google para el botón, que hoy solo lleva texto, y si la revisión jurídica de los textos debe mencionar a Google (D150). **Sin hacer.**

### Planes, cobros y suspensión por impago (D254 a D283)

Detalle en `arquitectura-multiempresa.md`, secciones 10.3 a 10.7. Nada de esto se ha hecho en un entorno real.

1. Aplicar las migraciones `20270210120000_planes_suscripciones`, `20270211120000_cobros_y_suspension_impago`, `20270212120000_ciclos_saldos_y_avisos_suscripcion`, `20270213120000_cierre_cobros_manuales` y `20270214120000_cierre_terminaciones_programadas` (antes, D162) y `npm run db:roles`, **antes** de desplegar esta versión de la API.
2. Aprobar por escrito nombres, precios, límites e impuestos, y cargarlos con una migración propia. Hasta entonces los planes siguen vacíos y no hay límites ni suspensión automática.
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

Órdenes, situaciones y reversión en la sección 8.27 de `autenticacion-centralizada.md`.

- [ ] Revisión jurídica de los textos que se aceptan en el primer acceso central (D235, D140, D150). **Pendiente.** El control ya está implementado y probado en una base desechable; sin los textos configurados, el acceso central responde 503.
- [ ] Avisar antes de publicar una versión nueva de un texto: cierra las sesiones centrales abiertas hasta que cada persona la acepte (D235).
- [ ] Informar a cada empresa qué hace la reversión (D236): cancela las invitaciones pendientes, pero quien ya aceptó conserva su correo verificado y su contraseña nueva.
- [x] Aprobar la matriz de evidencia por perfil que exige D240. **Resuelto por D284 y D285** (sección 8.30 de `autenticacion-centralizada.md`).
- [x] Decidir los detalles del contacto de recuperación que D242 dejó abiertos. **Resuelto por D245:** correo secundario, sesión central, MFA en las cuentas administrativas, espera de 24 horas y avisos a las direcciones verificadas.
- [x] Decidir si una dirección de recuperación puede pertenecer a más de una cuenta. **Resuelto por D246:** una sola cuenta por empresa, sin coincidir con ningún correo de acceso de ella; entre empresas puede repetirse. Implementado y probado en una base desechable.
- [x] Definir cómo se comprueba que el contacto del Administrador único es independiente de la empresa (D241, D242, D286). **Resuelto por D289 y D290; implementado, sin probar** (sección 8.31). Un dominio distinto no demuestra por sí solo quién controla el buzón.
- [x] Definir el dato del dominio corporativo de cada empresa: quién lo registra, cómo se comprueba, quién lo cambia y qué pasa con las empresas que no tienen uno. **Resuelto por D290; implementado, sin probar** (sección 8.31).
- [ ] Aplicar `20270216120000_dominios_corporativos` y ejecutar `db:roles` antes de desplegar esa versión de la API. Sin ella fallan los correos de recuperación, la recuperación central y el panel de dominios. **Sin aplicar.**
- [ ] Elegir servidores DNS de confianza y ponerlos en `DOMINIOS_DNS_SERVIDORES`. **Sin configurar.** Sin ellos no se verifica ningún dominio. La API no valida DNSSEC.
- [ ] Designar a quien administra los dominios y crear su cuenta de operador (D290). **Sin designar.**
- [ ] Registrar **todos** los dominios de correo de cada empresa, empezando por el principal. Con uno solo verificado ya se habilita la recuperación del Administrador único. **Sin hacer.**
- [x] Confirmar las 72 horas de vigencia del desafío DNS. **Resuelto por D291.**
- [ ] Decidir si los dominios verificados se vuelven a comprobar cada cierto tiempo. **Sin decidir.** Hoy siguen verificados hasta que se retiren.
- [ ] Probar la verificación de dominios y la regla del Administrador único antes de habilitarlas. **Sin probar.**
- [ ] Evaluar el sistema frente a todos los controles aplicables de AAL2, el nivel objetivo de las cuentas administrativas (D243). **Sin evaluar.** Hasta terminar, no afirmar que Almacenity cumple AAL2.
- [x] Comprobar los códigos de recuperación guardados frente a NIST y corregir el almacenamiento, el reemplazo, el consumo y el aviso (D243). **Implementado y probado en una base desechable** (sección 8.27).
- [ ] Aplicar `20270203120000_codigos_recuperacion_con_sal` antes de desplegar esa versión de la API. Sin ella, crear o reemplazar códigos falla. **Sin aplicar.**
- [x] Limitar a 100 los fallos consecutivos de los códigos guardados (D244). **Implementado y probado en una base desechable** (sección 8.27).
- [ ] Aplicar `20270204120000_limite_fallos_codigos_recuperacion` antes de desplegar esa versión de la API. Sin ella, la API falla al consultar usuarios. **Sin aplicar.**
- [ ] Decidir si los avisos de seguridad se reintentan y qué contacto de soporte llevan. **Sin decidir.** Ya llegan a todas las direcciones verificadas de la cuenta (D245).
- [ ] Implementar la recuperación de las cuentas administrativas con dos pruebas, además de las dos aprobaciones del soporte (D243, D284). **Implementada, sin probar.** Cubre al Administrador único solo si su empresa tiene un dominio verificado (D289, D290).
- [x] Decidir qué pasa con una cuenta administrativa que perdió el código guardado, tiene sus códigos deshabilitados por D244 sin otro factor o no tiene contacto de recuperación. **Resuelto por D284 y D287:** no se recupera por el soporte y conserva temporalmente el acceso por teléfono.
- [x] Implementar el registro, la verificación y el cambio de los correos de recuperación (D242, D245). **Implementado y probado en una base desechable** (sección 8.27). Sin revisión visual.
- [ ] Aplicar `20270205120000_correos_recuperacion_cuenta` antes de desplegar esa versión de la API. Sin ella fallan el canje de códigos guardados, la lista nueva y el cambio del correo de acceso. **Sin aplicar.**
- [ ] Antes de aplicar `20270206120000_unicidad_correos_recuperacion`, buscar direcciones en conflicto con la consulta de la sección 8.27. **Sin ejecutar.** Con algún conflicto, la migración se detiene sin cambios. Cada titular cambia su propia dirección con su sesión; ni el Administrador, ni el soporte, ni un script lo hacen por otra persona (D247). Quien no pueda autenticarse queda bloqueado, y la migración detenida, hasta que exista la recuperación aprobada.
- [ ] Definir cómo se avisa a cada titular de que su dirección está en conflicto. **Sin definir.** Aplicar juntas las migraciones de D245 y D246 evita los conflictos, porque la tabla está vacía.
- [ ] Vigilar en el registro de la API las invitaciones cuyo envío falla: desde D247, quien invita ya no recibe ese error. **Sin hacer.** Desde D248 salen como alerta `tarea_cuentas_fallida`, sin datos de la cuenta; falta un destino externo de alertas (D219) y decidir si hace falta un registro duradero.
- [ ] Decidir si se purgan las invitaciones anuladas o vencidas, que siguen ocupando su correo (D248). **Sin decidir**, y sin plazos hasta aprobar la retención (D213).
- [ ] Aplicar `20270207120000_solicitudes_invitacion` antes de desplegar esa versión de la API. Sin ella fallan invitar y la lista de solicitudes (D250). **Sin aplicar.**
- [ ] Definir la retención de `solicitudes_invitacion` (nombre escrito, correo enmascarado, rol, quién y cuándo) y si se purgan las anuladas, corregidas y vencidas (D250). **Sin definir**, y sin purga hasta aprobar la retención (D213).
- [ ] Decidir si el soporte necesita una vista de los fallos de entrega de las invitaciones, sin correos completos (D250). **Sin decidir.** Hoy solo queda la alerta `tarea_cuentas_fallida` en el registro de la API.
- [ ] Quitar `@LimitarAltas` y su configuración, sin uso desde que D249 retiró el registro heredado de clientes. **Sin hacer.**
- [ ] Con el registro solo por correo (D249), configurar `CENTRAL_ORIGEN` antes de que los clientes puedan crear su cuenta. **Sin configurar.** Sin él, nadie se registra solo y la compra va por WhatsApp.
- [ ] Aplicar `20270206120000_unicidad_correos_recuperacion` antes de desplegar esa versión de la API. Sin ella, la regla de D246 no está protegida ante solicitudes simultáneas ni escrituras directas. **Sin aplicar.**
- [ ] Implementar el uso de esos correos en la recuperación central (D242). **Implementado, sin probar** (sección 8.30).
- [ ] Probar la recuperación central antes de habilitarla: funciones de la base, permisos, las dos personas distintas, enlaces, concurrencia y pantallas. **Sin probar.** También hay que actualizar las pruebas que enumeran tablas, rutas, permisos y propósitos.
- [ ] Aplicar `20270215120000_propositos_recuperacion_cuenta` y `20270215130000_recuperacion_central_cuentas`, y ejecutar `db:roles`, antes de desplegar esa versión de la API. **Sin aplicar.**
- [x] Definir la vía excepcional para las cuentas sin factores ni contactos de recuperación previos (D241). **Resuelto por D287: no hay ninguna.** Siguen bloqueadas para el acceso central y conservan el acceso por teléfono.
- [ ] Decidir qué criterios se aplican a las cuentas de clientes y de la clase `desarrollador`, que D240 no incluye. **Sin decidir.** D288 las deja fuera de la recuperación central.
- [ ] Implementar la revisión central de las cuentas sin correo, sesión ni factores, y de las que tienen un correo sin verificar o sin control demostrable (D237, D238), con la comprobación de identidad de D239 y la matriz aprobada de D240. **En parte, sin probar:** solo las que tienen las pruebas de D284. Las demás siguen bloqueadas (D287).
- [ ] Designar el equipo de soporte central de Almacenity, separado de los Administradores de las empresas, con al menos dos personas autorizadas distintas (D237, D239). **Sin designar.**
- [ ] Definir los límites de acceso de ese equipo, sin acceso general a datos comerciales (D239). **Sin definir.**
- [ ] Definir la retención de los registros de esas revisiones, con revisión jurídica (D213, D239). **Sin definir.**
- [ ] Completar esas revisiones antes de retirar el acceso por teléfono. D239 no autoriza retirarlo antes: una cuenta cuya identidad no se pudo comprobar conserva su acceso heredado y no pierde el teléfono hasta resolver su caso.
- [ ] Comprobar el cierre del acceso por teléfono por cuenta (D292) con el procedimiento de la sección 8.32 de `autenticacion-centralizada.md`. **Implementado, sin probar.** El retiro global sigue bloqueado por las cuentas sin resolver.
- [x] Decidir cómo entra el Administrador con la empresa suspendida (D18). **Resuelto por D293:** en solo lectura, por el acceso central.
- [x] Decidir si también se cierra el teléfono de las cuentas sin enlace de migración. **Resuelto por D294:** sí, con su primer acceso central completo.
- [ ] Comprobar D293 y D294 con el procedimiento de la sección 8.33 de `autenticacion-centralizada.md`. **Implementadas, sin probar.**
- [ ] Ensayo completo en un entorno aislado con datos ficticios, con su reversión.
- [ ] Designar quién ejecuta las órdenes y quién revisa las cuentas bloqueadas. **Sin designar.**
- [ ] Código asignado a cada empresa (D153).
- [ ] Pedir al personal y a los clientes de cada empresa que revisen su correo antes de invitar: quien reciba una invitación en un correo mal escrito puede quedarse con la cuenta.
- [ ] Por cada empresa, guardar la referencia de la copia y el resultado de `comprobar`.
