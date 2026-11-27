import type { AjusteAnterior } from './modelo-anterior-roles';
import {
  clasificar,
  codigoDeSalida,
  ESTADO_REQUIERE_RESOLUCION,
  ESTADO_SIN_BLOQUEOS,
  RESOLUCION_POR_BLOQUEO,
  SALIDA_REQUIERE_RESOLUCION,
  SALIDA_SIN_BLOQUEOS,
  type UsuarioConAjustes,
} from './verificacion-roles';

const REVISADO = { empresas: 2, usuarios: 10 };

function usuario(
  usuarioId: number,
  rol: string,
  ajustes: AjusteAnterior[],
  empresaId = 1,
  activo = true,
): UsuarioConAjustes {
  return { empresaId, usuarioId, rol, activo, ajustes };
}

function concedido(permiso: string): AjusteAnterior {
  return { permiso, tipo: 'concedido' };
}

function quitado(permiso: string): AjusteAnterior {
  return { permiso, tipo: 'quitado' };
}

describe('clasificar (verificación previa de roles)', function () {
  it('sin ajustes no hay bloqueos, roles derivados ni avisos', function () {
    const resultado = clasificar([usuario(1, 'dueno', []), usuario(2, 'cliente', [])], REVISADO);

    expect(resultado).toEqual({
      estado: ESTADO_SIN_BLOQUEOS,
      revisado: { empresas: 2, usuarios: 10, usuariosConAjustes: 0, ajustes: 0 },
      bloqueos: [],
      rolesDerivados: [],
      avisos: [],
    });
    expect(codigoDeSalida(resultado)).toBe(SALIDA_SIN_BLOQUEOS);
  });

  it('los ajustes sin efecto y los de empleados sin permisos de dueño no bloquean', function () {
    const resultado = clasificar(
      [
        usuario(1, 'dueno', [concedido('reportes.ver'), quitado('categorias.gestionar')]),
        usuario(2, 'encargada', [concedido('productos.ver')]),
        usuario(3, 'empacador', [concedido('reportes.ver')]),
      ],
      REVISADO,
    );

    expect(resultado.estado).toBe(ESTADO_SIN_BLOQUEOS);
    expect(resultado.bloqueos).toEqual([]);
    expect(resultado.revisado).toMatchObject({ usuariosConAjustes: 3, ajustes: 4 });
  });

  it('bloquea los ajustes sin su acción en el historial, que la fase 27 borraría sin registro', function () {
    const resultado = clasificar(
      [
        {
          ...usuario(4, 'empacador', [concedido('reportes.ver'), concedido('costos.ver')]),
          sinHistorial: ['reportes.ver'],
        },
      ],
      REVISADO,
    );

    expect(resultado.estado).toBe(ESTADO_REQUIERE_RESOLUCION);
    expect(resultado.bloqueos).toEqual([
      {
        tipo: 'ajuste_sin_historial',
        empresaId: 1,
        usuarioId: 4,
        rol: 'empacador',
        activo: true,
        ajustes: [concedido('reportes.ver')],
        diferencia: { agregados: [], quitados: [] },
        resolucion: RESOLUCION_POR_BLOQUEO.ajuste_sin_historial,
      },
    ]);
    expect(resultado.rolesDerivados).toHaveLength(1);
  });

  it('bloquea a un dueño cuyos ajustes cambian sus permisos efectivos', function () {
    const resultado = clasificar(
      [usuario(7, 'dueno', [quitado('reportes.ver'), concedido('devoluciones.gestionar')])],
      REVISADO,
    );

    expect(resultado.estado).toBe(ESTADO_REQUIERE_RESOLUCION);
    expect(resultado.bloqueos).toEqual([
      {
        tipo: 'dueno_con_ajustes',
        empresaId: 1,
        usuarioId: 7,
        rol: 'dueno',
        activo: true,
        ajustes: [concedido('devoluciones.gestionar'), quitado('reportes.ver')],
        diferencia: { agregados: ['devoluciones.gestionar'], quitados: ['reportes.ver'] },
        resolucion: RESOLUCION_POR_BLOQUEO.dueno_con_ajustes,
      },
    ]);
    expect(codigoDeSalida(resultado)).toBe(SALIDA_REQUIERE_RESOLUCION);
  });

  it('bloquea a un dueño que perdió usuarios.gestionar', function () {
    const resultado = clasificar([usuario(7, 'dueno', [quitado('usuarios.gestionar')])], REVISADO);

    expect(resultado.bloqueos[0]).toMatchObject({
      tipo: 'dueno_con_ajustes',
      diferencia: { agregados: [], quitados: ['usuarios.gestionar'] },
    });
  });

  it.each([
    ['un permiso concedido', [concedido('productos.ver')]],
    ['un permiso propio quitado', [quitado('mis_pedidos.ver')]],
    ['un ajuste sin efecto', [concedido('mis_pedidos.ver')]],
  ])('bloquea a un cliente con %s', function (_caso, ajustes) {
    const resultado = clasificar([usuario(9, 'cliente', ajustes, 2, false)], REVISADO);

    expect(resultado.estado).toBe(ESTADO_REQUIERE_RESOLUCION);
    expect(resultado.bloqueos).toHaveLength(1);
    expect(resultado.bloqueos[0]).toMatchObject({
      tipo: 'cliente_con_ajustes',
      empresaId: 2,
      usuarioId: 9,
      activo: false,
      resolucion: RESOLUCION_POR_BLOQUEO.cliente_con_ajustes,
    });
  });

  it.each(['encargada', 'empacador', 'distribuidor'])(
    'bloquea a un %s con usuarios.gestionar concedido',
    function (rol) {
      const resultado = clasificar(
        [usuario(4, rol, [concedido('usuarios.gestionar'), concedido('reportes.ver')])],
        REVISADO,
      );

      expect(resultado.bloqueos).toEqual([
        expect.objectContaining({
          tipo: 'empleado_con_permiso_de_dueno',
          usuarioId: 4,
          rol,
          diferencia: {
            agregados: expect.arrayContaining(['usuarios.gestionar', 'reportes.ver']) as string[],
            quitados: [],
          },
        }),
      ]);
      expect(resultado.rolesDerivados).toEqual([]);
    },
  );

  it('agrupa en un rol derivado a los empleados de la misma empresa y rol con los mismos permisos', function () {
    const resultado = clasificar(
      [
        usuario(10, 'empacador', [concedido('reportes.ver')]),
        usuario(11, 'empacador', [concedido('reportes.ver'), quitado('auditoria.ver')]),
        usuario(12, 'empacador', [concedido('reportes.ver')], 2),
        usuario(13, 'distribuidor', [concedido('reportes.ver')]),
        usuario(14, 'empacador', [quitado('empaque.gestionar')]),
      ],
      REVISADO,
    );

    expect(resultado.estado).toBe(ESTADO_SIN_BLOQUEOS);
    expect(resultado.rolesDerivados).toEqual([
      {
        empresaId: 1,
        rolBase: 'empacador',
        usuarioIds: [10, 11],
        diferencia: { agregados: ['reportes.ver'], quitados: [] },
      },
      {
        empresaId: 2,
        rolBase: 'empacador',
        usuarioIds: [12],
        diferencia: { agregados: ['reportes.ver'], quitados: [] },
      },
      {
        empresaId: 1,
        rolBase: 'distribuidor',
        usuarioIds: [13],
        diferencia: { agregados: ['reportes.ver'], quitados: [] },
      },
      {
        empresaId: 1,
        rolBase: 'empacador',
        usuarioIds: [14],
        diferencia: { agregados: [], quitados: ['empaque.gestionar'] },
      },
    ]);
  });

  it('avisa sin bloquear de ajustes de desarrolladores y de códigos desconocidos', function () {
    const resultado = clasificar(
      [
        usuario(20, 'desarrollador', [quitado('reportes.ver')]),
        usuario(21, 'encargada', [concedido('codigo.inexistente')]),
      ],
      REVISADO,
    );

    expect(resultado.estado).toBe(ESTADO_SIN_BLOQUEOS);
    expect(resultado.avisos).toEqual([
      {
        tipo: 'ajustes_sin_efecto_desarrollador',
        empresaId: 1,
        usuarioId: 20,
        permisos: ['reportes.ver'],
      },
      {
        tipo: 'permiso_desconocido',
        empresaId: 1,
        usuarioId: 21,
        permisos: ['codigo.inexistente'],
      },
    ]);
    expect(resultado.rolesDerivados).toEqual([]);
  });

  it('bloquea un rol que la migración no conoce', function () {
    const resultado = clasificar(
      [usuario(30, 'supervisor', [concedido('reportes.ver')])],
      REVISADO,
    );

    expect(resultado.bloqueos[0]).toMatchObject({ tipo: 'rol_desconocido', usuarioId: 30 });
  });

  it('el resultado solo contiene ids, roles y códigos de permiso', function () {
    const resultado = clasificar(
      [usuario(7, 'dueno', [quitado('reportes.ver')]), usuario(9, 'cliente', [concedido('x')])],
      REVISADO,
    );
    const claves = new Set<string>();
    JSON.stringify(resultado, function (clave: string, valor: unknown) {
      claves.add(clave);
      return valor;
    });

    for (const prohibida of ['nombre', 'telefono', 'correo', 'contrasena', 'contrasenaHash']) {
      expect(claves.has(prohibida)).toBe(false);
    }
  });
});
