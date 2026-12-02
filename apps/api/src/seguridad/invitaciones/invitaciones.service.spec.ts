import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { CODIGO_EMPRESA_SUSPENDIDA } from '@almacenity/tipos';
import type { LimitesInvitacionesService } from '../../plataforma/limites/limites-invitaciones.service';
import { calcularHashToken } from '../../plataforma/verificacion-correo/token-verificacion';
import type { InvitacionesRepository } from './invitaciones.repository';
import { InvitacionesService, MENSAJE_INVITACION_INVALIDA } from './invitaciones.service';

const TOKEN = 'A'.repeat(43);
const SOLICITUD = {
  token: TOKEN,
  nombre: ' Dueña ',
  telefono: '3000000000',
  contrasena: 'secreta-123',
};

function limites() {
  return {
    exigirAceptacion: jest.fn().mockResolvedValue(undefined),
    registrarFalloAceptacion: jest.fn().mockResolvedValue(undefined),
  };
}

describe('InvitacionesService', function () {
  it('envía a la base el hash del token y de la contraseña, con la empresa del host', async function () {
    const aceptar = jest.fn().mockResolvedValue({ resultado: 'aceptada', usuarioId: 9 });
    const limite = limites();
    await new InvitacionesService(
      { aceptar } as unknown as InvitacionesRepository,
      limite as unknown as LimitesInvitacionesService,
    ).aceptar(SOLICITUD, 4, '1.1.1.1');
    const [datos] = aceptar.mock.calls[0] as [Record<string, string | number>];
    expect(datos.tokenHash).toBe(calcularHashToken(TOKEN));
    expect(datos.empresaId).toBe(4);
    expect(datos.nombre).toBe('Dueña');
    expect(String(datos.contrasenaHash)).toMatch(/^\$2[aby]\$10\$/);
    expect(JSON.stringify(datos)).not.toContain(TOKEN);
    expect(JSON.stringify(datos)).not.toContain('secreta-123');
    expect(limite.registrarFalloAceptacion).not.toHaveBeenCalled();
  });

  it('una invitación inválida o un token mal formado responden el mismo 400 y cuentan un fallo', async function () {
    for (const [token, resultado] of [
      [TOKEN, { resultado: 'invalida', usuarioId: null }],
      ['corto', undefined],
    ] as const) {
      const aceptar = jest.fn().mockResolvedValue(resultado);
      const limite = limites();
      const error = await new InvitacionesService(
        { aceptar } as unknown as InvitacionesRepository,
        limite as unknown as LimitesInvitacionesService,
      )
        .aceptar({ ...SOLICITUD, token }, 4, '1.1.1.1')
        .catch(function (fallo: unknown) {
          return fallo;
        });
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as Error).message).toBe(MENSAJE_INVITACION_INVALIDA);
      expect(limite.registrarFalloAceptacion).toHaveBeenCalledWith({
        ip: '1.1.1.1',
        empresaId: 4,
        telefono: '3000000000',
        invitacion: calcularHashToken(token),
      });
      expect(aceptar).toHaveBeenCalledTimes(token === TOKEN ? 1 : 0);
    }
  });

  it('si el límite bloquea, no consulta la base', async function () {
    const aceptar = jest.fn();
    const limite = limites();
    limite.exigirAceptacion.mockRejectedValue(new Error('429'));
    await expect(
      new InvitacionesService(
        { aceptar } as unknown as InvitacionesRepository,
        limite as unknown as LimitesInvitacionesService,
      ).aceptar(SOLICITUD, 4, '1.1.1.1'),
    ).rejects.toThrow('429');
    expect(aceptar).not.toHaveBeenCalled();
  });

  it('con la empresa suspendida responde 403 EMPRESA_SUSPENDIDA sin consultar la base ni contar un fallo (15j)', async function () {
    const aceptar = jest.fn();
    const limite = limites();
    const error = await new InvitacionesService(
      { aceptar } as unknown as InvitacionesRepository,
      limite as unknown as LimitesInvitacionesService,
    )
      .aceptar(SOLICITUD, 4, '1.1.1.1', true)
      .catch(function (fallo: unknown) {
        return fallo;
      });
    expect(error).toBeInstanceOf(ForbiddenException);
    expect((error as ForbiddenException).getResponse()).toEqual(
      expect.objectContaining({ codigo: CODIGO_EMPRESA_SUSPENDIDA }),
    );
    expect(aceptar).not.toHaveBeenCalled();
    expect(limite.exigirAceptacion).not.toHaveBeenCalled();
    expect(limite.registrarFalloAceptacion).not.toHaveBeenCalled();
  });
});
