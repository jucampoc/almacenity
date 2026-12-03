import 'dotenv/config';
import { Controller, Get, Post } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { CargaToken, RespuestaInicioSesion } from '@almacenity/tipos';
import { SoloSesion } from './../src/comun/decoradores/solo-sesion.decorator';
import { AppModule } from './../src/app.module';
import { contextoDePeticion, EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { Publico } from './../src/comun/decoradores/publico.decorator';
import { UsuarioActual } from './../src/comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from './../src/comun/tipos/solicitud-autenticada';
import {
  HOST_EMPRESA_B,
  CONTRASENA_EMPRESA_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import type { PrismaClient } from './../src/generated/prisma/client';
import { MENSAJE_SESION_INVALIDA } from './../src/comun/mensajes';
import { hostDeEmpresa, hostDeToken } from './dominio-e2e';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';

const RUTA = '/api/prueba-contexto';
const TELEFONO_DUENO_A = process.env.SEMILLA_DUENO_TELEFONO as string;
const CONTRASENA_DUENO_A = process.env.SEMILLA_DUENO_CONTRASENA as string;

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

const ROL_TOKEN_ANTIGUO = 'encargada';

describe('Contexto de empresa en las peticiones privadas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let jwt: JwtService;
  let semilla: SemillaEmpresaB;
  let idDuenoA: number;

  async function entrar(telefono: string, contrasena: string, host?: string): Promise<string> {
    const peticion = request(app.getHttpServer()).post('/api/seguridad/iniciar-sesion');
    const respuesta = await (host ? peticion.set('Host', host) : peticion)
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function consultar(token: string, ruta = RUTA) {
    return request(app.getHttpServer())
      .get(ruta)
      .set('Authorization', `Bearer ${token}`)
      .set('Host', hostDeToken(token));
  }

  async function tokenAntiguo(usuarioId: number): Promise<string> {
    const usuario = await prisma.usuario.findUniqueOrThrow({ where: { id: usuarioId } });
    return jwt.signAsync({ sub: usuario.id, nombre: usuario.nombre, rol: ROL_TOKEN_ANTIGUO });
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
    jwt = app.get(JwtService);
    idDuenoA = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial(TELEFONO_DUENO_A) })
    ).id;
    semilla = await sembrarEmpresaB(prisma);
  });

  afterAll(async function () {
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  it('el inicio de sesión sigue buscando por teléfono y emite un token con sub y empresaId', async function () {
    const tokenA = await entrar(TELEFONO_DUENO_A, CONTRASENA_DUENO_A);
    const tokenB = await entrar(
      semilla.usuarios.dueno.telefono,
      CONTRASENA_EMPRESA_B,
      HOST_EMPRESA_B,
    );

    expect(jwt.decode<CargaToken>(tokenA)).toMatchObject({
      sub: idDuenoA,
      empresaId: EMPRESA_INICIAL_ID,
    });
    expect(jwt.decode<CargaToken>(tokenB)).toMatchObject({
      sub: semilla.usuarios.dueno.id,
      empresaId: semilla.empresaId,
    });
  });

  it('una petición privada con token nuevo lleva el usuario y su empresa en el contexto', async function () {
    const tokenA = await entrar(TELEFONO_DUENO_A, CONTRASENA_DUENO_A);
    const tokenB = await entrar(
      semilla.usuarios.encargada.telefono,
      CONTRASENA_EMPRESA_B,
      HOST_EMPRESA_B,
    );

    expect((await consultar(tokenA).expect(200)).body).toEqual({
      contexto: { usuarioId: idDuenoA, empresaId: EMPRESA_INICIAL_ID },
      usuario: { sub: idDuenoA, empresaId: EMPRESA_INICIAL_ID },
    });
    expect((await consultar(tokenB).expect(200)).body).toEqual({
      contexto: { usuarioId: semilla.usuarios.encargada.id, empresaId: semilla.empresaId },
      usuario: { sub: semilla.usuarios.encargada.id, empresaId: semilla.empresaId },
    });
  });

  async function esperarSesionInvalida(token: string): Promise<void> {
    for (const ruta of [RUTA, '/api/seguridad/perfil', '/api/inventario/productos']) {
      const respuesta = await consultar(token, ruta).expect(401);
      expect(respuesta.body).toEqual({
        statusCode: 401,
        message: MENSAJE_SESION_INVALIDA,
        error: 'Unauthorized',
      });
    }
  }

  it('un token antiguo sin empresa se rechaza con el 401 genérico, también de la empresa inicial', async function () {
    const antiguoA = await tokenAntiguo(idDuenoA);
    const antiguoB = await tokenAntiguo(semilla.usuarios.encargada.id);

    expect(jwt.decode<Record<string, unknown>>(antiguoA)).not.toHaveProperty('empresaId');
    await esperarSesionInvalida(antiguoA);
    await esperarSesionInvalida(antiguoB);
    const sinToken = await request(app.getHttpServer()).get(RUTA).expect(401);
    expect(sinToken.body).toEqual({
      statusCode: 401,
      message: MENSAJE_SESION_INVALIDA,
      error: 'Unauthorized',
    });
  });

  it('un token sin rol antiguo y sin empresa también se rechaza', async function () {
    await esperarSesionInvalida(await jwt.signAsync({ sub: idDuenoA, nombre: 'Dueño' }));
  });

  it.each([
    ['empresaId en texto', { empresaId: '1' }],
    ['empresaId nulo', { empresaId: null }],
    ['empresaId cero', { empresaId: 0 }],
    ['empresaId negativo', { empresaId: -1 }],
    ['empresaId decimal', { empresaId: 1.5 }],
    ['empresaId fuera de rango', { empresaId: 2147483648 }],
    ['empresaId como objeto', { empresaId: { id: 1 } }],
    ['sub en texto', { sub: 'dueno', empresaId: 1 }],
    ['sub ausente', { sub: undefined, empresaId: 1 }],
    ['sub fuera de rango', { sub: 2147483648, empresaId: 1 }],
  ])(
    'un token con claims inválidos (%s) responde el 401 genérico',
    async function (_caso, cambios) {
      const carga: Record<string, unknown> = { sub: idDuenoA, nombre: 'Dueño', ...cambios };
      if (carga.sub === undefined) {
        delete carga.sub;
      }

      await esperarSesionInvalida(await jwt.signAsync(carga));
    },
  );

  it('los tokens válidos de cada empresa siguen funcionando y el subdominio debe coincidir', async function () {
    const tokenA = await entrar(TELEFONO_DUENO_A, CONTRASENA_DUENO_A);
    const tokenB = await entrar(
      semilla.usuarios.encargada.telefono,
      CONTRASENA_EMPRESA_B,
      HOST_EMPRESA_B,
    );

    await consultar(tokenA).set('Host', hostDeEmpresa('principal')).expect(200);
    await consultar(tokenB).set('Host', HOST_EMPRESA_B).expect(200);
    await consultar(tokenB, '/api/seguridad/perfil').expect(200);
    await consultar(tokenB).set('Host', hostDeEmpresa('principal')).expect(401);
    await consultar(tokenA).set('Host', HOST_EMPRESA_B).expect(401);
  });

  it('un token cuya empresa no coincide con la del usuario se rechaza', async function () {
    const usuarioB = await prisma.usuario.findUniqueOrThrow({
      where: { id: semilla.usuarios.encargada.id },
    });
    const conEmpresaAjena = await jwt.signAsync({
      sub: usuarioB.id,
      nombre: usuarioB.nombre,
      empresaId: EMPRESA_INICIAL_ID,
    });
    const conEmpresaInexistente = await jwt.signAsync({
      sub: idDuenoA,
      nombre: 'Dueño',
      empresaId: 2147483647,
    });

    await consultar(conEmpresaAjena).expect(401);
    await consultar(conEmpresaInexistente).expect(401);
  });

  it('un token vencido se rechaza aunque tenga empresa', async function () {
    const usuario = await prisma.usuario.findUniqueOrThrow({ where: { id: idDuenoA } });
    const vencido = await jwt.signAsync(
      { sub: usuario.id, nombre: usuario.nombre, empresaId: EMPRESA_INICIAL_ID },
      { expiresIn: -60 },
    );

    await consultar(vencido).expect(401);
  });

  it('la empresa del contexto no se toma de encabezados, consulta ni cuerpo enviados por el cliente', async function () {
    const tokenA = await entrar(TELEFONO_DUENO_A, CONTRASENA_DUENO_A);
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
      .set('Host', hostDeToken(tokenA))
      .send({ empresaId: semilla.empresaId, usuarioId: semilla.usuarios.dueno.id })
      .expect(201);

    expect(porEncabezado.body).toEqual(esperado);
    expect(porConsulta.body).toEqual(esperado);
    expect(porCuerpo.body).toEqual(esperado);
  });

  it('las peticiones simultáneas de dos empresas no mezclan su contexto', async function () {
    const tokenA = await entrar(TELEFONO_DUENO_A, CONTRASENA_DUENO_A);
    const tokenB = await entrar(
      semilla.usuarios.dueno.telefono,
      CONTRASENA_EMPRESA_B,
      HOST_EMPRESA_B,
    );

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

  it('una ruta pública tiene contexto propio sin empresa, aunque se envíe un token', async function () {
    const tokenA = await entrar(TELEFONO_DUENO_A, CONTRASENA_DUENO_A);

    expect((await consultar(tokenA, `${RUTA}/publica`).expect(200)).body).toEqual({
      contexto: {},
      usuario: null,
    });
  });
});
