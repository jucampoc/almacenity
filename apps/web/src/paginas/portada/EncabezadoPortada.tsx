import { LogIn } from 'lucide-react';
import { Link } from 'react-router';
import { CLASES_BOTON_SECUNDARIO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { RUTA_LOGO_MARCA } from '../../componentes/navegacion/MarcaAplicacion';
import { RUTA_INICIO } from '../../rutas/navegacion';
import { useSesion } from '../../sesion/useSesion';
import { ENLACES_SECCIONES, type EnlaceSeccion } from './contenido';
import { enlaceDeAcceso, RUTA_PORTADA } from './sitio';

const CLASES_MARCA = 'inline-flex min-h-12 items-center gap-2 text-subtitulo text-texto';
const CLASES_ENLACE =
  'inline-flex min-h-12 items-center rounded-sm px-3 text-cuerpo font-medium text-texto hover:text-texto-primario hover:underline';

function AccesoPortada() {
  const { usuario } = useSesion();
  if (usuario) {
    return (
      <Link to={RUTA_INICIO} className={CLASES_BOTON_SECUNDARIO}>
        Ir a mi panel
      </Link>
    );
  }
  const enlace = enlaceDeAcceso(window.location.hostname);
  const contenido = (
    <>
      <LogIn size={TAMANO_ICONO.control} aria-hidden="true" />
      Iniciar sesión
    </>
  );
  return enlace.startsWith('/') ? (
    <Link to={enlace} className={CLASES_BOTON_SECUNDARIO}>
      {contenido}
    </Link>
  ) : (
    <a href={enlace} className={CLASES_BOTON_SECUNDARIO}>
      {contenido}
    </a>
  );
}

function Marca({ volverAPortada }: { volverAPortada: boolean }) {
  const contenido = (
    <>
      <img
        src={RUTA_LOGO_MARCA}
        alt=""
        width={32}
        height={32}
        className="h-8 w-8 shrink-0 rounded-sm"
      />
      Almacenity
    </>
  );
  return volverAPortada ? (
    <Link to={RUTA_PORTADA} className={CLASES_MARCA}>
      {contenido}
    </Link>
  ) : (
    <span className={CLASES_MARCA}>{contenido}</span>
  );
}

function EnlaceMenu({ destino, etiqueta }: EnlaceSeccion) {
  return destino.startsWith('/') ? (
    <Link to={destino} className={CLASES_ENLACE}>
      {etiqueta}
    </Link>
  ) : (
    <a href={destino} className={CLASES_ENLACE}>
      {etiqueta}
    </a>
  );
}

interface PropiedadesEncabezadoPortada {
  enlaces?: EnlaceSeccion[];
  volverAPortada?: boolean;
}

export function EncabezadoPortada({
  enlaces = ENLACES_SECCIONES,
  volverAPortada = false,
}: PropiedadesEncabezadoPortada) {
  return (
    <header className="sticky top-0 z-30 border-b border-borde bg-superficie">
      <div className="relative mx-auto flex min-h-16 max-w-6xl items-center gap-4 px-4 py-2 md:px-6">
        <a
          href="#contenido"
          className={`${CLASES_BOTON_SECUNDARIO} absolute top-2 left-4 z-10 -translate-y-24 focus:translate-y-0`}
        >
          Saltar al contenido
        </a>
        <Marca volverAPortada={volverAPortada} />
        <nav aria-label="Secciones de la página" className="ml-auto hidden lg:block">
          <ul className="flex items-center gap-2">
            {enlaces.map(function (enlace) {
              return (
                <li key={enlace.destino}>
                  <EnlaceMenu {...enlace} />
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="ml-auto shrink-0 lg:ml-0">
          <AccesoPortada />
        </div>
      </div>
    </header>
  );
}
