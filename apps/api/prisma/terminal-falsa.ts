import { EventEmitter } from 'node:events';
import type { EntradaTerminal } from './entrada-sin-eco';

export interface TerminalFalsa {
  entrada: EntradaTerminal & { setRawMode: jest.Mock; pause: jest.Mock };
  salida: { isTTY: boolean; write: jest.Mock; texto(): string };
}

export function terminalFalsa(fragmentos: string[][], interactiva = true): TerminalFalsa {
  const emisor = new EventEmitter();
  const pendientes = [...fragmentos];
  const escritos: string[] = [];
  const entrada = {
    isTTY: interactiva,
    setRawMode: jest.fn(),
    setEncoding: jest.fn(),
    pause: jest.fn(),
    on: function (evento: 'data', escucha: (dato: string) => void) {
      emisor.on(evento, escucha);
      return entrada;
    },
    removeListener: function (evento: 'data', escucha: (dato: string) => void) {
      emisor.removeListener(evento, escucha);
      return entrada;
    },
    resume: function () {
      const siguiente = pendientes.shift() ?? [];
      setImmediate(function () {
        for (const fragmento of siguiente) {
          emisor.emit('data', fragmento);
        }
      });
      return entrada;
    },
  };
  const salida = {
    isTTY: interactiva,
    write: jest.fn(function (texto: string) {
      escritos.push(texto);
      return true;
    }),
    texto: function () {
      return escritos.join('');
    },
  };
  return { entrada, salida };
}
