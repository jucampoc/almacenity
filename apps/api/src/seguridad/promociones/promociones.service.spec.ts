import { ConflictException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import type { TextosLegalesService } from '../cuentas/textos-legales';
import type { PromocionesRepository } from './promociones.repository';
import {
  MENSAJE_PROMOCIONES_CAMBIARON,
  MENSAJE_PROMOCIONES_NO_DISPONIBLES,
  MENSAJE_PROMOCIONES_SIN_PERFIL,
  MENSAJE_PROMOCIONES_SOLO_CLIENTES,
  PromocionesService,
} from './promociones.service';

const TX = { tx: true };
const OTORGADA = new Date('2026-12-07T10:00:00Z');

function usuario(clase: UsuarioAutenticado['clase']): UsuarioAutenticado {
  return { sub: 9, nombre: 'Ana', empresaId: 4, clase, rolAsignado: null, permisos: [] };
}

describe('PromocionesService', function () {
  const repositorio = {
    enEmpresa: jest.fn(),
    perfil: jest.fn(),
    vigente: jest.fn(),
    autorizar: jest.fn(),
    retirar: jest.fn(),
  };
  const textos: { promociones: unknown } = {
    promociones: { canal: 'correo', version: 'p2', url: 'https://x.test/p' },
  };
  let servicio: PromocionesService;

  beforeEach(function () {
    for (const simulado of Object.values(repositorio)) {
      simulado.mockReset();
    }
    textos.promociones = { canal: 'correo', version: 'p2', url: 'https://x.test/p' };
    repositorio.perfil.mockResolvedValue({ id: 70, activo: true });
    repositorio.enEmpresa.mockImplementation(function (
      operacion: (tx: unknown) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    servicio = new PromocionesService(
      textos as unknown as TextosLegalesService,
      repositorio as unknown as PromocionesRepository,
    );
  });

  it('solo las cuentas de clientes gestionan promociones', async function () {
    await expect(servicio.consultar(usuario('empleado'))).rejects.toThrow(
      new ForbiddenException(MENSAJE_PROMOCIONES_SOLO_CLIENTES),
    );
    await expect(servicio.autorizar(usuario('dueno'), 'p2')).rejects.toThrow(ForbiddenException);
    await expect(servicio.retirar(usuario('desarrollador'))).rejects.toThrow(ForbiddenException);
  });

  it('sin texto configurado no se puede autorizar y la consulta lo indica', async function () {
    textos.promociones = null;
    repositorio.vigente.mockResolvedValue(null);

    await expect(servicio.autorizar(usuario('cliente'), 'p2')).rejects.toThrow(
      new ServiceUnavailableException(MENSAJE_PROMOCIONES_NO_DISPONIBLES),
    );
    await expect(servicio.consultar(usuario('cliente'))).resolves.toEqual({
      texto: null,
      autorizada: false,
      version: null,
      otorgadaEn: null,
    });
  });

  it('exige la versión vigente del texto', async function () {
    await expect(servicio.autorizar(usuario('cliente'), 'p1')).rejects.toThrow(
      new ConflictException(MENSAJE_PROMOCIONES_CAMBIARON),
    );
    expect(repositorio.autorizar).not.toHaveBeenCalled();
  });

  it('la autorización es de un perfil activo: sin perfil o inactivo no se puede autorizar (D166)', async function () {
    for (const perfil of [null, { id: 70, activo: false }]) {
      repositorio.perfil.mockResolvedValue(perfil);
      await expect(servicio.autorizar(usuario('cliente'), 'p2')).rejects.toThrow(
        new ConflictException(MENSAJE_PROMOCIONES_SIN_PERFIL),
      );
    }
    expect(repositorio.autorizar).not.toHaveBeenCalled();

    repositorio.perfil.mockResolvedValue(null);
    await expect(servicio.consultar(usuario('cliente'))).resolves.toMatchObject({
      autorizada: false,
    });
    expect(repositorio.vigente).not.toHaveBeenCalled();
  });

  it('autoriza con versión y fecha, reemplaza una versión anterior y se puede retirar', async function () {
    repositorio.vigente
      .mockResolvedValueOnce({ id: 1, version: 'p1', otorgadaEn: OTORGADA })
      .mockResolvedValueOnce({ id: 2, version: 'p2', otorgadaEn: OTORGADA });

    const autorizada = await servicio.autorizar(usuario('cliente'), 'p2');

    expect(repositorio.retirar).toHaveBeenCalledWith(TX, 1);
    expect(repositorio.autorizar).toHaveBeenCalledWith(TX, 4, 9, 70, 'p2');
    expect(autorizada).toMatchObject({ autorizada: true, version: 'p2' });

    repositorio.vigente.mockResolvedValueOnce({ id: 2, version: 'p2', otorgadaEn: OTORGADA });
    const retirada = await servicio.retirar(usuario('cliente'));
    expect(repositorio.retirar).toHaveBeenLastCalledWith(TX, 2);
    expect(retirada).toMatchObject({ autorizada: false, version: null });
  });
});
