-- CreateEnum
CREATE TYPE "rol" AS ENUM ('dueno', 'encargada', 'empacador', 'distribuidor', 'cliente');

-- CreateEnum
CREATE TYPE "tipo_movimiento" AS ENUM ('entrada', 'salida', 'ajuste', 'devolucion', 'merma');

-- CreateEnum
CREATE TYPE "origen" AS ENUM ('persona', 'bot');

-- CreateEnum
CREATE TYPE "estado_pedido" AS ENUM ('pendiente', 'facturado', 'empacado', 'en_reparto', 'entregado', 'cancelado');

-- CreateEnum
CREATE TYPE "forma_pago" AS ENUM ('contado', 'financiado');

-- CreateEnum
CREATE TYPE "estado_factura" AS ENUM ('pendiente', 'pagada', 'anulada');

-- CreateEnum
CREATE TYPE "medio_pago" AS ENUM ('efectivo', 'transferencia');

-- CreateEnum
CREATE TYPE "estado_devolucion" AS ENUM ('pendiente', 'aprobada', 'rechazada');

-- CreateTable
CREATE TABLE "usuarios" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "telefono" TEXT NOT NULL,
    "correo" TEXT,
    "contrasena_hash" TEXT NOT NULL,
    "rol" "rol" NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clientes" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER,
    "nombre" TEXT NOT NULL,
    "telefono" TEXT NOT NULL,
    "direccion" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clientes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categorias" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "categorias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ubicaciones" (
    "id" SERIAL NOT NULL,
    "cuarto" TEXT NOT NULL,
    "caja" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ubicaciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "productos" (
    "id" SERIAL NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT,
    "categoria_id" INTEGER NOT NULL,
    "ubicacion_id" INTEGER,
    "maneja_variantes" BOOLEAN NOT NULL DEFAULT false,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "productos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "variantes" (
    "id" SERIAL NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "codigo" TEXT,
    "stock_actual" INTEGER NOT NULL DEFAULT 0,
    "stock_reservado" INTEGER NOT NULL DEFAULT 0,
    "stock_minimo" INTEGER NOT NULL DEFAULT 0,
    "costo_promedio" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "variantes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "producto_fotos" (
    "id" SERIAL NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "variante_id" INTEGER,
    "url" TEXT NOT NULL,
    "url_miniatura" TEXT NOT NULL,
    "principal" BOOLEAN NOT NULL DEFAULT false,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "producto_fotos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "precios" (
    "id" SERIAL NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "precio" DECIMAL(12,2) NOT NULL,
    "vigente_desde" TIMESTAMPTZ(3) NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "origen" "origen" NOT NULL DEFAULT 'persona',
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "precios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimientos_inventario" (
    "id" SERIAL NOT NULL,
    "variante_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "tipo" "tipo_movimiento" NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "costo_unitario" DECIMAL(12,2),
    "stock_resultante" INTEGER NOT NULL,
    "motivo" TEXT,
    "pedido_id" INTEGER,
    "origen" "origen" NOT NULL DEFAULT 'persona',
    "fecha" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "movimientos_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pedidos" (
    "id" SERIAL NOT NULL,
    "numero" SERIAL NOT NULL,
    "cliente_id" INTEGER NOT NULL,
    "distribuidor_id" INTEGER,
    "empacador_id" INTEGER,
    "creado_por" INTEGER NOT NULL,
    "estado" "estado_pedido" NOT NULL DEFAULT 'pendiente',
    "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "fecha_empaque" TIMESTAMPTZ(3),
    "fecha_entrega" TIMESTAMPTZ(3),
    "origen" "origen" NOT NULL DEFAULT 'persona',
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pedidos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pedido_detalles" (
    "id" SERIAL NOT NULL,
    "pedido_id" INTEGER NOT NULL,
    "variante_id" INTEGER NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "precio_unitario" DECIMAL(12,2) NOT NULL,
    "costo_unitario" DECIMAL(12,2) NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pedido_detalles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "facturas" (
    "id" SERIAL NOT NULL,
    "numero" SERIAL NOT NULL,
    "pedido_id" INTEGER NOT NULL,
    "fecha" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "forma_pago" "forma_pago" NOT NULL,
    "fecha_vencimiento" TIMESTAMPTZ(3),
    "total" DECIMAL(12,2) NOT NULL,
    "saldo" DECIMAL(12,2) NOT NULL,
    "estado" "estado_factura" NOT NULL DEFAULT 'pendiente',
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "facturas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pagos" (
    "id" SERIAL NOT NULL,
    "factura_id" INTEGER NOT NULL,
    "monto" DECIMAL(12,2) NOT NULL,
    "medio" "medio_pago" NOT NULL,
    "recibido_por" INTEGER NOT NULL,
    "confirmado" BOOLEAN NOT NULL DEFAULT false,
    "confirmado_por" INTEGER,
    "cuadre_id" INTEGER,
    "origen" "origen" NOT NULL DEFAULT 'persona',
    "fecha" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pagos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cuadres_efectivo" (
    "id" SERIAL NOT NULL,
    "distribuidor_id" INTEGER NOT NULL,
    "recibido_por" INTEGER NOT NULL,
    "fecha" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "monto_esperado" DECIMAL(12,2) NOT NULL,
    "monto_entregado" DECIMAL(12,2) NOT NULL,
    "diferencia" DECIMAL(12,2) NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cuadres_efectivo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devoluciones" (
    "id" SERIAL NOT NULL,
    "pedido_detalle_id" INTEGER NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "motivo" TEXT NOT NULL,
    "estado" "estado_devolucion" NOT NULL DEFAULT 'pendiente',
    "monto_credito" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "resuelto_por" INTEGER,
    "fecha_resolucion" TIMESTAMPTZ(3),
    "origen" "origen" NOT NULL DEFAULT 'persona',
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "devoluciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devolucion_fotos" (
    "id" SERIAL NOT NULL,
    "devolucion_id" INTEGER NOT NULL,
    "url" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "devolucion_fotos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_telefono_key" ON "usuarios"("telefono");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_correo_key" ON "usuarios"("correo");

-- CreateIndex
CREATE UNIQUE INDEX "clientes_usuario_id_key" ON "clientes"("usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "categorias_nombre_key" ON "categorias"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "ubicaciones_cuarto_caja_key" ON "ubicaciones"("cuarto", "caja");

-- CreateIndex
CREATE UNIQUE INDEX "productos_codigo_key" ON "productos"("codigo");

-- CreateIndex
CREATE INDEX "productos_categoria_id_idx" ON "productos"("categoria_id");

-- CreateIndex
CREATE INDEX "productos_ubicacion_id_idx" ON "productos"("ubicacion_id");

-- CreateIndex
CREATE UNIQUE INDEX "variantes_codigo_key" ON "variantes"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "variantes_producto_id_nombre_key" ON "variantes"("producto_id", "nombre");

-- CreateIndex
CREATE INDEX "producto_fotos_producto_id_idx" ON "producto_fotos"("producto_id");

-- CreateIndex
CREATE INDEX "producto_fotos_variante_id_idx" ON "producto_fotos"("variante_id");

-- CreateIndex
CREATE INDEX "precios_usuario_id_idx" ON "precios"("usuario_id");

-- CreateIndex
CREATE INDEX "precios_producto_id_vigente_desde_idx" ON "precios"("producto_id", "vigente_desde");

-- CreateIndex
CREATE INDEX "movimientos_inventario_usuario_id_idx" ON "movimientos_inventario"("usuario_id");

-- CreateIndex
CREATE INDEX "movimientos_inventario_pedido_id_idx" ON "movimientos_inventario"("pedido_id");

-- CreateIndex
CREATE INDEX "movimientos_inventario_variante_id_fecha_idx" ON "movimientos_inventario"("variante_id", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "pedidos_numero_key" ON "pedidos"("numero");

-- CreateIndex
CREATE INDEX "pedidos_cliente_id_idx" ON "pedidos"("cliente_id");

-- CreateIndex
CREATE INDEX "pedidos_distribuidor_id_idx" ON "pedidos"("distribuidor_id");

-- CreateIndex
CREATE INDEX "pedidos_empacador_id_idx" ON "pedidos"("empacador_id");

-- CreateIndex
CREATE INDEX "pedidos_creado_por_idx" ON "pedidos"("creado_por");

-- CreateIndex
CREATE INDEX "pedidos_estado_idx" ON "pedidos"("estado");

-- CreateIndex
CREATE INDEX "pedido_detalles_variante_id_idx" ON "pedido_detalles"("variante_id");

-- CreateIndex
CREATE UNIQUE INDEX "pedido_detalles_pedido_id_variante_id_key" ON "pedido_detalles"("pedido_id", "variante_id");

-- CreateIndex
CREATE UNIQUE INDEX "facturas_numero_key" ON "facturas"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "facturas_pedido_id_key" ON "facturas"("pedido_id");

-- CreateIndex
CREATE INDEX "facturas_estado_idx" ON "facturas"("estado");

-- CreateIndex
CREATE INDEX "pagos_factura_id_idx" ON "pagos"("factura_id");

-- CreateIndex
CREATE INDEX "pagos_recibido_por_idx" ON "pagos"("recibido_por");

-- CreateIndex
CREATE INDEX "pagos_confirmado_por_idx" ON "pagos"("confirmado_por");

-- CreateIndex
CREATE INDEX "pagos_cuadre_id_idx" ON "pagos"("cuadre_id");

-- CreateIndex
CREATE INDEX "cuadres_efectivo_distribuidor_id_fecha_idx" ON "cuadres_efectivo"("distribuidor_id", "fecha");

-- CreateIndex
CREATE INDEX "cuadres_efectivo_recibido_por_idx" ON "cuadres_efectivo"("recibido_por");

-- CreateIndex
CREATE INDEX "devoluciones_pedido_detalle_id_idx" ON "devoluciones"("pedido_detalle_id");

-- CreateIndex
CREATE INDEX "devoluciones_resuelto_por_idx" ON "devoluciones"("resuelto_por");

-- CreateIndex
CREATE INDEX "devoluciones_estado_idx" ON "devoluciones"("estado");

-- CreateIndex
CREATE INDEX "devolucion_fotos_devolucion_id_idx" ON "devolucion_fotos"("devolucion_id");

-- AddForeignKey
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "categorias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_ubicacion_id_fkey" FOREIGN KEY ("ubicacion_id") REFERENCES "ubicaciones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variantes" ADD CONSTRAINT "variantes_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "producto_fotos" ADD CONSTRAINT "producto_fotos_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "producto_fotos" ADD CONSTRAINT "producto_fotos_variante_id_fkey" FOREIGN KEY ("variante_id") REFERENCES "variantes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "precios" ADD CONSTRAINT "precios_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "precios" ADD CONSTRAINT "precios_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_variante_id_fkey" FOREIGN KEY ("variante_id") REFERENCES "variantes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_distribuidor_id_fkey" FOREIGN KEY ("distribuidor_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_empacador_id_fkey" FOREIGN KEY ("empacador_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_creado_por_fkey" FOREIGN KEY ("creado_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedido_detalles" ADD CONSTRAINT "pedido_detalles_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedido_detalles" ADD CONSTRAINT "pedido_detalles_variante_id_fkey" FOREIGN KEY ("variante_id") REFERENCES "variantes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_factura_id_fkey" FOREIGN KEY ("factura_id") REFERENCES "facturas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_recibido_por_fkey" FOREIGN KEY ("recibido_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_confirmado_por_fkey" FOREIGN KEY ("confirmado_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_cuadre_id_fkey" FOREIGN KEY ("cuadre_id") REFERENCES "cuadres_efectivo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cuadres_efectivo" ADD CONSTRAINT "cuadres_efectivo_distribuidor_id_fkey" FOREIGN KEY ("distribuidor_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cuadres_efectivo" ADD CONSTRAINT "cuadres_efectivo_recibido_por_fkey" FOREIGN KEY ("recibido_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_pedido_detalle_id_fkey" FOREIGN KEY ("pedido_detalle_id") REFERENCES "pedido_detalles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_resuelto_por_fkey" FOREIGN KEY ("resuelto_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devolucion_fotos" ADD CONSTRAINT "devolucion_fotos_devolucion_id_fkey" FOREIGN KEY ("devolucion_id") REFERENCES "devoluciones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "variantes" ADD CONSTRAINT "variantes_stock_actual_no_negativo_check" CHECK ("stock_actual" >= 0);
ALTER TABLE "variantes" ADD CONSTRAINT "variantes_stock_reservado_no_negativo_check" CHECK ("stock_reservado" >= 0);
ALTER TABLE "variantes" ADD CONSTRAINT "variantes_stock_reservado_maximo_check" CHECK ("stock_reservado" <= "stock_actual");
ALTER TABLE "variantes" ADD CONSTRAINT "variantes_stock_minimo_no_negativo_check" CHECK ("stock_minimo" >= 0);
ALTER TABLE "variantes" ADD CONSTRAINT "variantes_costo_promedio_no_negativo_check" CHECK ("costo_promedio" >= 0);

ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_cantidad_distinta_de_cero_check" CHECK ("cantidad" <> 0);
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_stock_resultante_no_negativo_check" CHECK ("stock_resultante" >= 0);
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_costo_unitario_no_negativo_check" CHECK ("costo_unitario" IS NULL OR "costo_unitario" >= 0);

ALTER TABLE "precios" ADD CONSTRAINT "precios_precio_no_negativo_check" CHECK ("precio" >= 0);

ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_total_no_negativo_check" CHECK ("total" >= 0);

ALTER TABLE "pedido_detalles" ADD CONSTRAINT "pedido_detalles_cantidad_positiva_check" CHECK ("cantidad" > 0);
ALTER TABLE "pedido_detalles" ADD CONSTRAINT "pedido_detalles_precio_unitario_no_negativo_check" CHECK ("precio_unitario" >= 0);
ALTER TABLE "pedido_detalles" ADD CONSTRAINT "pedido_detalles_costo_unitario_no_negativo_check" CHECK ("costo_unitario" >= 0);

ALTER TABLE "facturas" ADD CONSTRAINT "facturas_total_no_negativo_check" CHECK ("total" >= 0);
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_saldo_no_negativo_check" CHECK ("saldo" >= 0);
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_saldo_maximo_check" CHECK ("saldo" <= "total");
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_financiada_con_vencimiento_check" CHECK ("forma_pago" <> 'financiado' OR "fecha_vencimiento" IS NOT NULL);

ALTER TABLE "pagos" ADD CONSTRAINT "pagos_monto_positivo_check" CHECK ("monto" > 0);

ALTER TABLE "cuadres_efectivo" ADD CONSTRAINT "cuadres_efectivo_monto_esperado_no_negativo_check" CHECK ("monto_esperado" >= 0);
ALTER TABLE "cuadres_efectivo" ADD CONSTRAINT "cuadres_efectivo_monto_entregado_no_negativo_check" CHECK ("monto_entregado" >= 0);
ALTER TABLE "cuadres_efectivo" ADD CONSTRAINT "cuadres_efectivo_diferencia_calculada_check" CHECK ("diferencia" = "monto_entregado" - "monto_esperado");

ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_cantidad_positiva_check" CHECK ("cantidad" > 0);
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_monto_credito_no_negativo_check" CHECK ("monto_credito" >= 0);
