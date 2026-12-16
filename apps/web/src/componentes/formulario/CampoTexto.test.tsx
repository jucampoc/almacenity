import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type FormEvent } from 'react';
import { CampoTexto } from './CampoTexto';

const MOSTRAR = 'Mostrar contraseña';
const OCULTAR = 'Ocultar contraseña';

function FormularioPrueba({
  alEnviar,
  bloqueado = false,
}: {
  alEnviar: () => void;
  bloqueado?: boolean;
}) {
  const [nueva, asignarNueva] = useState('');
  const [confirmacion, asignarConfirmacion] = useState('');
  return (
    <form
      onSubmit={function (evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        alEnviar();
      }}
    >
      <fieldset disabled={bloqueado}>
        <CampoTexto id="correo" etiqueta="Correo" type="email" />
        <CampoTexto
          id="nueva"
          etiqueta="Contraseña nueva"
          type="password"
          value={nueva}
          onChange={function (evento) {
            asignarNueva(evento.target.value);
          }}
        />
        <CampoTexto
          id="confirmacion"
          etiqueta="Confirma la contraseña"
          type="password"
          value={confirmacion}
          onChange={function (evento) {
            asignarConfirmacion(evento.target.value);
          }}
        />
      </fieldset>
      <button type="submit">Enviar</button>
    </form>
  );
}

describe('CampoTexto de contraseña', function () {
  it('revela y vuelve a ocultar el valor sin cambiarlo ni enviar el formulario', async function () {
    const alEnviar = vi.fn();
    const usuario = userEvent.setup();
    render(<FormularioPrueba alEnviar={alEnviar} />);
    const campo = screen.getByLabelText('Contraseña nueva');
    await usuario.type(campo, 'clave-segura');
    expect(campo).toHaveAttribute('type', 'password');

    await usuario.click(screen.getAllByRole('button', { name: MOSTRAR })[0]);
    expect(campo).toHaveAttribute('type', 'text');
    expect(campo).toHaveValue('clave-segura');

    await usuario.click(screen.getByRole('button', { name: OCULTAR }));
    expect(campo).toHaveAttribute('type', 'password');
    expect(campo).toHaveValue('clave-segura');
    expect(screen.getByLabelText('Contraseña nueva')).toBe(campo);
    expect(alEnviar).not.toHaveBeenCalled();
  });

  it('asocia cada botón con su campo y solo revela ese', async function () {
    const usuario = userEvent.setup();
    render(<FormularioPrueba alEnviar={vi.fn()} />);
    const botones = screen.getAllByRole('button', { name: MOSTRAR });
    expect(botones).toHaveLength(2);
    expect(botones[0]).toHaveAttribute('aria-controls', 'nueva');
    expect(botones[0]).toHaveAccessibleDescription('Contraseña nueva');
    expect(botones[1]).toHaveAttribute('aria-controls', 'confirmacion');
    expect(botones[1]).toHaveAccessibleDescription('Confirma la contraseña');

    await usuario.click(botones[1]);

    expect(screen.getByLabelText('Contraseña nueva')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Confirma la contraseña')).toHaveAttribute('type', 'text');
  });

  it('funciona con el teclado sin enviar el formulario', async function () {
    const alEnviar = vi.fn();
    const usuario = userEvent.setup();
    render(<FormularioPrueba alEnviar={alEnviar} />);
    const campo = screen.getByLabelText('Contraseña nueva');
    await usuario.click(campo);
    await usuario.tab();
    expect(screen.getAllByRole('button', { name: MOSTRAR })[0]).toHaveFocus();

    await usuario.keyboard('{Enter}');
    expect(campo).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: OCULTAR })).toHaveFocus();

    await usuario.keyboard(' ');
    expect(campo).toHaveAttribute('type', 'password');
    expect(alEnviar).not.toHaveBeenCalled();
  });

  it('deshabilita el botón junto con el formulario', function () {
    render(<FormularioPrueba alEnviar={vi.fn()} bloqueado />);
    screen.getAllByRole('button', { name: MOSTRAR }).forEach(function (boton) {
      expect(boton).toBeDisabled();
    });
  });
});
