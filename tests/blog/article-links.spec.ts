import { expect, test } from '@playwright/test';
import { load } from 'cheerio';

// The getting-started guide has translations. Its two destinations share
// Markdown across locales, but readers should keep their navigation language.
const nextArticles = {
  'getting-started': ['markdown-features', 'astro-koharu-guide'],
  'markdown-features': ['note/shoka-features', 'astro-koharu-guide'],
  'astro-koharu-guide': ['note/shoka-features'],
};

for (const locale of ['', '/en', '/ja']) {
  const root = `${locale}/post/`;
  test(`${root} keeps inline links in the reader's language before hydration`, async ({ request }) => {
    for (const [slug, targets] of Object.entries(nextArticles)) {
      const response = await request.get(root + slug);
      await expect(response).toBeOK();
      const $ = load(await response.text());
      const links = $('article.prose a[href]')
        .map((_, link) => $(link).attr('href'))
        .get()
        .filter((href) => /^\/(?:\w+\/)?post\//.test(href));
      expect(links, slug).toEqual(expect.arrayContaining(targets.map((target) => root + target)));
      expect(
        links.every((href) => href.startsWith(root)),
        slug,
      ).toBe(true);
    }
    await expect(await request.get(`${root}note/shoka-features`)).toBeOK();
  });
}
