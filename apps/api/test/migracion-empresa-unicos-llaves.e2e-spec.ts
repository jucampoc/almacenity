import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import type { PoolClient } from 'pg';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import {
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import {
  type Cadena,
  crearCadena,
  enTransaccionSqlRevertida,
  insertar,
  intentar,
} from './aislamiento/sql-revertido';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const TABLAS_NEGOCIO = [
  'clientes',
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

const UNICOS_POR_EMPRESA: Record<string, string> = {
  categorias_nombre_key: 'categorias USING btree (empresa_id, nombre)',
  categorias_nombre_minusculas_key: 'categorias USING btree (empresa_id, lower(nombre))',
  cuartos_nombre_key: 'cuartos USING btree (empresa_id, nombre)',
  ubicaciones_cuarto_caja_key: 'ubicaciones USING btree (empresa_id, cuarto, caja)',
  productos_codigo_key: 'productos USING btree (empresa_id, codigo)',
  variantes_codigo_key: 'variantes USING btree (empresa_id, codigo)',
};

const UNICOS_DE_CREDENCIALES: Record<string, string> = {
  usuarios_telefono_key: 'usuarios USING btree (empresa_id, telefono)',
  usuarios_correo_key: 'usuarios USING btree (empresa_id, correo)',
};

const INDICES_ANTERIORES = [
  'CREATE UNIQUE INDEX "categorias_nombre_key" ON "categorias"("nombre")',
  'CREATE UNIQUE INDEX "categorias_nombre_minusculas_key" ON "categorias" (lower("nombre"))',
  'CREATE UNIQUE INDEX "cuartos_nombre_key" ON "cuartos"("nombre")',
  'CREATE UNIQUE INDEX "ubicaciones_cuarto_caja_key" ON "ubicaciones"("cuarto", "caja")',
  'CREATE UNIQUE INDEX "productos_codigo_key" ON "productos"("codigo")',
  'CREATE UNIQUE INDEX "variantes_codigo_key" ON "variantes"("codigo")',
  'CREATE UNIQUE INDEX "pagos_id_factura_id_key" ON "pagos"("id", "factura_id")',
  'CREATE UNIQUE INDEX "excepciones_pago_pago_id_factura_id_key" ON "excepciones_pago"("pago_id", "factura_id")',
  'CREATE UNIQUE INDEX "excepciones_pago_id_pago_id_key" ON "excepciones_pago"("id", "pago_id")',
  'CREATE UNIQUE INDEX "excepciones_pago_eventos_id_excepcion_id_key" ON "excepciones_pago_eventos"("id", "excepcion_id")',
  'CREATE UNIQUE INDEX "reembolsos_pago_excepcion_id_pago_id_key" ON "reembolsos_pago"("excepcion_id", "pago_id")',
  'CREATE UNIQUE INDEX "reembolsos_pago_evento_id_excepcion_id_key" ON "reembolsos_pago"("evento_id", "excepcion_id")',
];

const LLAVE_EN_CASCADA = 'ubicaciones_cuarto_fkey';

interface Llave {
  nombre: string;
  hija: string;
  padre: string;
  columnas: string[];
  referencias: string[];
  borrado: string;
  actualizacion: string;
  validada: boolean;
}

interface Huella {
  filas: number;
  huella: string;
}

function sqlMigracion(): string {
  return readFileSync(
    join(
      __dirname,
      '..',
      'prisma',
      'migrations',
      '20261201120000_empresa_unicos_llaves',
      'migration.sql',
    ),
    'utf8',
  );
}

function sentencias(sql: string): string[] {
  return sql
    .split(';')
    .map(function (sentencia) {
      return sentencia
        .split('\n')
        .filter(function (linea) {
          return !linea.trim().startsWith('--');
        })
        .join('\n')
        .trim();
    })
    .filter(function (sentencia) {
      return sentencia.length > 0;
    });
}

function llavesNuevas(): string[] {
  return sentencias(sqlMigracion()).filter(function (sentencia) {
    return /^ALTER TABLE "\w+" ADD CONSTRAINT "\w+" FOREIGN KEY/.test(sentencia);
  });
}

const LLAVES_POSTERIORES_A_LA_MIGRACION = [
  { tabla: 'clientes_estado_historial', nombre: 'clientes_estado_historial_cliente_id_fkey' },
  { tabla: 'reclamos_perfil_cliente', nombre: 'reclamos_perfil_cliente_cliente_id_fkey' },
  { tabla: 'codigos_resultado_compra', nombre: 'codigos_resultado_compra_pedido_id_fkey' },
  { tabla: 'codigos_verificacion_cuenta', nombre: 'codigos_verificacion_cuenta_cliente_id_fkey' },
  { tabla: 'autorizaciones_promociones', nombre: 'autorizaciones_promociones_cliente_id_fkey' },
  { tabla: 'rechazos_telefono_cliente', nombre: 'rechazos_telefono_cliente_cliente_id_fkey' },
  { tabla: 'evidencias_reclamo_perfil', nombre: 'evidencias_reclamo_perfil_cliente_id_fkey' },
  {
    tabla: 'solicitudes_separacion_perfil',
    nombre: 'solicitudes_separacion_perfil_cliente_id_fkey',
  },
  { tabla: 'cambios_correo_contacto', nombre: 'cambios_correo_contacto_cliente_id_fkey' },
  {
    tabla: 'migraciones_cuentas_detalle',
    nombre: 'migraciones_cuentas_detalle_cliente_id_fkey',
  },
];

async function restaurarEstadoAnterior(cliente: PoolClient): Promise<void> {
  const migracion = sentencias(sqlMigracion());
  for (const { tabla, nombre } of LLAVES_POSTERIORES_A_LA_MIGRACION) {
    await cliente.query(`ALTER TABLE "${tabla}" DROP CONSTRAINT "${nombre}"`);
  }
  for (const llave of llavesNuevas()) {
    const [, tabla, nombre] = /^ALTER TABLE "(\w+)" ADD CONSTRAINT "(\w+)"/.exec(llave) ?? [];
    await cliente.query(`ALTER TABLE "${tabla}" DROP CONSTRAINT "${nombre}"`);
  }
  for (const sentencia of migracion) {
    const indice = /^CREATE UNIQUE INDEX "(\w+)"/.exec(sentencia);
    if (indice) {
      await cliente.query(`DROP INDEX "${indice[1]}"`);
    }
  }
  for (const sentencia of INDICES_ANTERIORES) {
    await cliente.query(sentencia);
  }
  for (const llave of llavesNuevas()) {
    await cliente.query(
      llave.replaceAll('"empresa_id", ', '').replace('ON UPDATE RESTRICT', 'ON UPDATE CASCADE'),
    );
  }
}

async function aplicarMigracion(cliente: PoolClient): Promise<void> {
  for (const sentencia of sentencias(sqlMigracion())) {
    await cliente.query(sentencia);
  }
}

async function huellas(cliente: PoolClient): Promise<Record<string, Huella>> {
  const resultado: Record<string, Huella> = {};
  for (const tabla of TABLAS_NEGOCIO) {
    const { rows } = await cliente.query<Huella>(
      `SELECT count(*)::int AS "filas",
              md5(coalesce(string_agg(to_jsonb(t)::text, '|' ORDER BY t."id"), '')) AS "huella"
       FROM "${tabla}" t`,
    );
    resultado[tabla] = rows[0];
  }
  return resultado;
}

async function llavesEntreTablasDeNegocio(cliente: PoolClient): Promise<Llave[]> {
  const { rows } = await cliente.query<Llave>(
    `SELECT c."conname" AS "nombre", c."conrelid"::regclass::text AS "hija",
            c."confrelid"::regclass::text AS "padre",
            ARRAY(SELECT a."attname"::text FROM unnest(c."conkey") WITH ORDINALITY k(n, o)
                  JOIN pg_attribute a ON a."attrelid" = c."conrelid" AND a."attnum" = k.n ORDER BY k.o) AS "columnas",
            ARRAY(SELECT a."attname"::text FROM unnest(c."confkey") WITH ORDINALITY k(n, o)
                  JOIN pg_attribute a ON a."attrelid" = c."confrelid" AND a."attnum" = k.n ORDER BY k.o) AS "referencias",
            c."confdeltype"::text AS "borrado", c."confupdtype"::text AS "actualizacion",
            c."convalidated" AS "validada"
     FROM pg_constraint c
     WHERE c."contype" = 'f' AND c."conrelid"::regclass::text = ANY ($1::text[])
       AND c."confrelid"::regclass::text = ANY ($1::text[])
     ORDER BY c."conname"::text COLLATE "C"`,
    [TABLAS_NEGOCIO],
  );
  return rows;
}

async function completarTablas(cliente: PoolClient, cadena: Cadena): Promise<void> {
  const usuario = cadena.pedido.creado_por;
  const ahora = new Date();
  await insertar(cliente, 'producto_fotos', {
    empresa_id: cadena.empresaId,
    producto_id: cadena.producto.id,
    variante_id: cadena.variante.id,
    url: '/api/archivos/productos/migracion.webp',
    url_miniatura: '/api/archivos/productos/migracion-miniatura.webp',
  });
  await insertar(cliente, 'precios', {
    empresa_id: cadena.empresaId,
    producto_id: cadena.producto.id,
    precio: 10000,
    vigente_desde: ahora,
    usuario_id: usuario,
  });
  await insertar(cliente, 'movimientos_inventario', {
    empresa_id: cadena.empresaId,
    variante_id: cadena.variante.id,
    pedido_id: cadena.pedido.id,
    usuario_id: usuario,
    tipo: 'entrada',
    cantidad: 1,
    stock_resultante: 1,
  });
  await insertar(cliente, 'factura_cuotas', {
    empresa_id: cadena.empresaId,
    factura_id: cadena.factura.id,
    numero: 1,
    fecha: ahora,
    vencimiento: new Date(ahora.getTime() + 86400000),
    monto: 10000,
  });
  const evento = await insertar(cliente, 'excepciones_pago_eventos', {
    empresa_id: cadena.empresaId,
    excepcion_id: cadena.excepcion.id,
    tipo: 'devuelta',
    registrado_por: usuario,
    entregado_por: usuario,
    nota: 'Devuelto al cliente',
    fecha_hecho: ahora,
    clave_idempotencia: randomUUID(),
  });
  await insertar(cliente, 'reembolsos_pago', {
    empresa_id: cadena.empresaId,
    pago_id: cadena.pago.id,
    excepcion_id: cadena.excepcion.id,
    evento_id: evento.id,
    monto: 5000,
    medio_salida: 'efectivo',
    entregado_por: usuario,
    registrado_por: usuario,
    fecha_devolucion: ahora,
  });
  await insertar(cliente, 'devolucion_fotos', {
    empresa_id: cadena.empresaId,
    devolucion_id: cadena.devolucion.id,
    url: '/api/archivos/devoluciones/migracion.webp',
  });
}

describe('Migración de unicidades y llaves foráneas por empresa (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let usuarioA: number;

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    await app.init();
    prisma = clientePropietario();
    semilla = await sembrarEmpresaB(prisma);
    usuarioA = (
      await prisma.usuario.findFirstOrThrow({
        where: { empresaId: EMPRESA_INICIAL_ID, rolAsignado: { rolOrigen: 'encargada' } },
        orderBy: { id: 'asc' },
      })
    ).id;
  });

  afterAll(async function () {
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  it('la migración solo cambia restricciones e índices, sin tocar filas ni dejar llaves sin validar', function () {
    const sql = sqlMigracion();
    const instrucciones = sentencias(sql);

    expect(sql).not.toMatch(/\b(UPDATE|DELETE|TRUNCATE|INSERT)\b(?! RESTRICT| CASCADE)/i);
    expect(sql).not.toMatch(/NOT VALID|DROP TABLE|DROP COLUMN/i);
    for (const instruccion of instrucciones) {
      expect(instruccion).toMatch(
        /^(ALTER TABLE "\w+" (DROP|ADD) CONSTRAINT|DROP INDEX|CREATE UNIQUE INDEX)/,
      );
    }
    expect(llavesNuevas()).toHaveLength(24);
  });

  it('los códigos, nombres y cajas son únicos por empresa; teléfono y correo también desde la fase 6b', async function () {
    const nombres = [...Object.keys(UNICOS_POR_EMPRESA), ...Object.keys(UNICOS_DE_CREDENCIALES)];
    const indices = await prisma.$queryRawUnsafe<{ indice: string; definicion: string }[]>(
      `SELECT "indexname" AS "indice", "indexdef" AS "definicion" FROM pg_indexes
       WHERE "schemaname" = 'public' AND "indexname" = ANY ($1::text[])`,
      nombres,
    );
    const definiciones: Record<string, string> = {};
    for (const fila of indices) {
      definiciones[fila.indice] = fila.definicion;
    }

    for (const [indice, definicion] of Object.entries({
      ...UNICOS_POR_EMPRESA,
      ...UNICOS_DE_CREDENCIALES,
    })) {
      expect(definiciones[indice]).toBe(`CREATE UNIQUE INDEX ${indice} ON public.${definicion}`);
    }
  });

  it('las 24 llaves entre tablas de negocio son compuestas con empresa_id, validadas y con las acciones esperadas', async function () {
    let llaves: Llave[] = [];
    await enTransaccionSqlRevertida(async function (cliente) {
      llaves = await llavesEntreTablasDeNegocio(cliente);
    });

    expect(llaves).toHaveLength(24);
    for (const llave of llaves) {
      expect(llave.columnas[0]).toBe('empresa_id');
      expect(llave.referencias[0]).toBe('empresa_id');
      expect(llave.columnas).toHaveLength(llave.referencias.length);
      expect(llave.validada).toBe(true);
      expect(llave.borrado).toBe('r');
      expect(llave.actualizacion).toBe(llave.nombre === LLAVE_EN_CASCADA ? 'c' : 'r');
    }
    expect(
      llaves.find(function (llave) {
        return llave.nombre === LLAVE_EN_CASCADA;
      }),
    ).toMatchObject({
      hija: 'ubicaciones',
      padre: 'cuartos',
      columnas: ['empresa_id', 'cuarto'],
      referencias: ['empresa_id', 'nombre'],
    });
  });

  it('no cambia las llaves hacia usuarios, que corresponden a las fases 6c, 6d y 16', function () {
    expect(sqlMigracion()).not.toMatch(
      /"usuarios"|usuario_id|_por"|distribuidor_id|empacador_id|custodio/,
    );
  });

  it('al aplicarse sobre filas existentes de la empresa 1 las valida sin cambiar sus datos, también en tablas inmutables', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      const cadena = await crearCadena(cliente, EMPRESA_INICIAL_ID, usuarioA, 'Migración');
      await completarTablas(cliente, cadena);
      await restaurarEstadoAnterior(cliente);
      const antes = await huellas(cliente);
      for (const tabla of TABLAS_NEGOCIO) {
        expect(antes[tabla].filas).toBeGreaterThan(0);
      }

      await aplicarMigracion(cliente);

      expect(await huellas(cliente)).toEqual(antes);
      const llaves = await llavesEntreTablasDeNegocio(cliente);
      expect(llaves).toHaveLength(24);
      expect(
        llaves.every(function (llave) {
          return llave.validada && llave.columnas[0] === 'empresa_id';
        }),
      ).toBe(true);
    });
  });

  it('falla sin cambiar nada si una fila apunta a un registro padre de otra empresa', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      const cadenaA = await crearCadena(cliente, EMPRESA_INICIAL_ID, usuarioA, 'Origen');
      await restaurarEstadoAnterior(cliente);
      await insertar(cliente, 'productos', {
        empresa_id: semilla.empresaId,
        codigo: 'CRUZADO-1',
        nombre: 'Producto cruzado',
        categoria_id: cadenaA.categoria.id,
      });

      const error = await intentar(cliente, function () {
        return aplicarMigracion(cliente);
      });

      expect(error?.code).toBe('23503');
      expect(error?.constraint).toBe('productos_categoria_id_fkey');
      const { rows } = await cliente.query<{ definicion: string }>(
        `SELECT pg_get_constraintdef(c."oid") AS "definicion" FROM pg_constraint c
         WHERE c."conname" = 'productos_categoria_id_fkey'`,
      );
      expect(rows).toEqual([
        {
          definicion:
            'FOREIGN KEY (categoria_id) REFERENCES categorias(id) ON UPDATE CASCADE ON DELETE RESTRICT',
        },
      ]);
    });
  });
});
