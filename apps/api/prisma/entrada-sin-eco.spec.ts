import { EntradaCancelada, leerSinEco, TerminalNoInteractiva } from './entrada-sin-eco';
import { terminalFalsa } from './terminal-falsa';

describe('leerSinEco', function () {
  it('devuelve lo escrito sin mostrarlo y restaura el modo de la terminal', async function () {
    const { entrada, salida } = terminalFalsa([['frase secreta', ' muy larga\r']]);

    const leido = await leerSinEco(entrada, salida, 'Contraseña: ');

    expect(leido).toBe('frase secreta muy larga');
    expect(salida.texto()).toBe('Contraseña: \n');
    expect(entrada.setRawMode.mock.calls).toEqual([[true], [false]]);
    expect(entrada.pause.mock.calls).toHaveLength(1);
  });

  it('aplica el retroceso, ignora secuencias de escape y caracteres de control', async function () {
    const { entrada, salida } = terminalFalsa([['abcx\u007f', '\u001b[A', 'd\u0001e\n']]);

    await expect(leerSinEco(entrada, salida, '> ')).resolves.toBe('abcde');
    expect(salida.texto()).toBe('> \n');
  });

  it.each([
    ['Ctrl+C', '\u0003'],
    ['Ctrl+D', '\u0004'],
  ])('%s cancela y restaura la terminal', async function (_tecla, caracter) {
    const { entrada, salida } = terminalFalsa([[`secreto${caracter}`]]);

    await expect(leerSinEco(entrada, salida, '> ')).rejects.toBeInstanceOf(EntradaCancelada);
    expect(entrada.setRawMode.mock.calls).toEqual([[true], [false]]);
    expect(salida.texto()).not.toContain('secreto');
  });

  it.each([
    ['la entrada no es una terminal', false, true],
    ['la salida no es una terminal', true, false],
  ])(
    'rechaza cuando %s, sin escribir ni activar el modo crudo',
    async function (_caso, entradaTty, salidaTty) {
      const { entrada, salida } = terminalFalsa([['secreto\r']]);
      entrada.isTTY = entradaTty;
      salida.isTTY = salidaTty;

      await expect(leerSinEco(entrada, salida, '> ')).rejects.toBeInstanceOf(TerminalNoInteractiva);
      expect(entrada.setRawMode.mock.calls).toEqual([]);
      expect(salida.write).not.toHaveBeenCalled();
    },
  );
});
