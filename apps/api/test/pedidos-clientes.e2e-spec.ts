import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { ClienteFiltroPedidos, Permiso, RespuestaInicioSesion, Rol } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-clientes-pedidos-1';
const PREFIJO_TELEFONO = '3990008';
const PREFIJO_TELEFONO_CLIENTE = '3990009';
const PREFIJO_NOMBRE = 'Zeta Pedidos';
const DIRECCION = 'Calle reservada 77';
const RUTA = '/api/ventas/pedidos/clientes';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';

describe('Clientes para el filtro de pedidos (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idDistribuidor: number;
  let contadorClientes = 0;

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, ruta: string) {
    return request(app.getHttpServer()).get(ruta).set('Authorization', `Bearer ${token}`);
  }

  async function buscar(busqueda: string | null, token = tokenEncargada) {
    const ruta = busqueda === null ? RUTA : `${RUTA}?busqueda=${encodeURIComponent(busqueda)}`;
    const respuesta = await como(token, ruta).expect(200);
    return respuesta.body as ClienteFiltroPedidos[];
  }

  function nombres(clientes: ClienteFiltroPedidos[]) {
    return clientes.map(function (cliente) {
      return cliente.nombre;
    });
  }

  async function crearCliente(nombre: string, activo = true) {
    contadorClientes += 1;
    return prisma.cliente.create({
      data: {
        nombre,
        activo,
        telefono: `${PREFIJO_TELEFONO_CLIENTE}${String(contadorClientes).padStart(3, '0')}`,
        direccion: DIRECCION,
      },
    });
  }

  function crearPedido(clienteId: number, creadoPorId: number) {
    return prisma.pedido.create({ data: { clienteId, creadoPorId, total: 9900 } });
  }

  async function crearClienteConPedido(nombre: string, creadoPorId = idEncargada, activo = true) {
    const cliente = await crearCliente(nombre, activo);
    await crearPedido(cliente.id, creadoPorId);
    return cliente;
  }

  async function crearUsuarioPrueba(sufijo: string, rol: Rol) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Clientes pedidos e2e ${sufijo}`,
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

  async function limpiar() {
    const cliente = { telefono: { startsWith: PREFIJO_TELEFONO_CLIENTE } };
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await prisma.pedido.deleteMany({ where: { OR: [{ cliente }, { creadoPor: usuario }] } });
    await prisma.cliente.deleteMany({ where: cliente });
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
    idDistribuidor = (await prisma.usuario.findUniqueOrThrow({ where: { telefono: '3000000003' } }))
      .id;
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('autorización', function () {
    it('el dueño, la encargada, el distribuidor y el desarrollador acceden', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      for (const token of [tokenDueno, tokenEncargada, tokenDistribuidor, desarrollador.token]) {
        const respuesta = await como(token, RUTA).expect(200);
        expect(Array.isArray(respuesta.body)).toBe(true);
      }
    });

    it.each([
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
    ])('el %s recibe 403', async function (_rol, token) {
      const respuesta = await como(token(), RUTA).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA).expect(401);
    });

    it('conceder pedidos.ver_propios da acceso y quitar pedidos.ver_todos lo retira', async function () {
      const empacador = await crearUsuarioPrueba('002', 'empacador');
      const encargada = await crearUsuarioPrueba('003', 'encargada');
      await como(empacador.token, RUTA).expect(403);
      await como(encargada.token, RUTA).expect(200);

      await ajustarPermiso(empacador.id, 'pedidos.ver_propios', 'concedido');
      await ajustarPermiso(encargada.id, 'pedidos.ver_todos', 'quitado');

      await expect(buscar(null, empacador.token)).resolves.toEqual([]);
      await como(encargada.token, RUTA).expect(403);
    });
  });

  describe('alcance', function () {
    it('con pedidos.ver_todos incluye a los clientes con pedidos de cualquier creador', async function () {
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Alfa`, idEncargada);
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Beta`, idDistribuidor);
      await crearCliente(`${PREFIJO_NOMBRE} Sin pedidos`);

      for (const token of [tokenEncargada, tokenDueno]) {
        await expect(buscar(PREFIJO_NOMBRE, token).then(nombres)).resolves.toEqual([
          `${PREFIJO_NOMBRE} Alfa`,
          `${PREFIJO_NOMBRE} Beta`,
        ]);
      }
    });

    it('con pedidos.ver_propios solo incluye a los clientes de los pedidos que creó', async function () {
      const propio = await crearClienteConPedido(`${PREFIJO_NOMBRE} Propio`, idDistribuidor);
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Ajeno`, idEncargada);
      const mixto = await crearClienteConPedido(`${PREFIJO_NOMBRE} Mixto`, idEncargada);
      await crearPedido(mixto.id, idDistribuidor);

      await expect(buscar(PREFIJO_NOMBRE, tokenDistribuidor)).resolves.toEqual([
        { id: mixto.id, nombre: `${PREFIJO_NOMBRE} Mixto` },
        { id: propio.id, nombre: `${PREFIJO_NOMBRE} Propio` },
      ]);
    });

    it('sin el parámetro, quien solo ve lo propio no recibe clientes ajenos', async function () {
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Ajeno`, idEncargada);
      const distribuidor = await crearUsuarioPrueba('004', 'distribuidor');

      await expect(buscar(null, distribuidor.token)).resolves.toEqual([]);
    });

    it('nunca incluye clientes sin pedidos', async function () {
      await crearCliente(`${PREFIJO_NOMBRE} Sin pedidos`);

      await expect(buscar(PREFIJO_NOMBRE)).resolves.toEqual([]);
    });

    it('incluye clientes inactivos con pedidos visibles', async function () {
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Inactivo`, idDistribuidor, false);

      await expect(buscar(PREFIJO_NOMBRE).then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} Inactivo`,
      ]);
      await expect(buscar(PREFIJO_NOMBRE, tokenDistribuidor).then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} Inactivo`,
      ]);
    });

    it('incluye clientes cuyos pedidos están cancelados', async function () {
      const cliente = await crearCliente(`${PREFIJO_NOMBRE} Cancelado`);
      await prisma.pedido.create({
        data: { clienteId: cliente.id, creadoPorId: idEncargada, total: 9900, estado: 'cancelado' },
      });

      await expect(buscar(PREFIJO_NOMBRE).then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} Cancelado`,
      ]);
    });

    it('conceder pedidos.ver_todos amplía el alcance con el mismo token', async function () {
      const distribuidor = await crearUsuarioPrueba('005', 'distribuidor');
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Ajeno`, idEncargada);
      await expect(buscar(PREFIJO_NOMBRE, distribuidor.token)).resolves.toEqual([]);

      await ajustarPermiso(distribuidor.id, 'pedidos.ver_todos', 'concedido');

      await expect(buscar(PREFIJO_NOMBRE, distribuidor.token).then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} Ajeno`,
      ]);
    });

    it('quitar pedidos.ver_todos y conceder ver_propios limita a lo que creó', async function () {
      const encargada = await crearUsuarioPrueba('006', 'encargada');
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Ajeno`, idEncargada);
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Propio`, encargada.id);
      await ajustarPermiso(encargada.id, 'pedidos.ver_todos', 'quitado');
      await ajustarPermiso(encargada.id, 'pedidos.ver_propios', 'concedido');

      await expect(buscar(PREFIJO_NOMBRE, encargada.token).then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} Propio`,
      ]);
    });
  });

  describe('datos devueltos', function () {
    it('solo expone id y nombre, sin teléfono ni dirección', async function () {
      const cliente = await crearClienteConPedido(`${PREFIJO_NOMBRE} Privado`);

      const respuesta = await como(
        tokenEncargada,
        `${RUTA}?busqueda=${encodeURIComponent(`${PREFIJO_NOMBRE} Privado`)}`,
      ).expect(200);

      expect(respuesta.body).toEqual([{ id: cliente.id, nombre: `${PREFIJO_NOMBRE} Privado` }]);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain(DIRECCION);
    });

    it('no busca por teléfono', async function () {
      const cliente = await crearClienteConPedido(`${PREFIJO_NOMBRE} Telefono`);

      await expect(buscar(cliente.telefono)).resolves.toEqual([]);
      await expect(buscar(cliente.telefono.slice(-6))).resolves.toEqual([]);
    });

    it('consultar no modifica clientes ni pedidos', async function () {
      const cliente = await crearClienteConPedido(`${PREFIJO_NOMBRE} Intacto`);
      const antes = await prisma.cliente.findUniqueOrThrow({
        where: { id: cliente.id },
        include: { pedidos: true },
      });

      await buscar(PREFIJO_NOMBRE);

      await expect(
        prisma.cliente.findUniqueOrThrow({ where: { id: cliente.id }, include: { pedidos: true } }),
      ).resolves.toEqual(antes);
    });
  });

  describe('búsqueda', function () {
    it('busca por parte del nombre sin distinguir mayúsculas y recorta espacios', async function () {
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Norte`);
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Sur`);

      await expect(buscar('  zeta pedidos no  ').then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} Norte`,
      ]);
      await expect(buscar('PEDIDOS S').then(nombres)).resolves.toEqual([`${PREFIJO_NOMBRE} Sur`]);
    });

    it('sin coincidencias devuelve una lista vacía', async function () {
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Norte`);

      await expect(buscar('Nombre inexistente xyz')).resolves.toEqual([]);
    });

    it('trata % y _ como texto literal', async function () {
      await crearClienteConPedido(`${PREFIJO_NOMBRE} 100% algodón`);
      await crearClienteConPedido(`${PREFIJO_NOMBRE} sin signo`);

      await expect(buscar(`${PREFIJO_NOMBRE} 100%`).then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} 100% algodón`,
      ]);
      const conPorcentaje = await buscar('%');
      expect(nombres(conPorcentaje)).toContain(`${PREFIJO_NOMBRE} 100% algodón`);
      expect(
        nombres(conPorcentaje).every(function (nombre) {
          return nombre.includes('%');
        }),
      ).toBe(true);
      expect(
        nombres(await buscar('_')).every(function (nombre) {
          return nombre.includes('_');
        }),
      ).toBe(true);
    });

    it('devuelve hasta 10 coincidencias en orden natural', async function () {
      for (const indice of [12, 3, 10, 1, 11, 2, 9, 4, 8, 5, 7, 6]) {
        await crearClienteConPedido(`${PREFIJO_NOMBRE} ${indice}`);
      }

      await expect(buscar(PREFIJO_NOMBRE).then(nombres)).resolves.toEqual(
        Array.from({ length: 10 }, function (_valor, indice) {
          return `${PREFIJO_NOMBRE} ${indice + 1}`;
        }),
      );
    });

    it('sin el parámetro o con búsqueda vacía devuelve como máximo 10 clientes', async function () {
      for (let indice = 1; indice <= 12; indice++) {
        await crearClienteConPedido(`${PREFIJO_NOMBRE} ${indice}`);
      }

      await expect(buscar(null)).resolves.toHaveLength(10);
      await expect(buscar('')).resolves.toHaveLength(10);
      await expect(buscar('   ')).resolves.toHaveLength(10);
    });

    it.each([`?busqueda=${'a'.repeat(101)}`, '?busqueda=a&busqueda=b'])(
      'rechaza %s con 400',
      async function (consulta) {
        await como(tokenEncargada, `${RUTA}${consulta}`).expect(400);
      },
    );

    it('acepta una búsqueda de 100 caracteres', async function () {
      await expect(buscar('a'.repeat(100))).resolves.toEqual([]);
    });
  });
});
