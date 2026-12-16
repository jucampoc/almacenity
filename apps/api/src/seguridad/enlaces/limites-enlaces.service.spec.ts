import { HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { AlmacenLimitesMemoria } from '../../plataforma/limites/almacen-limites-memoria';
import { DemasiadosIntentosEnlace, LimitesEnlacesService } from './limites-enlaces.service';
import {
  LIMITES_CONSUMO_ENLACE_POR_DEFECTO,
  LIMITES_EMISION_ENLACE_POR_DEFECTO,
} from './reglas-limites-enlaces';

function configuracion(valores: Record<string, string>): ConfigService {
  return {
    get: function (variable: string) {
      return valores[variable];
    },
  } as unknown as ConfigService;
}

async function errorDe(promesa: Promise<unknown>): Promise<unknown> {
  try {
    await promesa;
    return undefined;
  } catch (error) {
    return error;
  }
}

describe('LimitesEnlacesService', function () {
  it('usa los umbrales por omisión y lee los configurados', function () {
    const omision = new LimitesEnlacesService(null, configuracion({}));
    expect(omision.limitesEmision).toEqual(LIMITES_EMISION_ENLACE_POR_DEFECTO);
    expect(omision.limitesConsumo).toEqual(LIMITES_CONSUMO_ENLACE_POR_DEFECTO);
    expect(
      new LimitesEnlacesService(null, configuracion({ ENLACES_EMISIONES_POR_CUENTA: '2' }))
        .limitesEmision.cuenta,
    ).toBe(2);
  });

  it.each(['0', '-1', '2.5', 'diez'])('rechaza el umbral %s al iniciar', function (valor) {
    expect(function () {
      return new LimitesEnlacesService(
        null,
        configuracion({ ENLACES_FALLOS_CONSUMO_POR_IP: valor }),
      );
    }).toThrow('ENLACES_FALLOS_CONSUMO_POR_IP');
  });

  it('sin almacén compartido responde 503', async function () {
    const servicio = new LimitesEnlacesService(null, configuracion({}));
    expect(
      await errorDe(
        servicio.registrarEmision({
          proposito: 'restablecimiento_contrasena',
          ip: '1.1.1.1',
          empresaId: 2,
          correo: 'ana@bodega.co',
        }),
      ),
    ).toBeInstanceOf(ServiceUnavailableException);
    expect(
      await errorDe(servicio.exigirConsumo({ proposito: 'cambio_correo', ip: '1.1.1.1' })),
    ).toBeInstanceOf(ServiceUnavailableException);
  });

  it('cuenta las emisiones por correo normalizado dentro de la empresa y propósito', async function () {
    let ahora = 0;
    const servicio = new LimitesEnlacesService(
      new AlmacenLimitesMemoria(function () {
        return ahora;
      }),
      configuracion({ ENLACES_EMISIONES_POR_CUENTA: '2' }),
    );
    const datos = {
      proposito: 'restablecimiento_contrasena' as const,
      ip: 'a',
      empresaId: 2,
      correo: 'ana@bodega.co',
    };
    await servicio.registrarEmision(datos);
    await servicio.registrarEmision({ ...datos, ip: 'b', correo: ' ANA@bodega.co ' });
    const error = await errorDe(servicio.registrarEmision({ ...datos, ip: 'c' }));
    expect(error).toBeInstanceOf(DemasiadosIntentosEnlace);
    expect((error as DemasiadosIntentosEnlace).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    await servicio.registrarEmision({ ...datos, ip: 'c', empresaId: 3 });
    await servicio.registrarEmision({ ...datos, ip: 'c', proposito: 'cambio_correo' });
    ahora += 60 * 60_000;
    await servicio.registrarEmision({ ...datos, ip: 'c' });
  });

  it('el límite responde igual exista o no la cuenta: solo depende de los datos de la solicitud', async function () {
    const servicio = new LimitesEnlacesService(
      new AlmacenLimitesMemoria(),
      configuracion({ ENLACES_EMISIONES_POR_CUENTA: '1' }),
    );
    const datos = {
      proposito: 'restablecimiento_contrasena' as const,
      ip: 'a',
      empresaId: 2,
      correo: 'no-existe@bodega.co',
    };
    await servicio.registrarEmision(datos);
    const error = (await errorDe(servicio.registrarEmision(datos))) as DemasiadosIntentosEnlace;
    expect(error.message).not.toContain('no-existe@bodega.co');
  });

  it('los fallos de consumo se cuentan por IP sin afectar otras IP', async function () {
    const servicio = new LimitesEnlacesService(
      new AlmacenLimitesMemoria(),
      configuracion({ ENLACES_FALLOS_CONSUMO_POR_IP: '1' }),
    );
    const datos = { proposito: 'invitacion_empleado' as const, ip: 'a' };
    await servicio.exigirConsumo(datos);
    await servicio.registrarFalloConsumo(datos);
    expect(await errorDe(servicio.exigirConsumo(datos))).toBeInstanceOf(DemasiadosIntentosEnlace);
    await servicio.exigirConsumo({ ...datos, ip: 'b' });
  });

  it('la capacidad de la empresa se cuenta aparte de la solicitud y no la gasta quien solo pide (D224)', async function () {
    const servicio = new LimitesEnlacesService(
      new AlmacenLimitesMemoria(),
      configuracion({ ENLACES_EMISIONES_POR_EMPRESA: '2' }),
    );
    const proposito = 'restablecimiento_contrasena' as const;
    for (let indice = 0; indice < 10; indice += 1) {
      await servicio.registrarSolicitud({
        proposito,
        ip: `ip-${indice}`,
        empresaId: 2,
        correo: `${indice}@bodega.co`,
      });
    }
    await servicio.registrarCapacidad({ proposito, empresaId: 2 });
    await servicio.registrarCapacidad({ proposito, empresaId: 2 });
    expect(await errorDe(servicio.registrarCapacidad({ proposito, empresaId: 2 }))).toBeInstanceOf(
      DemasiadosIntentosEnlace,
    );
    await servicio.registrarCapacidad({ proposito, empresaId: 3 });
    const autenticada = { proposito, ip: 'z', empresaId: 2, correo: 'z@bodega.co' };
    expect(await errorDe(servicio.registrarEmision(autenticada))).toBeInstanceOf(
      DemasiadosIntentosEnlace,
    );
  });
});
