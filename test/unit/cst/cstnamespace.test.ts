/**
 * CstNamespace 节点的行为测试: 只从 R 代码出发.
 *
 * 已知缺口: R 允许 `::` / `:::` 两侧写字符串, 例如 pkg::"fn" / "pkg"::fn,
 * 但项目当前只支持 identifier. 见 evidence/demo8.R.
 */
import { describe, expect, it } from 'vitest';
import { expectCstCall, expectCstExtract, expectCstNamespace, parse } from './helpers';
import type { CstArgument, CstCall, CstNamespace } from '../../../src/parser/cst';

describe('命名空间', () => {
  it('单个命名空间: pkg::fn', () => {
    const code = 'pkg::fn';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];
    expectCstNamespace(node);

    expect(node.operator.text).toBe('::');
    expect(node.lhs).toMatchObject({ kind: 'identifier', text: 'pkg' });
    expect(node.rhs).toMatchObject({ kind: 'identifier', text: 'fn' });
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('内部命名空间: pkg:::fn', () => {
    const code = 'pkg:::fn';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];
    expectCstNamespace(node);

    expect(node.operator.text).toBe(':::');
    expect(node.lhs).toMatchObject({ kind: 'identifier', text: 'pkg' });
    expect(node.rhs).toMatchObject({ kind: 'identifier', text: 'fn' });
  });

  it('命名空间后调用: pkg::fn()', () => {
    const program = parse('pkg::fn()');
    expect(program.body).toHaveLength(1);

    // 这里的根节点是函数调用 
    const root = program.body[0];
    expectCstCall(root);

    // 根节点.target才是我们要测试的主体namespace
    const node = root.target;
    expectCstNamespace(node);
    
    expect(node.operator.text).toBe('::');
    expect(node.lhs).toMatchObject({ kind: 'identifier', text: 'pkg' });
    expect(node.rhs).toMatchObject({ kind: 'identifier', text: 'fn' });
    expect(root.arguments.items).toHaveLength(0);
  });

  it('命名空间后取成员: pkg::fn$member', () => {
    const program = parse('pkg::fn$member');
    expect(program.body).toHaveLength(1);

    // 这里的根节点是连接符$
    const root = program.body[0];
    expectCstExtract(root);

    // 根节点.lhs才是我们要测试的主体namespace
    const node = root.lhs;
    expectCstNamespace(node);

    expect(node.operator.text).toBe('::');
    expect(node.lhs).toMatchObject({ kind: 'identifier', text: 'pkg' });
    expect(node.rhs).toMatchObject({ kind: 'identifier', text: 'fn' });
    expect(root.rhs).toMatchObject({ kind: 'identifier', text: 'member' });
  });
});

describe('命名空间右值缺失', () => {
  it('pkg:: 的 rhs 是 CstMissing', () => {
    const code = 'pkg::';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];
    expectCstNamespace(node);

    expect(node.operator.text).toBe('::');
    expect(node.lhs).toMatchObject({ kind: 'identifier', text: 'pkg' });
    expect(node.rhs).toMatchObject({ kind: 'missing', expected: 'name' });

    expect(node.rhs.stOffset).toBe(node.operator.enOffset);
    expect(node.rhs.enOffset).toBe(node.rhs.stOffset);
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('pkg::: 的 rhs 是 CstMissing', () => {
    const code = 'pkg:::';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];
    expectCstNamespace(node);

    expect(node.operator.text).toBe(':::');
    expect(node.rhs).toMatchObject({ kind: 'missing', expected: 'name' });
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('分号前缺失: pkg::; 保留分号', () => {
    const code = 'pkg::;';
    const program = parse(code);

    expect(program.body).toHaveLength(2);
    const node = program.body[0];
    expectCstNamespace(node);
  
    expect(node.operator.text).toBe('::');
    expect(node.lhs).toMatchObject({ kind: 'identifier', text: 'pkg' });
    expect(node.rhs).toMatchObject({ kind: 'missing', expected: 'name' });
  
    expect(program.body[1]?.kind).toBe('semicolon');
    expect(code.slice(node.stOffset, node.enOffset)).toBe('pkg::');
  });

  it('调用参数里缺失: f(pkg::)', () => {
    // 测试的代码文本
    const code = 'f(pkg::)';
    // 拿到待测试的主体namespace
    const root = parse(code).body[0] as CstCall;
    const arg = root.arguments.items[0] as CstArgument;
    const node = arg.value as CstNamespace;

    expectCstNamespace(node);
    expect(node.operator.text).toBe('::');
    expect(node.lhs).toMatchObject({ kind: 'identifier', text: 'pkg' });
    expect(node.rhs).toMatchObject({ kind: 'missing', expected: 'name' });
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
      expectCstNamespace(node);

      expect(node.operator.text).toBe('::');
      expect(node.lhs).toMatchObject({ kind: 'identifier', text: 'pkg' });
      expect(node.rhs).toMatchObject({ kind: 'error' });
      expect(code.slice(node.rhs.stOffset, node.rhs.enOffset)).toBe(rhsText);
    });
  }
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
  for (const code of ['a::b::c', 'a:::b:::c', 'pkg::fn::x', 'pkg:::fn:::x', 'pkg::fn:::x', 'pkg:::fn::x']) {
    it(`${code} 只产生一个 CstNamespace 和错误`, () => {
      const program = parse(code);

      expect(program.body.filter((node) => node.kind === 'namespace')).toHaveLength(1);
      expect(program.body.some((node) => node.kind === 'error')).toBe(true);
    });
  }
});
