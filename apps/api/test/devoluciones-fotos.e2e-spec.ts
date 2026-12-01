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
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import {
  ALMACENAMIENTO_ARCHIVOS,
  type AlmacenamientoArchivos,
} from './../src/comun/almacenamiento/almacenamiento-archivos';
import { DevolucionesRepository } from './../src/ventas/devoluciones/devoluciones.repository';
import { numeroPedidoNuevo } from './numeracion-prueba';
import type { PrismaClient } from './../src/generated/prisma/client';
import {
  ajustarPermisosDePrueba,
  asignacionDeRol,
  clientePropietario,
  quitarAjustesDePrueba,
  usuarioDeEmpresaInicial,
} from './propietario';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';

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
  let prisma: PrismaClient;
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
    const carpeta = join(directorio, 'empresas', '1', 'devoluciones', String(id));
    return existsSync(carpeta) ? readdirSync(carpeta) : [];
  }

  function rutaArchivo(url: string): string {
    return join(directorio, url.slice(RUTA_ARCHIVOS.length));
  }

  function urlFirmadaDe(url: string): unknown {
    const clave = url.slice(RUTA_ARCHIVOS.length).replace(/\./g, '\\.');
    return expect.stringMatching(
      new RegExp(`^/api/archivos/privados/${clave}\\?expira=\\d+&firma=[A-Za-z0-9_-]{43}$`),
    );
  }

  function fotosDe(id: number) {
    return prisma.devolucionFoto.findMany({ where: { devolucionId: id }, orderBy: { id: 'asc' } });
  }

  async function crearDevolucion(estado: EstadoDevolucion = 'pendiente', fotosPrevias = 0) {
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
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
        empresaId: EMPRESA_INICIAL_ID,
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

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Fotos devoluciones e2e ${sufijo}`,
        telefono,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return ajustarPermisosDePrueba({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function limpiarUsuarios() {
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await quitarAjustesDePrueba({ where: { usuario } });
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
    prisma = clientePropietario();
    await limpiarUsuarios();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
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
    jest.restoreAllMocks();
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
        fotos: [{ id: fila.id, url: urlFirmadaDe(fila.url) }],
      });
      expect(fila.url).toMatch(
        new RegExp(`^/api/archivos/empresas/1/devoluciones/${id}/[0-9a-f-]{36}\\.webp$`),
      );
      expect(existsSync(rutaArchivo(fila.url))).toBe(true);
      expect(archivosDe(id)).toHaveLength(1);
      await request(app.getHttpServer()).get(fila.url).expect(404);
      const archivo = await request(app.getHttpServer()).get(detalle.fotos[0].url).expect(200);
      expect(archivo.headers['cache-control']).toMatch(/^private, max-age=\d+$/);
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
          return { id: fila.id, url: urlFirmadaDe(fila.url) };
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

  describe('eliminar fotos', function () {
    const MENSAJE_FOTO_AJENA = 'La foto no existe en esta devolución';

    function eliminar(id: number | string, fotoId: number | string, token = tokenEncargada) {
      return request(app.getHttpServer())
        .delete(`/api/ventas/devoluciones/${id}/fotos/${fotoId}`)
        .set('Authorization', `Bearer ${token}`);
    }

    async function conFotos(cantidad: number) {
      const id = await crearDevolucion();
      for (let indice = 0; indice < cantidad; indice++) {
        await subir(id, jpeg).expect(201);
      }
      return { id, fotos: await fotosDe(id) };
    }

    function almacenamiento() {
      return app.get<AlmacenamientoArchivos>(ALMACENAMIENTO_ARCHIVOS, { strict: false });
    }

    async function resolverDirecto(id: number, estado: EstadoDevolucion) {
      await prisma.devolucion.update({
        where: { id },
        data: { estado, resueltoPorId: idEncargada, fechaResolucion: new Date() },
      });
    }

    it('elimina el registro y el archivo, y devuelve el detalle sin la foto', async function () {
      const { id, fotos } = await conFotos(2);
      const [primera, segunda] = fotos;

      const respuesta = await eliminar(id, primera.id).expect(200);

      expect((respuesta.body as DetalleDevolucion).fotos).toEqual([
        { id: segunda.id, url: urlFirmadaDe(segunda.url) },
      ]);
      expect(await fotosDe(id)).toEqual([segunda]);
      expect(existsSync(rutaArchivo(primera.url))).toBe(false);
      expect(existsSync(rutaArchivo(segunda.url))).toBe(true);
      await request(app.getHttpServer()).get(primera.url).expect(404);
    });

    it('una foto sin archivo propio solo borra el registro y no toca el almacenamiento', async function () {
      const id = await crearDevolucion('pendiente', 1);
      const [demo] = await fotosDe(id);
      const borrar = jest.spyOn(almacenamiento(), 'eliminar');

      await eliminar(id, demo.id).expect(200);

      expect(await fotosDe(id)).toEqual([]);
      expect(borrar).not.toHaveBeenCalled();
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
      ])('el %s recibe 403 y la foto se conserva', async function (_rol, token) {
        const { id, fotos } = await conFotos(1);

        const respuesta = await eliminar(id, fotos[0].id, token()).expect(403);

        expect(mensaje(respuesta)).toBe(MENSAJE_SIN_PERMISO);
        expect(await fotosDe(id)).toHaveLength(1);
        expect(existsSync(rutaArchivo(fotos[0].url))).toBe(true);
      });

      it('sin sesión responde 401', async function () {
        const { id, fotos } = await conFotos(1);

        await request(app.getHttpServer())
          .delete(`/api/ventas/devoluciones/${id}/fotos/${fotos[0].id}`)
          .expect(401);
        expect(await fotosDe(id)).toHaveLength(1);
      });

      it('conceder el permiso da acceso y quitarlo lo retira con el mismo token', async function () {
        const { id, fotos } = await conFotos(2);
        const empacador = await crearUsuarioPrueba('011', 'empacador');
        const encargada = await crearUsuarioPrueba('012', 'encargada');
        await eliminar(id, fotos[0].id, empacador.token).expect(403);

        await ajustarPermiso(empacador.id, 'devoluciones.gestionar', 'concedido');
        await ajustarPermiso(encargada.id, 'devoluciones.gestionar', 'quitado');

        await eliminar(id, fotos[0].id, empacador.token).expect(200);
        await eliminar(id, fotos[1].id, encargada.token).expect(403);
        expect(await fotosDe(id)).toEqual([fotos[1]]);
      });
    });

    describe('foto ajena o inexistente', function () {
      it('una foto de otra devolución responde 404 y no se borra en ninguna', async function () {
        const propia = await conFotos(1);
        const ajena = await conFotos(1);

        const respuesta = await eliminar(propia.id, ajena.fotos[0].id).expect(404);

        expect(mensaje(respuesta)).toBe(MENSAJE_FOTO_AJENA);
        expect(await fotosDe(propia.id)).toHaveLength(1);
        expect(await fotosDe(ajena.id)).toHaveLength(1);
        expect(existsSync(rutaArchivo(ajena.fotos[0].url))).toBe(true);
      });

      it.each([99999999, 2147483648])(
        'la foto %s inexistente responde 404',
        async function (fotoId) {
          const { id } = await conFotos(1);

          const respuesta = await eliminar(id, fotoId).expect(404);

          expect(mensaje(respuesta)).toBe(MENSAJE_FOTO_AJENA);
          expect(await fotosDe(id)).toHaveLength(1);
        },
      );

      it('una devolución inexistente responde 404', async function () {
        const respuesta = await eliminar(99999999, 1).expect(404);

        expect(mensaje(respuesta)).toBe(MENSAJE_INEXISTENTE);
      });

      it.each([
        ['abc', '1'],
        ['1', '1.5'],
        ['1', '2e3'],
      ])('ids inválidos %s/%s responden 400', async function (id, fotoId) {
        await eliminar(id, fotoId).expect(400);
      });
    });

    describe('estado resuelto', function () {
      it.each(['aprobada', 'rechazada'] as const)(
        'en una devolución %s responde 409 y conserva registro y archivo',
        async function (estado) {
          const { id, fotos } = await conFotos(1);
          await resolverDirecto(id, estado);
          const borrar = jest.spyOn(almacenamiento(), 'eliminar');

          const respuesta = await eliminar(id, fotos[0].id).expect(409);

          expect(mensaje(respuesta)).toBe(
            `Solo se pueden eliminar fotos de devoluciones pendientes; esta ya fue ${estado}`,
          );
          expect(await fotosDe(id)).toHaveLength(1);
          expect(existsSync(rutaArchivo(fotos[0].url))).toBe(true);
          expect(borrar).not.toHaveBeenCalled();
        },
      );

      it('si se resuelve a la vez, la foto solo desaparece si la eliminación llegó antes', async function () {
        const { id, fotos } = await conFotos(1);

        const [borrado, resolucion] = await Promise.all([
          eliminar(id, fotos[0].id),
          request(app.getHttpServer())
            .post(`/api/ventas/devoluciones/${id}/resolver`)
            .set('Authorization', `Bearer ${tokenEncargada}`)
            .send({ estado: 'rechazada' }),
        ]);

        expect(resolucion.status).toBe(200);
        expect([200, 409]).toContain(borrado.status);
        const quedan = await fotosDe(id);
        expect(quedan).toHaveLength(borrado.status === 200 ? 0 : 1);
        expect(existsSync(rutaArchivo(fotos[0].url))).toBe(borrado.status !== 200);
      });
    });

    describe('fallos', function () {
      it('si falla el borrado del archivo, el registro queda eliminado y responde 200', async function () {
        const { id, fotos } = await conFotos(1);
        const borrar = jest
          .spyOn(almacenamiento(), 'eliminar')
          .mockRejectedValueOnce(new Error('disco no disponible'));

        const respuesta = await eliminar(id, fotos[0].id).expect(200);

        expect((respuesta.body as DetalleDevolucion).fotos).toEqual([]);
        expect(await fotosDe(id)).toEqual([]);
        expect(borrar).toHaveBeenCalledTimes(1);
        expect(existsSync(rutaArchivo(fotos[0].url))).toBe(true);
      });

      it('si la operación en la base falla, no borra el archivo y conserva el registro', async function () {
        const { id, fotos } = await conFotos(1);
        jest
          .spyOn(app.get(DevolucionesRepository, { strict: false }), 'eliminarFoto')
          .mockRejectedValueOnce(new Error('fallo forzado por la prueba'));
        const borrar = jest.spyOn(almacenamiento(), 'eliminar');

        await eliminar(id, fotos[0].id).expect(500);

        expect(await fotosDe(id)).toHaveLength(1);
        expect(existsSync(rutaArchivo(fotos[0].url))).toBe(true);
        expect(borrar).not.toHaveBeenCalled();
      });
    });
  });
});
