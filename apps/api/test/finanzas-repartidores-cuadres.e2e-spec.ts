import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { Permiso, RepartidorConCuadres, RespuestaInicioSesion, Rol } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-repartidores-1';
const PREFIJO_TELEFONO = '3990026';
const RUTA = '/api/finanzas/cuadres/repartidores';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';

interface UsuarioPrueba {
  id: number;
  nombre: string;
  telefono: string;
}

describe('Repartidores con cuadres (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let contador = 0;

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function consultar(token = tokenEncargada) {
    return request(app.getHttpServer()).get(RUTA).set('Authorization', `Bearer ${token}`);
  }

  async function repartidores(token = tokenEncargada) {
    return (await consultar(token).expect(200)).body as RepartidorConCuadres[];
  }

  async function crearUsuario(
    nombre: string,
    rol: Rol = 'distribuidor',
    activo = true,
  ): Promise<UsuarioPrueba> {
    contador += 1;
    const telefono = `${PREFIJO_TELEFONO}${String(contador).padStart(3, '0')}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre,
        telefono,
        rol,
        activo,
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, nombre: usuario.nombre, telefono };
  }

  function crearCuadre(repartidorId: number, recibidoPorId = idEncargada) {
    return prisma.cuadreEfectivo.create({
      data: {
        distribuidorId: repartidorId,
        recibidoPorId,
        montoEsperado: 1000,
        montoEntregado: 1000,
        diferencia: 0,
      },
    });
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return prisma.usuarioPermiso.create({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  function propios(lista: RepartidorConCuadres[], usuarios: UsuarioPrueba[]) {
    const ids = usuarios.map(function (usuario) {
      return usuario.id;
    });
    return lista.filter(function (repartidor) {
      return ids.includes(repartidor.id);
    });
  }

  async function limpiar() {
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await prisma.cuadreEfectivo.deleteMany({
      where: { OR: [{ distribuidor: usuario }, { recibidoPor: usuario }] },
    });
    await prisma.usuarioPermiso.deleteMany({ where: { usuario } });
    await prisma.usuario.deleteMany({ where: usuario });
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = app.get(PrismaService);
    await limpiar();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idEncargada = (await prisma.usuario.findUniqueOrThrow({ where: { telefono: '3000000001' } }))
      .id;
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('permisos', function () {
    it('el dueño, la encargada y el desarrollador consultan la lista', async function () {
      const desarrollador = await crearUsuario('Desarrollador e2e', 'desarrollador');
      const token = await entrar(desarrollador.telefono, CONTRASENA_PRUEBA);

      await repartidores(tokenDueno);
      await repartidores(tokenEncargada);
      await repartidores(token);
    });

    it.each([
      [
        'distribuidor',
        function () {
          return tokenDistribuidor;
        },
      ],
      [
        'empacador',
        function () {
          return tokenEmpacador;
        },
      ],
      [
        'cliente',
        function () {
          return tokenCliente;
        },
      ],
    ])('el %s sin cuadres.registrar recibe 403 sin datos', async function (_rol, token) {
      const repartidor = await crearUsuario('Repartidor reservado e2e');
      await crearCuadre(repartidor.id);

      const respuesta = await consultar(token()).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
      expect(respuesta.text).not.toContain('Repartidor reservado e2e');
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA).expect(401);
    });

    it('quitar cuadres.registrar retira el acceso y concederlo lo da, con el mismo token', async function () {
      const encargada = await crearUsuario('Encargada e2e', 'encargada');
      const empacador = await crearUsuario('Empacador e2e', 'empacador');
      const tokenNueva = await entrar(encargada.telefono, CONTRASENA_PRUEBA);
      const tokenEmpacadorNuevo = await entrar(empacador.telefono, CONTRASENA_PRUEBA);
      await consultar(tokenNueva).expect(200);
      await consultar(tokenEmpacadorNuevo).expect(403);

      await ajustarPermiso(encargada.id, 'cuadres.registrar', 'quitado');
      await ajustarPermiso(empacador.id, 'cuadres.registrar', 'concedido');

      await consultar(tokenNueva).expect(403);
      await consultar(tokenEmpacadorNuevo).expect(200);
    });
  });

  describe('respuesta mínima', function () {
    it('devuelve solo id y nombre, una vez por repartidor aunque tenga varios cuadres', async function () {
      const repartidor = await crearUsuario('Carlos e2e');
      await crearCuadre(repartidor.id);
      await crearCuadre(repartidor.id);
      await crearCuadre(repartidor.id);

      const respuesta = await consultar().expect(200);
      const lista = respuesta.body as RepartidorConCuadres[];

      expect(Array.isArray(lista)).toBe(true);
      expect(propios(lista, [repartidor])).toEqual([{ id: repartidor.id, nombre: 'Carlos e2e' }]);
      for (const elemento of lista) {
        expect(Object.keys(elemento).sort()).toEqual(['id', 'nombre']);
      }
      expect(respuesta.text).not.toContain(repartidor.telefono);
      expect(respuesta.text).not.toMatch(/telefono|correo|rol|activo|contrasena/i);
    });

    it('sin cuadres devuelve una lista vacía', async function () {
      await crearUsuario('Sin cuadres e2e');

      expect(await repartidores()).toEqual([]);
    });
  });

  describe('orden', function () {
    it('ordena por nombre en español, sin distinguir mayúsculas ni tildes y con números naturales', async function () {
      const usuarios = [
        await crearUsuario('Repartidor 10 e2e'),
        await crearUsuario('beto e2e'),
        await crearUsuario('Ana e2e'),
        await crearUsuario('Repartidor 9 e2e'),
        await crearUsuario('Álvaro e2e'),
      ];
      for (const usuario of usuarios) {
        await crearCuadre(usuario.id);
      }

      const lista = propios(await repartidores(), usuarios);

      expect(
        lista.map(function (repartidor) {
          return repartidor.nombre;
        }),
      ).toEqual(['Álvaro e2e', 'Ana e2e', 'beto e2e', 'Repartidor 9 e2e', 'Repartidor 10 e2e']);
    });

    it('con nombres iguales desempata por id', async function () {
      const primero = await crearUsuario('Mismo nombre e2e');
      const segundo = await crearUsuario('Mismo nombre e2e');
      await crearCuadre(segundo.id);
      await crearCuadre(primero.id);

      expect(propios(await repartidores(), [primero, segundo])).toEqual([
        { id: primero.id, nombre: 'Mismo nombre e2e' },
        { id: segundo.id, nombre: 'Mismo nombre e2e' },
      ]);
    });
  });

  describe('usuarios excluidos', function () {
    it('excluye a quien no tiene cuadres, a los inactivos y a quien solo recibió cuadres', async function () {
      const conCuadre = await crearUsuario('Con cuadre e2e');
      const sinCuadre = await crearUsuario('Sin cuadre e2e');
      const inactivo = await crearUsuario('Inactivo e2e', 'distribuidor', false);
      const receptora = await crearUsuario('Receptora e2e', 'encargada');
      await crearCuadre(conCuadre.id, receptora.id);
      await crearCuadre(inactivo.id);

      const lista = propios(await repartidores(), [conCuadre, sinCuadre, inactivo, receptora]);

      expect(lista).toEqual([{ id: conCuadre.id, nombre: 'Con cuadre e2e' }]);
    });

    it('desactivar a un repartidor lo quita de la lista sin borrar sus cuadres', async function () {
      const repartidor = await crearUsuario('Por desactivar e2e');
      const cuadre = await crearCuadre(repartidor.id);
      expect(propios(await repartidores(), [repartidor])).toHaveLength(1);

      await prisma.usuario.update({ where: { id: repartidor.id }, data: { activo: false } });

      expect(propios(await repartidores(), [repartidor])).toEqual([]);
      expect(await prisma.cuadreEfectivo.findUnique({ where: { id: cuadre.id } })).not.toBeNull();
    });
  });

  describe('solo lectura', function () {
    it('consultar no modifica usuarios ni cuadres', async function () {
      const repartidor = await crearUsuario('Lectura e2e');
      await crearCuadre(repartidor.id);
      function leer() {
        return Promise.all([
          prisma.usuario.findUniqueOrThrow({ where: { id: repartidor.id } }),
          prisma.cuadreEfectivo.findMany({
            where: { distribuidorId: repartidor.id },
            orderBy: { id: 'asc' },
          }),
          prisma.cuadreEfectivo.count(),
        ]);
      }
      const antes = await leer();

      await repartidores(tokenEncargada);
      await repartidores(tokenDueno);

      expect(await leer()).toEqual(antes);
    });
  });
});
