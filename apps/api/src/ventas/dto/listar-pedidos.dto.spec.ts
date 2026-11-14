import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListarPedidosDto } from './listar-pedidos.dto';
import { MENSAJES_LISTAR_PEDIDOS } from './mensajes-ventas';

async function mensajes(consulta: Record<string, string>): Promise<string[]> {
  const errores = await validate(plainToInstance(ListarPedidosDto, consulta));
  return errores.flatMap(function (error) {
    return Object.values(error.constraints ?? {});
  });
}

describe('ListarPedidosDto', function () {
  it('acepta la consulta vacía, todos los filtros y los límites de paginación 1 y 50', async function () {
    expect(await mensajes({})).toEqual([]);
    expect(
      await mensajes({
        estado: 'en_reparto',
        clienteId: '4',
        desde: '2026-02-28',
        hasta: '2026-12-31',
        pagina: '1',
        porPagina: '1',
      }),
    ).toEqual([]);
    expect(await mensajes({ pagina: '7', porPagina: '50' })).toEqual([]);
  });

  it('convierte los números de la consulta', function () {
    const filtro = plainToInstance(ListarPedidosDto, {
      clienteId: '4',
      pagina: '2',
      porPagina: '10',
    });

    expect(filtro).toMatchObject({ clienteId: 4, pagina: 2, porPagina: 10 });
  });

  it.each(['abierto', 'PENDIENTE', ''])('rechaza el estado %p', async function (estado) {
    expect(await mensajes({ estado })).toContain(MENSAJES_LISTAR_PEDIDOS.estadoInvalido);
  });

  it.each(['0', '-3', '1.5', 'abc'])('rechaza el cliente %s', async function (clienteId) {
    expect(await mensajes({ clienteId })).toContain(MENSAJES_LISTAR_PEDIDOS.clienteEntero);
  });

  it.each(['0', '-1', '1.5', 'abc'])('rechaza la página %s', async function (pagina) {
    expect(await mensajes({ pagina })).toContain(MENSAJES_LISTAR_PEDIDOS.paginaMinima);
  });

  it.each(['0', '51', '2.5', 'abc'])('rechaza porPagina %s', async function (porPagina) {
    expect(await mensajes({ porPagina })).toContain(MENSAJES_LISTAR_PEDIDOS.porPaginaRango);
  });

  it.each(['06/10/2026', '2026-10-6', '2026-10-06T00:00:00Z', '20261006'])(
    'rechaza el formato de fecha %s',
    async function (fecha) {
      expect(await mensajes({ desde: fecha })).toContain(MENSAJES_LISTAR_PEDIDOS.desdeFormato);
      expect(await mensajes({ hasta: fecha })).toContain(MENSAJES_LISTAR_PEDIDOS.hastaFormato);
    },
  );

  it.each(['2026-02-30', '2026-13-01', '2025-02-29'])(
    'rechaza la fecha inexistente %s',
    async function (fecha) {
      expect(await mensajes({ desde: fecha })).toContain(MENSAJES_LISTAR_PEDIDOS.desdeInvalida);
      expect(await mensajes({ hasta: fecha })).toContain(MENSAJES_LISTAR_PEDIDOS.hastaInvalida);
    },
  );
});
