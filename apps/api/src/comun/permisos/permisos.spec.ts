import {
  calcularPermisosEfectivos,
  CATALOGO_PERMISOS,
  PERMISOS,
  PERMISOS_POR_ROL,
  permisoConcedibleA,
  ROLES,
  type Rol,
} from '@almacenity/tipos';
import { puedeVerCostos, tienePermiso } from './permisos';

const ROLES_NO_DESARROLLADOR = ROLES.filter(function (rol) {
  return rol !== 'desarrollador';
});

describe('permiso entregas.asignar', function () {
  it('está en el catálogo con su nombre y grupo, sin ser exclusivo', function () {
    expect(
      CATALOGO_PERMISOS.find(function (definicion) {
        return definicion.codigo === 'entregas.asignar';
      }),
    ).toEqual({
      codigo: 'entregas.asignar',
      nombre: 'Asignar pedidos a repartidores',
      grupo: 'Operación',
      ambito: 'negocio',
    });
    expect(PERMISOS).toContain('entregas.asignar');
  });

  it('por defecto lo tienen el dueño, la encargada y el desarrollador', function () {
    expect(PERMISOS_POR_ROL.dueno).toContain('entregas.asignar');
    expect(PERMISOS_POR_ROL.encargada).toContain('entregas.asignar');
    expect(PERMISOS_POR_ROL.desarrollador).toContain('entregas.asignar');
    expect(calcularPermisosEfectivos('desarrollador', [])).toContain('entregas.asignar');
    expect(
      calcularPermisosEfectivos('desarrollador', [
        { permiso: 'entregas.asignar', tipo: 'quitado' },
      ]),
    ).toContain('entregas.asignar');
  });

  it('el distribuidor conserva entregas.gestionar y no asigna; nadie más lo tiene por defecto', function () {
    expect(PERMISOS_POR_ROL.distribuidor).toContain('entregas.gestionar');
    expect(PERMISOS_POR_ROL.distribuidor).not.toContain('entregas.asignar');
    expect(PERMISOS_POR_ROL.empacador).not.toContain('entregas.asignar');
    expect(PERMISOS_POR_ROL.cliente).not.toContain('entregas.asignar');
    expect(PERMISOS_POR_ROL.dueno).not.toContain('entregas.gestionar');
    expect(PERMISOS_POR_ROL.encargada).not.toContain('entregas.gestionar');
  });

  it.each(['dueno', 'encargada', 'empacador', 'distribuidor'] as const)(
    'se puede conceder o quitar a %s',
    function (rol) {
      expect(permisoConcedibleA('entregas.asignar', rol)).toBe(true);
    },
  );
});

describe('permiso de finanzas pagos.confirmar', function () {
  const NUEVOS = ['pagos.confirmar'] as const;

  it('está en el catálogo con su nombre y grupo, sin ser exclusivo', function () {
    expect(
      CATALOGO_PERMISOS.filter(function (definicion) {
        return (NUEVOS as readonly string[]).includes(definicion.codigo);
      }),
    ).toEqual([
      {
        codigo: 'pagos.confirmar',
        nombre: 'Confirmar transferencias',
        grupo: 'Finanzas',
        ambito: 'negocio',
      },
    ]);
    for (const permiso of NUEVOS) {
      expect(PERMISOS).toContain(permiso);
    }
  });

  it.each(['dueno', 'encargada'] as const)(
    'por defecto los tiene %s y aparecen en sus permisos efectivos',
    function (rol) {
      for (const permiso of NUEVOS) {
        expect(PERMISOS_POR_ROL[rol]).toContain(permiso);
        expect(calcularPermisosEfectivos(rol, [])).toContain(permiso);
      }
    },
  );

  it.each(['distribuidor', 'empacador', 'cliente'] as const)(
    '%s no los tiene por defecto',
    function (rol) {
      for (const permiso of NUEVOS) {
        expect(PERMISOS_POR_ROL[rol]).not.toContain(permiso);
        expect(calcularPermisosEfectivos(rol, [])).not.toContain(permiso);
      }
    },
  );

  it('el distribuidor conserva cobros.registrar y es el único rol no técnico que lo tiene', function () {
    expect(calcularPermisosEfectivos('distribuidor', [])).toContain('cobros.registrar');
    for (const rol of ['dueno', 'encargada', 'empacador', 'cliente'] as const) {
      expect(PERMISOS_POR_ROL[rol]).not.toContain('cobros.registrar');
    }
  });

  it('el desarrollador los tiene siempre, aunque se le quiten', function () {
    expect(PERMISOS_POR_ROL.desarrollador).toEqual(expect.arrayContaining([...NUEVOS]));
    const efectivos = calcularPermisosEfectivos('desarrollador', [
      { permiso: 'pagos.confirmar', tipo: 'quitado' },
    ]);
    expect(efectivos).toEqual(expect.arrayContaining([...NUEVOS]));
    expect(efectivos).toEqual([...PERMISOS]);
  });

  it('se pueden quitar a la encargada y conceder a otros roles', function () {
    expect(
      calcularPermisosEfectivos('encargada', [{ permiso: 'pagos.confirmar', tipo: 'quitado' }]),
    ).not.toContain('pagos.confirmar');
    expect(
      calcularPermisosEfectivos('distribuidor', [
        { permiso: 'pagos.confirmar', tipo: 'concedido' },
      ]),
    ).toContain('pagos.confirmar');
    for (const rol of ['dueno', 'encargada', 'empacador', 'distribuidor'] as const) {
      for (const permiso of NUEVOS) {
        expect(permisoConcedibleA(permiso, rol)).toBe(true);
      }
    }
  });
});

describe('permiso retirado cuadres.registrar', function () {
  const RETIRADO = 'cuadres.registrar';

  it('no está en el catálogo ni en los permisos de ningún rol', function () {
    expect(
      CATALOGO_PERMISOS.some(function (definicion) {
        return (definicion.codigo as string) === RETIRADO;
      }),
    ).toBe(false);
    expect(PERMISOS as readonly string[]).not.toContain(RETIRADO);
    for (const rol of ROLES) {
      expect(PERMISOS_POR_ROL[rol] as readonly string[]).not.toContain(RETIRADO);
      expect(permisoConcedibleA(RETIRADO, rol)).toBe(false);
    }
  });

  it.each(['dueno', 'encargada', 'empacador', 'distribuidor', 'cliente', 'desarrollador'] as const)(
    'una concesión antigua guardada para %s no tiene efecto',
    function (rol) {
      const efectivos = calcularPermisosEfectivos(rol, [{ permiso: RETIRADO, tipo: 'concedido' }]);

      expect(efectivos as readonly string[]).not.toContain(RETIRADO);
      expect(efectivos).toEqual(calcularPermisosEfectivos(rol, []));
    },
  );

  it('dueño y encargada conservan pagos.confirmar y pagos.resolver_anulados', function () {
    for (const rol of ['dueno', 'encargada'] as const) {
      expect(calcularPermisosEfectivos(rol, [])).toEqual(
        expect.arrayContaining(['pagos.confirmar', 'pagos.resolver_anulados']),
      );
    }
  });
});

describe('permiso de consulta global cobros.ver_todos', function () {
  it('está en el catálogo con su nombre y grupo, sin ser exclusivo', function () {
    expect(
      CATALOGO_PERMISOS.find(function (definicion) {
        return definicion.codigo === 'cobros.ver_todos';
      }),
    ).toEqual({
      codigo: 'cobros.ver_todos',
      nombre: 'Ver todas las facturas por cobrar',
      grupo: 'Finanzas',
      ambito: 'negocio',
    });
    expect(PERMISOS).toContain('cobros.ver_todos');
  });

  it.each(['dueno', 'encargada', 'desarrollador'] as const)(
    '%s lo tiene por defecto',
    function (rol) {
      expect(PERMISOS_POR_ROL[rol]).toContain('cobros.ver_todos');
      expect(calcularPermisosEfectivos(rol, [])).toContain('cobros.ver_todos');
    },
  );

  it.each(['distribuidor', 'empacador', 'cliente'] as const)(
    '%s no lo tiene por defecto',
    function (rol) {
      expect(PERMISOS_POR_ROL[rol]).not.toContain('cobros.ver_todos');
      expect(calcularPermisosEfectivos(rol, [])).not.toContain('cobros.ver_todos');
    },
  );

  it('el desarrollador lo conserva aunque se le quite y a otros roles se les puede ajustar', function () {
    expect(
      calcularPermisosEfectivos('desarrollador', [
        { permiso: 'cobros.ver_todos', tipo: 'quitado' },
      ]),
    ).toContain('cobros.ver_todos');
    expect(
      calcularPermisosEfectivos('dueno', [{ permiso: 'cobros.ver_todos', tipo: 'quitado' }]),
    ).not.toContain('cobros.ver_todos');
    expect(
      calcularPermisosEfectivos('empacador', [{ permiso: 'cobros.ver_todos', tipo: 'concedido' }]),
    ).toContain('cobros.ver_todos');
  });
});

describe('calcularPermisosEfectivos', function () {
  it.each(ROLES_NO_DESARROLLADOR)('sin ajustes, %s tiene los permisos de su rol', function (rol) {
    expect(calcularPermisosEfectivos(rol, [])).toEqual([...PERMISOS_POR_ROL[rol]]);
  });

  it('un permiso concedido se suma a los del rol', function () {
    const efectivos = calcularPermisosEfectivos('empacador', [
      { permiso: 'costos.ver', tipo: 'concedido' },
    ]);

    expect(efectivos).toEqual(
      PERMISOS.filter(function (permiso) {
        return permiso === 'costos.ver' || PERMISOS_POR_ROL.empacador.includes(permiso);
      }),
    );
  });

  it('un permiso quitado se resta de los del rol', function () {
    const efectivos = calcularPermisosEfectivos('dueno', [
      { permiso: 'usuarios.gestionar', tipo: 'quitado' },
    ]);

    expect(efectivos).not.toContain('usuarios.gestionar');
    expect(efectivos).toHaveLength(PERMISOS_POR_ROL.dueno.length - 1);
  });

  it('el desarrollador siempre tiene todos, aunque se le quiten', function () {
    expect(calcularPermisosEfectivos('desarrollador', [])).toEqual([...PERMISOS]);
    expect(
      calcularPermisosEfectivos(
        'desarrollador',
        PERMISOS.map(function (permiso) {
          return { permiso, tipo: 'quitado' as const };
        }),
      ),
    ).toEqual([...PERMISOS]);
  });

  it.each(ROLES_NO_DESARROLLADOR)(
    'los exclusivos de otro rol no se pueden conceder a %s',
    function (rol) {
      const exclusivosAjenos = CATALOGO_PERMISOS.filter(function (definicion) {
        return 'exclusivoDe' in definicion && definicion.exclusivoDe !== rol;
      }).map(function (definicion) {
        return definicion.codigo;
      });

      const efectivos = calcularPermisosEfectivos(
        rol,
        exclusivosAjenos.map(function (permiso) {
          return { permiso, tipo: 'concedido' as const };
        }),
      );

      expect(exclusivosAjenos.length).toBeGreaterThan(0);
      for (const permiso of exclusivosAjenos) {
        expect(efectivos).not.toContain(permiso);
      }
    },
  );

  it('administrar permisos es solo del desarrollador y los personales del cliente solo del cliente', function () {
    for (const rol of ROLES) {
      expect(permisoConcedibleA('permisos.administrar', rol)).toBe(rol === 'desarrollador');
      for (const permiso of ['mis_pedidos.crear', 'mis_pedidos.ver', 'mis_pedidos.gestionar']) {
        expect(permisoConcedibleA(permiso, rol)).toBe(rol === 'cliente');
      }
    }
  });

  it('facturas.anular viene por defecto solo para el desarrollador, el dueño y la encargada', function () {
    expect(
      ROLES.filter(function (rol: Rol) {
        return calcularPermisosEfectivos(rol, []).includes('facturas.anular');
      }),
    ).toEqual(['desarrollador', 'dueno', 'encargada']);
    expect(PERMISOS_POR_ROL.dueno).toContain('facturas.anular');
    expect(PERMISOS_POR_ROL.encargada).toContain('facturas.anular');
  });

  it('facturas.anular no es exclusivo: se puede conceder y quitar', function () {
    expect(
      calcularPermisosEfectivos('empacador', [{ permiso: 'facturas.anular', tipo: 'concedido' }]),
    ).toContain('facturas.anular');
    expect(
      calcularPermisosEfectivos('dueno', [{ permiso: 'facturas.anular', tipo: 'quitado' }]),
    ).not.toContain('facturas.anular');
    expect(
      calcularPermisosEfectivos('desarrollador', [{ permiso: 'facturas.anular', tipo: 'quitado' }]),
    ).toContain('facturas.anular');
  });

  it('ignora códigos que no están en el catálogo', function () {
    expect(
      calcularPermisosEfectivos('cliente', [{ permiso: 'inventado.todo', tipo: 'concedido' }]),
    ).toEqual([...PERMISOS_POR_ROL.cliente]);
  });

  it('ningún rol tiene por defecto un exclusivo de otro rol', function () {
    for (const rol of ROLES_NO_DESARROLLADOR) {
      for (const permiso of PERMISOS_POR_ROL[rol]) {
        expect(permisoConcedibleA(permiso, rol)).toBe(true);
      }
    }
  });
});

describe('puedeVerCostos', function () {
  it('por defecto solo el desarrollador, el dueño y la encargada ven costos', function () {
    expect(
      ROLES.filter(function (rol: Rol) {
        return puedeVerCostos(PERMISOS_POR_ROL[rol]);
      }),
    ).toEqual(['desarrollador', 'dueno', 'encargada']);
  });

  it('depende del permiso y no del rol', function () {
    expect(
      puedeVerCostos(
        calcularPermisosEfectivos('empacador', [{ permiso: 'costos.ver', tipo: 'concedido' }]),
      ),
    ).toBe(true);
    expect(
      puedeVerCostos(
        calcularPermisosEfectivos('encargada', [{ permiso: 'costos.ver', tipo: 'quitado' }]),
      ),
    ).toBe(false);
    expect(tienePermiso([], 'costos.ver')).toBe(false);
  });
});
