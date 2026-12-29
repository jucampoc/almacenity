import 'dotenv/config';
import { randomBytes, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type {
  ConfiguracionMayorista,
  PaginaCatalogo,
  PedidoCliente,
  TraspasoCompraEmitido,
  VarianteCarrito,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { SesionesCuentaService } from './../src/seguridad/sesiones/sesiones-cuenta.service';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import { aceptarTextosE2e, borrarAceptacionesE2e } from './cuentas-e2e';
import { HOST_CENTRAL_E2E, ORIGEN_CENTRAL_E2E, hostDeEmpresa } from './dominio-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const PREFIJO_TELEFONO = '3990199';
const CONFIGURACION = '/api/inventario/catalogo-mayorista';

interface Cuenta {
  empresaId: number;
  codigo: string;
  usuarioId: number;
  cookie: string;
}

describe('Catálogo mayorista (e2e)', function () {
  let app: NestExpressApplication;
  let duenoA: Cuenta;
  let duenoB: Cuenta;
  let encargadaA: Cuenta;
  let clienteA: Cuenta;
  let conPrecio: { productoId: number; varianteId: number };
  let sinPrecio: { productoId: number; varianteId: number };
  let telefonos = 0;
  const creadas: number[] = [];

  async function crearEmpresa(prefijo: string) {
    const codigo = `${prefijo}-${randomBytes(4).toString('hex')}`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, subdominio, codigo_empresa, actualizado_en)
       VALUES ($1, $1, $1, NULL, now()) RETURNING id`,
      [codigo],
    );
    const id = rows[0].id;
    creadas.push(id);
    await poolPropietario().query(
      `INSERT INTO codigos_empresa (codigo, empresa_id, origen) VALUES ($1, $2, 'alta')
       ON CONFLICT DO NOTHING`,
      [codigo, id],
    );
    await poolPropietario().query(
      'UPDATE empresas SET codigo_empresa = $1 WHERE id = $2 AND codigo_empresa IS NULL',
      [codigo, id],
    );
    return { empresaId: id, codigo };
  }

  async function crearCuenta(
    empresa: { empresaId: number; codigo: string },
    rol: 'dueno' | 'encargada' | 'cliente',
  ): Promise<Cuenta> {
    telefonos += 1;
    const usuario = await clientePropietario().usuario.create({
      data: {
        nombre: 'Cuenta mayorista e2e',
        telefono: `${PREFIJO_TELEFONO}${String(telefonos).padStart(3, '0')}`,
        ...(await asignacionDeRol(rol, empresa.empresaId)),
        contrasenaHash: 'sin-uso',
      },
    });
    await aceptarTextosE2e(usuario.id);
    const sesion = await app.get(SesionesCuentaService).crear({
      empresaId: empresa.empresaId,
      usuarioId: usuario.id,
      mfa: rol === 'dueno',
      agente: 'Prueba',
    });
    return {
      ...empresa,
      usuarioId: usuario.id,
      cookie: `__Host-almacenity_sesion_${empresa.codigo}=${sesion!.identificador}`,
    };
  }

  async function crearProducto(cuenta: Cuenta, codigo: string, precio: number) {
    const prisma = clientePropietario();
    const empresaId = cuenta.empresaId;
    const categoria = await prisma.categoria.create({
      data: { empresaId, nombre: `Categoría ${codigo}` },
    });
    const producto = await prisma.producto.create({
      data: { empresaId, codigo, nombre: `Producto ${codigo}`, categoriaId: categoria.id },
    });
    const variante = await prisma.variante.create({
      data: { empresaId, productoId: producto.id, nombre: 'Única', stockActual: 100 },
    });
    await prisma.precio.create({
      data: {
        empresaId,
        productoId: producto.id,
        precio,
        vigenteDesde: new Date(Date.now() - 60_000),
        usuarioId: cuenta.usuarioId,
      },
    });
    return { productoId: producto.id, varianteId: variante.id };
  }

  function central(metodo: 'get' | 'put' | 'post', ruta: string, cuenta?: Cuenta) {
    const peticion = request(app.getHttpServer())
      [metodo](ruta)
      .set('Host', HOST_CENTRAL_E2E)
      .set('Origin', ORIGEN_CENTRAL_E2E);
    return cuenta
      ? peticion.set('X-Almacenity-Empresa', cuenta.codigo).set('Cookie', cuenta.cookie)
      : peticion;
  }

  function tienda(ruta: string, cuenta = duenoA) {
    return request(app.getHttpServer()).get(ruta).set('Host', hostDeEmpresa(cuenta.codigo));
  }

  async function configurar(
    cuenta: Cuenta,
    cambios: Record<string, unknown> = {},
  ): Promise<ConfiguracionMayorista> {
    const respuesta = await central('put', CONFIGURACION, cuenta)
      .send({ activo: true, descuentoPorcentaje: 20, compraMinima: null, ...cambios })
      .expect(200);
    return respuesta.body as ConfiguracionMayorista;
  }

  function pedir(codigoMayorista: string | undefined, cantidad: number, precioEsperado: number) {
    return central('post', '/api/ventas/pedidos', clienteA).send({
      lineas: [{ varianteId: sinPrecio.varianteId, cantidad, precioEsperado }],
      claveIdempotencia: randomUUID(),
      codigoMayorista,
    });
  }

  beforeAll(async function () {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    const empresaA = await crearEmpresa('mayorista-a');
    duenoA = await crearCuenta(empresaA, 'dueno');
    encargadaA = await crearCuenta(empresaA, 'encargada');
    clienteA = await crearCuenta(empresaA, 'cliente');
    duenoB = await crearCuenta(await crearEmpresa('mayorista-b'), 'dueno');
    await clientePropietario().cliente.create({
      data: {
        empresaId: empresaA.empresaId,
        usuarioId: clienteA.usuarioId,
        nombre: 'Cliente mayorista e2e',
        direccion: 'Calle 1',
      },
    });
    conPrecio = await crearProducto(duenoA, 'MAY-1', 10000);
    sinPrecio = await crearProducto(duenoA, 'MAY-2', 5000);
  });

  afterAll(async function () {
    const donde = { where: { empresaId: { in: creadas } } };
    const prisma = clientePropietario();
    await prisma.pedidoDetalle.deleteMany(donde);
    await prisma.pedido.deleteMany(donde);
    await prisma.precio.deleteMany(donde);
    await prisma.variante.deleteMany(donde);
    await prisma.producto.deleteMany(donde);
    await prisma.categoria.deleteMany(donde);
    await prisma.cliente.deleteMany(donde);
    await borrarAceptacionesE2e(PREFIJO_TELEFONO);
    await borrarEmpresasDePrueba(creadas);
    await app.close();
  });

  it('nace apagado y solo lo gestiona el Administrador de la empresa', async function () {
    const inicial = await central('get', CONFIGURACION, duenoA).expect(200);
    expect(inicial.body).toEqual({
      activo: false,
      codigo: null,
      descuentoPorcentaje: null,
      compraMinima: null,
      productosConPrecio: 0,
    });
    for (const cuenta of [encargadaA, clienteA]) {
      await central('get', CONFIGURACION, cuenta).expect(403);
      await central('post', `${CONFIGURACION}/enlace`, cuenta).expect(403);
      await central('put', `${CONFIGURACION}/productos/${conPrecio.productoId}`, cuenta)
        .send({ precioMayorista: 1 })
        .expect(403);
    }
    await central('get', CONFIGURACION).expect(401);
  });

  it('valida el descuento, la compra mínima y el precio', async function () {
    for (const cambios of [
      { descuentoPorcentaje: 101 },
      { descuentoPorcentaje: undefined },
      { compraMinima: 0 },
      { compraMinima: '100' },
      { activo: 'si' },
    ]) {
      await central('put', CONFIGURACION, duenoA)
        .send({ activo: true, descuentoPorcentaje: 20, compraMinima: null, ...cambios })
        .expect(400);
    }
    await central('put', `${CONFIGURACION}/productos/${conPrecio.productoId}`, duenoA)
      .send({ precioMayorista: 0 })
      .expect(400);
  });

  it('muestra los precios mayoristas solo con el enlace', async function () {
    const { codigo } = await configurar(duenoA);
    const precio = await central(
      'put',
      `${CONFIGURACION}/productos/${conPrecio.productoId}`,
      duenoA,
    )
      .send({ precioMayorista: 6500 })
      .expect(200);
    expect(precio.body).toEqual({ precioMayorista: 6500, descuentoGeneral: 20 });

    const base = `/api/catalogo/mayorista/${codigo}`;
    const entrada = await tienda(base).expect(200);
    expect(entrada.body).toEqual({ compraMinima: null });
    expect(entrada.headers['x-robots-tag']).toBe('noindex');
    expect(entrada.headers['cache-control']).toBe('no-store');

    const mayorista = (await tienda(`${base}/productos`).expect(200)).body as PaginaCatalogo;
    expect(
      mayorista.productos.map(function (producto) {
        return [producto.codigo, producto.precio, producto.precioNormal];
      }),
    ).toEqual([
      ['MAY-1', 6500, 10000],
      ['MAY-2', 4000, 5000],
    ]);
    await tienda(`${base}/productos/${conPrecio.productoId}`).expect(200);
    expect((await tienda(`${base}/categorias`).expect(200)).body).toHaveLength(2);
    const variantes = await tienda(`${base}/variantes?ids=${sinPrecio.varianteId}`).expect(200);
    expect((variantes.body as VarianteCarrito[])[0].precio).toBe(4000);

    const normal = await tienda('/api/catalogo/productos').expect(200);
    expect(JSON.stringify(normal.body)).not.toMatch(/mayorista/i);
    expect((normal.body as PaginaCatalogo).productos[0].precio).toBe(10000);
    const ficha = await central(
      'get',
      `/api/inventario/productos/${conPrecio.productoId}`,
      encargadaA,
    ).expect(200);
    expect(JSON.stringify(ficha.body)).not.toMatch(/mayorista/i);
  });

  it('el enlace no sirve en otra empresa, apagado ni después de renovarlo', async function () {
    const { codigo } = await configurar(duenoA);
    await configurar(duenoB);
    const base = `/api/catalogo/mayorista/${codigo}`;
    await tienda(base, duenoB).expect(404);
    await tienda(`/api/catalogo/mayorista/${'0'.repeat(32)}`).expect(404);
    await tienda('/api/catalogo/mayorista/otro/productos').expect(404);
    await central('get', `${CONFIGURACION}/productos/${conPrecio.productoId}`, duenoB).expect(404);
    await central('put', `${CONFIGURACION}/productos/${conPrecio.productoId}`, duenoB)
      .send({ precioMayorista: 1 })
      .expect(404);

    await configurar(duenoA, { activo: false });
    await tienda(base).expect(404);
    await tienda(`${base}/productos`).expect(404);

    expect((await configurar(duenoA)).codigo).toBe(codigo);
    const renovado = await central('post', `${CONFIGURACION}/enlace`, duenoA).expect(200);
    const nuevo = (renovado.body as ConfiguracionMayorista).codigo;
    expect(nuevo).not.toBe(codigo);
    await tienda(base).expect(404);
    await tienda(`/api/catalogo/mayorista/${nuevo}`).expect(200);
  });

  it('la compra conserva el enlace mayorista hasta el dominio central', async function () {
    const { codigo } = await configurar(duenoA);
    const lineas = [{ varianteId: sinPrecio.varianteId, cantidad: 2 }];
    const emitir = function (codigoMayorista: string) {
      return request(app.getHttpServer())
        .post('/api/catalogo/compra/traspasos')
        .set('Host', hostDeEmpresa(duenoA.codigo))
        .send({ lineas, codigoMayorista });
    };
    await emitir('0'.repeat(32)).expect(404);
    await emitir('corto').expect(400);
    const emitido = (await emitir(codigo!).expect(201)).body as TraspasoCompraEmitido;
    const consumido = await central('post', '/api/ventas/compra/traspasos/consumir')
      .send({ codigoEmpresa: duenoA.codigo, token: new URL(emitido.url).hash.slice(1) })
      .expect(200);
    expect(consumido.body).toEqual({
      codigoEmpresa: duenoA.codigo,
      lineas,
      codigoMayorista: codigo,
    });
    const variantes = await central('post', '/api/ventas/compra/variantes')
      .send({
        codigoEmpresa: duenoA.codigo,
        ids: [sinPrecio.varianteId],
        codigoMayorista: codigo,
      })
      .expect(200);
    expect((variantes.body as VarianteCarrito[])[0].precio).toBe(4000);
  });

  it('crea el pedido con precio mayorista y respeta la compra mínima', async function () {
    const { codigo } = await configurar(duenoA, { compraMinima: 12000 });
    const corto = await pedir(codigo!, 2, 4000).expect(400);
    expect((corto.body as { message: string }).message).toMatch(/compra mínima.*12\.000/);
    await pedir(undefined, 3, 4000).expect(409);
    await pedir('0'.repeat(32), 3, 4000).expect(409);

    const creado = (await pedir(codigo!, 3, 4000).expect(201)).body as PedidoCliente;
    expect(creado).toMatchObject({ mayorista: true, total: 12000 });
    const normal = (await pedir(undefined, 1, 5000).expect(201)).body as PedidoCliente;
    expect(normal).toMatchObject({ mayorista: false, total: 5000 });

    const lista = await central('get', '/api/ventas/pedidos', encargadaA).expect(200);
    expect(
      (lista.body as { pedidos: { numero: number; mayorista: boolean }[] }).pedidos.map(
        function (pedido) {
          return [pedido.numero, pedido.mayorista];
        },
      ),
    ).toEqual([
      [normal.numero, false],
      [creado.numero, true],
    ]);
  });
});
