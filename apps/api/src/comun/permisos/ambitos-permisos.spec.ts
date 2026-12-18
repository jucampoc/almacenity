import {
  ambitoDe,
  AMBITOS_PERMISO,
  calcularPermisosDeRol,
  CATALOGO_PERMISOS,
  CLASES_ROL_EMPRESA,
  PERMISOS,
  PERMISOS_OBLIGATORIOS_DUENO,
  PERMISOS_ROL_CLIENTE,
  PERMISOS_ROL_PREDETERMINADO,
  permisoAsignableAClase,
  permisosDelAmbito,
  type ClaseRolEmpresa,
} from '@almacenity/tipos';

const EMPLEADOS = ['encargada', 'empacador', 'distribuidor'] as const;

describe('ámbitos del catálogo de permisos', function () {
  it('cada permiso del catálogo declara un ámbito válido', function () {
    for (const definicion of CATALOGO_PERMISOS) {
      expect(AMBITOS_PERMISO).toContain(definicion.ambito);
      expect(ambitoDe(definicion.codigo)).toBe(definicion.ambito);
    }
  });

  it('clasifica los permisos según D12 a D15', function () {
    expect(permisosDelAmbito('plataforma')).toEqual(['permisos.administrar']);
    expect(permisosDelAmbito('dueno')).toEqual(['usuarios.gestionar', 'roles.administrar']);
    expect(permisosDelAmbito('cliente')).toEqual([
      'mis_pedidos.crear',
      'mis_pedidos.ver',
      'mis_pedidos.gestionar',
    ]);
    expect(permisosDelAmbito('negocio')).toEqual(
      PERMISOS.filter(function (permiso) {
        return (
          permiso !== 'permisos.administrar' &&
          permiso !== 'usuarios.gestionar' &&
          permiso !== 'roles.administrar' &&
          !permiso.startsWith('mis_pedidos.')
        );
      }),
    );
  });

  it('los cuatro ámbitos reparten todo el catálogo sin repetir permisos', function () {
    const repartidos = AMBITOS_PERMISO.flatMap(function (ambito) {
      return permisosDelAmbito(ambito);
    });

    expect([...repartidos].sort()).toEqual([...PERMISOS].sort());
    expect(new Set(repartidos).size).toBe(PERMISOS.length);
  });

  it.each(['reportes.ver', 'auditoria.ver', 'costos.ver'])(
    '%s es de negocio y se puede asignar a roles de empleados (D15)',
    function (permiso) {
      expect(ambitoDe(permiso)).toBe('negocio');
      expect(permisoAsignableAClase(permiso, 'empleado')).toBe(true);
      expect(permisoAsignableAClase(permiso, 'dueno')).toBe(true);
      expect(permisoAsignableAClase(permiso, 'cliente')).toBe(false);
    },
  );

  it('un código desconocido o con otras mayúsculas no tiene ámbito ni se puede asignar', function () {
    for (const codigo of ['codigo.inexistente', 'Reportes.ver', 'ROLES.ADMINISTRAR', '']) {
      expect(ambitoDe(codigo)).toBeNull();
      for (const clase of CLASES_ROL_EMPRESA) {
        expect(permisoAsignableAClase(codigo, clase)).toBe(false);
      }
    }
  });
});

describe('asignación de permisos por clase de rol', function () {
  const ESPERADO: Record<string, Record<ClaseRolEmpresa, boolean>> = {
    plataforma: { dueno: false, empleado: false, cliente: false },
    dueno: { dueno: true, empleado: false, cliente: false },
    cliente: { dueno: false, empleado: false, cliente: true },
    negocio: { dueno: true, empleado: true, cliente: false },
  };

  it.each(
    AMBITOS_PERMISO.flatMap(function (ambito) {
      return CLASES_ROL_EMPRESA.map(function (clase) {
        return [ambito, clase] as const;
      });
    }),
  )('los permisos de ámbito %s, en un rol de clase %s', function (ambito, clase) {
    for (const permiso of permisosDelAmbito(ambito)) {
      expect(permisoAsignableAClase(permiso, clase)).toBe(ESPERADO[ambito][clase]);
    }
  });

  it('los permisos de plataforma no se asignan a ningún rol de empresa', function () {
    for (const clase of CLASES_ROL_EMPRESA) {
      expect(permisoAsignableAClase('permisos.administrar', clase)).toBe(false);
    }
  });

  it('el Dueño debe conservar usuarios.gestionar y roles.administrar (D12)', function () {
    expect(PERMISOS_OBLIGATORIOS_DUENO).toEqual(['usuarios.gestionar', 'roles.administrar']);
    for (const permiso of PERMISOS_OBLIGATORIOS_DUENO) {
      expect(PERMISOS_ROL_PREDETERMINADO.dueno).toContain(permiso);
      expect(permisoAsignableAClase(permiso, 'empleado')).toBe(false);
    }
  });

  it('el Cliente tiene exactamente mis_pedidos.* (D13)', function () {
    expect(PERMISOS_ROL_CLIENTE).toEqual([
      'mis_pedidos.crear',
      'mis_pedidos.ver',
      'mis_pedidos.gestionar',
    ]);
    expect([...PERMISOS_ROL_PREDETERMINADO.cliente].sort()).toEqual(
      [...PERMISOS_ROL_CLIENTE].sort(),
    );
  });
});

describe('permiso roles.administrar', function () {
  it('está en el catálogo, en el grupo Usuarios, con ámbito de dueño', function () {
    expect(
      CATALOGO_PERMISOS.find(function (definicion) {
        return definicion.codigo === 'roles.administrar';
      }),
    ).toEqual({
      codigo: 'roles.administrar',
      nombre: 'Administrar roles',
      grupo: 'Usuarios',
      ambito: 'dueno',
    });
  });

  it('lo tiene el dueño; ningún desarrollador, empleado ni cliente, aunque su rol lo guarde', function () {
    expect(calcularPermisosDeRol('dueno', [])).toContain('roles.administrar');
    expect(calcularPermisosDeRol('desarrollador', ['roles.administrar'])).not.toContain(
      'roles.administrar',
    );
    for (const rol of EMPLEADOS) {
      expect(PERMISOS_ROL_PREDETERMINADO[rol]).not.toContain('roles.administrar');
    }
    expect(calcularPermisosDeRol('empleado', ['roles.administrar'])).toEqual([]);
    expect(calcularPermisosDeRol('cliente', ['roles.administrar'])).toEqual([]);
  });
});

describe('los valores por defecto respetan los ámbitos', function () {
  it.each(EMPLEADOS)('%s solo tiene permisos de negocio por defecto', function (rol) {
    for (const permiso of PERMISOS_ROL_PREDETERMINADO[rol]) {
      expect(permisoAsignableAClase(permiso, 'empleado')).toBe(true);
    }
  });

  it('el dueño solo tiene permisos de dueño o de negocio por defecto', function () {
    for (const permiso of PERMISOS_ROL_PREDETERMINADO.dueno) {
      expect(permisoAsignableAClase(permiso, 'dueno')).toBe(true);
    }
  });

  it('el catálogo ya no declara exclusividades por rol: solo ámbitos', function () {
    for (const definicion of CATALOGO_PERMISOS) {
      expect(Object.keys(definicion).sort()).toEqual(['ambito', 'codigo', 'grupo', 'nombre']);
    }
  });

  it('usuarios.gestionar no llega a un empleado aunque su rol lo guarde', function () {
    expect(calcularPermisosDeRol('empleado', ['usuarios.gestionar'])).toEqual([]);
  });
});
