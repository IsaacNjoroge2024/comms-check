import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { COUNTERS, SHAPES, ZONES } from '../src/shared/game.ts';

const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

const walk = (dir: string): string[] =>
  readdirSync(new URL(`${dir}/`, root)).flatMap((name) => {
    const path = join(dir, name).replaceAll('\\', '/');
    return statSync(new URL(path, root)).isDirectory() ? walk(path) : [path];
  });

const clientFiles = walk('src/client');
const clientCss = clientFiles.filter((path) => path.endsWith('.css'));
const clientSource = clientFiles.filter((path) => /\.(css|html|ts|tsx)$/.test(path));

const tokens = Object.fromEntries(
  [...read('src/client/styles/tokens.css').matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((match) => [
    match[1],
    match[2],
  ]),
) as Record<string, string>;

const color = (name: string) => {
  const value = tokens[name];
  assert.ok(value, `--color-${name} is missing from tokens.css`);
  return value;
};

function luminance(hex: string) {
  const channel = (start: number) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(foreground: string, background: string) {
  const [high = 0, low = 0] = [luminance(color(foreground)), luminance(color(background))].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}

const SURFACES = ['bg', 'surface', 'raised', 'overlay', 'band', 'bg-glow'];
const TEXT = ['text', 'text-muted', 'text-subtle', 'primary', 'accent', 'success', 'violet', 'warning'];

test('every text colour meets 4.5:1 on every surface it may sit on', () => {
  for (const text of TEXT) {
    for (const surface of SURFACES) assert.ok(contrast(text, surface) >= 4.5, `${text} on ${surface}`);
  }
  for (const surface of SURFACES.filter((name) => name !== 'band')) {
    assert.ok(contrast('threat', surface) >= 4.5, `threat on ${surface}`);
  }
  assert.ok(contrast('threat', 'band') < 4.5, 'threat text on band fails, so it must stay banned in DESIGN.md');
});

test('text on tints and on filled colours meets 4.5:1', () => {
  for (const tint of ['primary-tint', 'threat-tint', 'warning-tint']) {
    for (const text of [...TEXT, 'threat']) assert.ok(contrast(text, tint) >= 4.5, `${text} on ${tint}`);
  }
  for (const fill of ['primary', 'accent', 'threat', 'success', 'violet', 'warning']) {
    assert.ok(contrast('on-fill', fill) >= 4.5, `on-fill on ${fill}`);
  }
});

test('control borders and the focus ring meet 3:1', () => {
  for (const surface of SURFACES) assert.ok(contrast('border-strong', surface) >= 3, `border-strong on ${surface}`);
  assert.ok(contrast('focus', 'bg') >= 3);
  assert.ok(contrast('focus', 'band') >= 3);
  assert.ok(
    contrast('border', 'bg') < 3,
    '--color-border is decoration only and must not be promoted to a control border',
  );
});

test('the four signal colours come from distinct palette colours', () => {
  const css = read('src/client/styles/tokens.css');
  const signals = [...css.matchAll(/--signal-(circle|triangle|box|star):\s*var\(--color-([\w-]+)\)/g)].map((m) => m[2]);
  assert.equal(signals.length, 4);
  assert.equal(new Set(signals).size, 4);
});

test('no remote URLs anywhere in the client source', () => {
  for (const path of clientSource) {
    const text = read(path);
    assert.doesNotMatch(text, /https?:\/\//i, `${path} has an http(s) URL`);
    assert.doesNotMatch(text, /(?:url\(|["'=\s])\/\/[a-z0-9]/i, `${path} has a protocol-relative URL`);
    assert.doesNotMatch(text, /@import\s+url\(/i, `${path} has @import url()`);
  }
});

test('index.html carries no inline style, so a strict CSP stays possible', () => {
  const html = read('src/client/index.html');
  assert.doesNotMatch(html, /<style|\sstyle=/i);
});

test('every font is a local file listed in docs/CREDITS.md with its licence text', () => {
  const fontFaces = read('src/client/styles/fonts.css').match(/@font-face\s*{[^}]*}/g) ?? [];
  assert.ok(fontFaces.length >= 4, 'expected at least four @font-face rules');
  for (const face of fontFaces) {
    const target = /url\(["']([^"']+)["']\)/.exec(face)?.[1] ?? '';
    assert.ok(target.startsWith('../fonts/'), `font src must be a relative path: ${target}`);
    assert.ok(existsSync(new URL(`src/client/${target.slice(3)}`, root)), `${target} does not exist`);
  }
  const credits = read('docs/CREDITS.md');
  const fonts = readdirSync(new URL('src/client/fonts/', root)).filter((name) => name.endsWith('.woff2'));
  assert.ok(fonts.length >= 4);
  for (const font of fonts) assert.ok(credits.includes(font), `${font} is not listed in docs/CREDITS.md`);
  assert.match(read('src/client/fonts/OFL.txt'), /SIL OPEN FONT LICENSE Version 1\.1/);
});

function insideNoPreference(css: string, index: number) {
  const open = css.lastIndexOf('@media (prefers-reduced-motion: no-preference)', index);
  if (open === -1) return false;
  let depth = 0;
  for (let i = css.indexOf('{', open); i < index; i += 1) {
    if (css[i] === '{') depth += 1;
    if (css[i] === '}') depth -= 1;
    if (depth === 0) return false;
  }
  return depth > 0;
}

test('reduced motion: tokens go to 0ms and every animation sits in a no-preference block', () => {
  const base = read('src/client/styles/base.css');
  const reduce = /@media \(prefers-reduced-motion: reduce\)\s*{([^@]*?)}\s*}/.exec(base)?.[1] ?? '';
  for (const token of ['fast', 'base', 'slow']) assert.match(reduce, new RegExp(`--motion-${token}:\\s*0ms`));
  for (const path of clientCss) {
    const css = read(path);
    for (const match of css.matchAll(/@keyframes\s|[^-\w]animation(?:-name)?:/g)) {
      assert.ok(
        insideNoPreference(css, match.index),
        `${path}: animation outside prefers-reduced-motion: no-preference`,
      );
    }
    assert.doesNotMatch(css, /!important/, `${path} uses !important`);
  }
});

test('only opacity and transform are animated', () => {
  for (const path of clientCss) {
    for (const block of read(path).matchAll(/@keyframes\s+[\w-]+\s*{([\s\S]*?)}\s*}/g)) {
      const properties = [...(block[1] ?? '').matchAll(/([\w-]+)\s*:/g)].map((m) => m[1]);
      for (const property of properties)
        assert.ok(['opacity', 'transform'].includes(String(property)), `${path}: ${property}`);
    }
  }
});

test('every shape, zone and counter has an icon and a word', () => {
  const index = read('src/client/icons/index.ts');
  for (const name of [...SHAPES, ...ZONES, ...COUNTERS]) {
    assert.match(
      index,
      new RegExp(`${name}:\\s*{\\s*label:\\s*'${name}'`),
      `${name} needs an icon entry with its own label`,
    );
  }
  const icons = readdirSync(new URL('src/client/icons/', root)).filter((name) => name.endsWith('Icons.tsx'));
  assert.ok(icons.length >= 4);
});

test('the style gallery stays out of the production build', () => {
  const config = read('vite.config.ts');
  assert.doesNotMatch(config, /gallery/i);
  assert.doesNotMatch(config, /rollupOptions|rolldownOptions/);
  assert.doesNotMatch(read('src/client/index.html'), /gallery/i);
  assert.doesNotMatch(read('src/client/main.tsx'), /gallery/i);
});
