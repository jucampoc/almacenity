import { CampoTexto } from '../formulario/CampoTexto';

export const MENSAJE_CONFIRMACION_DISTINTA = 'Las contraseñas no coinciden';

interface PropiedadesCamposContrasenaNueva {
  contrasena: string;
  confirmacion: string;
  errorConfirmacion?: string;
  alCambiarContrasena: (valor: string) => void;
  alCambiarConfirmacion: (valor: string) => void;
}

export function CamposContrasenaNueva({
  contrasena,
  confirmacion,
  errorConfirmacion,
  alCambiarContrasena,
  alCambiarConfirmacion,
}: PropiedadesCamposContrasenaNueva) {
  return (
    <>
      <CampoTexto
        id="contrasena-nueva"
        etiqueta="Contraseña nueva"
        name="contrasena"
        type="password"
        autoComplete="new-password"
        ayuda="Entre 8 y 72 caracteres"
        required
        minLength={8}
        maxLength={72}
        value={contrasena}
        onChange={function (evento) {
          alCambiarContrasena(evento.target.value);
        }}
      />
      <CampoTexto
        id="contrasena-confirmacion"
        etiqueta="Confirma la contraseña"
        name="confirmacion"
        type="password"
        autoComplete="new-password"
        required
        error={errorConfirmacion}
        value={confirmacion}
        onChange={function (evento) {
          alCambiarConfirmacion(evento.target.value);
        }}
      />
    </>
  );
}
