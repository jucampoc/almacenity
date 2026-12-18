import {
  calcularPermisosDeRol,
  CATALOGO_PERMISOS,
  CLASE_ROL_PREDETERMINADO,
  PERMISOS,
  PERMISOS_DESARROLLADOR,
  PERMISOS_ROL_PREDETERMINADO,
  permisoAsignableAClase,
  permisosDelAmbito,
  ROLES_PREDETERMINADOS,
  type ClaseUsuario,
  type RolPredeterminado,
} from '@almacenity/tipos';
import { puedeVerCostos, tienePermiso } from './permisos';

const CLASE_DEL_PREDETERMINADO: Record<RolPredeterminado, ClaseUsuario> = CLASE_ROL_PREDETERMINADO;

function efectivosDe(rol: RolPredeterminado, permisos?: readonly string[]) {
  return calcularPermisosDeRol(
    CLASE_DEL_PREDETERMINADO[rol],
    permisos ?? PERMISOS_ROL_PREDETERMINADO[rol],
  );
}

function predeterminadosCon(permiso: string): string[] {
  return ROLES_PREDETERMINADOS.filter(function (rol) {
    return (PERMISOS_ROL_PREDETERMINADO[rol] as readonly string[]).includes(permiso);
  });
}

describe('permiso entregas.asignar', function () {
  it('está en el catálogo con su nombre, grupo y ámbito de negocio', function () {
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

  it('lo traen el Dueño y la Encargada predeterminados, y no el desarrollador', function () {
    expect(predeterminadosCon('entregas.asignar')).toEqual(['dueno', 'encargada']);
    expect(calcularPermisosDeRol('desarrollador', [])).not.toContain('entregas.asignar');
  });

  it('el Distribuidor conserva entregas.gestionar y no asigna', function () {
    expect(predeterminadosCon('entregas.gestionar')).toEqual(['distribuidor']);
  });

  it('se puede dar a un rol de empleado', function () {
    expect(calcularPermisosDeRol('empleado', ['entregas.asignar'])).toEqual(['entregas.asignar']);
  });
});

describe('permiso de finanzas pagos.confirmar', function () {
  it('está en el catálogo con su nombre, grupo y ámbito de negocio', function () {
    expect(
      CATALOGO_PERMISOS.find(function (definicion) {
        return definicion.codigo === 'pagos.confirmar';
      }),
    ).toEqual({
      codigo: 'pagos.confirmar',
      nombre: 'Confirmar transferencias',
      grupo: 'Finanzas',
      ambito: 'negocio',
    });
  });

  it('lo traen el Dueño y la Encargada predeterminados', function () {
    expect(predeterminadosCon('pagos.confirmar')).toEqual(['dueno', 'encargada']);
    expect(efectivosDe('dueno')).toContain('pagos.confirmar');
    expect(efectivosDe('encargada')).toContain('pagos.confirmar');
  });

  it('el Distribuidor es el único predeterminado con cobros.registrar', function () {
    expect(predeterminadosCon('cobros.registrar')).toEqual(['distribuidor']);
  });

  it('se puede quitar de un rol de empleado y dar a otro', function () {
    const sinConfirmar = PERMISOS_ROL_PREDETERMINADO.encargada.filter(function (permiso) {
      return permiso !== 'pagos.confirmar';
    });
    expect(efectivosDe('encargada', sinConfirmar)).not.toContain('pagos.confirmar');
    expect(
      efectivosDe('distribuidor', [...PERMISOS_ROL_PREDETERMINADO.distribuidor, 'pagos.confirmar']),
    ).toContain('pagos.confirmar');
  });
});

describe('permiso retirado cuadres.registrar', function () {
  const RETIRADO = 'cuadres.registrar';

  it('no está en el catálogo ni en ningún rol predeterminado', function () {
    expect(PERMISOS as readonly string[]).not.toContain(RETIRADO);
    expect(predeterminadosCon(RETIRADO)).toEqual([]);
  });

  it.each(['dueno', 'empleado', 'cliente', 'desarrollador'] as const)(
    'una fila antigua guardada en un rol de clase %s no tiene efecto',
    function (clase) {
      expect(calcularPermisosDeRol(clase, [RETIRADO]) as readonly string[]).not.toContain(RETIRADO);
    },
  );
});

describe('permiso de consulta global cobros.ver_todos', function () {
  it('lo traen el Dueño y la Encargada predeterminados', function () {
    expect(predeterminadosCon('cobros.ver_todos')).toEqual(['dueno', 'encargada']);
  });

  it('se puede quitar al Dueño y dar a un empleado', function () {
    const sinVer = PERMISOS_ROL_PREDETERMINADO.dueno.filter(function (permiso) {
      return permiso !== 'cobros.ver_todos';
    });
    expect(efectivosDe('dueno', sinVer)).not.toContain('cobros.ver_todos');
    expect(calcularPermisosDeRol('empleado', ['cobros.ver_todos'])).toContain('cobros.ver_todos');
  });
});

describe('calcularPermisosDeRol con los roles predeterminados', function () {
  it.each(ROLES_PREDETERMINADOS)(
    '%s tiene exactamente los permisos de su plantilla',
    function (rol) {
      expect(efectivosDe(rol)).toEqual(
        PERMISOS.filter(function (permiso) {
          return PERMISOS_ROL_PREDETERMINADO[rol].includes(permiso);
        }),
      );
    },
  );

  it('el desarrollador solo tiene los permisos de plataforma del catálogo (D156)', function () {
    expect(calcularPermisosDeRol('desarrollador', [])).toEqual(['permisos.administrar']);
    expect(PERMISOS_DESARROLLADOR).toEqual(permisosDelAmbito('plataforma'));
  });

  it('el desarrollador no recibe permisos de otros ámbitos aunque lleguen como permisos de un rol', function () {
    expect(calcularPermisosDeRol('desarrollador', PERMISOS)).toEqual(['permisos.administrar']);
  });

  it('facturas.anular lo traen solo el Dueño y la Encargada predeterminados', function () {
    expect(predeterminadosCon('facturas.anular')).toEqual(['dueno', 'encargada']);
  });

  it('ignora códigos que no están en el catálogo', function () {
    expect(
      calcularPermisosDeRol('cliente', [...PERMISOS_ROL_PREDETERMINADO.cliente, 'inventado.todo']),
    ).toEqual([...PERMISOS_ROL_PREDETERMINADO.cliente]);
  });
});

describe('puedeVerCostos', function () {
  it('por defecto solo el Dueño y la Encargada predeterminados ven costos', function () {
    expect(
      ROLES_PREDETERMINADOS.filter(function (rol) {
        return puedeVerCostos(efectivosDe(rol));
      }),
    ).toEqual(['dueno', 'encargada']);
    expect(puedeVerCostos(calcularPermisosDeRol('desarrollador', []))).toBe(false);
  });

  it('depende del permiso del rol y no del nombre del rol', function () {
    expect(puedeVerCostos(calcularPermisosDeRol('empleado', ['costos.ver']))).toBe(true);
    expect(
      puedeVerCostos(
        efectivosDe(
          'encargada',
          PERMISOS_ROL_PREDETERMINADO.encargada.filter(function (permiso) {
            return permiso !== 'costos.ver';
          }),
        ),
      ),
    ).toBe(false);
    expect(tienePermiso([], 'costos.ver')).toBe(false);
  });
});

describe('permisos de la entrega 1: empleados.gestionar y clientes.gestionar', function () {
  it.each(['empleados.gestionar', 'clientes.gestionar'])(
    '%s es de ámbito de negocio',
    function (codigo) {
      expect(
        CATALOGO_PERMISOS.find(function (definicion) {
          return definicion.codigo === codigo;
        })?.ambito,
      ).toBe('negocio');
    },
  );

  it('por defecto los traen solo el Administrador de la empresa y el Administrador de tienda', function () {
    expect(predeterminadosCon('empleados.gestionar')).toEqual(['dueno', 'administrador_tienda']);
    expect(predeterminadosCon('clientes.gestionar')).toEqual(['dueno', 'administrador_tienda']);
  });

  it('el Administrador de tienda conserva clientes.registrar', function () {
    expect(PERMISOS_ROL_PREDETERMINADO.administrador_tienda).toEqual([
      'empleados.gestionar',
      'clientes.registrar',
      'clientes.gestionar',
    ]);
  });

  it('el rol Empleado no trae permisos', function () {
    expect(PERMISOS_ROL_PREDETERMINADO.empleado).toEqual([]);
    expect(efectivosDe('empleado')).toEqual([]);
  });

  it('la Encargada no trae clientes.gestionar por defecto (D155)', function () {
    expect(PERMISOS_ROL_PREDETERMINADO.encargada).not.toContain('clientes.gestionar');
    expect(efectivosDe('encargada')).not.toContain('clientes.gestionar');
  });

  it('asignado explícitamente al rol Encargada, la Encargada lo tiene (D155)', function () {
    expect(
      efectivosDe('encargada', [...PERMISOS_ROL_PREDETERMINADO.encargada, 'clientes.gestionar']),
    ).toContain('clientes.gestionar');
    expect(permisoAsignableAClase('clientes.gestionar', 'empleado')).toBe(true);
  });

  it('no se puede asignar a un rol de clase cliente', function () {
    expect(permisoAsignableAClase('clientes.gestionar', 'cliente')).toBe(false);
    expect(calcularPermisosDeRol('cliente', ['clientes.gestionar'])).toEqual([]);
  });
});
