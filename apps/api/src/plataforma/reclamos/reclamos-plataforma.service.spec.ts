import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CODIGO_REAUTENTICACION_PENDIENTE } from '@almacenity/tipos';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { mezclaSoporteYEmpresas } from '../permisos/catalogo-permisos-plataforma';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import type { AvisosPlataformaService } from '../avisos-vinculo/avisos-plataforma.service';
import type { ReclamosPlataformaRepository } from './reclamos-plataforma.repository';
import { ReclamosPlataformaService } from './reclamos-plataforma.service';

const SESION: SesionPlataformaActual = {
  identificador: 'identificador-de-prueba',
  operadorId: 3,
  versionCredencial: 1,
  mfaCompletado: true,
  venceEn: new Date(),
};
const HASH = hashDeIdentificadorSesion(SESION.identificador);
const MOTIVO = 'Prueba de control revisada';

describe('ReclamosPlataformaService', function () {
  const repositorio = {
    listar: jest.fn(),
    detalle: jest.fn(),
    historial: jest.fn(),
    cambiosContacto: jest.fn(),
    revisar: jest.fn(),
    aprobar: jest.fn(),
    rechazos: jest.fn(),
  };
  const servicio = new ReclamosPlataformaService(
    repositorio as unknown as ReclamosPlataformaRepository,
    {} as AvisosPlataformaService,
  );

  beforeEach(function () {
    for (const simulado of Object.values(repositorio)) {
      simulado.mockReset();
    }
  });

  function revisar() {
    return servicio.revisar(SESION, 7, {
      decision: 'vincular',
      motivo: ` ${MOTIVO} `,
      evidenciaId: 5,
    });
  }

  it('pasa el hash de la sesión, nunca el identificador, y recorta el motivo', async function () {
    repositorio.revisar.mockResolvedValue({
      resultado: 'registrada',
      impedimento: null,
      estado: 'por_aprobar',
    });
    await expect(revisar()).resolves.toEqual({ id: 7, estado: 'por_aprobar' });
    expect(repositorio.revisar).toHaveBeenCalledWith(HASH, 7, 'vincular', MOTIVO, 5);
  });

  it.each([
    ['reautenticacion', ForbiddenException],
    ['inexistente', NotFoundException],
    ['invalida', BadRequestException],
    ['estado', ConflictException],
    ['evidencia', ConflictException],
    ['impedimento', ConflictException],
    ['misma_persona', ForbiddenException],
  ])('%s no se da por registrada', async function (resultado, excepcion) {
    repositorio.revisar.mockResolvedValue({ resultado, impedimento: null, estado: null });
    await expect(revisar()).rejects.toThrow(excepcion);
  });

  it('sin respuesta de la base responde 403', async function () {
    repositorio.aprobar.mockResolvedValue(null);
    await expect(
      servicio.aprobar(SESION, 7, { revisionId: 1, decision: 'aprobada', motivo: MOTIVO }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('distingue la reautenticación pendiente y el impedimento del vínculo', async function () {
    repositorio.revisar.mockResolvedValueOnce({
      resultado: 'reautenticacion',
      impedimento: null,
      estado: null,
    });
    await expect(revisar()).rejects.toMatchObject({
      response: { codigo: CODIGO_REAUTENTICACION_PENDIENTE },
    });
    repositorio.revisar.mockResolvedValueOnce({
      resultado: 'impedimento',
      impedimento: 'cuenta_con_perfil',
      estado: 'pendiente',
    });
    await expect(revisar()).rejects.toMatchObject({
      response: { impedimento: 'cuenta_con_perfil' },
    });
  });

  it('un caso inexistente responde 404 sin consultar el historial', async function () {
    repositorio.detalle.mockResolvedValue(null);
    await expect(servicio.detalle(SESION, 9)).rejects.toThrow(NotFoundException);
    expect(repositorio.historial).not.toHaveBeenCalled();
  });
});

describe('mezclaSoporteYEmpresas', function () {
  it('detecta un operador con permisos de reclamos y de empresas', function () {
    expect(mezclaSoporteYEmpresas(['plataforma.reclamos.ver', 'plataforma.empresas.ver'])).toBe(
      true,
    );
    expect(
      mezclaSoporteYEmpresas(['plataforma.reclamos.ver', 'plataforma.rechazos_telefono.ver']),
    ).toBe(false);
    expect(mezclaSoporteYEmpresas(['plataforma.empresas.ver'])).toBe(false);
    expect(
      mezclaSoporteYEmpresas(['plataforma.avisos_vinculo.reenviar', 'plataforma.empresas.ver']),
    ).toBe(true);
  });
});
