import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** "Family|weight" → its size-adjust, for each stand-in font a style sheet declares. */
function scales(css: string): Map<string, string> {
  const faces = css.match(/@font-face\s*\{[^}]*\}/g) ?? [];
  const field = (face: string, name: string) => face.match(new RegExp(`${name}:\\s*["']?([^;"']+)`))?.[1] ?? '';
  return new Map(
    faces
      .filter((f) => f.includes('local('))
      .map((f) => [`${field(f, 'font-family')}|${field(f, 'font-weight')}|${field(f, 'font-style')}`, field(f, 'size-adjust')]),
  );
}

describe('stand-in fonts', () => {
  const app = readFileSync('src/index.css', 'utf8');
  const page = readFileSync('public/404.html', 'utf8');

  it('are declared and come right after the web font they stand in for', () => {
    expect(scales(app).size).toBe(4);
    expect(app.match(/'Inter Variable', 'Inter Fallback'/g)).toHaveLength(2);
    expect(app.match(/'Source Serif 4 Variable', 'Source Serif Fallback'/g)).toHaveLength(2);
  });

  it('leave arrows to the system font', () => {
    // Inter’s Latin file has no →, so without a range every one became Arial’s long arrow.
    for (const css of [app, page]) expect(css.match(/unicode-range: U\+0000-218F, U\+2200-FFFF;/g)).toHaveLength(2);
  });

  it('have the same scale in the app and on the static pages', () => {
    const inApp = scales(app);
    const onPage = scales(page);
    expect(onPage.size).toBe(3);
    for (const [face, scale] of onPage) expect(inApp.get(face)).toBe(scale);
  });
});
