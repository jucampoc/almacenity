import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EtiquetaConAyuda } from './EtiquetaConAyuda';

const TEXTO = 'Ventas netas menos el costo de los productos vendidos.';

function renderizar() {
  return render(
    <dl>
      <dt>
        <EtiquetaConAyuda etiqueta="Utilidad bruta" tema="utilidad bruta" explicacion={TEXTO} />
      </dt>
      <dd>$ 100</dd>
    </dl>,
  );
}

function botonInformacion() {
  return screen.getByRole('button', { name: 'Información sobre utilidad bruta' });
}

describe('EtiquetaConAyuda', function () {
  it('muestra la etiqueta y un botón de información cerrado, sin texto permanente', function () {
    renderizar();

    expect(screen.getByRole('term')).toHaveTextContent('Utilidad bruta');
    expect(botonInformacion()).toHaveAttribute('aria-expanded', 'false');
    expect(botonInformacion()).not.toHaveAttribute('aria-controls');
    expect(botonInformacion()).toHaveClass('size-12');
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(screen.queryByText(TEXTO)).not.toBeInTheDocument();
  });

  it('al hacer clic muestra la explicación junto al dato y la asocia al botón', async function () {
    const usuario = userEvent.setup();
    renderizar();

    await usuario.click(botonInformacion());

    const nota = screen.getByRole('note', { name: 'Qué significa utilidad bruta' });
    expect(nota).toHaveTextContent(TEXTO);
    expect(botonInformacion()).toHaveAttribute('aria-expanded', 'true');
    expect(botonInformacion()).toHaveAttribute('aria-controls', nota.id);
    expect(nota).toHaveClass('motion-safe:animate-aparecer', 'motion-reduce:animate-none');
    expect(nota.closest('dt')).toBe(screen.getByRole('term'));
  });

  it('el control Cerrar oculta la explicación y devuelve el foco al botón', async function () {
    const usuario = userEvent.setup();
    renderizar();
    await usuario.click(botonInformacion());

    await usuario.click(
      screen.getByRole('button', { name: 'Cerrar información sobre utilidad bruta' }),
    );

    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(botonInformacion()).toHaveAttribute('aria-expanded', 'false');
    expect(botonInformacion()).toHaveFocus();
  });

  it('se abre con Enter o Espacio, se cierra con Escape y el foco vuelve al botón', async function () {
    const usuario = userEvent.setup();
    renderizar();

    await usuario.tab();
    expect(botonInformacion()).toHaveFocus();
    await usuario.keyboard('{Enter}');
    expect(screen.getByRole('note')).toHaveTextContent(TEXTO);

    await usuario.tab();
    expect(
      screen.getByRole('button', { name: 'Cerrar información sobre utilidad bruta' }),
    ).toHaveFocus();
    await usuario.keyboard('{Escape}');

    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(botonInformacion()).toHaveFocus();

    await usuario.keyboard(' ');
    expect(screen.getByRole('note')).toBeInTheDocument();
    await usuario.keyboard(' ');
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('Escape no hace nada si la explicación está cerrada', async function () {
    const usuario = userEvent.setup();
    renderizar();

    await usuario.tab();
    await usuario.keyboard('{Escape}');

    expect(botonInformacion()).toHaveFocus();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });
});
