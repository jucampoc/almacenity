import { Heading } from '@astryxdesign/core/Heading';
import { useQuery } from '@tanstack/react-query';
import { Package, PanelTop, Store, Tags } from 'lucide-react';
import { useState } from 'react';
import { RUTA_BIENVENIDA, type Categoria, type EnlacesTienda } from '@almacenity/tipos';
import { clavesEnlaces, obtenerEnlacesTienda } from '../../api/enlaces';
import { rutaMayorista } from '../../catalogo/enlaceMayorista';
import { Aviso } from '../../componentes/Aviso';
import { FilaCuenta, TarjetaFilas } from '../../componentes/cuentas/FilaCuenta';
import { SeccionCuenta } from '../../componentes/cuentas/SeccionCuenta';
import { DireccionEmpresa } from '../../componentes/enlaces/DireccionEmpresa';
import { FilaEnlace } from '../../componentes/enlaces/FilaEnlace';
import { CampoSelector } from '../../componentes/formulario/CampoSelector';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { MensajeError } from '../../componentes/MensajeError';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

function urlDeCatalogo(tienda: string, categoria?: Categoria): string {
  const destino = new URL('/catalogo', tienda);
  if (categoria) {
    destino.searchParams.set('categoria', String(categoria.id));
  }
  return destino.href;
}

interface PropiedadesCategorias {
  tienda: string;
  subdominio: string;
  categorias: Categoria[];
}

function EnlacesPorCategoria({ tienda, subdominio, categorias }: PropiedadesCategorias) {
  const [elegida, asignarElegida] = useState<number | null>(null);
  const categoria =
    categorias.find(function (opcion) {
      return opcion.id === elegida;
    }) ?? categorias[0];

  if (!categoria) {
    return (
      <p className="text-cuerpo text-texto-suave">
        Todavía no hay categorías con productos publicados.
      </p>
    );
  }
  return (
    <>
      <div className="w-full max-w-sm">
        <CampoSelector
          id="categoria-enlace"
          etiqueta="Categoría"
          value={categoria.id}
          onChange={function (evento) {
            asignarElegida(Number(evento.target.value));
          }}
        >
          {categorias.map(function (opcion) {
            return (
              <option key={opcion.id} value={opcion.id}>
                {opcion.nombre}
              </option>
            );
          })}
        </CampoSelector>
      </div>
      <TarjetaFilas>
        <FilaEnlace
          key={categoria.id}
          titulo={categoria.nombre}
          descripcion="Abre el catálogo solo con los productos de esta categoría."
          icono={Tags}
          url={urlDeCatalogo(tienda, categoria)}
          archivoQr={`qr-${subdominio}-categoria-${categoria.id}`}
        />
      </TarjetaFilas>
    </>
  );
}

function ContenidoEnlaces({ subdominio, tienda, codigoMayorista, categorias }: EnlacesTienda) {
  const configurarMayorista = (
    <EnlaceBoton to="/enlaces/mayorista" variante="principal">
      Configurar
    </EnlaceBoton>
  );
  const personalizar = (
    <EnlaceBoton to="/enlaces/bienvenida" variante="principal">
      Personalizar
    </EnlaceBoton>
  );
  return (
    <>
      {tienda ? (
        <>
          <SeccionCuenta
            titulo="Catálogo público"
            descripcion="Cualquier persona puede abrirlo sin iniciar sesión y ver productos, precios y disponibilidad."
          >
            <TarjetaFilas>
              <FilaEnlace
                titulo="Catálogo completo"
                descripcion="Todos los productos publicados."
                icono={Store}
                url={urlDeCatalogo(tienda)}
                archivoQr={`qr-${subdominio}-catalogo`}
              />
            </TarjetaFilas>
          </SeccionCuenta>
          <SeccionCuenta
            titulo="Enlaces por categoría"
            descripcion="Elige una categoría para compartir solo esa parte del catálogo."
          >
            <EnlacesPorCategoria tienda={tienda} subdominio={subdominio} categorias={categorias} />
          </SeccionCuenta>
        </>
      ) : (
        <Aviso variante="advertencia" titulo="La dirección pública no está configurada">
          Los enlaces aparecerán aquí cuando Almacenity configure su dominio público.
        </Aviso>
      )}
      <SeccionCuenta
        titulo="Catálogo mayorista"
        descripcion="Los mismos productos con precios para mayoristas. Solo lo abre quien tenga el enlace."
      >
        <TarjetaFilas>
          {tienda && codigoMayorista ? (
            <FilaEnlace
              key={codigoMayorista}
              titulo="Catálogo mayorista"
              descripcion="Compártelo solo con tus clientes mayoristas."
              icono={Package}
              url={new URL(rutaMayorista(codigoMayorista), tienda).href}
              archivoQr={`qr-${subdominio}-mayorista`}
              accion={configurarMayorista}
            />
          ) : (
            <FilaCuenta
              titulo="Catálogo mayorista"
              icono={Package}
              detalle={codigoMayorista ? undefined : 'Está apagado. Actívalo para tener su enlace.'}
              acciones={configurarMayorista}
            />
          )}
        </TarjetaFilas>
      </SeccionCuenta>
      <SeccionCuenta
        titulo="Página de bienvenida"
        descripcion="Reúne tu logo, tu catálogo y tus redes en una sola página para compartir."
      >
        <TarjetaFilas>
          {tienda ? (
            <FilaEnlace
              titulo="Página de bienvenida"
              descripcion="Ideal para el perfil de tus redes sociales."
              icono={PanelTop}
              url={new URL(RUTA_BIENVENIDA, tienda).href}
              archivoQr={`qr-${subdominio}-bienvenida`}
              accion={personalizar}
            />
          ) : (
            <FilaCuenta titulo="Página de bienvenida" icono={PanelTop} acciones={personalizar} />
          )}
        </TarjetaFilas>
      </SeccionCuenta>
      <SeccionCuenta
        titulo="Dominio"
        descripcion="La dirección propia de tu empresa. Todas sus páginas públicas cuelgan de ella."
      >
        <TarjetaFilas>
          <DireccionEmpresa subdominio={subdominio} tienda={tienda} />
        </TarjetaFilas>
      </SeccionCuenta>
    </>
  );
}

export function PaginaEnlaces() {
  useTituloDocumento('Enlaces y dominio');
  const consulta = useQuery({ queryKey: clavesEnlaces.tienda, queryFn: obtenerEnlacesTienda });
  return (
    <div className="@container flex w-full max-w-6xl flex-col gap-8">
      <header>
        <Heading level={1}>Enlaces y dominio</Heading>
        <p className="text-cuerpo text-texto-suave">
          Comparte las páginas públicas de tu empresa con un enlace o un código QR.
        </p>
      </header>
      {consulta.isPending && (
        <p role="status" className="text-texto-suave">
          Cargando los enlaces…
        </p>
      )}
      {consulta.isError && (
        <MensajeError
          error={consulta.error}
          alReintentar={function () {
            void consulta.refetch();
          }}
        />
      )}
      {consulta.data && <ContenidoEnlaces {...consulta.data} />}
    </div>
  );
}
