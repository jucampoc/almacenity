import { HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { AlmacenLimitesMemoria } from './almacen-limites-memoria';
import {
  DemasiadosIntentosInvitacion,
  LimitesInvitacionesService,
} from './limites-invitaciones.service';
import {
  LIMITES_ACEPTACION_POR_DEFECTO,
  LIMITES_EMISION_POR_DEFECTO,
} from './reglas-limites-invitaciones';

function configuracion(valores: Record<string, string>): ConfigService {
  return {
    get: function (variable: string) {
      return valores[variable];
    },
  } as unknown as ConfigService;
}

describe('LimitesInvitacionesService', function () {
  it('usa los umbrales por omisión y lee los configurados', function () {
    const omision = new LimitesInvitacionesService(null, configuracion({}));
    expect(omision.limitesEmision).toEqual(LIMITES_EMISION_POR_DEFECTO);
    expect(omision.limitesAceptacion).toEqual(LIMITES_ACEPTACION_POR_DEFECTO);
    const configurado = new LimitesInvitacionesService(
      null,
      configuracion({ INVITACIONES_EMISIONES_POR_EMPRESA: '2' }),
    );
    expect(configurado.limitesEmision.empresa).toBe(2);
  });

  it.each(['0', '-1', '2.5', 'diez'])('rechaza el umbral %s al iniciar', function (valor) {
    expect(function () {
      return new LimitesInvitacionesService(
        null,
        configuracion({ INVITACIONES_FALLOS_ACEPTACION_POR_IP: valor }),
      );
    }).toThrow('INVITACIONES_FALLOS_ACEPTACION_POR_IP');
  });

  it('sin almacén compartido responde 503', async function () {
    const servicio = new LimitesInvitacionesService(null, configuracion({}));
    await expect(
      servicio.registrarEmision({ ip: '1.1.1.1', empresaId: 2, telefono: '3000000000' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(
      servicio.exigirAceptacion({
        ip: '1.1.1.1',
        empresaId: 2,
        telefono: '3000000000',
        invitacion: 'a',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('cuenta las emisiones por empresa y responde 429 al superar el umbral', async function () {
    let ahora = 0;
    const servicio = new LimitesInvitacionesService(
      new AlmacenLimitesMemoria(function () {
        return ahora;
      }),
      configuracion({ INVITACIONES_EMISIONES_POR_EMPRESA: '2' }),
    );
    await servicio.registrarEmision({ ip: 'a', empresaId: 2, telefono: '1' });
    await servicio.registrarEmision({ ip: 'b', empresaId: 2, telefono: '2' });
    const error = await servicio
      .registrarEmision({ ip: 'c', empresaId: 2, telefono: '3' })
      .catch(function (fallo: unknown) {
        return fallo;
      });
    expect(error).toBeInstanceOf(DemasiadosIntentosInvitacion);
    expect((error as DemasiadosIntentosInvitacion).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    await servicio.registrarEmision({ ip: 'c', empresaId: 3, telefono: '3' });
    ahora += 60 * 60_000;
    await servicio.registrarEmision({ ip: 'c', empresaId: 2, telefono: '3' });
  });

  it('los fallos de aceptación se cuentan por invitación sin afectar otras', async function () {
    const servicio = new LimitesInvitacionesService(
      new AlmacenLimitesMemoria(),
      configuracion({ INVITACIONES_FALLOS_ACEPTACION_POR_INVITACION: '1' }),
    );
    const datos = { ip: 'a', empresaId: 2, telefono: '1', invitacion: 'x' };
    await servicio.exigirAceptacion(datos);
    await servicio.registrarFalloAceptacion(datos);
    await expect(servicio.exigirAceptacion(datos)).rejects.toBeInstanceOf(
      DemasiadosIntentosInvitacion,
    );
    await servicio.exigirAceptacion({ ...datos, invitacion: 'y' });
  });
});
