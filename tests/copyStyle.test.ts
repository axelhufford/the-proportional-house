/**
 * House style for text readers see, checked in the source: curly quotes and
 * apostrophes, a true minus sign, and none of the filler words the site avoids.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const VISIBLE_ATTRIBUTES = new Set(['aria-label', 'alt', 'title', 'placeholder', 'label', 'heading']);
const FILLER =
  /\b(delv(e|es|ing)|testament to|tapestry|seamless(ly)?|crucial(ly)?|strikingly?|it[’']s worth noting|political landscape|robust(ly)?)\b/i;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(path) && !path.includes('.test.') ? [path] : [];
  });
}

const parse = (path: string) =>
  ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

/** JSX text, plus string literals in the attributes readers see or hear. */
function visibleText(path: string): { line: number; text: string }[] {
  const source = parse(path);
  const out: { line: number; text: string }[] = [];
  const add = (node: ts.Node, text: string) =>
    out.push({ line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, text });
  const strings = (node: ts.Node) => {
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) add(node, node.text);
    ts.forEachChild(node, strings);
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) {
      // Text inside <code> and <pre> is code.
      const parent = node.parent;
      const tag = ts.isJsxElement(parent) ? parent.openingElement.tagName.getText() : '';
      if (tag !== 'code' && tag !== 'pre') add(node, node.text);
    }
    if (ts.isJsxAttribute(node) && VISIBLE_ATTRIBUTES.has(node.name.getText()) && node.initializer) strings(node.initializer);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

/** Every string in the source with a straight apostrophe inside a word ("today's"). */
function straightApostrophes(path: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    const isText = ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node);
    if (isText && /[a-z]'[a-z]/i.test(node.text)) found.push(`${path} ${node.text.trim().slice(0, 80)}`);
    ts.forEachChild(node, visit);
  };
  visit(parse(path));
  return found;
}

const all = files('src').flatMap((path) => visibleText(path).map((t) => ({ where: `${path}:${t.line}`, text: t.text.trim() })));
const offenders = (pattern: RegExp) => all.filter((t) => pattern.test(t.text)).map((t) => `${t.where} ${t.text.slice(0, 80)}`);

describe('visible text', () => {
  it('is found', () => expect(all.length).toBeGreaterThan(300));
  it('uses curly quotes and apostrophes', () => expect(offenders(/["']/)).toEqual([]));
  it('uses curly apostrophes in strings too', () => expect(files('src').flatMap(straightApostrophes)).toEqual([]));
  it('uses a true minus sign for negative numbers', () => expect(offenders(/(^|[\s(])-\d/)).toEqual([]));
  it('avoids filler words', () => expect(offenders(FILLER)).toEqual([]));
});
