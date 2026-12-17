# Matriz de evidencia para recuperaciones centrales: propuesta

**Estado: propuesta pendiente de aprobación.** Este documento no es una decisión y nada de lo que sugiere se puede usar para aprobar una recuperación. Es material para que el dueño del producto apruebe, cambie o rechace cada fila. Las reglas aprobadas son D237 a D240, en `autenticacion-centralizada.md`.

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
| Empleado | P1 | Código enviado a un contacto de recuperación que la persona registró y verificó antes de la solicitud | Propuesta pendiente | Que la persona llega al contacto que se eligió desde la cuenta | Que el contacto no haya sido suplantado o presionado | No existe hoy: habría que diseñarlo, y solo serviría a quien lo registre antes de necesitarlo |
| Empleado | P2 | Documento laboral anterior a la solicitud, comprobado con quien lo emitió | Propuesta pendiente | Que una persona con ese nombre trabajaba en la empresa | Que quien solicita sea esa persona, ni que la cuenta sea suya | Si lo emite la propia empresa, puede no ser independiente. Contiene datos personales |
| Administrador de tienda | P3 | Código enviado a un contacto de recuperación registrado y verificado antes, como en P1 | Propuesta pendiente | Lo mismo que P1 | Lo mismo que P1 | Si una cuenta que exige MFA necesita una segunda evidencia además de esta |
| Administrador de tienda | P4 | Registro del sistema, anterior a la solicitud, de quién asignó el rol y cuándo | Propuesta pendiente | Que la cuenta tenía ese rol desde esa fecha | Quién es la persona que solicita | No identifica a nadie: solo podría acompañar a otra evidencia |
| Administrador de la empresa | P5 | Código enviado a un contacto de recuperación registrado y verificado antes, como en P1 | Propuesta pendiente | Lo mismo que P1 | Lo mismo que P1 | Lo mismo que P3 |
| Administrador de la empresa | P6 | Datos de la persona responsable que Almacenity registró al contratar la empresa, si existen | Propuesta pendiente | A quién reconoció la empresa como responsable en esa fecha | Que siga siéndolo, ni que quien solicita sea esa persona | Confirmar si Almacenity conserva ese registro y cómo se verificó |
| Administrador único | P7 | Código enviado a un contacto de recuperación registrado y verificado antes, que no dependa de la empresa | Propuesta pendiente | Lo mismo que P1 | Lo mismo que P1 | Si se debe exigir ese contacto a toda empresa con un solo Administrador |
| Administrador único | P8 | Registro público de la empresa, consultado en su origen, que nombre a su representante legal desde antes de la solicitud | Propuesta pendiente | Quién representa legalmente a la empresa | Que esa persona sea la titular de la cuenta, ni que sea quien solicita | No toda empresa tiene ese registro. Requiere revisión jurídica |

Ninguna fila dice qué combinación basta. Eso también debe aprobarse para cada perfil.

## Lo que solo corrobora

Esta regla ya está aprobada (D239, D240) y vale para todos los perfiles. Ni por separado ni juntas bastan para aprobar.

| Comprobación | Qué indica | Por qué no basta |
|---|---|---|
| Llamada al teléfono heredado | Que alguien contesta en el número que constaba | El número nunca se verificó y puede haber cambiado de dueño |
| Confirmación de un Administrador de la empresa | Que la empresa reconoce a la persona | La empresa no puede decidir la recuperación. Con un Administrador único no hay otro que confirme |

El documento de identidad no es una fila de la matriz. Es un recurso excepcional, se revisa presencialmente y no se conserva copia. Acredita quién es la persona, pero no que la cuenta sea suya: las cuentas actuales no se abrieron comprobando un documento.

## Qué falta decidir

1. Qué evidencias se aprueban, se cambian o se descartan.
2. Qué combinación basta para cada perfil.
3. Qué pasa con las cuentas de clientes y de la clase `desarrollador`, que D240 no incluye entre los perfiles. Sin criterios aprobados, sus casos tampoco se pueden aprobar.
4. Si se diseña el contacto de recuperación, que no resuelve los casos actuales de quien no lo registró.

## Referencias

Son buenas prácticas. No son decisiones de producto ni requisitos legales para Almacenity.

- **NIST SP 800-63B (revisión 4), sección 4.2, «Account Recovery»:** https://pages.nist.gov/800-63-4/sp800-63b.html#recovery
  - Reconoce códigos de recuperación guardados, códigos enviados a una dirección verificada, contactos de recuperación y repetir la comprobación de identidad. Otro método debe basarse en un análisis de riesgos documentado.
  - Si la identidad no se comprobó al abrir la cuenta, no admite repetir esa comprobación y pide un código o un contacto de recuperación. Una revisión manual con P2, P4, P6 o P8 se apartaría de esa recomendación.
  - Pide avisar a la persona titular de toda recuperación.
- **OWASP, Multifactor Authentication Cheat Sheet, «Resetting MFA»:** https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html#resetting-mfa
  - Dice que no hay una única forma mejor de hacerlo y que la recuperación no debe servir para saltarse el MFA.
  - Entre las opciones cita los códigos de un solo uso, un proceso riguroso del soporte para verificar la identidad y que otro usuario de confianza responda por la persona. En Almacenity esto último solo corrobora (D239).
