import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import {
  CapacidadAgotada,
  CapacidadCorreoService,
  type ReservaCapacidad,
} from './../src/seguridad/capacidad-correo/capacidad-correo.service';
import { CORREO_TRANSACCIONAL } from './../src/comun/correo/correo-transaccional';
import { hashearContrasenaCuenta } from './../src/seguridad/contrasenas/contrasena-cuenta';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { ACEPTACIONES_E2E, enlaceRecibido, mensajesPara, peticionCentral } from './cuentas-e2e';
import { desactivarMfaAutomatico, reactivarMfaAutomatico } from './mfa-automatico-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const DOMINIO = 'capacidad-e2e.prueba';
const CONTRASENA = 'clave-del-titular-1';
const CONTRASENA_NUEVA = 'clave-del-titular-2';
const OTRA = 'clave-de-un-tercero';
const CAPACIDAD = 4;
const EXCEDENTE = 3;
const GLOBAL = 9;
const OPERACIONES = ['registro_cliente', 'restablecimiento_contrasena', 'reclamo_perfil'];
const VARIABLES: Record<string, string> = {
  CONFIAR_PROXY: '1',
  LIMITES_PLATAFORMA_ALMACEN: 'postgresql',
  LIMITES_CUENTAS_REGISTRO_CLIENTE_POR_OPERACION: String(CAPACIDAD),
  ENLACES_EMISIONES_POR_IP: '6',
  ENLACES_EMISIONES_POR_EMPRESA: String(CAPACIDAD),
  CORREO_CAPACIDAD_GLOBAL_POR_HORA: String(GLOBAL),
  CORREO_CAPACIDAD_EXCEDENTE_POR_HORA: String(EXCEDENTE),
  DETECCION_BLOQUEOS_VENTANA_MINUTOS: '60',
  DETECCION_BLOQUEOS_POR_CUENTA: '2',
  DETECCION_VENTANA_MINUTOS: '30',
  DETECCION_IDENTIFICADORES_POR_ORIGEN: '6',
  DETECCION_ORIGENES_POR_EMPRESA: '20',
};

type Alerta = Record<string, unknown>;

describe('Capacidad del correo y detección de accesos (D227, D229 y D230, e2e)', function () {
  const anteriores: Record<string, string | undefined> = {};
  const alertas: Alerta[] = [];
  let instancias: NestExpressApplication[];
  let buzon: BuzonLocalCorreo;
  let codigoEmpresa: string;
  let direcciones = 0;
  let espia: jest.SpyInstance;

  function ipNueva(): string {
    direcciones += 1;
    return `203.0.${Math.floor(direcciones / 250)}.${(direcciones % 250) + 1}`;
  }

  function correoNuevo(): string {
    return `persona.${randomBytes(6).toString('hex')}@${DOMINIO}`;
  }

  async function crearInstancia(): Promise<NestExpressApplication> {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(buzon)
      .compile();
    const instancia = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(instancia);
    await instancia.init();
    return instancia;
  }

  function enviar(ruta: string, cuerpo: object, ip = ipNueva(), instancia = instancias[0]) {
    return peticionCentral(instancia, 'post', `/api/seguridad/${ruta}`)
      .set('X-Forwarded-For', ip)
      .send({ codigoEmpresa, ...cuerpo });
  }

  async function esperarTareas(): Promise<void> {
    for (const instancia of instancias) {
      await instancia.get(TareasCuentasService).esperar();
    }
  }

  async function crearCuentas(cantidad: number): Promise<string[]> {
    const prisma = clientePropietario();
    const contrasenaHash = await hashearContrasenaCuenta(CONTRASENA);
    const correos: string[] = [];
    for (let indice = 0; indice < cantidad; indice += 1) {
      const correo = correoNuevo();
      const { id } = await prisma.usuario.create({
        data: {
          nombre: 'Titular ficticio',
          correo,
          contrasenaHash,
          ...(await asignacionDeRol('empacador')),
        },
      });
      await prisma.usuario.update({ where: { id }, data: { correoVerificadoEn: new Date() } });
      correos.push(correo);
    }
    return correos;
  }

  function recibidos(correos: string[]): number[] {
    return correos.map(function (correo) {
      return mensajesPara(buzon, correo).length;
    });
  }

  function suma(valores: number[]): number {
    return valores.reduce(function (total, valor) {
      return total + valor;
    }, 0);
  }

  async function dejarPasar(minutos: number): Promise<void> {
    await poolPropietario().query(
      `UPDATE limites_plataforma SET inicio = inicio - $1::int * interval '1 minute',
         ultimo = ultimo - $1::int * interval '1 minute',
         vence_en = vence_en - $1::int * interval '1 minute'`,
      [minutos],
    );
  }

  async function totales(): Promise<Record<string, number>> {
    const { rows } = await poolPropietario().query<{ tipo: string; total: number }>(
      `SELECT tipo::text, sum(total)::int AS total FROM detecciones_acceso
       WHERE operacion = 'inicio_sesion' GROUP BY tipo`,
    );
    return Object.fromEntries(
      rows.map(function (fila) {
        return [fila.tipo, fila.total];
      }),
    );
  }

  function detecciones(): unknown[] {
    return alertas
      .filter(function (alerta) {
        return alerta.alerta === 'deteccion_acceso';
      })
      .map(function (alerta) {
        return alerta.tipo;
      });
  }

  async function bloquear(correo: string): Promise<void> {
    for (let vez = 0; vez < 5; vez += 1) {
      await enviar('entrada', { correo, contrasena: OTRA }).expect(401);
      await poolPropietario().query(
        `UPDATE limites_plataforma SET ultimo = greatest(inicio, ultimo - interval '3 seconds'),
           inicio = inicio - interval '3 seconds'`,
      );
    }
    await enviar('entrada', { correo, contrasena: CONTRASENA }).expect(429);
    await esperarTareas();
  }

  beforeAll(async function () {
    desactivarMfaAutomatico();
    for (const [variable, valor] of Object.entries(VARIABLES)) {
      anteriores[variable] = process.env[variable];
      process.env[variable] = valor;
    }
    buzon = new BuzonLocalCorreo('test');
    instancias = [await crearInstancia(), await crearInstancia()];
    const empresa = await clientePropietario().empresa.findUniqueOrThrow({ where: { id: 1 } });
    codigoEmpresa = empresa.codigoEmpresa as string;
    await poolPropietario().query('DELETE FROM limites_plataforma');
  });

  beforeEach(async function () {
    alertas.length = 0;
    espia = jest.spyOn(Logger.prototype, 'error').mockImplementation(function (texto: unknown) {
      alertas.push(JSON.parse(String(texto)) as Alerta);
    });
    await poolPropietario().query('TRUNCATE detecciones_acceso');
  });

  afterEach(async function () {
    await esperarTareas();
    espia.mockRestore();
    await poolPropietario().query('DELETE FROM limites_plataforma');
  });

  afterAll(async function () {
    for (const tabla of ['enlaces_cuenta', 'aceptaciones_cuenta', 'sesiones_cuenta']) {
      await poolPropietario().query(
        `DELETE FROM ${tabla} WHERE usuario_id IN (SELECT id FROM usuarios WHERE correo LIKE $1)`,
        [`%@${DOMINIO}`],
      );
    }
    await poolPropietario().query('DELETE FROM usuarios WHERE correo LIKE $1', [`%@${DOMINIO}`]);
    for (const instancia of instancias) {
      await instancia.close();
    }
    reactivarMfaAutomatico();
    for (const [variable, valor] of Object.entries(anteriores)) {
      if (valor === undefined) {
        delete process.env[variable];
      } else {
        process.env[variable] = valor;
      }
    }
  });

  it('un correo que repite pedidos no deja sin restablecimiento a las demás cuentas de la empresa (D229)', async function () {
    const [insistente, ...demas] = await crearCuentas(1 + EXCEDENTE);
    for (let vez = 0; vez < 5; vez += 1) {
      await enviar('restablecimiento', { correo: insistente }).expect(202);
      await esperarTareas();
    }
    expect(recibidos([insistente])).toEqual([CAPACIDAD]);
    const respuestas = [];
    for (const correo of demas) {
      respuestas.push(await enviar('restablecimiento', { correo }).expect(202));
      await esperarTareas();
    }
    expect(recibidos(demas)).toEqual(Array<number>(EXCEDENTE).fill(1));
    const inventado = await enviar('restablecimiento', { correo: correoNuevo() }).expect(202);
    for (const respuesta of respuestas) {
      expect(respuesta.body).toEqual(inventado.body);
    }
    const { token } = enlaceRecibido(buzon, demas[0]);
    await enviar('restablecimiento/completar', { token, contrasena: CONTRASENA_NUEVA }).expect(200);
    await enviar('entrada', {
      correo: demas[0],
      contrasena: CONTRASENA_NUEVA,
      aceptaciones: ACEPTACIONES_E2E,
    }).expect(200);
    await enviar('entrada', {
      correo: demas[1],
      contrasena: CONTRASENA,
      aceptaciones: ACEPTACIONES_E2E,
    }).expect(200);
  }, 60_000);

  it('con pedidos simultáneos en dos instancias reparte sin pasar los topes y favorece a quien no ha recibido (D229)', async function () {
    const cuentas = await crearCuentas(10);
    const pedidos = cuentas.flatMap(function (correo, indice) {
      return [0, 1].map(function (vez) {
        return enviar(
          'restablecimiento',
          { correo },
          ipNueva(),
          instancias[(indice + vez) % instancias.length],
        ).expect(202);
      });
    });
    await Promise.all(pedidos);
    await esperarTareas();
    const total = suma(recibidos(cuentas));
    expect(total).toBeGreaterThanOrEqual(CAPACIDAD);
    expect(total).toBeLessThanOrEqual(CAPACIDAD + EXCEDENTE);

    await poolPropietario().query('DELETE FROM limites_plataforma');
    const [insistente, ...nuevas] = await crearCuentas(1 + EXCEDENTE + 2);
    for (let vez = 0; vez < CAPACIDAD; vez += 1) {
      await enviar('restablecimiento', { correo: insistente }).expect(202);
    }
    await esperarTareas();
    await Promise.all(
      [insistente, ...nuevas].map(function (correo, indice) {
        return enviar('restablecimiento', { correo }, ipNueva(), instancias[indice % 2]).expect(
          202,
        );
      }),
    );
    await esperarTareas();
    expect(recibidos([insistente])).toEqual([CAPACIDAD]);
    expect(suma(recibidos(nuevas))).toBe(EXCEDENTE);
    expect(Math.max(...recibidos(nuevas))).toBe(1);
  }, 60_000);

  async function agotarEmpresa(): Promise<void> {
    for (const correo of await crearCuentas(CAPACIDAD)) {
      await enviar('restablecimiento', { correo }).expect(202);
    }
    await esperarTareas();
  }

  it('cada destinatario recibe un solo correo del excedente en 24 horas, también con pedidos simultáneos (D232)', async function () {
    const [correo] = await crearCuentas(1);
    const rafaga = async function () {
      await Promise.all(
        Array.from({ length: 4 }, function (_valor, indice) {
          return enviar('restablecimiento', { correo }, ipNueva(), instancias[indice % 2]).expect(
            202,
          );
        }),
      );
      await esperarTareas();
      return recibidos([correo])[0];
    };
    await agotarEmpresa();
    expect(await rafaga()).toBe(1);
    await dejarPasar(61);
    await agotarEmpresa();
    expect(await rafaga()).toBe(1);
    await dejarPasar(24 * 60 - 61);
    await agotarEmpresa();
    expect(await rafaga()).toBe(2);
  }, 60_000);

  async function reservarALaVez(
    reservas: Pick<ReservaCapacidad, 'operacion' | 'empresa' | 'destinatario' | 'limite'>[],
  ): Promise<Record<string, number>> {
    const resultados = await Promise.allSettled(
      reservas.map(function (reserva, indice) {
        return instancias[indice % 2].get(CapacidadCorreoService).reservar({
          ...reserva,
          clave: `prueba:${reserva.operacion}:${reserva.empresa}`,
          ventanaMs: 3_600_000,
          admiteExcedente: true,
          enviaCorreo: true,
        });
      }),
    );
    const aceptadas: Record<string, number> = {};
    resultados.forEach(function (resultado, indice) {
      if (resultado.status === 'fulfilled') {
        const { empresa, operacion } = reservas[indice];
        const clave = `${empresa}:${operacion}`;
        aceptadas[clave] = (aceptadas[clave] ?? 0) + 1;
      } else {
        expect(resultado.reason).toBeInstanceOf(CapacidadAgotada);
      }
    });
    return aceptadas;
  }

  it('el cupo del destinatario es atómico e independiente por empresa y operación, y solo guarda su HMAC (D234)', async function () {
    const destinatario = correoNuevo();
    const rafaga = function (empresas: string[]) {
      return reservarALaVez(
        Array.from({ length: 6 }, function (_valor, vez) {
          return empresas.flatMap(function (empresa) {
            return OPERACIONES.map(function (operacion) {
              return {
                operacion,
                empresa,
                destinatario: `${' '.repeat(vez)}${destinatario}`,
                limite: 0,
              };
            });
          });
        }).flat(),
      );
    };
    const unaPorOperacion = function (empresa: string) {
      return Object.fromEntries(
        OPERACIONES.map(function (operacion) {
          return [`${empresa}:${operacion}`, 1];
        }),
      );
    };
    expect(await rafaga(['1001'])).toEqual(unaPorOperacion('1001'));
    await dejarPasar(61);
    expect(await rafaga(['1001', '1002'])).toEqual(unaPorOperacion('1002'));
    await dejarPasar(61);
    expect(await rafaga(['1001', '1002'])).toEqual({});
    const { rows } = await poolPropietario().query<{ texto: string; dias: number }>(
      `SELECT jsonb_agg(to_jsonb(l))::text AS texto,
         count(*) FILTER (WHERE vence_en - inicio = interval '24 hours')::int AS dias
       FROM limites_plataforma l`,
    );
    expect(rows[0].dias).toBe(2 * OPERACIONES.length);
    expect(rows[0].texto).not.toContain(destinatario);
    expect(rows[0].texto).not.toContain(DOMINIO);
  });

  it('el total global acota a todas las empresas juntas, también al excedente y con pedidos simultáneos (D234)', async function () {
    const destinatario = correoNuevo();
    const enEmpresas = function (cantidad: number, desde: number, limite: number) {
      return Array.from({ length: cantidad }, function (_valor, indice) {
        return {
          operacion: 'reclamo_perfil',
          empresa: String(desde + indice),
          destinatario,
          limite,
        };
      });
    };
    expect(suma(Object.values(await reservarALaVez(enEmpresas(GLOBAL - 2, 2000, 1))))).toBe(
      GLOBAL - 2,
    );
    expect(suma(Object.values(await reservarALaVez(enEmpresas(EXCEDENTE, 3000, 0))))).toBe(2);
    expect(await reservarALaVez(enEmpresas(6, 4000, 1))).toEqual({});
  });

  it('en el registro, una IP no gasta la capacidad de las demás y el total de correos tiene tope (D229)', async function () {
    const ip = ipNueva();
    for (let vez = 0; vez < CAPACIDAD; vez += 1) {
      await enviar('registro-cliente', { correo: correoNuevo() }, ip).expect(202);
    }
    await enviar('registro-cliente', { correo: correoNuevo() }, ip).expect(429);
    const ajenas = await Promise.all(
      Array.from({ length: 6 }, function (_valor, indice) {
        return enviar(
          'registro-cliente',
          { correo: correoNuevo() },
          ipNueva(),
          instancias[indice % 2],
        );
      }),
    );
    expect(
      ajenas.filter(function (respuesta) {
        return respuesta.status === 202;
      }),
    ).toHaveLength(EXCEDENTE);

    const cuentas = await crearCuentas(4);
    for (const correo of cuentas) {
      await enviar('restablecimiento', { correo }).expect(202);
      await esperarTareas();
    }
    expect(suma(recibidos(cuentas))).toBe(GLOBAL - CAPACIDAD - EXCEDENTE);
    expect(
      alertas.map(function (alerta) {
        return alerta.dimension;
      }),
    ).toEqual(
      expect.arrayContaining(['capacidad_empresa', 'capacidad_excedente', 'capacidad_global']),
    );
    await enviar('entrada', {
      correo: cuentas[0],
      contrasena: CONTRASENA,
      aceptaciones: ACEPTACIONES_E2E,
    }).expect(200);
  }, 60_000);

  it('el excedente no evita el límite por IP ni el global, y un rechazo no gasta el cupo del destinatario (D232)', async function () {
    const [correo, otra] = await crearCuentas(2);
    const ip = ipNueva();
    for (let vez = 0; vez < 6; vez += 1) {
      await enviar('restablecimiento', { correo: correoNuevo() }, ip).expect(202);
    }
    await agotarEmpresa();
    await enviar('restablecimiento', { correo }, ip).expect(429);
    await esperarTareas();
    expect(recibidos([correo])).toEqual([0]);
    await enviar('restablecimiento', { correo }).expect(202);
    await esperarTareas();
    expect(recibidos([correo])).toEqual([1]);

    const capacidad = instancias[0].get(CapacidadCorreoService);
    for (let vez = CAPACIDAD + 1; vez < GLOBAL; vez += 1) {
      await capacidad.reservarGlobal('separacion_perfil');
    }
    await enviar('restablecimiento', { correo: otra }).expect(202);
    await esperarTareas();
    expect(recibidos([otra])).toEqual([0]);
    await dejarPasar(61);
    await agotarEmpresa();
    await enviar('restablecimiento', { correo: otra }).expect(202);
    await esperarTareas();
    expect(recibidos([otra])).toEqual([1]);
  }, 60_000);

  it('el bloqueo repetido de una cuenta se cuenta y alerta, sin tocar a las demás (D227)', async function () {
    const [titular, vecina] = await crearCuentas(2);
    await bloquear(titular);
    await enviar('entrada', {
      correo: vecina,
      contrasena: CONTRASENA,
      aceptaciones: ACEPTACIONES_E2E,
    }).expect(200);
    expect((await totales()).bloqueo_cuenta).toBe(1);
    expect(detecciones()).not.toContain('bloqueos_repetidos');

    await poolPropietario().query(
      `UPDATE limites_plataforma SET inicio = inicio - interval '16 minutes',
         ultimo = ultimo - interval '16 minutes', vence_en = vence_en - interval '16 minutes'`,
    );
    await bloquear(titular);
    expect(await totales()).toEqual({ bloqueo_cuenta: 2, bloqueos_repetidos: 1 });
    expect(detecciones()).toContain('bloqueos_repetidos');
    await enviar('entrada', {
      correo: vecina,
      contrasena: CONTRASENA,
      aceptaciones: ACEPTACIONES_E2E,
    }).expect(200);
    const { rows } = await poolPropietario().query<{ texto: string }>(
      `SELECT (SELECT coalesce(jsonb_agg(to_jsonb(d)), '[]') FROM detecciones_acceso d)::text
         || (SELECT jsonb_agg(to_jsonb(l)) FROM limites_plataforma l)::text AS texto`,
    );
    for (const dato of [titular, DOMINIO, '203.0.', codigoEmpresa]) {
      expect(rows[0].texto).not.toContain(dato);
      expect(JSON.stringify(alertas)).not.toContain(dato);
    }
  }, 60_000);

  it('detecta muchos identificadores desde una IP y muchas IP contra una empresa, y nadie más queda bloqueado (D230)', async function () {
    const [titular] = await crearCuentas(1);
    const ip = ipNueva();
    for (let vez = 0; vez < 8; vez += 1) {
      await enviar('entrada', { correo: correoNuevo(), contrasena: OTRA }, ip).expect(401);
    }
    await esperarTareas();
    expect(await totales()).toEqual({ identificadores_por_origen: 1 });

    await Promise.all(
      Array.from({ length: 30 }, function (_valor, indice) {
        return enviar(
          'entrada',
          { correo: correoNuevo(), contrasena: OTRA },
          ipNueva(),
          instancias[indice % 2],
        ).expect(401);
      }),
    );
    await esperarTareas();
    expect(await totales()).toEqual({ identificadores_por_origen: 1, origenes_por_empresa: 1 });
    expect([...detecciones()].sort()).toEqual([
      'identificadores_por_origen',
      'origenes_por_empresa',
    ]);
    await enviar('entrada', {
      correo: titular,
      contrasena: CONTRASENA,
      aceptaciones: ACEPTACIONES_E2E,
    }).expect(200);
    await enviar(
      'entrada',
      { correo: titular, contrasena: CONTRASENA, aceptaciones: ACEPTACIONES_E2E },
      ip,
    ).expect(200);
    await dejarPasar(31);
    await enviar('entrada', { correo: correoNuevo(), contrasena: OTRA }, ip).expect(401);
    await esperarTareas();
    expect(await totales()).toEqual({ identificadores_por_origen: 1, origenes_por_empresa: 1 });
  }, 60_000);

  it('la tabla de detecciones solo suma de uno en uno y no admite datos sueltos', async function () {
    const pool = poolPropietario();
    await pool.query(`SELECT sumar_deteccion_acceso('bloqueo_cuenta', 'inicio_sesion')`);
    for (const consulta of [
      'UPDATE detecciones_acceso SET total = total + 2',
      'DELETE FROM detecciones_acceso',
      `SELECT sumar_deteccion_acceso('bloqueo_cuenta', 'ana@correo.prueba')`,
    ]) {
      await expect(pool.query(consulta)).rejects.toMatchObject({ code: '23514' });
    }
    expect(await totales()).toEqual({ bloqueo_cuenta: 1 });
  });
});
