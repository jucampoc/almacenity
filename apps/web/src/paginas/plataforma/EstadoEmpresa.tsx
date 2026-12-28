import { Heading } from '@astryxdesign/core/Heading';
import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LONGITUD_MOTIVO_ESTADO_EMPRESA, type EmpresaPlataforma } from '@almacenity/tipos';
import { Boton } from '../../componentes/formulario/Boton';
import { ErrorApi } from '../../api/cliente';
import {
  clavesEmpresas,
  convertirSuspensionManual,
  reactivarEmpresa,
  suspenderEmpresa,
} from '../../api/empresasPlataforma';
import { AvisoExito } from '../../componentes/AvisoExito';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_AYUDA,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { generarUuid } from '../../pedidos/claveIdempotencia';
import { AccionConMotivo } from './AccionConMotivo';
import { CLASES_TARJETA } from './textos';

export function EstadoEmpresa({ empresa }: { empresa: EmpresaPlataforma }) {
  const clienteConsultas = useQueryClient();
  const [motivo, asignarMotivo] = useState('');
  const [clave, asignarClave] = useState(generarUuid);
  const suspendida = empresa.estadoOperativo === 'suspendida';

  function reiniciar() {
    asignarMotivo('');
    asignarClave(generarUuid());
    return clienteConsultas.invalidateQueries({ queryKey: clavesEmpresas.todas });
  }

  const cambio = useMutation({
    mutationFn: function () {
      const solicitud = {
        motivo: motivo.trim(),
        versionEsperada: empresa.versionEstado,
        claveIdempotencia: clave,
      };
      return suspendida
        ? reactivarEmpresa(empresa.id, solicitud)
        : suspenderEmpresa(empresa.id, solicitud);
    },
    onSuccess: reiniciar,
    onError: function (error) {
      if (error instanceof ErrorApi && error.estado === 409) {
        return reiniciar();
      }
    },
  });

  return (
    <section aria-labelledby="titulo-estado" className={CLASES_TARJETA}>
      <Heading level={2} id="titulo-estado" className="text-subtitulo font-semibold">
        {suspendida ? 'Reactivar la empresa' : 'Suspender la empresa'}
      </Heading>
      <p className="text-cuerpo text-texto">
        {suspendida
          ? 'Al reactivarla, el personal y los clientes vuelven a entrar y la tienda vuelve a recibir pedidos.'
          : 'Al suspenderla, solo su Administrador puede entrar, sin hacer cambios. El catálogo sigue visible, pero no recibe pedidos. No se borra ningún dato.'}
      </p>
      {empresa.suspendidaPorImpago && (
        <>
          <p className="text-cuerpo text-texto">
            Se suspendió automáticamente por impago. Se reactiva sola al registrar un pago que la
            ponga al día. Mientras tenga una suscripción abierta, no se puede reactivar a mano.
          </p>
          <AccionConMotivo
            id="motivo-suspension-manual"
            texto="Convertir en suspensión manual"
            descripcion="Convertir la suspensión por impago en manual"
            ayuda="La empresa sigue suspendida, pero un pago ya no la reactiva: tendrá que hacerlo una persona."
            etiqueta="Motivo de la suspensión manual"
            confirmar="Confirmar suspensión manual"
            accion={function (motivoManual, claveManual) {
              return convertirSuspensionManual(empresa.id, {
                motivo: motivoManual,
                versionEsperada: empresa.versionEstado,
                claveIdempotencia: claveManual,
              });
            }}
          />
        </>
      )}
      {cambio.isSuccess && motivo === '' && (
        <AvisoExito
          mensaje={
            cambio.data.estadoOperativo === 'suspendida'
              ? 'La empresa quedó suspendida.'
              : 'La empresa quedó activa.'
          }
        />
      )}
      <form
        className="flex flex-col gap-4"
        onSubmit={function (evento: FormEvent<HTMLFormElement>) {
          evento.preventDefault();
          cambio.mutate();
        }}
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="motivo-estado" className={CLASES_ETIQUETA}>
            Motivo
          </label>
          <textarea
            id="motivo-estado"
            rows={3}
            required
            maxLength={LONGITUD_MOTIVO_ESTADO_EMPRESA}
            aria-describedby="motivo-estado-ayuda"
            value={motivo}
            onChange={function (evento) {
              asignarMotivo(evento.target.value);
              asignarClave(generarUuid());
            }}
            className={CLASES_CONTROL}
          />
          <p id="motivo-estado-ayuda" className={CLASES_AYUDA}>
            Queda registrado con tu nombre y la fecha, y no se puede borrar.
          </p>
        </div>
        <ErroresApi error={cambio.error} />
        <Boton
          type="submit"
          disabled={motivo.trim() === '' || cambio.isPending}
          variante={suspendida ? 'principal' : 'peligro'}
        >
          {cambio.isPending ? 'Guardando…' : suspendida ? 'Reactivar empresa' : 'Suspender empresa'}
        </Boton>
      </form>
    </section>
  );
}
