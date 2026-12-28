import { LogIn } from 'lucide-react';
import { Link } from 'react-router';
import { BotonTema } from '../../componentes/BotonTema';
import { AnclaBoton } from '../../componentes/formulario/AnclaBoton';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { EnlaceNavegacion } from '../../componentes/navegacion/EnlaceNavegacion';
import { RUTA_LOGO_MARCA } from '../../componentes/navegacion/MarcaAplicacion';
import { RUTA_INICIO } from '../../rutas/navegacion';
import { useSesion } from '../../sesion/useSesion';
import { ENLACES_SECCIONES, type EnlaceSeccion } from './contenido';
import { enlaceDeAcceso, RUTA_PORTADA } from './sitio';

const CLASES_MARCA = 'inline-flex min-h-control items-center gap-2 text-subtitulo text-texto';

function AccesoPortada() {
  const { usuario } = useSesion();
  if (usuario) {
    return (
      <EnlaceBoton to={RUTA_INICIO} variante="secundario">
        Ir a mi panel
      </EnlaceBoton>
    );
  }
  const enlace = enlaceDeAcceso(window.location.hostname);
  return enlace.startsWith('/') ? (
    <EnlaceBoton to={enlace} variante="secundario" icono={LogIn}>
      Iniciar sesión
    </EnlaceBoton>
  ) : (
    <AnclaBoton href={enlace} variante="secundario" icono={LogIn}>
      Iniciar sesión
    </AnclaBoton>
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
      <span className="sr-only sm:not-sr-only">Almacenity</span>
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
        <AnclaBoton
          href="#contenido"
          variante="secundario"
          className="absolute top-2 left-4 z-10 -translate-y-24 focus:translate-y-0"
        >
          Saltar al contenido
        </AnclaBoton>
        <Marca volverAPortada={volverAPortada} />
        <nav aria-label="Secciones de la página" className="ml-auto hidden lg:block">
          <ul className="flex items-center gap-2">
            {enlaces.map(function (enlace) {
              return (
                <li key={enlace.destino}>
                  <EnlaceNavegacion {...enlace} />
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2 lg:ml-0">
          <BotonTema />
          <AccesoPortada />
        </div>
      </div>
    </header>
  );
}
