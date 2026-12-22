import '../../estilos/boton-google.css';

interface PropiedadesBotonGoogle {
  texto: string;
  deshabilitado: boolean;
  alPulsar: () => void;
}

export function BotonGoogle({ texto, deshabilitado, alPulsar }: PropiedadesBotonGoogle) {
  return (
    <button type="button" disabled={deshabilitado} className="boton-google" onClick={alPulsar}>
      <img src="/google-g.png" alt="" width={24} height={24} className="boton-google__logo" />
      <span className="boton-google__texto">{texto}</span>
    </button>
  );
}
