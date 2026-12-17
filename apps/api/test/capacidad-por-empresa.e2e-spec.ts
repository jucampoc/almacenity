import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import { CORREO_TRANSACCIONAL } from './../src/comun/correo/correo-transaccional';
import { hashearContrasenaCuenta } from './../src/seguridad/contrasenas/contrasena-cuenta';
import { MENSAJE_RESTABLECIMIENTO_SOLICITADO } from './../src/seguridad/cuentas/mensajes-cuentas';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { MENSAJE_REGISTRO_SOLICITADO } from './../src/seguridad/registro-clientes/reglas-registro-clientes';
import { MENSAJE_RECLAMO_CODIGO_SOLICITADO } from './../src/ventas/compra/reglas-compra';
import { limpiarEmpresaB, sembrarEmpresaB } from './aislamiento/semilla-empresa-b';
import {
  cookieDeSesionCentral,
  entrarCentral,
  mensajesPara,
  peticionCentral,
  type SesionCentral,
} from './cuentas-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const DOMINIO = 'capacidad-empresas.prueba';
const PERFIL = 'Perfil de capacidad por empresa';
const CONTRASENA = 'clave-capacidad-e2e-1';
const GLOBAL = 12;
const EXCEDENTE = 11;
const VARIABLES: Record<string, string> = {
  CONFIAR_PROXY: '1',
  LIMITES_PLATAFORMA_ALMACEN: 'postgresql',
  LIMITES_CUENTAS_REGISTRO_CLIENTE_POR_OPERACION: '1',
  LIMITES_CUENTAS_RECLAMO_PERFIL_POR_OPERACION: '1',
  ENLACES_EMISIONES_POR_EMPRESA: '1',
  CORREO_CAPACIDAD_GLOBAL_POR_HORA: String(GLOBAL),
  CORREO_CAPACIDAD_EXCEDENTE_POR_HORA: String(EXCEDENTE),
};

const OPERACIONES = ['registro', 'restablecimiento', 'reclamo'] as const;
type Operacion = (typeof OPERACIONES)[number];
type Conteo = Record<Operacion, number>;

const ASUNTOS: Record<Operacion, RegExp> = {
  registro: /crear/i,
  restablecimiento: /^Restablece/,
  reclamo: /reclamar/,
};
const RESPUESTAS: Record<Operacion, string> = {
  registro: MENSAJE_REGISTRO_SOLICITADO,
  restablecimiento: MENSAJE_RESTABLECIMIENTO_SOLICITADO,
  reclamo: MENSAJE_RECLAMO_CODIGO_SOLICITADO,
};
const NINGUNO: Conteo = { registro: 0, restablecimiento: 0, reclamo: 0 };
const UNO: Conteo = { registro: 1, restablecimiento: 1, reclamo: 1 };

interface EmpresaDePrueba {
  id: number;
  codigo: string;
  reclamantes: SesionCentral[];
}

describe('Excedente de correos por empresa, destinatario y operación, por HTTP (D234, e2e)', function () {
  const anteriores: Record<string, string | undefined> = {};
  const salida: string[] = [];
  const espias: jest.SpyInstance[] = [];
  let instancias: NestExpressApplication[];
  let buzon: BuzonLocalCorreo;
  let contrasenaHash: string;
  let empresaA: EmpresaDePrueba;
  let empresaB: EmpresaDePrueba;
  let direcciones = 0;

  function correoNuevo(): string {
    return `persona.${randomBytes(6).toString('hex')}@${DOMINIO}`;
  }

  function ipNueva(): string {
    direcciones += 1;
    return `198.51.${Math.floor(direcciones / 250)}.${(direcciones % 250) + 1}`;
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

  async function esperarTareas(): Promise<void> {
    for (const instancia of instancias) {
      await instancia.get(TareasCuentasService).esperar();
    }
  }

  async function crearCuenta(empresaId: number, correo: string): Promise<void> {
    const prisma = clientePropietario();
    const { id } = await prisma.usuario.create({
      data: {
        nombre: 'Cliente ficticio',
        correo,
        contrasenaHash,
        ...(await asignacionDeRol('cliente', empresaId)),
      },
    });
    await prisma.usuario.update({ where: { id }, data: { correoVerificadoEn: new Date() } });
  }

  async function crearDestinatario(): Promise<string> {
    const correo = correoNuevo();
    for (const { id } of [empresaA, empresaB]) {
      await crearCuenta(id, correo);
      await clientePropietario().cliente.create({
        data: { empresaId: id, nombre: PERFIL, direccion: 'Calle 1', correoContacto: correo },
      });
    }
    return correo;
  }

  async function prepararEmpresa(id: number): Promise<EmpresaDePrueba> {
    const pool = poolPropietario();
    const { rows } = await pool.query<{ codigo: string | null }>(
      'SELECT codigo_empresa AS codigo FROM empresas WHERE id = $1',
      [id],
    );
    let codigo = rows[0].codigo;
    if (!codigo) {
      codigo = `capacidad-${randomBytes(4).toString('hex')}`;
      await pool.query(
        `INSERT INTO codigos_empresa (codigo, empresa_id, origen) VALUES ($1, $2, 'alta')`,
        [codigo, id],
      );
      await pool.query('UPDATE empresas SET codigo_empresa = $1 WHERE id = $2', [codigo, id]);
    }
    const reclamantes: SesionCentral[] = [];
    for (let indice = 0; indice < 3; indice += 1) {
      const correo = correoNuevo();
      await crearCuenta(id, correo);
      const respuesta = await entrarCentral(instancias[0], codigo, correo, CONTRASENA).expect(200);
      reclamantes.push({
        cookie: cookieDeSesionCentral(respuesta) as string,
        codigoEmpresa: codigo,
      });
    }
    return { id, codigo, reclamantes };
  }

  async function pedir(
    operacion: Operacion,
    empresa: EmpresaDePrueba,
    correo: string,
    reclamante: number,
    instancia = instancias[0],
  ): Promise<number> {
    const peticion =
      operacion === 'reclamo'
        ? peticionCentral(
            instancia,
            'post',
            '/api/ventas/compra/reclamos/correo',
            empresa.reclamantes[reclamante],
          ).send({ correo, confirmo: true })
        : peticionCentral(
            instancia,
            'post',
            operacion === 'registro'
              ? '/api/seguridad/registro-cliente'
              : '/api/seguridad/restablecimiento',
          ).send({ codigoEmpresa: empresa.codigo, correo });
    const respuesta = await peticion.set('X-Forwarded-For', ipNueva());
    expect(respuesta.text.toLowerCase()).not.toContain(DOMINIO);
    if (respuesta.status === 202) {
      expect(respuesta.body).toEqual({ mensaje: RESPUESTAS[operacion] });
    } else {
      expect(operacion).not.toBe('restablecimiento');
      expect(respuesta.status).toBe(429);
      expect((respuesta.body as { message: string }).message).toMatch(/^Demasiados intentos/);
    }
    return respuesta.status;
  }

  async function agotar(empresas: EmpresaDePrueba[]): Promise<void> {
    const correo = await crearDestinatario();
    for (const empresa of empresas) {
      for (const operacion of OPERACIONES) {
        expect(await pedir(operacion, empresa, correo, 2)).toBe(202);
      }
    }
    await esperarTareas();
    expect(recibidos(correo)).toEqual({
      registro: empresas.length,
      restablecimiento: empresas.length,
      reclamo: empresas.length,
    });
  }

  function recibidos(correo: string): Conteo {
    const conteo = { ...NINGUNO };
    for (const { asunto } of mensajesPara(buzon, correo)) {
      const operacion = OPERACIONES.find(function (una) {
        return ASUNTOS[una].test(asunto);
      });
      conteo[operacion as Operacion] += 1;
    }
    return conteo;
  }

  function enlacesDe(correo: string, codigo: string): number {
    return mensajesPara(buzon, correo).filter(function ({ asunto, texto }) {
      return ASUNTOS.restablecimiento.test(asunto) && texto.includes(`empresa=${codigo}#`);
    }).length;
  }

  async function rafaga(correo: string, empresas: EmpresaDePrueba[]): Promise<Conteo[]> {
    const antes = empresas.map(function ({ codigo }) {
      return enlacesDe(correo, codigo);
    });
    const conteos = await Promise.all(
      empresas.map(async function (empresa) {
        const conteo = { ...NINGUNO };
        await Promise.all(
          OPERACIONES.flatMap(function (operacion) {
            return [0, 1, 2, 3].map(async function (vez) {
              const variante = vez < 2 ? correo : correo.toUpperCase();
              const estado = await pedir(
                operacion,
                empresa,
                variante,
                vez % 2,
                instancias[vez < 2 ? 0 : 1],
              );
              conteo[operacion] += estado === 202 ? 1 : 0;
            });
          }),
        );
        return conteo;
      }),
    );
    await esperarTareas();
    return conteos.map(function (conteo, indice) {
      expect(conteo.restablecimiento).toBe(4);
      return {
        ...conteo,
        restablecimiento: enlacesDe(correo, empresas[indice].codigo) - antes[indice],
      };
    });
  }

  async function dejarPasar(minutos: number): Promise<void> {
    await poolPropietario().query(
      `UPDATE limites_plataforma SET inicio = inicio - $1::int * interval '1 minute',
         ultimo = ultimo - $1::int * interval '1 minute',
         vence_en = vence_en - $1::int * interval '1 minute'`,
      [minutos],
    );
  }

  async function exigirSinDatos(): Promise<void> {
    const { rows } = await poolPropietario().query<{ texto: string }>(
      'SELECT jsonb_agg(to_jsonb(l))::text AS texto FROM limites_plataforma l',
    );
    expect(rows[0].texto.toLowerCase()).not.toContain(DOMINIO);
    expect(salida.join('\n').toLowerCase()).not.toContain(DOMINIO);
  }

  async function limpiarCuentas(): Promise<void> {
    const pool = poolPropietario();
    const parametros = [`%@${DOMINIO}`];
    const cuentas = 'SELECT id FROM usuarios WHERE correo LIKE $1';
    for (const tabla of [
      'codigos_verificacion_cuenta',
      'enlaces_cuenta',
      'aceptaciones_cuenta',
      'sesiones_cuenta',
    ]) {
      await pool.query(`DELETE FROM ${tabla} WHERE usuario_id IN (${cuentas})`, parametros);
    }
    await pool.query('DELETE FROM clientes WHERE nombre = $1', [PERFIL]);
    await pool.query('DELETE FROM usuarios WHERE correo LIKE $1', parametros);
  }

  beforeAll(async function () {
    for (const [variable, valor] of Object.entries(VARIABLES)) {
      anteriores[variable] = process.env[variable];
      process.env[variable] = valor;
    }
    buzon = new BuzonLocalCorreo('test');
    instancias = [await crearInstancia(), await crearInstancia()];
    contrasenaHash = await hashearContrasenaCuenta(CONTRASENA);
    empresaA = await prepararEmpresa(1);
    empresaB = await prepararEmpresa((await sembrarEmpresaB(clientePropietario())).empresaId);
  });

  beforeEach(async function () {
    salida.length = 0;
    for (const metodo of ['log', 'warn', 'error'] as const) {
      espias.push(
        jest.spyOn(Logger.prototype, metodo).mockImplementation(function (...partes: unknown[]) {
          salida.push(partes.map(String).join(' '));
        }),
      );
    }
    await poolPropietario().query('DELETE FROM limites_plataforma');
  });

  afterEach(async function () {
    await esperarTareas();
    for (const espia of espias.splice(0)) {
      espia.mockRestore();
    }
  });

  afterAll(async function () {
    await poolPropietario().query('DELETE FROM limites_plataforma');
    await limpiarCuentas();
    await limpiarEmpresaB(clientePropietario());
    for (const instancia of instancias) {
      await instancia.close();
    }
    for (const [variable, valor] of Object.entries(anteriores)) {
      if (valor === undefined) {
        delete process.env[variable];
      } else {
        process.env[variable] = valor;
      }
    }
  });

  it('el mismo destinatario tiene un excedente por operación en cada empresa, también con pedidos simultáneos y de cuentas distintas', async function () {
    const correo = await crearDestinatario();

    await agotar([empresaA, empresaB]);
    expect(await rafaga(correo, [empresaA])).toEqual([UNO]);
    expect(recibidos(correo)).toEqual(UNO);

    await dejarPasar(61);
    await agotar([empresaA, empresaB]);
    expect(await rafaga(correo, [empresaA, empresaB])).toEqual([NINGUNO, UNO]);
    expect(recibidos(correo)).toEqual({ registro: 2, restablecimiento: 2, reclamo: 2 });

    await dejarPasar(24 * 60 - 61);
    await agotar([empresaA, empresaB]);
    expect(await rafaga(correo, [empresaA, empresaB])).toEqual([UNO, NINGUNO]);
    expect(recibidos(correo)).toEqual({ registro: 3, restablecimiento: 3, reclamo: 3 });
    await exigirSinDatos();
  }, 120_000);

  it('gastar el excedente de una operación no gasta el de las otras', async function () {
    const correo = await crearDestinatario();
    await agotar([empresaA]);
    const esperado = { ...NINGUNO };
    for (const operacion of OPERACIONES) {
      await pedir(operacion, empresaA, correo, 0);
      await pedir(operacion, empresaA, correo, 1);
      await esperarTareas();
      esperado[operacion] = 1;
      expect(recibidos(correo)).toEqual(esperado);
    }
  }, 60_000);

  it('el total global suma las dos empresas, detiene el excedente y no gasta el cupo del destinatario', async function () {
    const [correo, otro] = [await crearDestinatario(), await crearDestinatario()];
    const pedirOtro = async function () {
      const estados = [
        await pedir('registro', empresaA, otro, 0),
        await pedir('registro', empresaB, otro, 0),
        await pedir('restablecimiento', empresaA, otro, 0),
        await pedir('reclamo', empresaB, otro, 0),
      ];
      await esperarTareas();
      return estados;
    };
    await agotar([empresaA, empresaB]);
    expect(await rafaga(correo, [empresaA, empresaB])).toEqual([UNO, UNO]);

    expect(await pedirOtro()).toEqual([429, 429, 202, 429]);
    expect(recibidos(otro)).toEqual(NINGUNO);
    const alertas = salida.join('\n');
    expect(alertas).toContain('capacidad_global');
    expect(alertas).not.toContain('capacidad_excedente');

    await dejarPasar(61);
    await agotar([empresaA, empresaB]);
    expect(await pedirOtro()).toEqual([202, 202, 202, 202]);
    expect(recibidos(otro)).toEqual({ registro: 2, restablecimiento: 1, reclamo: 1 });
    await exigirSinDatos();
  }, 120_000);
});
