# Preparación para producción

Lista de lo que falta para usar el sistema con datos reales, a partir de D197 a D214. Parte del código revisado el 2026-12-16; el detalle técnico está en las secciones 8.17 a 8.21 de `autenticacion-centralizada.md`.

**Una casilla se marca cuando alguien hizo la tarea y dejó evidencia, no porque esté documentada aquí.** Hoy ninguna está hecha.

## 1. Bloqueos de producción

- [ ] Política de retención revisada por un profesional jurídico y aprobada (sección 4).
- [ ] Textos legales para Colombia revisados (D140, D150).
- [ ] Proveedor de correo elegido, configurado y validado, con sus credenciales custodiadas (sección 6).
- [ ] Al menos dos personas de soporte designadas, con sus permisos asignados a mano (sección 5).
- [ ] Límites por operación sensible calibrados y definidos: sin ellos la api no arranca con `NODE_ENV=production` (sección 2).
- [ ] Destino externo para las alertas, configurado y probado (sección 3).
- [ ] Copia restaurable y restauración probada, si el entorno tiene datos reales (sección 7).

## 2. Límites de tráfico (D210)

| Límite | Alcance | Dónde se guarda | Valor |
|---|---|---|---|
| General | Todas las rutas, por IP | Memoria de cada proceso | `LIMITE_PETICIONES_POR_MINUTO`; 1000 sin valor |
| Público | Catálogo, configuración y registro heredado, por IP | Memoria de cada proceso | `LIMITE_PUBLICO_POR_MINUTO`; 120 sin valor |
| Por operación sensible | Cada operación por separado, por IP | PostgreSQL, compartido | `LIMITE_OPERACION_*_POR_MINUTO`; sin valor inicial |
| Fallos de cuentas, enlaces y operadores | Cuenta, IP y operación o empresa | PostgreSQL, compartido | Secciones 8.3 y 8.4 |

- El general sigue siendo por proceso: con varias instancias, el total real se multiplica. Es una primera barrera, no la protección de las operaciones sensibles.
- Fuera de producción, una operación sin valor solo tiene el límite general, como hasta ahora.
- Si PostgreSQL no responde, las operaciones con límite responden 503: no se dejan pasar sin contar.

**Por calibrar.** Faltan los diez valores:

- [ ] `LIMITE_OPERACION_INICIO_SESION_POR_MINUTO`
- [ ] `LIMITE_OPERACION_REGISTRO_POR_MINUTO`
- [ ] `LIMITE_OPERACION_ACTIVACION_POR_MINUTO`
- [ ] `LIMITE_OPERACION_RESTABLECIMIENTO_POR_MINUTO`
- [ ] `LIMITE_OPERACION_CREDENCIALES_PROPIAS_POR_MINUTO`
- [ ] `LIMITE_OPERACION_MFA_POR_MINUTO`
- [ ] `LIMITE_OPERACION_INVITACION_POR_MINUTO`
- [ ] `LIMITE_OPERACION_RECLAMO_PERFIL_POR_MINUTO`
- [ ] `LIMITE_OPERACION_SESION_OPERADOR_POR_MINUTO`
- [ ] `LIMITE_OPERACION_SOPORTE_POR_MINUTO`

Para calibrarlos hacen falta las solicitudes por minuto, IP y ruta de un uso normal, que se obtienen del proxy: la api no las guarda. Todo el personal de una bodega comparte la IP de su Wi-Fi, así que un valor pensado para una sola persona bloquearía a todas. Después, la alerta `limite_operacion_alcanzado` indica qué operación llegó a su límite.

- [ ] Revisión y aprobación de los valores por la persona responsable de la operación técnica. **Sin designar.**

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

- [ ] Elegir un destino externo para la salida de la api, fuera del servidor de la base.
- [ ] Avisar a una persona cuando lleguen `auditoria_no_registrada` o `limitador_no_disponible`.
- [ ] Probarlo deteniendo una base de ensayo y comprobando que la alerta llega.
- [ ] Definir cuánto se guardan esas líneas, con la revisión de la sección 4.

Las conexiones a PostgreSQL no tienen un tiempo máximo de espera propio. Si la red se corta sin rechazar la conexión, una solicitud puede quedar esperando.

- [ ] Definir y probar ese tiempo máximo con la base de producción.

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
| Rechazos por teléfono | `rechazos_telefono_cliente` | Explicar un rechazo genérico | Huella del teléfono, con clave |
| Aceptaciones y autorizaciones | `aceptaciones_cuenta`, `autorizaciones_promociones` | Probar qué aceptó cada persona y cuándo | Cuenta y versión del texto |
| Estado de perfiles | `clientes_estado_historial` | Saber quién desactivó o reactivó un perfil | Usuario y perfil |
| Alertas de la api | Salida de la api, fuera de la base | Saber que se perdió un evento | Ninguno directo |

`limites_plataforma` no es auditoría. Guarda huellas de IP y de cuentas solo mientras dura cada ventana, y su purga actual sigue igual.

- [ ] Revisión jurídica de cada categoría: finalidad, base legal, plazo, y qué pasa si una persona pide borrar sus datos.
- [ ] Política de retención aprobada y con responsable.
- [ ] Solo después: diseñar la purga, probarla con datos ficticios y aprobarla como decisión nueva.

## 5. Soporte y permisos

- [ ] Designar al menos **dos** personas: quien revisa un caso no puede aprobarlo (D171, D174, D176).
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

- Una persona puede tener varias funciones. Aunque tenga las de revisar y aprobar, la base no le deja aprobar lo que ella misma revisó o propuso.
- Ninguno de estos permisos de reclamos, avisos y colas se combina con los de administración de empresas: hace falta otra cuenta de operador.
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
- [ ] **Credenciales:** quién las custodia, cómo se rotan y cómo se revocan. Nunca en el repositorio.
- [ ] **Dominio de envío:** autenticación del dominio y prueba de entrega en los buzones más usados.
- [ ] **Tratamiento de datos:** dónde guarda los correos y por cuánto tiempo, para la revisión jurídica.

## 7. Despliegue

1. Cumplir D162: comprobar el historial de migraciones del entorno. Detenerse si aplicó la versión editada de `20270107120000_roles_administrador_tienda`.
2. **Si el entorno tiene datos reales**, contar con una copia y haberla restaurado con éxito en otro servidor (D214). Las bases locales actuales solo tienen datos ficticios o de migraciones, según informó el dueño del proyecto, y no la necesitan.
3. Definir las variables. En producción son obligatorios los diez límites de la sección 2.
4. Detener la api anterior de forma ordenada, para que termine los envíos en curso.
5. Ejecutar `npm run db:deploy`.
6. Ejecutar **después** `npm run db:roles`. Sin este paso fallan los límites compartidos, los avisos y el panel de soporte.
7. Iniciar la api nueva y publicar la web.
8. Asignar los permisos de la sección 5.
9. Comprobar `GET /api/salud`, un inicio de sesión y que las alertas llegan a su destino.

Las migraciones no tienen reversión: con datos reales, volver atrás es restaurar la copia.
