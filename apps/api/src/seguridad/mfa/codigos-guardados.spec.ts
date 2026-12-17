import { pbkdf2Sync } from 'node:crypto';
import { hashDeCodigoRecuperacion } from '../../plataforma/mfa/codigos-recuperacion';
import {
  buscarCodigoGuardado,
  hashearCodigoGuardado,
  PARAMETROS_CODIGO_GUARDADO,
  prepararCodigosGuardados,
} from './codigos-guardados';

const CODIGO = 'ABCD-EFGH-IJKL-MNOP';
const OTRO = 'QRST-UVWX-YZ23-4567';

describe('Códigos de recuperación guardados (D243)', function () {
  it('guarda PBKDF2-HMAC-SHA-256 con sal propia, el costo y sin el código', async function () {
    const [uno, dos] = await Promise.all([
      hashearCodigoGuardado(CODIGO),
      hashearCodigoGuardado(CODIGO),
    ]);
    expect(uno).not.toBe(dos);
    const [esquema, iteraciones, sal, hash] = uno.split('$');
    expect(esquema).toBe('pbkdf2-sha256');
    expect(Number(iteraciones)).toBe(PARAMETROS_CODIGO_GUARDADO.iteraciones);
    expect(Buffer.from(sal, 'base64url')).toHaveLength(16);
    expect(hash).toBe(
      pbkdf2Sync(
        CODIGO.replaceAll('-', ''),
        Buffer.from(sal, 'base64url'),
        600_000,
        32,
        'sha256',
      ).toString('base64url'),
    );
    expect(uno).not.toContain(CODIGO.replaceAll('-', ''));
  });

  it('prepara diez códigos distintos de 80 bits con su hash', async function () {
    const { codigos, hashes } = await prepararCodigosGuardados();
    expect(new Set(codigos).size).toBe(10);
    expect(new Set(hashes).size).toBe(10);
    for (const codigo of codigos) {
      expect(codigo.replaceAll('-', '')).toMatch(/^[A-Z2-7]{16}$/);
    }
    await expect(
      buscarCodigoGuardado(
        codigos[3],
        hashes.map(function (hash, id) {
          return { id, hash };
        }),
      ),
    ).resolves.toBe(3);
  });

  it('reconoce el código sin distinguir mayúsculas, espacios ni guiones y rechaza los demás', async function () {
    const guardados = [
      { id: 4, hash: await hashearCodigoGuardado(OTRO) },
      { id: 7, hash: await hashearCodigoGuardado(CODIGO) },
    ];
    await expect(buscarCodigoGuardado('abcd efgh-ijklmnop', guardados)).resolves.toBe(7);
    await expect(buscarCodigoGuardado('AAAA-BBBB-CCCC-DDDD', guardados)).resolves.toBeNull();
    await expect(buscarCodigoGuardado('!!', guardados)).resolves.toBeNull();
    await expect(buscarCodigoGuardado(CODIGO, [])).resolves.toBeNull();
    await expect(
      buscarCodigoGuardado(CODIGO, [{ id: 1, hash: 'pbkdf2-sha256$1$x$y' }]),
    ).resolves.toBeNull();
  });

  it('un código guardado antes con SHA-256 se sigue reconociendo', async function () {
    const hash = hashDeCodigoRecuperacion(CODIGO) as string;
    await expect(buscarCodigoGuardado(CODIGO, [{ id: 2, hash }])).resolves.toBe(2);
    await expect(buscarCodigoGuardado(OTRO, [{ id: 2, hash }])).resolves.toBeNull();
  });

  it('el error de formato no repite el código recibido', async function () {
    await expect(hashearCodigoGuardado('secreto-mal-escrito')).rejects.toThrow(/^((?!secreto).)*$/);
  });
});
