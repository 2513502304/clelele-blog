/// <reference path="../.astro/types.d.ts" />
/// <reference types="astro/client" />
/// <reference types="vite-plugin-svgr/client" />

declare namespace Astro {
  interface ClientDirectives {
    'client:viewer'?: 'imageLightbox' | 'codeFullscreen' | 'diagramFullscreen';
  }
}
