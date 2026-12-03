import type pg from 'pg';
import {
  auditar,
  auditarIdentidades,
  clasificarTelefono,
  codigoDeSalida,
  enmascararCandidato,
  enmascararCorreo,
  enmascararTelefono,
  ErrorAuditoria,
  ESTADO_REQUIERE_REVISION,
  ESTADO_SIN_HALLAZGOS,
  MENSAJES_AUDITORIA,
  normalizarCorreo,
  OPCIONES_SOLO_LECTURA,
  SALIDA_REQUIERE_REVISION,
  SALIDA_SIN_HALLAZGOS,
  type CuentaActual,
} from './auditoria-identidades';

function cuenta(
  empresaId: number,
  usuarioId: number,
  telefono: string,
  correo: string | null = null,
): CuentaActual {
  return { empresaId, usuarioId, clase: 'empleado', activo: true, telefono, correo };
}

function ids(grupo: { usuarios: { usuarioId: number }[] }): number[] {
  return grupo.usuarios.map(function (miembro) {
    return miembro.usuarioId;
  });
}

describe('clasificación de teléfonos', function () {
  it.each([
    ['+573001234567', '+573001234567'],
    ['+57 300 123-4567', '+573001234567'],
    ['+1 (202) 555.0100', '+12025550100'],
  ])('%s tiene prefijo internacional y se convierte sin inferir país', function (valor, e164) {
    expect(clasificarTelefono(valor)).toEqual({ categoria: 'internacional', e164 });
  });

  it.each(['3001234567', '300 123 4567', '(300)123-4567'])(
    '%s tiene 10 dígitos: +57 es solo un candidato',
    function (valor) {
      expect(clasificarTelefono(valor)).toEqual({
        categoria: 'nacional_candidato_57',
        candidato: '+573001234567',
      });
    },
  );

  it.each(['573001234567', '1234567', '30012345678', '300abc4567', '+0573001234567', '', '+'])(
    '%s tiene formato no reconocido',
    function (valor) {
      expect(clasificarTelefono(valor)).toEqual({ categoria: 'formato_no_reconocido' });
    },
  );
});

describe('normalización y enmascarado', function () {
  it('normaliza el correo como la API: espacios y minúsculas', function () {
    expect(normalizarCorreo('  Ana@Ejemplo.COM ')).toBe('ana@ejemplo.com');
    expect(normalizarCorreo('   ')).toBeNull();
    expect(normalizarCorreo(null)).toBeNull();
  });

  it('enmascara teléfonos dejando solo los dos últimos dígitos', function () {
    expect(enmascararTelefono('3001234567')).toBe('***67');
    expect(enmascararTelefono('+57 300 123 4567')).toBe('+***67');
    expect(enmascararTelefono('123')).toBe('***');
    expect(enmascararCandidato('+573001234567')).toBe('+57***67');
  });

  it('enmascara correos sin mostrar usuario ni dominio completos', function () {
    expect(enmascararCorreo('ana.perez@ejemplo.com.co')).toBe('a***@e***.co');
    expect(enmascararCorreo('sin-arroba')).toBe('***');
    expect(enmascararCorreo('@ejemplo.com')).toBe('***');
  });
});

describe('agrupación de hallazgos', function () {
  it('sin cuentas ni repeticiones queda sin hallazgos y sale con 0', function () {
    const resultado = auditar([cuenta(1, 1, '+573001234567', 'a@x.com')]);

    expect(resultado.estado).toBe(ESTADO_SIN_HALLAZGOS);
    expect(codigoDeSalida(resultado)).toBe(SALIDA_SIN_HALLAZGOS);
    expect(resultado.revisado).toEqual({ empresas: 1, usuarios: 1, usuariosConCorreo: 1 });
  });

  it('cuenta las empresas con los valores distintos de empresa_id', function () {
    const resultado = auditar([
      cuenta(1, 1, '+573000000001'),
      cuenta(1, 2, '+573000000002'),
      cuenta(7, 3, '+573000000003'),
    ]);

    expect(resultado.revisado.empresas).toBe(2);
  });

  it('solo confirma conflictos de teléfonos internacionales iguales en E.164', function () {
    const resultado = auditar([
      cuenta(1, 1, '+1 202 555 0100'),
      cuenta(2, 2, '+12025550100'),
      cuenta(2, 3, '+12025550199'),
    ]);

    expect(resultado.telefonos.conflictosConfirmados).toHaveLength(1);
    expect(ids(resultado.telefonos.conflictosConfirmados[0])).toEqual([1, 2]);
    expect(resultado.telefonos.conflictosConfirmados[0]).toMatchObject({
      entreEmpresas: true,
      empresas: [1, 2],
    });
    expect(codigoDeSalida(resultado)).toBe(SALIDA_REQUIERE_REVISION);
  });

  it('una coincidencia que depende de +57 es posible conflicto, nunca confirmado', function () {
    const resultado = auditar([
      cuenta(1, 1, '3001234567'),
      cuenta(2, 2, '300 123 4567'),
      cuenta(3, 3, '+573001234567'),
    ]);

    expect(resultado.telefonos.conflictosConfirmados).toEqual([]);
    expect(resultado.telefonos.posiblesConflictos).toHaveLength(1);
    expect(resultado.telefonos.posiblesConflictos[0].clave).toBe('+57***67');
    expect(ids(resultado.telefonos.posiblesConflictos[0])).toEqual([1, 2, 3]);
    expect(resultado.telefonos.revisionManual.confirmarPais).toHaveLength(2);
    expect(resultado.resumen).toMatchObject({ conflictosConfirmados: 0, posiblesConflictos: 1 });
  });

  it('agrupa por dígitos los formatos no reconocidos y los manda a revisión manual', function () {
    const resultado = auditar([cuenta(1, 1, '573001234567'), cuenta(2, 2, '+573001234567')]);

    expect(resultado.telefonos.coincidenciasConFormatoNoReconocido).toHaveLength(1);
    expect(ids(resultado.telefonos.coincidenciasConFormatoNoReconocido[0])).toEqual([1, 2]);
    expect(resultado.telefonos.revisionManual.formatoNoReconocido).toEqual([
      expect.objectContaining({ usuarioId: 1, telefono: '***67' }),
    ]);
  });

  it('marca conflictos dentro de la misma empresa sin confundirlos con los de varias', function () {
    const resultado = auditar([cuenta(1, 1, '+573001234567'), cuenta(1, 2, '+57 300 1234567')]);

    expect(resultado.telefonos.conflictosConfirmados[0]).toMatchObject({
      entreEmpresas: false,
      empresas: [1],
    });
  });

  it('confirma correos repetidos después de normalizarlos', function () {
    const resultado = auditar([
      cuenta(1, 1, '+573000000001', 'Ana@X.com'),
      cuenta(2, 2, '+573000000002', ' ana@x.com '),
      cuenta(3, 3, '+573000000003', 'otra@x.com'),
    ]);

    expect(resultado.correos.conflictosConfirmados).toHaveLength(1);
    expect(ids(resultado.correos.conflictosConfirmados[0])).toEqual([1, 2]);
    expect(resultado.correos.conflictosConfirmados[0].clave).toBe('a***@x***.com');
  });

  it('el informe no contiene teléfonos ni correos completos', function () {
    const resultado = auditar([
      cuenta(1, 1, '3001234567', 'persona.real@dominio.com'),
      cuenta(2, 2, '3001234567', 'persona.real@dominio.com'),
      cuenta(3, 3, '+12025550100', null),
      cuenta(4, 4, '+12025550100', null),
      cuenta(5, 5, '573009998877', null),
    ]);
    const texto = JSON.stringify(resultado);

    for (const sensible of [
      '3001234567',
      '2025550100',
      '573009998877',
      'persona.real',
      'dominio',
    ]) {
      expect(texto).not.toContain(sensible);
    }
    expect(resultado.estado).toBe(ESTADO_REQUIERE_REVISION);
  });
});

interface RespuestasFalsas {
  superusuario?: boolean;
  saltaRls?: boolean;
  existe?: boolean;
  lectura?: boolean;
  escritura?: boolean;
  soloLectura?: string;
}

function clienteFalso(respuestas: RespuestasFalsas = {}) {
  const consultas: string[] = [];
  const valores = {
    superusuario: false,
    saltaRls: true,
    existe: true,
    lectura: true,
    escritura: false,
    soloLectura: 'on',
    ...respuestas,
  };
  function responder(sql: string) {
    consultas.push(sql);
    if (sql.includes('FROM pg_roles')) {
      return { rows: [{ superusuario: valores.superusuario, saltaRls: valores.saltaRls }] };
    }
    if (sql.includes('IS NOT NULL AS existe')) {
      return { rows: [{ existe: valores.existe }] };
    }
    if (sql.includes('has_table_privilege')) {
      return { rows: [{ lectura: valores.lectura, escritura: valores.escritura }] };
    }
    if (sql.includes('transaction_read_only')) {
      return { rows: [{ valor: valores.soloLectura }] };
    }
    if (sql.includes('current_database')) {
      return { rows: [{ nombre: 'copia_desechable' }] };
    }
    if (sql.includes('FROM public.usuarios')) {
      return {
        rows: [
          {
            empresa_id: 1,
            usuario_id: 1,
            clase: 'empleado',
            activo: true,
            telefono: '+573001234567',
            correo: null,
          },
        ],
      };
    }
    return { rows: [] };
  }
  const query = jest.fn(function (sql: string) {
    return Promise.resolve(responder(sql));
  });
  return { cliente: { query } as unknown as pg.ClientBase, consultas };
}

describe('verificación de la conexión antes de leer', function () {
  it('la sesión exige solo lectura y desactiva row_security', function () {
    expect(OPCIONES_SOLO_LECTURA).toContain('default_transaction_read_only=on');
    expect(OPCIONES_SOLO_LECTURA).toContain('row_security=off');
  });

  it('con un rol válido lee solo public.usuarios, en solo lectura, y termina en ROLLBACK', async function () {
    const { cliente, consultas } = clienteFalso();

    const lectura = await auditarIdentidades(cliente);

    expect(lectura.baseDeDatos).toBe('copia_desechable');
    expect(lectura.resultado.revisado).toMatchObject({ empresas: 1, usuarios: 1 });
    expect(consultas[0]).toBe('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    expect(consultas[consultas.length - 1]).toBe('ROLLBACK');
    const lecturaDatos = consultas.find(function (sql) {
      return sql.includes('FROM public.usuarios');
    });
    expect(lecturaDatos).toMatch(
      /SELECT empresa_id, id AS usuario_id, clase::text AS clase, activo, telefono, correo/,
    );
    expect(consultas.join('\n')).not.toMatch(/\bempresas\b|nombre,|contrasena|pedidos/);
    expect(
      consultas.some(function (sql) {
        return /^\s*(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE|GRANT)/i.test(sql);
      }),
    ).toBe(false);
  });

  it.each([
    ['un rol SUPERUSER', { superusuario: true }, MENSAJES_AUDITORIA.superusuario],
    [
      'un SUPERUSER aunque tenga BYPASSRLS',
      { superusuario: true, saltaRls: true },
      MENSAJES_AUDITORIA.superusuario,
    ],
    [
      'un rol sin BYPASSRLS, al que RLS ocultaría filas',
      { saltaRls: false },
      MENSAJES_AUDITORIA.sinBypassRls,
    ],
    ['una copia sin la tabla usuarios', { existe: false }, MENSAJES_AUDITORIA.sinTabla],
    ['un rol sin SELECT', { lectura: false }, MENSAJES_AUDITORIA.sinLectura],
    ['un rol con permisos de escritura', { escritura: true }, MENSAJES_AUDITORIA.conEscritura],
    [
      'una transacción que no es de solo lectura',
      { soloLectura: 'off' },
      MENSAJES_AUDITORIA.sinSoloLectura,
    ],
  ])(
    'rechaza %s sin leer datos y termina en ROLLBACK',
    async function (_caso, respuestas, mensaje) {
      const { cliente, consultas } = clienteFalso(respuestas);

      await expect(auditarIdentidades(cliente)).rejects.toThrow(new ErrorAuditoria(mensaje));
      expect(
        consultas.some(function (sql) {
          return sql.includes('FROM public.usuarios');
        }),
      ).toBe(false);
      expect(consultas[consultas.length - 1]).toBe('ROLLBACK');
    },
  );
});
