import { Prisma } from '../../generated/prisma/client';

export const ACCESO_HEREDADO_CERRADO = Prisma.sql`(
  u.acceso_heredado_cerrado_en IS NOT NULL OR EXISTS (
    SELECT 1 FROM enlaces_cuenta l
    WHERE l.empresa_id = u.empresa_id AND l.usuario_id = u.id
      AND l.proposito = 'migracion_cuenta' AND l.usado_en IS NOT NULL
  ) OR EXISTS (
    SELECT 1 FROM recuperaciones_cuenta rc
    WHERE rc.empresa_id = u.empresa_id AND rc.usuario_id = u.id AND rc.completada_en IS NOT NULL
  )
)`;
