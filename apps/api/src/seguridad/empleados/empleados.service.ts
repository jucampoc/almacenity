import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  ClaseUsuario,
  FiltroEmpleados,
  SolicitudActualizarEmpleado,
  UsuarioResumen,
} from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { MENSAJE_ACTIVACION_PENDIENTE_NO_SE_CAMBIA } from '../cuentas/mensajes-cuentas';
import { aResumen } from '../seguridad.service';
import { EmpleadosRepository } from './empleados.repository';

export const MENSAJE_SIN_GESTION_EMPLEADOS = 'Tu cuenta no puede gestionar cuentas de empleados';
export const MENSAJE_EMPLEADO_INEXISTENTE = 'El empleado no existe';

const CLASES_GESTORAS: readonly ClaseUsuario[] = ['dueno', 'empleado'];

function exigirGestorDeEmpleados(actor: UsuarioAutenticado): void {
  if (!CLASES_GESTORAS.includes(actor.clase)) {
    throw new ForbiddenException(MENSAJE_SIN_GESTION_EMPLEADOS);
  }
}

@Injectable()
export class EmpleadosService {
  constructor(private readonly repositorio: EmpleadosRepository) {}

  async listar(filtro: FiltroEmpleados, actor: UsuarioAutenticado): Promise<UsuarioResumen[]> {
    exigirGestorDeEmpleados(actor);
    const empleados = await this.repositorio.listarComunes(filtro);
    return empleados.map(aResumen);
  }

  async obtener(id: number, actor: UsuarioAutenticado): Promise<UsuarioResumen> {
    exigirGestorDeEmpleados(actor);
    const empleado = await this.repositorio.buscarComun(id);
    if (!empleado) {
      throw new NotFoundException(MENSAJE_EMPLEADO_INEXISTENTE);
    }
    return aResumen(empleado);
  }

  async actualizar(
    id: number,
    solicitud: SolicitudActualizarEmpleado,
    actor: UsuarioAutenticado,
  ): Promise<UsuarioResumen> {
    exigirGestorDeEmpleados(actor);
    const repositorio = this.repositorio;
    const actualizado = await repositorio.enTransaccion(async function (tx) {
      const empleado = await repositorio.bloquearComun(tx, id);
      if (!empleado) {
        throw new NotFoundException(MENSAJE_EMPLEADO_INEXISTENTE);
      }
      if (empleado.pendiente && solicitud.activo !== undefined) {
        throw new ConflictException(MENSAJE_ACTIVACION_PENDIENTE_NO_SE_CAMBIA);
      }
      return repositorio.actualizar(tx, id, {
        nombre: solicitud.nombre,
        activo: solicitud.activo,
      });
    });
    return aResumen(actualizado);
  }
}
