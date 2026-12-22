import { Module } from '@nestjs/common';
import { CorreoModule } from '../comun/correo/correo.module';
import { TareasCuentasModule } from '../seguridad/cuentas/tareas-cuentas.module';
import { EnvioEnlacesService } from '../seguridad/enlaces/envio-enlaces.service';
import { CapacidadCorreoService } from '../seguridad/capacidad-correo/capacidad-correo.service';
import { LimitesEnlacesService } from '../seguridad/enlaces/limites-enlaces.service';
import { OrigenCentralService } from '../seguridad/sesiones/origen-central.service';
import { APP_GUARD } from '@nestjs/core';
import { AutenticacionPlataformaController } from './autenticacion/autenticacion-plataforma.controller';
import { AutenticacionPlataformaRepository } from './autenticacion/autenticacion-plataforma.repository';
import { AutenticacionPlataformaService } from './autenticacion/autenticacion-plataforma.service';
import { OrigenPlataformaService } from './autenticacion/origen-plataforma.service';
import { PlataformaGuard } from './autenticacion/plataforma.guard';
import { AlmacenamientoPlataformaController } from './almacenamiento/almacenamiento-plataforma.controller';
import { AlmacenamientoPlataformaRepository } from './almacenamiento/almacenamiento-plataforma.repository';
import { AlmacenamientoPlataformaService } from './almacenamiento/almacenamiento-plataforma.service';
import { EmpresasPlataformaController } from './empresas/empresas-plataforma.controller';
import { PlanesPlataformaController } from './empresas/planes-plataforma.controller';
import { EmpresasPlataformaRepository } from './empresas/empresas-plataforma.repository';
import { EmpresasPlataformaService } from './empresas/empresas-plataforma.service';
import { SuscripcionesPlataformaController } from './suscripciones/suscripciones-plataforma.controller';
import { SuscripcionesPlataformaRepository } from './suscripciones/suscripciones-plataforma.repository';
import { SuscripcionesPlataformaService } from './suscripciones/suscripciones-plataforma.service';
import { CierreTerminacionesService } from './suscripciones/cierre-terminaciones.service';
import { SuspensionImpagoService } from './suscripciones/suspension-impago.service';
import { ConexionPlataformaModule } from './conexion/conexion-plataforma.module';
import { LimitesPlataformaModule } from './limites/limites-plataforma.module';
import { MfaPlataformaController } from './mfa/mfa-plataforma.controller';
import { MfaPlataformaRepository } from './mfa/mfa-plataforma.repository';
import { MfaPlataformaService } from './mfa/mfa-plataforma.service';
import { PasskeysPlataformaController } from './mfa/passkeys-plataforma.controller';
import { PasskeysPlataformaService } from './mfa/passkeys-plataforma.service';
import { WebauthnPlataformaRepository } from './mfa/webauthn-plataforma.repository';
import { AvisosPlataformaController } from './avisos-vinculo/avisos-plataforma.controller';
import { AvisosPlataformaRepository } from './avisos-vinculo/avisos-plataforma.repository';
import { AvisosPlataformaService } from './avisos-vinculo/avisos-plataforma.service';
import { ColaCorreoController } from './cola-correo/cola-correo.controller';
import { ColaCorreoRepository } from './cola-correo/cola-correo.repository';
import { ColaCorreoService } from './cola-correo/cola-correo.service';
import { ConsultaDnsService } from './dominios/consulta-dns.service';
import { DominiosPlataformaController } from './dominios/dominios-plataforma.controller';
import { DominiosPlataformaRepository } from './dominios/dominios-plataforma.repository';
import { DominiosPlataformaService } from './dominios/dominios-plataforma.service';
import { CorreoCobrosController } from './correo-cobros/correo-cobros.controller';
import { CorreoCobrosRepository } from './correo-cobros/correo-cobros.repository';
import { CorreoCobrosService } from './correo-cobros/correo-cobros.service';
import { CorreccionesVinculoController } from './correcciones-vinculo/correcciones-vinculo.controller';
import { CorreccionesVinculoRepository } from './correcciones-vinculo/correcciones-vinculo.repository';
import { CorreccionesVinculoService } from './correcciones-vinculo/correcciones-vinculo.service';
import { RecuperacionesPlataformaController } from './recuperaciones/recuperaciones-plataforma.controller';
import { RecuperacionesPlataformaRepository } from './recuperaciones/recuperaciones-plataforma.repository';
import { RecuperacionesPlataformaService } from './recuperaciones/recuperaciones-plataforma.service';
import { ReclamosPlataformaController } from './reclamos/reclamos-plataforma.controller';
import { ReclamosPlataformaRepository } from './reclamos/reclamos-plataforma.repository';
import { ReclamosPlataformaService } from './reclamos/reclamos-plataforma.service';
import { MetricasAuditoriaController } from './metricas-auditoria/metricas-auditoria.controller';
import { MetricasAuditoriaRepository } from './metricas-auditoria/metricas-auditoria.repository';
import { MetricasAuditoriaService } from './metricas-auditoria/metricas-auditoria.service';
import { RechazosSoporteRepository } from './rechazos-soporte/rechazos-soporte.repository';
import { RechazosSoporteService } from './rechazos-soporte/rechazos-soporte.service';
import { SesionesPlataformaModule } from './sesiones/sesiones-plataforma.module';
import { ConsumoVerificacionCorreoService } from './verificacion-correo/consumo-verificacion-correo.service';
import { VerificacionCorreoController } from './verificacion-correo/verificacion-correo.controller';
import { VerificacionCorreoService } from './verificacion-correo/verificacion-correo.service';

@Module({
  imports: [
    ConexionPlataformaModule,
    SesionesPlataformaModule,
    LimitesPlataformaModule,
    CorreoModule,
    TareasCuentasModule,
  ],
  controllers: [
    AutenticacionPlataformaController,
    VerificacionCorreoController,
    MfaPlataformaController,
    PasskeysPlataformaController,
    EmpresasPlataformaController,
    PlanesPlataformaController,
    SuscripcionesPlataformaController,
    CorreoCobrosController,
    DominiosPlataformaController,
    ReclamosPlataformaController,
    RecuperacionesPlataformaController,
    CorreccionesVinculoController,
    AvisosPlataformaController,
    ColaCorreoController,
    MetricasAuditoriaController,
    AlmacenamientoPlataformaController,
  ],
  providers: [
    OrigenPlataformaService,
    AutenticacionPlataformaRepository,
    AutenticacionPlataformaService,
    ConsumoVerificacionCorreoService,
    EmpresasPlataformaRepository,
    EmpresasPlataformaService,
    SuscripcionesPlataformaRepository,
    SuscripcionesPlataformaService,
    SuspensionImpagoService,
    CierreTerminacionesService,
    CorreoCobrosRepository,
    CorreoCobrosService,
    ConsultaDnsService,
    DominiosPlataformaRepository,
    DominiosPlataformaService,
    MfaPlataformaRepository,
    MfaPlataformaService,
    PasskeysPlataformaService,
    ReclamosPlataformaRepository,
    ReclamosPlataformaService,
    RecuperacionesPlataformaRepository,
    RecuperacionesPlataformaService,
    CorreccionesVinculoRepository,
    CorreccionesVinculoService,
    AvisosPlataformaRepository,
    AvisosPlataformaService,
    ColaCorreoRepository,
    ColaCorreoService,
    RechazosSoporteRepository,
    RechazosSoporteService,
    MetricasAuditoriaRepository,
    MetricasAuditoriaService,
    AlmacenamientoPlataformaRepository,
    AlmacenamientoPlataformaService,
    WebauthnPlataformaRepository,
    VerificacionCorreoService,
    EnvioEnlacesService,
    CapacidadCorreoService,
    LimitesEnlacesService,
    OrigenCentralService,
    { provide: APP_GUARD, useClass: PlataformaGuard },
  ],
  exports: [OrigenPlataformaService, AutenticacionPlataformaService],
})
export class PlataformaModule {}
