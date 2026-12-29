import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  DatosActivacion,
  ResultadoActivacion,
  SolicitudActivarCuenta,
  SolicitudEnlaceCuenta,
} from '@almacenity/tipos';
import {
  calcularPermisosDeRol,
  normalizarNombreUsuarioCuenta,
  requiereMfa,
} from '@almacenity/tipos';
import { restriccionUnica, violaRestriccionUnica } from '../../comun/prisma/restriccion-unica';
import { leerCookie } from '../../plataforma/autenticacion/cookie-sesion';
import {
  calcularHashToken,
  esFormatoDeToken,
} from '../../plataforma/verificacion-correo/token-verificacion';
import { hashearContrasenaCuenta } from '../contrasenas/contrasena-cuenta';
import { EnlacesCuentaService } from '../enlaces/enlaces-cuenta.service';
import { LimitesEnlacesService, type DatosConsumoEnlace } from '../enlaces/limites-enlaces.service';
import { MENSAJE_ENLACE_NO_VALIDO } from '../enlaces/mensajes-enlaces';
import { IngresosMfaService } from '../mfa/ingresos-mfa.service';
import { cookieDeSesionCuenta, nombreCookieSesionCuenta } from '../sesiones/reglas-sesiones';
import { SesionesCuentaService } from '../sesiones/sesiones-cuenta.service';
import { CentralCuentasService, type ContextoCentral } from './central-cuentas.service';
import {
  CuentasRepository,
  PROPOSITOS_INVITACION_CUENTA,
  type RequisitosCuenta,
} from './cuentas.repository';
import {
  MENSAJE_ACTIVACION_NO_COMPLETADA,
  MENSAJE_NOMBRE_USUARIO_INVALIDO,
  MENSAJE_NOMBRE_USUARIO_OCUPADO,
  MENSAJE_TEXTOS_CAMBIARON,
  MENSAJE_TEXTOS_NO_CONFIGURADOS,
} from './mensajes-cuentas';
import { TextosLegalesService } from './textos-legales';

export interface ActivacionRealizada {
  respuesta: ResultadoActivacion;
  cookie: string | null;
}

export interface CuentaPendienteResuelta {
  requiereMfa: boolean;
  activada: boolean;
}

interface Aceptada {
  usuarioId: number;
  requiereMfa: boolean;
}

function enlaceNoValido(): BadRequestException {
  return new BadRequestException(MENSAJE_ENLACE_NO_VALIDO);
}

export function exigeMfa(requisitos: RequisitosCuenta): boolean {
  return requiereMfa(
    requisitos.clase,
    calcularPermisosDeRol(requisitos.clase, requisitos.permisos),
  );
}

@Injectable()
export class ActivacionService {
  constructor(
    private readonly central: CentralCuentasService,
    private readonly textosLegales: TextosLegalesService,
    private readonly repositorio: CuentasRepository,
    private readonly enlaces: EnlacesCuentaService,
    private readonly limites: LimitesEnlacesService,
    private readonly ingresosMfa: IngresosMfaService,
    private readonly sesiones: SesionesCuentaService,
  ) {}

  private exigirTextos() {
    const textos = this.textosLegales.textos;
    if (!textos) {
      throw new ServiceUnavailableException(MENSAJE_TEXTOS_NO_CONFIGURADOS);
    }
    return textos;
  }

  private async empresaYLimite(
    solicitud: SolicitudEnlaceCuenta,
    contexto: ContextoCentral,
  ): Promise<{ id: number; codigoEmpresa: string; limite: DatosConsumoEnlace }> {
    const empresa = await this.central.empresa(solicitud.codigoEmpresa);
    if (!empresa) {
      throw enlaceNoValido();
    }
    const limite: DatosConsumoEnlace = {
      proposito: 'invitacion_empleado',
      ip: contexto.ip,
    };
    await this.limites.exigirConsumo(limite);
    return { id: empresa.id, codigoEmpresa: empresa.codigoEmpresa, limite };
  }

  async consultar(
    solicitud: SolicitudEnlaceCuenta,
    contexto: ContextoCentral,
  ): Promise<DatosActivacion> {
    this.central.exigir(contexto);
    const textos = this.exigirTextos();
    const empresa = await this.empresaYLimite(solicitud, contexto);
    const invitacion = esFormatoDeToken(solicitud.token)
      ? await this.repositorio.invitacionVigente(empresa.id, calcularHashToken(solicitud.token))
      : null;
    if (!invitacion) {
      await this.limites.registrarFalloConsumo(empresa.limite);
      throw enlaceNoValido();
    }
    return {
      nombre: invitacion.nombre,
      correo: invitacion.correo,
      identificadorEmpresa: invitacion.identificadorEmpresa,
      requiereMfa: requiereMfa(
        invitacion.clase,
        calcularPermisosDeRol(invitacion.clase, invitacion.permisos),
      ),
      textos,
    };
  }

  async aceptar(
    solicitud: SolicitudActivarCuenta,
    contexto: ContextoCentral,
  ): Promise<ActivacionRealizada> {
    const seguro = this.central.exigir(contexto);
    const textos = this.exigirTextos();
    const versionTerminos = this.textosLegales.version('terminos');
    const versionAviso = this.textosLegales.version('aviso_tratamiento');
    if (
      !textos ||
      solicitud.aceptaciones.terminos !== versionTerminos ||
      solicitud.aceptaciones.avisoTratamiento !== versionAviso
    ) {
      throw new ConflictException(MENSAJE_TEXTOS_CAMBIARON);
    }
    const nombreUsuario = normalizarNombreUsuarioCuenta(solicitud.nombreUsuario);
    if (!nombreUsuario) {
      throw new BadRequestException(MENSAJE_NOMBRE_USUARIO_INVALIDO);
    }
    const empresa = await this.empresaYLimite(solicitud, contexto);
    if (!esFormatoDeToken(solicitud.token)) {
      await this.limites.registrarFalloConsumo(empresa.limite);
      throw enlaceNoValido();
    }
    const nombre = solicitud.nombre.trim();
    const hash = await hashearContrasenaCuenta(solicitud.contrasena);
    const repositorio = this.repositorio;
    const enlaces = this.enlaces;
    const activacion = repositorio.enEmpresa<Aceptada | null>(empresa.id, async function (tx) {
      const consumido = await enlaces.consumir(
        { empresaId: empresa.id, proposito: PROPOSITOS_INVITACION_CUENTA, token: solicitud.token },
        tx,
      );
      if (!consumido) {
        return null;
      }
      await repositorio.fijarDatosActivacion(
        tx,
        empresa.id,
        consumido.usuarioId,
        nombre,
        hash,
        false,
        nombreUsuario,
      );
      await repositorio.registrarAceptaciones(tx, empresa.id, consumido.usuarioId, [
        { finalidad: 'terminos', version: versionTerminos },
        { finalidad: 'aviso_tratamiento', version: versionAviso },
      ]);
      const requisitos = await repositorio.requisitos(tx, empresa.id, consumido.usuarioId);
      if (!requisitos) {
        throw new Error('La cuenta invitada desapareció durante la activación.');
      }
      const mfa = exigeMfa(requisitos);
      if (!mfa && !(await repositorio.activar(tx, empresa.id, consumido.usuarioId))) {
        throw new Error('No se pudo activar la cuenta invitada.');
      }
      return { usuarioId: consumido.usuarioId, requiereMfa: mfa };
    });
    const aceptada = await activacion.catch(function (error: unknown): never {
      if (violaRestriccionUnica(restriccionUnica(error), 'usuarios', 'nombre_usuario')) {
        throw new ConflictException(MENSAJE_NOMBRE_USUARIO_OCUPADO);
      }
      throw error;
    });
    if (!aceptada) {
      await this.limites.registrarFalloConsumo(empresa.limite);
      throw enlaceNoValido();
    }
    return this.continuar(
      { id: empresa.id, codigoEmpresa: empresa.codigoEmpresa },
      aceptada.usuarioId,
      aceptada.requiereMfa,
      hash,
      contexto,
      seguro,
    );
  }

  async resolverPendiente(empresaId: number, usuarioId: number): Promise<CuentaPendienteResuelta> {
    const repositorio = this.repositorio;
    return repositorio.enEmpresa(empresaId, async function (tx) {
      const requisitos = await repositorio.requisitos(tx, empresaId, usuarioId);
      if (
        !requisitos ||
        requisitos.activadaEn !== null ||
        !requisitos.tieneContrasena ||
        !requisitos.verificado
      ) {
        return { requiereMfa: false, activada: false };
      }
      if (exigeMfa(requisitos)) {
        return { requiereMfa: true, activada: false };
      }
      return { requiereMfa: false, activada: await repositorio.activar(tx, empresaId, usuarioId) };
    });
  }

  async continuar(
    empresa: { id: number; codigoEmpresa: string },
    usuarioId: number,
    mfa: boolean,
    hash: string,
    contexto: ContextoCentral,
    seguro: boolean,
  ): Promise<ActivacionRealizada> {
    const verificacion = { hashVerificado: hash, hashNuevo: null };
    if (mfa) {
      const ingreso = await this.ingresosMfa.crear({
        empresaId: empresa.id,
        usuarioId,
        metodo: 'central',
        verificacion,
      });
      if (!ingreso) {
        throw new ConflictException(MENSAJE_ACTIVACION_NO_COMPLETADA);
      }
      return { respuesta: { codigoEmpresa: empresa.codigoEmpresa, mfa: ingreso }, cookie: null };
    }
    await this.sesiones.cerrarPorIdentificador(
      empresa.id,
      leerCookie(contexto.cookies, nombreCookieSesionCuenta(empresa.codigoEmpresa, seguro)),
    );
    const creada = await this.sesiones.crear({
      empresaId: empresa.id,
      usuarioId,
      agente: contexto.agente,
      verificacion,
    });
    if (!creada) {
      throw new ConflictException(MENSAJE_ACTIVACION_NO_COMPLETADA);
    }
    return {
      respuesta: { codigoEmpresa: empresa.codigoEmpresa, venceEn: creada.venceEn.toISOString() },
      cookie: cookieDeSesionCuenta(
        empresa.codigoEmpresa,
        seguro,
        creada.identificador,
        creada.venceEn,
      ),
    };
  }
}
