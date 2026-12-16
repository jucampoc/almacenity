import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net';

export interface ProxyPostgresql {
  url(original: string): string;
  congelar(): void;
  cortar(): void;
  restaurar(): void;
  cerrar(): Promise<void>;
}

type Estado = 'activo' | 'congelado' | 'cortado';

export async function crearProxyPostgresql(destino: string): Promise<ProxyPostgresql> {
  const { hostname, port } = new URL(destino);
  const sockets = new Set<Socket>();
  let estado: Estado = 'activo';

  function unir(origen: Socket, fin: Socket): void {
    sockets.add(origen);
    origen.on('data', function (datos) {
      if (estado === 'activo') {
        fin.write(datos);
      }
    });
    origen.on('error', function () {
      return undefined;
    });
    origen.on('close', function () {
      sockets.delete(origen);
      fin.destroy();
    });
  }

  function destruir(): void {
    for (const socket of [...sockets]) {
      socket.destroy();
    }
  }

  const servidor: Server = createServer(function (entrante) {
    if (estado === 'cortado') {
      entrante.destroy();
      return;
    }
    const saliente = connect(Number(port || 5432), hostname);
    unir(entrante, saliente);
    unir(saliente, entrante);
  });
  await new Promise<void>(function (listo) {
    servidor.listen(0, '127.0.0.1', listo);
  });

  return {
    url: function (original) {
      const url = new URL(original);
      url.hostname = '127.0.0.1';
      url.port = String((servidor.address() as AddressInfo).port);
      return url.toString();
    },
    congelar: function () {
      estado = 'congelado';
    },
    cortar: function () {
      estado = 'cortado';
      destruir();
    },
    restaurar: function () {
      destruir();
      estado = 'activo';
    },
    cerrar: async function () {
      destruir();
      await new Promise(function (listo) {
        servidor.close(listo);
      });
    },
  };
}
