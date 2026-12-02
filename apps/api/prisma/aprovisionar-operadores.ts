import 'dotenv/config';
import pg from 'pg';
import { ejecutarCli, type ConexionOperadores } from './aprovisionamiento-operadores';

async function conectar(url: string): Promise<ConexionOperadores> {
  const cliente = new pg.Client({ connectionString: url });
  await cliente.connect();
  return cliente;
}

void ejecutarCli({
  argumentos: process.argv.slice(2),
  variables: process.env,
  entrada: process.stdin,
  salida: process.stdout,
  errores: process.stderr,
  conectar,
}).then(function (codigo) {
  process.exitCode = codigo;
});
