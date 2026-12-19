import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { DetalleDevolucion, EstadoDevolucion } from '@almacenity/tipos';
import {
  ALMACENAMIENTO_ARCHIVOS,
  type AlmacenamientoArchivos,
} from '../../comun/almacenamiento/almacenamiento-archivos';
import {
  analizarClave,
  claveDeEmpresa,
  esClaveDe,
} from '../../comun/almacenamiento/claves-archivos';
import { FotosPrivadas } from '../../comun/almacenamiento/fotos-privadas';
import { EMPRESA_INICIAL_ID, empresaExigida } from '../../comun/contexto/contexto-peticion';
import { ProcesadorImagenes } from '../../comun/imagenes/procesador-imagenes';
import { MAXIMO_FOTOS_POR_PRODUCTO } from '../../inventario/fotos-producto.service';
import { VentasRepository } from '../ventas.repository';
import { DevolucionesRepository, type FilaDetalleDevolucion } from './devoluciones.repository';
import { aDetalleDevolucion, MENSAJE_DEVOLUCION_INEXISTENTE } from './devoluciones.service';

export const MAXIMO_FOTOS_POR_DEVOLUCION = MAXIMO_FOTOS_POR_PRODUCTO;
export const MENSAJE_FOTO_AUSENTE = 'Debes adjuntar una foto en el campo "foto"';
export const MENSAJE_MAXIMO_FOTOS_DEVOLUCION = `Una devolución puede tener como máximo ${MAXIMO_FOTOS_POR_DEVOLUCION} fotos`;
const MAXIMO_ID = 2147483647;
const TIPO_WEBP = 'image/webp';

export const MENSAJE_FOTO_AJENA = 'La foto no existe en esta devolución';

export function mensajeFotoResuelta(estado: EstadoDevolucion): string {
  return `Solo se pueden agregar fotos a devoluciones pendientes; esta ya fue ${estado}`;
}

export function mensajeEliminarFotoResuelta(estado: EstadoDevolucion): string {
  return `Solo se pueden eliminar fotos de devoluciones pendientes; esta ya fue ${estado}`;
}

function esArchivoPropio(clave: string | null, devolucionId: number): clave is string {
  if (clave === null) {
    return false;
  }
  const analizada = analizarClave(clave);
  const empresaId = empresaExigida();
  if (analizada?.empresaId === null) {
    return (
      empresaId === EMPRESA_INICIAL_ID &&
      analizada.tipo === 'devoluciones' &&
      analizada.propietarioId === devolucionId
    );
  }
  return esClaveDe(analizada, empresaId, 'devoluciones', devolucionId);
}

function validarEstado(estado: EstadoDevolucion, fotos: number): void {
  if (estado !== 'pendiente') {
    throw new ConflictException(mensajeFotoResuelta(estado));
  }
  if (fotos >= MAXIMO_FOTOS_POR_DEVOLUCION) {
    throw new BadRequestException(MENSAJE_MAXIMO_FOTOS_DEVOLUCION);
  }
}

@Injectable()
export class FotosDevolucionService {
  constructor(
    private readonly repositorio: DevolucionesRepository,
    private readonly pedidos: VentasRepository,
    private readonly procesador: ProcesadorImagenes,
    private readonly fotosPrivadas: FotosPrivadas,
    @Inject(ALMACENAMIENTO_ARCHIVOS) private readonly almacenamiento: AlmacenamientoArchivos,
  ) {}

  async eliminarFoto(id: number, fotoId: number): Promise<DetalleDevolucion> {
    if (id < 1 || id > MAXIMO_ID) {
      throw new NotFoundException(MENSAJE_DEVOLUCION_INEXISTENTE);
    }
    const previa = await this.repositorio.buscarParaFotos(id);
    if (!previa) {
      throw new NotFoundException(MENSAJE_DEVOLUCION_INEXISTENTE);
    }
    const repositorio = this.repositorio;
    const pedidos = this.pedidos;
    const fotosPrivadas = this.fotosPrivadas;
    const resultado = await pedidos.enTransaccion(async function (tx) {
      await pedidos.bloquearPedido(tx, previa.numeroPedido);
      const devolucion = await repositorio.bloquear(tx, id);
      if (!devolucion) {
        throw new NotFoundException(MENSAJE_DEVOLUCION_INEXISTENTE);
      }
      if (devolucion.estado !== 'pendiente') {
        throw new ConflictException(mensajeEliminarFotoResuelta(devolucion.estado));
      }
      const foto = fotoId <= MAXIMO_ID ? await repositorio.buscarFoto(tx, id, fotoId) : null;
      if (!foto) {
        throw new NotFoundException(MENSAJE_FOTO_AJENA);
      }
      await repositorio.eliminarFoto(tx, foto.id);
      return {
        url: foto.url,
        detalle: aDetalleDevolucion(
          (await repositorio.buscar(id, tx)) as FilaDetalleDevolucion,
          fotosPrivadas,
        ),
      };
    });
    const clave = this.almacenamiento.claveDesdeUrl(resultado.url);
    if (esArchivoPropio(clave, id)) {
      await Promise.allSettled([this.almacenamiento.eliminar(clave)]);
    }
    return resultado.detalle;
  }

  async subirFoto(id: number, contenido: Buffer | undefined): Promise<DetalleDevolucion> {
    if (!contenido) {
      throw new BadRequestException(MENSAJE_FOTO_AUSENTE);
    }
    const previa = id >= 1 && id <= MAXIMO_ID ? await this.repositorio.buscarParaFotos(id) : null;
    if (!previa) {
      throw new NotFoundException(MENSAJE_DEVOLUCION_INEXISTENTE);
    }
    validarEstado(previa.estado, previa.fotos);

    const procesada = await this.procesador.procesar(contenido);
    const clave = claveDeEmpresa(empresaExigida(), 'devoluciones', id, `${randomUUID()}.webp`);
    const repositorio = this.repositorio;
    const pedidos = this.pedidos;
    const fotosPrivadas = this.fotosPrivadas;
    try {
      const url = await this.almacenamiento.guardar(clave, procesada.imagen, TIPO_WEBP);
      return await pedidos.enTransaccion(async function (tx) {
        await pedidos.bloquearPedido(tx, previa.numeroPedido);
        const devolucion = await repositorio.bloquear(tx, id);
        if (!devolucion) {
          throw new NotFoundException(MENSAJE_DEVOLUCION_INEXISTENTE);
        }
        validarEstado(devolucion.estado, await repositorio.contarFotos(tx, id));
        await repositorio.crearFoto(tx, id, url, procesada.imagen.length);
        return aDetalleDevolucion(
          (await repositorio.buscar(id, tx)) as FilaDetalleDevolucion,
          fotosPrivadas,
        );
      });
    } catch (error) {
      await Promise.allSettled([this.almacenamiento.eliminar(clave)]);
      throw error;
    }
  }
}
