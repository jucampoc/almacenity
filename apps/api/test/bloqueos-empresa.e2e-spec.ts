import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request, { type Response } from 'supertest';
import type { RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { MENSAJE_CLAVE_PAGO_REUTILIZADA } from './../src/finanzas/finanzas.service';
import { MENSAJE_CLAVE_AJENA } from './../src/ventas/ventas.service';
import { cambiarUsuarioComoDesarrollador, type ResultadoCambio } from './acceso-desarrollador';
import { numeroFacturaNueva, numeroPedidoNuevo } from './numeracion-prueba';
import {
  HOST_EMPRESA_B,
  CONTRASENA_EMPRESA_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import type { PrismaClient } from './../src/generated/prisma/client';
import {
  asignacionDeRol,
  clientePropietario,
  poolPropietario,
  usuarioDeEmpresaInicial,
} from './propietario';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { hostDeToken } from './dominio-e2e';

const CONTRASENA_A = process.env.SEMILLA_DUENO_CONTRASENA as string;
const TELEFONO_DUENO_A = process.env.SEMILLA_DUENO_TELEFONO as string;
const TELEFONO_PRUEBA_A = '3990097001';
const MENSAJE_ULTIMO_DUENO = 'Debe quedar al menos un Administrador de la empresa activo';
const ESPERA_MS = 500;
const LIMITE_MS = 5000;

function esperar(milisegundos: number): Promise<void> {
  return new Promise(function (resolver) {
    setTimeout(resolver, milisegundos);
  });
}

async function conLimite<T>(promesa: Promise<T>, milisegundos: number): Promise<T | null> {
  let temporizador: NodeJS.Timeout | undefined;
  const limite = new Promise<null>(function (resolver) {
    temporizador = setTimeout(function () {
      resolver(null);
    }, milisegundos);
  });
  try {
    return await Promise.race([promesa, limite]);
  } finally {
    clearTimeout(temporizador);
  }
}

describe('Bloqueos asesores por empresa (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let tokenDuenoA: string;
  let idDesarrolladorB: number;
  let secuencia = 200;

  async function entrar(telefono: string, contrasena: string, host?: string): Promise<string> {
    const peticion = request(app.getHttpServer()).post('/api/seguridad/iniciar-sesion');
    const respuesta = await (host ? peticion.set('Host', host) : peticion)
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function actualizarUsuario(token: string, id: number, cambios: object) {
    return request(app.getHttpServer())
      .patch(`/api/seguridad/usuarios/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Host', hostDeToken(token))
      .send(cambios);
  }

  function desactivarComoDesarrolladorB(id: number): Promise<ResultadoCambio> {
    return cambiarUsuarioComoDesarrollador(app, semilla.empresaId, idDesarrolladorB, id, {
      activo: false,
    });
  }

  async function crearUsuarioB(rol: RolDeSemilla): Promise<{ id: number; telefono: string }> {
    secuencia += 1;
    const telefono = `3990098${secuencia}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Usuario B ${rol} ${secuencia}`,
        telefono,
        contrasenaHash: await hash(CONTRASENA_EMPRESA_B, 4),
        ...(await asignacionDeRol(rol, semilla.empresaId)),
      },
    });
    return { id: usuario.id, telefono };
  }

  async function conBloqueoTomado(
    clave: string,
    semillaHash: number,
    operacion: () => Promise<void>,
  ): Promise<void> {
    const cliente = await poolPropietario().connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, $2::bigint))', [
        clave,
        semillaHash,
      ]);
      await operacion();
    } finally {
      await cliente.query('ROLLBACK');
      cliente.release();
    }
  }

  async function quedaEsperando<T>(peticion: Promise<T>): Promise<{ pendiente: Promise<T> }> {
    let termino = false;
    const pendiente = peticion.then(function (respuesta) {
      termino = true;
      return respuesta;
    });
    await esperar(ESPERA_MS);
    expect(termino).toBe(false);
    return { pendiente };
  }

  async function borrarUsuarioPruebaA() {
    await prisma.usuario.deleteMany({
      where: { empresaId: EMPRESA_INICIAL_ID, telefono: TELEFONO_PRUEBA_A },
    });
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await borrarUsuarioPruebaA();
    semilla = await sembrarEmpresaB(prisma);
    tokenDuenoA = await entrar(TELEFONO_DUENO_A, CONTRASENA_A);
    idDesarrolladorB = (await crearUsuarioB('desarrollador')).id;
  });

  afterAll(async function () {
    await borrarUsuarioPruebaA();
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  describe('último dueño activo', function () {
    it('dentro de una empresa, dos bajas simultáneas de sus dos dueños se coordinan y queda uno activo', async function () {
      const otroDueno = await crearUsuarioB('dueno');
      const duenos = [semilla.usuarios.dueno.id, otroDueno.id];

      const respuestas = await Promise.all(
        duenos.map(function (id) {
          return desactivarComoDesarrolladorB(id);
        }),
      );

      const estados = respuestas
        .map(function (respuesta) {
          return respuesta.status;
        })
        .sort();
      expect(estados).toEqual([200, 400]);
      const rechazada = respuestas.find(function (respuesta) {
        return respuesta.status === 400;
      }) as ResultadoCambio;
      expect((rechazada.body as { message: string }).message).toBe(MENSAJE_ULTIMO_DUENO);
      expect(
        await prisma.usuario.count({
          where: { empresaId: semilla.empresaId, clase: 'dueno', activo: true },
        }),
      ).toBe(1);
      await prisma.usuario.update({
        where: { id: semilla.usuarios.dueno.id },
        data: { activo: true },
      });
      await prisma.usuario.update({ where: { id: otroDueno.id }, data: { activo: false } });
    });

    it('los dueños activos de otra empresa no cuentan para la regla', async function () {
      expect(
        await prisma.usuario.count({
          where: { empresaId: EMPRESA_INICIAL_ID, clase: 'dueno', activo: true },
        }),
      ).toBeGreaterThan(0);
      expect(
        await prisma.usuario.count({
          where: { empresaId: semilla.empresaId, clase: 'dueno', activo: true },
        }),
      ).toBe(1);

      const respuesta = await desactivarComoDesarrolladorB(semilla.usuarios.dueno.id);

      expect(respuesta.status).toBe(400);
      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_ULTIMO_DUENO);
    });

    it('el bloqueo de dueños de una empresa no detiene los cambios de rol de otra, y sí los de la misma', async function () {
      const usuarioA = await prisma.usuario.create({
        data: {
          nombre: 'Usuario A de bloqueos',
          telefono: TELEFONO_PRUEBA_A,
          contrasenaHash: await hash(CONTRASENA_A, 4),
          ...(await asignacionDeRol('empacador')),
        },
      });
      const usuarioB = await crearUsuarioB('empacador');
      const distribuidorA = (await asignacionDeRol('distribuidor')).rolId as number;
      const distribuidorB = (await asignacionDeRol('distribuidor', semilla.empresaId))
        .rolId as number;
      let pendienteA: Promise<Response> | undefined;

      await conBloqueoTomado('usuarios.duenos_activos', EMPRESA_INICIAL_ID, async function () {
        const respuestaB = await conLimite(
          actualizarUsuario(
            await entrar(semilla.usuarios.dueno.telefono, CONTRASENA_EMPRESA_B, HOST_EMPRESA_B),
            usuarioB.id,
            { rolId: distribuidorB },
          ),
          LIMITE_MS,
        );
        expect(respuestaB?.status).toBe(200);
        pendienteA = (
          await quedaEsperando(
            actualizarUsuario(tokenDuenoA, usuarioA.id, { rolId: distribuidorA }),
          )
        ).pendiente;
      });

      const respuestaA = await pendienteA;
      expect(respuestaA?.status).toBe(200);
      expect(
        await prisma.usuario.findMany({
          where: { id: { in: [usuarioA.id, usuarioB.id] } },
          select: { rolId: true },
          orderBy: { id: 'asc' },
        }),
      ).toEqual([{ rolId: distribuidorA }, { rolId: distribuidorB }]);
    });

    it('el último desarrollador activo sigue coordinado de forma global entre empresas', async function () {
      const otroDesarrollador = await crearUsuarioB('desarrollador');
      let pendiente: Promise<ResultadoCambio> | undefined;

      await conBloqueoTomado('usuarios.roles_activos', 0, async function () {
        pendiente = (await quedaEsperando(desactivarComoDesarrolladorB(otroDesarrollador.id)))
          .pendiente;
      });

      expect((await pendiente)?.status).toBe(200);
    });
  });

  describe('claves de idempotencia de pedidos', function () {
    it('la clave de un pedido de A reutilizada por B responde 409 sin datos de A ni pedido nuevo en B', async function () {
      const clave = randomUUID();
      const encargadaA = await prisma.usuario.findUniqueOrThrow({
        where: usuarioDeEmpresaInicial('3000000001'),
      });
      const clienteA = await prisma.cliente.findFirstOrThrow({
        where: { empresaId: EMPRESA_INICIAL_ID, activo: true },
        orderBy: { id: 'asc' },
      });
      const pedidoA = await prisma.pedido.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          numero: await numeroPedidoNuevo(prisma),
          clienteId: clienteA.id,
          creadoPorId: encargadaA.id,
          total: 0,
          claveIdempotencia: clave,
        },
      });
      try {
        const tokenEncargadaB = await entrar(
          semilla.usuarios.encargada.telefono,
          CONTRASENA_EMPRESA_B,
          HOST_EMPRESA_B,
        );
        const pedidosB = await prisma.pedido.count({ where: { empresaId: semilla.empresaId } });

        const respuesta = await request(app.getHttpServer())
          .post('/api/ventas/pedidos/por-cliente')
          .set('Authorization', `Bearer ${tokenEncargadaB}`)
          .set('Host', hostDeToken(tokenEncargadaB))
          .send({
            clienteId: semilla.clienteId,
            lineas: [{ varianteId: semilla.varianteId, cantidad: 1, precioEsperado: 10000 }],
            claveIdempotencia: clave,
          });

        expect(respuesta.status).toBe(409);
        expect(respuesta.body).toEqual({
          statusCode: 409,
          message: MENSAJE_CLAVE_AJENA,
          error: 'Conflict',
        });
        expect(await prisma.pedido.count({ where: { empresaId: semilla.empresaId } })).toBe(
          pedidosB,
        );
      } finally {
        await prisma.pedido.delete({ where: { id: pedidoA.id } });
      }
    });
  });

  describe('claves de idempotencia de pagos', function () {
    let pedidoA: number | undefined;

    afterAll(async function () {
      if (pedidoA !== undefined) {
        await prisma.pago.deleteMany({ where: { factura: { pedidoId: pedidoA } } });
        await prisma.factura.deleteMany({ where: { pedidoId: pedidoA } });
        await prisma.pedido.deleteMany({ where: { id: pedidoA } });
      }
    });

    it('siguen siendo globales: los reintentos simultáneos se serializan y la misma clave desde B se rechaza sin datos de A', async function () {
      const distribuidorA = await prisma.usuario.findUniqueOrThrow({
        where: usuarioDeEmpresaInicial('3000000003'),
      });
      const clienteA = await prisma.cliente.findFirstOrThrow({
        where: { empresaId: EMPRESA_INICIAL_ID, activo: true },
        orderBy: { id: 'asc' },
      });
      const pedido = await prisma.pedido.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          numero: await numeroPedidoNuevo(prisma),
          clienteId: clienteA.id,
          creadoPorId: distribuidorA.id,
          distribuidorId: distribuidorA.id,
          estado: 'entregado',
          total: 50000,
          fechaEntrega: new Date(),
        },
      });
      pedidoA = pedido.id;
      const factura = await prisma.factura.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          numero: await numeroFacturaNueva(prisma),
          pedidoId: pedido.id,
          formaPago: 'contado',
          total: 50000,
          saldo: 50000,
        },
      });
      const tokenDistribuidorA = await entrar('3000000003', CONTRASENA_A);
      const tokenDistribuidorB = await entrar(
        semilla.usuarios.distribuidor.telefono,
        CONTRASENA_EMPRESA_B,
        HOST_EMPRESA_B,
      );
      const cuerpo = { monto: 1000, medio: 'efectivo', claveIdempotencia: randomUUID() };
      const registrar = function (token: string, numero: number) {
        return request(app.getHttpServer())
          .post(`/api/finanzas/facturas/${numero}/pagos`)
          .set('Authorization', `Bearer ${token}`)
          .set('Host', hostDeToken(token))
          .send(cuerpo);
      };

      const [primera, simultanea] = await Promise.all([
        registrar(tokenDistribuidorA, factura.numero),
        registrar(tokenDistribuidorA, factura.numero),
      ]);
      const desdeB = await registrar(tokenDistribuidorB, semilla.facturaNumero);

      expect([primera.status, simultanea.status].sort()).toEqual([200, 201]);
      expect((primera.body as { pago: { id: number } }).pago.id).toBe(
        (simultanea.body as { pago: { id: number } }).pago.id,
      );
      expect(desdeB.status).toBe(409);
      expect(desdeB.body).toEqual({
        statusCode: 409,
        message: MENSAJE_CLAVE_PAGO_REUTILIZADA,
        error: 'Conflict',
      });
      expect(
        await prisma.pago.findMany({
          where: { claveIdempotencia: cuerpo.claveIdempotencia },
          select: { facturaId: true, empresaId: true },
        }),
      ).toEqual([{ facturaId: factura.id, empresaId: EMPRESA_INICIAL_ID }]);
    });
  });
});
