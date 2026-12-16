import { HttpStatus, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { AlertasService } from '../../comun/alertas/alertas.service';
import { AlmacenLimitesMemoria } from '../../plataforma/limites/almacen-limites-memoria';
import { CapacidadCorreoService } from '../capacidad-correo/capacidad-correo.service';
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

function crearServicio(almacen: AlmacenLimitesMemoria | null, valores: ConfigService) {
  return new LimitesEnlacesService(
    almacen,
    valores,
    new CapacidadCorreoService(almacen, new AlertasService(), valores),
  );
}

describe('LimitesEnlacesService', function () {
  beforeEach(function () {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(function () {
    jest.restoreAllMocks();
  });

  it('usa los umbrales por omisión y lee los configurados', function () {
    const omision = crearServicio(null, configuracion({}));
    expect(omision.limitesEmision).toEqual(LIMITES_EMISION_ENLACE_POR_DEFECTO);
    expect(omision.limitesConsumo).toEqual(LIMITES_CONSUMO_ENLACE_POR_DEFECTO);
    expect(
      crearServicio(null, configuracion({ ENLACES_EMISIONES_POR_CUENTA: '2' })).limitesEmision
        .cuenta,
    ).toBe(2);
  });

  it.each(['0', '-1', '2.5', 'diez'])('rechaza el umbral %s al iniciar', function (valor) {
    expect(function () {
      return crearServicio(null, configuracion({ ENLACES_FALLOS_CONSUMO_POR_IP: valor }));
    }).toThrow('ENLACES_FALLOS_CONSUMO_POR_IP');
  });

  it('sin almacén compartido responde 503', async function () {
    const servicio = crearServicio(null, configuracion({}));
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
    const servicio = crearServicio(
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
    const servicio = crearServicio(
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
    const servicio = crearServicio(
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
    const servicio = crearServicio(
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
    await servicio.registrarCapacidad({ proposito, empresaId: 2, correo: 'c1@bodega.co' });
    await servicio.registrarCapacidad({ proposito, empresaId: 2, correo: 'c2@bodega.co' });
    expect(
      await errorDe(
        servicio.registrarCapacidad({ proposito, empresaId: 2, correo: 'c3@bodega.co' }),
      ),
    ).toBeInstanceOf(DemasiadosIntentosEnlace);
    await servicio.registrarCapacidad({ proposito, empresaId: 3, correo: 'c4@bodega.co' });
    const autenticada = { proposito, ip: 'z', empresaId: 2, correo: 'z@bodega.co' };
    expect(await errorDe(servicio.registrarEmision(autenticada))).toBeInstanceOf(
      DemasiadosIntentosEnlace,
    );
  });
});
