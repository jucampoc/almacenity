import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  ClienteResumen,
  ErrorClienteRepetido,
  FiltroClientes,
  PaginaClientes,
  SolicitudActualizarCliente,
  SolicitudCrearCliente,
} from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { digitosDe } from '../../seguridad/seguridad.service';
import type { Transaccion } from '../../inventario/movimientos/movimientos.repository';
import { ClientesRepository, type ClienteSeleccionado } from './clientes.repository';

export const POR_PAGINA_CLIENTES = 20;
export const MENSAJE_CLIENTE_INEXISTENTE = 'El cliente no existe';
export const MENSAJE_REACTIVAR_SOLO_ADMINISTRADOR =
  'Solo el Administrador de la empresa puede reactivar perfiles de clientes';
export const MENSAJE_CLIENTE_REPETIDO = 'Ya existe un cliente con ese teléfono';
export const MENSAJE_TELEFONO_NO_DISPONIBLE =
  'Este teléfono no se puede registrar para un cliente. Usa otro número.';

export const ORDEN_NATURAL = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
const PATRON_TELEFONO = /^[\d\s()+.-]+$/;

export class ClienteRepetidoException extends ConflictException {
  constructor(readonly cliente: ClienteResumen) {
    const cuerpo: ErrorClienteRepetido = {
      statusCode: 409,
      message: MENSAJE_CLIENTE_REPETIDO,
      error: 'Conflict',
      cliente,
    };
    super(cuerpo);
  }
}

export function aClienteResumen(cliente: ClienteSeleccionado): ClienteResumen {
  return {
    id: cliente.id,
    nombre: cliente.nombre,
    telefono: cliente.telefono,
    direccion: cliente.direccion,
    tieneCuenta: cliente.usuarioId !== null,
  };
}

export function interpretarBusqueda(busqueda: string | undefined): {
  texto: string | null;
  digitos: string | null;
} {
  const texto = busqueda?.trim() ?? '';
  if (!texto) {
    return { texto: null, digitos: null };
  }
  const digitos = PATRON_TELEFONO.test(texto) ? digitosDe(texto) : '';
  return { texto, digitos: digitos || null };
}

async function exigirTelefonoDisponible(
  repositorio: ClientesRepository,
  tx: Transaccion,
  telefono: string,
  idPropio: number | null,
): Promise<void> {
  await repositorio.bloquearTelefono(tx, telefono);
  const existente = await repositorio.buscarActivoPorTelefono(tx, telefono);
  if (existente && existente.id !== idPropio) {
    throw new ClienteRepetidoException(aClienteResumen(existente));
  }
  const clase = await repositorio.buscarClasePorTelefono(tx, telefono);
  if (clase !== null && clase !== 'cliente') {
    throw new ConflictException(MENSAJE_TELEFONO_NO_DISPONIBLE);
  }
}

@Injectable()
export class ClientesService {
  constructor(private readonly repositorio: ClientesRepository) {}

  listar(filtro: FiltroClientes): Promise<PaginaClientes> {
    return this.paginar(filtro, true);
  }

  listarInactivos(filtro: FiltroClientes): Promise<PaginaClientes> {
    return this.paginar(filtro, false);
  }

  private async paginar(filtro: FiltroClientes, activo: boolean): Promise<PaginaClientes> {
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_CLIENTES;
    const filas = await this.repositorio.listar(interpretarBusqueda(filtro.busqueda), activo);
    const ordenados = [...filas].sort(function (a, b) {
      return ORDEN_NATURAL.compare(a.nombre, b.nombre) || a.id - b.id;
    });
    return {
      clientes: ordenados.slice((pagina - 1) * porPagina, pagina * porPagina).map(aClienteResumen),
      total: ordenados.length,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(ordenados.length / porPagina),
    };
  }

  async obtener(id: number): Promise<ClienteResumen> {
    const cliente = await this.repositorio.buscarActivoPorId(id);
    if (!cliente) {
      throw new NotFoundException(MENSAJE_CLIENTE_INEXISTENTE);
    }
    return aClienteResumen(cliente);
  }

  crear(solicitud: SolicitudCrearCliente): Promise<ClienteResumen> {
    const repositorio = this.repositorio;
    const telefono = digitosDe(solicitud.telefono);
    return repositorio.enTransaccion(async function (tx) {
      await exigirTelefonoDisponible(repositorio, tx, telefono, null);
      const creado = await repositorio.crear(tx, {
        nombre: solicitud.nombre.trim(),
        telefono,
        direccion: solicitud.direccion.trim(),
      });
      return aClienteResumen(creado);
    });
  }

  actualizar(id: number, solicitud: SolicitudActualizarCliente): Promise<ClienteResumen> {
    const repositorio = this.repositorio;
    return repositorio.enTransaccion(async function (tx) {
      const cliente = await repositorio.bloquearActivo(tx, id);
      if (!cliente) {
        throw new NotFoundException(MENSAJE_CLIENTE_INEXISTENTE);
      }
      const telefono = solicitud.telefono === undefined ? undefined : digitosDe(solicitud.telefono);
      if (telefono !== undefined && telefono !== digitosDe(cliente.telefono ?? '')) {
        await exigirTelefonoDisponible(repositorio, tx, telefono, cliente.id);
      }
      const actualizado = await repositorio.actualizar(tx, id, {
        nombre: solicitud.nombre?.trim(),
        telefono,
        direccion: solicitud.direccion?.trim(),
      });
      return aClienteResumen(actualizado);
    });
  }

  desactivar(id: number, actor: UsuarioAutenticado): Promise<void> {
    const repositorio = this.repositorio;
    return repositorio.enTransaccion(async function (tx) {
      const cliente = await repositorio.bloquear(tx, id);
      if (!cliente) {
        throw new NotFoundException(MENSAJE_CLIENTE_INEXISTENTE);
      }
      if (cliente.activo) {
        await repositorio.cambiarEstado(tx, id, false, actor.sub);
      }
    });
  }

  async reactivar(id: number, actor: UsuarioAutenticado): Promise<void> {
    if (actor.clase !== 'dueno') {
      throw new ForbiddenException(MENSAJE_REACTIVAR_SOLO_ADMINISTRADOR);
    }
    const repositorio = this.repositorio;
    return repositorio.enTransaccion(async function (tx) {
      const cliente = await repositorio.bloquear(tx, id);
      if (!cliente) {
        throw new NotFoundException(MENSAJE_CLIENTE_INEXISTENTE);
      }
      if (!cliente.activo) {
        if (cliente.telefono) {
          await exigirTelefonoDisponible(repositorio, tx, digitosDe(cliente.telefono), cliente.id);
        }
        await repositorio.cambiarEstado(tx, id, true, actor.sub);
      }
    });
  }
}
