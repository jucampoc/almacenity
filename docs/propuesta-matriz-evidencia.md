# Matriz de evidencia para recuperaciones centrales: propuesta (historial)

> **Resuelta el 2026-12-19 por D284 a D291.** La matriz aprobada y su estado están en las secciones 8.30 y 8.31 de `autenticacion-centralizada.md`. Está implementada en el código, pero **sin probar ni desplegar** y con sus migraciones sin aplicar:
>
> - **Empleado:** P1, con la aprobación de dos personas distintas del soporte.
> - **Administradores de tienda, de la empresa y únicos:** P3, P5 o P7 y, además, un código de recuperación guardado, con las mismas dos aprobaciones.
> - **P2, P4, P6 y P8:** solo corroboran.
> - **Administrador único:** D289 y D290 exigen que su correo sea de un dominio distinto de los verificados de la empresa (sección 8.31). Sin ninguno verificado, su recuperación está bloqueada.
> - **Sin un contacto verificado previamente:** no hay vía excepcional (D287), tampoco con un documento, una llamada o la aprobación del soporte. Desde D296 la cuenta tampoco conserva el acceso por teléfono.
> - **Clientes y clase `desarrollador`:** fuera de alcance (D288).
>
> Lo que sigue es la propuesta original y se conserva como historial. Sus estados «pendiente» y «sin implementar» ya no rigen.

---

**Estado cuando se escribió: propuesta pendiente de aprobación en su conjunto.** Este documento no es una decisión. D242 acepta el código a un contacto de recuperación (P1, P3, P5 y P7) y D243 exige además un código de recuperación guardado en las cuentas administrativas (P3, P5 y P7). De eso solo están implementados la corrección de los códigos guardados, su límite de fallos consecutivos (D244) y el registro y cambio del contacto, que es un correo secundario (D245), único dentro de la empresa (D246). Un conflicto entre direcciones lo resuelve cada titular; quien no pueda autenticarse queda bloqueado (D247). La recuperación no está implementada. Nada de lo que hay aquí se puede usar todavía para aprobar una recuperación. Es material para que el dueño del producto apruebe, cambie o rechace cada fila. Las reglas aprobadas son D237 a D247, en `autenticacion-centralizada.md`.

*(Antes de D284.)* Mientras no haya una matriz aprobada, ninguna recuperación sin sesión ni factores se puede aprobar. La cuenta afectada no obtiene acceso central ni pierde el acceso heredado por teléfono.

## Qué debe cumplir una evidencia (D240)

- **Independiente:** no depende solo de lo que digan quien solicita o la empresa.
- **Verificable:** el soporte la puede comprobar en su origen.
- **Anterior a la solicitud:** ya existía cuando se pidió la recuperación.

La evidencia no decide por sí misma: siempre revisan y aprueban dos personas autorizadas y distintas del soporte.

## Evidencia sugerida por perfil (historial)

La columna «Estado» es la de la propuesta original. D284 aprobó P1, P3, P5 y P7, y D285 dejó P2, P4, P6 y P8 solo como corroboración.

«Administrador único» es el Administrador de la empresa cuando no hay otro activo en ella.

| Perfil | N.º | Evidencia sugerida | Estado | Qué acredita | Qué no acredita | Qué revisar antes de aprobarla |
|---|---|---|---|---|---|---|
| Empleado | P1 | Código enviado a un contacto de recuperación que la persona registró y verificó antes de la solicitud | Criterio aceptado por D242 y precisado por D245; registro implementado, recuperación sin implementar | Que la persona llega al contacto que se eligió desde la cuenta | Que el contacto no haya sido suplantado o presionado | Ya se puede registrar (D245), pero solo sirve a quien lo haga antes de necesitarlo y después de 24 horas. Cada dirección es de una sola cuenta dentro de la empresa (D246) |
| Empleado | P2 | Documento laboral anterior a la solicitud, comprobado con quien lo emitió | Propuesta pendiente | Que una persona con ese nombre trabajaba en la empresa | Que quien solicita sea esa persona, ni que la cuenta sea suya | Si lo emite la propia empresa, puede no ser independiente. Contiene datos personales |
| Administrador de tienda | P3 | Código enviado a un contacto de recuperación registrado y verificado antes, como en P1 | Necesario, pero no basta (D243); registro implementado (D245), recuperación sin implementar | Lo mismo que P1 | Lo mismo que P1 | D243 exige además un código de recuperación guardado, ya corregido y con un tope de 100 fallos consecutivos (D244) |
| Administrador de tienda | P4 | Registro del sistema, anterior a la solicitud, de quién asignó el rol y cuándo | Propuesta pendiente | Que la cuenta tenía ese rol desde esa fecha | Quién es la persona que solicita | No identifica a nadie: solo podría acompañar a otra evidencia |
| Administrador de la empresa | P5 | Código enviado a un contacto de recuperación registrado y verificado antes, como en P1 | Necesario, pero no basta (D243); registro implementado (D245), recuperación sin implementar | Lo mismo que P1 | Lo mismo que P1 | Lo mismo que P3 |
| Administrador de la empresa | P6 | Datos de la persona responsable que Almacenity registró al contratar la empresa, si existen | Propuesta pendiente | A quién reconoció la empresa como responsable en esa fecha | Que siga siéndolo, ni que quien solicita sea esa persona | Confirmar si Almacenity conserva ese registro y cómo se verificó |
| Administrador único | P7 | Código enviado a un contacto de recuperación registrado y verificado antes, que no dependa de la empresa | Necesario, pero no basta (D243); registro implementado (D245), recuperación sin implementar | Lo mismo que P1 | Lo mismo que P1 | Si se debe exigir ese contacto a toda empresa con un solo Administrador |
| Administrador único | P8 | Registro público de la empresa, consultado en su origen, que nombre a su representante legal desde antes de la solicitud | Propuesta pendiente | Quién representa legalmente a la empresa | Que esa persona sea la titular de la cuenta, ni que sea quien solicita | No toda empresa tiene ese registro. Requiere revisión jurídica |

*(Antes de D284 y D285.)* La matriz no está aprobada en conjunto. P2, P4, P6 y P8 siguen como propuesta pendiente y, aunque se aprueben, solo corroboran.

## Papel de cada evidencia (D241 a D246)

D241 limita para qué puede servir cada fila. D242 acepta que el código a un contacto de recuperación baste como evidencia, siempre con la revisión y aprobación de dos personas distintas del soporte. D243 lo limita: en las cuentas administrativas hace falta, además, un código de recuperación guardado.

| Filas | Papel | Condiciones |
|---|---|---|
| P1 | Puede bastar como evidencia (D242) | El contacto se registró y verificó antes de la solicitud, no es el que se intenta cambiar y ya había cumplido la espera de 24 horas (D245) |
| P3, P5, P7 | Una de las dos pruebas exigidas (D243) | Las mismas condiciones del contacto que en P1. En P7, además, es independiente de la empresa. La otra prueba es un código de recuperación guardado, de un solo uso, que cumpla NIST |
| P2, P4, P6, P8 | Solo corroboran | No demuestran que quien solicita sea titular de la cuenta y no bastan para aprobar |

Si la cuenta no tiene un factor ni un contacto de recuperación verificado previamente, sigue bloqueada para el acceso central y conserva el acceso heredado por teléfono. La aprobación de dos personas del soporte no sustituye la evidencia.

## Otras comprobaciones que solo corroboran

Esta regla ya está aprobada (D239, D240) y vale para todos los perfiles. Ni por separado ni juntas bastan para aprobar.

| Comprobación | Qué indica | Por qué no basta |
|---|---|---|
| Llamada al teléfono heredado | Que alguien contesta en el número que constaba | El número nunca se verificó y puede haber cambiado de dueño |
| Confirmación de un Administrador de la empresa | Que la empresa reconoce a la persona | La empresa no puede decidir la recuperación. Con un Administrador único no hay otro que confirme |

El documento de identidad no es una fila de la matriz. Es un recurso excepcional, se revisa presencialmente y no se conserva copia. Acredita quién es la persona, pero no que la cuenta sea suya: las cuentas actuales no se abrieron comprobando un documento.

## Qué faltaba decidir

| Pregunta de la propuesta | Cómo quedó |
|---|---|
| 1. Si P2, P4, P6 y P8 se aprueban, se cambian o se descartan | Solo corroboran (D285) |
| 2. Cómo se comprueba que la dirección del Administrador único es independiente de la empresa | Dominio distinto de los verificados de la empresa (D289, D290) |
| 3. Qué pasa con las cuentas de clientes y de la clase `desarrollador` | Fuera de la recuperación central (D288). No hay otro criterio aprobado para ellas |
| 4. Si se exige registrar un contacto de recuperación | **Sin decidir.** Hoy es voluntario |
| 5. La vía excepcional para las cuentas sin factores ni contactos previos (D241) | No hay ninguna (D287) |
| 6. Qué pasa con una cuenta administrativa sin código guardado utilizable o sin contacto | No se recupera y conserva temporalmente el acceso por teléfono (D284, D287) |

Los códigos guardados ya se evaluaron y corrigieron, y D244 fijó e implementó su tope de fallos consecutivos. La evaluación del sistema frente a AAL2 está pendiente. El detalle está en la sección 8.27 de `autenticacion-centralizada.md`.

## Referencias

Son buenas prácticas, no requisitos legales para Almacenity. La única decisión de producto que adopta una de ellas es D243, que fija AAL2 como objetivo de las cuentas administrativas.

- **NIST SP 800-63B (revisión 4), sección 4.2, «Account Recovery»:** https://pages.nist.gov/800-63-4/sp800-63b.html#recovery
  - Reconoce códigos de recuperación guardados, códigos enviados a una dirección verificada, contactos de recuperación y repetir la comprobación de identidad. Otro método debe basarse en un análisis de riesgos documentado.
  - **Cuentas sin verificación formal de identidad:** contempla recuperarlas con un código guardado, un código emitido o un contacto de recuperación establecido antes. Repetir la comprobación de identidad no es una opción, porque nunca se hizo. Las evidencias P2, P4, P6 y P8 no figuran entre esas vías.
  - **Cuentas cuyo nivel máximo de autenticación es AAL2:** describe opciones más exigentes. Pide una de estas tres:
    - dos códigos obtenidos por métodos distintos;
    - un código más un autenticador de un solo factor, vinculado a la cuenta, que la persona todavía controle;
    - repetir la comprobación de identidad, si la cuenta pasó por ella.
  - Pide avisar a la persona titular de toda recuperación.
  - **Relación con Almacenity:** D243 adopta AAL2 como objetivo para las cuentas administrativas y elige la primera de esas tres opciones. Falta evaluar e implementar todos los controles aplicables, así que no se puede afirmar que Almacenity cumpla AAL2. Tener MFA no convierte una cuenta en AAL2. El código al contacto y la aprobación de dos personas del soporte, sin el código guardado, no equivalen a la recuperación AAL2.
- **OWASP, Multifactor Authentication Cheat Sheet, «Resetting MFA»:** https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html#resetting-mfa
  - Dice que no hay una única forma mejor de hacerlo y que la recuperación no debe servir para saltarse el MFA.
  - Entre las opciones cita los códigos de un solo uso, un proceso riguroso del soporte para verificar la identidad y que otro usuario de confianza responda por la persona. En Almacenity esto último solo corrobora (D239).
