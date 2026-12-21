-- D302: reconoce el permiso total de desarrollador. No asigna el permiso a ninguna cuenta.
ALTER TABLE "operadores_plataforma" DROP CONSTRAINT "operadores_plataforma_permisos_check";
ALTER TABLE "operadores_plataforma" ADD CONSTRAINT "operadores_plataforma_permisos_check"
  CHECK ("permisos" <@ ARRAY[
    'plataforma.empresas.ver',
    'plataforma.empresas.crear',
    'plataforma.empresas.subdominio',
    'plataforma.empresas.suspender',
    'plataforma.empresas.suscripcion',
    'plataforma.reclamos.ver',
    'plataforma.reclamos.revisar',
    'plataforma.reclamos.aprobar',
    'plataforma.recuperaciones.ver',
    'plataforma.recuperaciones.revisar',
    'plataforma.recuperaciones.aprobar',
    'plataforma.avisos_vinculo.reenviar',
    'plataforma.avisos_vinculo.cerrar',
    'plataforma.cola_correo.reanudar',
    'plataforma.rechazos_telefono.ver',
    'plataforma.dominios.gestionar',
    'plataforma.desarrollador'
  ]::TEXT[]);
