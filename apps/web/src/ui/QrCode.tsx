import { encode } from 'uqr';
import { LOGO_PATH } from './icons.tsx';

// QR codes for links (spec 04 §7, §8, §9; the kiosk's, spec 04 §11): drawn here from the link, so no service ever
// sees one. The logo in the middle (Lars, 2026-12-15), on a white square of whole modules: error correction H, which
// reads a code with up to 30 % of it lost, where the square covers about 6 %. The current app used M, with no logo.
// Rounded (Lars, 2026-12-15): dark modules side by side run together, a corner rounded only where neither neighbour on
// it is dark, and the three finder patterns are rounded squares. A reader looks at each module's middle, which stays.

/** The logo's colour, the app's sky-500, as in the bar. */
const LOGO_COLOUR = '#0ea5e9';
/** The border of light modules around the code (the quiet zone). */
const BORDER = 2;
/** A module's corner, rounded: half a module, so a module alone is a dot. */
const R = 0.5;

/**
 * Where the logo's white square lies, in whole modules on the code's grid, so no module is cut (Lars, 2026-12-15):
 * about a quarter of the code's width, the border included, in the middle. A code's side is odd, so the square's is too.
 */
function logoBox(n: number): { box: number; at: number } {
  const near = Math.round(n * 0.24);
  const box = (n - near) % 2 === 0 ? near : near + 1;
  return { box, at: (n - box) / 2 };
}

/** A rectangle with all four corners rounded by `r`, as a path. */
function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
}

/** One module at (x, y), each corner rounded or square: top left, top right, bottom right, bottom left. */
function module(x: number, y: number, [tl, tr, br, bl]: [boolean, boolean, boolean, boolean]): string {
  const arc = (on: boolean, toX: number, toY: number) => (on ? `A${R} ${R} 0 0 1 ${toX} ${toY}` : `L${toX} ${toY}`);
  const a = tl ? R : 0;
  const b = tr ? R : 0;
  const c = br ? R : 0;
  const d = bl ? R : 0;
  return `M${x + a} ${y}H${x + 1 - b}${arc(tr, x + 1, y + b)}V${y + 1 - c}${arc(br, x + 1 - c, y + 1)}H${x + d}${arc(bl, x, y + 1 - d)}V${y + a}${arc(tl, x + a, y)}Z`;
}

/**
 * The code's shapes, in modules: `dots`, the modules and the finders' middles, filled as one path (no seams between
 * modules that touch); `rings`, the finders' rings, filled even-odd; and the logo's square.
 */
function shapes(value: string): { n: number; dots: string; rings: string; box: number; at: number } {
  const grid = encode(value, { ecc: 'H', border: BORDER }).data;
  const n = grid.length;
  const { box, at } = logoBox(n);
  const finders = [
    [BORDER, BORDER],
    [n - BORDER - 7, BORDER],
    [BORDER, n - BORDER - 7],
  ];
  const inFinder = (x: number, y: number) => finders.some(([fx, fy]) => x >= fx! && x < fx! + 7 && y >= fy! && y < fy! + 7);
  const inBox = (x: number, y: number) => x >= at && x < at + box && y >= at && y < at + box;
  const dark = (x: number, y: number) => !!grid[y]?.[x] && !inFinder(x, y) && !inBox(x, y);
  let dots = '';
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!dark(x, y)) continue;
      const up = dark(x, y - 1);
      const down = dark(x, y + 1);
      const left = dark(x - 1, y);
      const right = dark(x + 1, y);
      dots += module(x, y, [!up && !left, !up && !right, !down && !right, !down && !left]);
    }
  let rings = '';
  for (const [fx, fy] of finders) {
    rings += roundRect(fx!, fy!, 7, 7, 2) + roundRect(fx! + 1, fy! + 1, 5, 5, 1.2);
    dots += roundRect(fx! + 2, fy! + 2, 3, 3, 0.9);
  }
  return { n, dots, rings, box, at };
}

/** A QR code of `value`, as SVG: its rounded shapes in black on white, and the logo in the middle. */
export function QrCode({ value, label, size = 200 }: { value: string; label: string; size?: number }) {
  const { n, dots, rings, box, at } = shapes(value);
  return (
    <svg className="qr block bg-white rounded-sm" role="img" aria-label={label} data-value={value} viewBox={`0 0 ${n} ${n}`} width={size} height={size}>
      <rect width={n} height={n} fill="#fff" />
      <path d={dots} fill="#000" />
      <path d={rings} fill="#000" fillRule="evenodd" />
      <svg x={at + box * 0.1} y={at + box * 0.1} width={box * 0.8} height={box * 0.8} viewBox="0 0 24 24">
        <path d={LOGO_PATH} fill={LOGO_COLOUR} />
      </svg>
    </svg>
  );
}

/** Saves a QR code of `value` as a PNG, 24 pixels per module, drawn as QrCode draws it ("Ladda ner som bild", spec 04 §7). */
export function downloadQr(value: string, fileName: string) {
  const { n, dots, rings, box, at } = shapes(value);
  const scale = 24;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n * scale;
  const g = canvas.getContext('2d')!;
  // The canvas's fill, under a name of its own: the linter takes `.fill(path)` for an array's fill with one object.
  const paint = g.fill.bind(g) as (path: Path2D, rule?: CanvasFillRule) => void;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.scale(scale, scale);
  g.fillStyle = '#000';
  paint(new Path2D(dots));
  paint(new Path2D(rings), 'evenodd');
  g.translate(at + box * 0.1, at + box * 0.1);
  g.scale((box * 0.8) / 24, (box * 0.8) / 24);
  g.fillStyle = LOGO_COLOUR;
  paint(new Path2D(LOGO_PATH));
  canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, 'image/png');
}
