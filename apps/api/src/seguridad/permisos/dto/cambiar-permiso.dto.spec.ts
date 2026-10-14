import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { MENSAJES_CAMBIO_PERMISO } from '../../dto/mensajes-usuario';
import { CambiarPermisoDto } from './cambiar-permiso.dto';

async function mensajes(cuerpo: object): Promise<string[]> {
  const errores = await validate(plainToInstance(CambiarPermisoDto, cuerpo));
  return errores.flatMap(function (error) {
    return Object.values(error.constraints ?? {});
  });
}

describe('CambiarPermisoDto', function () {
  it.each(['concedido', 'quitado', 'por_defecto'])('acepta el estado %s', async function (estado) {
    expect(await mensajes({ estado })).toEqual([]);
  });

  it('exige el estado', async function () {
    expect(await mensajes({})).toContain(MENSAJES_CAMBIO_PERMISO.estadoObligatorio);
  });

  it.each(['conceder', 'CONCEDIDO', '', 1, null])('rechaza el estado %p', async function (estado) {
    const errores = await mensajes({ estado });
    expect(errores.length).toBeGreaterThan(0);
  });
});
