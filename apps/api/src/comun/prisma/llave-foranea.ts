import { Prisma } from '../../generated/prisma/client';

const CODIGO_LLAVE_FORANEA = 'P2003';

export function violaLlaveForanea(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === CODIGO_LLAVE_FORANEA
  );
}
