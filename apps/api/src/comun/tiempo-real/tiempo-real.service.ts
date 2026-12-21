import { Injectable, type MessageEvent } from '@nestjs/common';
import { requiereMfa, type EventoTiempoReal, type Permiso } from '@almacenity/tipos';
import {
  catchError,
  concatMap,
  defer,
  filter,
  interval,
  map,
  merge,
  of,
  share,
  takeUntil,
  type Observable,
} from 'rxjs';
import { SeguridadService } from '../../seguridad/seguridad.service';
import { SesionesCuentaService } from '../../seguridad/sesiones/sesiones-cuenta.service';
import { tienePermiso } from '../permisos/permisos';
import type { SesionDeCuenta, UsuarioAutenticado } from '../tipos/solicitud-autenticada';
import { EventosPedidos, type CambioPedidos } from './eventos-pedidos';
import { permitidoConEmpresaSuspendida } from '../suspension/empresa-suspendida';

export const INTERVALO_LATIDO_MS = 25_000;

const PERMISO_VER_TODOS: Permiso = 'pedidos.ver_todos';
const PERMISO_VER_PROPIOS: Permiso = 'pedidos.ver_propios';

function evento(tipo: EventoTiempoReal): MessageEvent {
  return { type: tipo, data: {} };
}

function puedeVerPedidos(permisos: readonly string[]): boolean {
  return tienePermiso(permisos, PERMISO_VER_TODOS) || tienePermiso(permisos, PERMISO_VER_PROPIOS);
}

@Injectable()
export class TiempoRealService {
  constructor(
    private readonly eventos: EventosPedidos,
    private readonly seguridad: SeguridadService,
    private readonly sesiones: SesionesCuentaService,
  ) {}

  conectar(
    usuario: UsuarioAutenticado,
    sesion: SesionDeCuenta,
    intervaloMs: number = INTERVALO_LATIDO_MS,
  ): Observable<MessageEvent> {
    let permisos: readonly string[] = usuario.permisos;
    const seguridad = this.seguridad;
    const sesiones = this.sesiones;

    function esRelevante(cambio: CambioPedidos): boolean {
      if (cambio.empresaId !== usuario.empresaId) {
        return false;
      }
      return tienePermiso(permisos, PERMISO_VER_TODOS) || cambio.creadoPorId === usuario.sub;
    }

    async function sigueVigente(): Promise<boolean> {
      const abierta = await sesiones.sigueAbierta(sesion);
      if (!abierta) {
        return false;
      }
      const actual = await seguridad.obtenerUsuarioVigente(sesion.usuarioId, sesion.empresaId);
      if (
        !actual ||
        (requiereMfa(actual.clase, actual.permisos) && !abierta.mfaVerificado) ||
        actual.sub !== usuario.sub ||
        actual.empresaId !== usuario.empresaId ||
        (actual.empresaSuspendida && !permitidoConEmpresaSuspendida(actual.clase, 'GET')) ||
        !puedeVerPedidos(actual.permisos)
      ) {
        return false;
      }
      permisos = actual.permisos;
      return true;
    }

    const vigencia = interval(intervaloMs).pipe(
      concatMap(function () {
        return defer(sigueVigente).pipe(
          catchError(function () {
            return of(false);
          }),
        );
      }),
      share(),
    );
    const fin = vigencia.pipe(
      filter(function (vigente) {
        return !vigente;
      }),
    );
    const latidos = vigencia.pipe(
      filter(Boolean),
      map(function () {
        return evento('latido');
      }),
    );
    const cambios = this.eventos.cambios().pipe(
      filter(esRelevante),
      map(function () {
        return evento('pedidos');
      }),
    );
    return merge(of(evento('conectado')), cambios, latidos).pipe(takeUntil(fin));
  }
}
