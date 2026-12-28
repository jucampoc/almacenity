import type { EnlacesTienda } from '@almacenity/tipos';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Globe } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { cambiarSubdominioPropio, clavesEnlaces } from '../../api/enlaces';
import { Aviso } from '../Aviso';
import { AvisoExito } from '../AvisoExito';
import { FilaCuenta } from '../cuentas/FilaCuenta';
import { Boton } from '../formulario/Boton';
import { CampoTexto } from '../formulario/CampoTexto';
import { ErroresApi } from '../formulario/ErroresApi';

type PropiedadesDireccion = Pick<EnlacesTienda, 'subdominio' | 'tienda'>;

export function DireccionEmpresa({ subdominio, tienda }: PropiedadesDireccion) {
  const clienteConsultas = useQueryClient();
  const [nuevo, asignarNuevo] = useState<string | null>(null);
  const actual = tienda ? new URL(tienda).host : subdominio;
  const cambio = useMutation({
    mutationFn: cambiarSubdominioPropio,
    onSuccess: async function () {
      await clienteConsultas.invalidateQueries({ queryKey: clavesEnlaces.tienda });
      asignarNuevo(null);
    },
  });
  const pedido = (nuevo ?? '').trim().toLowerCase();

  return (
    <FilaCuenta
      titulo={actual}
      icono={Globe}
      detalle="Puedes cambiar la primera parte de la dirección."
      acciones={
        nuevo === null && (
          <Boton
            onClick={function () {
              cambio.reset();
              asignarNuevo('');
            }}
          >
            Cambiar
          </Boton>
        )
      }
      contenido={
        cambio.isSuccess &&
        nuevo === null && (
          <AvisoExito
            mensaje={
              cambio.data.cambiado
                ? 'La dirección cambió. Vuelve a compartir tus enlaces y códigos QR.'
                : 'Tu empresa ya usaba esa dirección.'
            }
          />
        )
      }
    >
      {nuevo !== null && (
        <form
          className="flex flex-col gap-4"
          onSubmit={function (evento: FormEvent<HTMLFormElement>) {
            evento.preventDefault();
            cambio.mutate(pedido);
          }}
        >
          <Aviso variante="advertencia" titulo="Los enlaces que ya compartiste dejarán de abrir">
            También los códigos QR impresos. Nadie llega a la dirección nueva desde la anterior.
          </Aviso>
          <CampoTexto
            id="direccion-nueva"
            etiqueta="Dirección nueva"
            ayuda="Letras sin tilde, números y guiones."
            required
            maxLength={63}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            value={nuevo}
            onChange={function (evento) {
              asignarNuevo(evento.target.value);
            }}
          />
          {tienda && pedido !== '' && (
            <p className="text-cuerpo break-all text-texto-suave">
              Quedará así:{' '}
              <strong className="text-texto">{actual.replace(subdominio, pedido)}</strong>
            </p>
          )}
          <ErroresApi error={cambio.error} />
          <div className="flex flex-wrap gap-2">
            <Boton type="submit" variante="principal" disabled={pedido === '' || cambio.isPending}>
              {cambio.isPending ? 'Cambiando…' : 'Cambiar dirección'}
            </Boton>
            <Boton
              variante="texto"
              disabled={cambio.isPending}
              onClick={function () {
                asignarNuevo(null);
              }}
            >
              Cancelar
            </Boton>
          </div>
        </form>
      )}
    </FilaCuenta>
  );
}
