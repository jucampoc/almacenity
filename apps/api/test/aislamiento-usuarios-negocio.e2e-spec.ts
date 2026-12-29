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
  type CadenaConRecuperacion as Cadena,
  crearCadenaConRecuperacion as crearCadena,
  enTransaccionSqlRevertida,
  insertar,
  intentar,
  probarInsercion,
} from './aislamiento/sql-revertido';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const CODIGO_LLAVE_FORANEA = '23503';
const LLAVES_DE_AUTOR = [
  'usuario_permisos_historial_realizado_por_fkey',
  'rol_permisos_asignado_por_fkey',
  'roles_historial_realizado_por_fkey',
];
const LLAVES_DE_RELACION = [
  'usuario_permisos_historial_usuario_id_fkey',
  'suscripciones_push_usuario_id_fkey',
  'invitaciones_dueno_usuario_id_fkey',
  'avisos_suscripcion_empresa_id_usuario_id_fkey',
];

type Valor = number | null;

interface CasoUsuario {
  tabla: string;
  columna: string;
  opcional: boolean;
  sinReglas?: boolean;
  alBorrar?: 'CASCADE';
  fila: (cadena: Cadena, usuario: number, valor: Valor, caso: number) => Record<string, unknown>;
}

function pedido(cadena: Cadena, usuario: number, columnas: Record<string, Valor>, caso: number) {
  return {
    empresa_id: cadena.empresaId,
    numero: 900000 + caso,
    cliente_id: cadena.cliente.id,
    creado_por: usuario,
    ...columnas,
  };
}

function pago(cadena: Cadena, usuario: number, columnas: Record<string, Valor>) {
  return {
    empresa_id: cadena.empresaId,
    factura_id: cadena.factura.id,
    monto: 1000,
    medio: 'transferencia',
    recibido_por: usuario,
    ...columnas,
  };
}

function cuadre(cadena: Cadena, usuario: number, columnas: Record<string, Valor>) {
  return {
    empresa_id: cadena.empresaId,
    distribuidor_id: usuario,
    recibido_por: usuario,
    monto_esperado: 1000,
    monto_entregado: 1000,
    diferencia: 0,
    ...columnas,
  };
}

function excepcion(cadena: Cadena, usuario: number, columnas: Record<string, unknown>) {
  return {
    empresa_id: cadena.empresaId,
    pago_id: cadena.pagoLibre.id,
    factura_id: cadena.factura.id,
    custodia: 'banco',
    abierta_en: new Date(),
    abierta_por: usuario,
    ...columnas,
  };
}

function evento(cadena: Cadena, usuario: number, columnas: Record<string, unknown>) {
  return {
    empresa_id: cadena.empresaId,
    excepcion_id: cadena.excepcion.id,
    tipo: 'devuelta',
    registrado_por: usuario,
    entregado_por: usuario,
    nota: 'Devuelto al cliente',
    fecha_hecho: new Date(),
    clave_idempotencia: randomUUID(),
    ...columnas,
  };
}

function reembolso(cadena: Cadena, usuario: number, columnas: Record<string, Valor>) {
  return {
    empresa_id: cadena.empresaId,
    pago_id: cadena.pago.id,
    excepcion_id: cadena.excepcion.id,
    evento_id: cadena.evento.id,
    monto: 5000,
    medio_salida: 'efectivo',
    entregado_por: usuario,
    registrado_por: usuario,
    fecha_devolucion: new Date(),
    ...columnas,
  };
}

const CASOS: CasoUsuario[] = [
  {
    tabla: 'clientes',
    columna: 'usuario_id',
    opcional: true,
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        nombre: 'Cliente con cuenta',
        telefono: '3000000998',
        direccion: 'Calle 1',
      };
    },
  },
  {
    tabla: 'precios',
    columna: 'usuario_id',
    opcional: false,
    fila: function (cadena, _usuario, valor, caso) {
      return {
        empresa_id: cadena.empresaId,
        producto_id: cadena.producto.id,
        precio: 1000,
        vigente_desde: new Date(Date.UTC(2030, 0, 1, 0, 0, caso)),
        usuario_id: valor,
      };
    },
  },
  {
    tabla: 'movimientos_inventario',
    columna: 'usuario_id',
    opcional: false,
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        variante_id: cadena.variante.id,
        usuario_id: valor,
        tipo: 'entrada',
        cantidad: 1,
        stock_resultante: 1,
      };
    },
  },
  {
    tabla: 'pedidos',
    columna: 'distribuidor_id',
    opcional: true,
    fila: function (cadena, usuario, valor, caso) {
      return pedido(cadena, usuario, { distribuidor_id: valor }, caso);
    },
  },
  {
    tabla: 'pedidos',
    columna: 'empacador_id',
    opcional: true,
    fila: function (cadena, usuario, valor, caso) {
      return pedido(cadena, usuario, { empacador_id: valor }, caso);
    },
  },
  {
    tabla: 'pedidos',
    columna: 'creado_por',
    opcional: false,
    fila: function (cadena, usuario, valor, caso) {
      return pedido(cadena, usuario, { creado_por: valor }, caso);
    },
  },
  {
    tabla: 'pedidos',
    columna: 'cancelado_por',
    opcional: true,
    fila: function (cadena, usuario, valor, caso) {
      return pedido(cadena, usuario, { cancelado_por: valor }, caso);
    },
  },
  {
    tabla: 'pedido_detalles',
    columna: 'empacada_por',
    opcional: true,
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        pedido_id: cadena.pedidoLibre.id,
        variante_id: cadena.variante.id,
        cantidad: 1,
        precio_unitario: 1000,
        costo_unitario: 500,
        empacada: valor !== null,
        empacada_por: valor,
        fecha_empacada: valor === null ? null : new Date(),
      };
    },
  },
  {
    tabla: 'pagos',
    columna: 'recibido_por',
    opcional: false,
    fila: function (cadena, usuario, valor) {
      return pago(cadena, usuario, { recibido_por: valor });
    },
  },
  {
    tabla: 'pagos',
    columna: 'confirmado_por',
    opcional: true,
    fila: function (cadena, usuario, valor) {
      return pago(cadena, usuario, { confirmado_por: valor });
    },
  },
  {
    tabla: 'cuadres_efectivo',
    columna: 'distribuidor_id',
    opcional: false,
    fila: function (cadena, usuario, valor) {
      return cuadre(cadena, usuario, { distribuidor_id: valor });
    },
  },
  {
    tabla: 'cuadres_efectivo',
    columna: 'recibido_por',
    opcional: false,
    fila: function (cadena, usuario, valor) {
      return cuadre(cadena, usuario, { recibido_por: valor });
    },
  },
  {
    tabla: 'excepciones_pago',
    columna: 'custodio_id',
    opcional: true,
    fila: function (cadena, usuario, valor) {
      return excepcion(cadena, usuario, {
        custodia: valor === null ? 'banco' : 'persona',
        custodio_id: valor,
      });
    },
  },
  {
    tabla: 'excepciones_pago',
    columna: 'abierta_por',
    opcional: true,
    fila: function (cadena, usuario, valor) {
      return excepcion(cadena, usuario, { abierta_por: valor, carga_inicial: valor === null });
    },
  },
  {
    tabla: 'excepciones_pago',
    columna: 'cerrada_por',
    opcional: true,
    fila: function (cadena, usuario, valor) {
      if (valor === null) {
        return excepcion(cadena, usuario, {});
      }
      return excepcion(cadena, usuario, {
        estado: 'cerrada',
        resultado: 'devuelta',
        cerrada_en: new Date(),
        cerrada_por: valor,
      });
    },
  },
  {
    tabla: 'excepciones_pago_eventos',
    columna: 'registrado_por',
    opcional: true,
    fila: function (cadena, usuario, valor) {
      if (valor === null) {
        return evento(cadena, usuario, {
          tipo: 'abierta',
          registrado_por: null,
          entregado_por: null,
          nota: null,
          clave_idempotencia: null,
        });
      }
      return evento(cadena, usuario, { registrado_por: valor });
    },
  },
  {
    tabla: 'excepciones_pago_eventos',
    columna: 'entregado_por',
    opcional: true,
    fila: function (cadena, usuario, valor) {
      return evento(cadena, usuario, {
        tipo: valor === null ? 'registrado_por_error' : 'devuelta',
        entregado_por: valor,
      });
    },
  },
  {
    tabla: 'excepciones_pago_eventos',
    columna: 'recibido_por',
    opcional: true,
    fila: function (cadena, usuario, valor) {
      return evento(cadena, usuario, { recibido_por: valor });
    },
  },
  {
    tabla: 'excepciones_pago_eventos',
    columna: 'custodio_resultante_id',
    opcional: true,
    fila: function (cadena, usuario, valor) {
      return evento(cadena, usuario, {
        custodia_resultante: valor === null ? null : 'persona',
        custodio_resultante_id: valor,
      });
    },
  },
  {
    tabla: 'reembolsos_pago',
    columna: 'entregado_por',
    opcional: false,
    fila: function (cadena, usuario, valor) {
      return reembolso(cadena, usuario, { entregado_por: valor });
    },
  },
  {
    tabla: 'reembolsos_pago',
    columna: 'registrado_por',
    opcional: false,
    fila: function (cadena, usuario, valor) {
      return reembolso(cadena, usuario, { registrado_por: valor });
    },
  },
  {
    tabla: 'devoluciones',
    columna: 'resuelto_por',
    opcional: true,
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        pedido_detalle_id: cadena.detalle.id,
        cantidad: 1,
        motivo: 'Llegó dañado',
        resuelto_por: valor,
      };
    },
  },
];

const CREACION_ENLACE = new Date('2027-01-01T00:00:00.000Z');

const CASOS_POSTERIORES: CasoUsuario[] = [
  {
    tabla: 'clientes_estado_historial',
    columna: 'realizado_por',
    opcional: false,
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        cliente_id: cadena.cliente.id,
        accion: 'desactivado',
        realizado_por: valor,
      };
    },
  },
  {
    tabla: 'enlaces_cuenta',
    columna: 'usuario_id',
    opcional: false,
    fila: function (cadena, _usuario, valor, numero) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        proposito: 'invitacion_empleado',
        correo: 'enlace@prueba.co',
        token_hash: String(numero).padStart(64, 'a'),
        creado_en: CREACION_ENLACE,
        vence_en: new Date(CREACION_ENLACE.getTime() + 72 * 60 * 60_000),
      };
    },
  },
  {
    tabla: 'sesiones_cuenta',
    columna: 'usuario_id',
    opcional: false,
    fila: function (cadena, _usuario, valor, numero) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        identificador_hash: String(numero).padStart(64, 'b'),
        version_credencial: 1,
        creada_en: CREACION_ENLACE,
        ultima_actividad_en: CREACION_ENLACE,
        vence_en: new Date(CREACION_ENLACE.getTime() + 12 * 60 * 60_000),
      };
    },
  },
  {
    tabla: 'mfa_totp_cuenta',
    columna: 'usuario_id',
    opcional: false,
    alBorrar: 'CASCADE',
    fila: function (cadena, _usuario, valor) {
      return { empresa_id: cadena.empresaId, usuario_id: valor, secreto_cifrado: 'cifrado' };
    },
  },
  {
    tabla: 'mfa_passkeys_cuenta',
    columna: 'usuario_id',
    opcional: false,
    alBorrar: 'CASCADE',
    fila: function (cadena, _usuario, valor, numero) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        credencial_id: `credencial-${numero}`,
        clave_publica: Buffer.from('clave'),
      };
    },
  },
  {
    tabla: 'mfa_codigos_recuperacion_cuenta',
    columna: 'usuario_id',
    opcional: false,
    alBorrar: 'CASCADE',
    fila: function (cadena, _usuario, valor, numero) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        codigo_hash: String(numero).padStart(64, 'c'),
      };
    },
  },
  {
    tabla: 'mfa_desafios_cuenta',
    columna: 'usuario_id',
    opcional: false,
    alBorrar: 'CASCADE',
    fila: function (cadena, _usuario, valor, numero) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        tipo: 'autenticacion',
        desafio_hash: String(numero).padStart(64, 'd'),
        version_credencial: 1,
        creado_en: CREACION_ENLACE,
        vence_en: new Date(CREACION_ENLACE.getTime() + 5 * 60_000),
      };
    },
  },
  {
    tabla: 'mfa_ingresos_cuenta',
    columna: 'usuario_id',
    opcional: false,
    alBorrar: 'CASCADE',
    fila: function (cadena, _usuario, valor, numero) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        identificador_hash: String(numero).padStart(64, 'e'),
        metodo: 'heredado',
        version_credencial: 1,
        creado_en: CREACION_ENLACE,
        vence_en: new Date(CREACION_ENLACE.getTime() + 10 * 60_000),
      };
    },
  },
  {
    tabla: 'aceptaciones_cuenta',
    columna: 'usuario_id',
    opcional: false,
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        finalidad: 'terminos',
        version: 'version-de-prueba',
      };
    },
  },
  {
    tabla: 'codigos_verificacion_cuenta',
    columna: 'usuario_id',
    opcional: false,
    alBorrar: 'CASCADE',
    fila: function (cadena, _usuario, valor, numero) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        proposito: 'registro_cliente',
        codigo_hash: String(numero).padStart(64, 'a'),
        creado_en: CREACION_ENLACE,
        vence_en: new Date(CREACION_ENLACE.getTime() + 10 * 60_000),
      };
    },
  },
  {
    tabla: 'codigos_resultado_compra',
    columna: 'usuario_id',
    opcional: false,
    alBorrar: 'CASCADE',
    fila: function (cadena, _usuario, valor, numero) {
      return {
        empresa_id: cadena.empresaId,
        pedido_id: cadena.pedido.id,
        usuario_id: valor,
        codigo_hash: String(numero).padStart(64, 'b'),
        creado_en: CREACION_ENLACE,
        vence_en: new Date(CREACION_ENLACE.getTime() + 10 * 60_000),
      };
    },
  },
  {
    tabla: 'autorizaciones_promociones',
    columna: 'usuario_id',
    opcional: false,
    alBorrar: 'CASCADE',
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        cliente_id: cadena.cliente.id,
        canal: 'correo',
        version: 'version-de-prueba',
      };
    },
  },
  {
    tabla: 'reclamos_perfil_cliente',
    columna: 'usuario_id',
    opcional: false,
    alBorrar: 'CASCADE',
    fila: function (cadena, _usuario, valor, numero) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        cliente_id: null,
        telefono_declarado: String(3000000000 + numero),
        motivo: 'sin_coincidencia',
        origen: 'compra',
      };
    },
  },
  {
    tabla: 'rechazos_telefono_cliente',
    columna: 'realizado_por',
    opcional: true,
    alBorrar: 'CASCADE',
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        operacion: 'alta',
        realizado_por: valor,
      };
    },
  },
  {
    tabla: 'solicitudes_separacion_perfil',
    columna: 'usuario_id',
    opcional: false,
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        cliente_id: cadena.cliente.id,
      };
    },
  },
  {
    tabla: 'cambios_correo_contacto',
    columna: 'cambiado_por',
    opcional: true,
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        cliente_id: cadena.cliente.id,
        autor: valor === null ? 'desconocido' : 'personal',
        cambiado_por: valor,
        durante_reclamo: false,
      };
    },
  },
  {
    tabla: 'vinculos_google_cuenta',
    columna: 'usuario_id',
    opcional: false,
    alBorrar: 'CASCADE',
    fila: function (cadena, _usuario, valor, numero) {
      return { empresa_id: cadena.empresaId, usuario_id: valor, sujeto: `sujeto-${numero}` };
    },
  },
  {
    tabla: 'intentos_google_cuenta',
    columna: 'usuario_id',
    opcional: false,
    alBorrar: 'CASCADE',
    fila: function (cadena, _usuario, valor, numero) {
      return {
        empresa_id: cadena.empresaId,
        proposito: 'vinculo',
        estado_hash: String(numero).padStart(64, 'a'),
        navegador_hash: String(numero).padStart(64, 'b'),
        usuario_id: valor,
        version_credencial: 1,
        creado_en: CREACION_ENLACE,
        vence_en: new Date(CREACION_ENLACE.getTime() + 10 * 60_000),
      };
    },
  },
  {
    tabla: 'correos_recuperacion_cuenta',
    columna: 'usuario_id',
    opcional: false,
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        correo: 'llave@recuperacion.prueba',
      };
    },
  },
  {
    tabla: 'correos_recuperacion_historial',
    columna: 'usuario_id',
    opcional: false,
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        correo_id: cadena.correoRecuperacion.id,
        accion: 'solicitado',
      };
    },
  },
  {
    tabla: 'direcciones_correo_empresa',
    columna: 'usuario_id',
    opcional: false,
    alBorrar: 'CASCADE',
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        correo: 'llave@direccion.prueba',
        uso: 'recuperacion',
      };
    },
  },
  {
    tabla: 'solicitudes_invitacion',
    columna: 'usuario_id',
    opcional: true,
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        alcance: 'tienda',
        nombre: 'Solicitud de prueba',
        correo_enmascarado: 'l***@llave.prueba',
        vence_en: new Date(Date.now() + 60_000),
        usuario_id: valor,
      };
    },
  },
  {
    tabla: 'solicitudes_invitacion',
    columna: 'solicitada_por',
    opcional: true,
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        alcance: 'tienda',
        nombre: 'Solicitud de prueba',
        correo_enmascarado: 'l***@llave.prueba',
        vence_en: new Date(Date.now() + 60_000),
        solicitada_por: valor,
      };
    },
  },
  {
    tabla: 'solicitudes_invitacion',
    columna: 'anulada_por',
    opcional: true,
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        alcance: 'tienda',
        nombre: 'Solicitud de prueba',
        correo_enmascarado: 'l***@llave.prueba',
        vence_en: new Date(Date.now() + 60_000),
        anulada_por: valor,
        anulada_en: valor === null ? null : new Date(),
      };
    },
  },
];

const CASOS_CON_REGLAS: CasoUsuario[] = [
  {
    tabla: 'recuperaciones_cuenta',
    columna: 'usuario_id',
    opcional: false,
    sinReglas: true,
    fila: function (cadena, _usuario, valor) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        correo_id: cadena.correoRecuperacion.id,
        version_credencial: 1,
      };
    },
  },
  {
    tabla: 'cambios_subdominio_empresa',
    columna: 'usuario_id',
    opcional: false,
    fila: function (cadena, _usuario, valor, numero) {
      return {
        empresa_id: cadena.empresaId,
        usuario_id: valor,
        anterior: `anterior-${numero}`,
        nuevo: `nuevo-${numero}`,
      };
    },
  },
];

const TODOS_LOS_CASOS = [...CASOS, ...CASOS_POSTERIORES, ...CASOS_CON_REGLAS];

function nombreLlave(caso: CasoUsuario): string {
  return `${caso.tabla}_${caso.columna}_fkey`;
}

function sqlMigracion(): string {
  return readFileSync(
    join(
      __dirname,
      '..',
      'prisma',
      'migrations',
      '20261203120000_empresa_usuario_negocio',
      'migration.sql',
    ),
    'utf8',
  );
}

describe('Referencias de negocio a usuarios de la misma empresa (e2e)', function () {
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

  it('las llaves de negocio son compuestas hacia usuarios(empresa_id, id), con índice, y las de autor de permisos siguen simples', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      const { rows: llaves } = await cliente.query<{ nombre: string; definicion: string }>(
        `SELECT c."conname"::text AS "nombre", pg_get_constraintdef(c."oid") AS "definicion"
         FROM pg_constraint c WHERE c."contype" = 'f' AND c."confrelid" = 'usuarios'::regclass
         ORDER BY c."conname"::text COLLATE "C"`,
      );
      const { rows: indices } = await cliente.query<{ indice: string; definicion: string }>(
        `SELECT "indexname" AS "indice", "indexdef" AS "definicion" FROM pg_indexes
         WHERE "schemaname" = 'public' AND "indexname" = ANY ($1::text[])`,
        [
          TODOS_LOS_CASOS.map(function (caso) {
            if (caso.tabla === 'clientes') {
              return 'clientes_empresa_id_usuario_id_key';
            }
            if (caso.tabla === 'vinculos_google_cuenta') {
              return 'vinculos_google_cuenta_empresa_id_usuario_id_key';
            }
            return caso.tabla === 'solicitudes_invitacion' && caso.columna === 'usuario_id'
              ? 'solicitudes_invitacion_empresa_id_usuario_id_key'
              : `${caso.tabla}_empresa_id_${caso.columna}_idx`;
          }),
        ],
      );
      const definiciones = new Map(
        llaves.map(function (llave) {
          return [llave.nombre, llave.definicion];
        }),
      );

      expect(
        llaves.map(function (llave) {
          return llave.nombre;
        }),
      ).toEqual(
        [...TODOS_LOS_CASOS.map(nombreLlave), ...LLAVES_DE_AUTOR, ...LLAVES_DE_RELACION].sort(),
      );
      for (const caso of TODOS_LOS_CASOS) {
        expect(definiciones.get(nombreLlave(caso))).toBe(
          `FOREIGN KEY (empresa_id, ${caso.columna}) REFERENCES usuarios(empresa_id, id) ON UPDATE RESTRICT ON DELETE ${caso.alBorrar ?? 'RESTRICT'}`,
        );
      }
      for (const llave of LLAVES_DE_AUTOR) {
        expect(definiciones.get(llave)).toMatch(/^FOREIGN KEY \(\w+\) REFERENCES usuarios\(id\)/);
      }
      expect(indices).toHaveLength(TODOS_LOS_CASOS.length);
      for (const indice of indices) {
        expect(indice.definicion).toMatch(
          /USING btree \(empresa_id, \w+\)( WHERE \(\w+ IS NOT NULL\))?$/,
        );
      }
    });
  });

  it.each(
    TODOS_LOS_CASOS.map(function (caso, indice) {
      return { llave: nombreLlave(caso), caso, indice };
    }),
  )(
    '$llave rechaza un usuario de A en una fila de B y acepta uno de B',
    async function ({ caso, indice }) {
      await enTransaccionSqlRevertida(async function (cliente) {
        const usuarioB = semilla.usuarios.encargada.id;
        const cadenaB = await crearCadena(cliente, semilla.empresaId, usuarioB, `U${indice}`);
        if (caso.sinReglas) {
          await cliente.query(`ALTER TABLE "${caso.tabla}" DISABLE TRIGGER USER`);
        }

        const cruzada = await probarInsercion(
          cliente,
          caso.tabla,
          caso.fila(cadenaB, usuarioB, usuarioA, 1),
        );
        const propia = await probarInsercion(
          cliente,
          caso.tabla,
          caso.fila(cadenaB, usuarioB, usuarioB, 2),
        );
        const vacia = caso.opcional
          ? await probarInsercion(cliente, caso.tabla, caso.fila(cadenaB, usuarioB, null, 3))
          : null;

        expect(cruzada?.code).toBe(CODIGO_LLAVE_FORANEA);
        expect(cruzada?.constraint).toBe(nombreLlave(caso));
        expect(propia).toBeNull();
        expect(vacia).toBeNull();
      });
    },
  );

  it('la migración solo crea índices y reemplaza llaves, sin tocar filas', function () {
    const sql = sqlMigracion();

    expect(sql).not.toMatch(/\b(UPDATE|DELETE|TRUNCATE|INSERT)\b(?! RESTRICT| CASCADE)/i);
    expect(sql).not.toMatch(/NOT VALID|DROP TABLE|DROP COLUMN|DROP INDEX/i);
    expect(sql).not.toMatch(/asignado_por|realizado_por|usuario_permisos|suscripciones_push/);
    expect(sql.match(/ADD CONSTRAINT/g)).toHaveLength(22);
    expect(sql.match(/DROP CONSTRAINT/g)).toHaveLength(22);
  });

  it('al aplicarse sobre filas existentes las valida sin cambiar sus datos, también en tablas inmutables', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      const cadena = await crearCadena(cliente, EMPRESA_INICIAL_ID, usuarioA, 'Migración 6d');
      const completadas = new Set<string>();
      for (const caso of CASOS) {
        if (!completadas.has(caso.tabla)) {
          completadas.add(caso.tabla);
          await insertar(cliente, caso.tabla, caso.fila(cadena, usuarioA, usuarioA, 10));
        }
      }
      await restaurarEstadoAnterior(cliente);
      const antes = await huellas(cliente);

      await cliente.query(sqlMigracion());

      expect(await huellas(cliente)).toEqual(antes);
      const { rows } = await cliente.query<{ n: number }>(
        `SELECT count(*)::int AS "n" FROM pg_constraint
         WHERE "contype" = 'f' AND "confrelid" = 'usuarios'::regclass AND "convalidated"
           AND array_length("conkey", 1) = 2 AND "conname" = ANY ($1::text[])`,
        [CASOS.map(nombreLlave)],
      );
      expect(rows[0].n).toBe(22);
    });
  });

  it('falla sin cambiar nada si una fila de B apunta a un usuario de A', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      const cadenaB = await crearCadena(
        cliente,
        semilla.empresaId,
        semilla.usuarios.encargada.id,
        'Cruzada 6d',
      );
      await restaurarEstadoAnterior(cliente);
      await insertar(cliente, 'precios', {
        empresa_id: semilla.empresaId,
        producto_id: cadenaB.producto.id,
        precio: 1000,
        vigente_desde: new Date(Date.UTC(2031, 0, 1)),
        usuario_id: usuarioA,
      });

      const error = await intentar(cliente, function () {
        return cliente.query(sqlMigracion());
      });

      expect(error?.code).toBe(CODIGO_LLAVE_FORANEA);
      expect(error?.constraint).toBe('precios_usuario_id_fkey');
      const { rows } = await cliente.query<{ definicion: string }>(
        `SELECT pg_get_constraintdef("oid") AS "definicion" FROM pg_constraint
         WHERE "conname" = 'precios_usuario_id_fkey'`,
      );
      expect(rows).toEqual([
        {
          definicion:
            'FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE RESTRICT',
        },
      ]);
    });
  });
});

async function restaurarEstadoAnterior(cliente: PoolClient): Promise<void> {
  for (const caso of CASOS) {
    const llave = nombreLlave(caso);
    await cliente.query(`ALTER TABLE "${caso.tabla}" DROP CONSTRAINT "${llave}"`);
    await cliente.query(
      `ALTER TABLE "${caso.tabla}" ADD CONSTRAINT "${llave}" FOREIGN KEY ("${caso.columna}") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE`,
    );
  }
  for (const indice of sqlMigracion().matchAll(/CREATE (?:UNIQUE )?INDEX "(\w+)"/g)) {
    await cliente.query(`DROP INDEX "${indice[1]}"`);
  }
}

async function huellas(cliente: PoolClient): Promise<Record<string, string>> {
  const resultado: Record<string, string> = {};
  for (const tabla of new Set(
    CASOS.map(function (caso) {
      return caso.tabla;
    }),
  )) {
    const { rows } = await cliente.query<{ huella: string }>(
      `SELECT count(*)::int || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, '|' ORDER BY t."id"), '')) AS "huella"
       FROM "${tabla}" t`,
    );
    resultado[tabla] = rows[0].huella;
  }
  return resultado;
}
