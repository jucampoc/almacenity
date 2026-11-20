import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  calcularPermisosEfectivos,
  type DetalleExcepcionPago,
  type ExcepcionPago,
  type FiltroExcepcionesPago,
  type MedioPago,
  type PaginaExcepcionesPago,
  type PersonaExcepcion,
  type SolicitudAccionExcepcionPago,
} from '@almacenity/tipos';
import { restriccionUnica, violaRestriccionUnica } from '../../comun/prisma/restriccion-unica';
import type { CustodiaExcepcionPago, TipoEventoExcepcionPago } from '../../generated/prisma/client';
import type { Transaccion } from '../../inventario/movimientos/movimientos.repository';
import {
  ExcepcionesRepository,
  type CambioExcepcion,
  type EventoExistente,
  type FilaDetalleExcepcion,
  type FilaExcepcion,
} from './excepciones.repository';
import { accionesDisponibles, estadoDelPago } from './reglas-excepciones';

export const POR_PAGINA_EXCEPCIONES = 20;
export const TOLERANCIA_FECHA_FUTURA_MS = 60_000;
export const MENSAJE_EXCEPCION_INEXISTENTE = 'La excepción de pago no existe';
export const MENSAJE_VERSION_EXCEPCION =
  'La excepción cambió mientras la revisabas; vuelve a cargarla';
export const MENSAJE_ACCION_NO_DISPONIBLE =
  'Esta acción no está disponible para la excepción en su estado actual';
export const MENSAJE_CLAVE_EXCEPCION_REUTILIZADA =
  'La clave de idempotencia ya se usó en otra acción con datos distintos';
export const MENSAJE_FECHA_FUTURA = 'La fecha del hecho no puede ser futura';
export const MENSAJE_FECHA_ANTERIOR = 'La fecha del hecho no puede ser anterior a la anulación';
export const MENSAJE_CUSTODIA_OBLIGATORIA = 'Indica dónde está el dinero: banco o persona';
export const MENSAJE_CUSTODIO_OBLIGATORIO = 'Indica la persona que tiene el dinero';
export const MENSAJE_TRANSFERENCIA_EN_BANCO = 'Una transferencia recibida queda en el banco';
export const MENSAJE_PERSONA_INVALIDA = 'La persona indicada no existe o no está activa';
export const MENSAJE_ENTREGA_OBLIGATORIA = 'Indica quién entrega y quién recibe el dinero';
export const MENSAJE_ENTREGA_NO_CUSTODIO = 'Quien entrega el dinero debe ser quien lo tiene ahora';
export const MENSAJE_RECEPTOR_IGUAL =
  'Quien recibe el dinero debe ser distinto de quien lo entrega';
export const MENSAJE_RECEPTOR_NO_ELEGIBLE =
  'Quien recibe el dinero debe tener permiso para resolver pagos anulados o registrar cuadres';
export const MENSAJE_DEVOLUCION_OBLIGATORIA =
  'Indica el medio de la devolución y quién entregó el dinero';

const PERMISOS_RECEPTOR = ['pagos.resolver_anulados', 'cuadres.registrar'];

interface EventoEsperado {
  excepcionId: number;
  tipo: TipoEventoExcepcionPago;
  registradoPorId: number;
  entregadoPorId: number | null;
  recibidoPorId: number | null;
  custodiaResultante: CustodiaExcepcionPago | null;
  custodioResultanteId: number | null;
  nota: string;
  referencia: string | null;
  fechaHecho: Date;
  medioSalida: MedioPago | null;
}

export interface ResultadoAccionExcepcion {
  respuesta: DetalleExcepcionPago;
  creado: boolean;
}

function persona(fila: { id: number; nombre: string } | null): PersonaExcepcion | null {
  return fila ? { id: fila.id, nombre: fila.nombre } : null;
}

function accionesDeFila(fila: FilaExcepcion) {
  return accionesDisponibles({
    estado: fila.estado,
    custodia: fila.custodia,
    custodioId: fila.custodioId,
    cantidadEventos: fila._count.eventos,
    pago: {
      medio: fila.pago.medio,
      confirmado: fila.pago.confirmado,
      cuadreId: fila.pago.cuadreId,
      recibidoPorId: fila.pago.recibidoPorId,
    },
  });
}

export function aExcepcionPago(fila: FilaExcepcion): ExcepcionPago {
  return {
    id: fila.id,
    version: fila.version,
    estado: fila.estado,
    custodia: fila.custodia,
    custodio: persona(fila.custodio),
    resultado: fila.resultado,
    abiertaEn: fila.abiertaEn.toISOString(),
    abiertaPor: persona(fila.abiertaPor),
    cargaInicial: fila.cargaInicial,
    cerradaEn: fila.cerradaEn ? fila.cerradaEn.toISOString() : null,
    cerradaPor: persona(fila.cerradaPor),
    pago: {
      id: fila.pago.id,
      monto: fila.pago.monto.toNumber(),
      medio: fila.pago.medio,
      fecha: fila.pago.fecha.toISOString(),
      recibidoPor: { id: fila.pago.recibidoPor.id, nombre: fila.pago.recibidoPor.nombre },
      estado: estadoDelPago(fila.pago),
    },
    factura: { numero: fila.factura.numero },
    pedido: { numero: fila.factura.pedido.numero },
    cliente: { nombre: fila.factura.pedido.cliente.nombre },
    accionesDisponibles: accionesDeFila(fila),
  };
}

export function aDetalleExcepcionPago(fila: FilaDetalleExcepcion): DetalleExcepcionPago {
  return {
    ...aExcepcionPago(fila),
    eventos: fila.eventos.map(function (evento) {
      return {
        id: evento.id,
        tipo: evento.tipo,
        registradoPor: persona(evento.registradoPor),
        entregadoPor: persona(evento.entregadoPor),
        recibidoPor: persona(evento.recibidoPor),
        custodiaResultante: evento.custodiaResultante,
        custodioResultante: persona(evento.custodioResultante),
        nota: evento.nota,
        referencia: evento.referencia,
        fechaHecho: evento.fechaHecho.toISOString(),
        registradoEn: evento.creadoEn.toISOString(),
      };
    }),
    reembolso: fila.reembolso
      ? {
          id: fila.reembolso.id,
          monto: fila.reembolso.monto.toNumber(),
          medioSalida: fila.reembolso.medioSalida,
          entregadoPor: {
            id: fila.reembolso.entregadoPor.id,
            nombre: fila.reembolso.entregadoPor.nombre,
          },
          registradoPor: {
            id: fila.reembolso.registradoPor.id,
            nombre: fila.reembolso.registradoPor.nombre,
          },
          fechaDevolucion: fila.reembolso.fechaDevolucion.toISOString(),
          referencia: fila.reembolso.referencia,
          registradoEn: fila.reembolso.creadoEn.toISOString(),
        }
      : null,
  };
}

function texto(valor: string | null | undefined): string | null {
  const limpio = (valor ?? '').trim();
  return limpio === '' ? null : limpio;
}

export function eventoEsperado(
  excepcionId: number,
  solicitud: SolicitudAccionExcepcionPago,
  usuarioId: number,
): EventoEsperado {
  const base: EventoEsperado = {
    excepcionId,
    tipo: 'abierta',
    registradoPorId: usuarioId,
    entregadoPorId: null,
    recibidoPorId: null,
    custodiaResultante: null,
    custodioResultanteId: null,
    nota: solicitud.nota.trim(),
    referencia: texto(solicitud.referencia),
    fechaHecho: new Date(solicitud.fechaHecho),
    medioSalida: null,
  };
  switch (solicitud.accion) {
    case 'verificar_recepcion':
      if (!solicitud.custodia) {
        throw new BadRequestException([MENSAJE_CUSTODIA_OBLIGATORIA]);
      }
      if (solicitud.custodia === 'persona' && solicitud.custodioId === undefined) {
        throw new BadRequestException([MENSAJE_CUSTODIO_OBLIGATORIO]);
      }
      return {
        ...base,
        tipo: 'recepcion_verificada',
        custodiaResultante: solicitud.custodia,
        custodioResultanteId:
          solicitud.custodia === 'persona' ? (solicitud.custodioId as number) : null,
      };
    case 'marcar_no_recibida':
      return { ...base, tipo: 'no_recibida' };
    case 'registrado_por_error':
      return { ...base, tipo: 'registrado_por_error' };
    case 'entregar_a_bodega':
      if (solicitud.entregadoPorId === undefined || solicitud.recibidoPorId === undefined) {
        throw new BadRequestException([MENSAJE_ENTREGA_OBLIGATORIA]);
      }
      return {
        ...base,
        tipo: 'entregado_a_bodega',
        entregadoPorId: solicitud.entregadoPorId,
        recibidoPorId: solicitud.recibidoPorId,
        custodiaResultante: 'persona',
        custodioResultanteId: solicitud.recibidoPorId,
      };
    case 'devolver_al_cliente':
      if (!solicitud.medioSalida || solicitud.entregadoPorId === undefined) {
        throw new BadRequestException([MENSAJE_DEVOLUCION_OBLIGATORIA]);
      }
      return {
        ...base,
        tipo: 'devuelta',
        entregadoPorId: solicitud.entregadoPorId,
        medioSalida: solicitud.medioSalida,
      };
  }
}

export function coincideConEvento(existente: EventoExistente, esperado: EventoEsperado): boolean {
  return (
    existente.excepcionId === esperado.excepcionId &&
    existente.tipo === esperado.tipo &&
    existente.registradoPorId === esperado.registradoPorId &&
    existente.entregadoPorId === esperado.entregadoPorId &&
    existente.recibidoPorId === esperado.recibidoPorId &&
    existente.custodiaResultante === esperado.custodiaResultante &&
    existente.custodioResultanteId === esperado.custodioResultanteId &&
    existente.nota === esperado.nota &&
    existente.referencia === esperado.referencia &&
    existente.fechaHecho.getTime() === esperado.fechaHecho.getTime() &&
    (existente.reembolso?.medioSalida ?? null) === esperado.medioSalida
  );
}

export function validarFechaHecho(fecha: Date, abiertaEn: Date, ahora: Date): void {
  if (fecha.getTime() > ahora.getTime() + TOLERANCIA_FECHA_FUTURA_MS) {
    throw new BadRequestException([MENSAJE_FECHA_FUTURA]);
  }
  if (fecha.getTime() < abiertaEn.getTime()) {
    throw new BadRequestException([MENSAJE_FECHA_ANTERIOR]);
  }
}

@Injectable()
export class ExcepcionesService {
  constructor(private readonly repositorio: ExcepcionesRepository) {}

  async listar(filtro: FiltroExcepcionesPago): Promise<PaginaExcepcionesPago> {
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_EXCEPCIONES;
    const [filas, total] = await this.repositorio.listar({
      where: {
        estado: filtro.estado,
        custodia: filtro.custodia,
        ...(filtro.medio ? { pago: { medio: filtro.medio } } : {}),
      },
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    return {
      excepciones: filas.map(aExcepcionPago),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }

  async obtener(id: number): Promise<DetalleExcepcionPago> {
    const fila = await this.repositorio.buscarDetalle(id);
    if (!fila) {
      throw new NotFoundException(MENSAJE_EXCEPCION_INEXISTENTE);
    }
    return aDetalleExcepcionPago(fila);
  }

  async ejecutarAccion(
    id: number,
    solicitud: SolicitudAccionExcepcionPago,
    usuarioId: number,
  ): Promise<ResultadoAccionExcepcion> {
    const repositorio = this.repositorio;
    const esperado = eventoEsperado(id, solicitud, usuarioId);
    const resolverReintento = this.resolverReintento.bind(this);
    const validarYPlanificar = this.validarYPlanificar.bind(this);
    try {
      return await repositorio.enTransaccion(async function (tx) {
        await repositorio.bloquearClave(tx, solicitud.claveIdempotencia);
        const existente = await repositorio.buscarEventoPorClave(solicitud.claveIdempotencia, tx);
        if (existente) {
          return resolverReintento(existente, esperado, tx);
        }
        if (!(await repositorio.bloquearExcepcion(tx, id))) {
          throw new NotFoundException(MENSAJE_EXCEPCION_INEXISTENTE);
        }
        const actual = (await repositorio.buscarDetalle(id, tx)) as FilaDetalleExcepcion;
        if (actual.version !== solicitud.versionEsperada) {
          throw new ConflictException({
            statusCode: 409,
            message: MENSAJE_VERSION_EXCEPCION,
            error: 'Conflict',
            version: actual.version,
          });
        }
        if (!accionesDeFila(actual).includes(solicitud.accion)) {
          throw new ConflictException(MENSAJE_ACCION_NO_DISPONIBLE);
        }
        validarFechaHecho(esperado.fechaHecho, actual.abiertaEn, new Date());
        const cambio = await validarYPlanificar(tx, actual, esperado);
        const evento = await repositorio.crearEvento(tx, {
          excepcionId: id,
          tipo: esperado.tipo,
          registradoPorId: usuarioId,
          entregadoPorId: esperado.entregadoPorId,
          recibidoPorId: esperado.recibidoPorId,
          custodiaResultante: esperado.custodiaResultante,
          custodioResultanteId: esperado.custodioResultanteId,
          nota: esperado.nota,
          referencia: esperado.referencia,
          fechaHecho: esperado.fechaHecho,
          claveIdempotencia: solicitud.claveIdempotencia,
        });
        if (esperado.tipo === 'devuelta') {
          await repositorio.crearReembolso(tx, {
            pagoId: actual.pago.id,
            excepcionId: id,
            eventoId: evento.id,
            monto: actual.pago.monto,
            medioSalida: esperado.medioSalida as MedioPago,
            entregadoPorId: esperado.entregadoPorId as number,
            registradoPorId: usuarioId,
            fechaDevolucion: esperado.fechaHecho,
            referencia: esperado.referencia,
          });
        }
        await repositorio.actualizarExcepcion(tx, id, cambio);
        return {
          respuesta: aDetalleExcepcionPago(
            (await repositorio.buscarDetalle(id, tx)) as FilaDetalleExcepcion,
          ),
          creado: true,
        };
      });
    } catch (error) {
      if (
        !violaRestriccionUnica(
          restriccionUnica(error),
          'excepciones_pago_eventos',
          'clave_idempotencia',
        )
      ) {
        throw error;
      }
      const existente = await repositorio.buscarEventoPorClave(solicitud.claveIdempotencia);
      if (!existente) {
        throw error;
      }
      return resolverReintento(existente, esperado);
    }
  }

  async resolverReintento(
    existente: EventoExistente,
    esperado: EventoEsperado,
    tx?: Transaccion,
  ): Promise<ResultadoAccionExcepcion> {
    if (!coincideConEvento(existente, esperado)) {
      throw new ConflictException(MENSAJE_CLAVE_EXCEPCION_REUTILIZADA);
    }
    const fila = await this.repositorio.buscarDetalle(existente.excepcionId, tx);
    return { respuesta: aDetalleExcepcionPago(fila as FilaDetalleExcepcion), creado: false };
  }

  private async personaActiva(tx: Transaccion, id: number) {
    const usuario = await this.repositorio.buscarUsuario(tx, id);
    if (!usuario || !usuario.activo) {
      throw new ConflictException(MENSAJE_PERSONA_INVALIDA);
    }
    return usuario;
  }

  async validarYPlanificar(
    tx: Transaccion,
    actual: FilaDetalleExcepcion,
    esperado: EventoEsperado,
  ): Promise<CambioExcepcion> {
    const sinCambio = { custodia: actual.custodia, custodioId: actual.custodioId };
    const cierre = function (resultado: 'no_recibida' | 'registrado_por_error' | 'devuelta') {
      return { resultado, cerradaPorId: esperado.registradoPorId, cerradaEn: new Date() };
    };
    switch (esperado.tipo) {
      case 'recepcion_verificada':
        if (actual.pago.medio === 'transferencia' && esperado.custodiaResultante !== 'banco') {
          throw new ConflictException(MENSAJE_TRANSFERENCIA_EN_BANCO);
        }
        if (esperado.custodioResultanteId !== null) {
          await this.personaActiva(tx, esperado.custodioResultanteId);
        }
        return {
          custodia: esperado.custodiaResultante as CustodiaExcepcionPago,
          custodioId: esperado.custodioResultanteId,
          cierre: null,
        };
      case 'no_recibida':
        return { ...sinCambio, cierre: cierre('no_recibida') };
      case 'registrado_por_error':
        return { ...sinCambio, cierre: cierre('registrado_por_error') };
      case 'entregado_a_bodega': {
        if (esperado.entregadoPorId !== actual.custodioId) {
          throw new ConflictException(MENSAJE_ENTREGA_NO_CUSTODIO);
        }
        if (esperado.recibidoPorId === esperado.entregadoPorId) {
          throw new ConflictException(MENSAJE_RECEPTOR_IGUAL);
        }
        const receptor = await this.personaActiva(tx, esperado.recibidoPorId as number);
        const efectivos = calcularPermisosEfectivos(receptor.rol, receptor.permisos);
        if (
          !PERMISOS_RECEPTOR.some(function (permiso) {
            return (efectivos as string[]).includes(permiso);
          })
        ) {
          throw new ConflictException(MENSAJE_RECEPTOR_NO_ELEGIBLE);
        }
        return { custodia: 'persona', custodioId: esperado.recibidoPorId, cierre: null };
      }
      case 'devuelta':
        if (actual.custodia === 'persona' && esperado.entregadoPorId !== actual.custodioId) {
          throw new ConflictException(MENSAJE_ENTREGA_NO_CUSTODIO);
        }
        await this.personaActiva(tx, esperado.entregadoPorId as number);
        return { ...sinCambio, cierre: cierre('devuelta') };
      default:
        throw new ConflictException(MENSAJE_ACCION_NO_DISPONIBLE);
    }
  }
}
