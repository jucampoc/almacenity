import type {
  ClientePlataforma,
  ConexionPlataformaService,
} from '../conexion/conexion-plataforma.service';
import { AlmacenLimitesPostgresql, hashDeClave } from './almacen-limites-postgresql';

const AHORA = new Date('2026-12-02T15:00:00.000Z');

function preparar(respuesta: unknown[]) {
  const consultas: { texto: string; valores: unknown[] }[] = [];
  const cliente = {
    $queryRaw: function (partes: TemplateStringsArray, ...valores: unknown[]) {
      consultas.push({ texto: partes.join('?'), valores });
      return Promise.resolve(respuesta);
    },
  } as unknown as ClientePlataforma;
  const conexion = {
    ejecutar: function (operacion: (cliente: ClientePlataforma) => Promise<unknown>) {
      return operacion(cliente);
    },
  } as unknown as ConexionPlataformaService;
  return { almacen: new AlmacenLimitesPostgresql(conexion), consultas };
}

describe('AlmacenLimitesPostgresql', function () {
  it('el hash es SHA-256 hexadecimal y distingue claves', function () {
    expect(hashDeClave('plataforma:ip:10.0.0.1')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDeClave('plataforma:ip:10.0.0.1')).toBe(hashDeClave('plataforma:ip:10.0.0.1'));
    expect(hashDeClave('plataforma:ip:10.0.0.1')).not.toBe(hashDeClave('plataforma:ip:10.0.0.2'));
  });

  it('consulta todas las claves en una llamada, solo con hashes, y usa la hora de la base', async function () {
    const correo = 'plataforma:correo:ana@b.co';
    const ip = 'plataforma:ip:10.0.0.1';
    const inicio = new Date(AHORA.getTime() - 60_000);
    const { almacen, consultas } = preparar([
      { clave: hashDeClave(correo), fallos: 3, inicio, ultimo: AHORA, ahora: AHORA },
      { clave: hashDeClave(ip), fallos: null, inicio: null, ultimo: null, ahora: AHORA },
    ]);

    const resultado = await almacen.consultar([correo, ip]);

    expect(resultado).toEqual({
      registros: [{ fallos: 3, inicio: inicio.getTime(), ultimo: AHORA.getTime() }, null],
      ahora: AHORA.getTime(),
    });
    expect(consultas).toHaveLength(1);
    expect(consultas[0].texto).toContain('public.consultar_limites_plataforma(');
    expect(consultas[0].valores).toEqual([[hashDeClave(correo), hashDeClave(ip)]]);
    expect(JSON.stringify(consultas)).not.toContain('ana@b.co');
    expect(JSON.stringify(consultas)).not.toContain('10.0.0.1');
  });

  it('una consulta sin filas es un error', async function () {
    const { almacen } = preparar([]);
    await expect(almacen.consultar(['k'])).rejects.toThrow();
  });

  it('registra los fallos de varias claves en una llamada con la ventana', async function () {
    const { almacen, consultas } = preparar([{ registrar_fallos_limites_plataforma: 2 }]);

    await almacen.registrarFallos(['a', 'b'], 900_000);

    expect(consultas).toHaveLength(1);
    expect(consultas[0].texto).toContain('public.registrar_fallos_limites_plataforma(');
    expect(consultas[0].valores).toEqual([[hashDeClave('a'), hashDeClave('b')], 900_000]);
  });

  it('borra una clave por su hash', async function () {
    const { almacen, consultas } = preparar([{ borrar_limite_plataforma: 1 }]);

    await almacen.borrar('plataforma:correo:ana@b.co');

    expect(consultas[0].texto).toContain('public.borrar_limite_plataforma(');
    expect(consultas[0].valores).toEqual([hashDeClave('plataforma:correo:ana@b.co')]);
  });
});
