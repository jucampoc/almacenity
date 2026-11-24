import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  Categoria,
  ProductoDetalle,
  ProductoResumen,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const PREFIJO_CODIGO = 'E2E-';
const PREFIJO_CATEGORIA = 'E2E categoría';
const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;

describe('Productos (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idCategoriaHogar: number;
  let idCategoriaNueva: number;
  let idSimple: number;
  let idConVariantes: number;

  async function limpiar() {
    const filtroProducto = { producto: { codigo: { startsWith: PREFIJO_CODIGO } } };
    await prisma.precio.deleteMany({ where: filtroProducto });
    await prisma.variante.deleteMany({ where: filtroProducto });
    await prisma.producto.deleteMany({ where: { codigo: { startsWith: PREFIJO_CODIGO } } });
    await prisma.categoria.deleteMany({ where: { nombre: { startsWith: PREFIJO_CATEGORIA } } });
  }

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return respuesta.body as RespuestaInicioSesion;
  }

  function como(token: string, metodo: 'get' | 'post' | 'patch', ruta: string) {
    return request(app.getHttpServer())[metodo](ruta).set('Authorization', `Bearer ${token}`);
  }

  function mensaje(cuerpo: unknown): string | string[] {
    return (cuerpo as { message: string | string[] }).message;
  }

  function productoSimple(cambios: object = {}) {
    return {
      codigo: `${PREFIJO_CODIGO}x`,
      nombre: 'Producto E2E',
      categoriaId: idCategoriaHogar,
      precio: 1000,
      manejaVariantes: false,
      variantes: [{ costo: 500, stockMinimo: 1 }],
      ...cambios,
    };
  }

  function codigos(cuerpo: unknown): string[] {
    return (cuerpo as ProductoResumen[]).map(function (producto) {
      return producto.codigo;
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
    await limpiar();

    const encargada = await entrar('3000000001');
    tokenEncargada = encargada.tokenAcceso;
    idEncargada = encargada.usuario.id;
    tokenEmpacador = (await entrar('3000000002')).tokenAcceso;
    tokenCliente = (await entrar('3000000004')).tokenAcceso;

    const categorias = await como(tokenEncargada, 'get', '/api/inventario/categorias').expect(200);
    idCategoriaHogar = (categorias.body as Categoria[]).find(function (categoria) {
      return categoria.nombre === 'Hogar';
    })!.id;
  });

  afterAll(async function () {
    await limpiar();
    await app.close();
  });

  describe('semilla', function () {
    it('lista los 8 productos de la semilla y marca los 2 bajo el mínimo', async function () {
      const respuesta = await como(tokenEncargada, 'get', '/api/inventario/productos').expect(200);
      const productos = (respuesta.body as ProductoResumen[]).filter(function (producto) {
        return producto.codigo.startsWith('P-');
      });

      expect(codigos(productos)).toEqual(
        expect.arrayContaining([
          'P-001',
          'P-002',
          'P-003',
          'P-004',
          'P-005',
          'P-006',
          'P-007',
          'P-008',
        ]),
      );
      expect(
        productos
          .filter(function (producto) {
            return producto.bajoMinimo;
          })
          .map(function (producto) {
            return producto.codigo;
          })
          .sort(),
      ).toEqual(['P-002', 'P-007']);
      const toalla = productos.find(function (producto) {
        return producto.codigo === 'P-007';
      })!;
      expect(toalla).toMatchObject({ precioVigente: 22000, stockDisponibleTotal: 45 });
    });
  });

  describe('categorías', function () {
    it('crea una categoría y responde 409 si se repite sin distinguir mayúsculas', async function () {
      const creada = await como(tokenEncargada, 'post', '/api/inventario/categorias')
        .send({ nombre: `${PREFIJO_CATEGORIA} nueva` })
        .expect(201);
      idCategoriaNueva = (creada.body as Categoria).id;

      const repetida = await como(tokenEncargada, 'post', '/api/inventario/categorias')
        .send({ nombre: 'hOGAR' })
        .expect(409);
      expect(mensaje(repetida.body)).toBe('La categoría ya existe');
    });
  });

  describe('creación', function () {
    it('crea un producto sin variantes con la variante Única, stock 0, costo y precio', async function () {
      const respuesta = await como(tokenEncargada, 'post', '/api/inventario/productos')
        .send(
          productoSimple({
            codigo: 'e2e-001',
            nombre: 'Producto E2E simple',
            descripcion: 'Descripción de prueba',
            precio: 12500.5,
            variantes: [{ costo: 8000.25, stockMinimo: 3 }],
          }),
        )
        .expect(201);
      const producto = respuesta.body as ProductoDetalle;
      idSimple = producto.id;

      expect(producto).toMatchObject({
        codigo: 'E2E-001',
        manejaVariantes: false,
        precioVigente: 12500.5,
        stockDisponibleTotal: 0,
        bajoMinimo: true,
        ubicacion: null,
        categoria: { id: idCategoriaHogar, nombre: 'Hogar' },
      });
      expect(producto.variantes).toEqual([
        expect.objectContaining({
          nombre: 'Única',
          stockActual: 0,
          stockReservado: 0,
          stockDisponible: 0,
          stockMinimo: 3,
          costoPromedio: 8000.25,
        }),
      ]);
      const precios = await prisma.precio.findMany({ where: { productoId: idSimple } });
      expect(precios).toHaveLength(1);
      expect(precios[0]).toMatchObject({ usuarioId: idEncargada, origen: 'persona' });
      expect(
        await prisma.movimientoInventario.count({ where: { variante: { productoId: idSimple } } }),
      ).toBe(0);
    });

    it('crea un producto con 3 variantes en la categoría nueva', async function () {
      const respuesta = await como(tokenEncargada, 'post', '/api/inventario/productos')
        .send(
          productoSimple({
            codigo: 'E2E-002',
            nombre: 'Camiseta E2E',
            categoriaId: idCategoriaNueva,
            manejaVariantes: true,
            variantes: [
              { nombre: 'S', codigo: 'e2e-002-s', costo: 100, stockMinimo: 0 },
              { nombre: 'M', codigo: 'e2e-002-m', costo: 100, stockMinimo: 0 },
              { nombre: 'L', costo: 120, stockMinimo: 0 },
            ],
          }),
        )
        .expect(201);
      const producto = respuesta.body as ProductoDetalle;
      idConVariantes = producto.id;

      expect(
        producto.variantes.map(function (variante) {
          return [variante.nombre, variante.codigo];
        }),
      ).toEqual([
        ['S', 'E2E-002-S'],
        ['M', 'E2E-002-M'],
        ['L', null],
      ]);
      expect(producto.bajoMinimo).toBe(false);
    });
  });

  describe('consultas', function () {
    it.each([
      ['nombre sin distinguir mayúsculas', 'producto e2e simple', 'E2E-001'],
      ['código de producto', 'e2e-001', 'E2E-001'],
      ['código de variante', 'E2E-002-M', 'E2E-002'],
    ])('busca por %s', async function (_caso: string, busqueda: string, codigo: string) {
      const respuesta = await como(
        tokenEncargada,
        'get',
        `/api/inventario/productos?busqueda=${encodeURIComponent(busqueda)}`,
      ).expect(200);

      expect(codigos(respuesta.body)).toEqual([codigo]);
    });

    it('filtra por categoría', async function () {
      const respuesta = await como(
        tokenEncargada,
        'get',
        `/api/inventario/productos?categoriaId=${idCategoriaNueva}`,
      ).expect(200);

      expect(codigos(respuesta.body)).toEqual(['E2E-002']);
    });

    it('devuelve el detalle y 404 si no existe', async function () {
      const respuesta = await como(
        tokenEncargada,
        'get',
        `/api/inventario/productos/${idConVariantes}`,
      ).expect(200);

      expect((respuesta.body as ProductoDetalle).variantes).toHaveLength(3);
      await como(tokenEncargada, 'get', '/api/inventario/productos/999999').expect(404);
    });
  });

  describe('actualización', function () {
    it('actualiza el nombre y desactiva el producto', async function () {
      const respuesta = await como(tokenEncargada, 'patch', `/api/inventario/productos/${idSimple}`)
        .send({ nombre: 'Producto E2E renombrado', activo: false })
        .expect(200);

      expect(respuesta.body).toMatchObject({ nombre: 'Producto E2E renombrado', activo: false });
      const inactivos = await como(
        tokenEncargada,
        'get',
        '/api/inventario/productos?activo=false',
      ).expect(200);
      expect(codigos(inactivos.body)).toContain('E2E-001');
      const activos = await como(
        tokenEncargada,
        'get',
        '/api/inventario/productos?activo=true',
      ).expect(200);
      expect(codigos(activos.body)).not.toContain('E2E-001');
    });
  });

  describe('errores', function () {
    it('responde 409 con un código de producto repetido', async function () {
      const respuesta = await como(tokenEncargada, 'post', '/api/inventario/productos')
        .send(productoSimple({ codigo: 'p-001' }))
        .expect(409);

      expect(mensaje(respuesta.body)).toBe('El código de producto P-001 ya está registrado');
    });

    it('responde 409 con un código de variante repetido', async function () {
      const respuesta = await como(tokenEncargada, 'post', '/api/inventario/productos')
        .send(
          productoSimple({
            codigo: 'E2E-003',
            variantes: [{ codigo: 'E2E-002-S', costo: 1, stockMinimo: 0 }],
          }),
        )
        .expect(409);

      expect(mensaje(respuesta.body)).toBe('El código de variante E2E-002-S ya está registrado');
    });

    it.each([
      [
        'sin variantes con dos elementos',
        {
          variantes: [
            { costo: 1, stockMinimo: 0 },
            { costo: 1, stockMinimo: 0 },
          ],
        },
        'Un producto sin variantes debe tener exactamente una variante',
      ],
      [
        'sin variantes con nombre',
        { variantes: [{ nombre: 'Roja', costo: 1, stockMinimo: 0 }] },
        'La variante de un producto sin variantes no lleva nombre; se llama automáticamente "Única"',
      ],
      [
        'con variantes y una sola',
        { manejaVariantes: true, variantes: [{ nombre: 'Roja', costo: 1, stockMinimo: 0 }] },
        'Un producto con variantes debe tener al menos dos variantes',
      ],
      [
        'con variantes y una sin nombre',
        {
          manejaVariantes: true,
          variantes: [
            { nombre: 'Roja', costo: 1, stockMinimo: 0 },
            { costo: 1, stockMinimo: 0 },
          ],
        },
        'Cada variante debe tener un nombre',
      ],
      [
        'con nombres de variante repetidos',
        {
          manejaVariantes: true,
          variantes: [
            { nombre: 'Roja', costo: 1, stockMinimo: 0 },
            { nombre: 'ROJA', costo: 1, stockMinimo: 0 },
          ],
        },
        'El nombre de variante "ROJA" está repetido',
      ],
      ['con categoría inexistente', { categoriaId: 999999 }, 'La categoría no existe'],
      [
        'con códigos de variante repetidos en el formulario',
        {
          manejaVariantes: true,
          variantes: [
            { nombre: 'Roja', codigo: 'e2e-rep', costo: 1, stockMinimo: 0 },
            { nombre: 'Azul', codigo: 'E2E-REP', costo: 1, stockMinimo: 0 },
          ],
        },
        'El código de variante E2E-REP está repetido en el formulario',
      ],
    ])('responde 400 %s', async function (_caso: string, cambios: object, esperado: string) {
      const respuesta = await como(tokenEncargada, 'post', '/api/inventario/productos')
        .send(productoSimple({ codigo: 'E2E-400', ...cambios }))
        .expect(400);

      expect(mensaje(respuesta.body)).toBe(esperado);
    });

    it('responde 400 con mensajes en español por formato', async function () {
      const respuesta = await como(tokenEncargada, 'post', '/api/inventario/productos')
        .send(
          productoSimple({
            codigo: 'con espacio',
            precio: 10.123,
            variantes: [{ costo: -1, stockMinimo: 0 }],
          }),
        )
        .expect(400);

      expect(mensaje(respuesta.body)).toEqual([
        'El código solo puede contener letras, números y guiones',
        'El precio debe ser un número con máximo 2 decimales',
        'El costo no puede ser negativo',
      ]);
    });
  });

  describe('permisos', function () {
    it('el empacador lista pero no crea', async function () {
      await como(tokenEmpacador, 'get', '/api/inventario/productos').expect(200);
      await como(tokenEmpacador, 'get', '/api/inventario/categorias').expect(200);
      await como(tokenEmpacador, 'post', '/api/inventario/productos')
        .send(productoSimple())
        .expect(403);
      await como(tokenEmpacador, 'post', '/api/inventario/categorias')
        .send({ nombre: 'X' })
        .expect(403);
    });

    it('el cliente no puede listar', async function () {
      await como(tokenCliente, 'get', '/api/inventario/productos').expect(403);
    });
  });
});
