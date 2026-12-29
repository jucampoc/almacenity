export const FASES_AISLAMIENTO = ['9a', '9b', '9c', '9d', '9e', '9f', '12', '13'] as const;

export type FaseAislamiento = (typeof FASES_AISLAMIENTO)[number];

export type EstadoRuta = { pendiente: FaseAislamiento } | { caso: string } | { exclusion: string };

const CASO_PERFILES: EstadoRuta = { caso: 'aislamiento-perfiles.e2e-spec.ts' };
const CASO_COMPRA: EstadoRuta = { caso: 'compra-central.e2e-spec.ts' };
const CASO_SEPARACION = { caso: 'soporte-reclamos.e2e-spec.ts' };

export const INVENTARIO_RUTAS: Record<string, EstadoRuta> = {
  'GET /api/seguridad/roles': { caso: 'aislamiento-roles.e2e-spec.ts' },
  'GET /api/seguridad/roles/:id': { caso: 'aislamiento-roles.e2e-spec.ts' },
  'POST /api/seguridad/roles': { caso: 'aislamiento-roles.e2e-spec.ts' },
  'PATCH /api/seguridad/roles/:id': { caso: 'aislamiento-roles.e2e-spec.ts' },
  'DELETE /api/seguridad/roles/:id': { caso: 'aislamiento-roles.e2e-spec.ts' },
  'DELETE /api/inventario/categorias/:id': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'DELETE /api/inventario/productos/:id/fotos/:fotoId': {
    caso: 'aislamiento-inventario.e2e-spec.ts',
  },
  'DELETE /api/inventario/productos/:id/precios/:precioId': {
    caso: 'aislamiento-inventario.e2e-spec.ts',
  },
  'DELETE /api/inventario/productos/:id/ubicacion': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'DELETE /api/push/suscripcion': { caso: 'aislamiento-notificaciones.e2e-spec.ts' },
  'DELETE /api/ventas/devoluciones/:id/fotos/:fotoId': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/catalogo/categorias': { caso: 'empresas-publicas.e2e-spec.ts' },
  'GET /api/catalogo/productos': { caso: 'empresas-publicas.e2e-spec.ts' },
  'GET /api/catalogo/productos/:id': { caso: 'empresas-publicas.e2e-spec.ts' },
  'GET /api/catalogo/variantes': { caso: 'empresas-publicas.e2e-spec.ts' },
  'GET /api/configuracion/publica': { caso: 'empresas-publicas.e2e-spec.ts' },
  'GET /api/finanzas/cobros/facturas': { caso: 'aislamiento-finanzas.e2e-spec.ts' },
  'GET /api/finanzas/cobros/facturas-completadas': { caso: 'aislamiento-finanzas.e2e-spec.ts' },
  'GET /api/finanzas/cobros/historial': { caso: 'aislamiento-finanzas.e2e-spec.ts' },
  'GET /api/finanzas/excepciones-pago/:id': { caso: 'aislamiento-finanzas.e2e-spec.ts' },
  'GET /api/finanzas/facturas/:numero/cobro': { caso: 'aislamiento-finanzas.e2e-spec.ts' },
  'GET /api/inventario/alertas-stock': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'GET /api/inventario/alertas-stock/resumen': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'GET /api/inventario/categorias': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'GET /api/inventario/cuartos': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'GET /api/catalogo/bienvenida': { caso: 'bienvenida.e2e-spec.ts' },
  'GET /api/inventario/enlaces-tienda': { caso: 'bienvenida.e2e-spec.ts' },
  'PATCH /api/inventario/enlaces-tienda/subdominio': { caso: 'bienvenida.e2e-spec.ts' },
  'GET /api/inventario/pagina-bienvenida': { caso: 'bienvenida.e2e-spec.ts' },
  'PUT /api/inventario/pagina-bienvenida': { caso: 'bienvenida.e2e-spec.ts' },
  'POST /api/inventario/pagina-bienvenida/logo': { caso: 'bienvenida.e2e-spec.ts' },
  'DELETE /api/inventario/pagina-bienvenida/logo': { caso: 'bienvenida.e2e-spec.ts' },
  'GET /api/catalogo/mayorista/:codigo': { caso: 'mayorista.e2e-spec.ts' },
  'GET /api/catalogo/mayorista/:codigo/categorias': { caso: 'mayorista.e2e-spec.ts' },
  'GET /api/catalogo/mayorista/:codigo/productos': { caso: 'mayorista.e2e-spec.ts' },
  'GET /api/catalogo/mayorista/:codigo/productos/:id': { caso: 'mayorista.e2e-spec.ts' },
  'GET /api/catalogo/mayorista/:codigo/variantes': { caso: 'mayorista.e2e-spec.ts' },
  'GET /api/inventario/catalogo-mayorista': { caso: 'mayorista.e2e-spec.ts' },
  'PUT /api/inventario/catalogo-mayorista': { caso: 'mayorista.e2e-spec.ts' },
  'POST /api/inventario/catalogo-mayorista/enlace': { caso: 'mayorista.e2e-spec.ts' },
  'GET /api/inventario/catalogo-mayorista/productos/:id': { caso: 'mayorista.e2e-spec.ts' },
  'PUT /api/inventario/catalogo-mayorista/productos/:id': { caso: 'mayorista.e2e-spec.ts' },
  'GET /api/inventario/productos': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'GET /api/inventario/productos/:id': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'GET /api/inventario/productos/:id/movimientos': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'GET /api/inventario/productos/:id/precios': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'GET /api/inventario/ubicaciones': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'GET /api/plataforma/almacenamiento': {
    exclusion:
      'Ruta de plataforma: suma los bytes de las fotos por empresa, solo para operadores; no devuelve archivos ni datos comerciales.',
  },
  'GET /api/plataforma/dominios/empresas': {
    exclusion:
      'Ruta de plataforma (D290): solo operadores con el permiso exclusivo de dominios; no lee datos comerciales.',
  },
  'GET /api/plataforma/dominios/empresas/:empresaId': {
    exclusion:
      'Ruta de plataforma (D290): solo operadores con el permiso exclusivo de dominios; no lee datos comerciales.',
  },
  'POST /api/plataforma/dominios/empresas/:empresaId': {
    exclusion:
      'Ruta de plataforma (D290): solo operadores con el permiso exclusivo de dominios; no lee datos comerciales.',
  },
  'POST /api/plataforma/dominios/:id/verificacion': {
    exclusion:
      'Ruta de plataforma (D290): solo operadores con el permiso exclusivo de dominios; no lee datos comerciales.',
  },
  'POST /api/plataforma/dominios/:id/retiro': {
    exclusion:
      'Ruta de plataforma (D290): solo operadores con el permiso exclusivo de dominios; no lee datos comerciales.',
  },
  'GET /api/plataforma/recuperaciones': {
    exclusion:
      'Ruta de plataforma (D284): solo operadores con su permiso; muestra datos mínimos del caso, nunca datos comerciales.',
  },
  'GET /api/plataforma/recuperaciones/:id': {
    exclusion:
      'Ruta de plataforma (D284): solo operadores con su permiso; muestra datos mínimos del caso, nunca datos comerciales.',
  },
  'POST /api/plataforma/recuperaciones/:id/revision': {
    exclusion:
      'Ruta de plataforma (D284): solo operadores con su permiso; muestra datos mínimos del caso, nunca datos comerciales.',
  },
  'POST /api/plataforma/recuperaciones/:id/aprobacion': {
    exclusion:
      'Ruta de plataforma (D284): solo operadores con su permiso; muestra datos mínimos del caso, nunca datos comerciales.',
  },
  'GET /api/plataforma/sesion': {
    exclusion:
      'Ruta de plataforma (15b-6): solo en el origen reservado, con su guard exclusivo; devuelve datos del operador, nunca de una empresa.',
  },
  'POST /api/plataforma/sesion/cerrar': {
    exclusion:
      'Ruta de plataforma (15b-6): cierra la sesión del operador; no lee ni escribe datos de ninguna empresa.',
  },
  'POST /api/plataforma/sesion/iniciar': {
    exclusion:
      'Ruta de plataforma (15b-6): inicio de sesión del operador en el origen reservado; no lee datos de empresas.',
  },
  'POST /api/plataforma/verificacion-correo': {
    exclusion:
      'Ruta de plataforma (15b-4e): consume el token de verificación del correo de un operador; no lee datos de empresas.',
  },
  'GET /api/plataforma/empresas': {
    exclusion:
      'Ruta de plataforma (15c): lista empresas con id, nombre, identificador, activa y fecha de creación; no lee datos de negocio.',
  },
  'GET /api/plataforma/empresas/:id': {
    exclusion:
      'Ruta de plataforma: muestra los mismos campos de identificación y estado del listado para una empresa; no lee datos de negocio.',
  },
  'PATCH /api/plataforma/empresas/:id/subdominio': {
    exclusion:
      'Ruta de plataforma (15d): cambia el subdominio de una empresa con una función acotada y auditada; no lee datos de negocio.',
  },
  'PATCH /api/plataforma/empresas/:id/codigo': {
    exclusion:
      'Ruta de plataforma (entrega 2): asigna el código pendiente de una empresa con una función acotada y registrada; no lee datos de negocio.',
  },
  'POST /api/plataforma/empresas': {
    exclusion:
      'Ruta de plataforma (15e): crea una empresa con una función acotada; no lee datos de negocio de ninguna empresa.',
  },
  'POST /api/plataforma/empresas/:id/invitaciones': {
    exclusion:
      'Ruta de plataforma (15e): emite la invitación del primer dueño con una función acotada; no lee datos de negocio.',
  },
  'GET /api/plataforma/planes': {
    exclusion:
      'Ruta de plataforma (fase 18): lista los planes de Almacenity, comunes a todas las empresas; no lee datos de negocio.',
  },
  'GET /api/plataforma/empresas/:id/suscripciones': {
    exclusion:
      'Ruta de plataforma (fase 18): historial de suscripciones y cobros de una empresa; no lee datos de negocio.',
  },
  'POST /api/plataforma/empresas/:id/suscripcion/reemplazo': {
    exclusion:
      'Ruta de plataforma (fase 18): cierra la suscripción de una empresa y registra otra con una función acotada; no lee datos de negocio.',
  },
  'POST /api/plataforma/empresas/:id/cobros': {
    exclusion:
      'Ruta de plataforma (fase 18): registra un cobro manual con una función acotada; no lee datos de negocio.',
  },
  'POST /api/plataforma/empresas/:id/cobros/:cobroId/anulacion': {
    exclusion:
      'Ruta de plataforma (fase 18): anula un cobro manual con una función acotada; no lee datos de negocio.',
  },
  'GET /api/plataforma/empresas/:id/cobros/periodo': {
    exclusion:
      'Ruta de plataforma (fase 18): periodo que cubriría un pago con esa fecha; no lee datos de negocio.',
  },
  'POST /api/plataforma/empresas/:id/suscripcion/terminacion': {
    exclusion:
      'Ruta de plataforma (fase 18): cierra la suscripción de una empresa con una función acotada; no lee datos de negocio.',
  },
  'POST /api/plataforma/empresas/:id/suscripcion/terminacion/anulacion': {
    exclusion:
      'Ruta de plataforma (D277): anula una terminación pendiente con una función acotada; no lee datos de negocio.',
  },
  'POST /api/plataforma/empresas/:id/saldos/:saldoId/liquidacion': {
    exclusion:
      'Ruta de plataforma (D275): deja constancia de que un saldo se liquidó con una función acotada; no lee datos de negocio.',
  },
  'POST /api/plataforma/empresas/:id/suspension-manual': {
    exclusion:
      'Ruta de plataforma (D281): pasa una suspensión por impago a manual con una función acotada, versión e idempotencia; no lee datos de negocio.',
  },
  'GET /api/plataforma/correo-cobros': {
    exclusion:
      'Ruta de plataforma (D279): estado de la prueba del proveedor de correo, común a todas las empresas; no lee datos de negocio.',
  },
  'POST /api/plataforma/correo-cobros/prueba': {
    exclusion:
      'Ruta de plataforma (D279): envía un código al correo del propio operador; no lee datos de negocio.',
  },
  'POST /api/plataforma/correo-cobros/prueba/confirmacion': {
    exclusion:
      'Ruta de plataforma (D279): confirma la prueba del correo con una función acotada; no lee datos de negocio.',
  },
  'GET /api/seguridad/aviso-suscripcion': { caso: 'cobros-suspension-impago.e2e-spec.ts' },
  'POST /api/plataforma/empresas/:id/suscripciones/:suscripcionId/saldos': {
    exclusion:
      'Ruta de plataforma (fase 18): registra un saldo de una suscripción cerrada con una función acotada; no lee datos de negocio.',
  },
  'POST /api/plataforma/empresas/:id/saldos/:saldoId/anulacion': {
    exclusion:
      'Ruta de plataforma (fase 18): anula un saldo con una función acotada; no lee datos de negocio.',
  },
  'POST /api/plataforma/empresas/:id/suscripcion': {
    exclusion:
      'Ruta de plataforma (fase 18): registra el plan que contrató una empresa con una función acotada; no lee datos de negocio.',
  },
  'POST /api/plataforma/empresas/:id/suspender': {
    exclusion:
      'Ruta de plataforma (15h): suspende una empresa con una función acotada, versión e idempotencia; no lee datos de negocio.',
  },
  'POST /api/plataforma/empresas/:id/reactivar': {
    exclusion:
      'Ruta de plataforma (15h): reactiva una empresa con una función acotada, versión e idempotencia; no lee datos de negocio.',
  },
  'GET /api/plataforma/reclamos': {
    exclusion:
      'Ruta de plataforma (D170 a D173): lista los reclamos con indicadores y el nombre de la empresa, con plataforma.reclamos.ver; sin contactos, pedidos ni datos comerciales.',
  },
  'GET /api/plataforma/reclamos/:id': {
    exclusion:
      'Ruta de plataforma (D170 a D173): detalle de un reclamo con indicadores y su historial de decisiones; sin pedidos ni datos comerciales.',
  },
  'POST /api/plataforma/reclamos/:id/revision': {
    exclusion:
      'Ruta de plataforma (D170 a D173): registra la primera revisión con una función acotada, permiso propio y reautenticación.',
  },
  'POST /api/plataforma/reclamos/:id/aprobacion': {
    exclusion:
      'Ruta de plataforma (D170 a D173): registra la segunda aprobación de otra persona con una función acotada, permiso propio y reautenticación.',
  },
  'GET /api/plataforma/correcciones-vinculo': {
    exclusion:
      'Ruta de plataforma (D174): lista las correcciones excepcionales de vínculos, con plataforma.reclamos.ver; sin contactos, pedidos ni identificadores de cuentas o perfiles.',
  },
  'GET /api/plataforma/correcciones-vinculo/:id': {
    exclusion:
      'Ruta de plataforma (D174): detalle de una corrección con su evidencia, responsables, motivos y fechas; sin datos de clientes.',
  },
  'GET /api/plataforma/correcciones-vinculo/solicitudes': {
    exclusion:
      'Ruta de plataforma (D177): lista las solicitudes de separación, con plataforma.reclamos.ver; sin contactos ni identificadores de cuentas o perfiles.',
  },
  'GET /api/plataforma/correcciones-vinculo/solicitudes/:id': {
    exclusion:
      'Ruta de plataforma (D177): detalle de una solicitud de separación con sus fechas; sin datos de clientes.',
  },
  'POST /api/plataforma/correcciones-vinculo/separaciones': {
    exclusion:
      'Ruta de plataforma (D177): separa el perfil de la cuenta que lo pidió y lo confirmó, con una función acotada, permiso propio y reautenticación.',
  },
  'POST /api/plataforma/correcciones-vinculo/revinculaciones': {
    exclusion:
      'Ruta de plataforma (D174 a D176): propone pasar un perfil a la cuenta que demostró control del contacto, con una función acotada, permiso propio y reautenticación.',
  },
  'GET /api/plataforma/avisos-vinculo/en-revision': {
    exclusion:
      'Ruta de plataforma (D202): lista los avisos en revisión de todas las empresas, con plataforma.reclamos.ver; sin correos ni identificadores de cuentas o perfiles.',
  },
  'POST /api/plataforma/avisos-vinculo/:id/cierre': {
    exclusion:
      'Ruta de plataforma (D203): cierra sin reenviar un aviso con resultado incierto, con una función acotada, permiso propio y reautenticación; no cambia vínculos ni pedidos.',
  },
  'GET /api/plataforma/metricas-auditoria': {
    exclusion:
      'Ruta de plataforma (D212): totales diarios de la auditoría del soporte, con plataforma.reclamos.ver; sin empresas, operadores, avisos ni colas.',
  },
  'GET /api/plataforma/cola-correo': {
    exclusion:
      'Ruta de plataforma (D204): ámbitos del proveedor con avisos detenidos y sus totales, con plataforma.reclamos.ver; sin empresas, cuentas ni correos.',
  },
  'POST /api/plataforma/cola-correo/:id/reanudacion': {
    exclusion:
      'Ruta de plataforma (D204): devuelve a la cola los avisos que detuvo el plazo de un ámbito, con una función acotada, permiso propio y reautenticación.',
  },
  'POST /api/plataforma/avisos-vinculo/:id/reenvio': {
    exclusion:
      'Ruta de plataforma (D188): abre otra generación de entrega de un aviso sin entregar, con una función acotada, permiso propio y reautenticación; no cambia vínculos ni pedidos.',
  },
  'POST /api/plataforma/correcciones-vinculo/:id/aprobacion': {
    exclusion:
      'Ruta de plataforma (D174): segunda aprobación de otra persona con una función acotada, permiso propio y reautenticación.',
  },
  'GET /api/plataforma/rechazos-telefono': {
    exclusion:
      'Ruta de plataforma (D170 a D173): lista huellas recortadas de los rechazos de una empresa, con permiso propio; nunca el número ni el perfil.',
  },
  'POST /api/plataforma/mfa/reautenticacion/totp': {
    exclusion:
      'Ruta de plataforma (D170 a D173): reautentica al operador con TOTP; no lee datos de empresas.',
  },
  'POST /api/plataforma/mfa/passkeys/opciones-reautenticacion': {
    exclusion:
      'Ruta de plataforma (D170 a D173): genera el desafío de reautenticación con passkey del operador; no lee datos de empresas.',
  },
  'POST /api/plataforma/mfa/passkeys/reautenticacion': {
    exclusion:
      'Ruta de plataforma (D170 a D173): reautentica al operador con passkey; no lee datos de empresas.',
  },
  'GET /api/plataforma/mfa': {
    exclusion:
      'Ruta de plataforma (15b-7): consulta el estado del MFA del operador; no lee datos de empresas.',
  },
  'POST /api/plataforma/mfa/totp': {
    exclusion:
      'Ruta de plataforma (15b-7): registra el autenticador TOTP del operador; no lee datos de empresas.',
  },
  'POST /api/plataforma/mfa/totp/confirmar': {
    exclusion:
      'Ruta de plataforma (15b-7): confirma el TOTP del operador y entrega sus códigos de recuperación; no lee datos de empresas.',
  },
  'POST /api/plataforma/mfa/totp/verificar': {
    exclusion:
      'Ruta de plataforma (15b-7): segundo factor del operador con TOTP; no lee datos de empresas.',
  },
  'POST /api/plataforma/mfa/recuperacion': {
    exclusion:
      'Ruta de plataforma (15b-7): segundo factor del operador con un código de recuperación; no lee datos de empresas.',
  },
  'POST /api/plataforma/mfa/codigos-recuperacion': {
    exclusion:
      'Ruta de plataforma (15b-7): regenera los códigos de recuperación del operador; no lee datos de empresas.',
  },
  'POST /api/plataforma/mfa/passkeys/opciones-registro': {
    exclusion:
      'Ruta de plataforma (15b-8): genera el desafío de registro de una passkey del operador; no lee datos de empresas.',
  },
  'POST /api/plataforma/mfa/passkeys/registro': {
    exclusion:
      'Ruta de plataforma (15b-8): registra una passkey del operador; no lee datos de empresas.',
  },
  'POST /api/plataforma/mfa/passkeys/opciones-verificacion': {
    exclusion:
      'Ruta de plataforma (15b-8): genera el desafío de verificación con passkey del operador; no lee datos de empresas.',
  },
  'POST /api/plataforma/mfa/passkeys/verificacion': {
    exclusion:
      'Ruta de plataforma (15b-8): segundo factor del operador con passkey; no lee datos de empresas.',
  },
  'GET /api/push/configuracion': {
    exclusion:
      'Devuelve la clave pública VAPID, que es global de la plataforma; no lee datos de empresa.',
  },
  'GET /api/reportes/cartera': { caso: 'aislamiento-reportes.e2e-spec.ts' },
  'GET /api/reportes/productos': { caso: 'aislamiento-reportes.e2e-spec.ts' },
  'GET /api/reportes/utilidad': { caso: 'aislamiento-reportes.e2e-spec.ts' },
  'GET /api/reportes/ventas': { caso: 'aislamiento-reportes.e2e-spec.ts' },
  'GET /api/salud/vida': {
    exclusion: 'Comprobación de vida del proceso (D220): no consulta la base ni datos de empresas.',
  },
  'GET /api/salud/disponibilidad': {
    exclusion: 'Disponibilidad de las dependencias (D220): solo dice si responden.',
  },
  'GET /api/salud': {
    exclusion:
      'Salud de la plataforma: comprueba la conexión a la base sin leer ni devolver datos de ninguna empresa.',
  },
  'GET /api/seguridad/perfil': { caso: 'aislamiento-seguridad.e2e-spec.ts' },
  'GET /api/seguridad/permisos/catalogo': {
    exclusion:
      'Catálogo de permisos definido en código y común a todas las empresas; no lee la base.',
  },
  'GET /api/seguridad/usuarios': { caso: 'aislamiento-seguridad.e2e-spec.ts' },
  'GET /api/seguridad/usuarios/:id': { caso: 'aislamiento-seguridad.e2e-spec.ts' },
  'GET /api/seguridad/usuarios/:id/permisos': { caso: 'aislamiento-seguridad.e2e-spec.ts' },
  'GET /api/seguridad/usuarios/:id/permisos/historial': {
    caso: 'aislamiento-seguridad.e2e-spec.ts',
  },
  'GET /api/tiempo-real/eventos': { caso: 'aislamiento-notificaciones.e2e-spec.ts' },
  'GET /api/ventas/clientes': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/clientes/:id': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/devoluciones': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/devoluciones/:id': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/devoluciones/pedidos': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/devoluciones/pedidos/:numero': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/empaque/pedidos': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/empaque/pedidos/:numero': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/entregas': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/entregas/despacho': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/facturas': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/facturas/clientes': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/facturas/clientes/:id': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/facturas/:numero': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/mis-pedidos': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/mis-pedidos/:numero': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/pedidos': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/pedidos/clientes': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/pedidos/clientes/:id': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/pedidos/:numero': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/ventas/pedidos/resumen': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'PATCH /api/inventario/categorias/:id': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'PATCH /api/inventario/cuartos/:id': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'PATCH /api/inventario/productos/:id': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'PATCH /api/inventario/productos/:id/fotos/:fotoId/principal': {
    caso: 'aislamiento-inventario.e2e-spec.ts',
  },
  'PATCH /api/inventario/ubicaciones/:id': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'PATCH /api/inventario/variantes/:id': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'PATCH /api/seguridad/perfil': { caso: 'aislamiento-seguridad.e2e-spec.ts' },
  'PATCH /api/seguridad/usuarios/:id': { caso: 'aislamiento-seguridad.e2e-spec.ts' },
  'PATCH /api/ventas/entregas/:numero/asignacion': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'POST /api/finanzas/excepciones-pago/:id/acciones': { caso: 'aislamiento-finanzas.e2e-spec.ts' },
  'POST /api/finanzas/facturas/:numero/pagos': { caso: 'aislamiento-finanzas.e2e-spec.ts' },
  'POST /api/finanzas/pagos/:id/confirmar': { caso: 'aislamiento-finanzas.e2e-spec.ts' },
  'POST /api/inventario/categorias': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'POST /api/inventario/categorias/:id/mover-productos': {
    caso: 'aislamiento-inventario.e2e-spec.ts',
  },
  'POST /api/inventario/cuartos': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'POST /api/inventario/movimientos/ajustes': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'POST /api/inventario/movimientos/entradas': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'POST /api/inventario/movimientos/salidas': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'POST /api/inventario/productos': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'POST /api/inventario/productos/:id/fotos': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'POST /api/inventario/productos/:id/precios': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'POST /api/inventario/ubicaciones': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'POST /api/ventas/clientes': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'POST /api/ventas/devoluciones/:id/fotos': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'POST /api/ventas/devoluciones/:id/resolver': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'POST /api/ventas/empaque/pedidos/:numero/empacar': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'POST /api/ventas/entregas/:numero/entregar': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'POST /api/ventas/entregas/:numero/iniciar': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'POST /api/ventas/facturas/:numero/anular': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'POST /api/ventas/mis-pedidos/:numero/cancelar': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'POST /api/ventas/pedidos': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'POST /api/ventas/pedidos/:numero/cancelar': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'POST /api/ventas/pedidos/:numero/devoluciones': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'POST /api/ventas/pedidos/:numero/facturar': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'POST /api/ventas/pedidos/por-cliente': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'PUT /api/inventario/productos/:id/ubicacion': { caso: 'aislamiento-inventario.e2e-spec.ts' },
  'PUT /api/push/suscripcion': { caso: 'aislamiento-notificaciones.e2e-spec.ts' },
  'PUT /api/seguridad/perfil/contrasena': { caso: 'cambio-contrasena.e2e-spec.ts' },
  'PUT /api/ventas/empaque/pedidos/:numero/lineas/:varianteId': {
    caso: 'aislamiento-ventas.e2e-spec.ts',
  },
  'PUT /api/ventas/mis-pedidos/:numero': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'PUT /api/ventas/pedidos/:numero': { caso: 'aislamiento-ventas.e2e-spec.ts' },
  'GET /api/seguridad/sesiones': { caso: 'sesiones-cuenta.e2e-spec.ts' },
  'POST /api/seguridad/sesiones/cerrar-otras': { caso: 'sesiones-cuenta.e2e-spec.ts' },
  'POST /api/seguridad/sesiones/cerrar-actual': { caso: 'sesiones-cuenta.e2e-spec.ts' },
  'POST /api/seguridad/sesiones/:id/cerrar': { caso: 'sesiones-cuenta.e2e-spec.ts' },
  'POST /api/seguridad/entrada': { caso: 'entrada-central.e2e-spec.ts' },
  'GET /api/seguridad/google': { caso: 'google-cuentas.e2e-spec.ts' },
  'GET /api/seguridad/google/disponibilidad': { caso: 'google-cuentas.e2e-spec.ts' },
  'GET /api/seguridad/google/retorno': { caso: 'google-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/google/registro': { caso: 'google-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/usuarios/credenciales': { caso: 'cuentas.e2e-spec.ts' },
  'POST /api/seguridad/recuperacion-cuenta': { caso: 'recuperacion-central.e2e-spec.ts' },
  'POST /api/seguridad/recuperacion-cuenta/confirmar': { caso: 'recuperacion-central.e2e-spec.ts' },
  'POST /api/seguridad/recuperacion-cuenta/completar': { caso: 'recuperacion-central.e2e-spec.ts' },
  'POST /api/seguridad/google/entrada': { caso: 'google-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/google/entrada/completar': { caso: 'google-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/google/desvinculo': { caso: 'google-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/google/vinculo': { caso: 'google-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/google/vinculo/completar': { caso: 'google-cuentas.e2e-spec.ts' },
  'GET /api/seguridad/mfa': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'GET /api/seguridad/mfa/ingreso': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/codigos-recuperacion': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/ingreso/passkeys/opciones': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/ingreso/passkeys/opciones-registro': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/ingreso/passkeys/registro': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/ingreso/passkeys/verificar': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/ingreso/recuperacion': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/ingreso/totp': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/ingreso/totp/confirmar': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/ingreso/totp/verificar': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/passkeys/:id/eliminar': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/passkeys/opciones-registro': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/passkeys/registro': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/reautenticacion/opciones': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/totp': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/totp/confirmar': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'POST /api/seguridad/mfa/totp/eliminar': { caso: 'mfa-cuentas.e2e-spec.ts' },
  'GET /api/seguridad/promociones': CASO_COMPRA,
  'POST /api/seguridad/promociones/autorizar': CASO_COMPRA,
  'POST /api/seguridad/promociones/retirar': CASO_COMPRA,
  'POST /api/seguridad/registro-cliente': CASO_COMPRA,
  'POST /api/seguridad/registro-cliente/condiciones': CASO_COMPRA,
  'POST /api/seguridad/registro-cliente/verificar': CASO_COMPRA,
  'POST /api/catalogo/compra/traspasos': CASO_COMPRA,
  'POST /api/catalogo/compra/resultado': CASO_COMPRA,
  'POST /api/ventas/compra/traspasos/consumir': CASO_COMPRA,
  'POST /api/ventas/compra/variantes': CASO_COMPRA,
  'GET /api/ventas/compra/perfil': CASO_COMPRA,
  'PUT /api/ventas/compra/perfil': CASO_COMPRA,
  'GET /api/ventas/compra/perfil/separacion': CASO_SEPARACION,
  'POST /api/ventas/compra/perfil/separacion': CASO_SEPARACION,
  'POST /api/ventas/compra/perfil/separacion/confirmar': CASO_SEPARACION,
  'POST /api/ventas/compra/perfil/separacion/retirar': CASO_SEPARACION,
  'POST /api/ventas/compra/reclamos': CASO_COMPRA,
  'POST /api/ventas/compra/reclamos/correo': CASO_COMPRA,
  'POST /api/ventas/compra/reclamos/correo/confirmar': CASO_COMPRA,
  'POST /api/ventas/compra/pedidos/:numero/resultado': CASO_COMPRA,
  'POST /api/seguridad/activacion': { caso: 'alta-empresas.e2e-spec.ts' },
  'POST /api/seguridad/activacion/consultar': { caso: 'alta-empresas.e2e-spec.ts' },
  'POST /api/seguridad/restablecimiento': { caso: 'cuentas.e2e-spec.ts' },
  'POST /api/seguridad/restablecimiento/completar': { caso: 'cuentas.e2e-spec.ts' },
  'GET /api/seguridad/correos-recuperacion': {
    caso: 'correos-recuperacion-cuentas.e2e-spec.ts',
  },
  'POST /api/seguridad/correos-recuperacion': {
    caso: 'correos-recuperacion-cuentas.e2e-spec.ts',
  },
  'POST /api/seguridad/correos-recuperacion/confirmar': {
    caso: 'correos-recuperacion-cuentas.e2e-spec.ts',
  },
  'POST /api/seguridad/perfil/correo': { caso: 'cuentas.e2e-spec.ts' },
  'POST /api/seguridad/correo-acceso/confirmar': { caso: 'cuentas.e2e-spec.ts' },
  'POST /api/seguridad/usuarios/invitaciones': { caso: 'cuentas.e2e-spec.ts' },
  'POST /api/seguridad/usuarios/:id/restablecimiento': { caso: 'cuentas.e2e-spec.ts' },
  'POST /api/seguridad/empleados/invitaciones': { caso: 'cuentas.e2e-spec.ts' },
  'POST /api/seguridad/empleados/:id/restablecimiento': { caso: 'cuentas.e2e-spec.ts' },
  'GET /api/seguridad/solicitudes-invitacion/empresa': { caso: 'cuentas.e2e-spec.ts' },
  'POST /api/seguridad/solicitudes-invitacion/empresa/:id/reintento': {
    caso: 'cuentas.e2e-spec.ts',
  },
  'POST /api/seguridad/solicitudes-invitacion/empresa/:id/anulacion': {
    caso: 'cuentas.e2e-spec.ts',
  },
  'POST /api/seguridad/solicitudes-invitacion/empresa/:id/correccion': {
    caso: 'cuentas.e2e-spec.ts',
  },
  'GET /api/seguridad/solicitudes-invitacion/tienda': { caso: 'cuentas.e2e-spec.ts' },
  'POST /api/seguridad/solicitudes-invitacion/tienda/:id/reintento': {
    caso: 'cuentas.e2e-spec.ts',
  },
  'POST /api/seguridad/solicitudes-invitacion/tienda/:id/anulacion': {
    caso: 'cuentas.e2e-spec.ts',
  },
  'POST /api/seguridad/solicitudes-invitacion/tienda/:id/correccion': {
    caso: 'cuentas.e2e-spec.ts',
  },
  'GET /api/seguridad/empleados': CASO_PERFILES,
  'GET /api/seguridad/empleados/:id': CASO_PERFILES,
  'PATCH /api/seguridad/empleados/:id': CASO_PERFILES,
  'GET /api/ventas/clientes/inactivos': CASO_PERFILES,
  'PATCH /api/ventas/clientes/:id': CASO_PERFILES,
  'POST /api/ventas/clientes/:id/desactivar': CASO_PERFILES,
  'POST /api/ventas/clientes/:id/reactivar': CASO_PERFILES,
};

export const RUTAS_FUERA_DE_CONTROLADORES: Record<string, EstadoRuta> = {
  'GET /api/archivos/empresas/:empresaId/productos/:productoId/:archivo': {
    caso: 'archivos-empresa.e2e-spec.ts',
  },
  'GET /api/archivos/privados/empresas/:empresaId/devoluciones/:devolucionId/:archivo': {
    caso: 'archivos-empresa.e2e-spec.ts',
  },
  'GET /api/archivos/productos/:productoId/:archivo': { caso: 'archivos-empresa.e2e-spec.ts' },
  'GET /api/archivos/devoluciones/:devolucionId/:archivo': { caso: 'archivos-empresa.e2e-spec.ts' },
};
