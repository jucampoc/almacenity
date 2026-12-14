import './compra-local';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { EstadoPedido, RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { INVENTARIO_RUTAS } from './aislamiento/inventario-rutas';
import {
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { numeroPedidoNuevo } from './numeracion-prueba';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';
import { hostDeToken } from './dominio-e2e';

const ARCHIVO_CASOS = 'aislamiento-ventas.e2e-spec.ts';
const CONTRASENA_A = process.env.SEMILLA_DUENO_CONTRASENA as string;
const TABLAS_VENTAS = [
  'clientes',
  'pedidos',
  'pedido_detalles',
  'facturas',
  'factura_cuotas',
  'pagos',
  'devoluciones',
  'devolucion_fotos',
  'variantes',
  'movimientos_inventario',
];
const MARCAS_B = ['aislamiento B', 'AISB-', 'Calle B # 1-01'];
const ID_INEXISTENTE = 2147483647;
const NUMERO_BASE_B = 900000;
const MARCA_PEDIDO_A = 'Pedido A de aislamiento de ventas';
const VERSION = '2020-01-01T00:00:00.000Z';

type Metodo = 'get' | 'post' | 'patch' | 'put' | 'delete';
type Rol = 'encargada' | 'empacador' | 'distribuidor' | 'cliente';

const TELEFONOS_A: Record<Rol, string> = {
  encargada: '3000000001',
  empacador: '3000000002',
  distribuidor: '3000000003',
  cliente: '3000000004',
};

interface PedidosB {
  pendiente: number;
  facturado: number;
  empacado: number;
  enReparto: number;
  entregado: number;
}

describe('Aislamiento de ventas, empaque, entregas y devoluciones entre empresas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  const tokens = {} as Record<Rol, string>;
  let pedidosB: PedidosB;
  let facturasB: { facturado: number };
  let devolucionB: number;
  let fotoDevolucionB: number;
  let varianteA: number;
  let pedidoEmpacadoA: number;
  let huellaInicial: Record<string, string>;

  function como(rol: Rol, metodo: Metodo, ruta: string) {
    return request(app.getHttpServer())
      [metodo](`/api/ventas${ruta}`)
      .set('Authorization', `Bearer ${tokens[rol]}`)
      .set('Host', hostDeToken(tokens[rol]));
  }

  async function huellaB(): Promise<Record<string, string>> {
    const resultado: Record<string, string> = {};
    for (const tabla of TABLAS_VENTAS) {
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

  async function igualQueInexistente(
    conB: () => request.Test,
    conInexistente: () => request.Test,
    idEnviado?: number,
  ): Promise<void> {
    const deB = await conB();
    const inexistente = await conInexistente();
    const normalizar = function (cuerpo: unknown, id: number | undefined): string {
      const texto = JSON.stringify(cuerpo);
      return id === undefined ? texto : texto.replaceAll(String(id), 'ID');
    };
    expect(deB.status).toBeLessThan(500);
    expect(deB.status).toBe(inexistente.status);
    expect(normalizar(deB.body, idEnviado)).toBe(
      normalizar(inexistente.body, idEnviado === undefined ? undefined : ID_INEXISTENTE),
    );
    sinDatosDeB(deB.body);
  }

  async function listaSinB(peticion: request.Test): Promise<unknown> {
    const respuesta = await peticion;
    expect(respuesta.status).toBe(200);
    sinDatosDeB(respuesta.body);
    return respuesta.body;
  }

  async function crearPedidoB(
    numero: number,
    estado: EstadoPedido,
    extra: Record<string, unknown> = {},
  ): Promise<number> {
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: semilla.empresaId,
        numero,
        clienteId: semilla.clienteId,
        creadoPorId: semilla.usuarios.encargada.id,
        estado,
        total: '10000',
        ...extra,
        detalles: {
          create: {
            varianteId: semilla.varianteId,
            cantidad: 1,
            precioUnitario: '10000',
            costoUnitario: '4000',
          },
        },
      },
    });
    return pedido.id;
  }

  async function facturarB(pedidoId: number, numero: number): Promise<void> {
    await prisma.factura.create({
      data: {
        empresaId: semilla.empresaId,
        numero,
        pedidoId,
        formaPago: 'contado',
        total: '10000',
        saldo: '10000',
      },
    });
  }

  function lineasA() {
    return [{ varianteId: varianteA, cantidad: 1, precioEsperado: 1000 }];
  }

  const CASOS: Record<string, () => Promise<void>> = {
    'GET /api/ventas/clientes': async function () {
      await listaSinB(como('encargada', 'get', '/clientes'));
      await listaSinB(como('encargada', 'get', '/clientes?busqueda=aislamiento'));
      await listaSinB(como('encargada', 'get', '/clientes?busqueda=3990098101'));
    },
    'GET /api/ventas/clientes/:id': async function () {
      await noEncontrado(como('encargada', 'get', `/clientes/${semilla.clienteId}`));
    },
    'POST /api/ventas/clientes': async function () {
      const respuesta = await como('encargada', 'post', '/clientes')
        .send({ nombre: 'Cliente A con teléfono de B', telefono: '3990098101', direccion: 'A' })
        .expect(201);
      const id = (respuesta.body as { id: number }).id;
      expect(
        (await prisma.cliente.findUniqueOrThrow({ where: { id }, select: { empresaId: true } }))
          .empresaId,
      ).toBe(EMPRESA_INICIAL_ID);
      await prisma.cliente.delete({ where: { id } });
    },
    'POST /api/ventas/pedidos': async function () {
      const pedir = function (varianteId: number) {
        return como('cliente', 'post', '/pedidos').send({
          lineas: [{ varianteId, cantidad: 1, precioEsperado: 10000 }],
          claveIdempotencia: randomUUID(),
        });
      };
      await igualQueInexistente(
        function () {
          return pedir(semilla.varianteId);
        },
        function () {
          return pedir(ID_INEXISTENTE);
        },
        semilla.varianteId,
      );
    },
    'POST /api/ventas/pedidos/por-cliente': async function () {
      const pedir = function (clienteId: number, varianteId = varianteA) {
        return como('encargada', 'post', '/pedidos/por-cliente').send({
          clienteId,
          lineas: [{ varianteId, cantidad: 1, precioEsperado: 1000 }],
          claveIdempotencia: randomUUID(),
        });
      };
      await igualQueInexistente(
        function () {
          return pedir(semilla.clienteId);
        },
        function () {
          return pedir(ID_INEXISTENTE);
        },
      );
      const clienteA = await prisma.cliente.findFirstOrThrow({
        where: { empresaId: EMPRESA_INICIAL_ID, activo: true },
        orderBy: { id: 'asc' },
      });
      await igualQueInexistente(
        function () {
          return pedir(clienteA.id, semilla.varianteId);
        },
        function () {
          return pedir(clienteA.id, ID_INEXISTENTE);
        },
        semilla.varianteId,
      );
    },
    'GET /api/ventas/mis-pedidos': async function () {
      await listaSinB(como('cliente', 'get', '/mis-pedidos'));
    },
    'GET /api/ventas/mis-pedidos/:numero': async function () {
      await noEncontrado(como('cliente', 'get', `/mis-pedidos/${pedidosB.pendiente}`));
    },
    'PUT /api/ventas/mis-pedidos/:numero': async function () {
      await noEncontrado(
        como('cliente', 'put', `/mis-pedidos/${pedidosB.pendiente}`).send({
          lineas: lineasA(),
          versionEsperada: VERSION,
        }),
      );
    },
    'POST /api/ventas/mis-pedidos/:numero/cancelar': async function () {
      await noEncontrado(
        como('cliente', 'post', `/mis-pedidos/${pedidosB.pendiente}/cancelar`).send({
          versionEsperada: VERSION,
        }),
      );
    },
    'GET /api/ventas/pedidos': async function () {
      await listaSinB(como('encargada', 'get', '/pedidos'));
      const porCliente = await listaSinB(
        como('encargada', 'get', `/pedidos?clienteId=${semilla.clienteId}`),
      );
      expect((porCliente as { pedidos: unknown[] }).pedidos).toEqual([]);
    },
    'GET /api/ventas/pedidos/resumen': async function () {
      const respuesta = await listaSinB(como('encargada', 'get', '/pedidos/resumen'));
      const pendientesA = await prisma.pedido.count({
        where: { empresaId: EMPRESA_INICIAL_ID, estado: 'pendiente' },
      });
      expect(respuesta).toMatchObject({ pendientes: pendientesA });
    },
    'GET /api/ventas/pedidos/clientes': async function () {
      const clientes = await listaSinB(
        como('encargada', 'get', '/pedidos/clientes?busqueda=aislamiento'),
      );
      expect(clientes).toEqual([]);
      await listaSinB(como('encargada', 'get', '/pedidos/clientes'));
    },
    'GET /api/ventas/pedidos/clientes/:id': async function () {
      await noEncontrado(como('encargada', 'get', `/pedidos/clientes/${semilla.clienteId}`));
    },
    'GET /api/ventas/pedidos/:numero': async function () {
      await noEncontrado(como('encargada', 'get', `/pedidos/${pedidosB.pendiente}`));
    },
    'PUT /api/ventas/pedidos/:numero': async function () {
      await noEncontrado(
        como('encargada', 'put', `/pedidos/${pedidosB.pendiente}`).send({
          lineas: lineasA(),
          versionEsperada: VERSION,
        }),
      );
    },
    'POST /api/ventas/pedidos/:numero/cancelar': async function () {
      await noEncontrado(
        como('encargada', 'post', `/pedidos/${pedidosB.pendiente}/cancelar`).send({
          motivo: 'Cancelado por A',
          versionEsperada: VERSION,
        }),
      );
    },
    'POST /api/ventas/pedidos/:numero/facturar': async function () {
      await noEncontrado(
        como('encargada', 'post', `/pedidos/${pedidosB.pendiente}/facturar`).send({
          formaPago: 'contado',
          versionEsperada: VERSION,
        }),
      );
    },
    'POST /api/ventas/pedidos/:numero/devoluciones': async function () {
      const linea = await prisma.pedidoDetalle.findFirstOrThrow({
        where: { pedido: { empresaId: semilla.empresaId, numero: pedidosB.entregado } },
      });
      await noEncontrado(
        como('encargada', 'post', `/pedidos/${pedidosB.entregado}/devoluciones`).send({
          pedidoDetalleId: linea.id,
          cantidad: 1,
          motivo: 'Devolución tomada por A',
        }),
      );
    },
    'GET /api/ventas/facturas': async function () {
      await listaSinB(como('encargada', 'get', '/facturas'));
      const porCliente = await listaSinB(
        como('encargada', 'get', `/facturas?clienteId=${semilla.clienteId}`),
      );
      expect((porCliente as { facturas: unknown[] }).facturas).toEqual([]);
    },
    'GET /api/ventas/facturas/clientes': async function () {
      const clientes = await listaSinB(
        como('encargada', 'get', '/facturas/clientes?busqueda=aislamiento'),
      );
      expect(clientes).toEqual([]);
    },
    'GET /api/ventas/facturas/clientes/:id': async function () {
      await noEncontrado(como('encargada', 'get', `/facturas/clientes/${semilla.clienteId}`));
    },
    'GET /api/ventas/facturas/:numero': async function () {
      await noEncontrado(como('encargada', 'get', `/facturas/${facturasB.facturado}`));
    },
    'POST /api/ventas/facturas/:numero/anular': async function () {
      await noEncontrado(
        como('encargada', 'post', `/facturas/${facturasB.facturado}/anular`).send({
          motivo: 'Anulada por A',
        }),
      );
    },
    'GET /api/ventas/empaque/pedidos': async function () {
      await listaSinB(como('empacador', 'get', '/empaque/pedidos'));
    },
    'GET /api/ventas/empaque/pedidos/:numero': async function () {
      await noEncontrado(como('empacador', 'get', `/empaque/pedidos/${pedidosB.facturado}`));
    },
    'PUT /api/ventas/empaque/pedidos/:numero/lineas/:varianteId': async function () {
      await noEncontrado(
        como(
          'empacador',
          'put',
          `/empaque/pedidos/${pedidosB.facturado}/lineas/${semilla.varianteId}`,
        ).send({ empacada: true }),
      );
    },
    'POST /api/ventas/empaque/pedidos/:numero/empacar': async function () {
      await noEncontrado(
        como('empacador', 'post', `/empaque/pedidos/${pedidosB.facturado}/empacar`),
      );
    },
    'GET /api/ventas/entregas': async function () {
      await listaSinB(como('distribuidor', 'get', '/entregas'));
    },
    'GET /api/ventas/entregas/despacho': async function () {
      await listaSinB(como('encargada', 'get', '/entregas/despacho'));
    },
    'PATCH /api/ventas/entregas/:numero/asignacion': async function () {
      await noEncontrado(
        como('encargada', 'patch', `/entregas/${pedidosB.empacado}/asignacion`).send({
          repartidorId: null,
        }),
      );
      const asignar = function (repartidorId: number) {
        return como('encargada', 'patch', `/entregas/${pedidoEmpacadoA}/asignacion`).send({
          repartidorId,
        });
      };
      await igualQueInexistente(
        function () {
          return asignar(semilla.usuarios.distribuidor.id);
        },
        function () {
          return asignar(ID_INEXISTENTE);
        },
      );
    },
    'POST /api/ventas/entregas/:numero/iniciar': async function () {
      await noEncontrado(como('distribuidor', 'post', `/entregas/${pedidosB.empacado}/iniciar`));
    },
    'POST /api/ventas/entregas/:numero/entregar': async function () {
      await noEncontrado(como('distribuidor', 'post', `/entregas/${pedidosB.enReparto}/entregar`));
    },
    'GET /api/ventas/devoluciones': async function () {
      await listaSinB(como('encargada', 'get', '/devoluciones'));
    },
    'GET /api/ventas/devoluciones/:id': async function () {
      await noEncontrado(como('encargada', 'get', `/devoluciones/${devolucionB}`));
    },
    'GET /api/ventas/devoluciones/pedidos': async function () {
      await listaSinB(como('encargada', 'get', '/devoluciones/pedidos'));
      await listaSinB(como('encargada', 'get', '/devoluciones/pedidos?busqueda=aislamiento'));
    },
    'GET /api/ventas/devoluciones/pedidos/:numero': async function () {
      await noEncontrado(como('encargada', 'get', `/devoluciones/pedidos/${pedidosB.entregado}`));
    },
    'POST /api/ventas/devoluciones/:id/resolver': async function () {
      await noEncontrado(
        como('encargada', 'post', `/devoluciones/${devolucionB}/resolver`).send({
          estado: 'aprobada',
        }),
      );
    },
    'POST /api/ventas/devoluciones/:id/fotos': async function () {
      await noEncontrado(
        como('encargada', 'post', `/devoluciones/${devolucionB}/fotos`).attach(
          'foto',
          Buffer.from('no es una imagen'),
          'foto.jpg',
        ),
      );
    },
    'DELETE /api/ventas/devoluciones/:id/fotos/:fotoId': async function () {
      await noEncontrado(
        como('encargada', 'delete', `/devoluciones/${devolucionB}/fotos/${fotoDevolucionB}`),
      );
    },
  };

  async function limpiarA(): Promise<void> {
    const pedidos = await prisma.pedido.findMany({
      where: { empresaId: EMPRESA_INICIAL_ID, nota: MARCA_PEDIDO_A },
      select: { id: true },
    });
    const ids = pedidos.map(function (pedido) {
      return pedido.id;
    });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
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

    const pendiente = NUMERO_BASE_B + 1;
    const facturado = NUMERO_BASE_B + 2;
    const empacado = NUMERO_BASE_B + 3;
    const enReparto = NUMERO_BASE_B + 4;
    const entregado = NUMERO_BASE_B + 5;
    await crearPedidoB(pendiente, 'pendiente');
    await facturarB(await crearPedidoB(facturado, 'facturado'), facturado);
    await facturarB(await crearPedidoB(empacado, 'empacado'), empacado);
    await facturarB(
      await crearPedidoB(enReparto, 'en_reparto', {
        distribuidorId: semilla.usuarios.distribuidor.id,
      }),
      enReparto,
    );
    pedidosB = {
      pendiente,
      facturado,
      empacado,
      enReparto,
      entregado,
    };
    facturasB = { facturado };
    const pedidoEntregado = await crearPedidoB(entregado, 'entregado', {
      distribuidorId: semilla.usuarios.distribuidor.id,
      fechaEntrega: new Date(),
    });
    await facturarB(pedidoEntregado, entregado);
    const lineaEntregada = await prisma.pedidoDetalle.findFirstOrThrow({
      where: { pedidoId: pedidoEntregado },
    });
    const devolucion = await prisma.devolucion.create({
      data: {
        empresaId: semilla.empresaId,
        pedidoDetalleId: lineaEntregada.id,
        cantidad: 1,
        motivo: 'Llegó dañado en B',
      },
    });
    devolucionB = devolucion.id;
    fotoDevolucionB = (
      await prisma.devolucionFoto.create({
        data: {
          empresaId: semilla.empresaId,
          devolucionId: devolucion.id,
          url: '/api/archivos/devoluciones/aislamiento-b.webp',
        },
      })
    ).id;

    const encargadaA = await prisma.usuario.findUniqueOrThrow({
      where: usuarioDeEmpresaInicial(TELEFONOS_A.encargada),
    });
    const variante = await prisma.variante.findFirstOrThrow({
      where: { empresaId: EMPRESA_INICIAL_ID, activo: true, producto: { activo: true } },
      orderBy: { id: 'asc' },
    });
    varianteA = variante.id;
    const clienteA = await prisma.cliente.findFirstOrThrow({
      where: { empresaId: EMPRESA_INICIAL_ID, activo: true },
      orderBy: { id: 'asc' },
    });
    pedidoEmpacadoA = await numeroPedidoNuevo(prisma);
    await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: pedidoEmpacadoA,
        clienteId: clienteA.id,
        creadoPorId: encargadaA.id,
        estado: 'empacado',
        total: 0,
        nota: MARCA_PEDIDO_A,
      },
    });

    for (const rol of Object.keys(TELEFONOS_A) as Rol[]) {
      const respuesta = await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .send({ telefono: TELEFONOS_A[rol], contrasena: CONTRASENA_A })
        .expect(200);
      tokens[rol] = (respuesta.body as RespuestaInicioSesion).tokenAcceso;
    }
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
