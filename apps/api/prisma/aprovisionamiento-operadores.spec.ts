import {
  analizarArgumentos,
  CONTRASENAS_COMUNES,
  derivarArgon2id,
  ejecutarCli,
  ErrorAprovisionamiento,
  hashearContrasena,
  normalizarCorreo,
  normalizarNombre,
  SALIDA_CORRECTA,
  SALIDA_ERROR,
  validarContrasena,
  VARIABLE_CONEXION_OPERADORES,
  type ConexionOperadores,
} from './aprovisionamiento-operadores';
import { terminalFalsa } from './terminal-falsa';

const FRASE = 'cuarto azul junto a la bodega del rio';
const URL_OPERADORES = 'postgresql://rol_operadores:clave-de-operadores@localhost:5432/base_prueba';
const FORMATO_PHC = /^\$argon2id\$v=19\$m=19456,t=2,p=1\$([A-Za-z0-9+/]{22})\$([A-Za-z0-9+/]{43})$/;

function mensajeDe(operacion: () => unknown): string {
  try {
    operacion();
  } catch (error) {
    expect(error).toBeInstanceOf(ErrorAprovisionamiento);
    return (error as Error).message;
  }
  throw new Error('Debía fallar');
}

function conexionFalsa(respuestas: { rows: unknown[] }[] | Error) {
  const consultas: { texto: string; valores: unknown[] }[] = [];
  const conexion = {
    query: jest.fn(function (texto: string, valores: unknown[]) {
      consultas.push({ texto, valores });
      if (respuestas instanceof Error) {
        return Promise.reject(respuestas);
      }
      return Promise.resolve(respuestas.shift() ?? { rows: [] });
    }),
    end: jest.fn(function () {
      return Promise.resolve();
    }),
  };
  return { conexion: conexion as unknown as ConexionOperadores & typeof conexion, consultas };
}

describe('aprovisionamiento de operadores', function () {
  describe('correo y nombre', function () {
    it('normaliza el correo a minúsculas y sin espacios en los extremos', function () {
      expect(normalizarCorreo('  Ana.Operadora@Ejemplo.CO ')).toBe('ana.operadora@ejemplo.co');
    });

    it.each([
      '',
      'a@',
      'sin-arroba.co',
      'dos@@ejemplo.co',
      'con espacio@ejemplo.co',
      `${'a'.repeat(250)}@x.co`,
    ])('rechaza el correo "%s"', function (correo) {
      expect(
        mensajeDe(function () {
          return normalizarCorreo(correo);
        }),
      ).toMatch(/correo no es válido/);
    });

    it('recorta el nombre y exige de 1 a 80 caracteres', function () {
      expect(normalizarNombre('  Ana Operadora ')).toBe('Ana Operadora');
      expect(
        mensajeDe(function () {
          return normalizarNombre('   ');
        }),
      ).toMatch(/de 1 a 80/);
      expect(
        mensajeDe(function () {
          return normalizarNombre('n'.repeat(81));
        }),
      ).toMatch(/de 1 a 80/);
    });
  });

  describe('política de contraseñas (D27)', function () {
    it('acepta una frase larga, con espacios y sin reglas de composición', function () {
      expect(function () {
        validarContrasena(FRASE);
      }).not.toThrow();
      expect(function () {
        validarContrasena('ñandú cantando bajito');
      }).not.toThrow();
    });

    it('acepta 15 caracteres y hasta 128, y rechaza 14 o más de 128', function () {
      expect(function () {
        validarContrasena('k7w pradera sol');
      }).not.toThrow();
      expect(function () {
        validarContrasena('x'.repeat(63) + 'y'.repeat(65));
      }).not.toThrow();
      expect(
        mensajeDe(function () {
          validarContrasena('k7w pradera so');
        }),
      ).toMatch(/al menos 15/);
      expect(
        mensajeDe(function () {
          validarContrasena('x'.repeat(64) + 'y'.repeat(65));
        }),
      ).toMatch(/máximo 128/);
    });

    it('cuenta caracteres, no bytes', function () {
      expect(
        mensajeDe(function () {
          validarContrasena('ñ'.repeat(14));
        }),
      ).toMatch(/al menos 15/);
    });

    it.each([
      ...CONTRASENAS_COMUNES,
      'PasswordPassword',
      'password password',
      'Correct Horse Battery Staple',
      'aaaaaaaaaaaaaaaaaaaa',
    ])('rechaza la contraseña común o comprometida "%s"', function (contrasena) {
      expect(
        mensajeDe(function () {
          validarContrasena(contrasena);
        }),
      ).toMatch(/común o conocida/);
    });

    it('el mensaje de rechazo no incluye la contraseña', function () {
      const mensaje = mensajeDe(function () {
        validarContrasena('passwordpassword');
      });

      expect(mensaje).not.toContain('passwordpassword');
    });
  });

  describe('hash Argon2id', function () {
    it('produce un hash PHC argon2id con los parámetros fijados y sal aleatoria', async function () {
      const primero = await hashearContrasena(FRASE);
      const segundo = await hashearContrasena(FRASE);

      expect(primero).toMatch(FORMATO_PHC);
      expect(segundo).toMatch(FORMATO_PHC);
      expect(segundo).not.toBe(primero);
      expect(primero).not.toContain(FRASE);
    });

    it('el hash corresponde a la contraseña normalizada con NFKC y no a otra', async function () {
      const hash = await hashearContrasena('ｆｒａｓｅ de prueba larga');
      const [, sal, derivada] = FORMATO_PHC.exec(hash) as RegExpExecArray;
      const salBuffer = Buffer.from(sal, 'base64');

      const misma = await derivarArgon2id('frase de prueba larga', salBuffer);
      const otra = await derivarArgon2id('frase de prueba largo', salBuffer);

      expect(misma.toString('base64').replace(/=+$/, '')).toBe(derivada);
      expect(otra.toString('base64').replace(/=+$/, '')).not.toBe(derivada);
    });
  });

  describe('argumentos', function () {
    it('reconoce crear, restablecer y desactivar con sus opciones', function () {
      expect(
        analizarArgumentos(['crear', '--correo', ' Ana@Ejemplo.co', '--nombre', ' Ana ']),
      ).toEqual({
        comando: 'crear',
        correo: 'ana@ejemplo.co',
        nombre: 'Ana',
      });
      expect(analizarArgumentos(['restablecer', '--correo', 'ana@ejemplo.co'])).toEqual({
        comando: 'restablecer',
        correo: 'ana@ejemplo.co',
      });
      expect(analizarArgumentos(['desactivar', '--correo', 'ana@ejemplo.co'])).toEqual({
        comando: 'desactivar',
        correo: 'ana@ejemplo.co',
      });
    });

    it.each([
      [
        '--contrasena',
        ['crear', '--correo', 'a@b.co', '--nombre', 'A', '--contrasena', 'secreto-largo-123'],
      ],
      ['--password', ['restablecer', '--correo', 'a@b.co', '--password', 'secreto-largo-123']],
      ['--clave', ['restablecer', '--clave', 'secreto-largo-123', '--correo', 'a@b.co']],
    ])(
      'rechaza la contraseña como argumento (%s) sin repetir su valor',
      function (_opcion, argumentos) {
        const mensaje = mensajeDe(function () {
          return analizarArgumentos(argumentos);
        });

        expect(mensaje).toMatch(/nunca se pasa como argumento/);
        expect(mensaje).not.toContain('secreto-largo-123');
      },
    );

    it.each([
      [['borrar', '--correo', 'a@b.co'], /Comando no reconocido/],
      [['reactivar', '--correo', 'a@b.co'], /Comando no reconocido/],
      [[], /Comando no reconocido/],
      [['crear', '--correo', 'a@b.co'], /Falta --nombre/],
      [['restablecer'], /Falta --correo/],
      [['restablecer', '--correo'], /Falta el valor de --correo/],
      [['desactivar', '--correo', 'a@b.co', '--nombre', 'A'], /Opción no reconocida/],
      [['desactivar', '--correo', 'a@b.co', '--correo', 'c@d.co'], /Opción no reconocida/],
      [['desactivar', '--correo', 'a@b.co', 'valor-suelto-oculto'], /Opción no reconocida/],
    ])('rechaza %j', function (argumentos, esperado) {
      const mensaje = mensajeDe(function () {
        return analizarArgumentos(argumentos);
      });

      expect(mensaje).toMatch(esperado);
      expect(mensaje).not.toContain('valor-suelto-oculto');
    });
  });

  describe('ejecutarCli', function () {
    function entorno(
      argumentos: string[],
      fragmentos: string[][],
      conexion: ConexionOperadores,
      variables: Record<string, string | undefined> = {
        [VARIABLE_CONEXION_OPERADORES]: URL_OPERADORES,
      },
      interactiva = true,
    ) {
      const terminal = terminalFalsa(fragmentos, interactiva);
      const errores: string[] = [];
      const conectar = jest.fn(function () {
        return Promise.resolve(conexion);
      });
      return {
        terminal,
        errores,
        conectar,
        valores: {
          argumentos,
          variables,
          entrada: terminal.entrada,
          salida: terminal.salida,
          errores: {
            write: function (texto: string) {
              errores.push(texto);
            },
          },
          conectar,
        },
      };
    }

    function sinSecretos(texto: string, hash?: string) {
      expect(texto).not.toContain(FRASE);
      expect(texto).not.toContain('clave-de-operadores');
      expect(texto).not.toContain('rol_operadores');
      expect(texto).not.toContain('postgresql://');
      expect(texto).not.toContain('$argon2id$');
      if (hash) {
        expect(texto).not.toContain(hash);
      }
    }

    it('crea el operador con el hash, sin verificar el correo, y no muestra secretos', async function () {
      const { conexion, consultas } = conexionFalsa([{ rows: [{ id: 7 }] }]);
      const prueba = entorno(
        ['crear', '--correo', ' Ana@Ejemplo.co ', '--nombre', 'Ana'],
        [[`${FRASE}\r`], [`${FRASE}\r`]],
        conexion,
      );

      const codigo = await ejecutarCli(prueba.valores);

      expect(codigo).toBe(SALIDA_CORRECTA);
      expect(prueba.conectar).toHaveBeenCalledWith(URL_OPERADORES);
      expect(consultas).toHaveLength(1);
      expect(consultas[0].texto).toMatch(/INSERT INTO operadores_plataforma/);
      expect(consultas[0].texto).not.toMatch(/correo_verificado_en/);
      const [nombre, correo, hash] = consultas[0].valores as string[];
      expect([nombre, correo]).toEqual(['Ana', 'ana@ejemplo.co']);
      expect(hash).toMatch(FORMATO_PHC);
      expect(conexion.end.mock.calls).toHaveLength(1);
      const salida = prueba.terminal.salida.texto() + prueba.errores.join('');
      expect(salida).toContain(
        'Operador #7 creado con el correo ana@ejemplo.co, pendiente de verificar.',
      );
      sinSecretos(salida, hash);
    });

    it('restablece la contraseña y sube la versión de credencial', async function () {
      const { conexion, consultas } = conexionFalsa([{ rows: [{ id: 7, version: 3 }] }]);
      const prueba = entorno(
        ['restablecer', '--correo', 'ana@ejemplo.co'],
        [[`${FRASE}\r`], [`${FRASE}\r`]],
        conexion,
      );

      expect(await ejecutarCli(prueba.valores)).toBe(SALIDA_CORRECTA);
      expect(consultas[0].texto).toMatch(/version_credencial = version_credencial \+ 1/);
      expect(consultas[0].valores[0]).toBe('ana@ejemplo.co');
      expect(consultas[0].valores[1]).toMatch(FORMATO_PHC);
      const salida = prueba.terminal.salida.texto();
      expect(salida).toContain('Versión de credencial 3');
      sinSecretos(salida, consultas[0].valores[1] as string);
    });

    it('desactiva sin pedir contraseña y sube la versión de credencial', async function () {
      const { conexion, consultas } = conexionFalsa([{ rows: [{ id: 7, version: 2 }] }]);
      const prueba = entorno(['desactivar', '--correo', 'ana@ejemplo.co'], [], conexion);

      expect(await ejecutarCli(prueba.valores)).toBe(SALIDA_CORRECTA);
      expect(consultas[0].texto).toMatch(
        /SET activo = false, version_credencial = version_credencial \+ 1/,
      );
      expect(prueba.terminal.entrada.setRawMode.mock.calls).toEqual([]);
      expect(prueba.terminal.salida.texto()).toContain(
        'Operador #7 desactivado. Versión de credencial 2',
      );
    });

    it('rechaza la ejecución no interactiva antes de pedir contraseña o conectarse', async function () {
      const { conexion } = conexionFalsa([]);
      const prueba = entorno(
        ['crear', '--correo', 'ana@ejemplo.co', '--nombre', 'Ana'],
        [[`${FRASE}\r`]],
        conexion,
        undefined,
        false,
      );

      expect(await ejecutarCli(prueba.valores)).toBe(SALIDA_ERROR);
      expect(prueba.errores.join('')).toMatch(/terminal interactiva/);
      expect(prueba.conectar).not.toHaveBeenCalled();
      expect(prueba.terminal.entrada.setRawMode.mock.calls).toEqual([]);
    });

    it('también rechaza desactivar sin terminal interactiva', async function () {
      const { conexion } = conexionFalsa([]);
      const prueba = entorno(
        ['desactivar', '--correo', 'ana@ejemplo.co'],
        [],
        conexion,
        undefined,
        false,
      );

      expect(await ejecutarCli(prueba.valores)).toBe(SALIDA_ERROR);
      expect(prueba.conectar).not.toHaveBeenCalled();
    });

    it('sin DATABASE_URL_OPERADORES_ADMIN no usa las demás URL ni se conecta', async function () {
      const { conexion } = conexionFalsa([]);
      const prueba = entorno(['desactivar', '--correo', 'ana@ejemplo.co'], [], conexion, {
        DATABASE_URL: URL_OPERADORES,
        DATABASE_URL_MIGRACIONES: URL_OPERADORES,
        DATABASE_URL_PLATAFORMA: URL_OPERADORES,
      });

      expect(await ejecutarCli(prueba.valores)).toBe(SALIDA_ERROR);
      expect(prueba.conectar).not.toHaveBeenCalled();
      expect(prueba.errores.join('')).toMatch(/Define DATABASE_URL_OPERADORES_ADMIN/);
    });

    it('con una URL inválida no la muestra', async function () {
      const { conexion } = conexionFalsa([]);
      const prueba = entorno(['desactivar', '--correo', 'ana@ejemplo.co'], [], conexion, {
        [VARIABLE_CONEXION_OPERADORES]: 'no es url clave-de-operadores',
      });

      expect(await ejecutarCli(prueba.valores)).toBe(SALIDA_ERROR);
      sinSecretos(prueba.errores.join(''));
      expect(prueba.conectar).not.toHaveBeenCalled();
    });

    it('si las contraseñas no coinciden no se conecta ni muestra ninguna', async function () {
      const { conexion } = conexionFalsa([]);
      const prueba = entorno(
        ['restablecer', '--correo', 'ana@ejemplo.co'],
        [[`${FRASE}\r`], [`${FRASE} otra\r`]],
        conexion,
      );

      expect(await ejecutarCli(prueba.valores)).toBe(SALIDA_ERROR);
      expect(prueba.errores.join('')).toMatch(/no coinciden/);
      expect(prueba.conectar).not.toHaveBeenCalled();
      sinSecretos(prueba.terminal.salida.texto() + prueba.errores.join(''));
    });

    it('si la contraseña es débil no se conecta', async function () {
      const { conexion } = conexionFalsa([]);
      const prueba = entorno(
        ['restablecer', '--correo', 'ana@ejemplo.co'],
        [['passwordpassword\r'], ['passwordpassword\r']],
        conexion,
      );

      expect(await ejecutarCli(prueba.valores)).toBe(SALIDA_ERROR);
      expect(prueba.conectar).not.toHaveBeenCalled();
      expect(prueba.errores.join('')).not.toContain('passwordpassword');
    });

    it('los errores de la base muestran solo el código, nunca su mensaje ni su detalle', async function () {
      const error = Object.assign(new Error(`fallo con ${URL_OPERADORES}`), {
        code: '23514',
        detail: 'Failing row contains (1, Ana, ana@ejemplo.co, $argon2id$v=19$...)',
      });
      const { conexion } = conexionFalsa(error);
      const prueba = entorno(
        ['crear', '--correo', 'ana@ejemplo.co', '--nombre', 'Ana'],
        [[`${FRASE}\r`], [`${FRASE}\r`]],
        conexion,
      );

      expect(await ejecutarCli(prueba.valores)).toBe(SALIDA_ERROR);
      expect(prueba.errores.join('')).toBe('No se pudo completar la operación (código 23514).\n');
      expect(conexion.end.mock.calls).toHaveLength(1);
    });

    it('un fallo al conectarse no muestra la URL ni el usuario', async function () {
      const prueba = entorno(
        ['desactivar', '--correo', 'ana@ejemplo.co'],
        [],
        conexionFalsa([]).conexion,
      );
      prueba.conectar.mockRejectedValue(
        Object.assign(new Error('password authentication failed for user "rol_operadores"'), {
          code: '28P01',
        }),
      );

      expect(await ejecutarCli(prueba.valores)).toBe(SALIDA_ERROR);
      expect(prueba.errores.join('')).toBe('No se pudo completar la operación (código 28P01).\n');
    });

    it('cancelar con Ctrl+C no se conecta', async function () {
      const { conexion } = conexionFalsa([]);
      const prueba = entorno(
        ['restablecer', '--correo', 'ana@ejemplo.co'],
        [['frase\u0003']],
        conexion,
      );

      expect(await ejecutarCli(prueba.valores)).toBe(SALIDA_ERROR);
      expect(prueba.errores.join('')).toBe('Operación cancelada.\n');
      expect(prueba.conectar).not.toHaveBeenCalled();
    });

    it('un correo duplicado informa el conflicto sin cambiar nada', async function () {
      const { conexion } = conexionFalsa(Object.assign(new Error('duplicado'), { code: '23505' }));
      const prueba = entorno(
        ['crear', '--correo', 'ana@ejemplo.co', '--nombre', 'Ana'],
        [[`${FRASE}\r`], [`${FRASE}\r`]],
        conexion,
      );

      expect(await ejecutarCli(prueba.valores)).toBe(SALIDA_ERROR);
      expect(prueba.errores.join('')).toBe(
        'Ya existe un operador con ese correo. No se cambió nada.\n',
      );
    });

    it('restablecer o desactivar un correo inexistente lo informa', async function () {
      const { conexion } = conexionFalsa([{ rows: [] }, { rows: [] }]);
      const prueba = entorno(['desactivar', '--correo', 'nadie@ejemplo.co'], [], conexion);

      expect(await ejecutarCli(prueba.valores)).toBe(SALIDA_ERROR);
      expect(prueba.errores.join('')).toBe('No existe un operador con ese correo.\n');
    });

    it('desactivar un operador ya inactivo no cambia nada', async function () {
      const { conexion } = conexionFalsa([{ rows: [] }, { rows: [{ id: 7, version: 4 }] }]);
      const prueba = entorno(['desactivar', '--correo', 'ana@ejemplo.co'], [], conexion);

      expect(await ejecutarCli(prueba.valores)).toBe(SALIDA_CORRECTA);
      expect(prueba.terminal.salida.texto()).toContain('ya estaba desactivado. No se cambió nada.');
    });
  });
});
