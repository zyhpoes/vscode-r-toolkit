/**
 * CstNamespace 节点的行为测试: 只从 R 代码出发.
 *
 * 已知缺口: R 允许 `::` / `:::` 两侧写字符串, 例如 pkg::"fn" / "pkg"::fn,
 * 但项目当前只支持 identifier. 见 evidence/demo8.R.
 */
import { describe, expect, it } from 'vitest';
import { expectCstNamespace, parse } from './helpers';

describe('命名空间', () => {
  it('单个命名空间: pkg::fn', () => {
    const code = 'pkg::fn';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'namespace',
      operator: { text: '::' },
      lhs: { kind: 'identifier', text: 'pkg' },
      rhs: { kind: 'identifier', text: 'fn' },
    });

    expectCstNamespace(node);
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('内部命名空间: pkg:::fn', () => {
    const code = 'pkg:::fn';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'namespace',
      operator: { text: ':::' },
      lhs: { kind: 'identifier', text: 'pkg' },
      rhs: { kind: 'identifier', text: 'fn' },
    });
  });

  it('命名空间后调用: pkg::fn()', () => {
    const program = parse('pkg::fn()');
    expect(program.body).toHaveLength(1);

    const root = program.body[0];

    expect(root).toMatchObject({
      kind: 'call',
      target: {
        kind: 'namespace',
        operator: { text: '::' },
        lhs: { kind: 'identifier', text: 'pkg' },
        rhs: { kind: 'identifier', text: 'fn' },
      },
      arguments: { items: [] },
    });
  });

  it('命名空间后取成员: pkg::fn$member', () => {
    const program = parse('pkg::fn$member');
    expect(program.body).toHaveLength(1);

    const root = program.body[0];

    expect(root).toMatchObject({
      kind: 'extract',
      operator: { text: '$' },
      lhs: {
        kind: 'namespace',
        operator: { text: '::' },
        lhs: { kind: 'identifier', text: 'pkg' },
        rhs: { kind: 'identifier', text: 'fn' },
      },
      rhs: { kind: 'identifier', text: 'member' },
    });
  });
});

describe('命名空间右值缺失', () => {
  it('pkg:: 的 rhs 是 CstMissing', () => {
    const code = 'pkg::';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'namespace',
      operator: { text: '::' },
      lhs: { kind: 'identifier', text: 'pkg' },
      rhs: { kind: 'missing', expected: 'name' },
    });

    expectCstNamespace(node);
    expect(node.rhs.stOffset).toBe(node.operator.enOffset);
    expect(node.rhs.enOffset).toBe(node.rhs.stOffset);
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('pkg::: 的 rhs 是 CstMissing', () => {
    const code = 'pkg:::';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'namespace',
      operator: { text: ':::' },
      lhs: { kind: 'identifier', text: 'pkg' },
      rhs: { kind: 'missing', expected: 'name' },
    });

    expectCstNamespace(node);
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('分号前缺失: pkg::; 保留分号', () => {
    const code = 'pkg::;';
    const program = parse(code);

    expect(program.body).toHaveLength(2);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'namespace',
      operator: { text: '::' },
      lhs: { kind: 'identifier', text: 'pkg' },
      rhs: { kind: 'missing', expected: 'name' },
    });
    expect(program.body[1]).toMatchObject({ kind: 'semicolon' });

    expectCstNamespace(node);
    expect(code.slice(node.stOffset, node.enOffset)).toBe('pkg::');
  });

  it('调用参数里缺失: f(pkg::)', () => {
    const program = parse('f(pkg::)');

    expect(program.body).toHaveLength(1);
    const root = program.body[0];

    expect(root).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            value: {
              kind: 'namespace',
              operator: { text: '::' },
              lhs: { kind: 'identifier', text: 'pkg' },
              rhs: { kind: 'missing', expected: 'name' },
            },
          },
        ],
      },
    });
  });
});

describe('命名空间右值错误', () => {
  const cases = [
    { code: 'pkg::1', rhsText: '1' },
    { code: 'pkg::1.5', rhsText: '1.5' },
    { code: 'pkg::TRUE', rhsText: 'TRUE' },
    { code: 'pkg::FALSE', rhsText: 'FALSE' },
    { code: 'pkg::NA', rhsText: 'NA' },
    { code: 'pkg::Inf', rhsText: 'Inf' },
    { code: 'pkg::NaN', rhsText: 'NaN' },
    { code: 'pkg::NULL', rhsText: 'NULL' },
    { code: 'pkg::if', rhsText: 'if' },
    { code: 'pkg::for', rhsText: 'for' },
    { code: 'pkg::while', rhsText: 'while' },
    { code: 'pkg::repeat', rhsText: 'repeat' },
    { code: 'pkg::function', rhsText: 'function' },
    { code: 'pkg::else', rhsText: 'else' },
    { code: 'pkg::in', rhsText: 'in' },
    { code: 'pkg::next', rhsText: 'next' },
    { code: 'pkg::break', rhsText: 'break' },
    { code: 'pkg::+b', rhsText: '+' },
    { code: 'pkg::$b', rhsText: '$' },
    { code: 'pkg::@b', rhsText: '@' },
    { code: 'pkg::(b)', rhsText: '(' },
    { code: 'pkg::{b}', rhsText: '{' },
    { code: 'pkg::[b]', rhsText: '[' },
    { code: 'pkg::[[b]]', rhsText: '[[' },
  ];

  for (const { code, rhsText } of cases) {
    it(`${code} 的 rhs 是 CstError`, () => {
      const program = parse(code);
      const node = program.body[0];

      expect(node).toMatchObject({
        kind: 'namespace',
        operator: { text: '::' },
        lhs: { kind: 'identifier', text: 'pkg' },
        rhs: { kind: 'error' },
      });

      expectCstNamespace(node);
      expect(code.slice(node.rhs.stOffset, node.rhs.enOffset)).toBe(rhsText);
    });
  }

  it('a::::b 被切成 ::: 和 :，后者是 CstError', () => {
    const code = 'a::::b';
    const program = parse(code);

    expect(program.body).toMatchObject([
      {
        kind: 'namespace',
        operator: { text: ':::' },
        lhs: { kind: 'identifier', text: 'a' },
        rhs: { kind: 'error' },
      },
      { kind: 'identifier', text: 'b' },
    ]);

    const node = program.body[0];
    expectCstNamespace(node);
    expect(code.slice(node.rhs.stOffset, node.rhs.enOffset)).toBe(':');
  });
});

describe('命名空间左值非法', () => {
  for (const code of ['(pkg)::fn', 'foo()::bar', '1::fn', 'a$b::c', 'a@b::c']) {
    it(`${code} 不产生 CstNamespace`, () => {
      const program = parse(code);

      expect(program.body.some((node) => node.kind === 'namespace')).toBe(false);
      expect(program.body.some((node) => node.kind === 'error')).toBe(true);
    });
  }
});

describe('命名空间不能连用', () => {
  it('a::b::c 解析为 CstNamespace + CstError + CstIdentifier', () => {
    const program = parse('a::b::c');

    expect(program.body).toMatchObject([
      {
        kind: 'namespace',
        operator: { text: '::' },
        lhs: { kind: 'identifier', text: 'a' },
        rhs: { kind: 'identifier', text: 'b' },
      },
      { kind: 'error' },
      { kind: 'identifier', text: 'c' },
    ]);
  });

  it('a:::b:::c 解析为 CstNamespace + CstError + CstIdentifier', () => {
    const program = parse('a:::b:::c');

    expect(program.body).toMatchObject([
      {
        kind: 'namespace',
        operator: { text: ':::' },
        lhs: { kind: 'identifier', text: 'a' },
        rhs: { kind: 'identifier', text: 'b' },
      },
      { kind: 'error' },
      { kind: 'identifier', text: 'c' },
    ]);
  });

  it('pkg::fn::x 解析为 CstNamespace + CstError + CstIdentifier', () => {
    const program = parse('pkg::fn::x');

    expect(program.body).toMatchObject([
      {
        kind: 'namespace',
        operator: { text: '::' },
        lhs: { kind: 'identifier', text: 'pkg' },
        rhs: { kind: 'identifier', text: 'fn' },
      },
      { kind: 'error' },
      { kind: 'identifier', text: 'x' },
    ]);
  });

  it('pkg:::fn:::x 解析为 CstNamespace + CstError + CstIdentifier', () => {
    const program = parse('pkg:::fn:::x');

    expect(program.body).toMatchObject([
      {
        kind: 'namespace',
        operator: { text: ':::' },
        lhs: { kind: 'identifier', text: 'pkg' },
        rhs: { kind: 'identifier', text: 'fn' },
      },
      { kind: 'error' },
      { kind: 'identifier', text: 'x' },
    ]);
  });

  it('pkg::fn:::x 解析为 CstNamespace + CstError + CstIdentifier', () => {
    const program = parse('pkg::fn:::x');

    expect(program.body).toMatchObject([
      {
        kind: 'namespace',
        operator: { text: '::' },
        lhs: { kind: 'identifier', text: 'pkg' },
        rhs: { kind: 'identifier', text: 'fn' },
      },
      { kind: 'error' },
      { kind: 'identifier', text: 'x' },
    ]);
  });

  it('pkg:::fn::x 解析为 CstNamespace + CstError + CstIdentifier', () => {
    const program = parse('pkg:::fn::x');

    expect(program.body).toMatchObject([
      {
        kind: 'namespace',
        operator: { text: ':::' },
        lhs: { kind: 'identifier', text: 'pkg' },
        rhs: { kind: 'identifier', text: 'fn' },
      },
      { kind: 'error' },
      { kind: 'identifier', text: 'x' },
    ]);
  });
  
  it('a::b::c::d 解析为 CstNamespace + CstError + CstNamespace', () => {
    const program = parse('a::b::c::d');

    expect(program.body).toMatchObject([
      {
        kind: 'namespace',
        operator: { text: '::' },
        lhs: { kind: 'identifier', text: 'a' },
        rhs: { kind: 'identifier', text: 'b' },
      },
      { kind: 'error' },  // `::` 不可以连用
      {
        kind: 'namespace',
        operator: { text: '::' },
        lhs: { kind: 'identifier', text: 'c' },
        rhs: { kind: 'identifier', text: 'd' },
      },
    ]);
  });

  it('a:::b:::c:::d 解析为 CstNamespace + CstError + CstNamespace', () => {
    const program = parse('a:::b:::c:::d');

    expect(program.body).toMatchObject([
      {
        kind: 'namespace',
        operator: { text: ':::' },
        lhs: { kind: 'identifier', text: 'a' },
        rhs: { kind: 'identifier', text: 'b' },
      },
      { kind: 'error' },  // `::` 不可以连用
      {
        kind: 'namespace',
        operator: { text: ':::' },
        lhs: { kind: 'identifier', text: 'c' },
        rhs: { kind: 'identifier', text: 'd' },
      },
    ]);
  });
});
