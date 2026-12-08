import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';

/** Renders a client-side scannable QR code image for a one-time handover token. */
export function QrCode({ value }: { value: string }): ReactElement | null {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    void QRCode.toDataURL(value, { width: 164, margin: 1, errorCorrectionLevel: 'M' })
      .then((url: string) => { if (alive) setSrc(url); })
      .catch(() => { if (alive) setSrc(''); });
    return () => { alive = false; };
  }, [value]);
  if (!src) return null;
  return <img src={src} alt="One-time pickup verification QR code" className="qr-image" width={164} height={164} />;
}

