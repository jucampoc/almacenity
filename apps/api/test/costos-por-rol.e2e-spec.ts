import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { ProductoDetalleConCostos, RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const PATRON_COSTO = /costo|valorReposicion/i;

function clavesConCosto(valor: unknown, ruta = ''): string[] {
  if (Array.isArray(valor)) {
    return valor.flatMap(function (elemento, indice) {
      return clavesConCosto(elemento, `${ruta}[${indice}]`);
    });
  }
  if (valor !== null && typeof valor === 'object') {
    return Object.entries(valor).flatMap(function ([clave, interno]) {
      const propia = PATRON_COSTO.test(clave) ? [`${ruta}.${clave}`] : [];
      return [...propia, ...clavesConCosto(interno, `${ruta}.${clave}`)];
    });
  }
  return [];
}

describe('Costos según el rol (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenEmpacador: string;
  let tokenEncargada: string;
  let tokenDueno: string;
  let idToalla: number;
  let idEscoba: number;
  let idCortina: number;
  let ubicacionCortina: number | null;

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function llamar(metodo: 'get' | 'put' | 'delete', ruta: string, token: string, cuerpo?: object) {
    const peticion = request(app.getHttpServer())
      [metodo](ruta)
      .set('Authorization', `Bearer ${token}`);
    return cuerpo ? peticion.send(cuerpo) : peticion;
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = app.get(PrismaService);
    tokenDueno = await entrar('3000000000');
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    idToalla = (await prisma.producto.findUniqueOrThrow({ where: { codigo: 'P-007' } })).id;
    idEscoba = (await prisma.producto.findUniqueOrThrow({ where: { codigo: 'P-001' } })).id;
    const cortina = await prisma.producto.findUniqueOrThrow({ where: { codigo: 'P-006' } });
    idCortina = cortina.id;
    ubicacionCortina = cortina.ubicacionId;
  });

  afterAll(async function () {
    await prisma.producto.update({
      where: { id: idCortina },
      data: { ubicacionId: ubicacionCortina },
    });
    await app.close();
  });

  it('ninguna ruta que puede llamar el empacador devuelve claves de costo', async function () {
    const casos: [string, () => request.Test, number][] = [
      [
        'GET /inventario/productos',
        function () {
          return llamar('get', '/api/inventario/productos', tokenEmpacador);
        },
        200,
      ],
      [
        'GET /inventario/productos/:id (toalla, con variantes)',
        function () {
          return llamar('get', `/api/inventario/productos/${idToalla}`, tokenEmpacador);
        },
        200,
      ],
      [
        'GET /inventario/productos/:id (escoba, sin variantes)',
        function () {
          return llamar('get', `/api/inventario/productos/${idEscoba}`, tokenEmpacador);
        },
        200,
      ],
      [
        'GET /inventario/categorias',
        function () {
          return llamar('get', '/api/inventario/categorias', tokenEmpacador);
        },
        200,
      ],
      [
        'GET /inventario/ubicaciones',
        function () {
          return llamar('get', '/api/inventario/ubicaciones', tokenEmpacador);
        },
        200,
      ],
      [
        'PUT /inventario/productos/:id/ubicacion',
        function () {
          return llamar('put', `/api/inventario/productos/${idCortina}/ubicacion`, tokenEmpacador, {
            cuarto: 'Cuarto 1',
            caja: 'Caja 2',
          });
        },
        200,
      ],
      [
        'DELETE /inventario/productos/:id/ubicacion',
        function () {
          return llamar(
            'delete',
            `/api/inventario/productos/${idCortina}/ubicacion`,
            tokenEmpacador,
          );
        },
        200,
      ],
    ];

    const hallazgos: Record<string, string[]> = {};
    for (const [nombre, hacer, estado] of casos) {
      const respuesta = await hacer().expect(estado);
      hallazgos[nombre] = clavesConCosto(respuesta.body);
    }

    expect(hallazgos).toEqual(
      Object.fromEntries(
        casos.map(function ([nombre]) {
          return [nombre, []];
        }),
      ),
    );
  });

  it('el detalle de la toalla del empacador conserva el stock de cada variante', async function () {
    const respuesta = await llamar(
      'get',
      `/api/inventario/productos/${idToalla}`,
      tokenEmpacador,
    ).expect(200);
    const producto = respuesta.body as ProductoDetalleConCostos;

    expect(producto.variantes).toHaveLength(3);
    for (const variante of producto.variantes) {
      expect(Object.keys(variante).sort()).toEqual([
        'activo',
        'codigo',
        'id',
        'nombre',
        'stockActual',
        'stockDisponible',
        'stockMinimo',
        'stockReservado',
      ]);
    }
  });

  it.each([
    ['encargada', 'tokenEncargada'],
    ['dueño', 'tokenDueno'],
  ])('para %s el detalle incluye costoPromedio en cada variante', async function (_rol, nombre) {
    const token = nombre === 'tokenEncargada' ? tokenEncargada : tokenDueno;
    const respuesta = await llamar('get', `/api/inventario/productos/${idToalla}`, token).expect(
      200,
    );
    const producto = respuesta.body as ProductoDetalleConCostos;

    for (const variante of producto.variantes) {
      expect(typeof variante.costoPromedio).toBe('number');
    }
    expect(clavesConCosto(producto)).toEqual([
      '.variantes[0].costoPromedio',
      '.variantes[1].costoPromedio',
      '.variantes[2].costoPromedio',
    ]);
  });
});
