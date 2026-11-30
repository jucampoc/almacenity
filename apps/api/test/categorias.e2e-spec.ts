import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  Categoria,
  CategoriaConConteo,
  ErrorCategoriaConProductos,
  ProductoResumen,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import {
  ajustarPermisosDePrueba,
  asignacionDeRol,
  clientePropietario,
  quitarAjustesDePrueba,
  usuarioDeEmpresaInicial,
} from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const RUTA = '/api/inventario/categorias';
const PREFIJO_CATEGORIA = 'E2E Cat';
const PREFIJO_CODIGO = 'e2e-cat-';
const TELEFONO_PRUEBA = '3990003001';
const CONTRASENA_PRUEBA = 'clave-categorias-1';
const ORDEN_NATURAL = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

type Metodo = 'get' | 'post' | 'patch' | 'delete';

describe('Categorías (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idHogar: number;

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, metodo: Metodo, ruta: string) {
    return request(app.getHttpServer())[metodo](ruta).set('Authorization', `Bearer ${token}`);
  }

  async function crearCategoria(nombre: string): Promise<Categoria> {
    const respuesta = await como(tokenEncargada, 'post', RUTA).send({ nombre }).expect(201);
    return respuesta.body as Categoria;
  }

  async function crearProducto(codigo: string, categoriaId: number, activo = true) {
    const respuesta = await como(tokenEncargada, 'post', '/api/inventario/productos')
      .send({
        codigo: `${PREFIJO_CODIGO}${codigo}`,
        nombre: `Producto ${codigo}`,
        categoriaId,
        precio: 1000,
        manejaVariantes: false,
        variantes: [{ costo: 500, stockMinimo: 0 }],
      })
      .expect(201);
    const id = (respuesta.body as { id: number }).id;
    if (!activo) {
      await prisma.producto.update({ where: { id }, data: { activo: false } });
    }
    return id;
  }

  async function listar(): Promise<CategoriaConConteo[]> {
    const respuesta = await como(tokenEncargada, 'get', RUTA).expect(200);
    return respuesta.body as CategoriaConConteo[];
  }

  async function limpiar() {
    const codigo = { startsWith: PREFIJO_CODIGO, mode: 'insensitive' as const };
    await prisma.precio.deleteMany({ where: { producto: { codigo } } });
    await prisma.variante.deleteMany({ where: { producto: { codigo } } });
    await prisma.producto.deleteMany({ where: { codigo } });
    await prisma.categoria.deleteMany({
      where: { nombre: { startsWith: PREFIJO_CATEGORIA, mode: 'insensitive' } },
    });
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idHogar = (await prisma.categoria.findFirstOrThrow({ where: { nombre: 'Hogar' } })).id;
  });

  afterEach(limpiar);

  afterAll(async function () {
    await app.close();
  });

  describe('listado', function () {
    it('trae los conteos de todos los productos y de los activos, en orden natural', async function () {
      const categorias = await listar();
      const esperadas = await prisma.categoria.findMany({
        include: { productos: { select: { activo: true } } },
      });

      expect(categorias).toEqual(
        esperadas
          .map(function (categoria) {
            return {
              id: categoria.id,
              nombre: categoria.nombre,
              productos: categoria.productos.length,
              productosActivos: categoria.productos.filter(function (producto) {
                return producto.activo;
              }).length,
            };
          })
          .sort(function (a, b) {
            return ORDEN_NATURAL.compare(a.nombre, b.nombre) || a.id - b.id;
          }),
      );
      expect(
        categorias.map(function (categoria) {
          return categoria.nombre;
        }),
      ).toEqual(expect.arrayContaining(['Aseo', 'Cocina', 'Hogar']));
    });

    it('cuenta aparte los productos inactivos', async function () {
      const categoria = await crearCategoria(`${PREFIJO_CATEGORIA} conteo`);
      await crearProducto('activo', categoria.id);
      await crearProducto('inactivo', categoria.id, false);

      const fila = (await listar()).find(function (actual) {
        return actual.id === categoria.id;
      });

      expect(fila).toEqual({ ...categoria, productos: 2, productosActivos: 1 });
    });
  });

  describe('crear y renombrar', function () {
    it('crea, renombra y con otras mayúsculas responde 200 sin cambios', async function () {
      const creada = await crearCategoria(`${PREFIJO_CATEGORIA} Jardín`);

      const renombrada = await como(tokenEncargada, 'patch', `${RUTA}/${creada.id}`)
        .send({ nombre: `  ${PREFIJO_CATEGORIA} Patio ` })
        .expect(200);
      expect(renombrada.body).toEqual({ id: creada.id, nombre: `${PREFIJO_CATEGORIA} Patio` });

      const mayusculas = await como(tokenEncargada, 'patch', `${RUTA}/${creada.id}`)
        .send({ nombre: `${PREFIJO_CATEGORIA} PATIO`.toUpperCase() })
        .expect(200);
      expect(mayusculas.body).toEqual({ id: creada.id, nombre: `${PREFIJO_CATEGORIA} Patio` });
      expect((await prisma.categoria.findUniqueOrThrow({ where: { id: creada.id } })).nombre).toBe(
        `${PREFIJO_CATEGORIA} Patio`,
      );
    });

    it('un nombre usado por otra categoría responde 409 al crear y al renombrar', async function () {
      const creada = await crearCategoria(`${PREFIJO_CATEGORIA} única`);

      const alCrear = await como(tokenEncargada, 'post', RUTA).send({ nombre: 'aSEO' }).expect(409);
      const alRenombrar = await como(tokenEncargada, 'patch', `${RUTA}/${creada.id}`)
        .send({ nombre: 'HOGAR' })
        .expect(409);

      for (const respuesta of [alCrear, alRenombrar]) {
        expect(respuesta.body).toMatchObject({ message: 'La categoría ya existe' });
      }
    });

    it('renombrar una categoría inexistente responde 404', async function () {
      await como(tokenEncargada, 'patch', `${RUTA}/999999`).send({ nombre: 'X' }).expect(404);
    });

    it('dos creaciones simultáneas que solo difieren en mayúsculas: una 201 y otra 409', async function () {
      for (const nombre of ['Jardín', 'Terraza', 'Baño']) {
        const respuestas = await Promise.all([
          como(tokenEncargada, 'post', RUTA).send({ nombre: `${PREFIJO_CATEGORIA} ${nombre}` }),
          como(tokenEncargada, 'post', RUTA).send({
            nombre: `${PREFIJO_CATEGORIA} ${nombre}`.toUpperCase(),
          }),
        ]);

        expect(
          respuestas
            .map(function (respuesta) {
              return respuesta.status;
            })
            .sort(),
        ).toEqual([201, 409]);
        expect(
          await prisma.categoria.count({
            where: { nombre: { equals: `${PREFIJO_CATEGORIA} ${nombre}`, mode: 'insensitive' } },
          }),
        ).toBe(1);
      }
    });
  });

  describe('mover productos', function () {
    it('mueve activos e inactivos y el listado de productos lo refleja', async function () {
      const origen = await crearCategoria(`${PREFIJO_CATEGORIA} origen`);
      const destino = await crearCategoria(`${PREFIJO_CATEGORIA} destino`);
      const ids = [
        await crearProducto('mover-1', origen.id),
        await crearProducto('mover-2', origen.id, false),
      ];

      const respuesta = await como(tokenEncargada, 'post', `${RUTA}/${origen.id}/mover-productos`)
        .send({ categoriaDestinoId: destino.id })
        .expect(200);

      expect(respuesta.body).toEqual({ movidos: 2 });
      const enDestino = await como(
        tokenEncargada,
        'get',
        `/api/inventario/productos?categoriaId=${destino.id}`,
      ).expect(200);
      expect(
        (enDestino.body as ProductoResumen[])
          .map(function (producto) {
            return producto.id;
          })
          .sort(),
      ).toEqual([...ids].sort());
      const conteos = await listar();
      expect(
        conteos.find(function (fila) {
          return fila.id === origen.id;
        }),
      ).toMatchObject({ productos: 0, productosActivos: 0 });
      expect(
        conteos.find(function (fila) {
          return fila.id === destino.id;
        }),
      ).toMatchObject({ productos: 2, productosActivos: 1 });
    });

    it('valida el destino y el origen', async function () {
      const origen = await crearCategoria(`${PREFIJO_CATEGORIA} validar`);

      const mismo = await como(tokenEncargada, 'post', `${RUTA}/${origen.id}/mover-productos`)
        .send({ categoriaDestinoId: origen.id })
        .expect(400);
      const destinoInexistente = await como(
        tokenEncargada,
        'post',
        `${RUTA}/${origen.id}/mover-productos`,
      )
        .send({ categoriaDestinoId: 999999 })
        .expect(400);
      await como(tokenEncargada, 'post', `${RUTA}/999999/mover-productos`)
        .send({ categoriaDestinoId: origen.id })
        .expect(404);
      const sinDestino = await como(tokenEncargada, 'post', `${RUTA}/${origen.id}/mover-productos`)
        .send({})
        .expect(400);

      expect(mismo.body).toMatchObject({
        message: 'La categoría de destino debe ser distinta de la de origen',
      });
      expect(destinoInexistente.body).toMatchObject({
        message: 'La categoría de destino no existe',
      });
      expect((sinDestino.body as { message: string[] }).message).toEqual([
        'La categoría de destino es obligatoria',
      ]);
    });
  });

  describe('eliminar', function () {
    it('con productos responde 409 con el conteo y no la elimina', async function () {
      const categoria = await crearCategoria(`${PREFIJO_CATEGORIA} llena`);
      await crearProducto('lleno-1', categoria.id);
      await crearProducto('lleno-2', categoria.id, false);

      const respuesta = await como(tokenEncargada, 'delete', `${RUTA}/${categoria.id}`).expect(409);

      expect(respuesta.body as ErrorCategoriaConProductos).toEqual({
        statusCode: 409,
        message: 'La categoría tiene 2 productos. Muévelos a otra categoría antes de eliminarla.',
        error: 'Conflict',
        productos: 2,
      });
      expect(await prisma.categoria.count({ where: { id: categoria.id } })).toBe(1);
    });

    it('vacía responde 204 y desaparece del listado y del catálogo público', async function () {
      const categoria = await crearCategoria(`${PREFIJO_CATEGORIA} temporal`);
      await crearProducto('visible', categoria.id);
      const antes = await request(app.getHttpServer()).get('/api/catalogo/categorias').expect(200);
      expect(antes.body as Categoria[]).toContainEqual(categoria);

      await como(tokenEncargada, 'post', `${RUTA}/${categoria.id}/mover-productos`)
        .send({ categoriaDestinoId: idHogar })
        .expect(200);
      await como(tokenEncargada, 'delete', `${RUTA}/${categoria.id}`).expect(204);

      const despues = await request(app.getHttpServer())
        .get('/api/catalogo/categorias')
        .expect(200);
      expect(despues.body as Categoria[]).not.toContainEqual(categoria);
      expect(
        (await listar()).some(function (fila) {
          return fila.id === categoria.id;
        }),
      ).toBe(false);
    });

    it('una categoría inexistente responde 404', async function () {
      await como(tokenEncargada, 'delete', `${RUTA}/999999`).expect(404);
    });
  });

  describe('permisos', function () {
    it('el empacador lista pero no crea, renombra, mueve ni elimina', async function () {
      const categoria = await crearCategoria(`${PREFIJO_CATEGORIA} permisos`);

      await como(tokenEmpacador, 'get', RUTA).expect(200);
      await como(tokenEmpacador, 'post', RUTA)
        .send({ nombre: `${PREFIJO_CATEGORIA} x` })
        .expect(403);
      await como(tokenEmpacador, 'patch', `${RUTA}/${categoria.id}`)
        .send({ nombre: 'X' })
        .expect(403);
      await como(tokenEmpacador, 'post', `${RUTA}/${categoria.id}/mover-productos`)
        .send({ categoriaDestinoId: idHogar })
        .expect(403);
      await como(tokenEmpacador, 'delete', `${RUTA}/${categoria.id}`).expect(403);
      expect(await prisma.categoria.count({ where: { id: categoria.id } })).toBe(1);
    });

    it.each([
      [
        'distribuidor',
        function () {
          return tokenDistribuidor;
        },
      ],
      [
        'cliente',
        function () {
          return tokenCliente;
        },
      ],
    ])('el %s recibe 403 en todas las rutas', async function (_rol, token) {
      await como(token(), 'get', RUTA).expect(403);
      await como(token(), 'post', RUTA)
        .send({ nombre: `${PREFIJO_CATEGORIA} y` })
        .expect(403);
      await como(token(), 'patch', `${RUTA}/${idHogar}`).send({ nombre: 'X' }).expect(403);
      await como(token(), 'post', `${RUTA}/${idHogar}/mover-productos`)
        .send({ categoriaDestinoId: idHogar })
        .expect(403);
      await como(token(), 'delete', `${RUTA}/${idHogar}`).expect(403);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA).expect(401);
      await request(app.getHttpServer()).delete(`${RUTA}/${idHogar}`).expect(401);
    });
  });

  describe('listado según productos.ver y productos.gestionar', function () {
    let idUsuario: number;
    let idAsignador: number;
    let tokenUsuario: string;

    async function ajustar(ajustes: [string, 'concedido' | 'quitado'][]) {
      await quitarAjustesDePrueba({ where: { usuarioId: idUsuario } });
      await ajustarPermisosDePrueba({
        data: ajustes.map(function ([permiso, tipo]) {
          return { usuarioId: idUsuario, permiso, tipo, asignadoPorId: idAsignador };
        }),
      });
    }

    async function idsListados(token: string): Promise<number[]> {
      const respuesta = await como(token, 'get', RUTA).expect(200);
      return (respuesta.body as CategoriaConConteo[]).map(function (categoria) {
        return categoria.id;
      });
    }

    beforeAll(async function () {
      await prisma.usuario.deleteMany({ where: { telefono: TELEFONO_PRUEBA } });
      idAsignador = (
        await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
      ).id;
      idUsuario = (
        await prisma.usuario.create({
          data: {
            nombre: 'Usuario categorías e2e',
            telefono: TELEFONO_PRUEBA,
            ...(await asignacionDeRol('empacador')),
            contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
          },
        })
      ).id;
      const respuesta = await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .send({ telefono: TELEFONO_PRUEBA, contrasena: CONTRASENA_PRUEBA })
        .expect(200);
      tokenUsuario = (respuesta.body as RespuestaInicioSesion).tokenAcceso;
    });

    afterAll(async function () {
      await quitarAjustesDePrueba({ where: { usuarioId: idUsuario } });
      await prisma.usuario.deleteMany({ where: { id: idUsuario } });
    });

    it.each([
      ['solo productos.ver', []],
      [
        'solo productos.gestionar',
        [
          ['productos.ver', 'quitado'],
          ['productos.gestionar', 'concedido'],
        ],
      ],
      ['productos.ver y productos.gestionar', [['productos.gestionar', 'concedido']]],
    ] as [string, [string, 'concedido' | 'quitado'][]][])(
      'con %s recibe la lista completa, incluidas las categorías sin productos',
      async function (_caso, ajustes) {
        const vacia = await crearCategoria(`${PREFIJO_CATEGORIA} vacía`);
        await ajustar(ajustes);

        const ids = await idsListados(tokenUsuario);

        expect(ids).toContain(vacia.id);
        expect(ids).toEqual(await idsListados(tokenEncargada));
      },
    );

    it('con solo productos.gestionar sigue sin poder crear categorías', async function () {
      await ajustar([
        ['productos.ver', 'quitado'],
        ['productos.gestionar', 'concedido'],
      ]);

      await como(tokenUsuario, 'post', RUTA)
        .send({ nombre: `${PREFIJO_CATEGORIA} sin permiso` })
        .expect(403);
    });

    it('sin ninguno de los dos permisos recibe 403', async function () {
      await ajustar([['productos.ver', 'quitado']]);

      const respuesta = await como(tokenUsuario, 'get', RUTA).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(
        'No tienes permiso para realizar esta acción',
      );
    });
  });
});
