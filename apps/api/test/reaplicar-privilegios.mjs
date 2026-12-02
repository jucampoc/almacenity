import pg from 'pg';
import { credencialesDe, prepararBase } from '../../../scripts/roles-base.mjs';

const propietario = credencialesDe(process.env.DATABASE_URL_MIGRACIONES);
const roles = {
  base: propietario.base,
  migraciones: propietario,
  app: credencialesDe(process.env.DATABASE_URL),
  plataforma: credencialesDe(process.env.DATABASE_URL_PLATAFORMA),
  operadoresAdmin: credencialesDe(process.env.DATABASE_URL_OPERADORES_ADMIN),
};
const veces = Number(process.argv[2] ?? '1');

const cliente = new pg.Client({ connectionString: process.env.DATABASE_URL_MIGRACIONES });
await cliente.connect();
try {
  for (let vez = 0; vez < veces; vez += 1) {
    await prepararBase(cliente, roles);
  }
} finally {
  await cliente.end();
}
