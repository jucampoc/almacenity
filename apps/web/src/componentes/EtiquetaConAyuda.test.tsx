import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EtiquetaConAyuda } from './EtiquetaConAyuda';

const TEXTO = 'Ventas netas menos el costo de los productos vendidos.';

function renderizar() {
  return render(
    <>
      <dl data-testid="tarjeta">
        <dt>
          <EtiquetaConAyuda etiqueta="Utilidad bruta" tema="utilidad bruta" explicacion={TEXTO} />
        </dt>
        <dd>$ 100</dd>
      </dl>
      <button type="button">Otro control</button>
    </>,
  );
}

function botonInformacion() {
  return screen.getByRole('button', { name: 'Información sobre utilidad bruta' });
}

function dialogo() {
  return screen.getByRole('dialog', { name: '¿Qué significa utilidad bruta?' });
}

describe('EtiquetaConAyuda', function () {
  it('muestra la etiqueta y un botón de información cerrado, sin texto permanente', function () {
    renderizar();

    expect(screen.getByRole('term')).toHaveTextContent('Utilidad bruta');
    expect(botonInformacion()).toHaveAttribute('aria-expanded', 'false');
    expect(botonInformacion()).toHaveAttribute('aria-haspopup', 'dialog');
    expect(botonInformacion()).not.toHaveAttribute('aria-controls');
    expect(botonInformacion()).toHaveClass('size-control');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(TEXTO)).not.toBeInTheDocument();
  });

  it('abre la explicación en una capa flotante separada que no expande la card', async function () {
    const usuario = userEvent.setup();
    renderizar();
    const tarjeta = screen.getByTestId('tarjeta');
    const contenidoAntes = tarjeta.textContent;
    const hijosAntes = tarjeta.querySelectorAll('*').length;

    await usuario.click(botonInformacion());

    const panel = dialogo();
    expect(panel.parentElement).toBe(document.body);
    expect(tarjeta).not.toContainElement(panel);
    expect(tarjeta.textContent).toBe(contenidoAntes);
    expect(tarjeta.querySelectorAll('*')).toHaveLength(hijosAntes);
    expect(panel).toHaveClass('fixed', 'z-50', 'overflow-y-auto');
    expect(panel).toHaveAttribute('data-modo');
    expect(panel.style.top).not.toBe('');
    expect(panel.style.left).not.toBe('');
  });

  it('relaciona el botón con el panel, anuncia título y texto y mueve el foco al panel', async function () {
    const usuario = userEvent.setup();
    renderizar();

    await usuario.click(botonInformacion());

    const panel = dialogo();
    expect(panel).toHaveAccessibleDescription(TEXTO);
    expect(panel).toHaveAttribute('aria-modal', 'false');
    expect(botonInformacion()).toHaveAttribute('aria-expanded', 'true');
    expect(botonInformacion()).toHaveAttribute('aria-controls', panel.id);
    expect(panel).toHaveFocus();
    expect(panel).toHaveClass('motion-safe:animate-aparecer', 'motion-reduce:animate-none');
  });

  it('el botón Cerrar oculta la explicación y devuelve el foco al botón de información', async function () {
    const usuario = userEvent.setup();
    renderizar();
    await usuario.click(botonInformacion());

    await usuario.click(
      within(dialogo()).getByRole('button', { name: 'Cerrar información sobre utilidad bruta' }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(botonInformacion()).toHaveAttribute('aria-expanded', 'false');
    expect(botonInformacion()).toHaveFocus();
  });

  it('se abre con Enter o Espacio y se cierra con Escape devolviendo el foco', async function () {
    const usuario = userEvent.setup();
    renderizar();

    await usuario.tab();
    expect(botonInformacion()).toHaveFocus();
    await usuario.keyboard('{Enter}');
    expect(dialogo()).toHaveFocus();
    await usuario.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(botonInformacion()).toHaveFocus();

    await usuario.keyboard(' ');
    expect(dialogo()).toBeInTheDocument();
    await usuario.keyboard('{Escape}');
    expect(botonInformacion()).toHaveFocus();
  });

  it('un clic fuera del panel lo cierra sin robar el foco del nuevo destino', async function () {
    const usuario = userEvent.setup();
    renderizar();
    await usuario.click(botonInformacion());

    await usuario.click(screen.getByRole('button', { name: 'Otro control' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Otro control' })).toHaveFocus();
  });

  it('un clic fuera sobre contenido no enfocable también lo cierra', async function () {
    const usuario = userEvent.setup();
    renderizar();
    await usuario.click(botonInformacion());

    await usuario.click(screen.getByText('$ 100'));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('un clic dentro del panel no lo cierra y volver a pulsar el botón lo cierra', async function () {
    const usuario = userEvent.setup();
    renderizar();
    await usuario.click(botonInformacion());

    await usuario.click(within(dialogo()).getByText(TEXTO));
    expect(dialogo()).toBeInTheDocument();

    await usuario.click(botonInformacion());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('si el foco sale del panel hacia otro control, se cierra', async function () {
    const usuario = userEvent.setup();
    renderizar();
    await usuario.click(botonInformacion());

    fireEvent.blur(dialogo(), {
      relatedTarget: screen.getByRole('button', { name: 'Otro control' }),
    });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('en pantallas angostas se muestra centrado', async function () {
    const anchoOriginal = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 360 });
    const usuario = userEvent.setup();
    renderizar();

    await usuario.click(botonInformacion());

    expect(dialogo()).toHaveAttribute('data-modo', 'centrado');
    expect(dialogo().style.transform).toBe('translate(-50%, -50%)');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: anchoOriginal });
  });

  it('se reposiciona al cambiar el tamaño de la ventana', async function () {
    const anchoOriginal = window.innerWidth;
    const usuario = userEvent.setup();
    renderizar();
    await usuario.click(botonInformacion());
    expect(dialogo()).not.toHaveAttribute('data-modo', 'centrado');

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 360 });
    fireEvent(window, new Event('resize'));

    expect(dialogo()).toHaveAttribute('data-modo', 'centrado');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: anchoOriginal });
  });
});
