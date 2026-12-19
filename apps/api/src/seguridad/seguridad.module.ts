import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtSignOptions } from '@nestjs/jwt';
import { CorreoModule } from '../comun/correo/correo.module';
import { EmpresaPublicaModule } from '../comun/empresa-publica/empresa-publica.module';
import { AutenticacionGuard } from '../comun/guards/autenticacion.guard';
import { GuardLimites } from '../comun/limites/guard-limites';
import { InterceptorLimiteIdentificador } from './limites-operaciones/interceptor-limite-identificador';
import { LimitesOperacionesService } from './limites-operaciones/limites-operaciones.service';
import { GuardLimiteOperacion } from './limites-operaciones/guard-limite-operacion';
import { LimitesModule } from '../comun/limites/limites.module';
import { PermisosGuard } from '../comun/guards/permisos.guard';
import { ConexionPlataformaModule } from '../plataforma/conexion/conexion-plataforma.module';
import { LimitesPlataformaModule } from '../plataforma/limites/limites-plataforma.module';
import { EnlacesCuentaRepository } from './enlaces/enlaces-cuenta.repository';
import { EnlacesCuentaService } from './enlaces/enlaces-cuenta.service';
import { EnvioEnlacesService } from './enlaces/envio-enlaces.service';
import { LimitesEnlacesService } from './enlaces/limites-enlaces.service';
import { EmpleadosController } from './empleados/empleados.controller';
import { EmpleadosRepository } from './empleados/empleados.repository';
import { EmpleadosService } from './empleados/empleados.service';
import { ActivacionController } from './cuentas/activacion.controller';
import { ActivacionService } from './cuentas/activacion.service';
import { CambioContrasenaService } from './cuentas/cambio-contrasena.service';
import { CambioCorreoService } from './cuentas/cambio-correo.service';
import { CentralCuentasService } from './cuentas/central-cuentas.service';
import {
  CorreoAccesoController,
  EmpleadosCuentasController,
  RestablecimientoController,
  UsuariosCuentasController,
  SolicitudesInvitacionController,
} from './cuentas/cuentas.controller';
import { CuentasRepository } from './cuentas/cuentas.repository';
import { SolicitudesInvitacionRepository } from './cuentas/solicitudes-invitacion.repository';
import { GestionCuentasService } from './cuentas/gestion-cuentas.service';
import { ReautenticacionCuentaService } from './cuentas/reautenticacion-cuenta.service';
import { RestablecimientoService } from './cuentas/restablecimiento.service';
import { TareasCuentasModule } from './cuentas/tareas-cuentas.module';
import { TextosLegalesService } from './cuentas/textos-legales';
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
import { GoogleController } from './google/google.controller';
import { GoogleRepository } from './google/google.repository';
import { GoogleService } from './google/google.service';
import { FETCH_GOOGLE, ProveedorGoogleService } from './google/proveedor-google.service';
import { AceptacionesAccesoRepository } from './cuentas/aceptaciones-acceso.repository';
import { AceptacionesAccesoService } from './cuentas/aceptaciones-acceso.service';
import { AccesoCuentaService } from './mfa/acceso-cuenta.service';
import { ContextoMfaService } from './mfa/contexto-mfa.service';
import { FactoresMfaService } from './mfa/factores-mfa.service';
import { GestionMfaController } from './mfa/gestion-mfa.controller';
import { GestionMfaService } from './mfa/gestion-mfa.service';
import { IngresosMfaController } from './mfa/ingresos-mfa.controller';
import { IngresosMfaService } from './mfa/ingresos-mfa.service';
import { MfaCuentaRepository } from './mfa/mfa-cuenta.repository';
import { CapacidadCorreoService } from './capacidad-correo/capacidad-correo.service';
import { DeteccionAccesosService } from './deteccion-accesos/deteccion-accesos.service';
import { DeteccionesAccesoRepository } from './deteccion-accesos/detecciones-acceso.repository';
import { LimitesCuentasService } from './limites-cuentas/limites-cuentas.service';
import { MigracionCuentasRepository } from './migracion-cuentas/migracion-cuentas.repository';
import { MigracionCuentasService } from './migracion-cuentas/migracion-cuentas.service';
import { AutenticadorSesionCuenta } from './sesiones/autenticador-sesion-cuenta.service';
import { OrigenCentralService } from './sesiones/origen-central.service';
import { SesionesCuentaController } from './sesiones/sesiones-cuenta.controller';
import { SesionesCuentaRepository } from './sesiones/sesiones-cuenta.repository';
import { SesionesCuentaService } from './sesiones/sesiones-cuenta.service';
import { CodigosCuentaRepository } from './codigos-cuenta/codigos-cuenta.repository';
import { CorreosRecuperacionController } from './correos-recuperacion/correos-recuperacion.controller';
import { CorreosRecuperacionRepository } from './correos-recuperacion/correos-recuperacion.repository';
import { CorreosRecuperacionService } from './correos-recuperacion/correos-recuperacion.service';
import { RecuperacionCuentaController } from './recuperacion-cuenta/recuperacion-cuenta.controller';
import { RecuperacionCuentaRepository } from './recuperacion-cuenta/recuperacion-cuenta.repository';
import { RecuperacionCuentaService } from './recuperacion-cuenta/recuperacion-cuenta.service';
import { PromocionesController } from './promociones/promociones.controller';
import { PromocionesRepository } from './promociones/promociones.repository';
import { PromocionesService } from './promociones/promociones.service';
import { RegistroClientesController } from './registro-clientes/registro-clientes.controller';
import { RegistroClientesRepository } from './registro-clientes/registro-clientes.repository';
import { RegistroClientesService } from './registro-clientes/registro-clientes.service';

@Module({
  imports: [
    LimitesModule,
    LimitesPlataformaModule,
    ConexionPlataformaModule,
    CorreoModule,
    EmpresaPublicaModule,
    TareasCuentasModule,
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
    UsuariosCuentasController,
    SolicitudesInvitacionController,
    EmpleadosCuentasController,
    EmpleadosController,
    ActivacionController,
    RestablecimientoController,
    CorreoAccesoController,
    SesionesCuentaController,
    EntradaCentralController,
    GoogleController,
    IngresosMfaController,
    GestionMfaController,
    RegistroClientesController,
    PromocionesController,
    CorreosRecuperacionController,
    RecuperacionCuentaController,
  ],
  providers: [
    SeguridadService,
    SeguridadRepository,
    PermisosService,
    PermisosRepository,
    RolesService,
    RolesRepository,
    CuentasRepository,
    SolicitudesInvitacionRepository,
    CentralCuentasService,
    TextosLegalesService,
    AceptacionesAccesoService,
    AceptacionesAccesoRepository,
    ActivacionService,
    GestionCuentasService,
    RestablecimientoService,
    CambioContrasenaService,
    CambioCorreoService,
    ReautenticacionCuentaService,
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
    CapacidadCorreoService,
    DeteccionesAccesoRepository,
    DeteccionAccesosService,
    LimitesCuentasService,
    CodigosCuentaRepository,
    RegistroClientesService,
    RegistroClientesRepository,
    PromocionesService,
    PromocionesRepository,
    CorreosRecuperacionService,
    CorreosRecuperacionRepository,
    RecuperacionCuentaService,
    RecuperacionCuentaRepository,
    EntradaCentralService,
    EntradaCentralRepository,
    { provide: FETCH_GOOGLE, useValue: fetch },
    ProveedorGoogleService,
    GoogleService,
    GoogleRepository,
    MfaCuentaRepository,
    FactoresMfaService,
    AccesoCuentaService,
    ContextoMfaService,
    IngresosMfaService,
    GestionMfaService,
    MigracionCuentasService,
    MigracionCuentasRepository,
    { provide: APP_GUARD, useClass: GuardLimites },
    LimitesOperacionesService,
    { provide: APP_GUARD, useClass: GuardLimiteOperacion },
    { provide: APP_INTERCEPTOR, useClass: InterceptorLimiteIdentificador },
    { provide: APP_GUARD, useClass: AutenticacionGuard },
    { provide: APP_GUARD, useClass: PermisosGuard },
  ],
  exports: [
    SeguridadService,
    SesionesCuentaService,
    LimitesCuentasService,
    CapacidadCorreoService,
    CentralCuentasService,
    OrigenCentralService,
    CodigosCuentaRepository,
    EnvioEnlacesService,
    PromocionesService,
    TareasCuentasModule,
    ReautenticacionCuentaService,
  ],
})
export class SeguridadModule {}
