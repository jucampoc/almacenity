import { HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { AlmacenLimitesMemoria } from '../../plataforma/limites/almacen-limites-memoria';
import {
  DemasiadosIntentosCuenta,
  LimitesCuentasService,
  MENSAJE_LIMITES_SIN_CONFIGURAR,
  type IntentoCuenta,
} from './limites-cuentas.service';
import { FALLOS_POR_CUENTA, VENTANA_FALLOS_CUENTAS_MS } from './reglas-limites-cuentas';

const CONFIGURADOS = {
  LIMITES_CUENTAS_INICIO_SESION_POR_IP: '100',
  LIMITES_CUENTAS_REAUTENTICACION_POR_IP: '100',
};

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

const INTENTO: IntentoCuenta = {
  operacion: 'inicio_sesion',
  ip: '10.0.0.1',
  empresa: 'bodega',
  correo: 'ana@bodega.co',
};

function servicioConReloj(valores: Record<string, string> = CONFIGURADOS) {
  const reloj = { ahora: 0 };
  const servicio = new LimitesCuentasService(
    new AlmacenLimitesMemoria(function () {
      return reloj.ahora;
    }),
    configuracion(valores),
  );
  return { servicio, reloj };
}

async function fallar(servicio: LimitesCuentasService, intento: IntentoCuenta, veces: number) {
  for (let i = 0; i < veces; i += 1) {
    await servicio.registrarFallo(intento);
  }
}

describe('LimitesCuentasService', function () {
  it('el umbral por cuenta es el de D80 y D149: cinco fallos en 15 minutos', function () {
    expect(FALLOS_POR_CUENTA).toBe(5);
    expect(VENTANA_FALLOS_CUENTAS_MS).toBe(15 * 60_000);
  });

  it('no inventa umbrales: sin configurarlos la operación responde 503', async function () {
    const { servicio } = servicioConReloj({});
    expect(servicio.umbrales.inicio_sesion).toEqual({ ip: null, operacion: null });
    const error = (await errorDe(servicio.exigir(INTENTO))) as ServiceUnavailableException;
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(error.message).toBe(MENSAJE_LIMITES_SIN_CONFIGURAR);
    expect(await errorDe(servicio.registrarFallo(INTENTO))).toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it.each(['0', '-3', '1.5', 'muchos'])('rechaza el umbral %s al iniciar', function (valor) {
    expect(function () {
      return new LimitesCuentasService(
        null,
        configuracion({ LIMITES_CUENTAS_INICIO_SESION_POR_IP: valor }),
      );
    }).toThrow('LIMITES_CUENTAS_INICIO_SESION_POR_IP');
  });

  it('sin almacén compartido responde 503', async function () {
    const servicio = new LimitesCuentasService(null, configuracion(CONFIGURADOS));
    expect(await errorDe(servicio.exigir(INTENTO))).toBeInstanceOf(ServiceUnavailableException);
  });

  it('aplica demoras progresivas y bloquea la cuenta al quinto fallo solo hasta el fin de la ventana', async function () {
    const { servicio, reloj } = servicioConReloj();
    await fallar(servicio, INTENTO, 2);
    await servicio.exigir(INTENTO);
    await servicio.registrarFallo(INTENTO);
    const demora = (await errorDe(servicio.exigir(INTENTO))) as DemasiadosIntentosCuenta;
    expect(demora).toBeInstanceOf(DemasiadosIntentosCuenta);
    expect(demora.segundos).toBe(1);
    reloj.ahora += 1_000;
    await servicio.exigir(INTENTO);
    await fallar(servicio, INTENTO, 2);
    const bloqueo = (await errorDe(servicio.exigir(INTENTO))) as DemasiadosIntentosCuenta;
    expect(bloqueo.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(bloqueo.segundos).toBe(15 * 60 - 1);
    reloj.ahora = VENTANA_FALLOS_CUENTAS_MS;
    await servicio.exigir(INTENTO);
  });

  it('la cuenta se identifica por empresa y correo normalizado, y cada operación lleva sus propios contadores', async function () {
    const { servicio } = servicioConReloj();
    await fallar(servicio, INTENTO, 5);
    expect(
      await errorDe(servicio.exigir({ ...INTENTO, ip: '10.0.0.9', correo: ' ANA@Bodega.co ' })),
    ).toBeInstanceOf(DemasiadosIntentosCuenta);
    await servicio.exigir({ ...INTENTO, empresa: 'otra' });
    await servicio.exigir({ ...INTENTO, correo: 'otra@bodega.co' });
    await servicio.exigir({ ...INTENTO, operacion: 'reautenticacion' });
  });

  it('el límite por IP es independiente del de la cuenta y no bloquea otras IP', async function () {
    const { servicio } = servicioConReloj({
      ...CONFIGURADOS,
      LIMITES_CUENTAS_INICIO_SESION_POR_IP: '3',
    });
    await servicio.registrarFallo({ ...INTENTO, correo: 'a@bodega.co' });
    await servicio.registrarFallo({ ...INTENTO, correo: 'b@bodega.co' });
    await servicio.registrarFallo({ ...INTENTO, correo: 'c@bodega.co' });
    expect(await errorDe(servicio.exigir({ ...INTENTO, correo: 'd@bodega.co' }))).toBeInstanceOf(
      DemasiadosIntentosCuenta,
    );
    await servicio.exigir({ ...INTENTO, ip: '10.0.0.2', correo: 'd@bodega.co' });
  });

  it.each(['inicio_sesion', 'reautenticacion', 'verificacion_mfa', 'verificacion_correo'] as const)(
    'en %s ningún contador de la empresa bloquea otras cuentas, aunque quede la variable retirada (D224)',
    async function (operacion) {
      const nombre = `LIMITES_CUENTAS_${operacion.toUpperCase()}`;
      const { servicio } = servicioConReloj({
        [`${nombre}_POR_IP`]: '100',
        [`${nombre}_POR_OPERACION`]: '2',
      });
      for (let indice = 0; indice < 50; indice += 1) {
        const intento = {
          ...INTENTO,
          operacion,
          ip: `ip-${indice}`,
          correo: `${indice}@bodega.co`,
        };
        await servicio.exigir(intento);
        await servicio.registrarFallo(intento);
      }
      await servicio.exigir({ ...INTENTO, operacion });
    },
  );

  it.each(['registro_cliente', 'reclamo_perfil'] as const)(
    '%s conserva el límite de capacidad de la empresa y lo exige configurado (D224)',
    async function (operacion) {
      const nombre = `LIMITES_CUENTAS_${operacion.toUpperCase()}`;
      const { servicio } = servicioConReloj({
        [`${nombre}_POR_IP`]: '100',
        [`${nombre}_POR_OPERACION`]: '2',
      });
      const base = { ...INTENTO, operacion };
      await servicio.registrarFallo({ ...base, ip: 'a', correo: 'a@bodega.co' });
      await servicio.registrarFallo({ ...base, ip: 'b', correo: 'b@bodega.co' });
      expect(
        await errorDe(servicio.exigir({ ...base, ip: 'c', correo: 'c@bodega.co' })),
      ).toBeInstanceOf(DemasiadosIntentosCuenta);
      await servicio.exigir({ ...base, ip: 'c', correo: 'c@bodega.co', empresa: 'tercera' });
      await servicio.exigir({ ...base, ip: 'c', correo: 'c@bodega.co', soloVerificacion: true });

      const sinCapacidad = servicioConReloj({ [`${nombre}_POR_IP`]: '100' }).servicio;
      expect(await errorDe(sinCapacidad.exigir(base))).toBeInstanceOf(ServiceUnavailableException);
    },
  );

  it('responde igual exista o no la cuenta y no revela el correo', async function () {
    const { servicio } = servicioConReloj();
    const inexistente = { ...INTENTO, correo: 'no-existe@bodega.co' };
    await fallar(servicio, inexistente, 5);
    await fallar(servicio, INTENTO, 5);
    const a = (await errorDe(servicio.exigir(inexistente))) as DemasiadosIntentosCuenta;
    const b = (await errorDe(servicio.exigir(INTENTO))) as DemasiadosIntentosCuenta;
    expect(a.getResponse()).toEqual(b.getResponse());
    expect(JSON.stringify(a.getResponse())).not.toContain('no-existe');
  });

  it('un acierto borra solo el contador de la cuenta', async function () {
    const { servicio } = servicioConReloj({
      ...CONFIGURADOS,
      LIMITES_CUENTAS_INICIO_SESION_POR_IP: '6',
    });
    await fallar(servicio, INTENTO, 4);
    await servicio.registrarExito(INTENTO);
    await servicio.exigir(INTENTO);
    await fallar(servicio, INTENTO, 2);
    expect(await errorDe(servicio.exigir(INTENTO))).toBeInstanceOf(DemasiadosIntentosCuenta);
  });
});
