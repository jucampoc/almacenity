# Semilla de demostración local

Crea cuentas ficticias y datos de muestra para recorrer la app en local por la entrada central. Es independiente de `npm run db:seed`, la semilla que usan CI y las pruebas, que no cambió.

## Preparar el entorno

1. Copia en `apps/api/.env` las variables de `apps/api/.env.demo.example`. Si alguna ya existe, reemplaza su línea.
2. Completa los valores vacíos:
   - `CUENTAS_CLAVE_MFA`: genérala una vez con `openssl rand -base64 32` y no la cambies, porque cifra los TOTP ya registrados.
   - `SEMILLA_DEMO_CONTRASENA_*`: una contraseña distinta para cada cuenta, de 8 a 72 caracteres.
3. Comprueba que las migraciones están al día. Antes de aplicarlas revisa D162 (sección 8.1 de `autenticacion-centralizada.md`) y después ejecuta `npm run db:roles`.
4. Con `LIMITES_PLATAFORMA_ALMACEN="postgresql"` hace falta también `DATABASE_URL_PLATAFORMA`. Sin ella la entrada responde 503.

## Sembrar

```bash
NODE_ENV=development npm run db:seed:demo
```

Muestra qué cuentas creó y el código de empresa para entrar. La orden termina sin escribir nada si:

- `NODE_ENV` no es `development`;
- la base no está en este equipo, o es la de las pruebas e2e;
- `CENTRAL_ORIGEN`, `PLATAFORMA_ORIGEN` o `DOMINIO_PUBLICO` no son locales;
- falta una contraseña o hay dos iguales.

**Límite:** un túnel que exponga una base remota en `localhost` no se distingue de una base local. No la ejecutes con un túnel abierto.

## Cuentas

| Rol | Correo | Contraseña en | MFA |
|---|---|---|---|
| Administrador de la empresa | `administrador@demo.almacenity.test` | `SEMILLA_DEMO_CONTRASENA_ADMINISTRADOR` | Sí |
| Administrador de tienda | `tienda@demo.almacenity.test` | `SEMILLA_DEMO_CONTRASENA_ADMINISTRADOR_TIENDA` | Sí |
| Encargada | `encargada@demo.almacenity.test` | `SEMILLA_DEMO_CONTRASENA_ENCARGADA` | No |
| Empacador | `empacador@demo.almacenity.test` | `SEMILLA_DEMO_CONTRASENA_EMPACADOR` | No |
| Distribuidor | `distribuidor@demo.almacenity.test` | `SEMILLA_DEMO_CONTRASENA_DISTRIBUIDOR` | No |
| Empleado | `empleado@demo.almacenity.test` | `SEMILLA_DEMO_CONTRASENA_EMPLEADO` | No |
| Cliente | `cliente@demo.almacenity.test` | `SEMILLA_DEMO_CONTRASENA_CLIENTE` | No |

- Nacen activas, sin teléfono y sin aceptaciones, sesiones, factores, códigos de recuperación ni vínculo con Google.
- **El correo se marca como verificado sin una verificación real.** `.test` es un dominio reservado que no recibe correo, así que no representa a ninguna persona. No uses este atajo con una dirección real.
- No hay cuenta de desarrollador: la semilla habitual ya la ofrece.

## Entrar por primera vez

Inicia `npm run dev:api` y `npm run dev:web`, y abre:

- **Entrada única:** `http://localhost:5173/iniciar-sesion`
- **Catálogo y compra:** `http://principal.localhost:5173/catalogo`, donde `principal` es el subdominio de la empresa. Con `DOMINIO_PUBLICO="localhost"`, el catálogo deja de responder en `http://localhost:5173`.

Escribe el código de empresa, el correo y la contraseña. La app pide aceptar los términos y el aviso; los enlaces abren páginas marcadas como datos de desarrollo, que solo sirve `npm run dev:web` y no llegan al build.

### MFA del Administrador

Las dos cuentas administrativas no entran al panel sin un segundo factor:

1. Después de la contraseña, la app abre la verificación en dos pasos. Dura 10 minutos; si vence, vuelve a entrar.
2. Acepta los dos textos.
3. Elige «Usar una app de autenticación», registra la clave y escribe el código de seis dígitos.
4. Guarda los diez códigos de recuperación: no se vuelven a mostrar.

Las siguientes veces pide un código de la aplicación. Las passkeys no se han probado con estas direcciones. Si pierdes el factor y los códigos, la cuenta queda sin acceso: la recuperación central no existe (D129) y la semilla no la restablece.

## Repetir la semilla

- Una cuenta que ya existe no se modifica: cambiar su variable no cambia su contraseña. Cámbiala en «Contraseña» o «Perfil».
- Los productos, clientes, pedidos y demás datos que ya existen se conservan. No se borra nada.
- Si una cuenta demo cambia de correo, la siguiente ejecución crea otra con el correo original.
- Si los datos de muestra quedaron incompletos, la orden se detiene con un mensaje y no los cambia. Las cuentas se guardan antes y quedan creadas.
- Si la base ya tenía los datos de `SEMILLA_DEMO=true`, se reutilizan y sus entregas, cobros y cuadres siguen a nombre de las cuentas anteriores.

## Qué no se puede probar

Invitar, restablecer la contraseña, registrar clientes y cambiar el correo necesitan que llegue un mensaje. No hay proveedor, y el buzón local guarda los mensajes en memoria sin una forma de leerlos desde la app.
