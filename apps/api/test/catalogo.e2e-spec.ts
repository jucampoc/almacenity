import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  Categoria,
  PaginaCatalogo,
  ProductoCatalogoDetalle,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { puedeVerCostos } from './../src/comun/permisos/costos';
import { PrismaService } from './../src/prisma/prisma.service';
import { buscarClaves } from './detector-claves';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const PATRON_PRIVADO =
  /costo|valorReposicion|stockActual|stockReservado|stockMinimo|ubicacion|^activo$/i;
const VARIABLES = { CONFIAR_PROXY: '1', LIMITE_PUBLICO_POR_MINUTO: '120' };
const NOMBRES_SEMILLA = [
  'Canasta organizadora',
  'Cortina de baño',
  'Escoba plástica',
  'Juego de cubiertos x24',
  'Juego de vasos x6',
  'Olla de aluminio 20 cm',
  'Toalla de baño',
  'Trapero de algodón',
];

describe('Catálogo público (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenEncargada: string;
  const ids: Record<string, number> = {};
  const variantes: Record<string, number> = {};
  const anteriores: Record<string, string | undefined> = {};

  function obtener(ruta: string, consulta: Record<string, string> = {}, token?: string) {
    const peticion = request(app.getHttpServer()).get(`/api/catalogo${ruta}`).query(consulta);
    return token ? peticion.set('Authorization', `Bearer ${token}`) : peticion;
  }

  async function listar(consulta: Record<string, string> = {}) {
    return (await obtener('/productos', consulta).expect(200)).body as PaginaCatalogo;
  }

  function nombres(pagina: PaginaCatalogo): string[] {
    return pagina.productos.map(function (producto) {
      return producto.nombre;
    });
  }

  async function detalle(codigo: string) {
    return (await obtener(`/productos/${ids[codigo]}`).expect(200)).body as ProductoCatalogoDetalle;
  }

  beforeAll(async function () {
    for (const [variable, valor] of Object.entries(VARIABLES)) {
      anteriores[variable] = process.env[variable];
      process.env[variable] = valor;
    }
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = app.get(PrismaService);
    const sesion = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono: '3000000001', contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    tokenEncargada = (sesion.body as RespuestaInicioSesion).tokenAcceso;
    for (const producto of await prisma.producto.findMany({ include: { variantes: true } })) {
      ids[producto.codigo] = producto.id;
      for (const variante of producto.variantes) {
        variantes[`${producto.codigo}-${variante.nombre}`] = variante.id;
      }
    }
  });

  afterAll(async function () {
    for (const [variable, valor] of Object.entries(anteriores)) {
      if (valor === undefined) {
        delete process.env[variable];
      } else {
        process.env[variable] = valor;
      }
    }
    await app.close();
  });

  it('sin token responde los 8 productos de la semilla con sus precios, en orden', async function () {
    const pagina = await listar();

    expect(nombres(pagina)).toEqual(NOMBRES_SEMILLA);
    expect(pagina).toMatchObject({ total: 8, pagina: 1, porPagina: 24, totalPaginas: 1 });
    expect(
      Object.fromEntries(
        pagina.productos.map(function (producto) {
          return [producto.codigo, producto.precio];
        }),
      ),
    ).toEqual({
      'P-001': 9900,
      'P-002': 11000,
      'P-003': 42000,
      'P-004': 55000,
      'P-005': 15000,
      'P-006': 19900,
      'P-007': 22000,
      'P-008': 18000,
    });
    expect(
      pagina.productos.find(function (producto) {
        return producto.codigo === 'P-007';
      }),
    ).toMatchObject({ disponible: 45, agotado: false, categoria: { nombre: 'Hogar' } });
  });

  it('las categorías son las que tienen productos visibles', async function () {
    const categorias = (await obtener('/categorias').expect(200)).body as Categoria[];

    expect(
      categorias.map(function (categoria) {
        return categoria.nombre;
      }),
    ).toEqual(['Aseo', 'Cocina', 'Hogar']);
  });

  describe('visibilidad', function () {
    it('un producto desactivado no aparece y su detalle responde 404', async function () {
      await prisma.producto.update({ where: { id: ids['P-005'] }, data: { activo: false } });
      try {
        expect(nombres(await listar())).not.toContain('Canasta organizadora');
        await obtener(`/productos/${ids['P-005']}`).expect(404);
      } finally {
        await prisma.producto.update({ where: { id: ids['P-005'] }, data: { activo: true } });
      }
    });

    it('un producto con precio solo futuro no aparece y su detalle responde 404', async function () {
      const precio = await prisma.precio.findFirstOrThrow({ where: { productoId: ids['P-006'] } });
      await prisma.precio.update({
        where: { id: precio.id },
        data: { vigenteDesde: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
      });
      try {
        expect(nombres(await listar())).not.toContain('Cortina de baño');
        await obtener(`/productos/${ids['P-006']}`).expect(404);
      } finally {
        await prisma.precio.update({
          where: { id: precio.id },
          data: { vigenteDesde: precio.vigenteDesde },
        });
      }
    });

    it('una variante inactiva no aparece ni suma al disponible', async function () {
      await prisma.variante.update({
        where: { id: variantes['P-007-Gris'] },
        data: { activo: false },
      });
      try {
        const toalla = await detalle('P-007');
        expect(
          toalla.variantes.map(function (variante) {
            return variante.nombre;
          }),
        ).toEqual(['Blanca', 'Azul']);
        expect(toalla.disponible).toBe(27);
      } finally {
        await prisma.variante.update({
          where: { id: variantes['P-007-Gris'] },
          data: { activo: true },
        });
      }
    });

    it('una categoría sin productos visibles no aparece', async function () {
      await prisma.producto.updateMany({
        where: { id: { in: [ids['P-001'], ids['P-002']] } },
        data: { activo: false },
      });
      try {
        const categorias = (await obtener('/categorias').expect(200)).body as Categoria[];
        expect(
          categorias.map(function (categoria) {
            return categoria.nombre;
          }),
        ).toEqual(['Cocina', 'Hogar']);
      } finally {
        await prisma.producto.updateMany({
          where: { id: { in: [ids['P-001'], ids['P-002']] } },
          data: { activo: true },
        });
      }
    });

    it('una variante con todo su stock reservado cuenta como agotada y va al final', async function () {
      await prisma.variante.update({
        where: { id: variantes['P-001-Única'] },
        data: { stockReservado: 40 },
      });
      try {
        const pagina = await listar();
        expect(nombres(pagina)[pagina.productos.length - 1]).toBe('Escoba plástica');
        expect(pagina.productos[pagina.productos.length - 1]).toMatchObject({
          disponible: 0,
          agotado: true,
        });
        expect(nombres(await listar({ soloDisponibles: 'true' }))).not.toContain('Escoba plástica');
        expect((await detalle('P-001')).variantes[0].disponible).toBe(0);
      } finally {
        await prisma.variante.update({
          where: { id: variantes['P-001-Única'] },
          data: { stockReservado: 0 },
        });
      }
    });
  });

  describe('filtros y paginación', function () {
    it('busca por nombre, por código de producto y por código de variante sin distinguir mayúsculas', async function () {
      expect(nombres(await listar({ busqueda: 'TOALLA' }))).toEqual(['Toalla de baño']);
      expect(nombres(await listar({ busqueda: 'p-003' }))).toEqual(['Olla de aluminio 20 cm']);
      await prisma.variante.update({
        where: { id: variantes['P-008-Liso'] },
        data: { codigo: 'VAS-LISO' },
      });
      try {
        expect(nombres(await listar({ busqueda: 'vas-liso' }))).toEqual(['Juego de vasos x6']);
      } finally {
        await prisma.variante.update({
          where: { id: variantes['P-008-Liso'] },
          data: { codigo: null },
        });
      }
    });

    it('filtra por categoría', async function () {
      const cocina = await prisma.categoria.findFirstOrThrow({ where: { nombre: 'Cocina' } });

      expect(nombres(await listar({ categoriaId: String(cocina.id) }))).toEqual([
        'Juego de cubiertos x24',
        'Juego de vasos x6',
        'Olla de aluminio 20 cm',
      ]);
    });

    it('con porPagina 3 recorre 3 páginas sin repetir y la cuarta está vacía', async function () {
      const paginas = [];
      for (let numero = 1; numero <= 4; numero += 1) {
        paginas.push(await listar({ porPagina: '3', pagina: String(numero) }));
      }

      for (const pagina of paginas) {
        expect(pagina).toMatchObject({ total: 8, porPagina: 3, totalPaginas: 3 });
      }
      expect(
        paginas.map(function (pagina) {
          return pagina.productos.length;
        }),
      ).toEqual([3, 3, 2, 0]);
      expect(paginas.flatMap(nombres)).toEqual(NOMBRES_SEMILLA);
    });

    it('porPagina 49 responde 400', async function () {
      const respuesta = await obtener('/productos', { porPagina: '49' }).expect(400);

      expect((respuesta.body as { message: string[] }).message).toEqual([
        'porPagina debe ser un número entero entre 1 y 48',
      ]);
    });
  });

  describe('detalle', function () {
    it('la toalla trae sus variantes con su disponible', async function () {
      const toalla = await detalle('P-007');

      expect(toalla).toMatchObject({
        codigo: 'P-007',
        nombre: 'Toalla de baño',
        precio: 22000,
        disponible: 45,
        agotado: false,
        descripcion: null,
        fotos: [],
      });
      expect(
        toalla.variantes.map(function (variante) {
          return [variante.nombre, variante.disponible];
        }),
      ).toEqual([
        ['Blanca', 25],
        ['Azul', 2],
        ['Gris', 18],
      ]);
    });

    it('la escoba trae una variante con nombre null', async function () {
      const escoba = await detalle('P-001');

      expect(escoba.variantes).toEqual([
        { id: variantes['P-001-Única'], nombre: null, codigo: null, disponible: 40 },
      ]);
    });

    it('un producto inexistente responde 404 en español', async function () {
      const respuesta = await obtener('/productos/999999').expect(404);

      expect((respuesta.body as { message: string }).message).toBe('El producto no existe');
    });
  });

  it('ninguna respuesta tiene datos privados, con o sin sesión de encargada', async function () {
    expect(puedeVerCostos('encargada')).toBe(true);
    const rutas: [string, Record<string, string>][] = [
      ['/categorias', {}],
      ['/productos', {}],
      ['/productos', { busqueda: 'toa', porPagina: '3' }],
      [`/productos/${ids['P-007']}`, {}],
      [`/productos/${ids['P-001']}`, {}],
    ];

    for (const [ruta, consulta] of rutas) {
      const anonima = await obtener(ruta, consulta).expect(200);
      const conSesion = await obtener(ruta, consulta, tokenEncargada).expect(200);

      expect(buscarClaves(anonima.body, PATRON_PRIVADO)).toEqual([]);
      expect(buscarClaves(conSesion.body, PATRON_PRIVADO)).toEqual([]);
      expect(conSesion.body).toEqual(anonima.body);
    }
  });

  it('el límite público responde 429 en la petición 121 de una IP', async function () {
    for (let peticion = 0; peticion < 120; peticion += 1) {
      await obtener('/categorias').set('X-Forwarded-For', '198.51.100.20').expect(200);
    }

    const respuesta = await obtener('/productos')
      .set('X-Forwarded-For', '198.51.100.20')
      .expect(429);

    expect((respuesta.body as { message: string }).message).toMatch(
      /^Demasiados intentos\. Intenta de nuevo en \d+ segundos?\.$/,
    );
    expect(Number(respuesta.headers['retry-after'])).toBeGreaterThan(0);
    await obtener('/categorias').set('X-Forwarded-For', '198.51.100.21').expect(200);
  });
});
