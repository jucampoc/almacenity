import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { AlmacenLimitesPlataforma } from './almacen-limites';
import { AlmacenLimitesMemoria } from './almacen-limites-memoria';
import { LimitesPlataformaService } from './limites-plataforma.service';

const CONFIGURACION = {
  get: function () {
    return '6';
  },
} as unknown as ConfigService;

describe('LimitesPlataformaService', function () {
  it('sin almacén compartido responde 503 en vez de permitir intentos sin límite', async function () {
    const servicio = new LimitesPlataformaService(null, CONFIGURACION);
    const claves = servicio.claves('correo', 'a@b.co', '1.1.1.1');
    expect(servicio.habilitado).toBe(false);
    await expect(servicio.segundosDeEspera(claves)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(servicio.registrarFallo(claves)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('un error del almacén responde 503', async function () {
    const almacen = {
      ahora: Date.now,
      consultar: function () {
        return Promise.reject(new Error('caído'));
      },
    } as unknown as AlmacenLimitesPlataforma;
    const servicio = new LimitesPlataformaService(almacen, CONFIGURACION);
    await expect(
      servicio.segundosDeEspera(servicio.claves('operador', '1', '1.1.1.1')),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('el identificador y la IP se cuentan por separado; el éxito solo limpia el identificador', async function () {
    let ahora = 0;
    const almacen = new AlmacenLimitesMemoria(function () {
      return ahora;
    });
    const servicio = new LimitesPlataformaService(almacen, CONFIGURACION);
    for (let i = 0; i < 5; i += 1) {
      ahora += 10_000;
      await servicio.registrarFallo(servicio.claves('correo', `c${i}@b.co`, '1.1.1.1'));
    }
    expect(await servicio.segundosDeEspera(servicio.claves('correo', 'otro@b.co', '1.1.1.1'))).toBe(
      0,
    );
    await servicio.registrarFallo(servicio.claves('correo', 'c0@b.co', '1.1.1.1'));
    expect(
      await servicio.segundosDeEspera(servicio.claves('correo', 'otro@b.co', '1.1.1.1')),
    ).toBeGreaterThan(0);
    expect(await servicio.segundosDeEspera(servicio.claves('correo', 'otro@b.co', '2.2.2.2'))).toBe(
      0,
    );
    await servicio.registrarExito(servicio.claves('correo', 'c0@b.co', '1.1.1.1'));
    const { registros } = await almacen.consultar(
      ['plataforma:correo:c0@b.co', 'plataforma:ip:1.1.1.1'],
      1e9,
    );
    expect(registros[0]).toBeNull();
    expect(registros[1]).not.toBeNull();
  });
});
