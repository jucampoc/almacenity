import type { Socket } from 'node:net';
import pg, { type ClientConfig } from 'pg';

export const MENSAJE_RED_SIN_RESPUESTA =
  'PostgreSQL dejó de responder durante una consulta: se cerró la conexión.';

interface ClienteInterno {
  readyForQuery: boolean;
  connection: { stream: Socket };
}

export function clienteConCorte(esperaMs: number): typeof pg.Client {
  return class ClienteConCorte extends pg.Client {
    constructor(configuracion?: string | ClientConfig) {
      super(configuracion);
      const interno = this as unknown as ClienteInterno;
      this.once('connect', function () {
        const { stream } = interno.connection;
        stream.setTimeout(esperaMs, function () {
          if (!interno.readyForQuery) {
            stream.destroy(new Error(MENSAJE_RED_SIN_RESPUESTA));
          }
        });
      });
    }
  };
}
