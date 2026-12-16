import { PARAMETRO_EMPRESA_ENLACE, RUTA_COMPRA_CENTRAL } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { condicionesRegistroCliente, verificarRegistroCliente } from '../../api/compra';
import { leerCompraEnCurso } from '../../compra/almacenamiento';
import { versionDe } from '../../compra/textosLegales';
import {
  CamposContrasenaNueva,
  MENSAJE_CONFIRMACION_DISTINTA,
} from '../../componentes/cuentas/CamposContrasenaNueva';
import { EnlaceIncompleto } from '../../componentes/cuentas/EnlaceIncompleto';
import { MarcoPublico } from '../../componentes/cuentas/MarcoPublico';
import { useEnlaceCuenta, type EnlaceCuenta } from '../../componentes/cuentas/useEnlaceCuenta';
import { IndicadorCarga } from '../../componentes/IndicadorCarga';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { useSesion } from '../../sesion/useSesion';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { AceptacionesLegales } from './textosLegales';

const TITULO = 'Crear cuenta';

function CuentaCreada({ codigoEmpresa }: { codigoEmpresa: string }) {
  const conCompra = leerCompraEnCurso(codigoEmpresa) !== null;
  return (
    <MarcoPublico titulo="Tu cuenta está lista">
      {conCompra ? (
        <Link
          to={`${RUTA_COMPRA_CENTRAL}?${PARAMETRO_EMPRESA_ENLACE}=${encodeURIComponent(codigoEmpresa)}`}
          className={`${CLASES_BOTON_PRINCIPAL} text-center`}
        >
          Continuar con tu compra
        </Link>
      ) : (
        <p role="status" className="text-cuerpo text-texto">
          Para terminar tu pedido, vuelve a la pestaña o al dispositivo donde empezaste la compra y
          entra con tu correo y tu contraseña. Tu carrito sigue allí.
        </p>
      )}
    </MarcoPublico>
  );
}

interface PropiedadesFormulario {
  enlace: EnlaceCuenta;
  alCrear: () => void;
}

function FormularioRegistro({ enlace, alCrear }: PropiedadesFormulario) {
  const { aplicarResultadoCentral } = useSesion();
  const condiciones = useQuery({
    queryKey: ['compra', 'condiciones-registro', enlace.codigoEmpresa],
    queryFn: condicionesRegistroCliente,
    staleTime: 60_000,
  });
  const [nombre, asignarNombre] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [confirmacion, asignarConfirmacion] = useState('');
  const [errorConfirmacion, asignarErrorConfirmacion] = useState<string | undefined>();
  const [aceptados, asignarAceptados] = useState<Record<string, boolean>>({});
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);

  if (condiciones.isPending) {
    return <IndicadorCarga />;
  }
  if (condiciones.isError) {
    return <ErroresApi error={condiciones.error} />;
  }
  const textos = condiciones.data.textos;
  const todosAceptados = textos.every(function (texto) {
    return aceptados[texto.finalidad] === true;
  });

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarError(null);
    if (contrasena !== confirmacion) {
      asignarErrorConfirmacion(MENSAJE_CONFIRMACION_DISTINTA);
      return;
    }
    asignarEnviando(true);
    try {
      const resultado = await verificarRegistroCliente({
        codigoEmpresa: enlace.codigoEmpresa,
        token: enlace.token,
        nombre: nombre.trim(),
        contrasena,
        aceptaciones: {
          terminos: versionDe(textos, 'terminos'),
          avisoTratamiento: versionDe(textos, 'aviso_tratamiento'),
        },
      });
      await aplicarResultadoCentral(resultado);
      alCrear();
    } catch (motivo) {
      asignarError(motivo);
      asignarEnviando(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={function (evento) {
        void enviar(evento);
      }}
    >
      <CampoTexto
        id="nombre-registro"
        etiqueta="Nombre"
        name="nombre"
        autoComplete="name"
        required
        maxLength={100}
        value={nombre}
        onChange={function (evento) {
          asignarNombre(evento.target.value);
        }}
      />
      <CamposContrasenaNueva
        contrasena={contrasena}
        confirmacion={confirmacion}
        errorConfirmacion={errorConfirmacion}
        alCambiarContrasena={asignarContrasena}
        alCambiarConfirmacion={function (valor) {
          asignarConfirmacion(valor);
          asignarErrorConfirmacion(undefined);
        }}
      />
      <AceptacionesLegales textos={textos} aceptados={aceptados} alCambiar={asignarAceptados} />
      <ErroresApi error={error} />
      <button
        type="submit"
        disabled={enviando || !todosAceptados}
        className={CLASES_BOTON_PRINCIPAL}
      >
        {enviando ? 'Creando cuenta…' : 'Crear cuenta'}
      </button>
    </form>
  );
}

export function PaginaConfirmarRegistro() {
  useTituloDocumento(TITULO);
  const enlace = useEnlaceCuenta();
  const [creada, asignarCreada] = useState(false);

  if (!enlace) {
    return (
      <MarcoPublico titulo={TITULO}>
        <EnlaceIncompleto />
      </MarcoPublico>
    );
  }
  if (creada) {
    return <CuentaCreada codigoEmpresa={enlace.codigoEmpresa} />;
  }
  return (
    <MarcoPublico
      titulo={TITULO}
      descripcion="Elige tu contraseña para crear tu cuenta de cliente. Al crearla, tu correo queda confirmado. El enlace vence 30 minutos después de pedirlo."
    >
      <FormularioRegistro
        enlace={enlace}
        alCrear={function () {
          asignarCreada(true);
        }}
      />
    </MarcoPublico>
  );
}
