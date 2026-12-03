import { ConflictException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { ejecutarConContexto, fijarSesionEnContexto } from '../contexto/contexto-peticion';
import { MENSAJE_SUSCRIPCION_AJENA } from './mensajes-push';
import { PushRepository } from './push.repository';

describe('PushRepository.guardar', function () {
  it('traduce a 409 el endpoint único aunque el adaptador omita la tabla', async function () {
    const error = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '7.10.0',
      meta: {
        driverAdapterError: {
          cause: {
            constraint: { fields: ['endpoint'] },
          },
        },
      },
    });
    const prisma = {
      enEmpresa: jest.fn(async function (operacion: (tx: unknown) => Promise<unknown>) {
        const tx = {
          suscripcionPush: {
            upsert: jest.fn().mockRejectedValue(error),
          },
        };
        return operacion(tx);
      }),
    };
    const repositorio = new PushRepository(prisma as never);

    await ejecutarConContexto(async function () {
      fijarSesionEnContexto(2, 3);
      await expect(
        repositorio.guardar(2, {
          endpoint: 'https://push.example.test/device',
          p256dh: 'clave-publica',
          auth: 'secreto',
        }),
      ).rejects.toMatchObject({
        constructor: ConflictException,
        message: MENSAJE_SUSCRIPCION_AJENA,
        status: 409,
      });
    });
  });
});
