import { ConflictException, Injectable, Logger } from '@nestjs/common';
import {
  calcularPermisosEfectivos,
  type ConfiguracionPush,
  type NotificacionPush,
  type Permiso,
  type SolicitudGuardarSuscripcionPush,
} from '@almacenity/tipos';
import { MENSAJE_PUSH_NO_CONFIGURADO } from './mensajes-push';
import { ErrorProveedorPush, ProveedorPush, type DestinoPush } from './proveedor-push';
import { PushRepository } from './push.repository';

const ESTADOS_EXPIRADA = [404, 410];

export interface DestinatariosPush {
  empresaId: number;
  permiso: Permiso;
  excluirUsuarioId: number | null;
}

export interface ResultadoEnvioPush {
  enviadas: number;
  expiradas: number;
  fallidas: number;
}

const SIN_ENVIOS: ResultadoEnvioPush = { enviadas: 0, expiradas: 0, fallidas: 0 };

function estadoDelError(motivo: unknown): number | null {
  return motivo instanceof ErrorProveedorPush ? motivo.estado : null;
}

@Injectable()
export class PushService {
  private readonly registro = new Logger(PushService.name);

  constructor(
    private readonly repositorio: PushRepository,
    private readonly proveedor: ProveedorPush,
  ) {}

  obtenerConfiguracion(): ConfiguracionPush {
    return { clavePublica: this.proveedor.clavePublica() };
  }

  async guardarSuscripcion(
    usuarioId: number,
    solicitud: SolicitudGuardarSuscripcionPush,
  ): Promise<void> {
    if (!this.proveedor.clavePublica()) {
      throw new ConflictException(MENSAJE_PUSH_NO_CONFIGURADO);
    }
    await this.repositorio.guardar(usuarioId, solicitud);
  }

  eliminarSuscripcion(usuarioId: number, endpoint: string): Promise<void> {
    return this.repositorio.eliminarDeUsuario(usuarioId, endpoint);
  }

  async notificar(
    destinatarios: DestinatariosPush,
    notificacion: NotificacionPush,
  ): Promise<ResultadoEnvioPush> {
    if (!this.proveedor.clavePublica()) {
      return SIN_ENVIOS;
    }
    const destinos = await this.destinos(destinatarios);
    if (destinos.length === 0) {
      return SIN_ENVIOS;
    }
    const carga = JSON.stringify(notificacion);
    const proveedor = this.proveedor;
    const resultados = await Promise.allSettled(
      destinos.map(function (destino) {
        return proveedor.enviar(destino, carga);
      }),
    );
    const expiradas: string[] = [];
    let fallidas = 0;
    for (const [indice, resultado] of resultados.entries()) {
      if (resultado.status === 'fulfilled') {
        continue;
      }
      const estado = estadoDelError(resultado.reason);
      if (estado !== null && ESTADOS_EXPIRADA.includes(estado)) {
        expiradas.push(destinos[indice].endpoint);
      } else {
        fallidas += 1;
        this.registro.warn(
          `No se pudo enviar una notificación push (estado ${estado ?? 'sin respuesta'})`,
        );
      }
    }
    if (expiradas.length > 0) {
      await this.repositorio.eliminarPorEndpoints(expiradas, destinatarios.empresaId);
    }
    return {
      enviadas: destinos.length - expiradas.length - fallidas,
      expiradas: expiradas.length,
      fallidas,
    };
  }

  private async destinos(destinatarios: DestinatariosPush): Promise<DestinoPush[]> {
    const candidatos = await this.repositorio.listarCandidatos(destinatarios.empresaId);
    return candidatos
      .filter(function (candidato) {
        return (
          candidato.id !== destinatarios.excluirUsuarioId &&
          calcularPermisosEfectivos(candidato.rol, candidato.permisos).includes(
            destinatarios.permiso,
          )
        );
      })
      .flatMap(function (candidato) {
        return candidato.suscripcionesPush;
      });
  }
}
