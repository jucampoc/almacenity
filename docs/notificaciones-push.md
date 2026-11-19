# Notificaciones push

La api envía una notificación push a los usuarios con `pedidos.ver_todos` cada vez que se crea un pedido, salvo a quien lo creó. Para firmar los envíos usa claves VAPID. Sin claves, las notificaciones quedan desactivadas y el resto de la aplicación funciona igual.

## Variables de entorno (api)

| Variable | Contenido |
|---|---|
| `VAPID_CLAVE_PUBLICA` | Clave pública. La web la recibe de `GET /api/push/configuracion`. |
| `VAPID_CLAVE_PRIVADA` | Clave privada. Es un secreto: nunca sale de la api ni se guarda en el repositorio. |
| `VAPID_CONTACTO` | `mailto:` o URL `https://` de contacto para el servicio push, por ejemplo `mailto:soporte@ejemplo.com`. |

Si falta alguna de las tres, o si las claves no son válidas, la api registra una advertencia al arrancar y desactiva el envío.

## Generar las claves

Desde la raíz del repositorio:

```bash
npx web-push generate-vapid-keys
```

El comando imprime una clave pública y una privada. Genera un par distinto para cada entorno.

## Desarrollo

1. Copia las tres variables en `apps/api/.env`, que no se versiona, y reinicia la api.
2. Aplica la migración `20261120120000_suscripciones_push` con `npm run db:deploy`.
3. Ejecuta `npm run dev:web` y abre `http://localhost:5173/pedidos` con un usuario que tenga `pedidos.ver_todos`. El service worker se registra solo, como módulo (`/dev-sw.js?dev-sw`), y el panel "Avisos de pedidos nuevos" permite activarlas.
4. `localhost` cuenta como conexión segura, así que sirve para probar en esta computadora. Usa un navegador que admita service workers de tipo módulo, como Chrome o Edge.
5. El teléfono necesita HTTPS: por `http://<IP-del-PC>:5173` el panel indica que hace falta una conexión segura. Para probar desde el teléfono, sirve la web por un túnel HTTPS. Vite solo acepta por defecto `localhost` y direcciones IP; para el dominio del túnel hay que agregarlo en `server.allowedHosts`, que esta configuración no incluye.

En desarrollo el worker solo atiende las notificaciones: no guarda nada en caché ni intercepta peticiones. Vite sigue sirviendo las rutas de la SPA y `/api`, y HMR funciona igual. Si editas `src/pwa/sw.ts`, recarga la página: el worker nuevo se instala, toma el control de inmediato y la página se recarga una vez más.

Cada origen tiene su propio worker y sus propias suscripciones: `localhost:5173` (desarrollo) y `localhost:4173` (`npm run preview:web`) no se mezclan. Si activas las notificaciones en los dos, la api guarda una suscripción por cada uno.

### Quitar un worker viejo

Si el panel muestra "Las notificaciones no están disponibles en esta sesión" o el navegador sigue usando un worker anterior:

1. En Chrome o Edge abre las herramientas de desarrollo (F12), pestaña **Application**, sección **Service workers**. En Firefox abre `about:debugging#/runtime/this-firefox`.
2. Toca **Unregister** en el worker de `localhost:5173` y recarga la página.
3. Si las notificaciones estaban activas, vuelve a tocar "Activar notificaciones" para crear una suscripción nueva. La suscripción anterior se borra de la api la próxima vez que el servicio push responda que ya no existe.

La aplicación no borra datos del navegador por su cuenta.

## Producción

1. Define las tres variables en el entorno del servidor de la api, con un par de claves propio.
2. Ejecuta `npm run db:deploy` antes de arrancar la nueva versión.
3. Si cambias las claves, las suscripciones anteriores dejan de servir. Al abrir `/pedidos`, la web retira la suscripción vieja y cada usuario debe tocar "Activar notificaciones" otra vez.
4. El canal en tiempo real (`GET /api/tiempo-real/eventos`, SSE) necesita que el proxy no acumule la respuesta. La api ya envía `X-Accel-Buffering: no` y Caddy transmite `text/event-stream` sin acumular.

## Limitaciones

- Los eventos en tiempo real viajan en memoria del proceso. Con varias instancias de la api haría falta un canal compartido, como Redis o `LISTEN/NOTIFY` de PostgreSQL.
- En iPhone, las notificaciones solo funcionan con la PWA agregada a la pantalla de inicio (iOS 16.4 o superior).
