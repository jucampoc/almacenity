import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { RespuestaInicioSesion, UsuarioResumen } from '@almacenity/tipos';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { AppModule } from './../src/app.module';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import { AlertasService } from './../src/comun/alertas/alertas.service';
import {
  CORREO_TRANSACCIONAL,
  ErrorCorreoTransaccional,
} from './../src/comun/correo/correo-transaccional';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { calcularHashToken } from './../src/plataforma/verificacion-correo/token-verificacion';
import { verificarContrasenaCuenta } from './../src/seguridad/contrasenas/contrasena-cuenta';
import {
  MENSAJE_CAMBIO_CORREO_SOLICITADO,
  MENSAJE_CORREO_CAMBIADO,
  MENSAJE_INVITACION_ANULADA,
  MENSAJE_INVITACION_SOLICITADA,
  MENSAJE_RESTABLECIMIENTO_INICIADO,
  MENSAJE_RESTABLECIMIENTO_SOLICITADO,
} from './../src/seguridad/cuentas/mensajes-cuentas';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { MENSAJE_ENLACE_NO_VALIDO } from './../src/seguridad/enlaces/mensajes-enlaces';
import {
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import {
  cookieDeSesionCentral,
  datosActivacion,
  enlaceRecibido,
  entrarCentral,
  mensajesPara,
  peticionCentral,
  type SesionCentral,
} from './cuentas-e2e';
import { hostDeEmpresa } from './dominio-e2e';
import { desactivarMfaAutomatico, reactivarMfaAutomatico } from './mfa-automatico-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const PREFIJO = '3990177';
const DOMINIO_CORREO = 'cuentas-e2e.prueba';
const CONTRASENA = 'clave-cuentas-e2e-1';
const CONTRASENA_NUEVA = 'clave-cuentas-e2e-nueva';
const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const HORA_MS = 60 * 60_000;
const HOST_PRINCIPAL = hostDeEmpresa('principal');

function correoNuevo(prefijo = 'persona'): string {
  return `${prefijo}.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
}

describe('Alta, restablecimiento y cambio de correo de cuentas de empresa (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let buzon: BuzonLocalCorreo;
  let tareas: TareasCuentasService;
  let codigoEmpresa: string;
  let semillaB: SemillaEmpresaB;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenAdminTienda: string;
  let tokenDesarrollador: string;
  let idDueno: number;
  let idOtroAdminTienda: number;
  let telefonos = 0;

  async function entrar(telefono: string, contrasena = CONTRASENA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('Host', HOST_PRINCIPAL)
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, metodo: 'get' | 'post' | 'patch' | 'put', ruta: string) {
    return request(app.getHttpServer())
      [metodo](`/api/seguridad${ruta}`)
      .set('Host', HOST_PRINCIPAL)
      .set('Authorization', `Bearer ${token}`);
  }

  async function crearUsuario(rol: RolDeSemilla, opciones: { correo?: string } = {}) {
    telefonos += 1;
    const telefono = `${PREFIJO}${String(telefonos).padStart(3, '0')}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Cuentas e2e ${telefonos}`,
        telefono,
        correo: opciones.correo ?? null,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA, 4),
      },
    });
    if (opciones.correo) {
      await poolPropietario().query(
        'UPDATE usuarios SET correo_verificado_en = now() WHERE id = $1',
        [usuario.id],
      );
    }
    return { id: usuario.id, telefono };
  }

  async function rolId(rol: RolDeSemilla): Promise<number> {
    return (await asignacionDeRol(rol)).rolId as number;
  }

  async function cuenta(id: number) {
    const { rows } = await poolPropietario().query<{
      correo: string | null;
      verificado: Date | null;
      activadaEn: Date | null;
      activo: boolean;
      contrasenaHash: string | null;
      rol: string;
      empresaId: number;
    }>(
      `SELECT u.correo, u.correo_verificado_en AS "verificado", u.activada_en AS "activadaEn",
              u.activo, u.contrasena_hash AS "contrasenaHash", r.rol_origen AS "rol",
              u.empresa_id AS "empresaId"
       FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE u.id = $1`,
      [id],
    );
    return rows[0];
  }

  async function enlacesDe(usuarioId: number, proposito: string) {
    const { rows } = await poolPropietario().query<{
      id: number;
      venceEn: Date;
      creadoEn: Date;
      usadoEn: Date | null;
      invalidadoEn: Date | null;
    }>(
      `SELECT id, vence_en AS "venceEn", creado_en AS "creadoEn", usado_en AS "usadoEn",
              invalidado_en AS "invalidadoEn"
       FROM enlaces_cuenta WHERE usuario_id = $1 AND proposito = $2 ORDER BY id`,
      [usuarioId, proposito],
    );
    return rows;
  }

  function invitarComoAdministrador(cuerpo: Record<string, unknown>, token = tokenDueno) {
    return como(token, 'post', '/usuarios/invitaciones').send({
      nombre: 'Persona invitada',
      ...cuerpo,
    });
  }

  async function idInvitado(correo: string): Promise<number> {
    await tareas.esperar();
    const { rows } = await poolPropietario().query<{ id: number }>(
      'SELECT id FROM usuarios WHERE empresa_id = 1 AND correo = $1',
      [correo],
    );
    expect(rows).toHaveLength(1);
    return rows[0].id;
  }

  function invitarComoTienda(cuerpo: Record<string, unknown>, token = tokenAdminTienda) {
    return como(token, 'post', '/empleados/invitaciones').send({
      nombre: 'Empleado invitado',
      ...cuerpo,
    });
  }

  function activar(enlace: { codigoEmpresa: string; token: string }, contrasena = CONTRASENA) {
    return peticionCentral(app, 'post', '/api/seguridad/activacion').send(
      datosActivacion(enlace, contrasena),
    );
  }

  async function invitarYActivar(rol: RolDeSemilla = 'encargada') {
    const correo = correoNuevo(rol);
    await invitarComoAdministrador({ correo, rolId: await rolId(rol) }).expect(202);
    const id = await idInvitado(correo);
    const activada = await activar(enlaceRecibido(buzon, correo)).expect(200);
    const sesion: SesionCentral = {
      cookie: cookieDeSesionCentral(activada) as string,
      codigoEmpresa,
    };
    return { id, correo, sesion };
  }

  function completarRestablecimiento(token: string, contrasena = CONTRASENA_NUEVA) {
    return peticionCentral(app, 'post', '/api/seguridad/restablecimiento/completar').send({
      codigoEmpresa,
      token,
      contrasena,
    });
  }

  async function limpiar() {
    const condicion = `(telefono LIKE '${PREFIJO}%' OR correo LIKE '%@${DOMINIO_CORREO}')`;
    for (const tabla of ['enlaces_cuenta', 'aceptaciones_cuenta', 'sesiones_cuenta']) {
      await poolPropietario().query(
        `DELETE FROM ${tabla} WHERE usuario_id IN (SELECT id FROM usuarios WHERE ${condicion})`,
      );
    }
    await poolPropietario().query(`DELETE FROM usuarios WHERE ${condicion}`);
  }

  beforeAll(async function () {
    buzon = new BuzonLocalCorreo('test');
    const modulo: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(buzon)
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    tareas = app.get(TareasCuentasService);
    prisma = clientePropietario();
    await limpiar();
    await limpiarEmpresaB(prisma);
    semillaB = await sembrarEmpresaB(prisma);
    const { rows } = await poolPropietario().query<{ codigo: string }>(
      'SELECT codigo_empresa AS codigo FROM empresas WHERE id = 1',
    );
    codigoEmpresa = rows[0].codigo;
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string, CONTRASENA_SEMILLA);
    tokenEncargada = await entrar('3000000001', CONTRASENA_SEMILLA);
    const adminTienda = await crearUsuario('administrador_tienda');
    tokenAdminTienda = await entrar(adminTienda.telefono);
    idOtroAdminTienda = (await crearUsuario('administrador_tienda')).id;
    const desarrollador = await crearUsuario('desarrollador');
    tokenDesarrollador = await entrar(desarrollador.telefono);
    const perfil = await como(tokenDueno, 'get', '/perfil').expect(200);
    idDueno = (perfil.body as { id: number }).id;
  });

  afterAll(async function () {
    await tareas.esperar();
    await limpiar();
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  describe('invitación de empleados', function () {
    it('el Administrador invita con el rol elegido: cuenta pendiente y enlace de 72 horas al correo', async function () {
      const correo = correoNuevo();
      const respuesta = await invitarComoAdministrador({
        correo: correo.toUpperCase(),
        rolId: await rolId('empacador'),
      }).expect(202);
      expect(respuesta.body).toEqual({ mensaje: MENSAJE_INVITACION_SOLICITADA });
      const id = await idInvitado(correo);
      const enlace = enlaceRecibido(buzon, correo);
      expect(enlace.ruta).toBe('/activar-cuenta');
      expect(enlace.codigoEmpresa).toBe(codigoEmpresa);
      expect(respuesta.text).not.toContain(enlace.token);
      const [fila] = await enlacesDe(id, 'invitacion_empleado');
      expect(fila.venceEn.getTime() - fila.creadoEn.getTime()).toBe(72 * HORA_MS);
      expect(await cuenta(id)).toMatchObject({
        rol: 'empacador',
        activo: false,
        activadaEn: null,
        contrasenaHash: null,
        verificado: null,
      });
    });

    it('al activar sin MFA verifica el correo, guarda Argon2id, registra las aceptaciones y abre la sesión', async function () {
      const { id, correo, sesion } = await invitarYActivar('encargada');
      const fila = await cuenta(id);
      expect(fila.activadaEn).not.toBeNull();
      expect(fila.activo).toBe(true);
      expect(fila.verificado).not.toBeNull();
      await expect(
        verificarContrasenaCuenta(CONTRASENA, fila.contrasenaHash),
      ).resolves.toMatchObject({ valida: true });
      const { rows } = await poolPropietario().query<{ finalidad: string }>(
        'SELECT a.finalidad::text AS finalidad FROM aceptaciones_cuenta a WHERE a.usuario_id = $1 ORDER BY a.finalidad',
        [id],
      );
      expect(
        rows.map(function (aceptacion) {
          return aceptacion.finalidad;
        }),
      ).toEqual(['terminos', 'aviso_tratamiento']);
      const perfil = await peticionCentral(app, 'get', '/api/seguridad/perfil', sesion).expect(200);
      expect(perfil.body).toMatchObject({ id, correo, correoVerificado: true });
      const enlace = enlaceRecibido(buzon, correo);
      await activar(enlace).expect(400);
      await entrarCentral(app, codigoEmpresa, correo, CONTRASENA).expect(200);
    });

    it('una invitación a un rol con gestión de cuentas solo se activa después del MFA', async function () {
      const correo = correoNuevo('tienda');
      await invitarComoAdministrador({
        correo,
        rolId: await rolId('administrador_tienda'),
      }).expect(202);
      const id = await idInvitado(correo);
      const enlace = enlaceRecibido(buzon, correo);
      const consulta = await peticionCentral(app, 'post', '/api/seguridad/activacion/consultar')
        .send({ codigoEmpresa, token: enlace.token })
        .expect(200);
      expect(consulta.body).toMatchObject({ requiereMfa: true });
      desactivarMfaAutomatico();
      let sinCompletar: request.Response;
      try {
        sinCompletar = await activar(enlace);
      } finally {
        reactivarMfaAutomatico();
      }
      expect(sinCompletar.status).toBe(200);
      expect((sinCompletar.body as { mfa?: { requiere: string } }).mfa?.requiere).toBe(
        'enrolamiento',
      );
      expect(cookieDeSesionCentral(sinCompletar)).toBeNull();
      expect((await cuenta(id)).activadaEn).toBeNull();
      await entrarCentral(app, codigoEmpresa, correo, CONTRASENA).expect(200);
      expect((await cuenta(id)).activadaEn).not.toBeNull();
      const { rows } = await poolPropietario().query(
        'SELECT 1 FROM mfa_totp_cuenta WHERE usuario_id = $1 AND confirmado_en IS NOT NULL',
        [id],
      );
      expect(rows).toHaveLength(1);
    });

    it('el Administrador de tienda solo invita con el rol «Empleado» y no puede elegir rol', async function () {
      const correo = correoNuevo('comun');
      await invitarComoTienda({ correo, rolId: await rolId('encargada') }).expect(400);
      await invitarComoTienda({ correo }).expect(202);
      const id = await idInvitado(correo);
      expect((await cuenta(id)).rol).toBe('empleado');
      await activar(enlaceRecibido(buzon, correo)).expect(200);
      const perfil = await entrarCentral(app, codigoEmpresa, correo, CONTRASENA).expect(200);
      expect(perfil.body).toMatchObject({ codigoEmpresa });
    });

    it('roles no invitables, de otra empresa o datos no admitidos se rechazan sin crear cuentas', async function () {
      const correo = correoNuevo('rechazo');
      await invitarComoAdministrador({ correo, rolId: await rolId('cliente') }).expect(400);
      await invitarComoAdministrador({
        correo,
        rolId: (await asignacionDeRol('encargada', semillaB.empresaId)).rolId,
      }).expect(400);
      await invitarComoAdministrador({
        correo,
        rolId: await rolId('encargada'),
        empresaId: 1,
      }).expect(400);
      await invitarComoAdministrador({
        correo,
        rolId: await rolId('encargada'),
        contrasena: 'x',
      }).expect(400);
      const { rows } = await poolPropietario().query('SELECT 1 FROM usuarios WHERE correo = $1', [
        correo,
      ]);
      expect(rows).toEqual([]);
    });

    it('una dirección en uso recibe la misma respuesta que una libre, en los dos alcances y sin invitación (D247)', async function () {
      const ajeno = correoNuevo('ajeno');
      const otra = await crearUsuario('encargada', { correo: ajeno });
      const sinVerificar = correoNuevo('sin-verificar');
      const pendiente = await crearUsuario('empacador', { correo: sinVerificar });
      await poolPropietario().query(
        'UPDATE usuarios SET activo = false, correo_verificado_en = NULL WHERE id = $1',
        [pendiente.id],
      );
      const rol = await rolId('empacador');
      for (const invitar of [
        function (correo: string) {
          return invitarComoAdministrador({ correo, rolId: rol });
        },
        function (correo: string) {
          return invitarComoTienda({ correo });
        },
      ]) {
        const libre = correoNuevo('libre');
        const conLibre = await invitar(libre);
        await idInvitado(libre);
        expect(mensajesPara(buzon, libre)).toHaveLength(1);
        for (const ocupado of [ajeno.toUpperCase(), sinVerificar]) {
          const conOcupado = await invitar(ocupado);
          await tareas.esperar();
          expect(conOcupado.status).toBe(202);
          expect(conOcupado.status).toBe(conLibre.status);
          expect(conOcupado.text).toBe(conLibre.text);
          expect(Object.keys(conOcupado.headers).sort()).toEqual(
            Object.keys(conLibre.headers).sort(),
          );
        }
      }
      for (const [correo, id] of [
        [ajeno, otra.id],
        [sinVerificar, pendiente.id],
      ] as const) {
        expect(mensajesPara(buzon, correo)).toEqual([]);
        expect(await idInvitado(correo)).toBe(id);
        expect(await enlacesDe(id, 'invitacion_empleado')).toEqual([]);
      }
    });

    it('dos invitaciones simultáneas al mismo correo responden igual y crean una sola cuenta (D247)', async function () {
      const correo = correoNuevo('simultanea');
      const rol = await rolId('empacador');
      const respuestas = await Promise.all([
        invitarComoAdministrador({ correo, rolId: rol }),
        invitarComoAdministrador({ correo, rolId: rol }),
      ]);
      expect([respuestas[0].status, respuestas[1].status]).toEqual([202, 202]);
      expect(respuestas[0].text).toBe(respuestas[1].text);
      const id = await idInvitado(correo);
      const vigentes = (await enlacesDe(id, 'invitacion_empleado')).filter(function (enlace) {
        return enlace.invalidadoEn === null;
      });
      expect(vigentes).toHaveLength(1);
    });

    it('repetir la invitación invalida el enlace anterior; anularla lo deja sin efecto y se puede volver a invitar (D248)', async function () {
      const correo = correoNuevo('repetida');
      await invitarComoAdministrador({ correo, rolId: await rolId('empacador') }).expect(202);
      const id = await idInvitado(correo);
      const primero = enlaceRecibido(buzon, correo);
      const repetida = await invitarComoAdministrador({
        correo: correo.toUpperCase(),
        rolId: await rolId('encargada'),
      }).expect(202);
      expect(repetida.body).toEqual({ mensaje: MENSAJE_INVITACION_SOLICITADA });
      expect(await idInvitado(correo)).toBe(id);
      const segundo = enlaceRecibido(buzon, correo);
      expect(segundo.token).not.toBe(primero.token);
      expect((await cuenta(id)).rol).toBe('encargada');
      await activar(primero).expect(400);

      await como(tokenDueno, 'post', '/usuarios/invitaciones/anular').send({ correo }).expect(202);
      await tareas.esperar();
      await activar(segundo).expect(400);
      expect((await cuenta(id)).activadaEn).toBeNull();

      await invitarComoTienda({ correo }).expect(202);
      await tareas.esperar();
      expect((await cuenta(id)).rol).toBe('empleado');
      await activar(enlaceRecibido(buzon, correo)).expect(200);

      await como(tokenDueno, 'post', '/usuarios/invitaciones/anular').send({ correo }).expect(202);
      await invitarComoAdministrador({ correo, rolId: await rolId('encargada') }).expect(202);
      await tareas.esperar();
      expect(await cuenta(id)).toMatchObject({ rol: 'empleado', activo: true });
      expect(await enlacesDe(id, 'invitacion_empleado')).toHaveLength(3);
    });

    it('ninguna vista distingue una invitación creada de una que no se creó (D248)', async function () {
      const ocupado = correoNuevo('vista-ocupada');
      await crearUsuario('administrador_tienda', { correo: ocupado });
      const libre = correoNuevo('vista-libre');
      const rolTemporal = (
        await como(tokenDueno, 'post', '/roles')
          .send({ nombre: `Rol ${randomBytes(4).toString('hex')}`, permisos: [] })
          .expect(201)
      ).body as { id: number };

      async function vistas() {
        const textos: string[] = [];
        for (const [token, ruta] of [
          [tokenAdminTienda, '/empleados'],
          [tokenAdminTienda, '/empleados?busqueda=Invitaci%C3%B3n%20vista'],
          [tokenAdminTienda, `/empleados?busqueda=${PREFIJO}9`],
          [tokenDueno, '/usuarios'],
          [tokenDueno, '/usuarios?busqueda=Invitaci%C3%B3n%20vista'],
          [tokenDueno, `/usuarios?rolId=${rolTemporal.id}`],
          [tokenDueno, '/roles'],
        ] as const) {
          const respuesta = await como(token, 'get', ruta).expect(200);
          textos.push(respuesta.text);
        }
        return textos;
      }

      const antes = await vistas();
      const nombre = 'Invitación vista';
      const respuestas: string[] = [];
      for (const [indice, correo] of [ocupado, libre].entries()) {
        const telefono = `${PREFIJO}9${indice}0`;
        for (const respuesta of [
          await invitarComoTienda({ correo, nombre, telefono }),
          await invitarComoAdministrador({ correo, nombre, telefono, rolId: rolTemporal.id }),
        ]) {
          await tareas.esperar();
          respuestas.push(`${respuesta.status} ${respuesta.text}`);
        }
        expect(await vistas()).toEqual(antes);
        const otra = await invitarComoTienda({ correo: correoNuevo('otra'), nombre, telefono });
        await tareas.esperar();
        respuestas.push(`${otra.status} ${otra.text}`);
      }
      expect(new Set(respuestas).size).toBe(1);
      expect(mensajesPara(buzon, ocupado)).toEqual([]);
      expect(mensajesPara(buzon, libre)).toHaveLength(2);
      expect(antes.join('')).not.toContain('pendienteActivacion');

      const id = await idInvitado(libre);
      const inexistente = 2_000_000_000;
      for (const [token, alcance] of [
        [tokenAdminTienda, '/empleados'],
        [tokenDueno, '/usuarios'],
      ] as const) {
        for (const [metodo, sufijo, cuerpo] of [
          ['get', '', undefined],
          ['patch', '', { activo: true }],
          ['patch', '', { nombre: 'Otro' }],
          ['post', '/restablecimiento', {}],
          ['post', '/invitacion', {}],
          ['post', '/invitacion/revocar', {}],
        ] as const) {
          const conPendiente = await como(token, metodo, `${alcance}/${id}${sufijo}`).send(cuerpo);
          const sinCuenta = await como(token, metodo, `${alcance}/${inexistente}${sufijo}`).send(
            cuerpo,
          );
          expect(conPendiente.status).toBe(404);
          expect(conPendiente.text.replaceAll(String(id), 'N')).toBe(
            sinCuenta.text.replaceAll(String(inexistente), 'N'),
          );
        }
      }
      for (const sufijo of ['', '/historial']) {
        await como(tokenDueno, 'get', `/usuarios/${id}/permisos${sufijo}`).expect(404);
      }

      await request(app.getHttpServer())
        .delete(`/api/seguridad/roles/${rolTemporal.id}`)
        .set('Host', HOST_PRINCIPAL)
        .set('Authorization', `Bearer ${tokenDueno}`)
        .expect(204);
      expect((await cuenta(id)).rol).toBe('empleado');
      await activar(enlaceRecibido(buzon, libre)).expect(200);
      const lista = await como(tokenAdminTienda, 'get', '/empleados').expect(200);
      expect(
        (lista.body as UsuarioResumen[]).some(function (empleado) {
          return empleado.id === id;
        }),
      ).toBe(true);
    });

    it('anular responde lo mismo con una pendiente, una cuenta activa, una fuera del alcance y ninguna (D248)', async function () {
      const pendiente = correoNuevo('anular');
      const administrativa = correoNuevo('anular-administrativa');
      await invitarComoTienda({ correo: pendiente }).expect(202);
      await invitarComoAdministrador({
        correo: administrativa,
        rolId: await rolId('administrador_tienda'),
      }).expect(202);
      await tareas.esperar();
      const activa = correoNuevo('anular-activa');
      await crearUsuario('encargada', { correo: activa });
      const respuestas = new Set<string>();
      for (const correo of [pendiente, activa, administrativa, correoNuevo('nadie')]) {
        const respuesta = await como(
          tokenAdminTienda,
          'post',
          '/empleados/invitaciones/anular',
        ).send({ correo });
        respuestas.add(`${respuesta.status} ${respuesta.text}`);
      }
      await tareas.esperar();
      expect([...respuestas]).toEqual([
        `202 ${JSON.stringify({ mensaje: MENSAJE_INVITACION_ANULADA })}`,
      ]);
      await activar(enlaceRecibido(buzon, pendiente)).expect(400);
      const [enlace] = await enlacesDe(await idInvitado(administrativa), 'invitacion_empleado');
      expect(enlace.invalidadoEn).toBeNull();
    });

    it('si el proveedor falla, quien invita recibe lo mismo y la alerta no lleva datos de la cuenta (D248)', async function () {
      const emitir = jest.spyOn(app.get(AlertasService), 'emitirAgrupada').mockReturnValue();
      const enviar = jest
        .spyOn(buzon, 'enviar')
        .mockRejectedValueOnce(new ErrorCorreoTransaccional('proveedor caído'));
      try {
        const correo = correoNuevo('sin-entrega');
        const respuesta = await invitarComoTienda({ correo }).expect(202);
        expect(respuesta.body).toEqual({ mensaje: MENSAJE_INVITACION_SOLICITADA });
        await tareas.esperar();
        expect(emitir.mock.calls).toEqual([
          [
            'tarea_cuentas_fallida',
            { tarea: 'invitación solicitada', causa: 'servicio_no_disponible' },
          ],
        ]);
        expect(mensajesPara(buzon, correo)).toEqual([]);
        await invitarComoTienda({ correo }).expect(202);
        await tareas.esperar();
        await activar(enlaceRecibido(buzon, correo)).expect(200);
      } finally {
        enviar.mockRestore();
        emitir.mockRestore();
      }
    });

    it('tres activaciones simultáneas: una sola consume el enlace', async function () {
      const correo = correoNuevo('carrera');
      await invitarComoAdministrador({ correo, rolId: await rolId('empacador') }).expect(202);
      await tareas.esperar();
      const enlace = enlaceRecibido(buzon, correo);
      const respuestas = await Promise.all([activar(enlace), activar(enlace), activar(enlace)]);
      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 400, 400]);
    });

    it('un enlace vencido no activa la cuenta', async function () {
      const correo = correoNuevo('vencida');
      await invitarComoAdministrador({
        correo,
        rolId: await rolId('empacador'),
      }).expect(202);
      const id = await idInvitado(correo);
      const [pendiente] = await enlacesDe(id, 'invitacion_empleado');
      await poolPropietario().query(
        'UPDATE enlaces_cuenta SET invalidado_en = now() WHERE id = $1',
        [pendiente.id],
      );
      const token = randomBytes(32).toString('base64url');
      await poolPropietario().query(
        `INSERT INTO enlaces_cuenta (empresa_id, usuario_id, proposito, correo, token_hash, creado_en, vence_en)
         VALUES (1, $1, 'invitacion_empleado', $2, $3, now() - interval '73 hours', now() - interval '1 hour')`,
        [id, correo, calcularHashToken(token)],
      );
      const respuesta = await activar({ codigoEmpresa, token }).expect(400);
      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_ENLACE_NO_VALIDO);
      expect(await cuenta(id)).toMatchObject({ activadaEn: null, verificado: null });
    });
  });

  describe('autorización y aislamiento', function () {
    it('el desarrollador y quien no administra cuentas reciben 403 en invitaciones y restablecimientos', async function () {
      const objetivo = await crearUsuario('empacador', { correo: correoNuevo('objetivo') });
      for (const token of [tokenDesarrollador, tokenEncargada]) {
        await invitarComoAdministrador(
          { correo: correoNuevo(), rolId: await rolId('empacador') },
          token,
        ).expect(403);
        await invitarComoTienda({ correo: correoNuevo() }, token).expect(403);
        await como(token, 'post', `/usuarios/${objetivo.id}/restablecimiento`).expect(403);
        await como(token, 'post', `/empleados/${objetivo.id}/restablecimiento`).expect(403);
      }
      await invitarComoAdministrador(
        { correo: correoNuevo(), rolId: await rolId('empacador') },
        tokenAdminTienda,
      ).expect(403);
      expect(await enlacesDe(objetivo.id, 'restablecimiento_contrasena')).toEqual([]);
    });

    it('las rutas heredadas de credenciales ya no existen, tampoco para el desarrollador', async function () {
      const objetivo = await crearUsuario('empacador');
      for (const token of [tokenDueno, tokenDesarrollador]) {
        await como(token, 'post', '/usuarios')
          .send({
            nombre: 'Heredado',
            telefono: `${PREFIJO}999`,
            contrasena: CONTRASENA,
            rolId: await rolId('empacador'),
          })
          .expect(404);
        await como(token, 'put', `/usuarios/${objetivo.id}/contrasena`)
          .send({ contrasena: 'elegida-por-otro' })
          .expect(404);
        await como(token, 'patch', `/usuarios/${objetivo.id}`)
          .send({ correo: correoNuevo('ajeno') })
          .expect(400);
      }
      await request(app.getHttpServer())
        .post('/api/seguridad/invitaciones/aceptar')
        .set('Host', HOST_PRINCIPAL)
        .send({ token: 'x', telefono: '3000000000', nombre: 'x', contrasena: CONTRASENA })
        .expect(404);
      await entrar(objetivo.telefono);
    });

    it('el Administrador de tienda solo alcanza empleados comunes', async function () {
      const comun = await crearUsuario('encargada', { correo: correoNuevo('comun') });
      await como(tokenAdminTienda, 'post', `/empleados/${comun.id}/restablecimiento`).expect(202);
      for (const id of [idDueno, idOtroAdminTienda]) {
        await como(tokenAdminTienda, 'post', `/empleados/${id}/restablecimiento`).expect(404);
      }
      const { rows } = await poolPropietario().query<{ id: number }>(
        "SELECT id FROM usuarios WHERE empresa_id = 1 AND clase = 'cliente' LIMIT 1",
      );
      await como(tokenAdminTienda, 'post', `/empleados/${rows[0].id}/restablecimiento`).expect(404);
      await como(tokenDueno, 'post', `/usuarios/${rows[0].id}/restablecimiento`).expect(404);
    });

    it('nadie alcanza cuentas de otra empresa', async function () {
      const ajeno = semillaB.usuarios.encargada.id;
      await como(tokenDueno, 'post', `/usuarios/${ajeno}/restablecimiento`).expect(404);
      await como(tokenAdminTienda, 'post', `/empleados/${ajeno}/restablecimiento`).expect(404);
      const { rows } = await poolPropietario().query(
        'SELECT 1 FROM enlaces_cuenta WHERE usuario_id = $1',
        [ajeno],
      );
      expect(rows).toEqual([]);
    });

    it('un enlace de una empresa no sirve con el código de otra', async function () {
      const objetivo = await crearUsuario('empacador', { correo: correoNuevo('codigo') });
      await como(tokenDueno, 'post', `/usuarios/${objetivo.id}/restablecimiento`).expect(202);
      const { rows } = await poolPropietario().query<{ codigo: string | null }>(
        'SELECT codigo_empresa AS codigo FROM empresas WHERE id = $1',
        [semillaB.empresaId],
      );
      const enlace = enlaceRecibido(buzon, (await cuenta(objetivo.id)).correo as string);
      await peticionCentral(app, 'post', '/api/seguridad/restablecimiento/completar')
        .send({
          codigoEmpresa: rows[0].codigo ?? 'sin-codigo',
          token: enlace.token,
          contrasena: 'x'.repeat(9),
        })
        .expect(400);
      const [fila] = await enlacesDe(objetivo.id, 'restablecimiento_contrasena');
      expect(fila.usadoEn).toBeNull();
    });
  });

  describe('restablecimiento', function () {
    it('iniciado por el Administrador: enlace de una hora al correo verificado, revoca sesiones y es de un solo uso', async function () {
      const correo = correoNuevo('restablecer');
      const objetivo = await crearUsuario('empacador', { correo });
      const ingreso = await entrarCentral(app, codigoEmpresa, correo, CONTRASENA).expect(200);
      const sesionObjetivo = {
        cookie: cookieDeSesionCentral(ingreso) as string,
        codigoEmpresa,
      };
      const respuesta = await como(
        tokenDueno,
        'post',
        `/usuarios/${objetivo.id}/restablecimiento`,
      ).expect(202);
      expect(respuesta.body).toEqual({ mensaje: MENSAJE_RESTABLECIMIENTO_INICIADO });
      const enlace = enlaceRecibido(buzon, correo);
      expect(enlace.ruta).toBe('/restablecer-contrasena');
      expect(respuesta.text).not.toContain(enlace.token);
      const [fila] = await enlacesDe(objetivo.id, 'restablecimiento_contrasena');
      expect(fila.venceEn.getTime() - fila.creadoEn.getTime()).toBe(HORA_MS);

      await peticionCentral(app, 'get', '/api/seguridad/perfil', sesionObjetivo).expect(200);
      const respuestas = await Promise.all([
        completarRestablecimiento(enlace.token),
        completarRestablecimiento(enlace.token, 'otra-clave-carrera'),
      ]);
      expect(
        respuestas
          .map(function (actual) {
            return actual.status;
          })
          .sort(),
      ).toEqual([200, 400]);
      await peticionCentral(app, 'get', '/api/seguridad/perfil', sesionObjetivo).expect(401);
      const ganadora = respuestas[0].status === 200 ? CONTRASENA_NUEVA : 'otra-clave-carrera';
      await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', HOST_PRINCIPAL)
        .send({ telefono: objetivo.telefono, contrasena: CONTRASENA })
        .expect(401);
      await entrar(objetivo.telefono, ganadora);
      await completarRestablecimiento(enlace.token).expect(400);
    });

    it('un restablecimiento nuevo invalida el anterior y el completado invalida el cambio de correo pendiente', async function () {
      const { id, correo, sesion } = await invitarYActivar('empacador');
      await peticionCentral(app, 'post', '/api/seguridad/perfil/correo', sesion)
        .send({ correoNuevo: correoNuevo('pendiente'), contrasena: CONTRASENA })
        .expect(202);
      await tareas.esperar();
      await como(tokenDueno, 'post', `/usuarios/${id}/restablecimiento`).expect(202);
      const primero = enlaceRecibido(buzon, correo);
      await como(tokenDueno, 'post', `/usuarios/${id}/restablecimiento`).expect(202);
      const segundo = enlaceRecibido(buzon, correo);
      expect(segundo.token).not.toBe(primero.token);
      await completarRestablecimiento(primero.token).expect(400);
      await completarRestablecimiento(segundo.token).expect(200);
      const [cambio] = await enlacesDe(id, 'cambio_correo');
      expect(cambio.invalidadoEn).not.toBeNull();
      await peticionCentral(app, 'get', '/api/seguridad/perfil', sesion).expect(401);
      await entrarCentral(app, codigoEmpresa, correo, CONTRASENA_NUEVA).expect(200);
    });

    it('sin correo verificado, pendiente o inactiva no se envía enlace', async function () {
      const sinVerificar = await crearUsuario('empacador');
      await poolPropietario().query('UPDATE usuarios SET correo = $2 WHERE id = $1', [
        sinVerificar.id,
        correoNuevo('sin-verificar'),
      ]);
      const antes = buzon.mensajes().length;
      await como(tokenDueno, 'post', `/usuarios/${sinVerificar.id}/restablecimiento`).expect(202);
      expect(buzon.mensajes()).toHaveLength(antes);

      const correoPendiente = correoNuevo('pendiente');
      await invitarComoAdministrador({
        correo: correoPendiente,
        rolId: await rolId('empacador'),
      }).expect(202);
      await como(
        tokenDueno,
        'post',
        `/usuarios/${await idInvitado(correoPendiente)}/restablecimiento`,
      ).expect(404);

      const inactiva = await crearUsuario('empacador', { correo: correoNuevo('inactiva') });
      await prisma.usuario.update({ where: { id: inactiva.id }, data: { activo: false } });
      await como(tokenDueno, 'post', `/usuarios/${inactiva.id}/restablecimiento`).expect(409);
    });

    it('la solicitud propia responde lo mismo exista o no la cuenta y solo envía a un correo verificado', async function () {
      const correo = correoNuevo('propia');
      const objetivo = await crearUsuario('empacador', { correo });
      const casos = [
        { codigoEmpresa, correo: correo.toUpperCase() },
        { codigoEmpresa, correo: correoNuevo('no-existe') },
        { codigoEmpresa: 'empresa-inexistente-e2e', correo },
      ];
      const antes = buzon.mensajes().length;
      for (const caso of casos) {
        const respuesta = await peticionCentral(app, 'post', '/api/seguridad/restablecimiento')
          .send(caso)
          .expect(202);
        expect(respuesta.body).toEqual({ mensaje: MENSAJE_RESTABLECIMIENTO_SOLICITADO });
      }
      await tareas.esperar();
      expect(buzon.mensajes()).toHaveLength(antes + 1);
      const enlace = enlaceRecibido(buzon, correo);
      await completarRestablecimiento(enlace.token).expect(200);
      await entrar(objetivo.telefono, CONTRASENA_NUEVA);
    });

    it('un enlace vencido no cambia la contraseña', async function () {
      const correo = correoNuevo('vencido');
      const objetivo = await crearUsuario('empacador', { correo });
      const token = randomBytes(32).toString('base64url');
      await poolPropietario().query(
        `INSERT INTO enlaces_cuenta (empresa_id, usuario_id, proposito, correo, token_hash, creado_en, vence_en)
         VALUES (1, $1, 'restablecimiento_contrasena', $2, $3, now() - interval '2 hours', now() - interval '1 hour')`,
        [objetivo.id, correo, calcularHashToken(token)],
      );
      await completarRestablecimiento(token).expect(400);
      await entrar(objetivo.telefono);
    });

    it('fuera del origen central no se solicita ni se completa', async function () {
      await request(app.getHttpServer())
        .post('/api/seguridad/restablecimiento')
        .set('Host', HOST_PRINCIPAL)
        .send({ codigoEmpresa, correo: correoNuevo() })
        .expect(function (respuesta) {
          expect(respuesta.status).toBeGreaterThanOrEqual(400);
        });
      await peticionCentral(app, 'post', '/api/seguridad/restablecimiento')
        .set('Origin', 'https://otro.prueba')
        .send({ codigoEmpresa, correo: correoNuevo() })
        .expect(403);
    });
  });

  describe('cambio del correo de acceso', function () {
    it('exige reautenticación, verifica el correo nuevo, avisa al anterior y solo cambia al confirmar', async function () {
      const { id, correo, sesion } = await invitarYActivar('empacador');
      const destino = correoNuevo('destino');
      await peticionCentral(app, 'post', '/api/seguridad/perfil/correo', sesion)
        .send({ correoNuevo: destino, contrasena: 'equivocada-123' })
        .expect(400);
      const solicitud = await peticionCentral(app, 'post', '/api/seguridad/perfil/correo', sesion)
        .send({ correoNuevo: destino, contrasena: CONTRASENA })
        .expect(202);
      expect(solicitud.body).toEqual({ mensaje: MENSAJE_CAMBIO_CORREO_SOLICITADO });
      await tareas.esperar();

      const enlace = enlaceRecibido(buzon, destino);
      expect(enlace.ruta).toBe('/confirmar-correo');
      const avisos = mensajesPara(buzon, correo);
      expect(avisos[avisos.length - 1].texto).not.toContain(enlace.token);
      expect(await cuenta(id)).toMatchObject({ correo });
      const [fila] = await enlacesDe(id, 'cambio_correo');
      expect(fila.venceEn.getTime() - fila.creadoEn.getTime()).toBe(HORA_MS);

      const confirmacion = await peticionCentral(
        app,
        'post',
        '/api/seguridad/correo-acceso/confirmar',
      )
        .send({ codigoEmpresa, token: enlace.token })
        .expect(200);
      expect(confirmacion.body).toEqual({ mensaje: MENSAJE_CORREO_CAMBIADO });
      await tareas.esperar();
      const actual = await cuenta(id);
      expect(actual.correo).toBe(destino);
      expect(actual.verificado).not.toBeNull();
      expect(mensajesPara(buzon, correo).length).toBeGreaterThan(avisos.length);
      await peticionCentral(app, 'get', '/api/seguridad/perfil', sesion).expect(401);
      await peticionCentral(app, 'post', '/api/seguridad/correo-acceso/confirmar')
        .send({ codigoEmpresa, token: enlace.token })
        .expect(400);
      await entrarCentral(app, codigoEmpresa, correo, CONTRASENA).expect(401);
      await entrarCentral(app, codigoEmpresa, destino, CONTRASENA).expect(200);
    });

    it('si la verificación falla o el enlace ya no vale, conserva el correo actual', async function () {
      const { id, correo, sesion } = await invitarYActivar('empacador');
      const destino = correoNuevo('fallido');
      await peticionCentral(app, 'post', '/api/seguridad/perfil/correo', sesion)
        .send({ correoNuevo: destino, contrasena: CONTRASENA })
        .expect(202);
      await tareas.esperar();
      const enlace = enlaceRecibido(buzon, destino);
      const [fila] = await enlacesDe(id, 'cambio_correo');
      await poolPropietario().query(
        'UPDATE enlaces_cuenta SET invalidado_en = now() WHERE id = $1',
        [fila.id],
      );
      await peticionCentral(app, 'post', '/api/seguridad/correo-acceso/confirmar')
        .send({ codigoEmpresa, token: enlace.token })
        .expect(400);
      expect(await cuenta(id)).toMatchObject({ correo });
      await peticionCentral(app, 'get', '/api/seguridad/perfil', sesion).expect(200);
    });

    it('un correo en uso responde igual y no envía nada; una cuenta con MFA exige el segundo factor', async function () {
      const { sesion } = await invitarYActivar('empacador');
      const ocupado = (await invitarYActivar('empacador')).correo;
      const antes = mensajesPara(buzon, ocupado).length;
      await peticionCentral(app, 'post', '/api/seguridad/perfil/correo', sesion)
        .send({ correoNuevo: ocupado, contrasena: CONTRASENA })
        .expect(202);
      await tareas.esperar();
      expect(mensajesPara(buzon, ocupado)).toHaveLength(antes);

      const correoTienda = correoNuevo('tienda-correo');
      await invitarComoAdministrador({
        correo: correoTienda,
        rolId: await rolId('administrador_tienda'),
      }).expect(202);
      await tareas.esperar();
      const activada = await activar(enlaceRecibido(buzon, correoTienda)).expect(200);
      const sesionTienda = {
        cookie: cookieDeSesionCentral(activada) as string,
        codigoEmpresa,
      };
      await peticionCentral(app, 'post', '/api/seguridad/perfil/correo', sesionTienda)
        .send({ correoNuevo: correoNuevo(), contrasena: CONTRASENA })
        .expect(400);
    });
  });

  describe('roles con gestión de cuentas', function () {
    it('asignar un rol administrativo revoca el acceso y el siguiente ingreso exige MFA', async function () {
      const empleado = await crearUsuario('encargada', { correo: correoNuevo('ascenso') });
      const token = await entrar(empleado.telefono);
      await como(tokenDueno, 'patch', `/usuarios/${empleado.id}`)
        .send({ rolId: await rolId('administrador_tienda') })
        .expect(200);
      await como(token, 'get', '/perfil').expect(401);
      desactivarMfaAutomatico();
      let ingreso: request.Response;
      try {
        ingreso = await request(app.getHttpServer())
          .post('/api/seguridad/iniciar-sesion')
          .set('Host', HOST_PRINCIPAL)
          .send({ telefono: empleado.telefono, contrasena: CONTRASENA });
      } finally {
        reactivarMfaAutomatico();
      }
      expect(ingreso.status).toBe(200);
      expect(ingreso.body as object).toHaveProperty('mfa');
      expect(ingreso.body as object).not.toHaveProperty('tokenAcceso');
      expect((ingreso.body as { usuario?: UsuarioResumen }).usuario).toBeUndefined();
    });
  });
});
