import { ConflictException } from '@nestjs/common';
import { ejecutarConContexto, fijarSesionEnContexto } from '../contexto/contexto-peticion';
import { MENSAJE_SUSCRIPCION_AJENA } from './mensajes-push';
import { PushRepository } from './push.repository';

const DATOS = {
  endpoint: 'https://push.example.test/device',
  p256dh: 'clave-publica',
  auth: 'secreto',
};

function preparar(propias: number) {
  const suscripcionPush = {
    createMany: jest.fn().mockResolvedValue({ count: propias }),
    updateMany: jest.fn().mockResolvedValue({ count: propias }),
  };
  const prisma = {
    enEmpresa: jest.fn(function (operacion: (tx: unknown) => Promise<unknown>) {
      return operacion({ suscripcionPush });
    }),
  };
  return { suscripcionPush, repositorio: new PushRepository(prisma as never) };
}

describe('PushRepository.guardar', function () {
  it('responde 409 cuando el endpoint es de otra empresa', async function () {
    const { repositorio } = preparar(0);

    await ejecutarConContexto(async function () {
      fijarSesionEnContexto(2, 3);
      await expect(repositorio.guardar(2, DATOS)).rejects.toMatchObject({
        constructor: ConflictException,
        message: MENSAJE_SUSCRIPCION_AJENA,
        status: 409,
      });
    });
  });

  it('crea o actualiza solo dentro de la empresa de la sesión', async function () {
    const { repositorio, suscripcionPush } = preparar(1);

    await ejecutarConContexto(async function () {
      fijarSesionEnContexto(2, 3);
      await repositorio.guardar(2, DATOS);
    });

    const [creacion] = suscripcionPush.createMany.mock.calls[0] as [
      { data: { empresaId: number }[] },
    ];
    const [cambio] = suscripcionPush.updateMany.mock.calls[0] as [{ where: object }];
    expect(cambio.where).toEqual({
      empresaId: creacion.data[0].empresaId,
      endpoint: DATOS.endpoint,
    });
  });
});
