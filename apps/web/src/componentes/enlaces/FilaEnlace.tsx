import { Copy, Download, QrCode, Share2, type LucideIcon } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { useRef, useState, type ReactNode } from 'react';
import { Aviso } from '../Aviso';
import { AvisoExito } from '../AvisoExito';
import { FilaCuenta } from '../cuentas/FilaCuenta';
import { Boton } from '../formulario/Boton';

const TAMANO_QR = 1024;
const MARGEN_QR = 4;

interface PropiedadesFilaEnlace {
  titulo: string;
  descripcion: string;
  icono: LucideIcon;
  url: string;
  archivoQr: string;
  accion?: ReactNode;
}

export function FilaEnlace({
  titulo,
  descripcion,
  icono,
  url,
  archivoQr,
  accion,
}: PropiedadesFilaEnlace) {
  const [copia, asignarCopia] = useState<'copiado' | 'manual' | null>(null);
  const [conQr, asignarConQr] = useState(false);
  const codigo = useRef<HTMLCanvasElement>(null);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(url);
      asignarCopia('copiado');
    } catch {
      asignarCopia('manual');
    }
  }

  async function compartir() {
    try {
      await navigator.share({ title: titulo, url });
    } catch {
      return;
    }
  }

  function descargar() {
    if (!codigo.current) {
      return;
    }
    const enlace = document.createElement('a');
    enlace.href = codigo.current.toDataURL('image/png');
    enlace.download = `${archivoQr}.png`;
    enlace.click();
  }

  return (
    <FilaCuenta
      titulo={titulo}
      icono={icono}
      detalle={
        <>
          <p>{descripcion}</p>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="break-all text-primario underline"
          >
            {url}
          </a>
        </>
      }
      acciones={
        <>
          {accion}
          <Boton
            icono={Copy}
            onClick={function () {
              void copiar();
            }}
          >
            Copiar
          </Boton>
          {typeof navigator.share === 'function' && (
            <Boton
              icono={Share2}
              onClick={function () {
                void compartir();
              }}
            >
              Compartir
            </Boton>
          )}
          <Boton
            icono={QrCode}
            aria-expanded={conQr}
            onClick={function () {
              asignarConQr(!conQr);
            }}
          >
            {conQr ? 'Ocultar QR' : 'Ver QR'}
          </Boton>
        </>
      }
      contenido={
        <>
          {copia === 'copiado' && <AvisoExito mensaje="Enlace copiado" />}
          {copia === 'manual' && (
            <Aviso variante="advertencia" role="status">
              No se pudo copiar. Selecciona la dirección y cópiala a mano.
            </Aviso>
          )}
        </>
      }
    >
      {conQr && (
        <div className="flex flex-col items-start gap-3">
          <QRCodeCanvas
            ref={codigo}
            value={url}
            size={TAMANO_QR}
            marginSize={MARGEN_QR}
            level="M"
            role="img"
            aria-label={`Código QR de ${titulo}`}
            className="rounded-md border border-borde"
            style={{ width: '12rem', height: '12rem' }}
          />
          <Boton icono={Download} onClick={descargar}>
            Descargar QR
          </Boton>
        </div>
      )}
    </FilaCuenta>
  );
}
