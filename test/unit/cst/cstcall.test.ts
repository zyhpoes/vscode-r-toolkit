/**
 * CstCall 节点的行为测试: 只从 R 代码出发.
 */
import { describe, expect, it } from 'vitest';
import { expectCstCall, parse } from './helpers';

describe('无参数', () => {
  it('空参数列表: f()', () => {
    const code = 'f()';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: { items: [] },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe('()');
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('f(,) 的参数列表顺序', () => {
    const code = 'f(,)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          { kind: 'argument' },
          { kind: 'comma' },
          { kind: 'argument' },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('f(,,) 的参数列表顺序', () => {
    const code = 'f(,,)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          { kind: 'argument' },
          { kind: 'comma' },
          { kind: 'argument' },
          { kind: 'comma' },
          { kind: 'argument' },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('f(,,,) 的参数列表顺序', () => {
    const code = 'f(,,,)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          { kind: 'argument' },
          { kind: 'comma' },
          { kind: 'argument' },
          { kind: 'comma' },
          { kind: 'argument' },
          { kind: 'comma' },
          { kind: 'argument' },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });
});

describe('单个参数', () => {
  it('单个参数: f(a)', () => {
    const code = 'f(a)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            value: { kind: 'identifier', text: 'a' },
          },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe('(a)');
  });

  it('单个数字参数: f(1)', () => {
    const code = 'f(1)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            value: { kind: 'literal', literalKind: 'number', text: '1' },
          },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('单个字符串参数: f("abc")', () => {
    const code = 'f("abc")';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            value: { kind: 'literal', literalKind: 'string', text: 'abc' },
          },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('单个具名参数: f(a=1)', () => {
    const code = 'f(a=1)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'a' },
            value: { kind: 'literal', literalKind: 'number', text: '1' },
          },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe('(a=1)');
  });

  it('末尾空参数: f(a=1, )', () => {
    const code = 'f(a=1, )';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'a' },
            value: { kind: 'literal', literalKind: 'number', text: '1' },
          },
          { kind: 'comma' },
          { kind: 'argument' },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('开头空参数: f(, b=2)', () => {
    const code = 'f(, b=2)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          { kind: 'argument' },
          { kind: 'comma' },
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'b' },
            value: { kind: 'literal', literalKind: 'number', text: '2' },
          },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('两个空参数: f(a=1,,)', () => {
    const code = 'f(a=1,,)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'a' },
            value: { kind: 'literal', literalKind: 'number', text: '1' },
          },
          { kind: 'comma' },
          { kind: 'argument' },
          { kind: 'comma' },
          { kind: 'argument' },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });
});

describe('多个参数', () => {
  it('两个位置参数: f(a,b)', () => {
    const code = 'f(a,b)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          { kind: 'argument', value: { kind: 'identifier', text: 'a' } },
          { kind: 'comma' },
          { kind: 'argument', value: { kind: 'identifier', text: 'b' } },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('具名 + 位置参数: f(a=1,b)', () => {
    const code = 'f(a=1,b)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'a' },
            value: { kind: 'literal', literalKind: 'number', text: '1' },
          },
          { kind: 'comma' },
          { kind: 'argument', value: { kind: 'identifier', text: 'b' } },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('位置 + 具名参数: f(a,b=2)', () => {
    const code = 'f(a,b=2)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          { kind: 'argument', value: { kind: 'identifier', text: 'a' } },
          { kind: 'comma' },
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'b' },
            value: { kind: 'literal', literalKind: 'number', text: '2' },
          },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe('(a,b=2)');
  });

  it('两个具名参数: f(a=1,b=2)', () => {
    const code = 'f(a=1,b=2)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'a' },
            value: { kind: 'literal', literalKind: 'number', text: '1' },
          },
          { kind: 'comma' },
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'b' },
            value: { kind: 'literal', literalKind: 'number', text: '2' },
          },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('中间空参数: f(a=1,,b=2)', () => {
    const code = 'f(a=1,,b=2)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'a' },
            value: { kind: 'literal', literalKind: 'number', text: '1' },
          },
          { kind: 'comma' },
          { kind: 'argument' },
          { kind: 'comma' },
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'b' },
            value: { kind: 'literal', literalKind: 'number', text: '2' },
          },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('末尾空参数: f(a=1,b=2,)', () => {
    const code = 'f(a=1,b=2,)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'a' },
            value: { kind: 'literal', literalKind: 'number', text: '1' },
          },
          { kind: 'comma' },
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'b' },
            value: { kind: 'literal', literalKind: 'number', text: '2' },
          },
          { kind: 'comma' },
          { kind: 'argument' },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });
});

describe('具名参数缺少值', () => {
  it('f(a=) 补一个 Missing expression 作为 value', () => {
    const code = 'f(a=)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'a' },
            value: { kind: 'missing', expected: 'expression' },
          },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('f(a=, b=2) 在缺失值后继续解析逗号和后续参数', () => {
    const code = 'f(a=, b=2)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'a' },
            value: { kind: 'missing', expected: 'expression' },
          },
          { kind: 'comma' },
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'b' },
            value: { kind: 'literal', literalKind: 'number', text: '2' },
          },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('f(a=; b) 补 Missing expression, 并把 ; b 包成 CstError', () => {
    const code = 'f(a=; b)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'a' },
            value: { kind: 'missing', expected: 'expression' },
          },
          { kind: 'error' },
        ],
      },
    });

    expectCstCall(node);
    const errorNode = node.arguments.items[1];
    expect(code.slice(errorNode.stOffset, errorNode.enOffset)).toBe('; b');
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });
});

describe('参数之间缺少逗号', () => {
  it('f(a b) 在两个参数之间插入 CstMissing', () => {
    const code = 'f(a b)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          { kind: 'argument', value: { kind: 'identifier', text: 'a' } },
          { kind: 'missing', expected: ',' },
          { kind: 'argument', value: { kind: 'identifier', text: 'b' } },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('f(a b, c) 在补齐缺失逗号后继续解析后面的参数', () => {
    const code = 'f(a b, c)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          { kind: 'argument', value: { kind: 'identifier', text: 'a' } },
          { kind: 'missing', expected: ',' },
          { kind: 'argument', value: { kind: 'identifier', text: 'b' } },
          { kind: 'comma' },
          { kind: 'argument', value: { kind: 'identifier', text: 'c' } },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('f(a=1 b=2) 在两个具名参数之间插入 CstMissing', () => {
    const code = 'f(a=1 b=2)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'a' },
            value: { kind: 'literal', literalKind: 'number', text: '1' },
          },
          { kind: 'missing', expected: ',' },
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'b' },
            value: { kind: 'literal', literalKind: 'number', text: '2' },
          },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('f(a, b c) 在第二个逗号位置识别缺失', () => {
    const code = 'f(a, b c)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          { kind: 'argument', value: { kind: 'identifier', text: 'a' } },
          { kind: 'comma' },
          { kind: 'argument', value: { kind: 'identifier', text: 'b' } },
          { kind: 'missing', expected: ',' },
          { kind: 'argument', value: { kind: 'identifier', text: 'c' } },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('f(a b=2) 在位置参数和具名参数之间插入 CstMissing', () => {
    const code = 'f(a b=2)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          { kind: 'argument', value: { kind: 'identifier', text: 'a' } },
          { kind: 'missing', expected: ',' },
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'b' },
            value: { kind: 'literal', literalKind: 'number', text: '2' },
          },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('f(a=1 b) 在具名参数和位置参数之间插入 CstMissing', () => {
    const code = 'f(a=1 b)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            name: { kind: 'identifier', text: 'a' },
            value: { kind: 'literal', literalKind: 'number', text: '1' },
          },
          { kind: 'missing', expected: ',' },
          { kind: 'argument', value: { kind: 'identifier', text: 'b' } },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });
});

describe('参数列表里的非法 token', () => {
  it('f(a; b) 把 ; 到右括号之前整体包成 CstError', () => {
    const code = 'f(a; b)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          { kind: 'argument', value: { kind: 'identifier', text: 'a' } },
          { kind: 'error' },
        ],
      },
    });

    expectCstCall(node);
    const errorNode = node.arguments.items[1];
    expect(code.slice(errorNode.stOffset, errorNode.enOffset)).toBe('; b');
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('f(a; break) 把 ; break 整体包成 CstError', () => {
    const code = 'f(a; break)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          { kind: 'argument', value: { kind: 'identifier', text: 'a' } },
          { kind: 'error' },
        ],
      },
    });

    expectCstCall(node);
    const errorNode = node.arguments.items[1];
    expect(code.slice(errorNode.stOffset, errorNode.enOffset)).toBe('; break');
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('f(a;) 把尾部 ; 包成 CstError', () => {
    const code = 'f(a;)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          { kind: 'argument', value: { kind: 'identifier', text: 'a' } },
          { kind: 'error' },
        ],
      },
    });

    expectCstCall(node);
    const errorNode = node.arguments.items[1];
    expect(code.slice(errorNode.stOffset, errorNode.enOffset)).toBe(';');
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('f(; a) 从开头的 ; 开始整体包成 CstError', () => {
    const code = 'f(; a)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [{ kind: 'error' }],
      },
    });

    expectCstCall(node);
    const errorNode = node.arguments.items[0];
    expect(code.slice(errorNode.stOffset, errorNode.enOffset)).toBe('; a');
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('f(a, b; c) 保留前面的参数, 只把 ; c 包成 CstError', () => {
    const code = 'f(a, b; c)';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          { kind: 'argument', value: { kind: 'identifier', text: 'a' } },
          { kind: 'comma' },
          { kind: 'argument', value: { kind: 'identifier', text: 'b' } },
          { kind: 'error' },
        ],
      },
    });

    expectCstCall(node);
    const errorNode = node.arguments.items[3];
    expect(code.slice(errorNode.stOffset, errorNode.enOffset)).toBe('; c');
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('f(a; g(1, 2)) 用外层右括号定界, 错误包含内部的右括号', () => {
    const code = 'f(a; g(1, 2))';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          { kind: 'argument', value: { kind: 'identifier', text: 'a' } },
          { kind: 'error' },
        ],
      },
    });

    expectCstCall(node);
    const errorNode = node.arguments.items[1];
    expect(code.slice(errorNode.stOffset, errorNode.enOffset)).toBe('; g(1, 2)');
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });
});

describe('调用括号边界', () => {
  it('f(()) 的参数值是缺少表达式的 CstParen', () => {
    const code = 'f(())';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'call',
      target: { kind: 'identifier', text: 'f' },
      arguments: {
        items: [
          {
            kind: 'argument',
            value: {
              kind: 'paren',
              expr: { kind: 'missing', expected: 'expression' },
            },
          },
        ],
      },
    });

    expectCstCall(node);
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('f) 不生成 CstCall, 而是 Identifier + CstError', () => {
    const code = 'f)';
    const program = parse(code);

    expect(program.body).toMatchObject([
      { kind: 'identifier', text: 'f' },
      { kind: 'error' },
    ]);

    const errorNode = program.body[1];
    expect(code.slice(errorNode.stOffset, errorNode.enOffset)).toBe(')');
  });
});

describe('调用右括号缺失', () => {
  it('f( 整个片段解析为 CstError', () => {
    const code = 'f(';
    const program = parse(code);

    expect(program.body).toMatchObject([{ kind: 'error' }]);

    const errorNode = program.body[0];
    expect(code.slice(errorNode.stOffset, errorNode.enOffset)).toBe(code);
  });

  it('f(a 整个片段解析为 CstError', () => {
    const code = 'f(a';
    const program = parse(code);

    expect(program.body).toMatchObject([{ kind: 'error' }]);

    const errorNode = program.body[0];
    expect(code.slice(errorNode.stOffset, errorNode.enOffset)).toBe(code);
  });

  it('f(a, 整个片段解析为 CstError', () => {
    const code = 'f(a,';
    const program = parse(code);

    expect(program.body).toMatchObject([{ kind: 'error' }]);

    const errorNode = program.body[0];
    expect(code.slice(errorNode.stOffset, errorNode.enOffset)).toBe(code);
  });

  it('f(a=1 整个片段解析为 CstError', () => {
    const code = 'f(a=1';
    const program = parse(code);

    expect(program.body).toMatchObject([{ kind: 'error' }]);

    const errorNode = program.body[0];
    expect(code.slice(errorNode.stOffset, errorNode.enOffset)).toBe(code);
  });
});
