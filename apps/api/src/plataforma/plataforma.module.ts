import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AutenticacionPlataformaController } from './autenticacion/autenticacion-plataforma.controller';
import { AutenticacionPlataformaRepository } from './autenticacion/autenticacion-plataforma.repository';
import { AutenticacionPlataformaService } from './autenticacion/autenticacion-plataforma.service';
import { OrigenPlataformaService } from './autenticacion/origen-plataforma.service';
import { PlataformaGuard } from './autenticacion/plataforma.guard';
import { EmpresasPlataformaController } from './empresas/empresas-plataforma.controller';
import { EmpresasPlataformaRepository } from './empresas/empresas-plataforma.repository';
import { EmpresasPlataformaService } from './empresas/empresas-plataforma.service';
import { ConexionPlataformaModule } from './conexion/conexion-plataforma.module';
import { InterceptorFallosPlataforma } from './limites/limitar-fallos-plataforma';
import { PROVEEDOR_ALMACEN_LIMITES } from './limites/almacen-limites.provider';
import { LimitesPlataformaService } from './limites/limites-plataforma.service';
import { MfaPlataformaController } from './mfa/mfa-plataforma.controller';
import { MfaPlataformaRepository } from './mfa/mfa-plataforma.repository';
import { MfaPlataformaService } from './mfa/mfa-plataforma.service';
import { PasskeysPlataformaController } from './mfa/passkeys-plataforma.controller';
import { PasskeysPlataformaService } from './mfa/passkeys-plataforma.service';
import { WebauthnPlataformaRepository } from './mfa/webauthn-plataforma.repository';
import { SesionesPlataformaModule } from './sesiones/sesiones-plataforma.module';
import { ConsumoVerificacionCorreoService } from './verificacion-correo/consumo-verificacion-correo.service';
import { VerificacionCorreoController } from './verificacion-correo/verificacion-correo.controller';
import { VerificacionCorreoService } from './verificacion-correo/verificacion-correo.service';

@Module({
  imports: [ConexionPlataformaModule, SesionesPlataformaModule],
  controllers: [
    AutenticacionPlataformaController,
    VerificacionCorreoController,
    MfaPlataformaController,
    PasskeysPlataformaController,
    EmpresasPlataformaController,
  ],
  providers: [
    OrigenPlataformaService,
    AutenticacionPlataformaRepository,
    AutenticacionPlataformaService,
    ConsumoVerificacionCorreoService,
    EmpresasPlataformaRepository,
    EmpresasPlataformaService,
    InterceptorFallosPlataforma,
    LimitesPlataformaService,
    MfaPlataformaRepository,
    MfaPlataformaService,
    PasskeysPlataformaService,
    WebauthnPlataformaRepository,
    VerificacionCorreoService,
    PROVEEDOR_ALMACEN_LIMITES,
    { provide: APP_GUARD, useClass: PlataformaGuard },
  ],
  exports: [OrigenPlataformaService, AutenticacionPlataformaService],
})
export class PlataformaModule {}
