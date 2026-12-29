# Almacenamiento de fotos y Cloudflare R2

**Estado (2026-12-22): código preparado, sin probar.** No se ha conectado a ninguna cuenta de Cloudflare, no hay bucket ni credenciales, y la migración `20270223120000_archivos_por_eliminar_y_consumo` no se ha aplicado en ninguna base. R2 es opcional: con `ALMACENAMIENTO="local"` no se carga ni se configura. **No está listo para producción** hasta completar la sección 6 y las decisiones que bloquean de la sección 7.

## 1. Flujo de las fotos

| Paso | Productos | Devoluciones |
|---|---|---|
| Subida | JPEG, PNG o WebP, hasta 10 fotos por producto | Igual, hasta 10 por devolución y solo mientras está `pendiente` |
| Procesamiento | WebP de 1200 px (calidad 80) y miniatura de 300 px (calidad 75), sin metadatos | Solo el WebP de 1200 px |
| Original | No se guarda | No se guarda |
| Objetos por foto | Dos | Uno |
| Acceso | Público, en el subdominio de su empresa y en el dominio central, donde está el panel | Privado, con URL firmada de 60 a 75 minutos que entrega la API después de comprobar empresa, devolución y permiso |
| Borrado | En cualquier momento, con permiso | Solo mientras está `pendiente`; después la foto se conserva sin plazo |

## 2. Arquitectura

- **Bucket privado.** Todas las fotos pasan por la API (`/api/archivos/…`), también las públicas. El navegador nunca recibe una dirección de R2 ni una URL prefirmada. Así se conservan las reglas de empresa, firma y caché que ya existían, con las mismas URL en la base de datos: cambiar de `local` a `r2` no cambia ninguna.
- **Claves.** `empresas/{empresa}/{productos|devoluciones}/{id}/{uuid}[-miniatura].webp`. La empresa sale de la sesión, nunca del cliente. El adaptador rechaza cualquier otra clave, también las antiguas sin empresa: con R2 no se sirven.
- **Escritura.** `If-None-Match: *` impide sobrescribir y `Content-MD5` detecta una subida dañada.
- **Fallos.** Si R2 no responde, la foto devuelve 503 sin caché y sin detalles. Con `ALMACENAMIENTO="r2"` y una variable ausente o mal escrita, la API no arranca y nombra la variable, sin mostrar su valor. Nunca pasa a disco por su cuenta.
- **Modo local aislado.** El SDK de R2 se carga en `sdk-r2.ts` solo al elegir `r2`. Con `local` no se carga, no se leen las variables `R2_*` y la API compila y arranca aunque el paquete no esté instalado. A cambio, los tipos del SDK se declaran a mano en ese archivo: al actualizarlo hay que repetir la sección 6.4.
- **Sin servicios adicionales.** No se usan Cloudflare Images, transformaciones, Workers, `r2.dev` ni un dominio público: la API ya genera los tamaños.

Código en `apps/api/src/comun/almacenamiento/`: `almacenamiento.module.ts` (elige el modo), `almacenamiento-r2.ts` (adaptador), `sdk-r2.ts` (carga del SDK), `configuracion-r2.ts` (variables), `almacenamiento-registrado.ts` y `archivos-pendientes.repository.ts` (registro de pendientes), `limpieza-archivos.service.ts` (reintentos) y `servidor-archivos.ts` (entrega).

**Costo de esta decisión.** Cada foto que el navegador no tenga en caché es una lectura en R2 y pasa por el servidor de la API. Si el catálogo crece mucho, se puede publicar un bucket aparte solo con fotos de productos. Nunca hagas público este bucket: contiene las devoluciones.

## 3. Consumo por empresa

- **Qué se suma.** `producto_fotos.bytes` (imagen y miniatura) y `devolucion_fotos.bytes`. No hay un contador guardado: borrar la fila descuenta su tamaño en la misma transacción.
- **Qué no se suma.** Los archivos que quedaron sin foto por un fallo. Se registran en `archivos_por_eliminar` y el panel muestra cuántos son, no su tamaño:
  - antes de subir un archivo se anota su clave; al guardar la foto, un trigger la retira;
  - al borrar una foto, un trigger anota sus claves en la misma transacción y la API las retira cuando el objeto se borró;
  - cada 5 minutos, `LimpiezaArchivosService` borra los que siguen pendientes (una hora después en una subida sin terminar, dos minutos en un borrado) y reintenta con esperas crecientes de hasta un día. Antes de borrar comprueba que ninguna foto los use.
- **Logos.** El logo de la página de bienvenida (`empresas/{id}/logos/…`, uno por empresa y de máximo 512 px) tampoco se suma. Al cambiarlo o quitarlo, el anterior pasa a `archivos_por_eliminar`.
- **Fotos sin tamaño.** Las anteriores a la columna `bytes` suman cero y el panel las cuenta aparte.
- **Consulta.** `GET /api/plataforma/almacenamiento`, con `plataforma.empresas.ver`, y la página `/plataforma/almacenamiento`. Solo devuelve totales por empresa. No bloquea subidas.
- **Unidades.** 1 GB son 1.000.000.000 de bytes, como en los límites de los planes.

La factura de R2 puede diferir: cobra por GB al mes según el promedio del periodo e incluye los archivos pendientes de borrar.

## 4. Variables

En tu equipo van en `apps/api/.env`. En producción, en las variables secretas del proveedor donde se ejecuta la API. Nunca en el repositorio, en la web ni en un mensaje.

| Variable | Con `local` | Con `r2` | Valor |
|---|---|---|---|
| `ALMACENAMIENTO` | Opcional en desarrollo, **obligatoria en producción** | **Obligatoria** | `local` o `r2`. Vacía en desarrollo equivale a `local` |
| `ALMACENAMIENTO_DIRECTORIO` | Opcional | No se usa | Carpeta de las fotos. Vacía: `apps/api/almacenamiento` |
| `R2_CUENTA_ID` | No se lee | **Obligatoria** | Identificador de la cuenta de Cloudflare: 32 caracteres hexadecimales en minúsculas |
| `R2_BUCKET` | No se lee | **Obligatoria** | Nombre del bucket |
| `R2_CLAVE_ACCESO_ID` | No se lee | **Obligatoria, secreta** | Access Key ID del token |
| `R2_CLAVE_ACCESO_SECRETA` | No se lee | **Obligatoria, secreta** | Secret Access Key del token |
| `R2_JURISDICCION` | No se lee | Solo si el bucket tiene jurisdicción | `eu`, `us` o `fedramp`; si no, vacía |

La región no se configura: en R2 siempre es `auto` y ya está en el código.

## 5. Cuotas provisionales: sin aprobar

Son una propuesta. No están en ninguna base, no se aplican y D271 y D280 siguen vigentes. Se editan en `almacenamientoGb`, en `apps/web/src/paginas/planes/planes.ts`; la página `/planes` ya las muestra.

| | Inicial | Equipo |
|---|---|---|
| Cuota propuesta | 1 GB | 5 GB |
| Productos activos del plan | 500 | 2.000 |
| Productos, con 6 fotos cada uno | 600 MB | 2,4 GB |
| Devoluciones del primer año | 72 MB (10 al mes) | 288 MB (40 al mes) |
| Total estimado del primer año | 672 MB | 2,69 GB |
| Productos con el máximo de 10 fotos | 1 GB | 4 GB |
| Costo mensual en R2 con la cuota llena | US$ 0,02 | US$ 0,09 |

**Hipótesis, ninguna medida:** 200 KB por foto (en productos, con su miniatura), 6 fotos por producto, 3 fotos por devolución y las devoluciones al mes indicadas. El límite de 10 fotos y los productos por plan sí salen de la aplicación y de la propuesta de planes. El costo usa US$ 0,0185 por GB al mes, sin el nivel gratuito, las operaciones ni los impuestos.

- Con 10 fotos en cada uno de sus 500 productos, Inicial llenaría la cuota sin contar devoluciones.
- Los productos inactivos conservan sus fotos y no cuentan en el límite de productos.
- El costo de R2 no justifica cuotas bajas: su función es diferenciar los planes y frenar un uso anormal.

Conviene revisarlas con el consumo real del panel después de unas semanas de uso.

## 6. Puesta en marcha

Quién puede hacer cada parte:

| Parte | Necesita tu cuenta o credenciales |
|---|---|
| 6.1 Local | No |
| 6.2 Bucket y token | **Sí**, cuenta de Cloudflare con R2 contratado |
| 6.3 Alojamiento | **Sí**, cuenta del alojamiento y el token de R2 |
| 6.4 Comprobación manual | **Sí**, entorno configurado y acceso al panel de Cloudflare |
| 6.5 Respaldo | **Sí**, un segundo token de solo lectura y un destino |

### 6.1 Local, sin R2

1. Detén la API si está en marcha.
2. En la raíz: `npm install`. Instala el SDK y, al terminar, genera el cliente de Prisma y compila `packages/tipos`.
3. Con `ALMACENAMIENTO="local"` (o vacía) y las variables `R2_*` vacías en `apps/api/.env`, prepara la base:
   - base que ya usabas: `npm run db:deploy` y después `npm run db:roles`;
   - base nueva: `npm run db:roles`, `npm run db:deploy` y otra vez `npm run db:roles`.
4. `npm run build` compila tipos, API y web.
5. `npm run dev:api` y, en otra terminal, `npm run dev:web`.
6. Sube y borra una foto de producto: aparece y desaparece en `apps/api/almacenamiento/empresas/…`.

La API arranca sin la migración `20270223120000_archivos_por_eliminar_y_consumo`, pero **subir fotos falla** hasta aplicarla, también en `local`.

### 6.2 Cloudflare: bucket y token

1. Contrata R2 en la página **R2 object storage** del panel. Es necesario antes de crear tokens.
2. Decide la ubicación antes de crear el bucket (decisión 5 de la sección 7):
   - **Sin jurisdicción:** Cloudflare elige la ubicación. Puedes sugerir una región, como el este de Norteamérica, pero no la garantiza. No hay una región en Colombia.
   - **Con jurisdicción** (`eu`, `us` o `fedramp`): los datos se guardan dentro de ella. No se puede cambiar después: habría que crear otro bucket y copiar las fotos.
3. **Create bucket**, uno por entorno; por ejemplo, `almacenity-pruebas` y `almacenity-produccion`. De 3 a 63 caracteres: minúsculas, números y guiones.
4. En **Settings** del bucket, comprueba:
   - [ ] **Public Development URL** está desactivada;
   - [ ] no hay ningún dominio en **Custom Domains**;
   - [ ] no hay reglas en **Bucket lock rules**: impedirían borrar fotos;
   - [ ] ninguna regla de ciclo de vida borra objetos. La que cancela cargas multiparte incompletas puede quedarse: la API no las usa.
5. En **R2 object storage → Overview → Account Details**, junto a **API Tokens**, abre **Manage** y crea un token por entorno:
   - tipo **Create Account API token**: no depende de que una persona siga en la cuenta;
   - permiso **Object Read & Write**, el mínimo que sirve: la API lee, escribe y borra objetos;
   - limitado a **ese** bucket. No uses ningún permiso «Admin».
6. Copia el Access Key ID y el Secret Access Key directamente al gestor de secretos. Cloudflare muestra el segundo una sola vez.

### 6.3 Alojamiento

El alojamiento está sin elegir y el repositorio no tiene configuración de despliegue. Debe ofrecer:

- Node.js 24.9 o posterior.
- Variables secretas para la API y salida HTTPS hacia `*.r2.cloudflarestorage.com`.
- PostgreSQL con un usuario administrador: `npm run db:roles` crea roles y uno de ellos necesita `BYPASSRLS`. Algunos servicios administrados no lo permiten; compruébalo antes de contratar.

Con `ALMACENAMIENTO="local"` el disco debe ser persistente y único. En muchos servicios se borra en cada despliegue y se perderían las fotos.

Pasos, dentro del orden de la sección 7 de `preparacion-produccion.md`:

1. Instala y compila:

   ```bash
   npm ci --include=dev
   npm run build
   ```

   `--include=dev` es necesario si el entorno ya tiene `NODE_ENV=production`: sin él, npm omite Prisma y TypeScript, que hacen falta para instalar, compilar y migrar.
2. Conserva `node_modules` junto a `apps/api/dist` y `packages/tipos/dist`: la API se compila sin empaquetar y carga sus dependencias, también el SDK, desde ahí.
3. Define `NODE_ENV=production`, `ALMACENAMIENTO=r2`, las variables `R2_*` de la sección 4 y las demás obligatorias de `preparacion-produccion.md`. `start:prod` no define `NODE_ENV`.
4. Con la API detenida, `npm run db:deploy` y después `npm run db:roles`.
5. Inicia con `npm run start:prod -w @almacenity/api`.

Si algo falta, la API no arranca y el mensaje nombra la variable, sin mostrar su valor:

| Situación | Mensaje |
|---|---|
| `ALMACENAMIENTO` vacía en producción | «En producción ALMACENAMIENTO es obligatorio…» |
| Otro valor | «ALMACENAMIENTO no es válido…» |
| Falta alguna variable de R2 | «ALMACENAMIENTO="r2" necesita estas variables: …» |
| Cuenta, bucket o jurisdicción mal escritos | El nombre de la variable y el formato esperado |
| SDK sin instalar | «ALMACENAMIENTO="r2" necesita el paquete @aws-sdk/client-s3…» |

**Que arranque no prueba el acceso a R2.** Un token vencido, un bucket inexistente o una jurisdicción equivocada solo se notan al subir o abrir una foto.

### 6.4 Comprobación manual

Primero en el bucket de pruebas, con dos empresas y datos ficticios; después, lo mismo en producción antes de admitir fotos reales. Anota fecha, entorno y resultado.

**Productos**

- [ ] Subir una foto: se ve en la ficha y en el catálogo. En el panel de Cloudflare hay dos objetos en `empresas/{id}/productos/…`, uno terminado en `-miniatura.webp`.
- [ ] Abrir la misma ruta en el subdominio de otra empresa: 404.
- [ ] Borrar la foto: desaparecen los dos objetos y baja el consumo en `/plataforma/almacenamiento`.

**Devoluciones**

- [ ] Subir una foto a una devolución pendiente: se ve en el detalle y hay un objeto en `empresas/{id}/devoluciones/…`.
- [ ] Abrir su dirección sin `expira` ni `firma`: 403. Con la firma alterada: 403.
- [ ] Entrar con un usuario de otra empresa o sin permiso sobre devoluciones: no obtiene la dirección.
- [ ] Borrar la foto con la devolución todavía pendiente: desaparece el objeto.

**Bucket privado**

- [ ] Pedir un objeto sin credenciales devuelve un error 4xx, nunca la foto. Si el bucket tiene jurisdicción, agrégala: `<cuenta>.eu.r2.cloudflarestorage.com`.

  ```bash
  curl -s -o /dev/null -w '%{http_code}\n' "https://<cuenta>.r2.cloudflarestorage.com/<bucket>/<clave del objeto>"
  ```

**Fallos**, solo en pruebas

- [ ] Configurar un token **Object Read only**, reiniciar y borrar una foto: desaparece de la aplicación y el panel de consumo muestra un archivo pendiente. Al volver al token de escritura y reiniciar, se borra solo; puede tardar según los reintentos acumulados.
- [ ] Quitar una variable `R2_*` y reiniciar: la API no arranca y el mensaje no muestra ningún secreto.

R2 queda listo para fotos reales solo cuando pasan todas las casillas **y** se resuelven las decisiones que bloquean de la sección 7.

### 6.5 Respaldo y restauración

R2 replica los datos, pero un borrado no se puede deshacer: la API S3 de R2 no guarda versiones. La base y las fotos se respaldan juntas. Cloudflare documenta [rclone](https://developers.cloudflare.com/r2/examples/rclone/) para copiar objetos (versión 1.59 o posterior).

**Preparación**

1. Crea otro token, **Object Read only**, limitado al bucket de producción. Guárdalo solo donde se ejecuta el respaldo.
2. Configura el origen con `rclone config`: tipo S3, proveedor Cloudflare, la dirección de tu cuenta (con su jurisdicción, si tiene) y `no_check_bucket = true`, necesario con tokens limitados a objetos. El archivo de rclone contiene la clave: no lo guardes en el repositorio.
3. Elige un destino fuera de esa cuenta de Cloudflare, cifrado y con acceso restringido: contiene fotos de devoluciones.

**Copia**

1. Primero la base, con `pg_dump` y el rol de migraciones (comando en `arquitectura-multiempresa.md`). Así toda foto que la base menciona ya existía en R2 al empezar la copia de las fotos.
2. Después las fotos:

   ```bash
   rclone copy r2:<bucket>/empresas <destino>/empresas --checksum --immutable
   rclone check r2:<bucket>/empresas <destino>/empresas --one-way
   ```

`copy` no borra nada en el destino, a diferencia de `sync`, que copiaría también un borrado accidental. Por eso las fotos borradas en la aplicación siguen en el respaldo hasta que se eliminen según el plazo que apruebes.

**Ensayo de restauración**, antes de usar fotos reales

1. Restaura la base en un servidor desechable.
2. Copia `<destino>/empresas` dentro de una carpeta vacía y arranca la API contra esa base con `ALMACENAMIENTO="local"` y `ALMACENAMIENTO_DIRECTORIO` apuntando a la carpeta que contiene `empresas`, y sin canal de correo, para no enviar avisos a personas reales. Las claves son las mismas, así que no hace falta R2.
3. Abre fotos de productos y de devoluciones de más de una empresa.

**Restauración real:** detén la API, restaura la base, copia las fotos que falten hacia el bucket con un token de escritura temporal, revoca ese token e inicia la API. Los objetos subidos después de la fecha del respaldo quedan en el bucket sin registro en la base: no aparecen en la aplicación ni en el consumo y no se borran solos. Hay que revisarlos a mano.

### 6.6 Cambiar el token

1. Crea un token nuevo con los mismos permisos.
2. Cambia `R2_CLAVE_ACCESO_ID` y `R2_CLAVE_ACCESO_SECRETA` en el alojamiento y reinicia la API.
3. Sube, abre y borra una foto de prueba.
4. Revoca el anterior. Si se filtró, revócalo primero: las fotos dejan de verse hasta completar el cambio.

### 6.7 Sin comprobar

Nada de esto se ha ejecutado; el código se escribió con la documentación oficial y los tipos publicados del SDK:

- instalar, compilar y arrancar después de este cambio, en `local` y con `r2`;
- subir, leer y borrar en un bucket real, y las respuestas de R2 a `If-None-Match` y `Content-MD5`;
- la dirección con jurisdicción y el rechazo de un token sin permiso;
- los nombres de los menús de Cloudflare, tomados de su documentación;
- los comandos de rclone y la restauración.

`fotos:medir` y `archivos:copiar` solo leen el disco y se detienen con R2. No hay una herramienta para pasar fotos de disco a R2, porque no hay fotos reales. Si ya las hubiera, no cambies `ALMACENAMIENTO` sin copiarlas antes: `rclone copy` de la carpeta `empresas` conserva las claves.

## 7. Decisiones pendientes

**Bloquean el uso con fotos reales:** 1, 5 y 6. La 2 debe resolverse antes de cerrar la primera empresa. Las demás no lo impiden.

1. **(Bloquea) Retención de fotos de devoluciones.** Hoy las de devoluciones resueltas no se borran nunca y nadie puede borrarlas. Falta el plazo desde la resolución, si depende de que se apruebe o se rechace, y quién puede borrarlas antes. Pueden mostrar datos personales: requiere revisión jurídica (D213, D140).
2. **Cierre de una empresa.** Cuándo se borran sus fotos y si antes se le entrega una copia (D7, D9).
3. **Cuotas.** Los valores de la sección 5 y desde cuándo se exigen (D280).
4. **Al alcanzar la cuota.** Recomendación: avisar al Administrador de la empresa al 80 % y al 100 %, y después impedir solo fotos nuevas de productos, sin borrar nada ni cobrar excedentes. Las devoluciones deberían seguir admitiendo fotos, porque son la evidencia del reclamo.
5. **(Bloquea) Ubicación del bucket.** No se puede cambiar de jurisdicción después. Falta elegirla y si exige una autorización o un aviso de transferencia de datos en Colombia (revisión jurídica).
6. **(Bloquea) Copia de seguridad.** Frecuencia, destino, responsable y tiempo de conservación, y un ensayo de restauración que haya funcionado (sección 6.5). Una copia también debe respetar los borrados.
7. **Claves antiguas sin empresa.** En disco, las fotos de devoluciones con ruta antigua siguen siendo públicas durante la transición (sección 9.3 de `arquitectura-multiempresa.md`). Como no hay fotos reales, se puede retirar ya.

## 8. Fuentes oficiales (consultadas el 2026-12-22)

- [Compatibilidad con la API S3](https://developers.cloudflare.com/r2/api/s3/api/): región `auto`, operaciones, cabeceras condicionales, `Content-MD5` y funciones no admitidas.
- [Tokens](https://developers.cloudflare.com/r2/api/tokens/) y [ubicación de los datos](https://developers.cloudflare.com/r2/reference/data-location/).
- [Reglas de bloqueo](https://developers.cloudflare.com/r2/buckets/bucket-locks/), [códigos de error](https://developers.cloudflare.com/r2/api/error-codes/) y [rclone](https://developers.cloudflare.com/r2/examples/rclone/).
- [Buckets públicos](https://developers.cloudflare.com/r2/buckets/public-buckets/) y [creación de buckets](https://developers.cloudflare.com/r2/buckets/create-buckets/).
- [Precios](https://developers.cloudflare.com/r2/pricing/): US$ 0,0185 por GB al mes para suscripciones nuevas desde el 2027-01-01 (antes, US$ 0,015); 10 GB al mes gratis; salida de datos sin costo. Vuelve a comprobarlos al contratar.
- [Ejemplo con el SDK de AWS para JavaScript](https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/).
