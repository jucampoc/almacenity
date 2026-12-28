import { Banner } from '@astryxdesign/core/Banner';

interface PropiedadesAvisoExito {
  mensaje: string;
}

export function AvisoExito({ mensaje }: PropiedadesAvisoExito) {
  return <Banner role="status" status="success" title={mensaje} />;
}
