import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { INVENTARIO_RUTAS } from './aislamiento/inventario-rutas';
import {
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';
import { hostDeToken } from './dominio-e2e';

const ARCHIVO_CASOS = 'aislamiento-inventario.e2e-spec.ts';
const CONTRASENA_A = process.env.SEMILLA_DUENO_CONTRASENA as string;
const PREFIJO_A = 'AISA-';
const TABLAS_INVENTARIO = [
  'categorias',
  'cuartos',
  'ubicaciones',
  'productos',
  'variantes',
  'producto_fotos',
  'precios',
  'movimientos_inventario',
];
const MARCAS_B = ['aislamiento B', 'AISB-', 'Caja B1'];
const ID_INEXISTENTE = 2147483647;

type Metodo = 'get' | 'post' | 'patch' | 'put' | 'delete';

interface DatosB {
  fotoId: number;
  precioProgramadoId: number;
}

describe('Aislamiento del inventario entre empresas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let datosB: DatosB;
  let token: string;
  let categoriaA: number;
  let cuartoA: number;
  let productoA: number;
  let huellaInicial: Record<string, string>;

  function como(metodo: Metodo, ruta: string) {
    return request(app.getHttpServer())
      [metodo](`/api/inventario${ruta}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Host', hostDeToken(token));
  }

  async function huellaB(): Promise<Record<string, string>> {
    const resultado: Record<string, string> = {};
    for (const tabla of TABLAS_INVENTARIO) {
      const [fila] = await prisma.$queryRawUnsafe<{ huella: string }[]>(
        `SELECT count(*)::int || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, '|' ORDER BY t."id"), '')) AS "huella"
         FROM "${tabla}" t WHERE t."empresa_id" = $1`,
        semilla.empresaId,
      );
      resultado[tabla] = fila.huella;
    }
    return resultado;
  }

  function sinDatosDeB(cuerpo: unknown): void {
    const texto = JSON.stringify(cuerpo);
    for (const marca of MARCAS_B) {
      expect(texto).not.toContain(marca);
    }
  }

  async function noEncontrado(peticion: request.Test): Promise<void> {
    const respuesta = await peticion;
    expect(respuesta.status).toBe(404);
    sinDatosDeB(respuesta.body);
  }

  async function empresaDe(tabla: string, id: number): Promise<number> {
    const [fila] = await prisma.$queryRawUnsafe<{ empresaId: number }[]>(
      `SELECT "empresa_id" AS "empresaId" FROM "${tabla}" WHERE "id" = $1`,
      id,
    );
    return fila.empresaId;
  }

  async function limpiarA(): Promise<void> {
    const productos = { empresaId: EMPRESA_INICIAL_ID, codigo: { startsWith: PREFIJO_A } };
    await prisma.movimientoInventario.deleteMany({ where: { variante: { producto: productos } } });
    await prisma.precio.deleteMany({ where: { producto: productos } });
    await prisma.productoFoto.deleteMany({ where: { producto: productos } });
    await prisma.variante.deleteMany({ where: { producto: productos } });
    await prisma.producto.deleteMany({ where: productos });
    const nombres = [
      'Categoría de aislamiento B',
      'Cuarto de aislamiento B',
      `${PREFIJO_A}categoría`,
    ];
    await prisma.ubicacion.deleteMany({
      where: { empresaId: EMPRESA_INICIAL_ID, cuarto: { in: nombres } },
    });
    await prisma.cuarto.deleteMany({
      where: { empresaId: EMPRESA_INICIAL_ID, nombre: { in: nombres } },
    });
    await prisma.categoria.deleteMany({
      where: { empresaId: EMPRESA_INICIAL_ID, nombre: { in: nombres } },
    });
  }

  const CASOS: Record<string, () => Promise<void>> = {
    'GET /api/inventario/categorias': async function () {
      const respuesta = await como('get', '/categorias').expect(200);
      sinDatosDeB(respuesta.body);
      expect(
        (respuesta.body as { id: number }[]).some(function (categoria) {
          return categoria.id === semilla.categoriaId;
        }),
      ).toBe(false);
    },
    'POST /api/inventario/categorias': async function () {
      const respuesta = await como('post', '/categorias')
        .send({ nombre: 'Categoría de aislamiento B' })
        .expect(201);
      expect(await empresaDe('categorias', (respuesta.body as { id: number }).id)).toBe(
        EMPRESA_INICIAL_ID,
      );
    },
    'PATCH /api/inventario/categorias/:id': async function () {
      await noEncontrado(
        como('patch', `/categorias/${semilla.categoriaId}`).send({ nombre: 'Tomada por A' }),
      );
    },
    'POST /api/inventario/categorias/:id/mover-productos': async function () {
      const desdeB = await como('post', `/categorias/${semilla.categoriaId}/mover-productos`).send({
        categoriaDestinoId: categoriaA,
      });
      const haciaB = await como('post', `/categorias/${categoriaA}/mover-productos`).send({
        categoriaDestinoId: semilla.categoriaId,
      });
      const haciaInexistente = await como('post', `/categorias/${categoriaA}/mover-productos`).send(
        { categoriaDestinoId: ID_INEXISTENTE },
      );
      expect(desdeB.status).toBe(404);
      expect([haciaB.status, haciaB.body]).toEqual([
        haciaInexistente.status,
        haciaInexistente.body,
      ]);
      sinDatosDeB([desdeB.body, haciaB.body]);
    },
    'DELETE /api/inventario/categorias/:id': async function () {
      await noEncontrado(como('delete', `/categorias/${semilla.categoriaId}`));
    },
    'GET /api/inventario/productos': async function () {
      const todos = await como('get', '/productos').expect(200);
      const porCodigo = await como('get', `/productos?busqueda=${semilla.productoCodigo}`).expect(
        200,
      );
      const porCategoria = await como('get', `/productos?categoriaId=${semilla.categoriaId}`);
      sinDatosDeB([todos.body, porCodigo.body, porCategoria.body]);
      expect(porCodigo.body).toEqual([]);
    },
    'GET /api/inventario/productos/:id': async function () {
      await noEncontrado(como('get', `/productos/${semilla.productoId}`));
    },
    'POST /api/inventario/productos': async function () {
      const conCategoria = function (categoriaId: number) {
        return como('post', '/productos').send({
          codigo: `${PREFIJO_A}1`,
          nombre: 'Producto A con categoría de B',
          categoriaId,
          precio: 1000,
          manejaVariantes: false,
          variantes: [{ costo: 500, stockMinimo: 0 }],
        });
      };
      const conCategoriaB = await conCategoria(semilla.categoriaId);
      const conInexistente = await conCategoria(ID_INEXISTENTE);
      expect([conCategoriaB.status, conCategoriaB.body]).toEqual([
        conInexistente.status,
        conInexistente.body,
      ]);
      sinDatosDeB(conCategoriaB.body);
      const conCodigoB = await como('post', '/productos')
        .send({
          codigo: semilla.productoCodigo,
          nombre: 'Producto A con el código de B',
          categoriaId: categoriaA,
          precio: 1000,
          manejaVariantes: false,
          variantes: [{ costo: 500, stockMinimo: 0 }],
        })
        .expect(201);
      const id = (conCodigoB.body as { id: number }).id;
      expect(await empresaDe('productos', id)).toBe(EMPRESA_INICIAL_ID);
      await prisma.precio.deleteMany({ where: { productoId: id } });
      await prisma.variante.deleteMany({ where: { productoId: id } });
      await prisma.producto.delete({ where: { id } });
    },
    'PATCH /api/inventario/productos/:id': async function () {
      await noEncontrado(
        como('patch', `/productos/${semilla.productoId}`).send({ nombre: 'Tomado por A' }),
      );
      const conCategoriaB = await como('patch', `/productos/${productoA}`).send({
        categoriaId: semilla.categoriaId,
      });
      const conInexistente = await como('patch', `/productos/${productoA}`).send({
        categoriaId: ID_INEXISTENTE,
      });
      expect([conCategoriaB.status, conCategoriaB.body]).toEqual([
        conInexistente.status,
        conInexistente.body,
      ]);
    },
    'PATCH /api/inventario/variantes/:id': async function () {
      await noEncontrado(
        como('patch', `/variantes/${semilla.varianteId}`).send({ stockMinimo: 99 }),
      );
    },
    'GET /api/inventario/productos/:id/movimientos': async function () {
      await noEncontrado(como('get', `/productos/${semilla.productoId}/movimientos`));
    },
    'GET /api/inventario/productos/:id/precios': async function () {
      await noEncontrado(como('get', `/productos/${semilla.productoId}/precios`));
    },
    'POST /api/inventario/productos/:id/precios': async function () {
      await noEncontrado(
        como('post', `/productos/${semilla.productoId}/precios`).send({
          precio: 1,
          vigenteDesde: '2099-01-01',
        }),
      );
    },
    'DELETE /api/inventario/productos/:id/precios/:precioId': async function () {
      await noEncontrado(
        como('delete', `/productos/${semilla.productoId}/precios/${datosB.precioProgramadoId}`),
      );
      await noEncontrado(
        como('delete', `/productos/${productoA}/precios/${datosB.precioProgramadoId}`),
      );
    },
    'POST /api/inventario/productos/:id/fotos': async function () {
      await noEncontrado(
        como('post', `/productos/${semilla.productoId}/fotos`).attach(
          'foto',
          Buffer.from('no es una imagen'),
          'foto.jpg',
        ),
      );
    },
    'PATCH /api/inventario/productos/:id/fotos/:fotoId/principal': async function () {
      await noEncontrado(
        como('patch', `/productos/${semilla.productoId}/fotos/${datosB.fotoId}/principal`),
      );
      await noEncontrado(como('patch', `/productos/${productoA}/fotos/${datosB.fotoId}/principal`));
    },
    'DELETE /api/inventario/productos/:id/fotos/:fotoId': async function () {
      await noEncontrado(como('delete', `/productos/${semilla.productoId}/fotos/${datosB.fotoId}`));
      await noEncontrado(como('delete', `/productos/${productoA}/fotos/${datosB.fotoId}`));
    },
    'GET /api/inventario/ubicaciones': async function () {
      const respuesta = await como('get', '/ubicaciones').expect(200);
      sinDatosDeB(respuesta.body);
    },
    'POST /api/inventario/ubicaciones': async function () {
      await noEncontrado(
        como('post', '/ubicaciones').send({ cuartoId: semilla.cuartoId, caja: 'Caja de A' }),
      );
    },
    'PATCH /api/inventario/ubicaciones/:id': async function () {
      await noEncontrado(
        como('patch', `/ubicaciones/${semilla.ubicacionId}`).send({
          cuartoId: cuartoA,
          caja: 'Movida por A',
        }),
      );
    },
    'GET /api/inventario/cuartos': async function () {
      const respuesta = await como('get', '/cuartos').expect(200);
      sinDatosDeB(respuesta.body);
    },
    'POST /api/inventario/cuartos': async function () {
      const respuesta = await como('post', '/cuartos')
        .send({ nombre: 'Cuarto de aislamiento B' })
        .expect(201);
      expect(await empresaDe('cuartos', (respuesta.body as { id: number }).id)).toBe(
        EMPRESA_INICIAL_ID,
      );
    },
    'PATCH /api/inventario/cuartos/:id': async function () {
      await noEncontrado(
        como('patch', `/cuartos/${semilla.cuartoId}`).send({ nombre: 'Tomado por A' }),
      );
    },
    'PUT /api/inventario/productos/:id/ubicacion': async function () {
      await noEncontrado(
        como('put', `/productos/${semilla.productoId}/ubicacion`).send({
          cuarto: 'Cuarto de A',
          caja: 'Caja de A',
        }),
      );
      await como('put', `/productos/${productoA}/ubicacion`)
        .send({ cuarto: 'Cuarto de aislamiento B', caja: 'Caja B1' })
        .expect(200);
      const producto = await prisma.producto.findUniqueOrThrow({
        where: { id: productoA },
        include: { ubicacion: true },
      });
      expect(producto.ubicacion).toMatchObject({
        empresaId: EMPRESA_INICIAL_ID,
        cuarto: 'Cuarto de aislamiento B',
        caja: 'Caja B1',
      });
      expect(producto.ubicacionId).not.toBe(semilla.ubicacionId);
    },
    'DELETE /api/inventario/productos/:id/ubicacion': async function () {
      await noEncontrado(como('delete', `/productos/${semilla.productoId}/ubicacion`));
    },
    'GET /api/inventario/alertas-stock': async function () {
      const todas = await como('get', '/alertas-stock').expect(200);
      const porCodigo = await como(
        'get',
        `/alertas-stock?busqueda=${semilla.productoCodigo}`,
      ).expect(200);
      const porCategoria = await como(
        'get',
        `/alertas-stock?categoriaId=${semilla.categoriaId}`,
      ).expect(200);
      sinDatosDeB([todas.body, porCodigo.body, porCategoria.body]);
    },
    'GET /api/inventario/alertas-stock/resumen': async function () {
      await fijarMinimoB(2);
      const antes = await como('get', '/alertas-stock/resumen').expect(200);
      await fijarMinimoB(1000);
      const despues = await como('get', '/alertas-stock/resumen').expect(200);
      expect(despues.body).toEqual(antes.body);
    },
    'POST /api/inventario/movimientos/entradas': async function () {
      await noEncontradoOInvalido(
        como('post', '/movimientos/entradas').send({
          lineas: [{ varianteId: semilla.varianteId, cantidad: 5, costoUnitario: 100 }],
        }),
      );
    },
    'POST /api/inventario/movimientos/salidas': async function () {
      await noEncontradoOInvalido(
        como('post', '/movimientos/salidas').send({
          lineas: [{ varianteId: semilla.varianteId, cantidad: 1 }],
          motivo: 'Salida tomada por A',
        }),
      );
    },
    'POST /api/inventario/movimientos/ajustes': async function () {
      await noEncontradoOInvalido(
        como('post', '/movimientos/ajustes').send({
          lineas: [{ varianteId: semilla.varianteId, stockContado: 0 }],
          motivo: 'Ajuste tomado por A',
        }),
      );
    },
  };

  async function fijarMinimoB(stockMinimo: number): Promise<void> {
    await prisma.$executeRawUnsafe(
      'UPDATE "variantes" SET "stock_minimo" = $1 WHERE "id" = $2',
      stockMinimo,
      semilla.varianteId,
    );
  }

  async function noEncontradoOInvalido(peticion: request.Test): Promise<void> {
    const respuesta = await peticion;
    expect([400, 404]).toContain(respuesta.status);
    sinDatosDeB(respuesta.body);
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiarA();
    semilla = await sembrarEmpresaB(prisma);
    const foto = await prisma.productoFoto.create({
      data: {
        empresaId: semilla.empresaId,
        productoId: semilla.productoId,
        url: '/api/archivos/productos/aislamiento-b.webp',
        urlMiniatura: '/api/archivos/productos/aislamiento-b-miniatura.webp',
        principal: true,
      },
    });
    const precio = await prisma.precio.create({
      data: {
        empresaId: semilla.empresaId,
        productoId: semilla.productoId,
        precio: '12000',
        vigenteDesde: new Date(Date.UTC(2099, 0, 1)),
        usuarioId: semilla.usuarios.encargada.id,
      },
    });
    datosB = { fotoId: foto.id, precioProgramadoId: precio.id };
    await prisma.variante.update({
      where: { id: semilla.varianteId },
      data: { stockMinimo: 1000 },
    });

    const categoria = await prisma.categoria.create({
      data: { empresaId: EMPRESA_INICIAL_ID, nombre: `${PREFIJO_A}categoría` },
    });
    categoriaA = categoria.id;
    cuartoA = (
      await prisma.cuarto.create({
        data: { empresaId: EMPRESA_INICIAL_ID, nombre: `${PREFIJO_A}categoría` },
      })
    ).id;
    productoA = (
      await prisma.producto.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          codigo: `${PREFIJO_A}base`,
          nombre: 'Producto A de aislamiento',
          categoriaId: categoriaA,
          variantes: { create: { nombre: 'Única' } },
        },
      })
    ).id;

    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono: '3000000001', contrasena: CONTRASENA_A })
      .expect(200);
    token = (respuesta.body as RespuestaInicioSesion).tokenAcceso;
    huellaInicial = await huellaB();
  });

  afterEach(async function () {
    expect(await huellaB()).toEqual(huellaInicial);
  });

  afterAll(async function () {
    await limpiarA();
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  it('cubre exactamente las rutas que el inventario de rutas asigna a este archivo', function () {
    const asignadas = Object.entries(INVENTARIO_RUTAS)
      .filter(function ([, estado]) {
        return 'caso' in estado && estado.caso === ARCHIVO_CASOS;
      })
      .map(function ([ruta]) {
        return ruta;
      })
      .sort();

    expect(Object.keys(CASOS).sort()).toEqual(asignadas);
  });

  it.each(Object.keys(CASOS))(
    '%s con credenciales de A no lee ni modifica datos de B',
    async function (ruta) {
      await CASOS[ruta]();
    },
  );
});
