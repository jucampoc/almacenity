import { CircleAlert, Plus, Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ERROR_CAMPO,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { rutaPedido } from './navegacion';

const PATRON_NUMERO = /^\d+$/;

export function PaginaPedidos() {
  useTituloDocumento('Pedidos');
  const navegar = useNavigate();
  const [numero, asignarNumero] = useState('');
  const [error, asignarError] = useState('');

  function ir(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const texto = numero.trim().replace(/^#/, '');
    if (!PATRON_NUMERO.test(texto) || Number(texto) < 1) {
      asignarError('Escribe un número de pedido válido');
      return;
    }
    navegar(rutaPedido(Number(texto)));
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-titulo font-bold text-texto">Pedidos</h1>
        <Link to="/pedidos/nuevo" className={CLASES_BOTON_PRINCIPAL}>
          <Plus size={TAMANO_ICONO.control} aria-hidden="true" />
          Nuevo pedido
        </Link>
      </div>
      <form onSubmit={ir} className="flex flex-col gap-1" noValidate>
        <label htmlFor="ir-pedido" className={CLASES_ETIQUETA}>
          Ir al pedido #
        </label>
        <div className="flex gap-2">
          <input
            id="ir-pedido"
            inputMode="numeric"
            autoComplete="off"
            placeholder="Número"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'error-ir-pedido' : undefined}
            value={numero}
            onChange={function (evento) {
              asignarNumero(evento.target.value);
              asignarError('');
            }}
            className={`${CLASES_CONTROL} w-full max-w-xs`}
          />
          <button type="submit" className={CLASES_BOTON_SECUNDARIO}>
            <Search size={TAMANO_ICONO.control} aria-hidden="true" />
            Ir
          </button>
        </div>
        {error && (
          <p id="error-ir-pedido" className={CLASES_ERROR_CAMPO}>
            <CircleAlert size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
      </form>
      <p className="text-cuerpo text-texto-suave">El listado de pedidos llega pronto.</p>
    </div>
  );
}
