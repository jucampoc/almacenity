import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { ConfigModule } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ConexionPlataformaModule } from './../src/plataforma/conexion/conexion-plataforma.module';
import {
  hashDeIdentificadorSesion,
  SesionesPlataformaService,
} from './../src/plataforma/sesiones/sesiones-plataforma.service';
import { poolPropietario } from './propietario';

const HASH_CONTRASENA = '$argon2id$v=19$m=19456,t=2,p=1$c2FsLWRlLXBydWViYQ$aGFzaC1kZS1wcnVlYmE';

async function crearOperador(prefijo: string): Promise<number> {
  const { rows } = await poolPropietario().query<{ id: number }>(
    `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, actualizado_en)
     VALUES ('Operador del servicio', $1, $2, now(), now()) RETURNING id`,
    [`${prefijo}.${randomBytes(6).toString('hex')}@prueba.co`, HASH_CONTRASENA],
  );
  return rows[0].id;
}

describe('Servicio de sesiones de plataforma (e2e)', function () {
  let modulo: TestingModule;
  let servicio: SesionesPlataformaService;
  const escrito: string[] = [];
  const registros: jest.SpyInstance[] = [];

  beforeAll(async function () {
    modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), ConexionPlataformaModule],
      providers: [SesionesPlataformaService],
    }).compile();
    await modulo.init();
    servicio = modulo.get(SesionesPlataformaService);
  });

  beforeEach(function () {
    escrito.length = 0;
    function capturar(...argumentos: unknown[]) {
      escrito.push(JSON.stringify(argumentos));
    }
    for (const metodo of ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'] as const) {
      registros.push(jest.spyOn(Logger.prototype, metodo).mockImplementation(capturar));
      registros.push(jest.spyOn(Logger, metodo).mockImplementation(capturar));
    }
    for (const metodo of ['log', 'error', 'warn', 'info', 'debug'] as const) {
      registros.push(jest.spyOn(console, metodo).mockImplementation(capturar));
    }
  });

  afterEach(function () {
    for (const registro of registros) {
      registro.mockRestore();
    }
    registros.length = 0;
  });

  afterAll(async function () {
    await modulo.close();
  });

  it('ciclo completo: crear, validar, cerrar y revocar, con dos dispositivos, sin guardar el identificador', async function () {
    const operador = await crearOperador('ciclo.servicio');
    const primera = await servicio.crear(operador);
    const segunda = await servicio.crear(operador);
    const tercera = await servicio.crear(operador);
    if (!primera || !segunda || !tercera) {
      throw new Error('Las sesiones debían crearse');
    }

    const validada = await servicio.validar(primera.identificador);
    const cerrada = await servicio.cerrar(primera.identificador);
    const trasCerrar = await servicio.validar(primera.identificador);
    const segundaSigue = await servicio.validar(segunda.identificador);
    const revocadas = await servicio.revocarTodas(segunda.identificador);
    const trasRevocar = [
      await servicio.validar(segunda.identificador),
      await servicio.validar(tercera.identificador),
    ];
    const { rows } = await poolPropietario().query<{ hash: string }>(
      'SELECT identificador_hash AS "hash" FROM sesiones_operador WHERE operador_id = $1 ORDER BY id',
      [operador],
    );

    expect(validada).toEqual({
      operadorId: operador,
      versionCredencial: 1,
      mfaCompletado: false,
      venceEn: expect.any(Date) as Date,
    });
    expect(cerrada).toBe(true);
    expect(trasCerrar).toBeNull();
    expect(segundaSigue).not.toBeNull();
    expect(revocadas).toBe(2);
    expect(trasRevocar).toEqual([null, null]);
    expect(
      rows.map(function (fila) {
        return fila.hash;
      }),
    ).toEqual(
      [primera, segunda, tercera].map(function (sesion) {
        return hashDeIdentificadorSesion(sesion.identificador);
      }),
    );
    const texto = JSON.stringify(rows) + escrito.join('');
    for (const sesion of [primera, segunda, tercera]) {
      expect(texto).not.toContain(sesion.identificador);
    }
    expect(escrito).toEqual([]);
  });

  it('un cambio de versión de credencial invalida la sesión con el mismo resultado genérico', async function () {
    const operador = await crearOperador('version.servicio');
    const sesion = await servicio.crear(operador);
    if (!sesion) {
      throw new Error('La sesión debía crearse');
    }
    await poolPropietario().query(
      'UPDATE operadores_plataforma SET version_credencial = version_credencial + 1 WHERE id = $1',
      [operador],
    );

    expect(await servicio.validar(sesion.identificador)).toBeNull();
    expect(await servicio.validar('identificador-inexistente-con-formato-xxxxxx')).toBeNull();
    expect(await servicio.crear(-1)).toBeNull();
  });
});
