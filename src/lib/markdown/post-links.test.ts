import assert from 'node:assert/strict';
import { it } from 'node:test';
import { localizePostLinks } from './post-links';

it('only edits a source attribute once when the parser splits an unclosed link', () => {
  assert.equal(localizePostLinks('<p><a href="/post/one">One<p>Two', '/en/post/'), '<p><a href="/en/post/one">One<p>Two');
});

it('keeps fragments and escaped URL parameters and leaves other markup byte for byte intact', () => {
  const before = '<!-- <a href="/post/comment"> --><pre>&lt;a href="/post/example"&gt;</pre>';
  const after = '<script>const example = \'<a href="/post/script">\'</script>';
  const content = `${before}<a data-test="/post/other" href='/post/note/guide?one=1&amp;two=2#setup'>教科書</a><a href=/post/next>次</a>${after}`;
  assert.equal(
    localizePostLinks(content, '/ja/post/'),
    `${before}<a data-test="/post/other" href="/ja/post/note/guide?one=1&amp;two=2#setup">教科書</a><a href="/ja/post/next">次</a>${after}`,
  );
});

it('respects an explicit language, downloads, external URLs and the default post route', () => {
  const unchanged = [
    '<a href="/ja/post/hello">こんにちは</a>',
    '<a href="/post/hello" hreflang="zh">你好</a>',
    '<a href="/post/manual.pdf" download>PDF</a>',
    '<a href="https://example.test/post/news">News</a>',
    '<a href="#section">Jump</a>',
  ].join('');
  assert.equal(localizePostLinks(unchanged, '/en/post/'), unchanged);
  const root = '<a href="/post/hello">Hello</a>';
  assert.equal(localizePostLinks(root, '/post/'), root);
});
