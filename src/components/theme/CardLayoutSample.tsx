import type { ReadingPreferences } from './reading-preferences';

/** Small landscape and type specimens follow the current palette and use no image requests. */
export function CardLayoutSample({ layout }: { layout: ReadingPreferences['cards'] }) {
  return (
    <svg viewBox="0 0 60 36" fill="currentColor" aria-hidden="true">
      {layout === 'album'
        ? [2, 32].map((x) => (
            <g key={x} transform={`translate(${x} 2)`}>
              <Landscape />
              <rect y="21" width="23" height="3" rx="1.5" />
              <rect y="27" width="16" height="2" rx="1" opacity=".48" />
            </g>
          ))
        : layout === 'theme'
          ? [0, 1].map((i) => (
              <g key={i} transform={i ? 'translate(58 20) scale(-1 1)' : 'translate(2 1)'}>
                <g transform="scale(.93 .86)">
                  <Landscape />
                </g>
                <rect x="29" y="3" width="27" height="3" rx="1.5" />
                <rect x="29" y="10" width="19" height="2" rx="1" opacity=".48" />
              </g>
            ))
          : [0, 1, 2].map((i) => (
              <g key={i} transform={`translate(2 ${2 + i * 12})`}>
                {layout === 'compact' && (
                  <g transform="scale(.48)">
                    <Landscape />
                  </g>
                )}
                <g transform={layout === 'compact' ? 'translate(17 0) scale(.7 1)' : undefined}>
                  <rect y="1" width={i === 1 ? 48 : 38} height="3" rx="1.5" />
                  <rect y="6" width="56" height="2" rx="1" opacity=".36" />
                </g>
              </g>
            ))}
    </svg>
  );
}

function Landscape() {
  return (
    <>
      <rect width="26" height="17" rx="3" opacity=".16" />
      <circle cx="19.5" cy="5.5" r="2.4" />
      <path d="M0 13 8 5l8 8 4-3 6 4q0 3-3 3H3q-3 0-3-4Z" opacity=".72" />
    </>
  );
}
