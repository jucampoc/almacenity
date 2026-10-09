import { ConfigService } from '@nestjs/config';
import { RegistroFallos, VENTANA_FALLOS_MS } from './registro-fallos';

const INICIO = 1_800_000_000_000;

function crearRegistro(variables: Record<string, string> = {}) {
  return new RegistroFallos(new ConfigService(variables));
}

describe('RegistroFallos', function () {
  it('usa 30 fallos por defecto y lee LIMITE_FALLOS_POR_IP', function () {
    expect(crearRegistro().limite).toBe(30);
    expect(crearRegistro({ LIMITE_FALLOS_POR_IP: '3' }).limite).toBe(3);
  });

  it('bloquea al llegar al límite y libera cuando vence el fallo más antiguo de la ventana', function () {
    const registro = crearRegistro({ LIMITE_FALLOS_POR_IP: '3' });
    registro.registrar('203.0.113.1', INICIO);
    registro.registrar('203.0.113.1', INICIO + 60_000);
    expect(registro.consultar('203.0.113.1', INICIO + 61_000).bloqueado).toBe(false);

    registro.registrar('203.0.113.1', INICIO + 120_000);

    expect(registro.consultar('203.0.113.1', INICIO + 121_000)).toEqual({
      bloqueado: true,
      segundosRestantes: (VENTANA_FALLOS_MS - 121_000) / 1000,
    });
    expect(registro.consultar('203.0.113.1', INICIO + VENTANA_FALLOS_MS).bloqueado).toBe(false);
  });

  it('cuenta cada IP por separado', function () {
    const registro = crearRegistro({ LIMITE_FALLOS_POR_IP: '1' });
    registro.registrar('203.0.113.1', INICIO);

    expect(registro.consultar('203.0.113.1', INICIO).bloqueado).toBe(true);
    expect(registro.consultar('203.0.113.2', INICIO).bloqueado).toBe(false);
  });

  it('los fallos fuera de la ventana no cuentan', function () {
    const registro = crearRegistro({ LIMITE_FALLOS_POR_IP: '2' });
    registro.registrar('203.0.113.1', INICIO);
    registro.registrar('203.0.113.1', INICIO + VENTANA_FALLOS_MS + 1);

    expect(registro.consultar('203.0.113.1', INICIO + VENTANA_FALLOS_MS + 2).bloqueado).toBe(false);
  });
});
