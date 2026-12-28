import { sesionCuentaE2e } from './sesion-cuenta-e2e';
import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { EnlacesTienda, PaginaCatalogo } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import {
  CONTRASENA_EMPRESA_B,
  EMPRESA_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { DOMINIO_E2E, HOST_CENTRAL_E2E, hostDeEmpresa } from './dominio-e2e';
import { clientePropietario } from './propietario';

const DOMINIO = DOMINIO_E2E;
const HOST_A = hostDeEmpresa('principal');
const HOST_B = hostDeEmpresa(EMPRESA_B.identificador);
const WHATSAPP_A = '573001110001';
const WHATSAPP_B = '573002220002';
const MENSAJE_EMPRESA_INEXISTENTE = 'La empresa no existe';
const MENSAJE_SESION_INVALIDA = 'La sesión no es válida o expiró';

describe('Empresa resuelta por el subdominio en rutas públicas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let tokenA: string;
  let tokenB: string;
  let whatsappOriginalA: string | null;
  const confiarProxyOriginal = process.env.CONFIAR_PROXY;

  function publica(ruta: string, host?: string) {
    const peticion = request(app.getHttpServer()).get(`/api${ruta}`);
    return host ? peticion.set('Host', host) : peticion;
  }

  function privada(ruta: string, token: string, host?: string) {
    const peticion = request(app.getHttpServer())
      .get(`/api${ruta}`)
      .set('Authorization', `Bearer ${token}`);
    return host ? peticion.set('Host', host) : peticion;
  }

  async function entrar(telefono: string, contrasena: string, host: string): Promise<string> {
    return sesionCuentaE2e(app, telefono);
  }

  function codigos(pagina: PaginaCatalogo): string[] {
    return pagina.productos.map(function (producto) {
      return producto.codigo;
    });
  }

  beforeAll(async function () {
    process.env.CONFIAR_PROXY = '0';
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    semilla = await sembrarEmpresaB(prisma);
    whatsappOriginalA = (
      await prisma.empresa.findUniqueOrThrow({ where: { id: EMPRESA_INICIAL_ID } })
    ).whatsapp;
    await prisma.empresa.update({
      where: { id: EMPRESA_INICIAL_ID },
      data: { whatsapp: WHATSAPP_A },
    });
    await prisma.empresa.update({
      where: { id: semilla.empresaId },
      data: { whatsapp: WHATSAPP_B },
    });
    tokenA = await entrar(
      process.env.SEMILLA_DUENO_TELEFONO as string,
      process.env.SEMILLA_DUENO_CONTRASENA as string,
      HOST_A,
    );
    tokenB = await entrar(semilla.usuarios.dueno.telefono, CONTRASENA_EMPRESA_B, HOST_B);
  });

  afterAll(async function () {
    await prisma.empresa.update({
      where: { id: EMPRESA_INICIAL_ID },
      data: { whatsapp: whatsappOriginalA },
    });
    await limpiarEmpresaB(prisma);
    await app.close();
    process.env.CONFIAR_PROXY = confiarProxyOriginal;
  });

  describe('dos subdominios', function () {
    it('reciben cada uno la configuración pública de su empresa', async function () {
      const a = await publica('/configuracion/publica', HOST_A).expect(200);
      const b = await publica('/configuracion/publica', HOST_B).expect(200);
      const empresaB = await prisma.empresa.findUniqueOrThrow({
        where: { id: semilla.empresaId },
      });

      expect(a.body).toEqual({
        whatsappBodega: WHATSAPP_A,
        comprasDisponibles: true,
        compraCentral: 'disponible',
      });
      expect(b.body).toEqual({
        whatsappBodega: WHATSAPP_B,
        comprasDisponibles: true,
        compraCentral: empresaB.codigoEmpresa === null ? 'no_disponible' : 'disponible',
      });
    });

    it('reciben cada uno el catálogo de su empresa, sin productos ni categorías de la otra', async function () {
      const a = (await publica('/catalogo/productos', HOST_A).expect(200)).body as PaginaCatalogo;
      const b = (await publica('/catalogo/productos', HOST_B).expect(200)).body as PaginaCatalogo;
      const categoriasB = (await publica('/catalogo/categorias', HOST_B).expect(200)).body as {
        id: number;
      }[];
      const categoriasA = (await publica('/catalogo/categorias', HOST_A).expect(200)).body as {
        id: number;
      }[];

      expect(codigos(b)).toEqual([semilla.productoCodigo]);
      expect(codigos(a)).not.toContain(semilla.productoCodigo);
      expect(codigos(a).length).toBeGreaterThan(0);
      expect(
        categoriasB.map(function (categoria) {
          return categoria.id;
        }),
      ).toEqual([semilla.categoriaId]);
      expect(
        categoriasA.some(function (categoria) {
          return categoria.id === semilla.categoriaId;
        }),
      ).toBe(false);
    });

    it('el detalle y las variantes de B solo se ven desde el subdominio de B', async function () {
      await publica(`/catalogo/productos/${semilla.productoId}`, HOST_B).expect(200);
      await publica(`/catalogo/productos/${semilla.productoId}`, HOST_A).expect(404);
      const desdeA = await publica(`/catalogo/variantes?ids=${semilla.varianteId}`, HOST_A).expect(
        200,
      );
      const desdeB = await publica(`/catalogo/variantes?ids=${semilla.varianteId}`, HOST_B).expect(
        200,
      );

      expect(desdeA.body).toEqual([]);
      expect(desdeB.body).toEqual([expect.objectContaining({ codigo: semilla.productoCodigo })]);
    });

    it('cada Administrador recibe solo los enlaces de su empresa', async function () {
      const a = (await privada('/inventario/enlaces-tienda', tokenA, HOST_CENTRAL_E2E).expect(200))
        .body as EnlacesTienda;
      const b = (await privada('/inventario/enlaces-tienda', tokenB, HOST_CENTRAL_E2E).expect(200))
        .body as EnlacesTienda;

      expect(a.tienda).toBe(`https://${HOST_A}`);
      expect(b).toEqual({
        subdominio: EMPRESA_B.identificador,
        tienda: `https://${HOST_B}`,
        categorias: [{ id: semilla.categoriaId, nombre: expect.any(String) as string }],
      });
      expect(
        a.categorias.some(function (categoria) {
          return categoria.id === semilla.categoriaId;
        }),
      ).toBe(false);
      await publica('/inventario/enlaces-tienda', HOST_A).expect(401);
    });

    it('sin subdominio, el desarrollo local usa la empresa configurada en EMPRESA_PUBLICA_LOCAL', async function () {
      const local = await publica('/configuracion/publica').expect(200);

      expect(local.body).toEqual({
        whatsappBodega: WHATSAPP_A,
        comprasDisponibles: true,
        compraCentral: 'disponible',
      });
    });
  });

  describe('subdominio que no corresponde a una empresa activa', function () {
    it.each([[`desconocida.${DOMINIO}`], [DOMINIO], [`otra.${HOST_A}`]])(
      '%s responde 404 en configuración y catálogo',
      async function (host) {
        for (const ruta of [
          '/configuracion/publica',
          '/catalogo/productos',
          '/catalogo/categorias',
        ]) {
          const respuesta = await publica(ruta, host).expect(404);
          expect((respuesta.body as { message: string }).message).toBe(MENSAJE_EMPRESA_INEXISTENTE);
        }
      },
    );

    it('una empresa inactiva responde 404 aunque su subdominio exista', async function () {
      await prisma.empresa.update({ where: { id: semilla.empresaId }, data: { activa: false } });
      try {
        await publica('/configuracion/publica', HOST_B).expect(404);
        await publica('/catalogo/productos', HOST_B).expect(404);
      } finally {
        await prisma.empresa.update({ where: { id: semilla.empresaId }, data: { activa: true } });
      }
    });
  });

  describe('el cliente no elige la empresa', function () {
    it('un empresaId en la consulta se rechaza en el catálogo y se ignora en la configuración', async function () {
      const catalogo = await publica(
        `/catalogo/productos?empresaId=${semilla.empresaId}`,
        HOST_A,
      ).expect(400);
      expect((catalogo.body as { message: string[] }).message).toContain(
        'La propiedad empresaId no está permitida',
      );
      const configuracion = await publica(
        `/configuracion/publica?empresaId=${semilla.empresaId}`,
        HOST_A,
      ).expect(200);
      expect(configuracion.body).toEqual({
        whatsappBodega: WHATSAPP_A,
        comprasDisponibles: true,
        compraCentral: 'disponible',
      });
    });

    it('un empresaId en el cuerpo no cambia la empresa', async function () {
      const respuesta = await publica('/configuracion/publica', HOST_A)
        .send({ empresaId: semilla.empresaId })
        .expect(200);

      expect(respuesta.body).toEqual({
        whatsappBodega: WHATSAPP_A,
        comprasDisponibles: true,
        compraCentral: 'disponible',
      });
    });

    it('encabezados del cliente, incluido X-Forwarded-Host sin proxy de confianza, no cambian la empresa', async function () {
      const respuesta = await publica('/catalogo/productos', HOST_A)
        .set('X-Forwarded-Host', HOST_B)
        .set('X-Empresa', EMPRESA_B.identificador)
        .set('X-Empresa-Id', String(semilla.empresaId))
        .expect(200);
      const configuracion = await publica('/configuracion/publica', HOST_A)
        .set('X-Forwarded-Host', HOST_B)
        .expect(200);

      expect(codigos(respuesta.body as PaginaCatalogo)).not.toContain(semilla.productoCodigo);
      expect(configuracion.body).toEqual({
        whatsappBodega: WHATSAPP_A,
        comprasDisponibles: true,
        compraCentral: 'disponible',
      });
    });
  });

  describe('rutas privadas', function () {
    it('un token de una empresa en el subdominio de otra responde 401', async function () {
      for (const [token, host] of [
        [tokenA, HOST_B],
        [tokenB, HOST_A],
        [tokenA, `desconocida.${DOMINIO}`],
      ] as const) {
        const respuesta = await privada('/seguridad/perfil', token, host).expect(401);
        expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SESION_INVALIDA);
      }
    });

    it('con varias empresas, cada token responde en su subdominio y sin subdominio responde 401 (15f)', async function () {
      await privada('/inventario/productos', tokenA, HOST_A).expect(200);
      await privada('/seguridad/perfil', tokenB, HOST_B).expect(200);
      await privada('/inventario/productos', tokenA).expect(401);
      await privada('/seguridad/perfil', tokenB).expect(401);
    });

    it('el subdominio nunca autoriza: sin token sigue respondiendo 401', async function () {
      await request(app.getHttpServer())
        .get('/api/seguridad/perfil')
        .set('Host', HOST_A)
        .expect(401);
    });
  });
});
