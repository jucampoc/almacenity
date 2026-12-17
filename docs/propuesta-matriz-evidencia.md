# Matriz de evidencia para recuperaciones centrales: propuesta

**Estado: propuesta pendiente de aprobación en su conjunto.** Este documento no es una decisión. D242 acepta el criterio de P1, P3, P5 y P7 (código a un contacto de recuperación), pero no está implementado. Nada de lo que hay aquí se puede usar todavía para aprobar una recuperación. Es material para que el dueño del producto apruebe, cambie o rechace cada fila. Las reglas aprobadas son D237 a D242, en `autenticacion-centralizada.md`.

Mientras no haya una matriz aprobada, ninguna recuperación sin sesión ni factores se puede aprobar. La cuenta afectada no obtiene acceso central ni pierde el acceso heredado por teléfono.

## Qué debe cumplir una evidencia (D240)

- **Independiente:** no depende solo de lo que digan quien solicita o la empresa.
- **Verificable:** el soporte la puede comprobar en su origen.
- **Anterior a la solicitud:** ya existía cuando se pidió la recuperación.

La evidencia no decide por sí misma: siempre revisan y aprueban dos personas autorizadas y distintas del soporte.

## Evidencia sugerida por perfil

«Administrador único» es el Administrador de la empresa cuando no hay otro activo en ella.

| Perfil | N.º | Evidencia sugerida | Estado | Qué acredita | Qué no acredita | Qué revisar antes de aprobarla |
|---|---|---|---|---|---|---|
| Empleado | P1 | Código enviado a un contacto de recuperación que la persona registró y verificó antes de la solicitud | Criterio aceptado por D242, sin implementar | Que la persona llega al contacto que se eligió desde la cuenta | Que el contacto no haya sido suplantado o presionado | No existe hoy: habría que diseñarlo, y solo serviría a quien lo registre antes de necesitarlo |
| Empleado | P2 | Documento laboral anterior a la solicitud, comprobado con quien lo emitió | Propuesta pendiente | Que una persona con ese nombre trabajaba en la empresa | Que quien solicita sea esa persona, ni que la cuenta sea suya | Si lo emite la propia empresa, puede no ser independiente. Contiene datos personales |
| Administrador de tienda | P3 | Código enviado a un contacto de recuperación registrado y verificado antes, como en P1 | Criterio aceptado por D242, sin implementar | Lo mismo que P1 | Lo mismo que P1 | Si se exige otro factor, que D242 deja por decidir |
| Administrador de tienda | P4 | Registro del sistema, anterior a la solicitud, de quién asignó el rol y cuándo | Propuesta pendiente | Que la cuenta tenía ese rol desde esa fecha | Quién es la persona que solicita | No identifica a nadie: solo podría acompañar a otra evidencia |
| Administrador de la empresa | P5 | Código enviado a un contacto de recuperación registrado y verificado antes, como en P1 | Criterio aceptado por D242, sin implementar | Lo mismo que P1 | Lo mismo que P1 | Lo mismo que P3 |
| Administrador de la empresa | P6 | Datos de la persona responsable que Almacenity registró al contratar la empresa, si existen | Propuesta pendiente | A quién reconoció la empresa como responsable en esa fecha | Que siga siéndolo, ni que quien solicita sea esa persona | Confirmar si Almacenity conserva ese registro y cómo se verificó |
| Administrador único | P7 | Código enviado a un contacto de recuperación registrado y verificado antes, que no dependa de la empresa | Criterio aceptado por D242, sin implementar | Lo mismo que P1 | Lo mismo que P1 | Si se debe exigir ese contacto a toda empresa con un solo Administrador |
| Administrador único | P8 | Registro público de la empresa, consultado en su origen, que nombre a su representante legal desde antes de la solicitud | Propuesta pendiente | Quién representa legalmente a la empresa | Que esa persona sea la titular de la cuenta, ni que sea quien solicita | No toda empresa tiene ese registro. Requiere revisión jurídica |

La matriz no está aprobada en conjunto. P2, P4, P6 y P8 siguen como propuesta pendiente y, aunque se aprueben, solo corroboran.

## Papel de cada evidencia (D241, D242)

D241 limita para qué puede servir cada fila. D242 acepta que el código a un contacto de recuperación baste como evidencia, siempre con la revisión y aprobación de dos personas distintas del soporte.

| Filas | Papel | Condiciones |
|---|---|---|
| P1, P3, P5, P7 | Puede bastar como evidencia (D242) | El contacto se registró y verificó antes de la solicitud y no es el que se intenta cambiar. En P7, además, es independiente de la empresa |
| P2, P4, P6, P8 | Solo corroboran | No demuestran que quien solicita sea titular de la cuenta y no bastan para aprobar |

Si la cuenta no tiene un factor ni un contacto de recuperación verificado previamente, sigue bloqueada para el acceso central y conserva el acceso heredado por teléfono. La aprobación de dos personas del soporte no sustituye la evidencia.

## Otras comprobaciones que solo corroboran

Esta regla ya está aprobada (D239, D240) y vale para todos los perfiles. Ni por separado ni juntas bastan para aprobar.

| Comprobación | Qué indica | Por qué no basta |
|---|---|---|
| Llamada al teléfono heredado | Que alguien contesta en el número que constaba | El número nunca se verificó y puede haber cambiado de dueño |
| Confirmación de un Administrador de la empresa | Que la empresa reconoce a la persona | La empresa no puede decidir la recuperación. Con un Administrador único no hay otro que confirme |

El documento de identidad no es una fila de la matriz. Es un recurso excepcional, se revisa presencialmente y no se conserva copia. Acredita quién es la persona, pero no que la cuenta sea suya: las cuentas actuales no se abrieron comprobando un documento.

## Qué falta decidir

1. Si P2, P4, P6 y P8 se aprueban como corroboración, se cambian o se descartan.
2. Los detalles del contacto de recuperación que D242 deja abiertos: período de espera, otros factores, a quién se notifica un cambio, tipos de contacto y si se puede registrar con una sesión heredada.
3. Qué pasa con las cuentas de clientes y de la clase `desarrollador`, que D240 y D242 no incluyen entre los perfiles. Sin criterios aprobados, sus casos tampoco se pueden aprobar.
4. Si se exige registrar un contacto de recuperación, por ejemplo a las empresas con un solo Administrador. No resuelve los casos de quien ya perdió el acceso sin registrarlo.
5. La vía excepcional para las cuentas sin factores ni contactos previos, con su evaluación de riesgos y su revisión jurídica (D241). Aquí no se propone ninguna.

6. Si Almacenity adopta AAL2 como nivel objetivo para las cuentas administrativas y, en ese caso, qué recuperación adicional exigiría.

### Recomendación sin aprobar: códigos de recuperación y AAL2

Al decidir el punto 6, conviene considerar los códigos de recuperación de un solo uso que se entregan al configurar el MFA. Ya existen en el código (D114, entrega 6) y hoy sirven para entrar cuando falta otro factor. Lo que falta decidir es si también contarían como uno de los dos códigos en una recuperación más exigente. Es una recomendación, no una decisión.

## Referencias

Son buenas prácticas. No son decisiones de producto ni requisitos legales para Almacenity.

- **NIST SP 800-63B (revisión 4), sección 4.2, «Account Recovery»:** https://pages.nist.gov/800-63-4/sp800-63b.html#recovery
  - Reconoce códigos de recuperación guardados, códigos enviados a una dirección verificada, contactos de recuperación y repetir la comprobación de identidad. Otro método debe basarse en un análisis de riesgos documentado.
  - **Cuentas sin verificación formal de identidad:** contempla recuperarlas con un código guardado, un código emitido o un contacto de recuperación establecido antes. Repetir la comprobación de identidad no es una opción, porque nunca se hizo. Las evidencias P2, P4, P6 y P8 no figuran entre esas vías.
  - **Cuentas cuyo nivel máximo de autenticación es AAL2:** describe opciones más exigentes. Pide una de estas tres:
    - dos códigos obtenidos por métodos distintos;
    - un código más un autenticador de un solo factor, vinculado a la cuenta, que la persona todavía controle;
    - repetir la comprobación de identidad, si la cuenta pasó por ella.
  - Pide avisar a la persona titular de toda recuperación.
  - **Relación con Almacenity:** tener MFA no convierte una cuenta en AAL2, que exige además otros requisitos. El nivel objetivo de Almacenity no está establecido, así que este documento no afirma que cumpla ni que incumpla AAL2. D242 es una decisión de producto: el código al contacto y la aprobación de dos personas del soporte no equivalen a los requisitos de recuperación de AAL2.
- **OWASP, Multifactor Authentication Cheat Sheet, «Resetting MFA»:** https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html#resetting-mfa
  - Dice que no hay una única forma mejor de hacerlo y que la recuperación no debe servir para saltarse el MFA.
  - Entre las opciones cita los códigos de un solo uso, un proceso riguroso del soporte para verificar la identidad y que otro usuario de confianza responda por la persona. En Almacenity esto último solo corrobora (D239).
