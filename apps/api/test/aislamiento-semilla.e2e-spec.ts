import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import {
  HOST_EMPRESA_B,
  CONTRASENA_EMPRESA_B,
  EMPRESA_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';
import { CLASE_POR_ROL } from './../prisma/roles-predeterminados';

const TABLAS_CON_EMPRESA = [
  'usuarios',
  'usuario_permisos_historial',
  'suscripciones_push',
  'clientes',
  'clientes_estado_historial',
  'enlaces_cuenta',
  'sesiones_cuenta',
  'mfa_totp_cuenta',
  'mfa_passkeys_cuenta',
  'mfa_codigos_recuperacion_cuenta',
  'mfa_desafios_cuenta',
  'mfa_ingresos_cuenta',
  'vinculos_google_cuenta',
  'intentos_google_cuenta',
  'migraciones_cuentas',
  'migraciones_cuentas_detalle',
  'comprobaciones_migracion_cuentas',
  'correos_recuperacion_cuenta',
  'correos_recuperacion_historial',
  'solicitudes_invitacion',
  'direcciones_correo_empresa',
  'categorias',
  'cuartos',
  'ubicaciones',
  'productos',
  'variantes',
  'producto_fotos',
  'precios',
  'movimientos_inventario',
  'pedidos',
  'pedido_detalles',
  'facturas',
  'factura_cuotas',
  'pagos',
  'cuadres_efectivo',
  'excepciones_pago',
  'excepciones_pago_eventos',
  'reembolsos_pago',
  'devoluciones',
  'devolucion_fotos',
];
const TABLAS_SEMBRADAS_EN_B = [
  'usuarios',
  'direcciones_correo_empresa',
  'usuario_permisos_historial',
  'suscripciones_push',
  'clientes',
  'categorias',
  'cuartos',
  'ubicaciones',
  'productos',
  'variantes',
  'precios',
  'movimientos_inventario',
  'pedidos',
  'pedido_detalles',
  'facturas',
  'pagos',
];
const UNICOS_GLOBALES: { tabla: string; valor: string }[] = [
  { tabla: 'usuarios', valor: '{t}."telefono"' },
  { tabla: 'usuarios', valor: '{t}."correo"' },
  { tabla: 'productos', valor: '{t}."codigo"' },
  { tabla: 'variantes', valor: '{t}."codigo"' },
  { tabla: 'categorias', valor: 'lower({t}."nombre")' },
  { tabla: 'cuartos', valor: '{t}."nombre"' },
  { tabla: 'ubicaciones', valor: '({t}."cuarto", {t}."caja")' },
  { tabla: 'suscripciones_push', valor: '{t}."endpoint"' },
];

function expresion(valor: string, alias: string): string {
  return valor.replaceAll('{t}', alias);
}
const REFERENCIAS_A_USUARIOS: [string, string][] = [
  ['usuario_permisos_historial', 'usuario_id'],
  ['usuario_permisos_historial', 'realizado_por'],
  ['suscripciones_push', 'usuario_id'],
  ['clientes', 'usuario_id'],
  ['precios', 'usuario_id'],
  ['movimientos_inventario', 'usuario_id'],
  ['pedidos', 'distribuidor_id'],
  ['pedidos', 'empacador_id'],
  ['pedidos', 'creado_por'],
  ['pedidos', 'cancelado_por'],
  ['pedido_detalles', 'empacada_por'],
  ['pagos', 'recibido_por'],
  ['pagos', 'confirmado_por'],
  ['cuadres_efectivo', 'distribuidor_id'],
  ['cuadres_efectivo', 'recibido_por'],
  ['excepciones_pago', 'custodio_id'],
  ['excepciones_pago', 'abierta_por'],
  ['excepciones_pago', 'cerrada_por'],
  ['excepciones_pago_eventos', 'registrado_por'],
  ['excepciones_pago_eventos', 'entregado_por'],
  ['excepciones_pago_eventos', 'recibido_por'],
  ['excepciones_pago_eventos', 'custodio_resultante_id'],
  ['reembolsos_pago', 'entregado_por'],
  ['reembolsos_pago', 'registrado_por'],
  ['devoluciones', 'resuelto_por'],
];

interface Huella {
  filas: number;
  huella: string;
}

describe('Semilla de dos empresas para la suite de aislamiento (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let huellaInicialDeA: Record<string, Huella>;

  async function huellasDeA(): Promise<Record<string, Huella>> {
    const resultado: Record<string, Huella> = {};
    for (const tabla of TABLAS_CON_EMPRESA) {
      const [fila] = await prisma.$queryRawUnsafe<Huella[]>(
        `SELECT count(*)::int AS "filas",
                md5(coalesce(string_agg(to_jsonb(t)::text, '|' ORDER BY to_jsonb(t)::text), '')) AS "huella"
         FROM "${tabla}" t WHERE t."empresa_id" = 1`,
      );
      resultado[tabla] = fila;
    }
    return resultado;
  }

  async function filasDeB(tabla: string, empresaId: number): Promise<number> {
    const [fila] = await prisma.$queryRawUnsafe<{ n: number }[]>(
      `SELECT count(*)::int AS "n" FROM "${tabla}" WHERE "empresa_id" = $1`,
      empresaId,
    );
    return fila.n;
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    huellaInicialDeA = await huellasDeA();
    semilla = await sembrarEmpresaB(prisma);
  });

  afterAll(async function () {
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  it('crea la empresa B además de la empresa inicial', async function () {
    const empresas = await prisma.empresa.findMany({ orderBy: { id: 'asc' } });

    expect(empresas).toEqual([
      expect.objectContaining({ id: 1, identificador: 'principal' }),
      expect.objectContaining({ id: semilla.empresaId, ...EMPRESA_B }),
    ]);
  });

  it('siembra filas propias de B en las tablas de usuarios, catálogo, inventario, ventas y cobros', async function () {
    const vacias: string[] = [];
    for (const tabla of TABLAS_SEMBRADAS_EN_B) {
      if ((await filasDeB(tabla, semilla.empresaId)) === 0) {
        vacias.push(tabla);
      }
    }

    expect(vacias).toEqual([]);
  });

  it('no repite en B ningún valor que todavía tenga unicidad global', async function () {
    const colisiones: string[] = [];
    for (const { tabla, valor } of UNICOS_GLOBALES) {
      const [fila] = await prisma.$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS "n" FROM "${tabla}" b
         JOIN "${tabla}" a ON ${expresion(valor, 'a')} = ${expresion(valor, 'b')}
         WHERE b."empresa_id" = $1 AND a."empresa_id" <> $1`,
        semilla.empresaId,
      );
      if (fila.n > 0) {
        colisiones.push(`${tabla}: ${expresion(valor, 'valor')}`);
      }
    }

    expect(colisiones).toEqual([]);
  });

  it('las filas de B solo referencian usuarios de B', async function () {
    const cruzadas: string[] = [];
    for (const [tabla, columna] of REFERENCIAS_A_USUARIOS) {
      const [fila] = await prisma.$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS "n" FROM "${tabla}" t
         JOIN "usuarios" u ON u."id" = t."${columna}"
         WHERE t."empresa_id" = $1 AND u."empresa_id" <> $1`,
        semilla.empresaId,
      );
      if (fila.n > 0) {
        cruzadas.push(`${tabla}.${columna}`);
      }
    }

    expect(cruzadas).toEqual([]);
  });

  it('no cambia ninguna fila de la empresa inicial', async function () {
    expect(await huellasDeA()).toEqual(huellaInicialDeA);
  });

  it('los usuarios de B inician sesión con su contraseña de prueba', async function () {
    for (const usuario of Object.values(semilla.usuarios)) {
      const respuesta = await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', HOST_EMPRESA_B)
        .send({ telefono: usuario.telefono, contrasena: CONTRASENA_EMPRESA_B })
        .expect(200);
      expect((respuesta.body as RespuestaInicioSesion).usuario).toMatchObject({
        id: usuario.id,
        clase: CLASE_POR_ROL[usuario.rol],
      });
    }
  });

  it('la limpieza elimina todo lo de B y deja intacta la empresa inicial', async function () {
    await limpiarEmpresaB(prisma);

    expect(await prisma.empresa.findMany({ select: { id: true } })).toEqual([{ id: 1 }]);
    for (const tabla of TABLAS_CON_EMPRESA) {
      expect({ tabla, filas: await filasDeB(tabla, semilla.empresaId) }).toEqual({
        tabla,
        filas: 0,
      });
    }
    expect(await huellasDeA()).toEqual(huellaInicialDeA);
  });
});
