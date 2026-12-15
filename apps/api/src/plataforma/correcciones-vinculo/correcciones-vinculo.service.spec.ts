import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CODIGO_REAUTENTICACION_PENDIENTE } from '@almacenity/tipos';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import type { AvisosPlataformaService } from '../avisos-vinculo/avisos-plataforma.service';
import type { CorreccionesVinculoRepository } from './correcciones-vinculo.repository';
import { CorreccionesVinculoService } from './correcciones-vinculo.service';

const SESION: SesionPlataformaActual = {
  identificador: 'identificador-de-prueba',
  operadorId: 3,
  versionCredencial: 1,
  mfaCompletado: true,
  venceEn: new Date(),
};
const HASH = hashDeIdentificadorSesion(SESION.identificador);
const MOTIVO = 'Prueba de control revisada';

describe('CorreccionesVinculoService', function () {
  const repositorio = {
    listar: jest.fn(),
    solicitudes: jest.fn(),
    separar: jest.fn(),
    revincular: jest.fn(),
    aprobar: jest.fn(),
  };
  const servicio = new CorreccionesVinculoService(
    repositorio as unknown as CorreccionesVinculoRepository,
    {} as AvisosPlataformaService,
  );

  beforeEach(function () {
    for (const simulado of Object.values(repositorio)) {
      simulado.mockReset();
    }
  });

  function aprobar() {
    return servicio.aprobar(SESION, 4, { decision: 'aprobada', motivo: MOTIVO });
  }

  it('separa solo con el número de la solicitud, sin pedir una prueba de otra cuenta', async function () {
    repositorio.separar.mockResolvedValue({
      resultado: 'registrada',
      impedimento: null,
      correccion: 5,
      estado: 'separado',
    });
    await expect(
      servicio.separar(SESION, { solicitudId: 9, motivo: ` ${MOTIVO} ` }),
    ).resolves.toEqual({ id: 5, estado: 'separado' });
    expect(repositorio.separar).toHaveBeenCalledWith(HASH, 9, MOTIVO);
    expect(repositorio.revincular).not.toHaveBeenCalled();
  });

  it('una solicitud sin confirmar responde 409 con su impedimento', async function () {
    repositorio.separar.mockResolvedValue({
      resultado: 'impedimento',
      impedimento: 'sin_confirmar',
    });
    await expect(
      servicio.separar(SESION, { solicitudId: 9, motivo: MOTIVO }),
    ).rejects.toMatchObject({ status: 409, response: { impedimento: 'sin_confirmar' } });
  });

  it('revincula con el hash de la sesión y el motivo recortado', async function () {
    repositorio.revincular.mockResolvedValue({
      resultado: 'registrada',
      impedimento: null,
      correccion: 4,
      estado: 'por_aprobar',
    });
    await expect(
      servicio.revincular(SESION, { reclamoId: 7, evidenciaId: 5, motivo: ` ${MOTIVO} ` }),
    ).resolves.toEqual({ id: 4, estado: 'por_aprobar' });
    expect(repositorio.revincular).toHaveBeenCalledWith(HASH, 7, 5, MOTIVO);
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
    repositorio.aprobar.mockResolvedValue({
      resultado,
      impedimento: null,
      correccion: 4,
      estado: null,
    });
    await expect(aprobar()).rejects.toThrow(excepcion);
  });

  it('distingue la reautenticación pendiente, el impedimento y la falta de permiso', async function () {
    repositorio.aprobar
      .mockResolvedValueOnce({ resultado: 'reautenticacion', impedimento: null })
      .mockResolvedValueOnce({ resultado: 'impedimento', impedimento: 'prueba_usada' })
      .mockResolvedValueOnce(null);
    await expect(aprobar()).rejects.toMatchObject({
      response: { codigo: CODIGO_REAUTENTICACION_PENDIENTE },
    });
    await expect(aprobar()).rejects.toMatchObject({ response: { impedimento: 'prueba_usada' } });
    await expect(aprobar()).rejects.toThrow(ForbiddenException);
  });

  it('una corrección inexistente responde 404', async function () {
    repositorio.listar.mockResolvedValue([]);
    repositorio.solicitudes.mockResolvedValue([]);
    await expect(servicio.detalle(SESION, 9)).rejects.toThrow(NotFoundException);
    await expect(servicio.solicitud(SESION, 9)).rejects.toThrow(NotFoundException);
  });
});
