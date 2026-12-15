import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CODIGO_REAUTENTICACION_PENDIENTE } from '@almacenity/tipos';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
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
  const repositorio = { listar: jest.fn(), proponer: jest.fn(), aprobar: jest.fn() };
  const servicio = new CorreccionesVinculoService(
    repositorio as unknown as CorreccionesVinculoRepository,
  );

  beforeEach(function () {
    for (const simulado of Object.values(repositorio)) {
      simulado.mockReset();
    }
  });

  function aprobar() {
    return servicio.aprobar(SESION, 4, { decision: 'aprobada', motivo: MOTIVO });
  }

  it('propone con el hash de la sesión y el motivo recortado', async function () {
    repositorio.proponer.mockResolvedValue({
      resultado: 'registrada',
      impedimento: null,
      correccion: 4,
      estado: 'por_aprobar',
    });
    await expect(
      servicio.proponer(SESION, { reclamoId: 7, evidenciaId: 5, motivo: ` ${MOTIVO} ` }),
    ).resolves.toEqual({ id: 4, estado: 'por_aprobar' });
    expect(repositorio.proponer).toHaveBeenCalledWith(HASH, 7, 5, MOTIVO);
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
    await expect(servicio.detalle(SESION, 9)).rejects.toThrow(NotFoundException);
  });
});
