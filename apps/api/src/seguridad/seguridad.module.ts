import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtSignOptions } from '@nestjs/jwt';
import { CorreoModule } from '../comun/correo/correo.module';
import { EmpresaPublicaModule } from '../comun/empresa-publica/empresa-publica.module';
import { AutenticacionGuard } from '../comun/guards/autenticacion.guard';
import { GuardLimites } from '../comun/limites/guard-limites';
import { LimitesModule } from '../comun/limites/limites.module';
import { PermisosGuard } from '../comun/guards/permisos.guard';
import { LimitesPlataformaModule } from '../plataforma/limites/limites-plataforma.module';
import { EnlacesCuentaRepository } from './enlaces/enlaces-cuenta.repository';
import { EnlacesCuentaService } from './enlaces/enlaces-cuenta.service';
import { EnvioEnlacesService } from './enlaces/envio-enlaces.service';
import { LimitesEnlacesService } from './enlaces/limites-enlaces.service';
import { EmpleadosController } from './empleados/empleados.controller';
import { EmpleadosRepository } from './empleados/empleados.repository';
import { EmpleadosService } from './empleados/empleados.service';
import { InvitacionesController } from './invitaciones/invitaciones.controller';
import { InvitacionesRepository } from './invitaciones/invitaciones.repository';
import { InvitacionesService } from './invitaciones/invitaciones.service';
import { PermisosController } from './permisos/permisos.controller';
import { PermisosRepository } from './permisos/permisos.repository';
import { PermisosService } from './permisos/permisos.service';
import { RolesController } from './roles/roles.controller';
import { RolesRepository } from './roles/roles.repository';
import { RolesService } from './roles/roles.service';
import { SeguridadController } from './seguridad.controller';
import { SeguridadRepository } from './seguridad.repository';
import { SeguridadService } from './seguridad.service';
import { EntradaCentralController } from './entrada/entrada-central.controller';
import { EntradaCentralRepository } from './entrada/entrada-central.repository';
import { EntradaCentralService } from './entrada/entrada-central.service';
import { AccesoCuentaService } from './mfa/acceso-cuenta.service';
import { ContextoMfaService } from './mfa/contexto-mfa.service';
import { FactoresMfaService } from './mfa/factores-mfa.service';
import { GestionMfaController } from './mfa/gestion-mfa.controller';
import { GestionMfaService } from './mfa/gestion-mfa.service';
import { IngresosMfaController } from './mfa/ingresos-mfa.controller';
import { IngresosMfaService } from './mfa/ingresos-mfa.service';
import { MfaCuentaRepository } from './mfa/mfa-cuenta.repository';
import { LimitesCuentasService } from './limites-cuentas/limites-cuentas.service';
import { AutenticadorSesionCuenta } from './sesiones/autenticador-sesion-cuenta.service';
import { OrigenCentralService } from './sesiones/origen-central.service';
import { SesionesCuentaController } from './sesiones/sesiones-cuenta.controller';
import { SesionesCuentaRepository } from './sesiones/sesiones-cuenta.repository';
import { SesionesCuentaService } from './sesiones/sesiones-cuenta.service';

@Module({
  imports: [
    LimitesModule,
    LimitesPlataformaModule,
    CorreoModule,
    EmpresaPublicaModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: function (configuracion: ConfigService) {
        return {
          secret: configuracion.getOrThrow<string>('JWT_SECRETO'),
          signOptions: {
            expiresIn: configuracion.getOrThrow<JwtSignOptions['expiresIn']>('JWT_EXPIRACION'),
          },
        };
      },
    }),
  ],
  controllers: [
    SeguridadController,
    PermisosController,
    RolesController,
    InvitacionesController,
    EmpleadosController,
    SesionesCuentaController,
    EntradaCentralController,
    IngresosMfaController,
    GestionMfaController,
  ],
  providers: [
    SeguridadService,
    SeguridadRepository,
    PermisosService,
    PermisosRepository,
    RolesService,
    RolesRepository,
    InvitacionesService,
    InvitacionesRepository,
    EmpleadosService,
    EmpleadosRepository,
    EnlacesCuentaService,
    EnlacesCuentaRepository,
    EnvioEnlacesService,
    LimitesEnlacesService,
    OrigenCentralService,
    SesionesCuentaService,
    SesionesCuentaRepository,
    AutenticadorSesionCuenta,
    LimitesCuentasService,
    EntradaCentralService,
    EntradaCentralRepository,
    MfaCuentaRepository,
    FactoresMfaService,
    AccesoCuentaService,
    ContextoMfaService,
    IngresosMfaService,
    GestionMfaService,
    { provide: APP_GUARD, useClass: GuardLimites },
    { provide: APP_GUARD, useClass: AutenticacionGuard },
    { provide: APP_GUARD, useClass: PermisosGuard },
  ],
  exports: [SeguridadService, SesionesCuentaService, LimitesCuentasService],
})
export class SeguridadModule {}
