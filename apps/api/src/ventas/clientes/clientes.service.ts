import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  ClienteResumen,
  FiltroClientes,
  PaginaClientes,
  PerfilCliente,
  SolicitudActualizarCliente,
  SolicitudCrearCliente,
} from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import {
  conRechazoRegistrado,
  TelefonoClienteNoDisponibleException,
} from '../../comun/clientes/telefono-cliente';
import type { OperacionRechazoTelefono } from '../../generated/prisma/client';
import { normalizarCorreoCuenta } from '../../seguridad/enlaces/vigencias-enlaces';
import { digitosDe } from '../../seguridad/seguridad.service';
import type { Transaccion } from '../../inventario/movimientos/movimientos.repository';
import {
  ClientesRepository,
  type ClienteSeleccionado,
  type PerfilSeleccionado,
} from './clientes.repository';

export const POR_PAGINA_CLIENTES = 20;
export const MENSAJE_CLIENTE_INEXISTENTE = 'El cliente no existe';
export const MENSAJE_REACTIVAR_SOLO_ADMINISTRADOR =
  'Solo el Administrador de la empresa puede reactivar perfiles de clientes';

export const ORDEN_NATURAL = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
const PATRON_TELEFONO = /^[\d\s()+.-]+$/;

export function aClienteResumen(cliente: ClienteSeleccionado): ClienteResumen {
  return {
    id: cliente.id,
    nombre: cliente.nombre,
    telefono: cliente.telefono,
    direccion: cliente.direccion,
    tieneCuenta: cliente.usuarioId !== null,
  };
}

function aPerfilCliente(cliente: PerfilSeleccionado): PerfilCliente {
  return {
    ...aClienteResumen(cliente),
    correoContacto: cliente.correoContacto,
    correoContactoVerificado: cliente.correoContactoVerificadoEn !== null,
  };
}

function normalizarContacto(correo: string | null | undefined): string | null | undefined {
  return correo ? normalizarCorreoCuenta(correo) : correo;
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

export async function exigirTelefonoDisponible(
  repositorio: ClientesRepository,
  tx: Transaccion,
  telefono: string,
  idPropio: number | null,
): Promise<void> {
  await repositorio.bloquearTelefono(tx, telefono);
  const existente = await repositorio.buscarActivoPorTelefono(tx, telefono);
  if (existente && existente.id !== idPropio) {
    throw new TelefonoClienteNoDisponibleException(telefono, existente.id);
  }
  const clase = await repositorio.buscarClasePorTelefono(tx, telefono);
  if (clase !== null && clase !== 'cliente') {
    throw new TelefonoClienteNoDisponibleException(telefono, null);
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
      clientes: ordenados.slice((pagina - 1) * porPagina, pagina * porPagina).map(aPerfilCliente),
      total: ordenados.length,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(ordenados.length / porPagina),
    };
  }

  async obtener(id: number): Promise<PerfilCliente> {
    const cliente = await this.repositorio.buscarActivoPorId(id);
    if (!cliente) {
      throw new NotFoundException(MENSAJE_CLIENTE_INEXISTENTE);
    }
    return aPerfilCliente(cliente);
  }

  private transaccionConTelefono<T>(
    operacion: OperacionRechazoTelefono,
    actor: UsuarioAutenticado,
    tarea: (tx: Transaccion) => Promise<T>,
  ): Promise<T> {
    const repositorio = this.repositorio;
    return conRechazoRegistrado(
      operacion,
      actor.sub,
      function (rechazo) {
        return repositorio.registrarRechazoTelefono(rechazo);
      },
      function () {
        return repositorio.enTransaccion(tarea);
      },
    );
  }

  crear(solicitud: SolicitudCrearCliente, actor: UsuarioAutenticado): Promise<PerfilCliente> {
    const repositorio = this.repositorio;
    const telefono = digitosDe(solicitud.telefono);
    return this.transaccionConTelefono('alta', actor, async function (tx) {
      await exigirTelefonoDisponible(repositorio, tx, telefono, null);
      const creado = await repositorio.crear(tx, {
        nombre: solicitud.nombre.trim(),
        telefono,
        direccion: solicitud.direccion.trim(),
        correoContacto: normalizarContacto(solicitud.correoContacto),
      });
      return aPerfilCliente(creado);
    });
  }

  actualizar(
    id: number,
    solicitud: SolicitudActualizarCliente,
    actor: UsuarioAutenticado,
  ): Promise<PerfilCliente> {
    const repositorio = this.repositorio;
    return this.transaccionConTelefono('edicion', actor, async function (tx) {
      const cliente = await repositorio.bloquearActivo(tx, id);
      if (!cliente) {
        throw new NotFoundException(MENSAJE_CLIENTE_INEXISTENTE);
      }
      const telefono = solicitud.telefono === undefined ? undefined : digitosDe(solicitud.telefono);
      if (telefono !== undefined && telefono !== digitosDe(cliente.telefono ?? '')) {
        await exigirTelefonoDisponible(repositorio, tx, telefono, cliente.id);
      }
      const actualizado = await repositorio.actualizar(
        tx,
        id,
        {
          nombre: solicitud.nombre?.trim(),
          telefono,
          direccion: solicitud.direccion?.trim(),
          correoContacto: normalizarContacto(solicitud.correoContacto),
        },
        actor.sub,
      );
      return aPerfilCliente(actualizado);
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
    return this.transaccionConTelefono('reactivacion', actor, async function (tx) {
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
