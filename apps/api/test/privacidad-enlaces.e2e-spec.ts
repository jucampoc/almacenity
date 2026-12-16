import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { ConsoleLogger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import {
  CORREO_TRANSACCIONAL,
  type CorreoTransaccional,
  type MensajeTransaccional,
} from './../src/comun/correo/correo-transaccional';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { calcularHashToken } from './../src/plataforma/verificacion-correo/token-verificacion';
import { RegistroClientesRepository } from './../src/seguridad/registro-clientes/registro-clientes.repository';
import { peticionCentral } from './cuentas-e2e';
import { ORIGEN_CENTRAL_E2E, TEXTOS_LEGALES_E2E } from './dominio-e2e';
import { clientePropietario, poolPropietario } from './propietario';

const DOMINIO = 'privacidad-e2e.prueba';
const CONTRASENA = 'clave-del-cliente-1';
const PATRON_ENLACE = /https?:\/\/\S+/;

class ProveedorDoble implements CorreoTransaccional {
  readonly ambito = { tipo: 'instancia', identificador: 'doble' } as const;
  readonly mensajes: MensajeTransaccional[] = [];
  falla = false;

  enviar(mensaje: MensajeTransaccional): Promise<void> {
    this.mensajes.push(mensaje);
    return this.falla
      ? Promise.reject(new Error(`El proveedor devolvió: ${mensaje.texto}`))
      : Promise.resolve();
  }
}

describe('El token del enlace no sale por Host, registros ni Referer (D233, e2e)', function () {
  const proveedor = new ProveedorDoble();
  const salida: string[] = [];
  let app: NestExpressApplication;
  let codigoEmpresa: string;
  let direcciones = 0;

  function correoNuevo(): string {
    return `persona.${randomBytes(6).toString('hex')}@${DOMINIO}`;
  }

  function enviar(ruta: string, cuerpo: object) {
    direcciones += 1;
    return peticionCentral(app, 'post', `/api/seguridad/${ruta}`)
      .set('X-Forwarded-For', `203.0.113.${direcciones}`)
      .send({ codigoEmpresa, ...cuerpo });
  }

  async function registrar(correo: string): Promise<URL> {
    await enviar('registro-cliente', { correo }).expect(202);
    await app.get(TareasCuentasService).esperar();
    const { texto } = proveedor.mensajes[proveedor.mensajes.length - 1];
    return new URL((PATRON_ENLACE.exec(texto) as RegExpExecArray)[0]);
  }

  function verificar(token: string) {
    return enviar('registro-cliente/verificar', {
      token,
      nombre: 'Cliente ficticio',
      contrasena: CONTRASENA,
      aceptaciones: {
        terminos: TEXTOS_LEGALES_E2E.terminos,
        avisoTratamiento: TEXTOS_LEGALES_E2E.avisoTratamiento,
      },
    });
  }

  beforeAll(async function () {
    for (const flujo of [process.stdout, process.stderr]) {
      jest.spyOn(flujo, 'write').mockImplementation(function (texto: unknown) {
        salida.push(String(texto));
        return true;
      });
    }
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .setLogger(new ConsoleLogger())
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(proveedor)
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    const empresa = await clientePropietario().empresa.findUniqueOrThrow({ where: { id: 1 } });
    codigoEmpresa = empresa.codigoEmpresa as string;
  });

  afterAll(async function () {
    await app.close();
    jest.restoreAllMocks();
    for (const tabla of ['enlaces_cuenta', 'aceptaciones_cuenta', 'sesiones_cuenta']) {
      await poolPropietario().query(
        `DELETE FROM ${tabla} WHERE usuario_id IN (SELECT id FROM usuarios WHERE correo LIKE $1)`,
        [`%@${DOMINIO}`],
      );
    }
    await poolPropietario().query('DELETE FROM usuarios WHERE correo LIKE $1', [`%@${DOMINIO}`]);
  });

  it('el enlace usa siempre el origen central con https y lleva el token solo en el fragmento', async function () {
    const enlace = await registrar(correoNuevo());
    expect(enlace.origin).toBe(ORIGEN_CENTRAL_E2E);
    expect(enlace.protocol).toBe('https:');
    expect(Buffer.from(enlace.hash.slice(1), 'base64url')).toHaveLength(32);
    expect(`${enlace.pathname}${enlace.search}`).toBe(
      `/confirmar-registro?empresa=${codigoEmpresa}`,
    );
  });

  it.each([
    ['Host', 'atacante.ejemplo.test', 404],
    ['Origin', 'https://atacante.ejemplo.test', 403],
  ])('un %s ajeno se rechaza y no envía nada', async function (cabecera, valor, estado) {
    const antes = proveedor.mensajes.length;
    for (const ruta of ['registro-cliente', 'restablecimiento']) {
      await enviar(ruta, { correo: correoNuevo() }).set(cabecera, valor).expect(estado);
    }
    await app.get(TareasCuentasService).esperar();
    expect(proveedor.mensajes).toHaveLength(antes);
  });

  it('un encabezado reenviado falso no cambia el origen del enlace', async function () {
    await enviar('registro-cliente', { correo: correoNuevo() })
      .set('Forwarded', 'host=atacante.ejemplo.test;proto=http')
      .set('X-Original-Host', 'atacante.ejemplo.test')
      .expect(202);
    await app.get(TareasCuentasService).esperar();
    const { texto } = proveedor.mensajes[proveedor.mensajes.length - 1];
    expect(texto).toContain(`${ORIGEN_CENTRAL_E2E}/`);
    expect(texto).not.toContain('atacante');
  });

  it('el token no aparece en los registros ni en las respuestas, tampoco con errores inesperados', async function () {
    const correo = correoNuevo();
    const reemplazado = (await registrar(correo)).hash.slice(1);
    const token = (await registrar(correo)).hash.slice(1);
    const respuestas = [await verificar(reemplazado).expect(400)];

    const falla = jest
      .spyOn(app.get(RegistroClientesRepository), 'enEmpresa')
      .mockRejectedValueOnce(new Error('Fallo ficticio'));
    const inesperada = await verificar(token);
    falla.mockRestore();
    expect(inesperada.status).toBe(500);
    respuestas.push(inesperada, await verificar(token).expect(200), await verificar(token));

    proveedor.falla = true;
    const conFalla = (await registrar(correoNuevo())).hash.slice(1);
    proveedor.falla = false;

    const registros = salida.join('');
    expect(registros).toContain('Error no controlado en POST /api/seguridad/registro-cliente');
    expect(registros).toContain('registro de cliente');
    for (const secreto of [reemplazado, token, conFalla]) {
      expect(registros).not.toContain(secreto);
      expect(registros).not.toContain(calcularHashToken(secreto));
    }
    for (const respuesta of respuestas) {
      expect(respuesta.headers['referrer-policy']).toBe('no-referrer');
      const texto = `${JSON.stringify(respuesta.headers)}${respuesta.text}`;
      expect(texto).not.toContain(token);
      expect(texto).not.toContain(reemplazado);
    }
  });
});
