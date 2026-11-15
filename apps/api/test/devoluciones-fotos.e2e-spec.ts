import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import { existsSync, readdirSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import type {
  DetalleDevolucion,
  EstadoDevolucion,
  Permiso,
  RespuestaInicioSesion,
  Rol,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-fotos-dev-1';
const PREFIJO_TELEFONO = '3990013';
const RUTA_ARCHIVOS = '/api/archivos/';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_AUSENTE = 'Debes adjuntar una foto en el campo "foto"';
const MENSAJE_INVALIDA = 'El archivo no es una imagen válida (JPEG, PNG o WebP)';
const MENSAJE_MAXIMO = 'Una devolución puede tener como máximo 10 fotos';
const MENSAJE_INEXISTENTE = 'La devolución no existe';

describe('Fotos de devoluciones (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let directorio: string;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idCliente: number;
  let varianteId: number;
  let jpeg: Buffer;
  const pedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function subir(
    id: number | string,
    contenido?: Buffer,
    token = tokenEncargada,
    nombre = 'foto.jpg',
  ) {
    const peticion = request(app.getHttpServer())
      .post(`/api/ventas/devoluciones/${id}/fotos`)
      .set('Authorization', `Bearer ${token}`);
    return contenido
      ? peticion.attach('foto', contenido, nombre)
      : peticion.field('nota', 'sin foto');
  }

  function mensaje(respuesta: request.Response) {
    return (respuesta.body as { message: string | string[] }).message;
  }

  function crearImagen(ancho: number, alto: number, formato: 'jpeg' | 'png' = 'jpeg') {
    const imagen = sharp({
      create: { width: ancho, height: alto, channels: 3, background: { r: 160, g: 60, b: 40 } },
    });
    return (formato === 'png' ? imagen.png() : imagen.jpeg()).toBuffer();
  }

  function archivosDe(id: number): string[] {
    const carpeta = join(directorio, 'devoluciones', String(id));
    return existsSync(carpeta) ? readdirSync(carpeta) : [];
  }

  function rutaArchivo(url: string): string {
    return join(directorio, url.slice(RUTA_ARCHIVOS.length));
  }

  function fotosDe(id: number) {
    return prisma.devolucionFoto.findMany({ where: { devolucionId: id }, orderBy: { id: 'asc' } });
  }

  async function crearDevolucion(estado: EstadoDevolucion = 'pendiente', fotosPrevias = 0) {
    const pedido = await prisma.pedido.create({
      data: {
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: 'entregado',
        total: 19800,
        detalles: {
          create: [{ varianteId, cantidad: 2, precioUnitario: 9900, costoUnitario: 5000 }],
        },
      },
      include: { detalles: true },
    });
    pedidos.add(pedido.id);
    const resuelta = estado !== 'pendiente';
    const devolucion = await prisma.devolucion.create({
      data: {
        pedidoDetalleId: pedido.detalles[0].id,
        cantidad: 1,
        motivo: 'Llegó con la tapa rota',
        estado,
        resueltoPorId: resuelta ? idEncargada : null,
        fechaResolucion: resuelta ? new Date() : null,
        fotos: {
          create: Array.from({ length: fotosPrevias }, function (_valor, indice) {
            return { url: `/demo/devoluciones/foto-demo-${(indice % 3) + 1}.svg` };
          }),
        },
      },
    });
    return devolucion.id;
  }

  async function sinCambios(id: number, fotosPrevias = 0) {
    expect(await fotosDe(id)).toHaveLength(fotosPrevias);
    expect(archivosDe(id)).toEqual([]);
  }

  async function crearUsuarioPrueba(sufijo: string, rol: Rol) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Fotos devoluciones e2e ${sufijo}`,
        telefono,
        rol,
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return prisma.usuarioPermiso.create({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function limpiarUsuarios() {
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await prisma.usuarioPermiso.deleteMany({ where: { usuario } });
    await prisma.usuario.deleteMany({ where: usuario });
  }

  beforeAll(async function () {
    directorio = await mkdtemp(join(tmpdir(), 'almacenity-fotos-devoluciones-'));
    process.env.ALMACENAMIENTO = 'local';
    process.env.ALMACENAMIENTO_DIRECTORIO = directorio;
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = app.get(PrismaService);
    await limpiarUsuarios();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idEncargada = (await prisma.usuario.findUniqueOrThrow({ where: { telefono: '3000000001' } }))
      .id;
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
    varianteId = (
      await prisma.variante.findFirstOrThrow({
        where: { producto: { codigo: 'P-001' } },
        orderBy: { id: 'asc' },
      })
    ).id;
    jpeg = await crearImagen(2400, 1600);
  });

  afterEach(async function () {
    const ids = [...pedidos];
    const devolucion = { pedidoDetalle: { pedidoId: { in: ids } } };
    await prisma.devolucionFoto.deleteMany({ where: { devolucion } });
    await prisma.devolucion.deleteMany({ where: devolucion });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
    await limpiarUsuarios();
  });

  afterAll(async function () {
    await app.close();
    await rm(directorio, { recursive: true, force: true });
    delete process.env.ALMACENAMIENTO_DIRECTORIO;
  });

  describe('carga válida', function () {
    it('guarda la foto en WebP de hasta 1200 px, la registra y devuelve el detalle actualizado', async function () {
      const id = await crearDevolucion();

      const respuesta = await subir(id, jpeg).expect(201);

      const detalle = respuesta.body as DetalleDevolucion;
      const [fila] = await fotosDe(id);
      expect(detalle).toMatchObject({
        id,
        estado: 'pendiente',
        fotos: [{ id: fila.id, url: fila.url }],
      });
      expect(fila.url).toMatch(
        new RegExp(`^/api/archivos/devoluciones/${id}/[0-9a-f-]{36}\\.webp$`),
      );
      expect(existsSync(rutaArchivo(fila.url))).toBe(true);
      expect(archivosDe(id)).toHaveLength(1);
      const archivo = await request(app.getHttpServer()).get(fila.url).expect(200);
      expect(archivo.headers['content-type']).toBe('image/webp');
      expect(await sharp(archivo.body as Buffer).metadata()).toMatchObject({
        format: 'webp',
        width: 1200,
        height: 800,
      });
    });

    it('acumula varias fotos en orden y acepta PNG', async function () {
      const id = await crearDevolucion();
      await subir(id, jpeg).expect(201);

      const respuesta = await subir(
        id,
        await crearImagen(300, 200, 'png'),
        tokenEncargada,
        'foto.png',
      ).expect(201);

      const filas = await fotosDe(id);
      expect((respuesta.body as DetalleDevolucion).fotos).toEqual(
        filas.map(function (fila) {
          return { id: fila.id, url: fila.url };
        }),
      );
      expect(filas).toHaveLength(2);
      expect(archivosDe(id)).toHaveLength(2);
    });

    it('no cambia el estado ni los datos de la devolución', async function () {
      const id = await crearDevolucion();
      const antes = await prisma.devolucion.findUniqueOrThrow({ where: { id } });

      await subir(id, jpeg).expect(201);

      expect(await prisma.devolucion.findUniqueOrThrow({ where: { id } })).toEqual(antes);
    });
  });

  describe('archivo ausente o inválido', function () {
    it('sin archivo responde 400 sin guardar nada', async function () {
      const id = await crearDevolucion();

      const respuesta = await subir(id).expect(400);

      expect(mensaje(respuesta)).toBe(MENSAJE_AUSENTE);
      await sinCambios(id);
    });

    it('un archivo que no es imagen responde 400 sin guardar nada', async function () {
      const id = await crearDevolucion();

      const respuesta = await subir(id, Buffer.from('texto disfrazado de jpg')).expect(400);

      expect(mensaje(respuesta)).toBe(MENSAJE_INVALIDA);
      await sinCambios(id);
    });

    it('un archivo de más de 10 MB responde 413 sin guardar nada', async function () {
      const id = await crearDevolucion();

      const respuesta = await subir(id, Buffer.alloc(10 * 1024 * 1024 + 1)).expect(413);

      expect(mensaje(respuesta)).toBe('La foto no puede pesar más de 10 MB');
      await sinCambios(id);
    });

    it('con 10 fotos responde 400 sin guardar el archivo', async function () {
      const id = await crearDevolucion('pendiente', 10);

      const respuesta = await subir(id, jpeg).expect(400);

      expect(mensaje(respuesta)).toBe(MENSAJE_MAXIMO);
      await sinCambios(id, 10);
    });

    it.each(['abc', '1.5', '2e3'])('el id %s responde 400', async function (id) {
      await subir(id, jpeg).expect(400);
    });

    it.each([99999999, 2147483648])(
      'la devolución %s inexistente responde 404',
      async function (id) {
        const respuesta = await subir(id, jpeg).expect(404);

        expect(mensaje(respuesta)).toBe(MENSAJE_INEXISTENTE);
      },
    );
  });

  describe('permisos', function () {
    it.each([
      [
        'dueño',
        function () {
          return tokenDueno;
        },
      ],
      [
        'empacador',
        function () {
          return tokenEmpacador;
        },
      ],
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
    ])('el %s recibe 403 sin guardar nada', async function (_rol, token) {
      const id = await crearDevolucion();

      const respuesta = await subir(id, jpeg, token()).expect(403);

      expect(mensaje(respuesta)).toBe(MENSAJE_SIN_PERMISO);
      await sinCambios(id);
    });

    it('sin sesión responde 401', async function () {
      const id = await crearDevolucion();

      await request(app.getHttpServer())
        .post(`/api/ventas/devoluciones/${id}/fotos`)
        .attach('foto', jpeg, 'foto.jpg')
        .expect(401);
      await sinCambios(id);
    });

    it('conceder el permiso da acceso y quitarlo lo retira con el mismo token', async function () {
      const id = await crearDevolucion();
      const empacador = await crearUsuarioPrueba('001', 'empacador');
      const encargada = await crearUsuarioPrueba('002', 'encargada');
      await subir(id, jpeg, empacador.token).expect(403);

      await ajustarPermiso(empacador.id, 'devoluciones.gestionar', 'concedido');
      await ajustarPermiso(encargada.id, 'devoluciones.gestionar', 'quitado');

      await subir(id, jpeg, empacador.token).expect(201);
      await subir(id, jpeg, encargada.token).expect(403);
      expect(await fotosDe(id)).toHaveLength(1);
    });
  });

  describe('devolución ya resuelta', function () {
    it.each(['aprobada', 'rechazada'] as const)(
      'una devolución %s responde 409 sin guardar nada',
      async function (estado) {
        const id = await crearDevolucion(estado);

        const respuesta = await subir(id, jpeg).expect(409);

        expect(mensaje(respuesta)).toBe(
          `Solo se pueden agregar fotos a devoluciones pendientes; esta ya fue ${estado}`,
        );
        await sinCambios(id);
      },
    );

    it('si se resuelve mientras se sube, la foto queda solo si llegó antes de la resolución', async function () {
      const id = await crearDevolucion();

      const [foto, resolucion] = await Promise.all([
        subir(id, jpeg),
        request(app.getHttpServer())
          .post(`/api/ventas/devoluciones/${id}/resolver`)
          .set('Authorization', `Bearer ${tokenEncargada}`)
          .send({ estado: 'rechazada' }),
      ]);

      expect(resolucion.status).toBe(200);
      expect([201, 409]).toContain(foto.status);
      const filas = await fotosDe(id);
      expect(filas).toHaveLength(foto.status === 201 ? 1 : 0);
      expect(archivosDe(id)).toHaveLength(filas.length);
    });
  });

  describe('concurrencia', function () {
    it('cargas simultáneas no superan el máximo y no dejan archivos huérfanos', async function () {
      const id = await crearDevolucion('pendiente', 9);

      const respuestas = await Promise.all([subir(id, jpeg), subir(id, jpeg), subir(id, jpeg)]);

      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([201, 400, 400]);
      expect(await fotosDe(id)).toHaveLength(10);
      expect(archivosDe(id)).toHaveLength(1);
    });
  });
});
