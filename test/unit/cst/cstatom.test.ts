/**
 * 原子节点测试: CstIdentifier 和 CstLiteral.
 *
 * 当前 tokenizer 只覆盖 ASCII 名字、整数/小数数字和单双引号字符串.
 * 1L、1e5、1i、0x1A 等数字写法和非 ASCII 名字尚未覆盖.
 */
import { describe, expect, it } from 'vitest';
import { expectCstIdentifier, expectCstLiteral, parse } from './helpers';

/** 解析只有一个表达式节点的源码. */
function parseAtom(code: string) {
  const program = parse(code);
  expect(program.body).toHaveLength(1);
  return program.body[0];
}

describe('名字', () => {
  const cases = [
    { code: 'x', text: 'x' },
    { code: 'x1', text: 'x1' },
    { code: 'x_1', text: 'x_1' },
    { code: '.x', text: '.x' },
    { code: 'x.y', text: 'x.y' },
    { code: '..1', text: '..1' },
    { code: '...', text: '...' },
    { code: '`weird name`', text: 'weird name' },
    { code: '`+`', text: '+' },
  ];

  for (const { code, text } of cases) {
    it(`${code} 解析为 CstIdentifier`, () => {
      const node = parseAtom(code);

      expectCstIdentifier(node);
      expect(node.text).toBe(text);
      expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
    });
  }
});

describe('数字', () => {
  for (const code of ['0', '42', '3.14', '.5', '1.']) {
    it(`${code} 解析为 number 字面量`, () => {
      const node = parseAtom(code);

      expectCstLiteral(node);
      expect(node.literalKind).toBe('number');
      expect(node.text).toBe(code);
      expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
    });
  }
});

describe('字符串', () => {
  const cases = [
    { code: '"hi"', text: 'hi' },
    { code: "'hi'", text: 'hi' },
    { code: '""', text: '' },
    { code: "''", text: '' },
    { code: '"a b"', text: 'a b' },
    { code: '"a\\"b"', text: 'a\\"b' },
  ];

  for (const { code, text } of cases) {
    it(`${code} 解析为 string 字面量`, () => {
      const node = parseAtom(code);

      expectCstLiteral(node);
      expect(node.literalKind).toBe('string');
      expect(node.text).toBe(text);
      expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
    });
  }
});

describe('特殊常量', () => {
  const cases = [
    { code: 'TRUE', literalKind: 'logical' },
    { code: 'FALSE', literalKind: 'logical' },
    { code: 'NULL', literalKind: 'null' },
    { code: 'NA', literalKind: 'na' },
    { code: 'NA_integer_', literalKind: 'na' },
    { code: 'NA_real_', literalKind: 'na' },
    { code: 'NA_character_', literalKind: 'na' },
    { code: 'NA_complex_', literalKind: 'na' },
    { code: 'Inf', literalKind: 'number' },
    { code: 'NaN', literalKind: 'number' },
  ];

  for (const { code, literalKind } of cases) {
    it(`${code} 解析为 ${literalKind} 字面量`, () => {
      const node = parseAtom(code);

      expectCstLiteral(node);
      expect(node.literalKind).toBe(literalKind);
      expect(node.text).toBe(code);
      expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
    });
  }
});

describe('大小写敏感: 小写名字仍是 CstIdentifier', () => {
  for (const code of ['true', 'True', 'false', 'null', 'inf', 'na', 'nan', 'T', 'F']) {
    it(`${code} 解析为 CstIdentifier`, () => {
      const node = parseAtom(code);

      expectCstIdentifier(node);
      expect(node.text).toBe(code);
    });
  }
});
