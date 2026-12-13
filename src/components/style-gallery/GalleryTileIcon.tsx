import { RiHeart3Fill, RiImage2Fill, RiZoomInLine } from 'react-icons/ri';

/** A gallery route mounts one tile grid. Define each path once, including
 * for the server-rendered tiles and later progressive batches. */
export function GalleryTileSymbols() {
  return (
    <svg aria-hidden="true" className="absolute size-0 overflow-hidden">
      <defs>
        <RiHeart3Fill id="gallery-tile-like" size={24} />
        <RiImage2Fill id="gallery-tile-example" size={24} />
        <RiZoomInLine id="gallery-tile-zoom" size={24} />
      </defs>
    </svg>
  );
}

export function GalleryTileIcon({ name, className }: { name: 'like' | 'example' | 'zoom'; className: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className}>
      <use href={`#gallery-tile-${name}`} />
    </svg>
  );
}
