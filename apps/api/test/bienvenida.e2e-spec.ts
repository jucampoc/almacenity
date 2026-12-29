import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
import request from 'supertest';
import {
  COLOR_BIENVENIDA_PREDETERMINADO,
  type EnlacesTienda,
  type PaginaBienvenidaEditable,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { SesionesCuentaService } from './../src/seguridad/sesiones/sesiones-cuenta.service';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import { aceptarTextosE2e, borrarAceptacionesE2e } from './cuentas-e2e';
import { HOST_CENTRAL_E2E, ORIGEN_CENTRAL_E2E, hostDeEmpresa } from './dominio-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const PREFIJO_TELEFONO = '3990177';
const BIENVENIDA = '/api/inventario/pagina-bienvenida';
const ENLACES = '/api/inventario/enlaces-tienda';

interface Empresa {
  id: number;
  codigo: string;
}

interface Cuenta extends Empresa {
  usuarioId: number;
  cookie: string;
}

describe('Página de bienvenida y dirección de la empresa (e2e)', function () {
  let app: NestExpressApplication;
  let duenoA: Cuenta;
  let duenoB: Cuenta;
  let encargadaA: Cuenta;
  let telefonos = 0;
  const creadas: number[] = [];

  function nombreLibre(prefijo: string): string {
    return `${prefijo}-${randomBytes(4).toString('hex')}`;
  }

  async function crearEmpresa(prefijo: string): Promise<Empresa> {
    const codigo = nombreLibre(prefijo);
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, subdominio, actualizado_en)
       VALUES ($2, $1, $1, now()) RETURNING id`,
      [codigo, `Empresa ${prefijo}`],
    );
    creadas.push(rows[0].id);
    return { id: rows[0].id, codigo };
  }

  async function crearCuenta(empresa: Empresa, rol: 'dueno' | 'encargada'): Promise<Cuenta> {
    telefonos += 1;
    const usuario = await clientePropietario().usuario.create({
      data: {
        nombre: 'Cuenta de bienvenida e2e',
        telefono: `${PREFIJO_TELEFONO}${String(telefonos).padStart(3, '0')}`,
        ...(await asignacionDeRol(rol, empresa.id)),
        contrasenaHash: 'sin-uso',
      },
    });
    await aceptarTextosE2e(usuario.id);
    const sesion = await app.get(SesionesCuentaService).crear({
      empresaId: empresa.id,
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

  function privada(
    metodo: 'get' | 'put' | 'post' | 'patch' | 'delete',
    ruta: string,
    cuenta: Cuenta,
  ) {
    return request(app.getHttpServer())
      [metodo](ruta)
      .set('Host', HOST_CENTRAL_E2E)
      .set('Origin', ORIGEN_CENTRAL_E2E)
      .set('X-Almacenity-Empresa', cuenta.codigo)
      .set('Cookie', cuenta.cookie);
  }

  function publica(ruta: string, subdominio: string) {
    return request(app.getHttpServer()).get(ruta).set('Host', hostDeEmpresa(subdominio));
  }

  async function subdominioDe(empresa: Empresa): Promise<string> {
    const { rows } = await poolPropietario().query<{ subdominio: string }>(
      'SELECT subdominio FROM empresas WHERE id = $1',
      [empresa.id],
    );
    return rows[0].subdominio;
  }

  function cambiar(cuenta: Cuenta, subdominio: string) {
    return privada('patch', `${ENLACES}/subdominio`, cuenta).send({ subdominio });
  }

  beforeAll(async function () {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    const empresaA = await crearEmpresa('bienvenida-a');
    duenoA = await crearCuenta(empresaA, 'dueno');
    encargadaA = await crearCuenta(empresaA, 'encargada');
    duenoB = await crearCuenta(await crearEmpresa('bienvenida-b'), 'dueno');
  });

  afterAll(async function () {
    await borrarAceptacionesE2e(PREFIJO_TELEFONO);
    await borrarEmpresasDePrueba(creadas);
    await app.close();
  });

  it('sin configurar, publica el nombre, el color inicial y el catálogo', async function () {
    const respuesta = await publica('/api/catalogo/bienvenida', duenoA.codigo).expect(200);
    expect(respuesta.body).toEqual({
      nombre: 'Empresa bienvenida-a',
      logoUrl: null,
      color: COLOR_BIENVENIDA_PREDETERMINADO,
      mostrarCatalogo: true,
      enlaces: [],
    });
    await publica('/api/catalogo/bienvenida', 'no-existe').expect(404);
  });

  it('cada Administrador guarda y ve solo la página de su empresa', async function () {
    const guardada = await privada('put', BIENVENIDA, duenoA)
      .send({
        color: '#AA3366',
        mostrarCatalogo: false,
        enlaces: [
          { red: 'tiktok', destino: 'tiktok.com/@tienda' },
          { red: 'whatsapp', destino: '+57 300 123 4567' },
        ],
      })
      .expect(200);
    expect(guardada.body).toMatchObject({
      color: '#aa3366',
      mostrarCatalogo: false,
      enlaces: [
        { red: 'tiktok', destino: 'https://tiktok.com/@tienda', titulo: null },
        { red: 'whatsapp', destino: '573001234567', titulo: null },
      ],
    });

    const visible = await publica('/api/catalogo/bienvenida', duenoA.codigo).expect(200);
    expect(visible.body).toMatchObject({
      color: '#aa3366',
      mostrarCatalogo: false,
      enlaces: [
        { red: 'tiktok', titulo: 'TikTok', url: 'https://tiktok.com/@tienda' },
        { red: 'whatsapp', titulo: 'WhatsApp', url: 'https://wa.me/573001234567' },
      ],
    });
    const deB = await privada('get', BIENVENIDA, duenoB).expect(200);
    expect(deB.body).toMatchObject({ nombre: 'Empresa bienvenida-b', enlaces: [] });
  });

  it('rechaza colores, redes y direcciones no admitidas', async function () {
    const base = { color: '#aa3366', mostrarCatalogo: true, enlaces: [] };
    for (const cuerpo of [
      { ...base, color: 'red' },
      { ...base, enlaces: [{ red: 'otra-red', destino: 'https://ejemplo.test' }] },
      { ...base, enlaces: [{ red: 'facebook', destino: 'https://ejemplo.test' }] },
      { ...base, enlaces: [{ red: 'otro', titulo: 'X', destino: 'javascript:alert(1)' }] },
      { ...base, enlaces: Array(11).fill({ red: 'whatsapp', destino: '573001234567' }) },
    ]) {
      await privada('put', BIENVENIDA, duenoA).send(cuerpo).expect(400);
    }
  });

  it('el logo se sirve en la tienda y en el origen central, y al cambiarlo queda por borrar', async function () {
    const imagen = await sharp({
      create: { width: 900, height: 600, channels: 4, background: '#aa3366' },
    })
      .png()
      .toBuffer();
    const primera = (
      await privada('post', `${BIENVENIDA}/logo`, duenoA).attach('logo', imagen, 'logo.png')
    ).body as PaginaBienvenidaEditable;
    expect(primera.logoUrl).toMatch(
      new RegExp(`^/api/archivos/empresas/${duenoA.id}/logos/${duenoA.id}/.+\\.webp$`),
    );
    expect(primera.color).toBe('#aa3366');
    const archivo = await publica(primera.logoUrl!, duenoA.codigo).expect(200);
    expect((await sharp(archivo.body as Buffer).metadata()).width).toBe(512);
    await request(app.getHttpServer())
      .get(primera.logoUrl!)
      .set('Host', HOST_CENTRAL_E2E)
      .expect(200);

    const segunda = (
      await privada('post', `${BIENVENIDA}/logo`, duenoA).attach('logo', imagen, 'logo.png')
    ).body as PaginaBienvenidaEditable;
    expect(segunda.logoUrl).not.toBe(primera.logoUrl);
    const quitado = await privada('delete', `${BIENVENIDA}/logo`, duenoA).expect(200);
    expect(quitado.body).toMatchObject({ logoUrl: null, color: '#aa3366' });
    const { rows } = await poolPropietario().query<{ clave: string; origen: string }>(
      'SELECT clave, origen::text FROM archivos_por_eliminar WHERE empresa_id = $1 ORDER BY clave',
      [duenoA.id],
    );
    expect(rows).toEqual(
      [primera.logoUrl!, segunda.logoUrl!]
        .map(function (url) {
          return { clave: url.replace('/api/archivos/', ''), origen: 'borrado' };
        })
        .sort(function (a, b) {
          return a.clave.localeCompare(b.clave);
        }),
    );
    await privada('post', `${BIENVENIDA}/logo`, duenoA).expect(400);
  });

  it('solo el Administrador de la empresa usa estas rutas', async function () {
    const logo = `${BIENVENIDA}/logo`;
    const cuerpo = { color: '#aa3366', mostrarCatalogo: true, enlaces: [] };
    await privada('get', ENLACES, encargadaA).expect(403);
    await cambiar(encargadaA, nombreLibre('ajena')).expect(403);
    await privada('get', BIENVENIDA, encargadaA).expect(403);
    await privada('put', BIENVENIDA, encargadaA).send(cuerpo).expect(403);
    await privada('post', logo, encargadaA).expect(403);
    await privada('delete', logo, encargadaA).expect(403);
    for (const ruta of [ENLACES, BIENVENIDA]) {
      await request(app.getHttpServer()).get(ruta).set('Host', HOST_CENTRAL_E2E).expect(401);
    }
  });

  it('cada Administrador recibe los enlaces de su empresa', async function () {
    for (const cuenta of [duenoA, duenoB]) {
      const enlaces = (await privada('get', ENLACES, cuenta).expect(200)).body as EnlacesTienda;
      expect(enlaces).toEqual({
        subdominio: cuenta.codigo,
        tienda: `https://${hostDeEmpresa(cuenta.codigo)}`,
        codigoMayorista: null,
        categorias: [],
      });
    }
  });

  it('la función rechaza a una cuenta de otra empresa', async function () {
    const cliente = await poolPropietario().connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [String(duenoA.id)]);
      const { rows } = await cliente.query<{ resultado: string | null }>(
        'SELECT cambiar_subdominio_propio($1, $2) AS resultado',
        [duenoB.usuarioId, nombreLibre('ajena')],
      );
      expect(rows[0].resultado).toBeNull();
    } finally {
      await cliente.query('ROLLBACK');
      cliente.release();
    }
  });

  it('el cambio de dirección mueve la tienda, conserva el código y queda registrado', async function () {
    const nuevo = nombreLibre('nueva');
    const respuesta = await cambiar(duenoA, ` ${nuevo.toUpperCase()} `).expect(200);
    expect(respuesta.body).toEqual({ subdominio: nuevo, cambiado: true });
    await publica('/api/catalogo/bienvenida', nuevo).expect(200);
    await publica('/api/catalogo/bienvenida', duenoA.codigo).expect(404);
    await privada('get', BIENVENIDA, duenoA).expect(200);
    expect((await cambiar(duenoA, nuevo).expect(200)).body).toEqual({
      subdominio: nuevo,
      cambiado: false,
    });
    const { rows } = await poolPropietario().query<Record<string, unknown>>(
      `SELECT usuario_id, operador_id, anterior, nuevo FROM cambios_subdominio_empresa
       WHERE empresa_id = $1`,
      [duenoA.id],
    );
    expect(rows).toEqual([
      { usuario_id: duenoA.usuarioId, operador_id: null, anterior: duenoA.codigo, nuevo },
    ]);
  });

  it('no admite direcciones inválidas, reservadas, en uso ni usadas antes por otra empresa', async function () {
    const antes = await subdominioDe(duenoB);
    for (const invalida of ['www', 'app', '-tienda', 'mi tienda', 'mi.tienda']) {
      await cambiar(duenoB, invalida).expect(400);
    }
    await cambiar(duenoB, await subdominioDe(duenoA)).expect(409);
    await cambiar(duenoB, duenoA.codigo).expect(409);
    expect(await subdominioDe(duenoB)).toBe(antes);
    await cambiar(duenoA, duenoA.codigo).expect(200);
  });
});
