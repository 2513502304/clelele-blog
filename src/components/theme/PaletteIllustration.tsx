import type { Appearance } from './appearance';
import { PaletteMark } from './PaletteMark';

/** Use the palette's own ink and reserve full-bleed prints for the two-color themes. */
export function PaletteIllustration({ id }: { id: Appearance }) {
  const accent = 'hsl(var(--print-accent))';
  const art = (() => {
    switch (id) {
      case 'porcelain':
        return (
          <>
            <circle cx="77" cy="36" r="10" fill={accent} />
            {[0, 1, 2].map((row) => (
              <g key={row} transform={`translate(${row % 2 ? -11 : 0} ${row * 7})`}>
                <path
                  d="M30 63a11 11 0 0 1 22 0a11 11 0 0 1 22 0a11 11 0 0 1 22 0a11 11 0 0 1 22 0"
                  fill="var(--sample-page)"
                  stroke="currentColor"
                  strokeWidth="2"
                />
                <path
                  d="M34 63a7 7 0 0 1 14 0m8 0a7 7 0 0 1 14 0m8 0a7 7 0 0 1 14 0m8 0a7 7 0 0 1 14 0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </g>
            ))}
          </>
        );
      case 'camellia':
        return (
          <>
            <path
              fill={accent}
              d="M74 55Q47 33 37 50Q51 65 74 55M70 60Q47 59 43 79Q62 81 70 60M82 58Q86 74 112 69Q102 50 82 58"
            />
            {[0, 72, 144, 216, 288].map((a) => (
              <ellipse key={a} cx="77" cy="34" rx="11" ry="14" transform={`rotate(${a} 77 44)`} />
            ))}
            <circle cx="77" cy="44" r="7.5" fill="var(--sample-page)" />
            <circle cx="77" cy="44" r="4" fill="#e39e42" />
          </>
        );
      case 'harbor':
        return (
          <>
            <circle fill={accent} cx="88" cy="45" r="15" />
            <path opacity=".38" d="M18 62L54 44l19 11 31-12v31H18Z" />
            <path d="m56 57 7-19h7l4 19M62 35l5-5 5 5Z" />
            <path d="M0 63Q28 67 46 58T104 60V74H0Z" />
            <path d="M18 69h21m18-4h18m5 3h12" stroke="var(--sample-page)" strokeWidth="1.5" />
          </>
        );
      case 'grove':
        return (
          <>
            <circle cx="83" cy="29" r="9" fill={accent} />
            <path opacity=".25" d="M20 64Q64 11 99 51L110 76H20Z" />
            <path opacity=".57" d="M-9 57Q46 42 86 75H0Z" />
            <path d="M28 76Q62 45 112 46V76Z" />
            <path
              d="M49 74Q64 59 95 55M74 74Q89 61 104 62"
              stroke="var(--sample-page)"
              opacity=".7"
              strokeWidth="2"
              fill="none"
            />
          </>
        );
      case 'citrus':
        return (
          <>
            <path d="M71 34Q68 17 51 20Q50 36 71 34M75 34Q79 16 95 20Q95 34 75 34" fill={accent} />
            <circle cx="74" cy="59" r="24" />
            <circle cx="74" cy="59" r="20" stroke="var(--sample-page)" strokeWidth="2.5" />
            <path d="M74 39v40M54 59h40M60 45l28 28M60 73l28-28" stroke="var(--sample-page)" strokeWidth="2" />
            <circle cx="35" cy="59" r="3" fill={accent} />
            <circle cx="43" cy="42" r="2" fill={accent} />
          </>
        );
      case 'orbit':
        return (
          <>
            <circle fill={accent} cx="73" cy="48" r="17" />
            <ellipse
              cx="73"
              cy="48"
              rx="32"
              ry="8"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              transform="rotate(-25 73 48)"
            />
            <path d="M70 31Q52 38 58 56L87 40Q81 29 70 31" />
            <path d="m50 20 2 6 6 2-6 2-2 6-2-6-6-2 6-2Zm39 36 1.5 4.5L95 62l-4.5 1.5L89 68l-1.5-4.5L83 62l4.5-1.5Z" />
          </>
        );
      default:
        return null;
    }
  })();

  return art ? (
    <svg
      aria-hidden="true"
      className="palette-print"
      viewBox="0 0 104 74"
      preserveAspectRatio="xMaxYMax meet"
      fill="currentColor"
    >
      {art}
    </svg>
  ) : (
    <PaletteMark id={id} />
  );
}
