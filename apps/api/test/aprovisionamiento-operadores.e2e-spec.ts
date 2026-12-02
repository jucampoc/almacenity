import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import {
  ejecutarCli,
  SALIDA_CORRECTA,
  SALIDA_ERROR,
  VARIABLE_CONEXION_OPERADORES,
  type ConexionOperadores,
} from '../prisma/aprovisionamiento-operadores';
import { terminalFalsa } from '../prisma/terminal-falsa';
import { poolPropietario } from './propietario';

const MENSAJE_SIN_OPERADORES_ADMIN =
  'Las pruebas e2e necesitan DATABASE_URL_OPERADORES_ADMIN con el rol de aprovisionamiento de operadores de la base de pruebas. En local ejecuta "npm run test:e2e" desde la raíz del repositorio.';
const FRASE = 'lámpara verde sobre la mesa del patio';
const OTRA_FRASE = 'tres gatos duermen bajo el techo rojo';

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

  async function ejecutar(argumentos: string[], fragmentos: string[][]) {
    const terminal = terminalFalsa(fragmentos);
    const errores: string[] = [];
    const codigo = await ejecutarCli({
      argumentos,
      variables: {
        [VARIABLE_CONEXION_OPERADORES]: url,
        DATABASE_URL: process.env.DATABASE_URL,
        DATABASE_URL_MIGRACIONES: process.env.DATABASE_URL_MIGRACIONES,
        DATABASE_URL_PLATAFORMA: process.env.DATABASE_URL_PLATAFORMA,
      },
      entrada: terminal.entrada,
      salida: terminal.salida,
      errores: {
        write: function (texto: string) {
          errores.push(texto);
        },
      },
      conectar,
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
});
