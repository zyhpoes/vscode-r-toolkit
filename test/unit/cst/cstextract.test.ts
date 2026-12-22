/**
 * CstExtract 节点的行为测试: 只从 R 代码出发.
 *
 * 已知缺口: R 语言支持 `$` / `@` 右边的值为字符串, 例如 a$"b" / a@"b" / a@'b',
 * 而我们的程序当前不支持这种情况.
 * 原因: parser 当前只接受 identifier 作为右值, 字符串 token 会落入 CstError.
 * 反引号名字 (例如 a$`b c`) 不是缺口: tokenizer 会把它识别为 identifier.
 */
import { describe, expect, it } from 'vitest';
import { expectCstExtract, parse } from './helpers';

describe('取成员$', () => {
  it('单个取成员: a$b 只有一层 CstExtract', () => {
    const code = 'a$b';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '$' },
      lhs: { kind: 'identifier', text: 'a' },
      rhs: { kind: 'identifier', text: 'b' },
    });

    expectCstExtract(node);
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('连续取成员按左结合: a$b$c 解析为 (a$b)$c', () => {
    const code = 'a$b$c';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '$' },
      lhs: {
        kind: 'extract',
        operator: { text: '$' },
        lhs: { kind: 'identifier', text: 'a' },
        rhs: { kind: 'identifier', text: 'b' },
      },
      rhs: { kind: 'identifier', text: 'c' },
    });

    expectCstExtract(node);
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('四段取成员逐层左结合: a$b$c$d 解析为 ((a$b)$c)$d', () => {
    const program = parse('a$b$c$d');

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '$' },
      lhs: {
        kind: 'extract',
        operator: { text: '$' },
        lhs: {
          kind: 'extract',
          operator: { text: '$' },
          lhs: { kind: 'identifier', text: 'a' },
          rhs: { kind: 'identifier', text: 'b' },
        },
        rhs: { kind: 'identifier', text: 'c' },
      },
      rhs: { kind: 'identifier', text: 'd' },
    });
  });
});

describe('取成员@', () => {
  it('单个取成员: a@b 只有一层 CstExtract', () => {
    const code = 'a@b';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '@' },
      lhs: { kind: 'identifier', text: 'a' },
      rhs: { kind: 'identifier', text: 'b' },
    });

    expectCstExtract(node);
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('连续取成员按左结合: a@b@c 解析为 (a@b)@c', () => {
    const code = 'a@b@c';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '@' },
      lhs: {
        kind: 'extract',
        operator: { text: '@' },
        lhs: { kind: 'identifier', text: 'a' },
        rhs: { kind: 'identifier', text: 'b' },
      },
      rhs: { kind: 'identifier', text: 'c' },
    });

    expectCstExtract(node);
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('四段取成员逐层左结合: a@b@c@d 解析为 ((a@b)@c)@d', () => {
    const program = parse('a@b@c@d');

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '@' },
      lhs: {
        kind: 'extract',
        operator: { text: '@' },
        lhs: {
          kind: 'extract',
          operator: { text: '@' },
          lhs: { kind: 'identifier', text: 'a' },
          rhs: { kind: 'identifier', text: 'b' },
        },
        rhs: { kind: 'identifier', text: 'c' },
      },
      rhs: { kind: 'identifier', text: 'd' },
    });
  });
});

describe('取成员$@混用', () => {
  it('$ 后跟 @ 按左结合: a$b@c 解析为 (a$b)@c', () => {
    const code = 'a$b@c';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '@' },
      lhs: {
        kind: 'extract',
        operator: { text: '$' },
        lhs: { kind: 'identifier', text: 'a' },
        rhs: { kind: 'identifier', text: 'b' },
      },
      rhs: { kind: 'identifier', text: 'c' },
    });

    expectCstExtract(node);
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('@ 后跟 $ 按左结合: a@b$c 解析为 (a@b)$c', () => {
    const code = 'a@b$c';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '$' },
      lhs: {
        kind: 'extract',
        operator: { text: '@' },
        lhs: { kind: 'identifier', text: 'a' },
        rhs: { kind: 'identifier', text: 'b' },
      },
      rhs: { kind: 'identifier', text: 'c' },
    });

    expectCstExtract(node);
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });
});

describe('反引号名字', () => {
  it('$ 右边支持反引号名字: a$`b c`', () => {
    const code = 'a$`b c`';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '$' },
      lhs: { kind: 'identifier', text: 'a' },
      rhs: { kind: 'identifier', text: 'b c' },
    });

    expectCstExtract(node);
    expect(code.slice(node.rhs.stOffset, node.rhs.enOffset)).toBe('`b c`');
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('@ 右边支持反引号名字: a@`b c`', () => {
    const code = 'a@`b c`';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '@' },
      lhs: { kind: 'identifier', text: 'a' },
      rhs: { kind: 'identifier', text: 'b c' },
    });

    expectCstExtract(node);
    expect(code.slice(node.rhs.stOffset, node.rhs.enOffset)).toBe('`b c`');
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('两个反引号名字串成链: a$`b c`$`e f`', () => {
    const code = 'a$`b c`$`e f`';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '$' },
      lhs: {
        kind: 'extract',
        operator: { text: '$' },
        lhs: { kind: 'identifier', text: 'a' },
        rhs: { kind: 'identifier', text: 'b c' },
      },
      rhs: { kind: 'identifier', text: 'e f' },
    });

    expectCstExtract(node);
    expectCstExtract(node.lhs);
    expect(code.slice(node.lhs.rhs.stOffset, node.lhs.rhs.enOffset)).toBe('`b c`');
    expect(code.slice(node.rhs.stOffset, node.rhs.enOffset)).toBe('`e f`');
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('反引号名字和普通名字混在链里: a$`b c`$ef', () => {
    const code = 'a$`b c`$ef';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '$' },
      lhs: {
        kind: 'extract',
        operator: { text: '$' },
        lhs: { kind: 'identifier', text: 'a' },
        rhs: { kind: 'identifier', text: 'b c' },
      },
      rhs: { kind: 'identifier', text: 'ef' },
    });

    expectCstExtract(node);
    expectCstExtract(node.lhs);
    expect(code.slice(node.lhs.rhs.stOffset, node.lhs.rhs.enOffset)).toBe('`b c`');
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });
});

describe('取成员右值缺失', () => {
  it('$ 右边缺失: a$ 的 rhs 是 CstMissing', () => {
    const code = 'a$';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '$' },
      lhs: { kind: 'identifier', text: 'a' },
      rhs: { kind: 'missing', expected: 'name' },
    });

    expectCstExtract(node);
    expect(node.rhs.stOffset).toBe(node.operator.enOffset);
    expect(node.rhs.enOffset).toBe(node.rhs.stOffset);
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('@ 右边缺失: a@ 的 rhs 是 CstMissing', () => {
    const code = 'a@';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '@' },
      lhs: { kind: 'identifier', text: 'a' },
      rhs: { kind: 'missing', expected: 'name' },
    });

    expectCstExtract(node);
    expect(node.rhs.stOffset).toBe(node.operator.enOffset);
    expect(node.rhs.enOffset).toBe(node.rhs.stOffset);
    expect(code.slice(node.stOffset, node.enOffset)).toBe(code);
  });

  it('分号前缺失: a$; 保留分号, 不吞掉语句边界', () => {
    const code = 'a$;';
    const program = parse(code);

    expect(program.body).toHaveLength(2);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '$' },
      lhs: { kind: 'identifier', text: 'a' },
      rhs: { kind: 'missing', expected: 'name' },
    });
    expect(program.body[1]).toMatchObject({ kind: 'semicolon' });

    expectCstExtract(node);
    expect(code.slice(node.stOffset, node.enOffset)).toBe('a$');
  });

  it('调用参数里缺失: f(a$) 的实参仍保留 CstMissing', () => {
    const program = parse('f(a$)');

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
              kind: 'extract',
              operator: { text: '$' },
              lhs: { kind: 'identifier', text: 'a' },
              rhs: { kind: 'missing', expected: 'name' },
            },
          },
        ],
      },
    });
  });
});

describe('取成员右值错误', () => {
  it('$ 右边非法: a$1 的 rhs 是 CstError', () => {
    const code = 'a$1';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '$' },
      lhs: { kind: 'identifier', text: 'a' },
      rhs: { kind: 'error' },
    });

    expectCstExtract(node);
    expect(code.slice(node.rhs.stOffset, node.rhs.enOffset)).toBe('1');
  });

  it('@ 右边非法: a@1 的 rhs 是 CstError', () => {
    const code = 'a@1';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '@' },
      lhs: { kind: 'identifier', text: 'a' },
      rhs: { kind: 'error' },
    });

    expectCstExtract(node);
    expect(code.slice(node.rhs.stOffset, node.rhs.enOffset)).toBe('1');
  });

  it('$ 连用非法右值: a$$b 解析为 CstExtract + CstIdentifier', () => {
    const code = 'a$$b';
    const program = parse(code);

    expect(program.body).toMatchObject([
      {
        kind: 'extract',
        operator: { text: '$' },
        lhs: { kind: 'identifier', text: 'a' },
        rhs: { kind: 'error' },
      },
      { kind: 'identifier', text: 'b' },
    ]);

    const node = program.body[0];
    expectCstExtract(node);
    expect(code.slice(node.rhs.stOffset, node.rhs.enOffset)).toBe('$');
  });

  it('@ 连用非法右值: a@@ 解析为一个 CstExtract', () => {
    const code = 'a@@';
    const program = parse(code);

    expect(program.body).toMatchObject([
      {
        kind: 'extract',
        operator: { text: '@' },
        lhs: { kind: 'identifier', text: 'a' },
        rhs: { kind: 'error' },
      },
    ]);

    const node = program.body[0];
    expectCstExtract(node);
    expect(code.slice(node.rhs.stOffset, node.rhs.enOffset)).toBe('@');
  });

  it('$ 右边是双引号字符串(当前不支持): a$"b" 的 rhs 是 CstError', () => {
    const code = 'a$"b"';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '$' },
      lhs: { kind: 'identifier', text: 'a' },
      rhs: { kind: 'error' },
    });

    expectCstExtract(node);
    expect(code.slice(node.rhs.stOffset, node.rhs.enOffset)).toBe('"b"');
  });

  it("$ 右边是单引号字符串(当前不支持): a$'b' 的 rhs 是 CstError", () => {
    const code = "a$'b'";
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '$' },
      lhs: { kind: 'identifier', text: 'a' },
      rhs: { kind: 'error' },
    });

    expectCstExtract(node);
    expect(code.slice(node.rhs.stOffset, node.rhs.enOffset)).toBe("'b'");
  });

  it('@ 右边是双引号字符串(当前不支持): a@"b" 的 rhs 是 CstError', () => {
    const code = 'a@"b"';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '@' },
      lhs: { kind: 'identifier', text: 'a' },
      rhs: { kind: 'error' },
    });

    expectCstExtract(node);
    expect(code.slice(node.rhs.stOffset, node.rhs.enOffset)).toBe('"b"');
  });

  it("@ 右边是单引号字符串(当前不支持): a@'b' 的 rhs 是 CstError", () => {
    const code = "a@'b'";
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];

    expect(node).toMatchObject({
      kind: 'extract',
      operator: { text: '@' },
      lhs: { kind: 'identifier', text: 'a' },
      rhs: { kind: 'error' },
    });

    expectCstExtract(node);
    expect(code.slice(node.rhs.stOffset, node.rhs.enOffset)).toBe("'b'");
  });
});

describe('取成员右值错误 - 其他非名字 token', () => {
  const cases = [
    { code: 'a$1.5', rhsText: '1.5' },
    { code: 'a$TRUE', rhsText: 'TRUE' },
    { code: 'a$FALSE', rhsText: 'FALSE' },
    { code: 'a$NA', rhsText: 'NA' },
    { code: 'a$Inf', rhsText: 'Inf' },
    { code: 'a$NaN', rhsText: 'NaN' },
    { code: 'a$NULL', rhsText: 'NULL' },
    { code: 'a$if', rhsText: 'if' },
    { code: 'a$for', rhsText: 'for' },
    { code: 'a$while', rhsText: 'while' },
    { code: 'a$repeat', rhsText: 'repeat' },
    { code: 'a$function', rhsText: 'function' },
    { code: 'a$else', rhsText: 'else' },
    { code: 'a$in', rhsText: 'in' },
    { code: 'a$next', rhsText: 'next' },
    { code: 'a$break', rhsText: 'break' },
    { code: 'a$+b', rhsText: '+' },
    { code: 'a$$b', rhsText: '$' },
    { code: 'a$@b', rhsText: '@' },
    { code: 'a$::b', rhsText: '::' },
    { code: 'a$(b)', rhsText: '(' },
    { code: 'a${b}', rhsText: '{' },
    { code: 'a$[b]', rhsText: '[' },
    { code: 'a$[[b]]', rhsText: '[[' },
  ];

  for (const { code, rhsText } of cases) {
    it(`$ 右边非法: ${code} 的 rhs 是 CstError`, () => {
      const program = parse(code);
      const node = program.body[0];

      expect(node).toMatchObject({
        kind: 'extract',
        operator: { text: '$' },
        lhs: { kind: 'identifier', text: 'a' },
        rhs: { kind: 'error' },
      });

      expectCstExtract(node);
      expect(code.slice(node.rhs.stOffset, node.rhs.enOffset)).toBe(rhsText);
    });
  }
});
