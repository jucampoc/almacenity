import './compra-local';
import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import { CORREO_TRANSACCIONAL } from './../src/comun/correo/correo-transaccional';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { asignacionDeRol, clientePropietario } from './propietario';

const CONTRASENA = 'clave-segura-1';
const PREFIJO_TELEFONOS = '305999';
const DOMINIO = 'registro-e2e.prueba';
const OCUPADO = `ocupado@${DOMINIO}`;

describe('Registro heredado de clientes retirado (e2e, D249)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let buzon: BuzonLocalCorreo;
  let tareas: TareasCuentasService;
  let idOcupado: number;

  function registrar(ip: string, cuerpo: object) {
    return request(app.getHttpServer())
      .post('/api/seguridad/registro')
      .set('X-Forwarded-For', ip)
      .send(cuerpo);
  }

  function solicitud(telefono: string, cambios: object = {}) {
    return {
      nombre: `Cliente registro ${telefono}`,
      telefono,
      direccion: 'Calle 99 # 1-01',
      contrasena: CONTRASENA,
      ...cambios,
    };
  }

  async function cuentasDePrueba() {
    return prisma.usuario.findMany({
      where: {
        OR: [
          { telefono: { startsWith: PREFIJO_TELEFONOS } },
          { correo: { endsWith: `@${DOMINIO}` } },
        ],
      },
      select: { id: true, correo: true, telefono: true, nombre: true, contrasenaHash: true },
      orderBy: { id: 'asc' },
    });
  }

  beforeAll(async function () {
    buzon = new BuzonLocalCorreo('test');
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(buzon)
      .compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    tareas = app.get(TareasCuentasService);
    prisma = clientePropietario();
    idOcupado = (
      await prisma.usuario.create({
        data: {
          nombre: 'Cuenta con correo',
          telefono: `${PREFIJO_TELEFONOS}0000`,
          correo: OCUPADO,
          contrasenaHash: 'sin-uso',
          ...(await asignacionDeRol('cliente')),
        },
      })
    ).id;
    await prisma.usuario.update({
      where: { id: idOcupado },
      data: { correoVerificadoEn: new Date() },
    });
  });

  afterAll(async function () {
    const ids = (await cuentasDePrueba()).map(function (cuenta) {
      return cuenta.id;
    });
    await prisma.cliente.deleteMany({ where: { usuarioId: { in: ids } } });
    await prisma.usuario.deleteMany({ where: { id: { in: ids } } });
    await app.close();
  });

  it('responde el mismo 404 con un correo libre, uno ocupado, sin correo o con el teléfono de una cuenta, y no crea nada', async function () {
    const antes = await cuentasDePrueba();
    const clientesAntes = await prisma.cliente.count({ where: { empresaId: EMPRESA_INICIAL_ID } });
    const respuestas = [];
    for (const cuerpo of [
      solicitud(`${PREFIJO_TELEFONOS}0001`, { correo: `libre@${DOMINIO}` }),
      solicitud(`${PREFIJO_TELEFONOS}0002`, { correo: OCUPADO }),
      solicitud(`${PREFIJO_TELEFONOS}0003`),
      solicitud(`${PREFIJO_TELEFONOS}0000`),
      solicitud(`${PREFIJO_TELEFONOS}0004`, { rol: 'dueno' }),
      {},
    ]) {
      respuestas.push(await registrar('203.0.113.70', cuerpo));
    }
    await tareas.esperar();

    for (const respuesta of respuestas) {
      expect(respuesta.status).toBe(404);
      expect(respuesta.body).toEqual(respuestas[0].body);
      expect(respuesta.body).not.toHaveProperty('tokenAcceso');
      expect(respuesta.headers['set-cookie']).toBeUndefined();
    }
    expect(await cuentasDePrueba()).toEqual(antes);
    expect(await prisma.cliente.count({ where: { empresaId: EMPRESA_INICIAL_ID } })).toBe(
      clientesAntes,
    );
    expect(buzon.mensajes()).toEqual([]);
  });

  it('no cambia la cuenta que ya usaba el correo', async function () {
    const antes = await prisma.usuario.findUniqueOrThrow({ where: { id: idOcupado } });

    await registrar(
      '203.0.113.71',
      solicitud(`${PREFIJO_TELEFONOS}0005`, { correo: OCUPADO }),
    ).expect(404);

    expect(await prisma.usuario.findUniqueOrThrow({ where: { id: idOcupado } })).toEqual(antes);
  });

  it('el teléfono no abre ninguna vía de registro: el inicio de sesión heredado no conoce un teléfono nuevo', async function () {
    await registrar('203.0.113.72', solicitud(`${PREFIJO_TELEFONOS}0006`)).expect(404);

    await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('X-Forwarded-For', '203.0.113.72')
      .send({ telefono: `${PREFIJO_TELEFONOS}0006`, contrasena: CONTRASENA })
      .expect(401);
  });
});
