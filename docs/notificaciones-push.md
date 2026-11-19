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

1. Copia las tres variables en `apps/api/.env`, que no se versiona.
2. Aplica la migración `20261120120000_suscripciones_push` con `npm run db:deploy`.
3. Reinicia la api.
4. Prueba con el build: `npm run build` y `npm run preview:web` (puerto 4173). En `npm run dev:web` el service worker está desactivado y la web muestra que las notificaciones no están disponibles.
5. El navegador solo permite push en `localhost` o con HTTPS. Para probar desde el celular usa el túnel HTTPS (`cloudflared tunnel --url http://localhost:4173`). Por `http://<IP-del-PC>` la web muestra que hace falta una conexión segura.

## Producción

1. Define las tres variables en el entorno del servidor de la api, con un par de claves propio.
2. Ejecuta `npm run db:deploy` antes de arrancar la nueva versión.
3. Si cambias las claves, las suscripciones anteriores dejan de servir. Al abrir `/pedidos`, la web retira la suscripción vieja y cada usuario debe tocar "Activar notificaciones" otra vez.
4. El canal en tiempo real (`GET /api/tiempo-real/eventos`, SSE) necesita que el proxy no acumule la respuesta. La api ya envía `X-Accel-Buffering: no` y Caddy transmite `text/event-stream` sin acumular.

## Limitaciones

- Los eventos en tiempo real viajan en memoria del proceso. Con varias instancias de la api haría falta un canal compartido, como Redis o `LISTEN/NOTIFY` de PostgreSQL.
- En iPhone, las notificaciones solo funcionan con la PWA agregada a la pantalla de inicio (iOS 16.4 o superior).
