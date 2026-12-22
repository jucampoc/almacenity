# Propuesta de planes (sin aprobar)

**Estado: ejemplo del 2026-12-22, provisional y pendiente de aprobación.** Ningún valor de este documento es una tarifa. No hay planes cargados en ninguna base, ninguna migración los crea y D263 y D282 siguen vigentes.

Los valores se cambian en un solo archivo: `apps/web/src/paginas/planes/planes.ts`. La página pública `/planes` calcula desde ahí las doce mensualidades, el ahorro y el equivalente mensual. Si ese archivo y este documento difieren, vale el archivo.

## Valores de ejemplo

| | Inicial | Equipo |
|---|---|---|
| Pago mensual, impuestos incluidos | $ 80.000 | $ 238.000 |
| 12 mensualidades | $ 960.000 | $ 2.856.000 |
| Pago anual, un solo cobro por adelantado | $ 768.000 | $ 2.380.000 |
| Ahorro anual | $ 192.000 (20 %) | $ 476.000 (16,67 %) |
| Equivalente mensual del pago anual, solo para comparar | $ 64.000 | $ 198.333, aproximado |
| Cuentas activas del personal | 5 | 15 |
| Productos activos | 500 | 2.000 |
| Fotos de la empresa (propuesta, no se exige) | 1 GB | 5 GB |

## Por qué estas cifras

- **Precio.** Los del plan Inicial los indicó el propietario; los de Equipo son una propuesta. El de Inicial queda en el rango de programas de gestión para pymes en Colombia. Fuentes secundarias ubican a Alegra entre unos $ 17.900 y $ 179.900 al mes, con un usuario en su plan de $ 74.900, y a Siigo entre unos $ 80.000 y $ 191.000. Son productos distintos, con facturación electrónica y contabilidad que Almacenity no tiene. No se pudieron leer sus precios en las páginas oficiales: hay que verificarlos. No se calculó el costo de operar Almacenity.
- **Impuestos incluidos.** El sistema cobra un único monto por periodo, sin desglosar impuestos, así que el precio publicado es el que se paga. Si aplicara IVA del 19 %, la base mensual sería de unos $ 67.227 en Inicial y $ 200.000 en Equipo.
- **Ahorro anual.** Cada plan define su propio precio anual, por eso los porcentajes difieren. Se comparan con doce mensualidades al precio que se ofrece al mismo tiempo. El equivalente mensual no es un cobro: la página dice que el año se paga completo y por adelantado. `/planes` abre con la modalidad anual seleccionada y destaca el ahorro.
- **Cuentas.** Cinco cubren una persona por función: Administrador, encargada, empacador, distribuidor y una más. Quince permiten varios empacadores y distribuidores.
- **Productos activos.** D4 exige este límite y el sistema lo aplica. La bodega de referencia maneja cientos de productos; 2.000 deja margen a una mayor.
- **Fotos.** Cálculo sin medir: unos 200 KB por foto con su miniatura. Con el máximo de 10 fotos por producto, 500 productos ocuparían 1 GB y 2.000, 4 GB.

## Qué puede medir y aplicar el sistema

| Criterio | Cómo se mide | ¿Se aplica? |
|---|---|---|
| Cuentas del personal | Cuentas activas de clase `dueno` y `empleado` (D264). No cuentan clientes ni invitaciones pendientes | Sí, con un trigger, cuando la empresa tiene suscripción y la migración está aplicada |
| Productos activos | Productos con `activo` | Sí, igual que el anterior |
| Fotos | Suma de `producto_fotos.bytes` (foto y miniatura) y `devolucion_fotos.bytes`. Las fotos anteriores a esa columna no tienen tamaño y cuentan como cero | **No** (D271, D280). La migración `20270212120000_ciclos_saldos_y_avisos_suscripcion` retiró sus triggers |

Las fotos se guardan en WebP, con 1200 px de lado máximo y calidad 80; las de productos llevan además una miniatura de 300 px. El límite es compartido por toda la empresa. Los productos inactivos conservan sus fotos y también ocupan espacio.

Las tarjetas de `/planes` muestran el límite de fotos igual que los demás, sin indicar que no se aplica. Para exigirlo hacen falta la medición con `npm run fotos:medir`, un valor aprobado y una migración nueva. Si la página se publica antes, hay que retirar ese límite o aclarar que no se aplica.

## La modalidad anual todavía no existe en el sistema

Las suscripciones son mensuales (D4, D254 y D256). Cada cobro cubre un mes y debe ser igual al precio pactado, así que un pago anual con descuento no se puede registrar. Registrar doce cobros mensuales no serviría: sumarían el precio completo.

Antes de ofrecerla hacen falta:

1. Una decisión nueva que amplíe D4, D254 y D256.
2. Guardar la modalidad y el precio anual, y registrar un cobro que cubra doce meses.
3. Definir la terminación anticipada, el cambio de plan a mitad de año y la renovación.
4. Revisar los avisos, la gracia y la suspensión por impago con periodos de un año.

## Decisiones que faltan

1. Nombres de los planes y precios mensuales.
2. Impuestos. La computación en la nube está excluida de IVA (artículo 476, numeral 21, del Estatuto Tributario) solo si el servicio cumple las características, el modelo de servicio y el modelo de implementación que exige la DIAN ([oficio 17123 de 2019](https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_17123_2019.htm)). Cada prestador debe evaluarlo ([concepto 13566 de 2026](https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_13566_2026.htm)). Debe confirmarlo un contador.
3. Cuentas y productos incluidos.
4. Espacio de fotos y desde cuándo se exige (D280).
5. Precio anual de cada plan, si ambos deben tener el mismo porcentaje de ahorro y las condiciones de esa modalidad.
6. Excedentes. La propuesta es la conducta actual del sistema: se impide agregar más, se conserva lo existente y no hay cobros automáticos.
7. Periodo de prueba (D282). La página no ofrece ninguno.
8. Canal comercial: `CONTACTO_COMERCIAL` en `apps/web/src/paginas/portada/contenido.ts`.

## Cómo publicarla

1. Aprobar por escrito los valores y actualizar `planes.ts`.
2. Completar `CONTACTO_COMERCIAL` con el canal real: `{ canal: 'whatsapp', destino: '57…' }` o `{ canal: 'correo', destino: '…' }`.
3. Resolver la modalidad anual o retirarla de la página, que hoy abre con ella seleccionada.
4. Definir la condición de terminación anticipada y decidir dónde se publica, junto con el tratamiento de los excedentes. `/planes` muestra los límites de cada plan, pero no explica ninguna de las dos cosas.
5. Cambiar `PLANES_APROBADOS` a `true`. Eso permite que los buscadores indexen la página. Mientras tanto, la página no avisa a quien la visita que los valores son provisionales ni que los planes todavía no se pueden contratar: no la publiques antes de aprobarlos.
6. Cargar los mismos valores en la tabla `planes` con una migración propia, siguiendo la sección de planes de `preparacion-produccion.md`. La web no la lee ni la modifica: hay que mantener ambos iguales.

## Fuentes de los precios de referencia

- [Guía de Software: Alegra](https://www.guiadesoftware.com/software/alegra) y [Siigo](https://www.guiadesoftware.com/software/siigo)
- [Blog de Alegra: comparación con Siigo](https://blog.alegra.com/colombia/alegra-vs-siigo-colombia/), escrita por un competidor
