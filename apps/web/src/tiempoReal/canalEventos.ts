import { CABECERA_EMPRESA_PESTANA } from '@almacenity/tipos';

export const RUTA_EVENTOS = '/api/tiempo-real/eventos';
export const ESPERAS_RECONEXION_MS = [1000, 2000, 5000, 10_000, 30_000];
const ESTADOS_SIN_REINTENTO = [401, 403];

export interface OpcionesCanal {
  codigoEmpresa: string;
  alEvento: (tipo: string) => void;
  esperas?: readonly number[];
}

export interface LectorBloques {
  agregar(texto: string): string[];
}

export function crearLectorBloques(): LectorBloques {
  let pendiente = '';
  return {
    agregar: function (texto: string): string[] {
      pendiente = (pendiente + texto).replace(/\r\n?/g, '\n');
      const bloques = pendiente.split('\n\n');
      pendiente = bloques.pop() ?? '';
      const tipos: string[] = [];
      for (const bloque of bloques) {
        const linea = bloque.split('\n').find(function (fila) {
          return fila.startsWith('event:');
        });
        if (linea) {
          tipos.push(linea.slice('event:'.length).trim());
        }
      }
      return tipos;
    },
  };
}

export function abrirCanalEventos(opciones: OpcionesCanal): () => void {
  const esperas = opciones.esperas ?? ESPERAS_RECONEXION_MS;
  let cerrado = false;
  let intentos = 0;
  let controlador: AbortController | null = null;
  let temporizador: ReturnType<typeof setTimeout> | null = null;

  function programarReconexion() {
    if (cerrado) {
      return;
    }
    const espera = esperas[Math.min(intentos, esperas.length - 1)];
    intentos += 1;
    temporizador = setTimeout(function () {
      temporizador = null;
      void conectar();
    }, espera);
  }

  async function leer(cuerpo: ReadableStream<Uint8Array>) {
    const lector = cuerpo.getReader();
    const decodificador = new TextDecoder();
    const bloques = crearLectorBloques();
    for (;;) {
      const { done, value } = await lector.read();
      if (cerrado) {
        await lector.cancel().catch(function () {});
        return;
      }
      if (done) {
        return;
      }
      for (const tipo of bloques.agregar(decodificador.decode(value, { stream: true }))) {
        intentos = 0;
        opciones.alEvento(tipo);
      }
    }
  }

  async function conectar() {
    controlador = new AbortController();
    try {
      const respuesta = await fetch(RUTA_EVENTOS, {
        headers: {
          Accept: 'text/event-stream',
          [CABECERA_EMPRESA_PESTANA]: opciones.codigoEmpresa,
        },
        cache: 'no-store',
        signal: controlador.signal,
      });
      if (ESTADOS_SIN_REINTENTO.includes(respuesta.status)) {
        return;
      }
      if (respuesta.ok && respuesta.body) {
        await leer(respuesta.body);
      }
    } catch {
      if (cerrado) {
        return;
      }
    }
    programarReconexion();
  }

  void conectar();

  return function cerrar() {
    cerrado = true;
    if (temporizador !== null) {
      clearTimeout(temporizador);
      temporizador = null;
    }
    controlador?.abort();
  };
}
