import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { OrigenCentralService } from '../../seguridad/sesiones/origen-central.service';
import type { MayoristaService } from '../mayorista/mayorista.service';
import { EnlacesTiendaController } from './enlaces-tienda.controller';
import type { EnlacesTiendaRepository } from './enlaces-tienda.repository';
import { EnlacesTiendaService } from './enlaces-tienda.service';

const CATEGORIAS = [{ id: 4, nombre: 'Muñecas' }];

function controlador(variables: Record<string, string>) {
  const configuracion = new ConfigService(variables);
  const subdominio = jest.fn().mockResolvedValue('supertoys');
  const repositorio = {
    subdominio,
    categoriasPublicadas: jest.fn().mockResolvedValue(CATEGORIAS),
  } as unknown as EnlacesTiendaRepository;
  const servicio = new EnlacesTiendaService(
    repositorio,
    new OrigenCentralService(configuracion),
    { codigoActivo: jest.fn().mockResolvedValue(null) } as unknown as MayoristaService,
    configuracion,
  );
  return { control: new EnlacesTiendaController(servicio), subdominio };
}

function usuario(clase: string): UsuarioAutenticado {
  return { sub: 1, empresaId: 7, clase } as UsuarioAutenticado;
}

describe('Enlaces de la tienda', function () {
  it('usa el dominio público y el subdominio de la empresa de la sesión', async function () {
    const { control, subdominio } = controlador({
      CENTRAL_ORIGEN: 'https://app.almacenity.com',
      DOMINIO_PUBLICO: 'almacenity.com',
    });

    await expect(control.consultar(usuario('dueno'))).resolves.toEqual({
      subdominio: 'supertoys',
      tienda: 'https://supertoys.almacenity.com',
      codigoMayorista: null,
      categorias: CATEGORIAS,
    });
    expect(subdominio).toHaveBeenCalledWith(7);
  });

  it('sin dominio público no inventa una dirección', async function () {
    const { control } = controlador({ CENTRAL_ORIGEN: 'https://app.almacenity.com' });

    await expect(control.consultar(usuario('dueno'))).resolves.toMatchObject({ tienda: null });
  });

  it.each(['empleado', 'cliente', 'desarrollador'])(
    'rechaza a la clase %s',
    async function (clase) {
      const { control, subdominio } = controlador({});

      await expect(control.consultar(usuario(clase))).rejects.toBeInstanceOf(ForbiddenException);
      expect(subdominio).not.toHaveBeenCalled();
    },
  );
});
