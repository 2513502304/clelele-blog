import { Routes } from '@constants/router';
import type { PostRef } from 'types/blog';

export type RouteParams<T extends Routes> = T extends Routes.Post ? PostRef | undefined : undefined;

/**
 * Encode a slug, preserving `/` but escaping other URL-unsafe characters (matches Hexo behavior).
 */
export const encodeSlug = (slug: string) => slug?.split('/').map(encodeURIComponent).join('/') ?? '';

/** Resolve slugs with toPostRef on the server so browser links never import the transliteration dictionary. */
export function routeBuilder<T extends Routes>(route: T, param: RouteParams<T>): string {
  if (route !== Routes.Post || !param) return route;
  return `${route}/${encodeSlug(param.link ?? param.slug)}`;
}

export const showDirRoutes = [Routes.Post];
