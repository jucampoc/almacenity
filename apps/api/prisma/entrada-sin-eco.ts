export interface EntradaTerminal {
  isTTY?: boolean;
  setRawMode(modo: boolean): unknown;
  setEncoding(codificacion: BufferEncoding): unknown;
  on(evento: 'data', escucha: (dato: string) => void): unknown;
  removeListener(evento: 'data', escucha: (dato: string) => void): unknown;
  resume(): unknown;
  pause(): unknown;
}

export interface SalidaTerminal {
  isTTY?: boolean;
  write(texto: string): unknown;
}

export class EntradaCancelada extends Error {
  constructor() {
    super('Operación cancelada.');
    this.name = 'EntradaCancelada';
  }
}

export class TerminalNoInteractiva extends Error {
  constructor() {
    super(
      'Este comando necesita una terminal interactiva: la contraseña se escribe sin eco y nunca se recibe por argumentos, variables ni redirecciones.',
    );
    this.name = 'TerminalNoInteractiva';
  }
}

const ENTER = ['\r', '\n'];
const CANCELAR = ['\u0003', '\u0004'];
const BORRAR = ['\u007f', '\b'];
const ESCAPE = '\u001b';

export function esInteractiva(entrada: EntradaTerminal, salida: SalidaTerminal): boolean {
  return entrada.isTTY === true && salida.isTTY === true;
}

export function leerSinEco(
  entrada: EntradaTerminal,
  salida: SalidaTerminal,
  pregunta: string,
): Promise<string> {
  if (!esInteractiva(entrada, salida)) {
    return Promise.reject(new TerminalNoInteractiva());
  }
  return new Promise(function (resolver, rechazar) {
    let caracteres: string[] = [];

    function terminar() {
      entrada.removeListener('data', alRecibir);
      entrada.setRawMode(false);
      entrada.pause();
      salida.write('\n');
    }

    function alRecibir(dato: string) {
      if (dato.startsWith(ESCAPE)) {
        return;
      }
      for (const caracter of dato) {
        if (ENTER.includes(caracter)) {
          const texto = caracteres.join('');
          caracteres = [];
          terminar();
          resolver(texto);
          return;
        }
        if (CANCELAR.includes(caracter)) {
          caracteres = [];
          terminar();
          rechazar(new EntradaCancelada());
          return;
        }
        if (BORRAR.includes(caracter)) {
          caracteres.pop();
          continue;
        }
        if (caracter >= ' ') {
          caracteres.push(caracter);
        }
      }
    }

    salida.write(pregunta);
    entrada.setRawMode(true);
    entrada.setEncoding('utf8');
    entrada.on('data', alRecibir);
    entrada.resume();
  });
}
