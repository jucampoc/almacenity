import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import {
  ejecutarCli,
  SALIDA_CORRECTA,
  SALIDA_ERROR,
  VARIABLE_CONEXION_OPERADORES,
  VARIABLE_ORIGEN_PLATAFORMA,
  type ConexionOperadores,
} from '../prisma/aprovisionamiento-operadores';
import {
  CanalNoConfigurado,
  CanalSimulado,
  type CanalCorreoOperadores,
} from '../src/plataforma/verificacion-correo/canal-correo';
import { calcularHashToken } from '../src/plataforma/verificacion-correo/token-verificacion';
import { terminalFalsa } from '../prisma/terminal-falsa';
import { poolPropietario } from './propietario';

const MENSAJE_SIN_OPERADORES_ADMIN =
  'Las pruebas e2e necesitan DATABASE_URL_OPERADORES_ADMIN con el rol de aprovisionamiento de operadores de la base de pruebas. En local ejecuta "npm run test:e2e" desde la raíz del repositorio.';
const FRASE = 'lámpara verde sobre la mesa del patio';
const OTRA_FRASE = 'tres gatos duermen bajo el techo rojo';
const ORIGEN = 'https://admin.almacenity.test';
const PATRON_ENLACE =
  /^https:\/\/admin\.almacenity\.test\/verificar-correo#token=([A-Za-z0-9_-]{43})$/;

interface Fila {
  nombre: string;
  correo: string;
  verificado: Date | null;
  hash: string;
  activo: boolean;
  version: number;
}

function correoUnico(prefijo: string): string {
  return `${prefijo}.${randomBytes(6).toString('hex')}@prueba.co`;
}

interface Token {
  hash: string;
  vigencia: number;
  usado: Date | null;
  revocado: Date | null;
}

async function tokensPorCorreo(correo: string): Promise<Token[]> {
  const { rows } = await poolPropietario().query<Token>(
    `SELECT v.token_hash AS "hash", extract(epoch FROM v.vence_en - v.creado_en)::int AS "vigencia",
            v.usado_en AS "usado", v.revocado_en AS "revocado"
     FROM verificaciones_correo_operador v
     JOIN operadores_plataforma o ON o.id = v.operador_id
     WHERE lower(o.correo) = lower($1)
     ORDER BY v.id`,
    [correo],
  );
  return rows;
}

function tokenDelEnlace(enlace: string): string {
  const coincidencia = PATRON_ENLACE.exec(enlace);
  if (!coincidencia) {
    throw new Error('El enlace no tiene el formato esperado.');
  }
  return coincidencia[1];
}

async function operadorPorCorreo(correo: string): Promise<Fila[]> {
  const { rows } = await poolPropietario().query<Fila>(
    `SELECT nombre, correo, correo_verificado_en AS "verificado", contrasena_hash AS "hash",
            activo, version_credencial AS "version"
     FROM operadores_plataforma WHERE lower(correo) = lower($1)`,
    [correo],
  );
  return rows;
}

describe('Aprovisionamiento de operadores (e2e)', function () {
  const url = process.env[VARIABLE_CONEXION_OPERADORES];
  const rolesConectados: string[] = [];

  beforeAll(function () {
    if (!url || new URL(url).pathname !== new URL(process.env.DATABASE_URL ?? '').pathname) {
      throw new Error(MENSAJE_SIN_OPERADORES_ADMIN);
    }
  });

  async function conectar(direccion: string): Promise<ConexionOperadores> {
    const cliente = new pg.Client({ connectionString: direccion });
    await cliente.connect();
    const { rows } = await cliente.query<{ rol: string }>('SELECT current_user::text AS "rol"');
    rolesConectados.push(rows[0].rol);
    return cliente;
  }

  async function ejecutar(
    argumentos: string[],
    fragmentos: string[][],
    canal: CanalCorreoOperadores = new CanalSimulado(),
  ) {
    const terminal = terminalFalsa(fragmentos);
    const errores: string[] = [];
    const codigo = await ejecutarCli({
      argumentos,
      variables: {
        [VARIABLE_CONEXION_OPERADORES]: url,
        DATABASE_URL: process.env.DATABASE_URL,
        DATABASE_URL_MIGRACIONES: process.env.DATABASE_URL_MIGRACIONES,
        DATABASE_URL_PLATAFORMA: process.env.DATABASE_URL_PLATAFORMA,
        [VARIABLE_ORIGEN_PLATAFORMA]: ORIGEN,
      },
      entrada: terminal.entrada,
      salida: terminal.salida,
      errores: {
        write: function (texto: string) {
          errores.push(texto);
        },
      },
      conectar,
      crearCanal: function () {
        return canal;
      },
    });
    return { codigo, texto: terminal.salida.texto() + errores.join(''), errores: errores.join('') };
  }

  function sinSecretos(texto: string, hashes: string[]) {
    const credenciales = new URL(url as string);
    expect(texto).not.toContain(FRASE);
    expect(texto).not.toContain(OTRA_FRASE);
    expect(texto).not.toContain(decodeURIComponent(credenciales.password));
    expect(texto).not.toContain(decodeURIComponent(credenciales.username));
    expect(texto).not.toContain('postgresql://');
    expect(texto).not.toContain('$argon2id$');
    for (const hash of hashes) {
      expect(texto).not.toContain(hash);
    }
  }

  it('crea, restablece y desactiva con el rol de aprovisionamiento, subiendo la versión de credencial', async function () {
    const correo = correoUnico('ciclo');

    const creado = await ejecutar(
      ['crear', '--correo', ` ${correo.toUpperCase()} `, '--nombre', ' Operadora de prueba '],
      [[`${FRASE}\r`], [`${FRASE}\r`]],
    );
    const [trasCrear] = await operadorPorCorreo(correo);
    const restablecido = await ejecutar(
      ['restablecer', '--correo', correo],
      [[`${OTRA_FRASE}\r`], [`${OTRA_FRASE}\r`]],
    );
    const [trasRestablecer] = await operadorPorCorreo(correo);
    const desactivado = await ejecutar(['desactivar', '--correo', correo], []);
    const [trasDesactivar] = await operadorPorCorreo(correo);
    const repetido = await ejecutar(['desactivar', '--correo', correo], []);
    const [trasRepetir] = await operadorPorCorreo(correo);

    expect([creado.codigo, restablecido.codigo, desactivado.codigo, repetido.codigo]).toEqual([
      SALIDA_CORRECTA,
      SALIDA_CORRECTA,
      SALIDA_CORRECTA,
      SALIDA_CORRECTA,
    ]);
    expect(trasCrear).toMatchObject({
      nombre: 'Operadora de prueba',
      correo,
      verificado: null,
      activo: true,
      version: 1,
    });
    expect(trasCrear.hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(trasRestablecer).toMatchObject({ verificado: null, activo: true, version: 2 });
    expect(trasRestablecer.hash).toMatch(/^\$argon2id\$/);
    expect(trasRestablecer.hash).not.toBe(trasCrear.hash);
    expect(trasDesactivar).toMatchObject({ activo: false, version: 3, hash: trasRestablecer.hash });
    expect(trasRepetir).toEqual(trasDesactivar);
    expect(repetido.texto).toContain('ya estaba desactivado');
    expect(rolesConectados.length).toBeGreaterThan(0);
    expect(new Set(rolesConectados)).toEqual(
      new Set([decodeURIComponent(new URL(url as string).username)]),
    );
    sinSecretos(creado.texto + restablecido.texto + desactivado.texto + repetido.texto, [
      trasCrear.hash,
      trasRestablecer.hash,
    ]);
  });

  it('asigna y retira permisos de plataforma solo del catálogo, sin cambiar la versión de credencial', async function () {
    const correo = correoUnico('permisos');
    await ejecutar(
      ['crear', '--correo', correo, '--nombre', 'Operadora con permisos'],
      [[`${FRASE}\r`], [`${FRASE}\r`]],
    );
    async function permisos() {
      const { rows } = await poolPropietario().query<{ permisos: string[]; version: number }>(
        'SELECT permisos, version_credencial AS "version" FROM operadores_plataforma WHERE correo = $1',
        [correo],
      );
      return rows[0];
    }
    expect(await permisos()).toEqual({ permisos: [], version: 1 });

    const asignado = await ejecutar(
      [
        'permisos',
        '--correo',
        correo,
        '--permisos',
        'plataforma.empresas.ver, plataforma.empresas.crear,plataforma.empresas.ver',
      ],
      [],
    );
    expect(asignado.codigo).toBe(SALIDA_CORRECTA);
    expect(await permisos()).toEqual({
      permisos: ['plataforma.empresas.crear', 'plataforma.empresas.ver'],
      version: 1,
    });

    for (const lista of [
      'permisos.administrar',
      'plataforma.empresas.ver,usuarios.gestionar',
      '',
    ]) {
      const rechazado = await ejecutar(['permisos', '--correo', correo, '--permisos', lista], []);
      expect(rechazado.codigo).toBe(SALIDA_ERROR);
      expect(rechazado.errores).toContain('Permisos no reconocidos');
    }
    expect((await permisos()).permisos).toEqual([
      'plataforma.empresas.crear',
      'plataforma.empresas.ver',
    ]);

    const inexistente = await ejecutar(
      ['permisos', '--correo', correoUnico('nadie'), '--permisos', 'ninguno'],
      [],
    );
    expect(inexistente.codigo).toBe(SALIDA_ERROR);

    const retirado = await ejecutar(['permisos', '--correo', correo, '--permisos', 'ninguno'], []);
    expect(retirado.codigo).toBe(SALIDA_CORRECTA);
    expect(retirado.texto).toContain('sin permisos de plataforma');
    expect(await permisos()).toEqual({ permisos: [], version: 1 });
  });

  it('un duplicado por correo normalizado falla sin cambiar nada', async function () {
    const correo = correoUnico('duplicado');
    await ejecutar(
      ['crear', '--correo', correo, '--nombre', 'Original'],
      [[`${FRASE}\r`], [`${FRASE}\r`]],
    );
    const antes = await operadorPorCorreo(correo);

    const duplicado = await ejecutar(
      ['crear', '--correo', `  ${correo.toUpperCase()}`, '--nombre', 'Copia'],
      [[`${OTRA_FRASE}\r`], [`${OTRA_FRASE}\r`]],
    );
    const despues = await operadorPorCorreo(correo);

    expect(antes).toHaveLength(1);
    expect(duplicado.codigo).toBe(SALIDA_ERROR);
    expect(duplicado.errores).toBe('Ya existe un operador con ese correo. No se cambió nada.\n');
    expect(despues).toEqual(antes);
    sinSecretos(duplicado.texto, [antes[0].hash]);
  });

  it('restablecer o desactivar un correo inexistente no crea ni cambia filas', async function () {
    const correo = correoUnico('inexistente');

    const restablecido = await ejecutar(
      ['restablecer', '--correo', correo],
      [[`${FRASE}\r`], [`${FRASE}\r`]],
    );
    const desactivado = await ejecutar(['desactivar', '--correo', correo], []);

    expect([restablecido.errores, desactivado.errores]).toEqual([
      'No existe un operador con ese correo.\n',
      'No existe un operador con ese correo.\n',
    ]);
    expect(await operadorPorCorreo(correo)).toEqual([]);
  });

  it('una contraseña débil no llega a la base', async function () {
    const correo = correoUnico('debil');

    const resultado = await ejecutar(
      ['crear', '--correo', correo, '--nombre', 'Débil'],
      [['passwordpassword\r'], ['passwordpassword\r']],
    );

    expect(resultado.codigo).toBe(SALIDA_ERROR);
    expect(resultado.errores).not.toContain('passwordpassword');
    expect(await operadorPorCorreo(correo)).toEqual([]);
  });

  it('crear guarda solo el hash del token enviado por el canal, con vencimiento a 24 horas', async function () {
    const correo = correoUnico('emision');
    const canal = new CanalSimulado();

    const creado = await ejecutar(
      ['crear', '--correo', correo, '--nombre', 'Emisión'],
      [[`${FRASE}\r`], [`${FRASE}\r`]],
      canal,
    );
    const tokens = await tokensPorCorreo(correo);

    expect(creado.codigo).toBe(SALIDA_CORRECTA);
    expect(canal.enviados).toHaveLength(1);
    expect(canal.enviados[0].destinatario).toBe(correo);
    const token = tokenDelEnlace(canal.enviados[0].enlace);
    expect(tokens).toEqual([
      { hash: calcularHashToken(token), vigencia: 86400, usado: null, revocado: null },
    ]);
    expect(tokens[0].hash).not.toContain(token);
    expect(creado.texto).not.toContain(token);
    expect(creado.texto).not.toContain(tokens[0].hash);
    expect(creado.texto).not.toContain('verificar-correo');
  });

  it('reenviar revoca el token anterior y crea uno nuevo que es el único vigente', async function () {
    const correo = correoUnico('reenvio');
    const canal = new CanalSimulado();
    await ejecutar(
      ['crear', '--correo', correo, '--nombre', 'Reenvío'],
      [[`${FRASE}\r`], [`${FRASE}\r`]],
      canal,
    );

    const reenviado = await ejecutar(['reenviar-verificacion', '--correo', correo], [], canal);
    const tokens = await tokensPorCorreo(correo);
    const [operador] = await operadorPorCorreo(correo);

    expect(reenviado.codigo).toBe(SALIDA_CORRECTA);
    expect(canal.enviados).toHaveLength(2);
    const primero = tokenDelEnlace(canal.enviados[0].enlace);
    const segundo = tokenDelEnlace(canal.enviados[1].enlace);
    expect(segundo).not.toBe(primero);
    expect(tokens).toHaveLength(2);
    expect(tokens[0]).toMatchObject({ hash: calcularHashToken(primero), usado: null });
    expect(tokens[0].revocado).toBeInstanceOf(Date);
    expect(tokens[1]).toEqual({
      hash: calcularHashToken(segundo),
      vigencia: 86400,
      usado: null,
      revocado: null,
    });
    expect(operador.verificado).toBeNull();
    expect(reenviado.texto).not.toContain(segundo);
    expect(reenviado.texto).not.toContain(tokens[1].hash);
  });

  it('no envía correo a un operador inactivo, verificado o inexistente y no cambia sus tokens', async function () {
    const inactivo = correoUnico('reenvio.inactivo');
    const verificado = correoUnico('reenvio.verificado');
    const inexistente = correoUnico('reenvio.inexistente');
    for (const correo of [inactivo, verificado]) {
      await ejecutar(
        ['crear', '--correo', correo, '--nombre', 'Sin reenvío'],
        [[`${FRASE}\r`], [`${FRASE}\r`]],
      );
    }
    await ejecutar(['desactivar', '--correo', inactivo], []);
    await poolPropietario().query(
      'UPDATE operadores_plataforma SET correo_verificado_en = now() WHERE correo = $1',
      [verificado],
    );
    const antes = [await tokensPorCorreo(inactivo), await tokensPorCorreo(verificado)];
    const canal = new CanalSimulado();

    const resultados = [];
    for (const correo of [inactivo, verificado, inexistente]) {
      resultados.push(await ejecutar(['reenviar-verificacion', '--correo', correo], [], canal));
    }

    expect(
      resultados.map(function (resultado) {
        return resultado.codigo;
      }),
    ).toEqual([SALIDA_ERROR, SALIDA_ERROR, SALIDA_ERROR]);
    expect(
      resultados.map(function (resultado) {
        return resultado.errores;
      }),
    ).toEqual([
      'El operador está desactivado: no se envía verificación. No se cambió nada.\n',
      'El correo del operador ya está verificado: no se envía verificación. No se cambió nada.\n',
      'No existe un operador con ese correo.\n',
    ]);
    expect(canal.enviados).toEqual([]);
    expect([await tokensPorCorreo(inactivo), await tokensPorCorreo(verificado)]).toEqual(antes);
    expect(await operadorPorCorreo(inexistente)).toEqual([]);
  });

  it('si el canal falla, el operador queda sin verificar, nada se filtra y un nuevo reenvío funciona', async function () {
    const correo = correoUnico('fallo');

    const creado = await ejecutar(
      ['crear', '--correo', correo, '--nombre', 'Fallo'],
      [[`${FRASE}\r`], [`${FRASE}\r`]],
      new CanalNoConfigurado(),
    );
    const trasCrear = await tokensPorCorreo(correo);
    const reenvioFallido = await ejecutar(
      ['reenviar-verificacion', '--correo', correo],
      [],
      new CanalNoConfigurado(),
    );
    const trasReenvioFallido = await tokensPorCorreo(correo);
    const canal = new CanalSimulado();
    const reenviado = await ejecutar(['reenviar-verificacion', '--correo', correo], [], canal);
    const trasReenviar = await tokensPorCorreo(correo);
    const [operador] = await operadorPorCorreo(correo);

    expect([creado.codigo, reenvioFallido.codigo, reenviado.codigo]).toEqual([
      SALIDA_ERROR,
      SALIDA_ERROR,
      SALIDA_CORRECTA,
    ]);
    expect(creado.errores).toContain('Reenvíalo con el comando reenviar-verificacion.');
    expect(reenvioFallido.errores).toContain('Vuelve a ejecutar reenviar-verificacion.');
    expect(operador).toMatchObject({ verificado: null, activo: true });
    expect(trasCrear).toHaveLength(1);
    expect(trasReenvioFallido).toHaveLength(2);
    expect(trasReenviar).toHaveLength(3);
    expect(
      trasReenviar.map(function (token) {
        return token.revocado === null;
      }),
    ).toEqual([false, false, true]);
    expect(trasReenviar[2].hash).toBe(calcularHashToken(tokenDelEnlace(canal.enviados[0].enlace)));
    const texto = creado.texto + reenvioFallido.texto;
    sinSecretos(texto, [
      operador.hash,
      ...trasReenvioFallido.map(function (token) {
        return token.hash;
      }),
    ]);
    expect(texto).not.toContain(correo);
    expect(texto).not.toContain('verificar-correo');
    expect(texto).not.toContain('token=');
  });
});
