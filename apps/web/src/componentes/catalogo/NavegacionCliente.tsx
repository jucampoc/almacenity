import {
  ClipboardList,
  LogOut,
  Menu,
  MonitorSmartphone,
  Store,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { rutaDeEntrada } from '../../sesion/almacenamiento';
import { useSesion } from '../../sesion/useSesion';
import { CLASES_BOTON_SECUNDARIO, CLASES_BOTON_TEXTO } from '../formulario/estilos';
import { TAMANO_ICONO } from '../iconos';

const ID_MENU_CLIENTE = 'menu-cliente';

interface OpcionCliente {
  ruta: string;
  etiqueta: string;
  icono: LucideIcon;
  activa: (ruta: string) => boolean;
}

const OPCIONES_CLIENTE: OpcionCliente[] = [
  {
    ruta: '/',
    etiqueta: 'Catálogo',
    icono: Store,
    activa: function (ruta) {
      return (
        ruta === '/' || (ruta.startsWith('/catalogo') && !ruta.startsWith('/catalogo/carrito'))
      );
    },
  },
  {
    ruta: '/mis-pedidos',
    etiqueta: 'Mis pedidos',
    icono: ClipboardList,
    activa: function (ruta) {
      return ruta.startsWith('/mis-pedidos');
    },
  },
  {
    ruta: '/perfil',
    etiqueta: 'Perfil',
    icono: UserRound,
    activa: function (ruta) {
      return ruta.startsWith('/perfil');
    },
  },
];

const OPCION_MIS_SESIONES: OpcionCliente = {
  ruta: '/mis-sesiones',
  etiqueta: 'Mis sesiones',
  icono: MonitorSmartphone,
  activa: function (ruta) {
    return ruta.startsWith('/mis-sesiones');
  },
};

const CLASES_OPCION = 'flex min-h-12 items-center gap-2 rounded-sm px-3 text-cuerpo hover:bg-fondo';

function clasesOpcion(activa: boolean): string {
  return activa
    ? `${CLASES_OPCION} bg-primario-suave font-semibold text-on-primario-suave`
    : `${CLASES_OPCION} text-texto`;
}

interface PropiedadesListaOpciones {
  alElegir?: () => void;
  vertical?: boolean;
}

function ListaOpciones({ alElegir, vertical = false }: PropiedadesListaOpciones) {
  const { pathname } = useLocation();
  const { sesionCentral } = useSesion();
  const opciones = sesionCentral ? [...OPCIONES_CLIENTE, OPCION_MIS_SESIONES] : OPCIONES_CLIENTE;
  return (
    <ul className={vertical ? 'flex flex-col gap-1' : 'flex items-center gap-1'}>
      {opciones.map(function (opcion) {
        const Icono = opcion.icono;
        const activa = opcion.activa(pathname);
        return (
          <li key={opcion.ruta}>
            <Link
              to={opcion.ruta}
              aria-current={activa ? 'page' : undefined}
              onClick={alElegir}
              className={clasesOpcion(activa)}
            >
              <Icono size={TAMANO_ICONO.control} aria-hidden="true" />
              {opcion.etiqueta}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function useSalirCliente(): () => void {
  const { cerrarSesion } = useSesion();
  const navegar = useNavigate();
  return function () {
    const destino = rutaDeEntrada();
    cerrarSesion();
    navegar(destino, { replace: true });
  };
}

function useMenuCliente() {
  const { pathname } = useLocation();
  const [abierto, asignarAbierto] = useState(false);
  const [rutaAbierta, asignarRutaAbierta] = useState(pathname);
  if (abierto && rutaAbierta !== pathname) {
    asignarAbierto(false);
  }
  useEffect(
    function () {
      if (!abierto) {
        return;
      }
      function alTecla(evento: KeyboardEvent) {
        if (evento.key === 'Escape') {
          asignarAbierto(false);
        }
      }
      document.addEventListener('keydown', alTecla);
      return function () {
        document.removeEventListener('keydown', alTecla);
      };
    },
    [abierto],
  );
  return {
    abierto,
    cambiar: function (siguiente: boolean) {
      asignarRutaAbierta(pathname);
      asignarAbierto(siguiente);
    },
  };
}

interface PropiedadesNavegacionCliente {
  carrito: ReactNode;
}

export function NavegacionCliente({ carrito }: PropiedadesNavegacionCliente) {
  const salir = useSalirCliente();
  const menu = useMenuCliente();
  return (
    <>
      <nav aria-label="Navegación del cliente" className="hidden md:block">
        <ListaOpciones />
      </nav>
      {carrito}
      <button
        type="button"
        onClick={salir}
        className={`${CLASES_BOTON_TEXTO} hidden min-h-12 md:inline-flex`}
      >
        <LogOut size={TAMANO_ICONO.control} aria-hidden="true" />
        Cerrar sesión
      </button>
      <button
        type="button"
        aria-expanded={menu.abierto}
        aria-controls={ID_MENU_CLIENTE}
        onClick={function () {
          menu.cambiar(!menu.abierto);
        }}
        className={`${CLASES_BOTON_SECUNDARIO} px-3 md:hidden`}
      >
        {menu.abierto ? (
          <X size={TAMANO_ICONO.control} aria-hidden="true" />
        ) : (
          <Menu size={TAMANO_ICONO.control} aria-hidden="true" />
        )}
        <span className="sr-only">Menú</span>
      </button>
      {menu.abierto && (
        <nav
          id={ID_MENU_CLIENTE}
          aria-label="Menú del cliente"
          className="absolute inset-x-0 top-full border-b border-borde bg-superficie p-2 shadow-flotante md:hidden"
        >
          <ListaOpciones
            vertical
            alElegir={function () {
              menu.cambiar(false);
            }}
          />
          <button
            type="button"
            onClick={function () {
              menu.cambiar(false);
              salir();
            }}
            className={`${CLASES_OPCION} w-full text-texto`}
          >
            <LogOut size={TAMANO_ICONO.control} aria-hidden="true" />
            Cerrar sesión
          </button>
        </nav>
      )}
    </>
  );
}
