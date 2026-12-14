import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { CODIGO_EMPRESA_SUSPENDIDA, type RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import {
  CONTRASENA_EMPRESA_B,
  EMPRESA_B,
  HOST_EMPRESA_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { datosActivacion } from './cuentas-e2e';
import { DOMINIO_E2E, HOST_CENTRAL_E2E, ORIGEN_CENTRAL_E2E, hostDeEmpresa } from './dominio-e2e';
import { clientePropietario, poolPropietario } from './propietario';

const HOST_A = hostDeEmpresa('principal');
const TELEFONO_REGISTRO = '3990131001';
const TOKEN_INVITACION = 'A'.repeat(43);

describe('Rutas públicas de una empresa suspendida (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let tokenCliente: string;

  function servidor() {
    return request(app.getHttpServer());
  }

  async function cambiarEstadoB(estado: 'activa' | 'suspendida') {
    await poolPropietario().query(
      `UPDATE empresas SET estado_operativo = $2, version_estado = version_estado + 1
       WHERE id = $1 AND estado_operativo <> $2`,
      [semilla.empresaId, estado],
    );
  }

  function rutasDelCatalogo(): string[] {
    return [
      '/api/catalogo/categorias',
      '/api/catalogo/productos',
      `/api/catalogo/productos/${semilla.productoId}`,
      `/api/catalogo/variantes?ids=${semilla.varianteId}`,
    ];
  }

  function registro(host: string) {
    return servidor().post('/api/seguridad/registro').set('Host', host).send({
      nombre: 'Cliente durante la suspensión',
      telefono: TELEFONO_REGISTRO,
      direccion: 'Calle 15j # 1-01',
      contrasena: 'clave-registro-15j',
    });
  }

  function aceptarInvitacionHeredada(host: string) {
    return servidor().post('/api/seguridad/invitaciones/aceptar').set('Host', host).send({
      token: TOKEN_INVITACION,
      nombre: 'Dueña 15j',
      telefono: '3990131002',
      contrasena: 'clave-invitacion-15j',
    });
  }

  function activarCuenta() {
    return servidor()
      .post('/api/seguridad/activacion')
      .set('Host', HOST_CENTRAL_E2E)
      .set('Origin', ORIGEN_CENTRAL_E2E)
      .send({
        ...datosActivacion(
          { codigoEmpresa: EMPRESA_B.identificador, token: TOKEN_INVITACION },
          'clave-invitacion-15j',
        ),
      });
  }

  function codigo(cuerpo: unknown): string | undefined {
    return (cuerpo as { codigo?: string }).codigo;
  }

  async function borrarRegistrados() {
    await prisma.cliente.deleteMany({ where: { telefono: TELEFONO_REGISTRO } });
    await prisma.usuario.deleteMany({ where: { telefono: TELEFONO_REGISTRO } });
  }

  beforeAll(async function () {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    process.env.CENTRAL_ORIGEN = '';
    prisma = clientePropietario();
    await limpiarEmpresaB(prisma);
    semilla = await sembrarEmpresaB(prisma);
    const respuesta = await servidor()
      .post('/api/seguridad/iniciar-sesion')
      .set('Host', HOST_EMPRESA_B)
      .send({ telefono: semilla.usuarios.cliente.telefono, contrasena: CONTRASENA_EMPRESA_B })
      .expect(200);
    tokenCliente = (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  });

  afterEach(async function () {
    await cambiarEstadoB('activa');
    await borrarRegistrados();
  });

  afterAll(async function () {
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  it('el catálogo de B suspendida responde 200 con el mismo contenido que activa', async function () {
    const activa: unknown[] = [];
    for (const ruta of rutasDelCatalogo()) {
      activa.push((await servidor().get(ruta).set('Host', HOST_EMPRESA_B).expect(200)).body);
    }
    await cambiarEstadoB('suspendida');
    const suspendida: unknown[] = [];
    for (const ruta of rutasDelCatalogo()) {
      suspendida.push((await servidor().get(ruta).set('Host', HOST_EMPRESA_B).expect(200)).body);
    }
    expect(suspendida).toEqual(activa);
    expect(JSON.stringify(suspendida)).toContain(semilla.productoCodigo);
  });

  it('la configuración pública indica que las compras no están disponibles', async function () {
    const activa = await servidor()
      .get('/api/configuracion/publica')
      .set('Host', HOST_EMPRESA_B)
      .expect(200);
    expect(activa.body).toEqual(expect.objectContaining({ comprasDisponibles: true }));
    await cambiarEstadoB('suspendida');
    const suspendida = await servidor()
      .get('/api/configuracion/publica')
      .set('Host', HOST_EMPRESA_B)
      .expect(200);
    expect(suspendida.body).toEqual({
      ...(activa.body as object),
      comprasDisponibles: false,
    });
  });

  it('el registro en B suspendida responde 403 EMPRESA_SUSPENDIDA sin crear usuario ni cliente', async function () {
    await cambiarEstadoB('suspendida');
    const respuesta = await registro(HOST_EMPRESA_B).expect(403);
    expect(codigo(respuesta.body)).toBe(CODIGO_EMPRESA_SUSPENDIDA);
    expect(respuesta.body).not.toHaveProperty('tokenAcceso');
    expect(await prisma.usuario.count({ where: { telefono: TELEFONO_REGISTRO } })).toBe(0);
    expect(await prisma.cliente.count({ where: { telefono: TELEFONO_REGISTRO } })).toBe(0);
  });

  it('después de reactivar, el registro en B vuelve a funcionar', async function () {
    await cambiarEstadoB('suspendida');
    await registro(HOST_EMPRESA_B).expect(403);
    await cambiarEstadoB('activa');
    await registro(HOST_EMPRESA_B).expect(201);
    expect(
      await prisma.usuario.count({
        where: { telefono: TELEFONO_REGISTRO, empresaId: semilla.empresaId },
      }),
    ).toBe(1);
  });

  it('la aceptación heredada por subdominio ya no existe y activar en B suspendida responde el mismo 400 genérico', async function () {
    await aceptarInvitacionHeredada(HOST_EMPRESA_B).expect(404);
    await cambiarEstadoB('suspendida');
    const suspendida = await activarCuenta().expect(400);
    expect(codigo(suspendida.body)).toBeUndefined();
    await cambiarEstadoB('activa');
    const activa = await activarCuenta().expect(400);
    expect(codigo(activa.body)).toBeUndefined();
    expect((activa.body as { message: string }).message).toBe(
      (suspendida.body as { message: string }).message,
    );
  });

  it('el cliente de B suspendida no puede crear pedidos', async function () {
    await cambiarEstadoB('suspendida');
    const respuesta = await servidor()
      .post('/api/ventas/pedidos')
      .set('Host', HOST_EMPRESA_B)
      .set('Authorization', `Bearer ${tokenCliente}`)
      .send({
        lineas: [{ varianteId: semilla.varianteId, cantidad: 1, precioEsperado: 10000 }],
        claveIdempotencia: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
      })
      .expect(403);
    expect(codigo(respuesta.body)).toBe(CODIGO_EMPRESA_SUSPENDIDA);
    expect(await prisma.pedido.count({ where: { empresaId: semilla.empresaId } })).toBe(1);
  });

  it('un subdominio desconocido conserva el 404 genérico y una empresa suspendida no publicada responde igual', async function () {
    await cambiarEstadoB('suspendida');
    const desconocida = await servidor()
      .get('/api/catalogo/categorias')
      .set('Host', `desconocida-15j.${DOMINIO_E2E}`)
      .expect(404);
    for (const ruta of ['/api/configuracion/publica', '/api/seguridad/registro']) {
      const metodo = ruta.endsWith('registro') ? 'post' : 'get';
      const respuesta = await servidor()
        [metodo](ruta)
        .set('Host', `desconocida-15j.${DOMINIO_E2E}`)
        .send({});
      expect(respuesta.status).toBe(404);
      expect(codigo(respuesta.body)).toBeUndefined();
    }
    await prisma.empresa.update({ where: { id: semilla.empresaId }, data: { activa: false } });
    try {
      const noPublicada = await servidor()
        .get('/api/catalogo/categorias')
        .set('Host', HOST_EMPRESA_B)
        .expect(404);
      expect(noPublicada.body).toEqual(desconocida.body);
      const registroNoPublicada = await registro(HOST_EMPRESA_B).expect(404);
      expect(codigo(registroNoPublicada.body)).toBeUndefined();
    } finally {
      await prisma.empresa.update({ where: { id: semilla.empresaId }, data: { activa: true } });
    }
  });

  it('A no se ve afectada: catálogo, configuración con compras y registro siguen igual', async function () {
    await cambiarEstadoB('suspendida');
    await servidor().get('/api/catalogo/categorias').set('Host', HOST_A).expect(200);
    const configuracion = await servidor()
      .get('/api/configuracion/publica')
      .set('Host', HOST_A)
      .expect(200);
    expect(configuracion.body).toEqual(expect.objectContaining({ comprasDisponibles: true }));
    const respuesta = await registro(HOST_A).expect(201);
    expect(codigo(respuesta.body)).toBeUndefined();
  });
});
