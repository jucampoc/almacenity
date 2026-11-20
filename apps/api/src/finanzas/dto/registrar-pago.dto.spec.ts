import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { MENSAJES_PAGO } from './mensajes-finanzas';
import { RegistrarPagoDto } from './registrar-pago.dto';

const BASE = {
  monto: 1000,
  medio: 'efectivo',
  claveIdempotencia: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
};

async function validar(datos: object) {
  const instancia = plainToInstance(RegistrarPagoDto, { ...BASE, ...datos });
  const errores = await validate(instancia, { stopAtFirstError: true });
  return {
    instancia,
    mensajes: errores.flatMap(function (error) {
      return Object.values(error.constraints ?? {});
    }),
  };
}

describe('RegistrarPagoDto: nota', function () {
  it('acepta la nota omitida o null', async function () {
    const omitida = await validar({});
    const nula = await validar({ nota: null });

    expect(omitida.mensajes).toEqual([]);
    expect(omitida.instancia.nota).toBeUndefined();
    expect(nula.mensajes).toEqual([]);
    expect(nula.instancia.nota).toBeNull();
  });

  it('recorta los espacios de la nota', async function () {
    const { instancia, mensajes } = await validar({ nota: '  Pagó en la tienda \n' });

    expect(mensajes).toEqual([]);
    expect(instancia.nota).toBe('Pagó en la tienda');
  });

  it('una nota solo con espacios queda vacía y es válida', async function () {
    const { instancia, mensajes } = await validar({ nota: '   \t ' });

    expect(mensajes).toEqual([]);
    expect(instancia.nota).toBe('');
  });

  it('acepta 500 caracteres después de recortar y rechaza 501', async function () {
    const limite = await validar({ nota: `  ${'a'.repeat(500)}  ` });
    const exceso = await validar({ nota: 'a'.repeat(501) });

    expect(limite.mensajes).toEqual([]);
    expect(limite.instancia.nota).toHaveLength(500);
    expect(exceso.mensajes).toEqual([MENSAJES_PAGO.notaLongitud]);
  });

  it.each([[123], [true], [['nota']], [{ texto: 'nota' }]])(
    'rechaza una nota que no es texto (%p)',
    async function (nota) {
      const { mensajes } = await validar({ nota });

      expect(mensajes).toEqual([MENSAJES_PAGO.notaTexto]);
    },
  );
});
