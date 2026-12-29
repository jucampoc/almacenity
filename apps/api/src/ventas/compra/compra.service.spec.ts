import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EmpresaPublica } from '../../comun/empresa-publica/empresa-publica.repository';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import type { CatalogoService } from '../../inventario/catalogo/catalogo.service';
import type { MayoristaService } from '../../inventario/mayorista/mayorista.service';
import type { CentralCuentasService } from '../../seguridad/cuentas/central-cuentas.service';
import type { PromocionesService } from '../../seguridad/promociones/promociones.service';
import type { OrigenCentralService } from '../../seguridad/sesiones/origen-central.service';
import type { ClientesRepository } from '../clientes/clientes.repository';
import type { CompraRepository } from './compra.repository';
import { CompraService, MENSAJE_COMPRA_SOLO_CLIENTES } from './compra.service';
import {
  MENSAJE_COMPRA_CENTRAL_NO_DISPONIBLE,
  MENSAJE_PERFIL_INACTIVO,
  MENSAJE_RESULTADO_NO_VALIDO,
  MENSAJE_TRASPASO_NO_VALIDO,
} from './reglas-compra';

const TX = { tx: true };
const EMPRESA: EmpresaPublica = {
  id: 4,
  activa: true,
  estadoOperativo: 'activa',
  whatsapp: null,
  codigoEmpresa: 'tienda',
};
const CONTEXTO = { hostname: 'app', origen: 'x', ip: '1', agente: '', cookies: undefined };

function usuario(clase: UsuarioAutenticado['clase']): UsuarioAutenticado {
  return {
    sub: 9,
    nombre: 'Ana',
    empresaId: 4,
    clase,
    rolAsignado: null,
    permisos: [],
  };
}

describe('CompraService', function () {
  const repositorio = {
    crearTraspaso: jest.fn(),
    consumirTraspaso: jest.fn(),
    enEmpresa: jest.fn(),
    perfilDeCuenta: jest.fn(),
    crearPerfil: jest.fn(),
    actualizarPerfil: jest.fn(),
    bloquearCuentaCliente: jest.fn(),
    tiendaDeEmpresa: jest.fn(),
    pedidoDelCliente: jest.fn(),
    emitirCodigoResultado: jest.fn(),
    consumirCodigoResultado: jest.fn(),
  };
  const clientes = {
    bloquearTelefono: jest.fn(),
    buscarActivoPorTelefono: jest.fn(),
    buscarClasePorTelefono: jest.fn(),
    registrarRechazoTelefono: jest.fn(),
  };
  const promociones = { texto: jest.fn(), exigirVersion: jest.fn(), autorizarPerfil: jest.fn() };
  const mayorista = { exigir: jest.fn() };
  const central = { exigir: jest.fn(), empresa: jest.fn() };
  const origenes: { origen: { origen: string } | null } = {
    origen: { origen: 'https://app.almacenity.test' },
  };
  let servicio: CompraService;

  beforeEach(function () {
    for (const simulado of [
      ...Object.values(repositorio),
      ...Object.values(clientes),
      ...Object.values(promociones),
    ]) {
      simulado.mockReset();
    }
    repositorio.bloquearCuentaCliente.mockResolvedValue(true);
    promociones.texto.mockReturnValue(null);
    central.exigir.mockReset();
    mayorista.exigir.mockReset();
    central.empresa.mockReset();
    origenes.origen = { origen: 'https://app.almacenity.test' };
    repositorio.enEmpresa.mockImplementation(function (
      operacion: (tx: unknown) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    servicio = new CompraService(
      repositorio as unknown as CompraRepository,
      clientes as unknown as ClientesRepository,
      central as unknown as CentralCuentasService,
      origenes as unknown as OrigenCentralService,
      {} as CatalogoService,
      promociones as unknown as PromocionesService,
      new ConfigService({
        DOMINIO_PUBLICO: 'almacenity.test',
        CENTRAL_ORIGEN: 'https://app.almacenity.test',
        LIMITES_CUENTAS_INICIO_SESION_POR_IP: '10',
      }),
      mayorista as unknown as MayoristaService,
    );
  });

  it('emite un traspaso de 5 minutos con el token solo en el fragmento y guarda su hash', async function () {
    repositorio.crearTraspaso.mockResolvedValue(new Date('2026-12-07T10:05:00Z'));

    const emitido = await servicio.emitirTraspaso(EMPRESA, {
      lineas: [{ varianteId: 3, cantidad: 2 }],
    });

    const url = new URL(emitido.url);
    expect(url.origin).toBe('https://app.almacenity.test');
    expect(url.searchParams.get('empresa')).toBe('tienda');
    const token = url.hash.slice(1);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const [empresaId, hash, lineas, codigoMayorista, vigencia] = repositorio.crearTraspaso.mock
      .calls[0] as [number, string, unknown, string | null, number];
    expect(empresaId).toBe(4);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
    expect(lineas).toEqual([{ varianteId: 3, cantidad: 2 }]);
    expect(codigoMayorista).toBeNull();
    expect(vigencia).toBe(5 * 60_000);
  });

  it('comprueba el enlace mayorista antes de emitir el traspaso y lo guarda con las líneas', async function () {
    const solicitud = {
      lineas: [{ varianteId: 3, cantidad: 2 }],
      codigoMayorista: 'a'.repeat(32),
    };
    mayorista.exigir.mockRejectedValueOnce(new NotFoundException());

    await expect(servicio.emitirTraspaso(EMPRESA, solicitud)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(repositorio.crearTraspaso).not.toHaveBeenCalled();

    repositorio.crearTraspaso.mockResolvedValue(new Date('2026-12-07T10:05:00Z'));
    await servicio.emitirTraspaso(EMPRESA, solicitud);
    expect(mayorista.exigir).toHaveBeenLastCalledWith(4, solicitud.codigoMayorista);
    expect(repositorio.crearTraspaso.mock.calls[0]).toContain(solicitud.codigoMayorista);
  });

  it.each([
    ['sin origen central', null, EMPRESA],
    [
      'sin código de empresa',
      { origen: 'https://app.almacenity.test' },
      { ...EMPRESA, codigoEmpresa: null },
    ],
    [
      'con la empresa suspendida',
      { origen: 'https://app.almacenity.test' },
      { ...EMPRESA, estadoOperativo: 'suspendida' },
    ],
  ])('no emite traspasos %s', async function (_caso, origen, empresa) {
    origenes.origen = origen;

    await expect(
      servicio.emitirTraspaso(empresa, {
        lineas: [{ varianteId: 1, cantidad: 1 }],
      }),
    ).rejects.toThrow(new ServiceUnavailableException(MENSAJE_COMPRA_CENTRAL_NO_DISPONIBLE));
    expect(repositorio.crearTraspaso).not.toHaveBeenCalled();
  });

  it('un traspaso con formato inválido, vencido, usado o de otra empresa responde el mismo 400', async function () {
    central.empresa.mockResolvedValue({ id: 4, codigoEmpresa: 'tienda' });
    await expect(
      servicio.consumirTraspaso({ codigoEmpresa: 'tienda', token: 'corto' }, CONTEXTO),
    ).rejects.toThrow(new BadRequestException(MENSAJE_TRASPASO_NO_VALIDO));
    expect(repositorio.consumirTraspaso).not.toHaveBeenCalled();

    repositorio.consumirTraspaso.mockResolvedValue(null);
    await expect(
      servicio.consumirTraspaso({ codigoEmpresa: 'tienda', token: 'a'.repeat(43) }, CONTEXTO),
    ).rejects.toThrow(new BadRequestException(MENSAJE_TRASPASO_NO_VALIDO));

    central.empresa.mockResolvedValue(null);
    await expect(
      servicio.consumirTraspaso({ codigoEmpresa: 'otra', token: 'a'.repeat(43) }, CONTEXTO),
    ).rejects.toThrow(new BadRequestException(MENSAJE_TRASPASO_NO_VALIDO));
  });

  it('las operaciones de cliente rechazan a empleados y desarrolladores', async function () {
    for (const clase of ['empleado', 'dueno', 'desarrollador'] as const) {
      await expect(servicio.perfil(usuario(clase))).rejects.toThrow(
        new ForbiddenException(MENSAJE_COMPRA_SOLO_CLIENTES),
      );
      await expect(servicio.emitirResultado(usuario(clase), 1)).rejects.toThrow(ForbiddenException);
    }
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
  });

  it('no edita un perfil inactivo (D154, D158)', async function () {
    repositorio.perfilDeCuenta.mockResolvedValue({
      id: 2,
      nombre: 'Ana',
      telefono: null,
      direccion: 'Calle 1',
      activo: false,
    });

    await expect(
      servicio.guardarPerfil(usuario('cliente'), { nombre: 'Ana', direccion: 'Calle 2' }),
    ).rejects.toThrow(new ForbiddenException(MENSAJE_PERFIL_INACTIVO));
    expect(repositorio.actualizarPerfil).not.toHaveBeenCalled();
  });

  it('crea el perfil sin teléfono: el teléfono es opcional (D110)', async function () {
    repositorio.perfilDeCuenta.mockResolvedValue(null);
    repositorio.crearPerfil.mockResolvedValue({
      id: 5,
      nombre: 'Ana',
      telefono: null,
      direccion: 'Calle 1',
      correoContacto: null,
      correoContactoVerificadoEn: null,
      activo: true,
    });

    const resultado = await servicio.guardarPerfil(usuario('cliente'), {
      nombre: ' Ana ',
      direccion: ' Calle 1 ',
    });

    expect(repositorio.crearPerfil).toHaveBeenCalledWith(TX, 4, 9, {
      nombre: 'Ana',
      direccion: 'Calle 1',
      telefono: null,
    });
    expect(clientes.bloquearTelefono).not.toHaveBeenCalled();
    expect(resultado.perfil).toEqual({
      nombre: 'Ana',
      telefono: null,
      direccion: 'Calle 1',
      correoContacto: null,
      correoContactoVerificado: false,
      activo: true,
    });
  });

  it('un teléfono de otro perfil activo responde 409 sin vincular ni revelar el perfil', async function () {
    repositorio.perfilDeCuenta.mockResolvedValue(null);
    clientes.buscarActivoPorTelefono.mockResolvedValue({ id: 77, nombre: 'Otro' });
    clientes.buscarClasePorTelefono.mockResolvedValue(null);

    const error = await servicio
      .guardarPerfil(usuario('cliente'), {
        nombre: 'Ana',
        direccion: 'Calle 1',
        telefono: '3001234567',
      })
      .catch(function (fallo: unknown) {
        return fallo;
      });

    expect((error as { getStatus(): number }).getStatus()).toBe(409);
    expect(JSON.stringify((error as { getResponse(): unknown }).getResponse())).not.toContain(
      'Otro',
    );
    expect(repositorio.crearPerfil).not.toHaveBeenCalled();
  });

  it('registra promociones del perfil solo si la persona las marcó, con la versión vigente (D166)', async function () {
    repositorio.perfilDeCuenta.mockResolvedValue(null);
    repositorio.crearPerfil.mockResolvedValue({ id: 5, correoContactoVerificadoEn: null });
    const datos = { nombre: 'Ana', direccion: 'Calle 1' };

    await servicio.guardarPerfil(usuario('cliente'), datos);
    expect(promociones.autorizarPerfil).not.toHaveBeenCalled();

    await servicio.guardarPerfil(usuario('cliente'), { ...datos, promociones: 'p1' });
    expect(promociones.exigirVersion).toHaveBeenCalledWith('p1');
    expect(promociones.autorizarPerfil).toHaveBeenCalledWith(TX, usuario('cliente'), 5, 'p1');
  });

  it('el código de resultado vuelve solo al subdominio de una tienda activa', async function () {
    repositorio.tiendaDeEmpresa.mockResolvedValue({
      subdominio: 'tienda',
      codigoEmpresa: 'tienda',
      activa: true,
      estadoOperativo: 'activa',
    });
    repositorio.pedidoDelCliente.mockResolvedValue({ id: 31 });
    repositorio.emitirCodigoResultado.mockResolvedValue(new Date('2026-12-07T10:10:00Z'));

    const emitido = await servicio.emitirResultado(usuario('cliente'), 12);

    const url = new URL(emitido.url as string);
    expect(url.origin).toBe('https://tienda.almacenity.test');
    expect(url.pathname).toBe('/catalogo/resultado');
    const [, empresaId, pedidoId, usuarioId, hash, vigencia] = repositorio.emitirCodigoResultado
      .mock.calls[0] as [unknown, number, number, number, string, number];
    expect([empresaId, pedidoId, usuarioId, vigencia]).toEqual([4, 31, 9, 10 * 60_000]);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);

    repositorio.tiendaDeEmpresa.mockResolvedValue({
      subdominio: 'tienda',
      codigoEmpresa: 'tienda',
      activa: true,
      estadoOperativo: 'suspendida',
    });
    await expect(servicio.emitirResultado(usuario('cliente'), 12)).resolves.toEqual({
      url: null,
      venceEn: null,
    });
  });

  it('el resultado de un pedido ajeno responde 404', async function () {
    repositorio.tiendaDeEmpresa.mockResolvedValue(null);
    repositorio.pedidoDelCliente.mockResolvedValue(null);

    await expect(servicio.emitirResultado(usuario('cliente'), 12)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('un código de resultado inválido, usado o de otra tienda responde el mismo 400', async function () {
    await expect(servicio.consumirResultado(EMPRESA, 'corto')).rejects.toThrow(
      new BadRequestException(MENSAJE_RESULTADO_NO_VALIDO),
    );
    repositorio.consumirCodigoResultado.mockResolvedValue(null);
    await expect(servicio.consumirResultado(EMPRESA, 'b'.repeat(43))).rejects.toThrow(
      new BadRequestException(MENSAJE_RESULTADO_NO_VALIDO),
    );
    repositorio.consumirCodigoResultado.mockResolvedValue({
      id: 1,
      numero: 12,
      estado: 'pendiente',
      total: '15000.00',
      lineas: 2,
    });
    await expect(servicio.consumirResultado(EMPRESA, 'b'.repeat(43))).resolves.toEqual({
      numero: 12,
      estado: 'pendiente',
      total: 15000,
      lineas: 2,
    });
  });
});
