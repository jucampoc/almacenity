import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import { FormularioPerfilCliente, type DatosPerfilCliente } from './FormularioPerfilCliente';

const INICIAL: DatosPerfilCliente = {
  nombre: 'Tienda',
  telefono: '3001234567',
  direccion: 'Calle 1',
  correoContacto: 'tienda@correo.co',
};

function renderizar(cambios: object = {}) {
  const alEnviar = vi.fn();
  render(
    <FormularioPerfilCliente
      inicial={INICIAL}
      titulo="Perfil del cliente"
      textoBoton="Guardar cambios"
      pendiente={false}
      error={null}
      deshabilitarSinCambios
      alEnviar={alEnviar}
      {...cambios}
    />,
  );
  return alEnviar;
}

describe('FormularioPerfilCliente', function () {
  it('el correo de contacto es opcional y vaciarlo lo quita (D164)', async function () {
    const usuario = userEvent.setup();
    const alEnviar = renderizar();
    const correo = screen.getByLabelText('Correo de contacto (opcional)');
    expect(correo).toHaveAccessibleDescription(/Sin verificar/);
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();

    await usuario.clear(correo);
    await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(alEnviar).toHaveBeenCalledWith({ ...INICIAL, correoContacto: null });
  });

  it('indica cuándo el cliente lo verificó y deja de indicarlo al cambiarlo', async function () {
    const usuario = userEvent.setup();
    renderizar({ correoVerificado: true });
    const correo = screen.getByLabelText('Correo de contacto (opcional)');
    expect(correo).toHaveAccessibleDescription('Verificado por el cliente.');

    await usuario.type(correo, 'm');

    expect(correo).toHaveAccessibleDescription(/No es su correo de acceso/);
  });

  it('un teléfono rechazado muestra solo el mensaje genérico (D167)', function () {
    renderizar({ error: new ErrorApi(409, ['No se pudo guardar.'], { cliente: { id: 2 } }) });

    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo guardar.');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
