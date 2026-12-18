import { create } from "qrcode";
import { useMemo } from "react";
import "./qr.css";

export interface QrProps {
  /** the text to encode, normally an absolute URL */
  value: string;
  /** what the code opens, for screen readers ("Call Oma's phone") */
  label: string;
  className?: string;
}

/** Quiet zone in modules. The paper tile around the code adds more. */
const QUIET = 3;

/**
 * A QR code drawn as inline SVG: ink modules on a paper tile, so it scans from a dark projector wall.
 * Built locally with the "qrcode" package. Nothing is loaded from the network.
 * The tile fills the width of its parent and stays square.
 */
export default function Qr({ value, label, className }: QrProps) {
  const model = useMemo(() => {
    if (!value) return null;
    try {
      const qr = create(value, { errorCorrectionLevel: "M" });
      const n = qr.modules.size;
      const data = qr.modules.data;
      let d = "";
      for (let y = 0; y < n; y++) {
        let run = 0;
        for (let x = 0; x <= n; x++) {
          const on = x < n && Boolean(data[y * n + x]);
          if (on) {
            run++;
          } else if (run > 0) {
            d += `M${x - run + QUIET} ${y + QUIET}h${run}v1h-${run}z`;
            run = 0;
          }
        }
      }
      return { size: n + QUIET * 2, d };
    } catch {
      return null;
    }
  }, [value]);

  if (!model) {
    return (
      <div className={`qr qr--failed${className ? ` ${className}` : ""}`} role="img" aria-label={label}>
        <span className="qr-fallback">No code. Type the address instead.</span>
      </div>
    );
  }

  return (
    <div className={`qr${className ? ` ${className}` : ""}`}>
      <svg
        className="qr-svg"
        viewBox={`0 0 ${model.size} ${model.size}`}
        role="img"
        aria-label={label}
        shapeRendering="crispEdges"
      >
        <rect className="qr-ground" width={model.size} height={model.size} />
        <path className="qr-ink" d={model.d} />
      </svg>
    </div>
  );
}
