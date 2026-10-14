import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { MENSAJES_HISTORIAL_PERMISOS } from '../../dto/mensajes-usuario';
import { ListarHistorialPermisosDto } from './listar-historial-permisos.dto';

async function mensajes(consulta: Record<string, string>): Promise<string[]> {
  const errores = await validate(plainToInstance(ListarHistorialPermisosDto, consulta));
  return errores.flatMap(function (error) {
    return Object.values(error.constraints ?? {});
  });
}

describe('ListarHistorialPermisosDto', function () {
  it('acepta la consulta vacía y los límites 1 y 50', async function () {
    expect(await mensajes({})).toEqual([]);
    expect(await mensajes({ pagina: '1', porPagina: '1' })).toEqual([]);
    expect(await mensajes({ pagina: '7', porPagina: '50' })).toEqual([]);
  });

  it('convierte los textos de la consulta en números', function () {
    const filtro = plainToInstance(ListarHistorialPermisosDto, { pagina: '2', porPagina: '10' });

    expect(filtro).toMatchObject({ pagina: 2, porPagina: 10 });
  });

  it.each(['0', '-1', '1.5', 'abc'])('rechaza la página %s', async function (pagina) {
    expect(await mensajes({ pagina })).toContain(MENSAJES_HISTORIAL_PERMISOS.paginaMinima);
  });

  it.each(['0', '51', '2.5', 'abc'])('rechaza porPagina %s', async function (porPagina) {
    expect(await mensajes({ porPagina })).toContain(MENSAJES_HISTORIAL_PERMISOS.porPaginaRango);
  });
});
