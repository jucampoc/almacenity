import { BadRequestException } from '@nestjs/common';
import { hashearContrasenaCuenta } from '../contrasenas/contrasena-cuenta';
import type { LimitesCuentasService } from '../limites-cuentas/limites-cuentas.service';
import type { GestionMfaService, SesionMfaActual } from '../mfa/gestion-mfa.service';
import type { CuentasRepository } from './cuentas.repository';
import { ReautenticacionCuentaService } from './reautenticacion-cuenta.service';

const CONTRASENA = 'clave-de-prueba-1';
const FACTOR = { tipo: 'totp', codigo: '123456' } as const;
const ACTUAL: SesionMfaActual = {
  usuario: {
    sub: 9,
    nombre: 'Ana',
    empresaId: 4,
    clase: 'cliente',
    rolAsignado: null,
    permisos: [],
  },
  sesionCuenta: undefined,
  peticion: { ip: 'ip' } as SesionMfaActual['peticion'],
};

const COMPROBADO = { codigoReemplazo: null, enTransaccion: jest.fn() };

describe('ReautenticacionCuentaService (D182)', function () {
  const repositorio = { hashDeCuenta: jest.fn() };
  const limites = { exigir: jest.fn(), registrarFallo: jest.fn(), registrarExito: jest.fn() };
  const mfa = { factoresVigentes: jest.fn(), verificarReautenticacion: jest.fn() };
  const servicio = new ReautenticacionCuentaService(
    repositorio as unknown as CuentasRepository,
    limites as unknown as LimitesCuentasService,
    mfa as unknown as GestionMfaService,
  );
  let hash: string;

  beforeAll(async function () {
    hash = await hashearContrasenaCuenta(CONTRASENA);
  });

  beforeEach(function () {
    for (const grupo of [repositorio, limites, mfa]) {
      for (const simulado of Object.values(grupo)) {
        simulado.mockReset();
      }
    }
    repositorio.hashDeCuenta.mockResolvedValue(hash);
    mfa.factoresVigentes.mockResolvedValue(null);
    mfa.verificarReautenticacion.mockResolvedValue(COMPROBADO);
  });

  it('sin MFA basta la contraseña', async function () {
    await expect(servicio.verificar(ACTUAL, { contrasena: CONTRASENA })).resolves.toEqual({
      conFactor: false,
    });
    expect(mfa.verificarReautenticacion).not.toHaveBeenCalled();
    expect(limites.registrarExito).toHaveBeenCalled();
  });

  it('con MFA exige además un factor vigente', async function () {
    mfa.factoresVigentes.mockResolvedValue({ totp: true });
    await expect(servicio.verificar(ACTUAL, { contrasena: CONTRASENA })).rejects.toThrow(
      BadRequestException,
    );
    expect(limites.registrarFallo).toHaveBeenCalledTimes(1);
    await expect(
      servicio.verificar(ACTUAL, { contrasena: CONTRASENA, reautenticacion: FACTOR }),
    ).resolves.toEqual({ conFactor: true, factor: COMPROBADO });
    expect(mfa.verificarReautenticacion).toHaveBeenCalledWith(ACTUAL, FACTOR);
  });

  it('un factor rechazado no reautentica', async function () {
    mfa.factoresVigentes.mockResolvedValue({ totp: true });
    mfa.verificarReautenticacion.mockRejectedValue(new BadRequestException());
    await expect(
      servicio.verificar(ACTUAL, { contrasena: CONTRASENA, reautenticacion: FACTOR }),
    ).rejects.toThrow(BadRequestException);
    expect(limites.registrarExito).not.toHaveBeenCalled();
  });

  it('con otra contraseña ni siquiera usa el factor', async function () {
    mfa.factoresVigentes.mockResolvedValue({ totp: true });
    await expect(
      servicio.verificar(ACTUAL, { contrasena: 'otra', reautenticacion: FACTOR }),
    ).rejects.toThrow(BadRequestException);
    expect(mfa.verificarReautenticacion).not.toHaveBeenCalled();
    expect(limites.registrarFallo).toHaveBeenCalledWith(
      expect.objectContaining({ operacion: 'reautenticacion' }),
    );
  });
});
