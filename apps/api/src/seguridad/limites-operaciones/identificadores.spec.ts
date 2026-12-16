import { identificadorDe, type SolicitudConIdentificador } from './identificadores';

function con(datos: object): SolicitudConIdentificador {
  return datos as SolicitudConIdentificador;
}

describe('identificadorDe (D215)', function () {
  it('el correo y el código de empresa se normalizan igual que en el inicio de sesión', function () {
    const escritos = [
      { codigoEmpresa: 'bodega', correo: 'ana@bodega.test' },
      { codigoEmpresa: ' BODEGA ', correo: ' Ana@Bodega.TEST ' },
    ].map(function (body) {
      return identificadorDe('correo_empresa', con({ body }));
    });
    expect(escritos[0]).not.toBeNull();
    expect(escritos[1]).toBe(escritos[0]);
    expect(
      identificadorDe(
        'correo_empresa',
        con({ body: { codigoEmpresa: 'otra', correo: 'ana@bodega.test' } }),
      ),
    ).not.toBe(escritos[0]);
  });

  it('el teléfono no depende del encabezado Host, que elige quien llama', function () {
    const primero = identificadorDe(
      'telefono',
      con({ hostname: 'a.test', body: { telefono: '300 000 0001' } }),
    );
    expect(
      identificadorDe('telefono', con({ hostname: 'b.test', body: { telefono: '3000000001' } })),
    ).toBe(primero);
  });

  it('la cuenta y el operador salen de la sesión, nunca del cuerpo', function () {
    const body = { empresaId: 9, sub: 9, operadorId: 9, correo: 'ana@bodega.test' };
    expect(identificadorDe('cuenta', con({ body }))).toBeNull();
    expect(identificadorDe('operador', con({ body }))).toBeNull();
    expect(identificadorDe('cuenta', con({ body, usuario: { empresaId: 1, sub: 2 } }))).toBe(
      '["cuenta",1,2]',
    );
    expect(identificadorDe('operador', con({ body, sesionPlataforma: { operadorId: 3 } }))).toBe(
      '["operador",3]',
    );
  });

  it.each([
    undefined,
    {},
    { correo: 5, codigoEmpresa: 'a' },
    { correo: 'a@b.test' },
    { correo: ' ' },
  ])('un cuerpo incompleto (%j) no tiene identificador: lo rechaza la validación', function (body) {
    expect(identificadorDe('correo_empresa', con({ body }))).toBeNull();
  });

  it('un valor no puede imitar la clave de otro', function () {
    expect(
      identificadorDe('correo_empresa', con({ body: { codigoEmpresa: 'a","b', correo: 'c' } })),
    ).not.toBe(
      identificadorDe('correo_empresa', con({ body: { codigoEmpresa: 'a', correo: 'b","c' } })),
    );
  });
});
