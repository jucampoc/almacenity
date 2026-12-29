import 'dotenv/config';
import { randomBytes, randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import type { PoolClient } from 'pg';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { restriccionUnica } from './../src/comun/prisma/restriccion-unica';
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
  siguienteNumeroEn,
  siguienteNumeroFactura,
} from './aislamiento/sql-revertido';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const CODIGO_LLAVE_FORANEA = '23503';
const HASH_OPERADOR = '$argon2id$v=19$m=19456,t=2,p=1$c2Fs$aGFzaA';
const PRODUCTO_CON_CODIGO_A = 'COLISION-A';

interface ValoresA {
  categoria: string;
  cuarto: string;
  caja: string;
  productoCodigo: string;
  varianteCodigo: string;
}

interface CasoLlave {
  llave: string;
  admitidas?: string[];
  tabla: string;
  fila: (
    cliente: PoolClient,
    destino: Cadena,
    propia: Cadena,
    caso: number,
  ) => Record<string, unknown> | Promise<Record<string, unknown>>;
}

async function avisoEn(cliente: PoolClient, destino: Cadena) {
  const reclamoId = await reclamoEn(cliente, destino);
  const evidencia = await insertar(cliente, 'evidencias_reclamo_perfil', {
    empresa_id: destino.empresaId,
    reclamo_id: reclamoId,
    cliente_id: destino.cliente.id,
    tipo: 'codigo_correo_contacto',
  });
  const correccion = await insertar(cliente, 'correcciones_vinculo_operador', {
    empresa_id: destino.empresaId,
    operacion: 'revinculacion',
    reclamo_id: reclamoId,
    evidencia_id: evidencia.id,
    cliente_id: destino.cliente.id,
    cuenta_destino_id: 2,
    motivo: 'Motivo de prueba',
    requiere_segunda_aprobacion: true,
    propuesta_por: await operadorEn(cliente),
  });
  await insertar(cliente, 'aprobaciones_correccion_operador', {
    correccion_id: correccion.id,
    decision: 'aprobada',
    motivo: 'Motivo de prueba',
    resuelta_por: await operadorEn(cliente),
  });
  return insertar(cliente, 'avisos_correccion_vinculo', {
    empresa_id: destino.empresaId,
    correccion_id: correccion.id,
    usuario_id: 2,
    tipo: 'perfil_recibido',
  });
}

async function reclamoEn(cliente: PoolClient, cadena: Cadena): Promise<number> {
  const reclamo = await insertar(cliente, 'reclamos_perfil_cliente', {
    empresa_id: cadena.empresaId,
    usuario_id: cadena.pedido.creado_por,
    telefono_declarado: `39${String(randomInt(1e8)).padStart(8, '0')}`,
    motivo: 'sin_coincidencia',
    origen: 'compra',
  });
  return reclamo.id;
}

async function operadorEn(cliente: PoolClient): Promise<number> {
  const operador = await insertar(cliente, 'operadores_plataforma', {
    nombre: 'Operador de prueba',
    correo: `llaves.${randomBytes(6).toString('hex')}@prueba.co`,
    contrasena_hash: HASH_OPERADOR,
  });
  return operador.id;
}

const CASOS_LLAVE: CasoLlave[] = [
  {
    llave: 'ubicaciones_cuarto_fkey',
    tabla: 'ubicaciones',
    fila: function (_cliente, destino, propia, caso) {
      return { empresa_id: propia.empresaId, cuarto: destino.cuarto.nombre, caja: `Caja ${caso}` };
    },
  },
  {
    llave: 'productos_categoria_id_fkey',
    tabla: 'productos',
    fila: function (_cliente, destino, propia, caso) {
      return {
        empresa_id: propia.empresaId,
        codigo: `LLAVE-${caso}`,
        nombre: 'Producto',
        categoria_id: destino.categoria.id,
      };
    },
  },
  {
    llave: 'productos_ubicacion_id_fkey',
    tabla: 'productos',
    fila: function (_cliente, destino, propia, caso) {
      return {
        empresa_id: propia.empresaId,
        codigo: `LLAVE-${caso}`,
        nombre: 'Producto',
        categoria_id: propia.categoria.id,
        ubicacion_id: destino.ubicacion.id,
      };
    },
  },
  {
    llave: 'variantes_producto_id_fkey',
    tabla: 'variantes',
    fila: function (_cliente, destino, propia) {
      return { empresa_id: propia.empresaId, producto_id: destino.producto.id, nombre: 'Otra' };
    },
  },
  {
    llave: 'producto_fotos_producto_id_fkey',
    tabla: 'producto_fotos',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        producto_id: destino.producto.id,
        url: '/api/archivos/productos/llave.webp',
        url_miniatura: '/api/archivos/productos/llave-miniatura.webp',
      };
    },
  },
  {
    llave: 'producto_fotos_variante_id_fkey',
    tabla: 'producto_fotos',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        producto_id: propia.producto.id,
        variante_id: destino.variante.id,
        url: '/api/archivos/productos/llave.webp',
        url_miniatura: '/api/archivos/productos/llave-miniatura.webp',
      };
    },
  },
  {
    llave: 'precios_producto_id_fkey',
    tabla: 'precios',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        producto_id: destino.producto.id,
        precio: 1000,
        vigente_desde: new Date(),
        usuario_id: propia.pedido.creado_por,
      };
    },
  },
  {
    llave: 'movimientos_inventario_variante_id_fkey',
    tabla: 'movimientos_inventario',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        variante_id: destino.variante.id,
        usuario_id: propia.pedido.creado_por,
        tipo: 'entrada',
        cantidad: 1,
        stock_resultante: 1,
      };
    },
  },
  {
    llave: 'movimientos_inventario_pedido_id_fkey',
    tabla: 'movimientos_inventario',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        variante_id: propia.variante.id,
        pedido_id: destino.pedido.id,
        usuario_id: propia.pedido.creado_por,
        tipo: 'salida',
        cantidad: -1,
        stock_resultante: 0,
      };
    },
  },
  {
    llave: 'pedidos_cliente_id_fkey',
    tabla: 'pedidos',
    fila: async function (cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        numero: await siguienteNumeroEn(cliente, 'pedidos', propia.empresaId),
        cliente_id: destino.cliente.id,
        creado_por: propia.pedido.creado_por,
      };
    },
  },
  {
    llave: 'clientes_estado_historial_cliente_id_fkey',
    tabla: 'clientes_estado_historial',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        cliente_id: destino.cliente.id,
        accion: 'desactivado',
        realizado_por: propia.pedido.creado_por,
      };
    },
  },
  {
    llave: 'reclamos_perfil_cliente_cliente_id_fkey',
    tabla: 'reclamos_perfil_cliente',
    fila: function (_cliente, destino, propia, caso) {
      return {
        empresa_id: propia.empresaId,
        usuario_id: propia.pedido.creado_por,
        cliente_id: destino.cliente.id,
        telefono_declarado: `3990077${String(caso).padStart(3, '0')}`,
        motivo: 'contacto_no_verificable',
        origen: 'compra',
      };
    },
  },
  {
    llave: 'codigos_verificacion_cuenta_cliente_id_fkey',
    tabla: 'codigos_verificacion_cuenta',
    fila: function (_cliente, destino, propia, caso) {
      const ahora = new Date();
      return {
        empresa_id: propia.empresaId,
        usuario_id: propia.pedido.creado_por,
        cliente_id: destino.cliente.id,
        correo: 'contacto@restricciones.prueba',
        proposito: 'reclamo_perfil',
        codigo_hash: String(caso).padStart(64, 'd'),
        creado_en: ahora,
        vence_en: new Date(ahora.getTime() + 60_000),
      };
    },
  },
  {
    llave: 'autorizaciones_promociones_cliente_id_fkey',
    tabla: 'autorizaciones_promociones',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        usuario_id: propia.pedido.creado_por,
        cliente_id: destino.cliente.id,
        canal: 'correo',
        version: 'version-de-prueba',
      };
    },
  },
  {
    llave: 'rechazos_telefono_cliente_cliente_id_fkey',
    tabla: 'rechazos_telefono_cliente',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        cliente_id: destino.cliente.id,
        operacion: 'alta',
      };
    },
  },
  {
    llave: 'evidencias_reclamo_perfil_reclamo_id_fkey',
    tabla: 'evidencias_reclamo_perfil',
    fila: async function (cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        reclamo_id: await reclamoEn(cliente, destino),
        cliente_id: propia.cliente.id,
        tipo: 'codigo_correo_contacto',
      };
    },
  },
  {
    llave: 'evidencias_reclamo_perfil_cliente_id_fkey',
    tabla: 'evidencias_reclamo_perfil',
    fila: async function (cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        reclamo_id: await reclamoEn(cliente, propia),
        cliente_id: destino.cliente.id,
        tipo: 'codigo_correo_contacto',
      };
    },
  },
  {
    llave: 'revisiones_reclamo_operador_reclamo_id_fkey',
    tabla: 'revisiones_reclamo_operador',
    fila: async function (cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        reclamo_id: await reclamoEn(cliente, destino),
        decision: 'no_resuelto',
        motivo: 'Motivo de prueba',
        requiere_segunda_aprobacion: false,
        revisada_por: await operadorEn(cliente),
      };
    },
  },
  {
    llave: 'revisiones_reclamo_operador_evidencia_id_fkey',
    tabla: 'revisiones_reclamo_operador',
    fila: async function (cliente, destino, propia) {
      const reclamoDestino = await reclamoEn(cliente, destino);
      const evidencia = await insertar(cliente, 'evidencias_reclamo_perfil', {
        empresa_id: destino.empresaId,
        reclamo_id: reclamoDestino,
        cliente_id: destino.cliente.id,
        tipo: 'codigo_correo_contacto',
      });
      return {
        empresa_id: propia.empresaId,
        reclamo_id:
          destino.empresaId === propia.empresaId
            ? reclamoDestino
            : await reclamoEn(cliente, propia),
        evidencia_id: evidencia.id,
        decision: 'no_resuelto',
        motivo: 'Motivo de prueba',
        requiere_segunda_aprobacion: false,
        revisada_por: await operadorEn(cliente),
      };
    },
  },
  {
    llave: 'correcciones_vinculo_operador_evidencia_id_fkey',
    tabla: 'correcciones_vinculo_operador',
    fila: async function (cliente, destino, propia) {
      const reclamoDestino = await reclamoEn(cliente, destino);
      const evidencia = await insertar(cliente, 'evidencias_reclamo_perfil', {
        empresa_id: destino.empresaId,
        reclamo_id: reclamoDestino,
        cliente_id: destino.cliente.id,
        tipo: 'codigo_correo_contacto',
      });
      return {
        empresa_id: propia.empresaId,
        reclamo_id:
          destino.empresaId === propia.empresaId
            ? reclamoDestino
            : await reclamoEn(cliente, propia),
        operacion: 'revinculacion',
        evidencia_id: evidencia.id,
        cliente_id: destino.cliente.id,
        cuenta_separada_id: 1,
        cuenta_destino_id: 2,
        motivo: 'Motivo de prueba',
        requiere_segunda_aprobacion: true,
        propuesta_por: await operadorEn(cliente),
      };
    },
  },
  {
    llave: 'correcciones_vinculo_operador_solicitud_id_fkey',
    tabla: 'correcciones_vinculo_operador',
    fila: async function (cliente, destino, propia) {
      const solicitud = await insertar(cliente, 'solicitudes_separacion_perfil', {
        empresa_id: destino.empresaId,
        usuario_id: destino.pedido.creado_por,
        cliente_id: destino.cliente.id,
      });
      return {
        empresa_id: propia.empresaId,
        operacion: 'separacion_solicitada',
        solicitud_id: solicitud.id,
        cliente_id: destino.cliente.id,
        cuenta_separada_id: 1,
        motivo: 'Motivo de prueba',
        requiere_segunda_aprobacion: true,
        propuesta_por: await operadorEn(cliente),
      };
    },
  },
  {
    llave: 'avisos_correccion_vinculo_correccion_id_fkey',
    tabla: 'avisos_correccion_vinculo',
    fila: async function (cliente, destino, propia) {
      const reclamoId = await reclamoEn(cliente, destino);
      const evidencia = await insertar(cliente, 'evidencias_reclamo_perfil', {
        empresa_id: destino.empresaId,
        reclamo_id: reclamoId,
        cliente_id: destino.cliente.id,
        tipo: 'codigo_correo_contacto',
      });
      const correccion = await insertar(cliente, 'correcciones_vinculo_operador', {
        empresa_id: destino.empresaId,
        operacion: 'revinculacion',
        reclamo_id: reclamoId,
        evidencia_id: evidencia.id,
        cliente_id: destino.cliente.id,
        cuenta_destino_id: 2,
        motivo: 'Motivo de prueba',
        requiere_segunda_aprobacion: true,
        propuesta_por: await operadorEn(cliente),
      });
      await insertar(cliente, 'aprobaciones_correccion_operador', {
        correccion_id: correccion.id,
        decision: 'aprobada',
        motivo: 'Motivo de prueba',
        resuelta_por: await operadorEn(cliente),
      });
      return {
        empresa_id: propia.empresaId,
        correccion_id: correccion.id,
        usuario_id: 2,
        tipo: 'perfil_recibido',
      };
    },
  },
  {
    llave: 'reenvios_aviso_vinculo_aviso_id_fkey',
    tabla: 'reenvios_aviso_vinculo',
    fila: async function (cliente, destino, propia) {
      const aviso = await avisoEn(cliente, destino);
      return {
        empresa_id: propia.empresaId,
        aviso_id: aviso.id,
        generacion: 2,
        motivo: 'Motivo de prueba',
        solicitado_por: await operadorEn(cliente),
        intentos_anteriores: 6,
        fallo_anterior: 'envio_fallido',
        resuelto_anterior_en: new Date(),
      };
    },
  },
  {
    llave: 'intentos_aviso_vinculo_aviso_id_fkey',
    tabla: 'intentos_aviso_vinculo',
    fila: async function (cliente, destino, propia) {
      const aviso = await avisoEn(cliente, destino);
      await cliente.query('UPDATE avisos_correccion_vinculo SET intentos = 1 WHERE id = $1', [
        aviso.id,
      ]);
      return {
        empresa_id: propia.empresaId,
        aviso_id: aviso.id,
        generacion: 1,
        intento: 1,
        ambito_hash: 'a'.repeat(64),
      };
    },
  },
  {
    llave: 'cierres_aviso_vinculo_aviso_id_fkey',
    tabla: 'cierres_aviso_vinculo',
    fila: async function (cliente, destino, propia) {
      const aviso = await avisoEn(cliente, destino);
      return {
        empresa_id: propia.empresaId,
        aviso_id: aviso.id,
        generacion: 1,
        intento: 1,
        resultado: 'entrega_no_confirmada',
        motivo: 'Motivo de prueba',
        cerrado_por: await operadorEn(cliente),
      };
    },
  },
  {
    llave: 'avisos_correccion_vinculo_reclamo_id_fkey',
    tabla: 'avisos_correccion_vinculo',
    fila: async function (cliente, destino, propia) {
      const perfil = await insertar(cliente, 'clientes', {
        empresa_id: destino.empresaId,
        usuario_id: destino.pedido.creado_por,
        nombre: 'Perfil de prueba',
        direccion: 'Calle 1',
      });
      await cliente.query('UPDATE pedidos SET cliente_id = $1 WHERE id = $2', [
        perfil.id,
        destino.pedido.id,
      ]);
      const reclamoId = await reclamoEn(cliente, destino);
      const evidencia = await insertar(cliente, 'evidencias_reclamo_perfil', {
        empresa_id: destino.empresaId,
        reclamo_id: reclamoId,
        cliente_id: perfil.id,
        tipo: 'codigo_correo_contacto',
      });
      const revision = await insertar(cliente, 'revisiones_reclamo_operador', {
        empresa_id: destino.empresaId,
        reclamo_id: reclamoId,
        evidencia_id: evidencia.id,
        cliente_id: perfil.id,
        decision: 'vincular',
        motivo: 'Motivo de prueba',
        requiere_segunda_aprobacion: true,
        revisada_por: await operadorEn(cliente),
      });
      await insertar(cliente, 'aprobaciones_reclamo_operador', {
        revision_id: revision.id,
        decision: 'aprobada',
        motivo: 'Motivo de prueba',
        resuelta_por: await operadorEn(cliente),
      });
      return {
        empresa_id: propia.empresaId,
        reclamo_id: reclamoId,
        usuario_id: destino.pedido.creado_por,
        tipo: 'perfil_recibido',
      };
    },
  },
  {
    llave: 'solicitudes_separacion_perfil_cliente_id_fkey',
    tabla: 'solicitudes_separacion_perfil',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        usuario_id: propia.pedido.creado_por,
        cliente_id: destino.cliente.id,
      };
    },
  },
  {
    llave: 'correos_recuperacion_cuenta_reemplaza_id_fkey',
    tabla: 'correos_recuperacion_cuenta',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        usuario_id: propia.pedido.creado_por,
        correo: 'llave@recuperacion.prueba',
        reemplaza_id: destino.correoRecuperacion.id,
      };
    },
  },
  {
    llave: 'correos_recuperacion_historial_correo_id_fkey',
    tabla: 'correos_recuperacion_historial',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        usuario_id: propia.pedido.creado_por,
        correo_id: destino.correoRecuperacion.id,
        accion: 'solicitado',
      };
    },
  },
  {
    llave: 'recuperaciones_cuenta_correo_id_fkey',
    tabla: 'recuperaciones_cuenta',
    fila: async function (cliente, destino, propia) {
      await cliente.query('ALTER TABLE recuperaciones_cuenta DISABLE TRIGGER USER');
      return {
        empresa_id: propia.empresaId,
        usuario_id: propia.pedido.creado_por,
        correo_id: destino.correoRecuperacion.id,
        version_credencial: 1,
      };
    },
  },
  {
    llave: 'revisiones_recuperacion_operador_recuperacion_id_fkey',
    tabla: 'revisiones_recuperacion_operador',
    fila: async function (cliente, destino, propia) {
      await cliente.query('ALTER TABLE recuperaciones_cuenta DISABLE TRIGGER USER');
      const recuperacion = await insertar(cliente, 'recuperaciones_cuenta', {
        empresa_id: destino.empresaId,
        usuario_id: destino.pedido.creado_por,
        correo_id: destino.correoRecuperacion.id,
        version_credencial: 1,
        anulada_en: new Date(),
      });
      return {
        empresa_id: propia.empresaId,
        recuperacion_id: recuperacion.id,
        decision: 'rechazada',
        motivo: 'Motivo de prueba',
        revisada_por: await operadorEn(cliente),
      };
    },
  },
  {
    llave: 'cambios_correo_contacto_cliente_id_fkey',
    tabla: 'cambios_correo_contacto',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        cliente_id: destino.cliente.id,
        autor: 'desconocido',
        durante_reclamo: false,
      };
    },
  },
  {
    llave: 'codigos_resultado_compra_pedido_id_fkey',
    tabla: 'codigos_resultado_compra',
    fila: function (_cliente, destino, propia, caso) {
      const ahora = new Date();
      return {
        empresa_id: propia.empresaId,
        pedido_id: destino.pedidoLibre.id,
        usuario_id: propia.pedido.creado_por,
        codigo_hash: String(caso).padStart(64, 'c'),
        creado_en: ahora,
        vence_en: new Date(ahora.getTime() + 60_000),
      };
    },
  },
  {
    llave: 'pedido_detalles_pedido_id_fkey',
    tabla: 'pedido_detalles',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        pedido_id: destino.pedidoLibre.id,
        variante_id: propia.variante.id,
        cantidad: 1,
        precio_unitario: 1000,
        costo_unitario: 500,
      };
    },
  },
  {
    llave: 'pedido_detalles_variante_id_fkey',
    tabla: 'pedido_detalles',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        pedido_id: propia.pedidoLibre.id,
        variante_id: destino.variante.id,
        cantidad: 1,
        precio_unitario: 1000,
        costo_unitario: 500,
      };
    },
  },
  {
    llave: 'facturas_pedido_id_fkey',
    tabla: 'facturas',
    fila: async function (cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        numero: await siguienteNumeroFactura(cliente, propia.empresaId),
        pedido_id: destino.pedidoLibre.id,
        forma_pago: 'contado',
        total: 1000,
        saldo: 1000,
      };
    },
  },
  {
    llave: 'factura_cuotas_factura_id_fkey',
    tabla: 'factura_cuotas',
    fila: function (_cliente, destino, propia) {
      const fecha = new Date();
      return {
        empresa_id: propia.empresaId,
        factura_id: destino.factura.id,
        numero: 1,
        fecha,
        vencimiento: new Date(fecha.getTime() + 86400000),
        monto: 1000,
      };
    },
  },
  {
    llave: 'pagos_factura_id_fkey',
    tabla: 'pagos',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        factura_id: destino.factura.id,
        monto: 1000,
        medio: 'efectivo',
        recibido_por: propia.pedido.creado_por,
      };
    },
  },
  {
    llave: 'pagos_cuadre_id_fkey',
    tabla: 'pagos',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        factura_id: propia.factura.id,
        cuadre_id: destino.cuadre.id,
        monto: 1000,
        medio: 'efectivo',
        recibido_por: propia.pedido.creado_por,
      };
    },
  },
  {
    llave: 'excepciones_pago_pago_id_factura_id_fkey',
    tabla: 'excepciones_pago',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        pago_id: destino.pagoLibre.id,
        factura_id: propia.factura.id,
        custodia: 'banco',
        abierta_en: new Date(),
        abierta_por: propia.pedido.creado_por,
      };
    },
  },
  {
    llave: 'excepciones_pago_factura_id_fkey',
    admitidas: ['excepciones_pago_factura_id_fkey', 'excepciones_pago_pago_id_factura_id_fkey'],
    tabla: 'excepciones_pago',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        pago_id: propia.pagoLibre.id,
        factura_id: destino.factura.id,
        custodia: 'banco',
        abierta_en: new Date(),
        abierta_por: propia.pedido.creado_por,
      };
    },
  },
  {
    llave: 'excepciones_pago_eventos_excepcion_id_fkey',
    tabla: 'excepciones_pago_eventos',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        excepcion_id: destino.excepcion.id,
        tipo: 'abierta',
        fecha_hecho: new Date(),
      };
    },
  },
  {
    llave: 'reembolsos_pago_pago_id_fkey',
    admitidas: ['reembolsos_pago_pago_id_fkey', 'reembolsos_pago_excepcion_id_pago_id_fkey'],
    tabla: 'reembolsos_pago',
    fila: function (_cliente, destino, propia) {
      return datosReembolso(propia, destino.pago.id, propia.excepcion.id, propia.evento.id);
    },
  },
  {
    llave: 'reembolsos_pago_excepcion_id_pago_id_fkey',
    admitidas: [
      'reembolsos_pago_excepcion_id_pago_id_fkey',
      'reembolsos_pago_evento_id_excepcion_id_fkey',
    ],
    tabla: 'reembolsos_pago',
    fila: function (_cliente, destino, propia) {
      return datosReembolso(propia, propia.pago.id, destino.excepcion.id, propia.evento.id);
    },
  },
  {
    llave: 'reembolsos_pago_evento_id_excepcion_id_fkey',
    tabla: 'reembolsos_pago',
    fila: function (_cliente, destino, propia) {
      return datosReembolso(propia, propia.pago.id, propia.excepcion.id, destino.evento.id);
    },
  },
  {
    llave: 'devoluciones_pedido_detalle_id_fkey',
    tabla: 'devoluciones',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        pedido_detalle_id: destino.detalle.id,
        cantidad: 1,
        motivo: 'Llegó dañado',
      };
    },
  },
  {
    llave: 'devolucion_fotos_devolucion_id_fkey',
    tabla: 'devolucion_fotos',
    fila: function (_cliente, destino, propia) {
      return {
        empresa_id: propia.empresaId,
        devolucion_id: destino.devolucion.id,
        url: '/api/archivos/devoluciones/llave.webp',
      };
    },
  },
];

const LLAVE_DE_REEMPLAZO = 'correos_recuperacion_cuenta_reemplazado_por_id_fkey';

function datosReembolso(
  propia: Cadena,
  pagoId: number,
  excepcionId: number,
  eventoId: number,
): Record<string, unknown> {
  return {
    empresa_id: propia.empresaId,
    pago_id: pagoId,
    excepcion_id: excepcionId,
    evento_id: eventoId,
    monto: 5000,
    medio_salida: 'efectivo',
    entregado_por: propia.pedido.creado_por,
    registrado_por: propia.pedido.creado_por,
    fecha_devolucion: new Date(),
  };
}

function invertirMayusculas(texto: string): string {
  return Array.from(texto)
    .map(function (letra) {
      const mayuscula = letra.toLocaleUpperCase('es');
      return letra === mayuscula ? letra.toLocaleLowerCase('es') : mayuscula;
    })
    .join('');
}

async function errorDe(operacion: Promise<unknown>): Promise<unknown> {
  try {
    await operacion;
  } catch (error) {
    return error;
  }
  throw new Error('La operación debía fallar');
}

describe('Unicidades y llaves foráneas por empresa (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let valoresA: ValoresA;
  let usuarioA: number;

  async function leerValoresA(): Promise<ValoresA> {
    const empresaId = EMPRESA_INICIAL_ID;
    const categoria = await prisma.categoria.findFirstOrThrow({
      where: { empresaId },
      orderBy: { id: 'asc' },
    });
    const ubicacion = await prisma.ubicacion.findFirstOrThrow({
      where: { empresaId },
      orderBy: { id: 'asc' },
    });
    const producto = await prisma.producto.findFirstOrThrow({
      where: { empresaId },
      orderBy: { id: 'asc' },
    });
    const conCodigo = await prisma.producto.create({
      data: {
        empresaId,
        codigo: PRODUCTO_CON_CODIGO_A,
        nombre: 'Producto con código de variante en A',
        categoriaId: categoria.id,
        variantes: { create: { nombre: 'Única', codigo: `${PRODUCTO_CON_CODIGO_A}-U` } },
      },
      include: { variantes: true },
    });
    const variante = conCodigo.variantes[0];
    return {
      categoria: categoria.nombre,
      cuarto: ubicacion.cuarto,
      caja: ubicacion.caja,
      productoCodigo: producto.codigo,
      varianteCodigo: variante.codigo as string,
    };
  }

  async function contarPorEmpresa(
    tabla: string,
    condicion: string,
    valores: unknown[],
  ): Promise<Record<number, number>> {
    const filas = await prisma.$queryRawUnsafe<{ empresaId: number; n: number }[]>(
      `SELECT "empresa_id" AS "empresaId", count(*)::int AS "n" FROM "${tabla}" WHERE ${condicion} GROUP BY 1`,
      ...valores,
    );
    const resultado: Record<number, number> = {};
    for (const fila of filas) {
      resultado[fila.empresaId] = fila.n;
    }
    return resultado;
  }

  async function repetirEn(empresaId: number, categoriaId: number, productoId: number) {
    return {
      categoria: await errorDe(
        prisma.categoria.create({
          data: { empresaId, nombre: invertirMayusculas(valoresA.categoria) },
        }),
      ),
      cuarto: await errorDe(prisma.cuarto.create({ data: { empresaId, nombre: valoresA.cuarto } })),
      ubicacion: await errorDe(
        prisma.ubicacion.create({
          data: { empresaId, cuarto: valoresA.cuarto, caja: valoresA.caja },
        }),
      ),
      producto: await errorDe(
        prisma.producto.create({
          data: {
            empresaId,
            codigo: valoresA.productoCodigo,
            nombre: 'Producto repetido',
            categoriaId,
          },
        }),
      ),
      variante: await errorDe(
        prisma.variante.create({
          data: { empresaId, productoId, nombre: 'Repetida', codigo: valoresA.varianteCodigo },
        }),
      ),
    };
  }

  function restricciones(errores: Record<string, unknown>) {
    const resultado: Record<string, unknown> = {};
    for (const [clave, error] of Object.entries(errores)) {
      resultado[clave] = restriccionUnica(error);
    }
    return resultado;
  }

  const ESPERADAS = {
    categoria: { tabla: 'categorias', campos: ['nombre_minusculas'] },
    cuarto: { tabla: 'cuartos', campos: ['nombre'] },
    ubicacion: { tabla: 'ubicaciones', campos: ['cuarto_caja'] },
    producto: { tabla: 'productos', campos: ['codigo'] },
    variante: { tabla: 'variantes', campos: ['codigo'] },
  };

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    await app.init();
    prisma = clientePropietario();
    semilla = await sembrarEmpresaB(prisma);
    valoresA = await leerValoresA();
    usuarioA = (
      await prisma.usuario.findFirstOrThrow({
        where: { empresaId: EMPRESA_INICIAL_ID, rolAsignado: { rolOrigen: 'encargada' } },
        orderBy: { id: 'asc' },
      })
    ).id;
  });

  afterAll(async function () {
    await prisma.variante.deleteMany({
      where: { empresaId: EMPRESA_INICIAL_ID, producto: { codigo: PRODUCTO_CON_CODIGO_A } },
    });
    await prisma.producto.deleteMany({
      where: { empresaId: EMPRESA_INICIAL_ID, codigo: PRODUCTO_CON_CODIGO_A },
    });
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  describe('colisiones de códigos y nombres entre empresas', function () {
    let repetidos: { categoriaId: number; productoId: number };

    it('la empresa B puede repetir los códigos de producto y variante, los nombres de categoría y cuarto, y las cajas de A', async function () {
      const empresaId = semilla.empresaId;
      const categoria = await prisma.categoria.create({
        data: { empresaId, nombre: valoresA.categoria },
      });
      const cuarto = await prisma.cuarto.create({ data: { empresaId, nombre: valoresA.cuarto } });
      const ubicacion = await prisma.ubicacion.create({
        data: { empresaId, cuarto: cuarto.nombre, caja: valoresA.caja },
      });
      const producto = await prisma.producto.create({
        data: {
          empresaId,
          codigo: valoresA.productoCodigo,
          nombre: 'Producto repetido de B',
          categoriaId: categoria.id,
          ubicacionId: ubicacion.id,
        },
      });
      await prisma.variante.create({
        data: {
          empresaId,
          productoId: producto.id,
          nombre: 'Única',
          codigo: valoresA.varianteCodigo,
        },
      });
      repetidos = { categoriaId: categoria.id, productoId: producto.id };

      const ambas = { [EMPRESA_INICIAL_ID]: 1, [empresaId]: 1 };
      expect(
        await contarPorEmpresa('categorias', 'lower("nombre") = lower($1)', [valoresA.categoria]),
      ).toEqual(ambas);
      expect(await contarPorEmpresa('cuartos', '"nombre" = $1', [valoresA.cuarto])).toEqual(ambas);
      expect(
        await contarPorEmpresa('ubicaciones', '"cuarto" = $1 AND "caja" = $2', [
          valoresA.cuarto,
          valoresA.caja,
        ]),
      ).toEqual(ambas);
      expect(
        await contarPorEmpresa('productos', '"codigo" = $1', [valoresA.productoCodigo]),
      ).toEqual(ambas);
      expect(
        await contarPorEmpresa('variantes', '"codigo" = $1', [valoresA.varianteCodigo]),
      ).toEqual(ambas);
    });

    it('dentro de la empresa B los mismos valores no se repiten, y el error conserva la restricción que traduce el servicio', async function () {
      const errores = await repetirEn(
        semilla.empresaId,
        repetidos.categoriaId,
        repetidos.productoId,
      );

      expect(restricciones(errores)).toEqual(ESPERADAS);
    });

    it('dentro de la empresa A los mismos valores siguen sin repetirse', async function () {
      const producto = await prisma.producto.findFirstOrThrow({
        where: { empresaId: EMPRESA_INICIAL_ID, codigo: valoresA.productoCodigo },
      });
      const errores = await repetirEn(EMPRESA_INICIAL_ID, producto.categoriaId, producto.id);

      expect(restricciones(errores)).toEqual(ESPERADAS);
    });

    it('el nombre de categoría sigue siendo único sin distinguir mayúsculas solo dentro de cada empresa', async function () {
      const nombre = 'Colisión De Mayúsculas';
      await prisma.categoria.create({ data: { empresaId: EMPRESA_INICIAL_ID, nombre } });
      try {
        await prisma.categoria.create({
          data: { empresaId: semilla.empresaId, nombre: nombre.toLocaleUpperCase('es') },
        });
        const error = await errorDe(
          prisma.categoria.create({
            data: { empresaId: EMPRESA_INICIAL_ID, nombre: nombre.toLocaleLowerCase('es') },
          }),
        );

        expect(restriccionUnica(error)).toEqual(ESPERADAS.categoria);
      } finally {
        await prisma.categoria.deleteMany({
          where: { empresaId: EMPRESA_INICIAL_ID, nombre },
        });
      }
    });
  });

  describe('llaves foráneas hacia registros padre de la misma empresa', function () {
    it('cubre las llaves entre tablas de negocio', async function () {
      const llaves = await prisma.$queryRawUnsafe<{ nombre: string }[]>(
        `SELECT c."conname" AS "nombre" FROM pg_constraint c
         WHERE c."contype" = 'f' AND c."connamespace" = 'public'::regnamespace
           AND c."confrelid" NOT IN ('empresas'::regclass, 'usuarios'::regclass)
           AND c."conrelid" NOT IN ('usuarios'::regclass,
             'usuario_permisos_historial'::regclass, 'suscripciones_push'::regclass,
             'roles'::regclass, 'rol_permisos'::regclass, 'roles_historial'::regclass,
             'verificaciones_correo_operador'::regclass, 'sesiones_operador'::regclass,
             'factores_totp_operador'::regclass, 'codigos_recuperacion_operador'::regclass,
             'passkeys_operador'::regclass, 'desafios_webauthn_operador'::regclass,
             'cambios_subdominio_empresa'::regclass, 'invitaciones_dueno'::regclass,
             'eventos_estado_empresa'::regclass, 'codigos_empresa'::regclass,
             'aprobaciones_reclamo_operador'::regclass,
             'aprobaciones_correccion_operador'::regclass,
             'aprobaciones_recuperacion_operador'::regclass,
             'reanudaciones_cola_correo'::regclass, 'suscripciones'::regclass,
             'cobros_suscripcion'::regclass, 'saldos_suscripcion'::regclass,
             'avisos_suscripcion'::regclass, 'terminaciones_suscripcion'::regclass)
           AND c."confrelid" <> 'reanudaciones_cola_correo'::regclass
           AND c."confrelid" <> 'operadores_plataforma'::regclass
         ORDER BY c."conname"::text COLLATE "C"`,
      );

      expect(
        llaves.map(function (fila) {
          return fila.nombre;
        }),
      ).toEqual(
        [
          ...CASOS_LLAVE.map(function (caso) {
            return caso.llave;
          }),
          LLAVE_DE_REEMPLAZO,
        ].sort(),
      );
    });

    it.each(
      CASOS_LLAVE.map(function (caso, indice) {
        return { llave: caso.llave, caso, indice };
      }),
    )(
      '$llave rechaza una fila de B que apunta a un padre de A y acepta el padre de B',
      async function ({ caso, indice }) {
        await enTransaccionSqlRevertida(async function (cliente) {
          const cadenaA = await crearCadena(cliente, EMPRESA_INICIAL_ID, usuarioA, `A${indice}`);
          const cadenaB = await crearCadena(
            cliente,
            semilla.empresaId,
            semilla.usuarios.dueno.id,
            `B${indice}`,
          );

          const cruzada = await caso.fila(cliente, cadenaA, cadenaB, 1000 + indice);
          const error = await intentar(cliente, function () {
            return insertar(cliente, caso.tabla, cruzada);
          });
          const propia = await caso.fila(cliente, cadenaB, cadenaB, 2000 + indice);
          const control = await intentar(cliente, function () {
            return insertar(cliente, caso.tabla, propia);
          });

          expect(error?.code).toBe(CODIGO_LLAVE_FORANEA);
          expect(caso.admitidas ?? [caso.llave]).toContain(error?.constraint);
          expect(control).toBeNull();
        });
      },
    );

    it(`${LLAVE_DE_REEMPLAZO} rechaza un reemplazo de otra empresa, también sin el trigger`, async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        const cadenaA = await crearCadena(cliente, EMPRESA_INICIAL_ID, usuarioA, 'Reemplazo A');
        const cadenaB = await crearCadena(
          cliente,
          semilla.empresaId,
          semilla.usuarios.dueno.id,
          'Reemplazo B',
        );
        await cliente.query('ALTER TABLE correos_recuperacion_cuenta DISABLE TRIGGER USER');
        const error = await intentar(cliente, function () {
          return cliente.query(
            `UPDATE correos_recuperacion_cuenta SET anulado_en = NULL, verificado_en = creado_en,
               disponible_desde = creado_en + interval '24 hours', vigente_hasta = creado_en,
               reemplazado_por_id = $1 WHERE id = $2`,
            [cadenaA.correoRecuperacion.id, cadenaB.correoRecuperacion.id],
          );
        });

        expect(error?.code).toBe(CODIGO_LLAVE_FORANEA);
        expect(error?.constraint).toBe(LLAVE_DE_REEMPLAZO);
      });
    });

    it('ubicaciones_cuarto_fkey conserva ON UPDATE CASCADE dentro de la empresa y ON DELETE RESTRICT', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        const cadenaB = await crearCadena(
          cliente,
          semilla.empresaId,
          semilla.usuarios.dueno.id,
          'Cascada',
        );
        const cuartoA = await insertar(cliente, 'cuartos', {
          empresa_id: EMPRESA_INICIAL_ID,
          nombre: cadenaB.cuarto.nombre,
        });
        const cajaA = await insertar(cliente, 'ubicaciones', {
          empresa_id: EMPRESA_INICIAL_ID,
          cuarto: cuartoA.nombre,
          caja: cadenaB.ubicacion.caja,
        });

        await cliente.query('UPDATE "cuartos" SET "nombre" = $1 WHERE "id" = $2', [
          'Cuarto renombrado en B',
          cadenaB.cuarto.id,
        ]);
        const borrado = await intentar(cliente, function () {
          return cliente.query('DELETE FROM "cuartos" WHERE "id" = $1', [cadenaB.cuarto.id]);
        });
        const { rows } = await cliente.query<{ id: number; cuarto: string }>(
          'SELECT "id", "cuarto" FROM "ubicaciones" WHERE "id" = ANY ($1::int[]) ORDER BY "id"',
          [[cadenaB.ubicacion.id, cajaA.id]],
        );

        expect(rows).toEqual([
          { id: cadenaB.ubicacion.id, cuarto: 'Cuarto renombrado en B' },
          { id: cajaA.id, cuarto: cuartoA.nombre },
        ]);
        expect(borrado?.code).toBe(CODIGO_LLAVE_FORANEA);
        expect(borrado?.constraint).toBe('ubicaciones_cuarto_fkey');
      });
    });
  });
});
