import type { Transaccion } from '../seguridad.repository';

export interface UsoDireccion {
  usuarioId: number;
  uso: 'acceso' | 'recuperacion';
}

export function usosDeDireccion(
  tx: Transaccion,
  empresaId: number,
  correo: string,
): Promise<UsoDireccion[]> {
  return tx.$queryRaw<UsoDireccion[]>`
    SELECT id AS "usuarioId", 'acceso' AS uso FROM usuarios
    WHERE empresa_id = ${empresaId} AND lower(btrim(correo)) = ${correo}
    UNION ALL
    SELECT usuario_id, 'recuperacion' FROM correos_recuperacion_cuenta
    WHERE empresa_id = ${empresaId} AND correo = ${correo} AND verificado_en IS NOT NULL
      AND (vigente_hasta IS NULL OR now() < vigente_hasta)`;
}

export async function noSirveComoAcceso(
  tx: Transaccion,
  empresaId: number,
  correo: string,
  usuarioId: number | null,
): Promise<boolean> {
  const usos = await usosDeDireccion(tx, empresaId, correo);
  return usos.some(function (uso) {
    return uso.uso === 'recuperacion' || uso.usuarioId !== usuarioId;
  });
}

export async function enUsoPorOtraCuenta(
  tx: Transaccion,
  empresaId: number,
  correo: string,
  usuarioId: number,
): Promise<boolean> {
  const usos = await usosDeDireccion(tx, empresaId, correo);
  return usos.some(function (uso) {
    return uso.usuarioId !== usuarioId;
  });
}
