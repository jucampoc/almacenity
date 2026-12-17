import { Injectable } from '@nestjs/common';
import type { AceptacionesAcceso, FinalidadAceptacion, TextoLegal } from '@almacenity/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import type { Transaccion } from '../seguridad.repository';
import { AceptacionesPendientes } from './aceptaciones-pendientes';

export interface CuentaConAceptaciones {
  empresaId: number;
  usuarioId: number;
}

export interface ExigenciaAceptaciones {
  textos: TextoLegal[];
  recibidas?: AceptacionesAcceso;
}

export const CAMPOS_ACEPTACION: Record<FinalidadAceptacion, keyof AceptacionesAcceso> = {
  terminos: 'terminos',
  aviso_tratamiento: 'avisoTratamiento',
};

export async function textosPendientes(
  tx: Transaccion,
  cuenta: CuentaConAceptaciones,
  textos: TextoLegal[],
): Promise<TextoLegal[]> {
  const aceptadas = await tx.$queryRaw<{ finalidad: string; version: string }[]>`
    SELECT DISTINCT finalidad::text AS "finalidad", version
    FROM aceptaciones_cuenta
    WHERE empresa_id = ${cuenta.empresaId} AND usuario_id = ${cuenta.usuarioId}`;
  return textos.filter(function (texto) {
    return !aceptadas.some(function (aceptada) {
      return aceptada.finalidad === texto.finalidad && aceptada.version === texto.version;
    });
  });
}

export function exigirRecibidas(pendientes: TextoLegal[], recibidas?: AceptacionesAcceso): void {
  const faltantes = pendientes.filter(function (texto) {
    return recibidas?.[CAMPOS_ACEPTACION[texto.finalidad]] !== texto.version;
  });
  if (faltantes.length === 0) {
    return;
  }
  const cambiaron = faltantes.some(function (texto) {
    return recibidas?.[CAMPOS_ACEPTACION[texto.finalidad]] !== undefined;
  });
  throw new AceptacionesPendientes(pendientes, cambiaron);
}

export async function completarAceptaciones(
  tx: Transaccion,
  cuenta: CuentaConAceptaciones,
  exigencia: ExigenciaAceptaciones,
): Promise<void> {
  const pendientes = await textosPendientes(tx, cuenta, exigencia.textos);
  exigirRecibidas(pendientes, exigencia.recibidas);
  for (const texto of pendientes) {
    await tx.$executeRaw`
      INSERT INTO aceptaciones_cuenta (empresa_id, usuario_id, finalidad, version)
      VALUES (${cuenta.empresaId}, ${cuenta.usuarioId},
        ${texto.finalidad}::finalidad_aceptacion_cuenta, ${texto.version})`;
  }
}

@Injectable()
export class AceptacionesAccesoRepository {
  constructor(private readonly prisma: PrismaService) {}

  pendientes(cuenta: CuentaConAceptaciones, textos: TextoLegal[]): Promise<TextoLegal[]> {
    return this.prisma.enEmpresaDeSesion(cuenta.empresaId, function (tx) {
      return textosPendientes(tx, cuenta, textos);
    });
  }
}
