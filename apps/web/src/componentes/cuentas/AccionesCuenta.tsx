import { Heading } from '@astryxdesign/core/Heading';
import { useMutation } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import type { UsuarioResumen } from '@almacenity/tipos';
import { Boton } from '../formulario/Boton';
import { iniciarRestablecimiento, type AlcanceCuentas } from '../../api/cuentas';
import { AvisoExito } from '../AvisoExito';
import { ErroresApi } from '../formulario/ErroresApi';

const CLASES_TARJETA =
  'flex flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6';

interface PropiedadesAccionesCuenta {
  usuario: UsuarioResumen;
  alcance: AlcanceCuentas;
}

function Restablecimiento({ usuario, alcance }: PropiedadesAccionesCuenta) {
  const mutacion = useMutation({
    mutationFn: function () {
      return iniciarRestablecimiento(alcance, usuario.id);
    },
  });

  return (
    <section aria-labelledby="titulo-restablecer" className={CLASES_TARJETA}>
      <Heading level={2} id="titulo-restablecer" className="text-cuerpo-destacado font-semibold">
        Restablecer contraseña
      </Heading>
      <p className="text-cuerpo text-texto-suave">
        Enviaremos al correo verificado de {usuario.nombre} un enlace de un solo uso, válido por una
        hora, para que elija una contraseña nueva. Nadie más la ve.
      </p>
      {!usuario.correoVerificado && (
        <p className="text-cuerpo-pequeno text-advertencia-texto">
          Esta cuenta no tiene un correo verificado: no recibirá el enlace.
        </p>
      )}
      <ErroresApi error={mutacion.error} />
      {mutacion.isSuccess && <AvisoExito mensaje={mutacion.data.mensaje} />}
      <div>
        <Boton
          disabled={mutacion.isPending}
          variante="secundario"
          icono={RotateCcw}
          onClick={function () {
            mutacion.mutate();
          }}
        >
          {mutacion.isPending ? 'Enviando…' : 'Enviar enlace de restablecimiento'}
        </Boton>
      </div>
    </section>
  );
}

export function AccionesCuenta(propiedades: PropiedadesAccionesCuenta) {
  const { usuario } = propiedades;
  if (usuario.clase === 'cliente' || usuario.clase === 'desarrollador' || !usuario.activo) {
    return null;
  }
  return <Restablecimiento {...propiedades} />;
}
