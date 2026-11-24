import type { ExecutionContext } from '@nestjs/common';
import { ContadorVentana } from './contador-ventana';
import { claveUsuario } from './pedidos-por-cliente';

function contexto(solicitud: object): ExecutionContext {
  return {
    switchToHttp: function () {
      return {
        getRequest: function () {
          return solicitud;
        },
      };
    },
  } as unknown as ExecutionContext;
}

function usuario(sub: number, empresaId: number) {
  return { sub, nombre: `Usuario ${sub}`, rol: 'cliente', empresaId, permisos: [] };
}

describe('claveUsuario', function () {
  it('incluye la empresa y el usuario de la sesión validada', function () {
    expect(claveUsuario(contexto({ usuario: usuario(7, 3) }))).toBe('empresa:3|usuario:7');
  });

  it('ignora la empresa que el cliente declare en encabezados, consulta o cuerpo', function () {
    const declarada = contexto({
      usuario: usuario(7, 3),
      headers: { 'x-empresa-id': '1' },
      query: { empresaId: '1' },
      body: { empresaId: 1 },
    });

    expect(claveUsuario(declarada)).toBe('empresa:3|usuario:7');
  });

  it('sin sesión no genera clave', function () {
    expect(claveUsuario(contexto({}))).toBe('');
  });

  it('los contadores de usuarios de empresas distintas no se comparten', function () {
    const contador = new ContadorVentana(1, 60_000);
    const deB = claveUsuario(contexto({ usuario: usuario(9, 2) }));
    const deA = claveUsuario(contexto({ usuario: usuario(4, 1) }));

    contador.registrar(deB);

    expect(contador.consultar(deB).bloqueado).toBe(true);
    expect(contador.consultar(deA).bloqueado).toBe(false);
  });
});
