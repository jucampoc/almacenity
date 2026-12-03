import { CATALOGO_PERMISOS, PERMISOS, type PerfilUsuario, type Permiso } from '@almacenity/tipos';
import { crearPerfil, type RolDePrueba } from '../pruebas/sesion';
import { SECCIONES, seccionesDeBarra, seccionesVisibles } from './secciones';

function perfil(rol: RolDePrueba, permisos?: Permiso[]): PerfilUsuario {
  const base = crearPerfil({ id: 1, nombre: 'Usuario', rolPredeterminado: rol });
  return permisos ? { ...base, permisos } : base;
}

function rutas(usuario: PerfilUsuario): string[] {
  return seccionesVisibles(usuario).map(function (seccion) {
    return seccion.ruta;
  });
}

function rutasDeBarra(usuario: PerfilUsuario) {
  const barra = seccionesDeBarra(usuario);
  return {
    enBarra: barra.enBarra.map(function (seccion) {
      return seccion.ruta;
    }),
    enMas: barra.enMas.map(function (seccion) {
      return seccion.ruta;
    }),
  };
}

describe('seccionesVisibles con los permisos por defecto', function () {
  it.each([
    [
      'encargada',
      [
        '/productos',
        '/categorias',
        '/movimientos',
        '/alertas-stock',
        '/ubicaciones',
        '/pedidos',
        '/facturas',
        '/devoluciones',
        '/catalogo',
        '/entregas',
        '/cobros',
      ],
    ],
    ['empacador', ['/productos', '/ubicaciones', '/empaque']],
    ['distribuidor', ['/pedidos', '/catalogo', '/entregas', '/cobros']],
    ['cliente', ['/catalogo', '/mis-pedidos']],
    [
      'dueno',
      [
        '/productos',
        '/alertas-stock',
        '/ubicaciones',
        '/pedidos',
        '/facturas',
        '/entregas',
        '/cobros',
        '/reportes',
        '/usuarios',
        '/clientes',
        '/auditoria',
      ],
    ],
  ] as [RolDePrueba, string[]][])('%s recibe exactamente sus secciones', function (rol, esperadas) {
    expect(rutas(perfil(rol))).toEqual(esperadas);
  });

  it.each([
    ['solo cobros.registrar', ['cobros.registrar']],
    ['solo cobros.ver_todos', ['cobros.ver_todos']],
    ['solo pagos.confirmar', ['pagos.confirmar']],
  ] as [string, Permiso[]][])('con %s se ve Cobros', function (_caso, permisos) {
    expect(rutas(perfil('empacador', permisos))).toContain('/cobros');
  });

  it('sin permisos de cobros ni transferencias no se ve Cobros, aunque tenga pagos.resolver_anulados', function () {
    expect(rutas(perfil('empacador'))).not.toContain('/cobros');
    expect(rutas(perfil('empacador', ['pagos.resolver_anulados']))).not.toContain('/cobros');
    expect(rutas(perfil('cliente'))).not.toContain('/cobros');
  });

  it.each([
    ['solo entregas.gestionar', ['entregas.gestionar']],
    ['solo entregas.asignar', ['entregas.asignar']],
  ] as [string, Permiso[]][])('con %s se ve Entregas', function (_caso, permisos) {
    expect(rutas(perfil('empacador', permisos))).toContain('/entregas');
  });

  it('sin entregas.gestionar ni entregas.asignar no se ve Entregas', function () {
    expect(rutas(perfil('empacador'))).not.toContain('/entregas');
    expect(rutas(perfil('cliente'))).not.toContain('/entregas');
  });

  it('el dueño no ve Categorías ni Entradas y salidas, pero sí Ubicaciones para administrarlas', function () {
    const delDueno = rutas(perfil('dueno'));

    expect(delDueno).not.toContain('/categorias');
    expect(delDueno).not.toContain('/movimientos');
    expect(delDueno).toContain('/ubicaciones');
  });

  it('con solo ubicaciones.administrar o solo ubicaciones.gestionar se ve Ubicaciones', function () {
    expect(rutas(perfil('distribuidor', ['ubicaciones.administrar']))).toContain('/ubicaciones');
    expect(rutas(perfil('distribuidor', ['ubicaciones.gestionar']))).toContain('/ubicaciones');
    expect(rutas(perfil('distribuidor'))).not.toContain('/ubicaciones');
  });

  it('el desarrollador ve todas las secciones salvo Mis pedidos y las reservadas a otra clase', function () {
    expect(rutas(perfil('desarrollador'))).toEqual(
      SECCIONES.filter(function (seccion) {
        return seccion.ruta !== '/mis-pedidos' && seccion.ruta !== '/empleados';
      }).map(function (seccion) {
        return seccion.ruta;
      }),
    );
  });
});

describe('seccionesVisibles con permisos ajustados', function () {
  it('un dueño con ubicaciones.gestionar concedido ve Ubicaciones', function () {
    const dueno = perfil('dueno');

    expect(rutas({ ...dueno, permisos: [...dueno.permisos, 'ubicaciones.gestionar'] })).toContain(
      '/ubicaciones',
    );
  });

  it('un empacador con usuarios.gestionar y categorias.gestionar concedidos ve esas secciones', function () {
    const empacador = perfil('empacador');

    expect(
      rutas({
        ...empacador,
        permisos: [...empacador.permisos, 'usuarios.gestionar', 'categorias.gestionar'],
      }),
    ).toEqual(['/productos', '/categorias', '/ubicaciones', '/empaque', '/usuarios']);
  });

  it('una encargada sin categorias.gestionar deja de ver Categorías', function () {
    const encargada = perfil('encargada');

    expect(
      rutas({
        ...encargada,
        permisos: encargada.permisos.filter(function (permiso) {
          return permiso !== 'categorias.gestionar';
        }),
      }),
    ).not.toContain('/categorias');
  });

  it('una sección con varias operaciones aparece con cualquiera de sus permisos', function () {
    for (const permiso of [
      'pedidos.crear_por_cliente',
      'pedidos.ver_todos',
      'pedidos.ver_propios',
      'pedidos.gestionar_todos',
      'pedidos.gestionar_propios',
    ] as Permiso[]) {
      expect(rutas(perfil('empacador', [permiso]))).toContain('/pedidos');
    }
    expect(rutas(perfil('empacador', ['facturas.ver']))).toContain('/facturas');
    expect(rutas(perfil('empacador', ['facturas.emitir']))).not.toContain('/facturas');
  });

  it('Mis pedidos solo aparece para el rol cliente, aunque otro rol tenga todos los permisos', function () {
    for (const rol of [
      'desarrollador',
      'dueno',
      'encargada',
      'empacador',
      'distribuidor',
    ] as RolDePrueba[]) {
      expect(rutas(perfil(rol, [...PERMISOS]))).not.toContain('/mis-pedidos');
    }
    expect(rutas(perfil('cliente'))).toContain('/mis-pedidos');
  });

  it('un cliente sin permisos de mis pedidos no ve la sección', function () {
    expect(rutas(perfil('cliente', ['mis_pedidos.crear']))).toEqual(['/catalogo']);
  });

  it('sin permisos no se ve ninguna sección', function () {
    expect(rutas(perfil('encargada', []))).toEqual([]);
  });

  it('cada sección usa solo permisos que existen en el catálogo', function () {
    const codigos = CATALOGO_PERMISOS.map(function (definicion) {
      return definicion.codigo as string;
    });
    for (const seccion of SECCIONES) {
      expect(seccion.permisos.length).toBeGreaterThan(0);
      for (const permiso of seccion.permisos) {
        expect(codigos).toContain(permiso);
      }
    }
  });
});

describe('entrada a Productos según sus permisos', function () {
  it.each([
    ['solo productos.ver', ['productos.ver'], '/productos'],
    ['solo productos.gestionar', ['productos.gestionar'], '/productos/nuevo'],
    ['productos.ver y productos.gestionar', ['productos.ver', 'productos.gestionar'], '/productos'],
  ] as [string, Permiso[], string][])('con %s lleva a %s', function (_caso, permisos, ruta) {
    expect(rutas(perfil('empacador', permisos))).toEqual([ruta]);
  });

  it('sin ninguno de los dos no aparece', function () {
    expect(rutas(perfil('empacador', ['costos.ver']))).toEqual([]);
  });
});

describe('seccionesDeBarra', function () {
  it('con cinco secciones o menos todas van en la barra', function () {
    expect(rutasDeBarra(perfil('distribuidor'))).toEqual({
      enBarra: ['/pedidos', '/catalogo', '/entregas', '/cobros'],
      enMas: [],
    });
  });

  it('la encargada conserva su barra y el resto va en "Más"', function () {
    expect(rutasDeBarra(perfil('encargada'))).toEqual({
      enBarra: ['/productos', '/movimientos', '/alertas-stock', '/pedidos'],
      enMas: [
        '/categorias',
        '/ubicaciones',
        '/facturas',
        '/devoluciones',
        '/catalogo',
        '/entregas',
        '/cobros',
      ],
    });
  });

  it('el dueño y el desarrollador tienen en la barra Reportes, Usuarios y Auditoría', function () {
    for (const rol of ['dueno', 'desarrollador'] as RolDePrueba[]) {
      expect(rutasDeBarra(perfil(rol)).enBarra).toEqual(['/reportes', '/usuarios', '/auditoria']);
    }
  });

  it('si el rol no tiene preferidas visibles, la barra toma las primeras cuatro', function () {
    const barra = rutasDeBarra(
      perfil('empacador', [
        'categorias.gestionar',
        'ubicaciones.gestionar',
        'empaque.gestionar',
        'entregas.gestionar',
        'cobros.registrar',
        'reportes.ver',
      ]),
    );

    expect(barra).toEqual({
      enBarra: ['/categorias', '/ubicaciones', '/empaque', '/entregas'],
      enMas: ['/cobros', '/reportes'],
    });
  });
});
