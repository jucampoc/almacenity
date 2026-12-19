import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  PeriodoPorCobrar,
  ResultadoAnulacionCobro,
  ResultadoAnulacionSaldo,
  ResultadoAnulacionTerminacion,
  ResultadoCobroSuscripcion,
  ResultadoLiquidacionSaldo,
  ResultadoReemplazoSuscripcion,
  ResultadoSaldoSuscripcion,
  ResultadoSuscripcionEmpresa,
  ResultadoTerminacionSuscripcion,
  SolicitudAnularCobro,
  SolicitudAnularSaldo,
  SolicitudLiquidarSaldo,
  SolicitudReemplazarSuscripcion,
  SolicitudRegistrarCobro,
  SolicitudRegistrarSaldo,
  SolicitudRegistrarSuscripcion,
  SolicitudTerminarSuscripcion,
  SuscripcionHistorial,
} from '@almacenity/tipos';
import { MENSAJE_PERMISO_PLATAFORMA } from '../autenticacion/mensajes-plataforma';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { CorreoCobrosService } from '../correo-cobros/correo-cobros.service';
import { disponible } from '../disponibilidad';
import {
  EmpresasPlataformaService,
  MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE,
} from '../empresas/empresas-plataforma.service';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import { ENTERO_MAXIMO } from './dto/limites-suscripciones';
import {
  SuscripcionesPlataformaRepository,
  type ResultadoAnular,
} from './suscripciones-plataforma.repository';

export const MENSAJE_EMPRESA_NO_FACTURABLE =
  'La empresa interna no es facturable y no lleva suscripción.';
export const MENSAJE_EMPRESA_CON_SUSCRIPCION =
  'La empresa ya tiene una suscripción. Para cambiarla, reemplázala.';
export const MENSAJE_EMPRESA_SIN_SUSCRIPCION = 'La empresa no tiene una suscripción abierta.';
export const MENSAJE_SUSCRIPCION_CAMBIADA =
  'La suscripción de la empresa cambió mientras tanto. Revísala e intenta de nuevo.';
export const MENSAJE_PLAN_INEXISTENTE = 'El plan no existe.';
export const MENSAJE_PRECIO_CAMBIADO =
  'El precio del plan cambió mientras tanto. Revísalo e intenta de nuevo.';
export const MENSAJE_CONTRATACION_FUTURA = 'La fecha de contratación no puede ser futura.';
export const MENSAJE_MOTIVO_SUSCRIPCION = 'El motivo es obligatorio y admite 500 caracteres.';
export const MENSAJE_COBRO_INVALIDO = 'Revisa la referencia y la clave de la solicitud.';
export const MENSAJE_COBRO_FUTURO = 'La fecha del pago no puede ser futura.';
export const MENSAJE_COBRO_PARCIAL =
  'El monto debe ser igual al precio pactado. No se admiten pagos parciales.';
export const MENSAJE_COBRO_PERIODO =
  'Ese no es el periodo pendiente de la suscripción. Revísala e intenta de nuevo.';
export const MENSAJE_COBRO_CLAVE_EN_USO =
  'La clave de idempotencia ya se usó con otro cobro. Genera una nueva.';
export const MENSAJE_COBRO_INEXISTENTE = 'El cobro no existe en esta empresa.';
export const MENSAJE_EN_TERMINACION =
  'La suscripción ya está en terminación y cierra al final del periodo pagado.';
export const MENSAJE_SIN_TERMINACION = 'La suscripción no tiene una terminación pendiente.';
export const MENSAJE_SUSCRIPCION_INEXISTENTE = 'La suscripción no existe en esta empresa.';
export const MENSAJE_SALDO_ABIERTA =
  'Solo se registran saldos de una suscripción cerrada. Reemplázala o termínala primero.';
export const MENSAJE_SALDO_INVALIDO = 'Revisa el saldo, el monto y el motivo.';
export const MENSAJE_SALDO_CLAVE_EN_USO =
  'La clave de idempotencia ya se usó con otro saldo. Genera una nueva.';
export const MENSAJE_SALDO_ANULADO = 'El saldo está anulado y no se puede liquidar.';
export const MENSAJE_SALDO_INEXISTENTE = 'El saldo no existe en esta empresa.';

type RechazoContratacion = 'plan_inexistente' | 'fecha_invalida' | 'precio_cambiado';

function rechazarContratacion(resultado: RechazoContratacion): never {
  switch (resultado) {
    case 'plan_inexistente':
      throw new BadRequestException(MENSAJE_PLAN_INEXISTENTE);
    case 'fecha_invalida':
      throw new BadRequestException(MENSAJE_CONTRATACION_FUTURA);
    case 'precio_cambiado':
      throw new ConflictException(MENSAJE_PRECIO_CAMBIADO);
  }
}

function exigirId(id: number, mensaje: string): void {
  if (id < 1 || id > ENTERO_MAXIMO) {
    throw new NotFoundException(mensaje);
  }
}

function seAnulo(resultado: ResultadoAnular | null, inexistente: string): boolean {
  switch (resultado) {
    case 'anulado':
    case 'ya_anulado':
      return resultado === 'anulado';
    case 'invalido':
      throw new BadRequestException(MENSAJE_MOTIVO_SUSCRIPCION);
    case 'inexistente':
      throw new NotFoundException(inexistente);
    default:
      throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
  }
}

@Injectable()
export class SuscripcionesPlataformaService {
  constructor(
    private readonly repositorio: SuscripcionesPlataformaRepository,
    private readonly empresas: EmpresasPlataformaService,
    private readonly correo: CorreoCobrosService,
  ) {}

  async historial(empresaId: number): Promise<SuscripcionHistorial[]> {
    await this.empresas.obtener(empresaId);
    const repositorio = this.repositorio;
    return disponible(function () {
      return repositorio.historial(empresaId);
    });
  }

  async registrar(
    sesion: SesionPlataformaActual,
    empresaId: number,
    datos: SolicitudRegistrarSuscripcion,
  ): Promise<ResultadoSuscripcionEmpresa> {
    exigirId(empresaId, MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
    await this.correo.exigirProbado();
    const repositorio = this.repositorio;
    const resultado = await disponible(function () {
      return repositorio.registrar(
        hashDeIdentificadorSesion(sesion.identificador),
        empresaId,
        datos,
      );
    });
    switch (resultado) {
      case 'registrada':
      case 'sin_cambios':
        return { id: empresaId, planId: datos.planId, registrada: resultado === 'registrada' };
      case 'con_suscripcion':
        throw new ConflictException(MENSAJE_EMPRESA_CON_SUSCRIPCION);
      case 'interna':
        throw new ConflictException(MENSAJE_EMPRESA_NO_FACTURABLE);
      case 'inexistente':
        throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
      case null:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
      default:
        return rechazarContratacion(resultado);
    }
  }

  async reemplazar(
    sesion: SesionPlataformaActual,
    empresaId: number,
    datos: SolicitudReemplazarSuscripcion,
  ): Promise<ResultadoReemplazoSuscripcion> {
    exigirId(empresaId, MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
    await this.correo.exigirProbado();
    const repositorio = this.repositorio;
    const resultado = await disponible(function () {
      return repositorio.reemplazar(hashDeIdentificadorSesion(sesion.identificador), empresaId, {
        ...datos,
        motivo: datos.motivo.normalize('NFC').trim(),
      });
    });
    switch (resultado) {
      case 'reemplazada':
        return { id: empresaId, planId: datos.planId };
      case 'sin_suscripcion':
        throw new ConflictException(MENSAJE_EMPRESA_SIN_SUSCRIPCION);
      case 'suscripcion_cambiada':
        throw new ConflictException(MENSAJE_SUSCRIPCION_CAMBIADA);
      case 'invalido':
        throw new BadRequestException(MENSAJE_MOTIVO_SUSCRIPCION);
      case 'inexistente':
        throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
      case null:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
      default:
        return rechazarContratacion(resultado);
    }
  }

  async terminar(
    sesion: SesionPlataformaActual,
    empresaId: number,
    datos: SolicitudTerminarSuscripcion,
  ): Promise<ResultadoTerminacionSuscripcion> {
    exigirId(empresaId, MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
    const repositorio = this.repositorio;
    const terminacion = await disponible(function () {
      return repositorio.terminar(hashDeIdentificadorSesion(sesion.identificador), empresaId, {
        ...datos,
        motivo: datos.motivo.normalize('NFC').trim(),
      });
    });
    switch (terminacion?.resultado) {
      case 'terminada':
      case 'programada':
        return {
          id: empresaId,
          suscripcionId: datos.suscripcionId,
          cierraEl: terminacion.cierraEl as string,
          cerrada: terminacion.resultado === 'terminada',
        };
      case 'en_terminacion':
        throw new ConflictException(MENSAJE_EN_TERMINACION);
      case 'sin_suscripcion':
        throw new ConflictException(MENSAJE_EMPRESA_SIN_SUSCRIPCION);
      case 'suscripcion_cambiada':
        throw new ConflictException(MENSAJE_SUSCRIPCION_CAMBIADA);
      case 'invalido':
        throw new BadRequestException(MENSAJE_MOTIVO_SUSCRIPCION);
      case 'inexistente':
        throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  async anularTerminacion(
    sesion: SesionPlataformaActual,
    empresaId: number,
    datos: SolicitudTerminarSuscripcion,
  ): Promise<ResultadoAnulacionTerminacion> {
    exigirId(empresaId, MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
    const repositorio = this.repositorio;
    const resultado = await disponible(function () {
      return repositorio.anularTerminacion(
        hashDeIdentificadorSesion(sesion.identificador),
        empresaId,
        { ...datos, motivo: datos.motivo.normalize('NFC').trim() },
      );
    });
    switch (resultado) {
      case 'anulada':
        return { id: empresaId, suscripcionId: datos.suscripcionId };
      case 'sin_terminacion':
        throw new ConflictException(MENSAJE_SIN_TERMINACION);
      case 'sin_suscripcion':
        throw new ConflictException(MENSAJE_EMPRESA_SIN_SUSCRIPCION);
      case 'suscripcion_cambiada':
        throw new ConflictException(MENSAJE_SUSCRIPCION_CAMBIADA);
      case 'invalido':
        throw new BadRequestException(MENSAJE_MOTIVO_SUSCRIPCION);
      case 'inexistente':
        throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  async registrarSaldo(
    sesion: SesionPlataformaActual,
    empresaId: number,
    suscripcionId: number,
    datos: SolicitudRegistrarSaldo,
  ): Promise<ResultadoSaldoSuscripcion> {
    exigirId(empresaId, MENSAJE_SUSCRIPCION_INEXISTENTE);
    exigirId(suscripcionId, MENSAJE_SUSCRIPCION_INEXISTENTE);
    const repositorio = this.repositorio;
    const registrado = await disponible(function () {
      return repositorio.registrarSaldo(
        hashDeIdentificadorSesion(sesion.identificador),
        empresaId,
        suscripcionId,
        { ...datos, motivo: datos.motivo.normalize('NFC').trim() },
      );
    });
    switch (registrado?.resultado) {
      case 'registrado':
      case 'repetido':
        return {
          id: registrado.saldo as number,
          repetido: registrado.resultado === 'repetido',
        };
      case 'clave_en_uso':
        throw new ConflictException(MENSAJE_SALDO_CLAVE_EN_USO);
      case 'abierta':
        throw new ConflictException(MENSAJE_SALDO_ABIERTA);
      case 'invalido':
        throw new BadRequestException(MENSAJE_SALDO_INVALIDO);
      case 'inexistente':
        throw new NotFoundException(MENSAJE_SUSCRIPCION_INEXISTENTE);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  async anularSaldo(
    sesion: SesionPlataformaActual,
    empresaId: number,
    saldoId: number,
    datos: SolicitudAnularSaldo,
  ): Promise<ResultadoAnulacionSaldo> {
    exigirId(empresaId, MENSAJE_SALDO_INEXISTENTE);
    exigirId(saldoId, MENSAJE_SALDO_INEXISTENTE);
    const repositorio = this.repositorio;
    const resultado = await disponible(function () {
      return repositorio.anularSaldo(
        hashDeIdentificadorSesion(sesion.identificador),
        empresaId,
        saldoId,
        datos.motivo.normalize('NFC').trim(),
      );
    });
    return { id: saldoId, anulado: seAnulo(resultado, MENSAJE_SALDO_INEXISTENTE) };
  }

  async liquidarSaldo(
    sesion: SesionPlataformaActual,
    empresaId: number,
    saldoId: number,
    datos: SolicitudLiquidarSaldo,
  ): Promise<ResultadoLiquidacionSaldo> {
    exigirId(empresaId, MENSAJE_SALDO_INEXISTENTE);
    exigirId(saldoId, MENSAJE_SALDO_INEXISTENTE);
    const repositorio = this.repositorio;
    const resultado = await disponible(function () {
      return repositorio.liquidarSaldo(
        hashDeIdentificadorSesion(sesion.identificador),
        empresaId,
        saldoId,
        datos.motivo.normalize('NFC').trim(),
      );
    });
    switch (resultado) {
      case 'liquidado':
      case 'ya_liquidado':
        return { id: saldoId, liquidado: resultado === 'liquidado' };
      case 'anulado':
        throw new ConflictException(MENSAJE_SALDO_ANULADO);
      case 'invalido':
        throw new BadRequestException(MENSAJE_MOTIVO_SUSCRIPCION);
      case 'inexistente':
        throw new NotFoundException(MENSAJE_SALDO_INEXISTENTE);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  async periodoPorCobrar(empresaId: number, fechaPago: string): Promise<PeriodoPorCobrar> {
    await this.empresas.obtener(empresaId);
    const repositorio = this.repositorio;
    const periodo = await disponible(function () {
      return repositorio.periodoPorCobrar(empresaId, fechaPago);
    });
    if (!periodo) {
      throw new ConflictException(MENSAJE_EMPRESA_SIN_SUSCRIPCION);
    }
    return periodo;
  }

  async registrarCobro(
    sesion: SesionPlataformaActual,
    empresaId: number,
    datos: SolicitudRegistrarCobro,
  ): Promise<ResultadoCobroSuscripcion> {
    exigirId(empresaId, MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
    await this.correo.exigirProbado();
    const repositorio = this.repositorio;
    const registrado = await disponible(function () {
      return repositorio.registrarCobro(
        hashDeIdentificadorSesion(sesion.identificador),
        empresaId,
        { ...datos, referencia: datos.referencia.normalize('NFC').trim() },
      );
    });
    switch (registrado?.resultado) {
      case 'registrado':
      case 'repetido':
        return {
          id: registrado.cobro as number,
          repetido: registrado.resultado === 'repetido',
          empresaReactivada: registrado.reactivada,
        };
      case 'clave_en_uso':
        throw new ConflictException(MENSAJE_COBRO_CLAVE_EN_USO);
      case 'sin_suscripcion':
        throw new ConflictException(MENSAJE_EMPRESA_SIN_SUSCRIPCION);
      case 'suscripcion_cambiada':
        throw new ConflictException(MENSAJE_SUSCRIPCION_CAMBIADA);
      case 'periodo':
        throw new ConflictException(MENSAJE_COBRO_PERIODO);
      case 'monto':
        throw new BadRequestException(MENSAJE_COBRO_PARCIAL);
      case 'fecha_invalida':
        throw new BadRequestException(MENSAJE_COBRO_FUTURO);
      case 'invalido':
        throw new BadRequestException(MENSAJE_COBRO_INVALIDO);
      case 'inexistente':
        throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  async anularCobro(
    sesion: SesionPlataformaActual,
    empresaId: number,
    cobroId: number,
    datos: SolicitudAnularCobro,
  ): Promise<ResultadoAnulacionCobro> {
    exigirId(empresaId, MENSAJE_COBRO_INEXISTENTE);
    exigirId(cobroId, MENSAJE_COBRO_INEXISTENTE);
    const repositorio = this.repositorio;
    const anulacion = await disponible(function () {
      return repositorio.anularCobro(
        hashDeIdentificadorSesion(sesion.identificador),
        empresaId,
        cobroId,
        datos.motivo.normalize('NFC').trim(),
      );
    });
    return {
      id: cobroId,
      anulado: seAnulo(anulacion?.resultado ?? null, MENSAJE_COBRO_INEXISTENTE),
      empresaSuspendida: anulacion?.suspendida ?? false,
    };
  }
}
