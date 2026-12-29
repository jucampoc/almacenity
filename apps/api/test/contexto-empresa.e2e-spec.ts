import { encabezadosSesionE2e, sesionCuentaE2e } from './sesion-cuenta-e2e';
import 'dotenv/config';
import { Controller, Get, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { SoloSesion } from './../src/comun/decoradores/solo-sesion.decorator';
import { AppModule } from './../src/app.module';
import { contextoDePeticion, EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { Publico } from './../src/comun/decoradores/publico.decorator';
import { UsuarioActual } from './../src/comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from './../src/comun/tipos/solicitud-autenticada';
import {
  EMPRESA_B,
  HOST_EMPRESA_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import type { PrismaClient } from './../src/generated/prisma/client';
import { MENSAJE_SESION_INVALIDA } from './../src/comun/mensajes';
import { PREFIJO_COOKIE_SEGURA } from './../src/seguridad/sesiones/reglas-sesiones';
import { ENCABEZADO_EMPRESA } from './cuentas-e2e';
import { HOST_CENTRAL_E2E, hostDeEmpresa } from './dominio-e2e';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';

const RUTA = '/api/prueba-contexto';
const TELEFONO_DUENO_A = process.env.SEMILLA_DUENO_TELEFONO as string;

interface Observado {
  contexto: { usuarioId?: number; empresaId?: number } | null;
  usuario: { sub: number; empresaId: number } | null;
}

function observar(usuario: UsuarioAutenticado | undefined): Observado {
  const contexto = contextoDePeticion();
  return {
    contexto: contexto ? { ...contexto } : null,
    usuario: usuario ? { sub: usuario.sub, empresaId: usuario.empresaId } : null,
  };
}

@SoloSesion()
@Controller('prueba-contexto')
class ControladorContextoPrueba {
  @Get()
  consultar(@UsuarioActual() usuario: UsuarioAutenticado): Observado {
    return observar(usuario);
  }

  @Post()
  enviar(@UsuarioActual() usuario: UsuarioAutenticado): Observado {
    return observar(usuario);
  }

  @Publico()
  @Get('publica')
  publica(): Observado {
    return observar(undefined);
  }

  @Get('lenta')
  async lenta(@UsuarioActual() usuario: UsuarioAutenticado): Promise<Observado> {
    await new Promise(function (resolver) {
      setTimeout(resolver, 50);
    });
    return observar(usuario);
  }
}

describe('Contexto de empresa en las peticiones privadas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let idDuenoA: number;

  async function entrar(telefono: string): Promise<string> {
    return sesionCuentaE2e(app, telefono);
  }

  function consultar(token: string, ruta = RUTA) {
    return request(app.getHttpServer()).get(ruta).set('Authorization', `Bearer ${token}`);
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ControladorContextoPrueba],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    idDuenoA = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial(TELEFONO_DUENO_A) })
    ).id;
    semilla = await sembrarEmpresaB(prisma);
  });

  afterAll(async function () {
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  it('una petición privada lleva el usuario y su empresa en el contexto', async function () {
    const tokenA = await entrar(TELEFONO_DUENO_A);
    const tokenB = await entrar(semilla.usuarios.encargada.telefono);

    expect((await consultar(tokenA).expect(200)).body).toEqual({
      contexto: { usuarioId: idDuenoA, empresaId: EMPRESA_INICIAL_ID },
      usuario: { sub: idDuenoA, empresaId: EMPRESA_INICIAL_ID },
    });
    expect((await consultar(tokenB).expect(200)).body).toEqual({
      contexto: { usuarioId: semilla.usuarios.encargada.id, empresaId: semilla.empresaId },
      usuario: { sub: semilla.usuarios.encargada.id, empresaId: semilla.empresaId },
    });
  });

  it('sin sesión, o con un token en Authorization, responde el 401 genérico', async function () {
    const token = ['e30', 'e30', 'firma'].join('.');
    for (const ruta of [RUTA, '/api/seguridad/perfil', '/api/inventario/productos']) {
      for (const autorizacion of ['', `Bearer ${token}`]) {
        const respuesta = await request(app.getHttpServer())
          .get(ruta)
          .set('Host', HOST_CENTRAL_E2E)
          .set('Authorization', autorizacion)
          .expect(401);
        expect(respuesta.body).toEqual({
          statusCode: 401,
          message: MENSAJE_SESION_INVALIDA,
          error: 'Unauthorized',
        });
      }
    }
  });

  it('la sesión no sirve en la dirección de una tienda ni con el código de otra empresa', async function () {
    const tokenA = await entrar(TELEFONO_DUENO_A);
    const { Cookie: cookieA } = encabezadosSesionE2e(tokenA);

    await consultar(tokenA).expect(200);
    await consultar(tokenA).set('Host', HOST_EMPRESA_B).expect(404);
    await consultar(tokenA).set('Host', hostDeEmpresa('principal')).expect(404);
    await request(app.getHttpServer())
      .get(RUTA)
      .set('Host', HOST_CENTRAL_E2E)
      .set('Cookie', cookieA)
      .set(ENCABEZADO_EMPRESA, EMPRESA_B.identificador)
      .expect(401);
    const valorA = cookieA.slice(cookieA.indexOf('=') + 1);
    await request(app.getHttpServer())
      .get(RUTA)
      .set('Host', HOST_CENTRAL_E2E)
      .set('Cookie', `${PREFIJO_COOKIE_SEGURA}${EMPRESA_B.identificador}=${valorA}`)
      .set(ENCABEZADO_EMPRESA, EMPRESA_B.identificador)
      .expect(401);
  });

  it('la empresa del contexto no se toma de encabezados, consulta ni cuerpo enviados por el cliente', async function () {
    const tokenA = await entrar(TELEFONO_DUENO_A);
    const esperado = {
      contexto: { usuarioId: idDuenoA, empresaId: EMPRESA_INICIAL_ID },
      usuario: { sub: idDuenoA, empresaId: EMPRESA_INICIAL_ID },
    };
    const empresaB = String(semilla.empresaId);

    const porEncabezado = await consultar(tokenA)
      .set('X-Empresa-Id', empresaB)
      .set('X-Forwarded-Host', 'aislamiento-b.ejemplo.test')
      .expect(200);
    const porConsulta = await consultar(tokenA, `${RUTA}?empresaId=${empresaB}`).expect(200);
    const porCuerpo = await request(app.getHttpServer())
      .post(RUTA)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ empresaId: semilla.empresaId, usuarioId: semilla.usuarios.dueno.id })
      .expect(201);

    expect(porEncabezado.body).toEqual(esperado);
    expect(porConsulta.body).toEqual(esperado);
    expect(porCuerpo.body).toEqual(esperado);
  });

  it('las peticiones simultáneas de dos empresas no mezclan su contexto', async function () {
    const tokenA = await entrar(TELEFONO_DUENO_A);
    const tokenB = await entrar(semilla.usuarios.dueno.telefono);

    const respuestas = await Promise.all(
      [tokenA, tokenB, tokenA, tokenB, tokenA, tokenB].map(function (token) {
        return consultar(token, `${RUTA}/lenta`).expect(200);
      }),
    );

    expect(
      respuestas.map(function (respuesta) {
        return (respuesta.body as Observado).contexto?.empresaId;
      }),
    ).toEqual([
      EMPRESA_INICIAL_ID,
      semilla.empresaId,
      EMPRESA_INICIAL_ID,
      semilla.empresaId,
      EMPRESA_INICIAL_ID,
      semilla.empresaId,
    ]);
  });

  it('una ruta pública tiene contexto propio sin empresa, aunque se envíe la sesión', async function () {
    const tokenA = await entrar(TELEFONO_DUENO_A);

    expect((await consultar(tokenA, `${RUTA}/publica`).expect(200)).body).toEqual({
      contexto: {},
      usuario: null,
    });
  });
});
