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

export function mensajeFotoResuelta(estado: EstadoDevolucion): string {
  return `Solo se pueden agregar fotos a devoluciones pendientes; esta ya fue ${estado}`;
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
    @Inject(ALMACENAMIENTO_ARCHIVOS) private readonly almacenamiento: AlmacenamientoArchivos,
  ) {}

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
    const clave = `devoluciones/${id}/${randomUUID()}.webp`;
    const repositorio = this.repositorio;
    const pedidos = this.pedidos;
    try {
      const url = await this.almacenamiento.guardar(clave, procesada.imagen, TIPO_WEBP);
      return await pedidos.enTransaccion(async function (tx) {
        await pedidos.bloquearPedido(tx, previa.numeroPedido);
        const devolucion = await repositorio.bloquear(tx, id);
        if (!devolucion) {
          throw new NotFoundException(MENSAJE_DEVOLUCION_INEXISTENTE);
        }
        validarEstado(devolucion.estado, await repositorio.contarFotos(tx, id));
        await repositorio.crearFoto(tx, id, url);
        return aDetalleDevolucion((await repositorio.buscar(id, tx)) as FilaDetalleDevolucion);
      });
    } catch (error) {
      await Promise.allSettled([this.almacenamiento.eliminar(clave)]);
      throw error;
    }
  }
}
