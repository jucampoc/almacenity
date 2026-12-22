# Semillas de demostración locales

Las semillas de demostración solo operan en desarrollo y rechazan bases remotas y bases e2e. No leen ni crean credenciales de desarrollador; las cuentas de operadores se aprovisionan por separado. Define contraseñas ficticias en tu configuración local a partir de `apps/api/.env.demo.example` y no uses correos ni contraseñas reales para datos de muestra.

## Preparación

1. Configura en `apps/api/.env` las contraseñas de demo que aparecen en `apps/api/.env.demo.example`.
2. Asigna a cada `SEMILLA_DEMO_CONTRASENA_*` una contraseña distinta (8–72 caracteres). La misma cuenta demo conserva su contraseña al repetir una semilla; cambiar una variable no la actualiza.
3. Mantén `CENTRAL_ORIGEN` y `DOMINIO_PUBLICO` en localhost. Las variables de textos legales y límites son opcionales en `NODE_ENV=development`: sin textos no se piden aceptaciones, y los límites ausentes usan un umbral local amplio de 100 000 intentos. Estos valores automáticos solo aplican al desarrollo local.

## Empresa principal con datos de demostración

```bash
NODE_ENV=development npm run db:seed:demo
```

Agrega las cuentas y los datos de catálogo, inventario, pedidos, devoluciones y cobros a la empresa principal. Cada cuenta inicia sesión en la ruta única `/iniciar-sesion` con `nombreUsuario@identificadorEmpresa` y su contraseña. La orden imprime el identificador de la empresa y cada acceso completo.

## Empresas de demostración adicionales

```bash
NODE_ENV=development npm run db:seed:demo:multiempresa
```

Crea o reutiliza las empresas `supertoys` y `casahogar`, y provisiona en cada una cuentas de administrador, tienda, encargada, empacador, distribuidor, empleado y cliente. Por ejemplo, el usuario administrador de Super Toys entra como `administrador@supertoys`. Los nombres de usuario son únicos dentro de cada empresa, por lo que pueden repetirse entre empresas. También carga en cada empresa productos, categorías, ubicaciones, existencias, alertas de stock, clientes, pedidos, facturas y pagos, incluidos pedidos entregados y casos para las vistas de cobros. Agrega además entregas y devoluciones recientes para que los informes de utilidad y productos entregados tengan datos dentro del período inicial.

Ambas órdenes son idempotentes para las cuentas: las cuentas existentes no reciben cambios de contraseña ni de rol. Si se necesita cambiar una contraseña, hazlo desde la aplicación con la cuenta correspondiente.

## Semilla estándar

`npm run db:seed` sigue sembrando la empresa principal para desarrollo/CI, con nombres de usuario por empresa. El dueño inicial toma `SEMILLA_DUENO_NOMBRE_USUARIO`; no crea un usuario desarrollador y no usa teléfono para autenticar. La cuenta de desarrollador es un operador separado, que se aprovisiona con el comando `operadores:aprovisionar`.

## Limitaciones

- Las cuentas de ejemplo no tienen Google vinculado, MFA ni passkeys. Cada persona debe configurar sus factores desde su cuenta y el vínculo Google debe ser explícito.
- Los correos ficticios `.test` se marcan como verificados para no bloquear los recorridos locales; no representan direcciones que reciban mensajes.
- Las semillas no borran ni reemplazan cuentas ni contraseñas existentes. Los datos operativos de muestra usan claves y códigos separados por empresa para mantener aislados sus productos y pedidos.
