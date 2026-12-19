import { ConflictException } from '@nestjs/common';

export const CODIGO_LIMITE_PLAN = 'LIMITE_DEL_PLAN';

const PATRON_LIMITE = /limite_del_plan_(usuarios|productos_activos|almacenamiento)/;

type RecursoPlan = 'usuarios' | 'productos_activos' | 'almacenamiento';

export const MENSAJES_LIMITE_PLAN: Record<RecursoPlan, string> = {
  usuarios:
    'La empresa alcanzó el límite de usuarios activos de su plan. Las cuentas existentes no cambian, pero no se pueden invitar ni activar más.',
  productos_activos:
    'La empresa alcanzó el límite de productos activos de su plan. Los existentes no cambian, pero no se pueden crear ni activar más.',
  almacenamiento:
    'La empresa alcanzó el límite de almacenamiento de fotos de su plan. Las existentes no cambian, pero no se pueden subir más.',
};

export function limitePlan(recurso: RecursoPlan): ConflictException {
  return new ConflictException({
    statusCode: 409,
    message: MENSAJES_LIMITE_PLAN[recurso],
    error: 'Conflict',
    codigo: CODIGO_LIMITE_PLAN,
    recurso,
  });
}

export function limitePlanDeError(error: unknown): ConflictException | null {
  if (!(error instanceof Error)) {
    return null;
  }
  const coincidencia = PATRON_LIMITE.exec(error.message);
  return coincidencia ? limitePlan(coincidencia[1] as RecursoPlan) : null;
}
