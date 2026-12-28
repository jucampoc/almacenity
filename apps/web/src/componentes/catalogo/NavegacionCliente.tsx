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
import { useLocation, useNavigate } from 'react-router';
import { Boton } from '../formulario/Boton';
import { RUTA_INICIO } from '../../rutas/navegacion';
import { RUTA_INICIAR_SESION } from '../../sesion/almacenamiento';
import { useSesion } from '../../sesion/useSesion';
import { TAMANO_ICONO } from '../iconos';
import { EnlaceNavegacion } from '../navegacion/EnlaceNavegacion';

const ID_MENU_CLIENTE = 'menu-cliente';

interface OpcionCliente {
  ruta: string;
  etiqueta: string;
  icono: LucideIcon;
  activa: (ruta: string) => boolean;
}

const OPCIONES_CLIENTE: OpcionCliente[] = [
  {
    ruta: RUTA_INICIO,
    etiqueta: 'Catálogo',
    icono: Store,
    activa: function (ruta) {
      return (
        ruta === RUTA_INICIO ||
        (ruta.startsWith('/catalogo') && !ruta.startsWith('/catalogo/carrito'))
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

interface PropiedadesListaOpciones {
  alElegir?: () => void;
  vertical?: boolean;
}

function ListaOpciones({ alElegir, vertical = false }: PropiedadesListaOpciones) {
  const { pathname } = useLocation();
  const opciones = [...OPCIONES_CLIENTE, OPCION_MIS_SESIONES];
  return (
    <ul className={vertical ? 'flex flex-col gap-1' : 'flex items-center gap-1'}>
      {opciones.map(function (opcion) {
        return (
          <li key={opcion.ruta}>
            <EnlaceNavegacion
              destino={opcion.ruta}
              etiqueta={opcion.etiqueta}
              icono={opcion.icono}
              activo={opcion.activa(pathname)}
              alElegir={alElegir}
              className={vertical ? 'w-full' : ''}
            />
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
    cerrarSesion();
    navegar(RUTA_INICIAR_SESION, { replace: true });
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
      <Boton onClick={salir} variante="texto" icono={LogOut} className="hidden md:inline-flex">
        Cerrar sesión
      </Boton>
      <Boton
        aria-expanded={menu.abierto}
        aria-controls={ID_MENU_CLIENTE}
        onClick={function () {
          menu.cambiar(!menu.abierto);
        }}
        variante="secundario"
        className="md:hidden"
      >
        {menu.abierto ? (
          <X size={TAMANO_ICONO.control} aria-hidden="true" />
        ) : (
          <Menu size={TAMANO_ICONO.control} aria-hidden="true" />
        )}
        <span className="sr-only">Menú</span>
      </Boton>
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
          <Boton
            variante="texto"
            icono={LogOut}
            onClick={function () {
              menu.cambiar(false);
              salir();
            }}
            className="w-full justify-start"
          >
            Cerrar sesión
          </Boton>
        </nav>
      )}
    </>
  );
}
