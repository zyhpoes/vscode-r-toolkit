import { describe, expect, it } from 'vitest';
import { tokenize, type Token } from '../../src/parser/tokenizer';

// 辅助：只取 token 的种类，忽略位置，让断言简洁
function kinds(tokens: Token[]): string[] {
  return tokens.map((t) => t.kind);
}

// 辅助：只取 token 的文本
function texts(tokens: Token[]): string[] {
  return tokens.map((t) => t.text);
}

// 辅助：取成对的 [种类, 文本] —— 一行同时看到两种信息，可读性更高
function pairs(tokens: Token[]): Array<[string, string]> {
  return tokens.map((t): [string, string] => [t.kind, t.text]);
}

describe('tokenize 基本切分', () => {
  it('真实 R6 代码：完整切分', () => {
    const text = 'Person <- R6Class("Person", public = list(initialize = function(name) {}))';
    const tokens = tokenize(text);
    expect(pairs(tokens)).toEqual([
      ['identifier', 'Person'],
      ['operator', '<-'],
      ['identifier', 'R6Class'],
      ['operator', '('],
      ['string', 'Person'],
      ['comma', ','],
      ['identifier', 'public'],
      ['equals', '='],
      ['identifier', 'list'],
      ['operator', '('],
      ['identifier', 'initialize'],
      ['equals', '='],
      ['keyword', 'function'],
      ['operator', '('],
      ['identifier', 'name'],
      ['operator', ')'],
      ['operator', '{'],
      ['operator', '}'],
      ['operator', ')'],
      ['operator', ')'],
    ]);
  });

  it('注释里的 R6Class 不算数（默认丢弃注释）', () => {
    // 注释不是代码 token：默认流里没有它，解析器因此永远不必考虑注释
    expect(tokenize('# R6Class("假的")')).toEqual([]);
  });

  it('keepComment = true 时保留注释 token，内容原文照存（没被截断）', () => {
    const tokens = tokenize('# R6Class("假的")', true);
    expect(tokens).toHaveLength(1);
    expect(tokens[0].kind).toBe('comment');
    expect(tokens[0].text).toBe('# R6Class("假的")');
  });

  it('字符串里的 R6Class 不算数', () => {
    const tokens = tokenize('x <- "R6Class(\'假的\')"');
    // 只有 x <- 和字符串，字符串里不产生 R6Class token
    expect(texts(tokens)).toEqual(['x', '<-', "R6Class('假的')"]);
    expect(kinds(tokens)).toEqual(['identifier', 'operator', 'string']);
  });

  it('self$name 被切为三个 token（$ 是关键分隔）', () => {
    const tokens = tokenize('self$name');
    expect(texts(tokens)).toEqual(['self', '$', 'name']);
    expect(kinds(tokens)).toEqual(['identifier', 'extract', 'identifier']);
  });

  it('反引号标识符', () => {
    const tokens = tokenize('`weird name` <- 1');
    expect(texts(tokens)).toEqual(['weird name', '<-', '1']);
    expect(kinds(tokens)).toEqual(['identifier', 'operator', 'number']);
  });

  it('运算符最长匹配：<-、<<-、->>、%>%', () => {
    expect(texts(tokenize('a <<- b'))).toEqual(['a', '<<-', 'b']);
    expect(texts(tokenize('a ->> b'))).toEqual(['a', '->>', 'b']);
    expect(texts(tokenize('a %>% b'))).toEqual(['a', '%>%', 'b']);
    expect(texts(tokenize('a <- b'))).toEqual(['a', '<-', 'b']);
  });

  it('[[ 和 ]] 各是一个 token（双层取子集）', () => {
    expect(texts(tokenize('x[[1]]'))).toEqual(['x', '[[', '1', ']]']);
    // 单层不受影响
    expect(texts(tokenize('x[1]'))).toEqual(['x', '[', '1', ']']);
  });

  it('|> 是一个 token（R 4.1+ 原生管道）', () => {
    expect(texts(tokenize('x |> f()'))).toEqual(['x', '|>', 'f', '(', ')']);
    // 不要和单个 | 或 || 混
    expect(texts(tokenize('a | b'))).toEqual(['a', '|', 'b']);
    expect(texts(tokenize('a || b'))).toEqual(['a', '||', 'b']);
  });

  it('命名空间运算符 :: 和 :::', () => {
    expect(texts(tokenize('R6::R6Class'))).toEqual(['R6', '::', 'R6Class']);
    expect(texts(tokenize('R6:::R6Class'))).toEqual(['R6', ':::', 'R6Class']);
    expect(kinds(tokenize('R6::R6Class'))).toEqual(['identifier', 'namespace', 'identifier']);
    expect(kinds(tokenize('R6:::R6Class'))).toEqual(['identifier', 'namespace', 'identifier']);
  });

  // 这些符号从 operator 里单独分出来，和 CST 节点类型/语法位置一一对应；
  // 分出来后解析器只看 kind 就能分派，不用再 `kind === 'operator' && text === '$'` 判两次。
  it('取成员 $ @ 是 extract；逗号是 comma；分号是 semicolon；等号是 equals', () => {
    expect(kinds(tokenize('a$b'))).toEqual(['identifier', 'extract', 'identifier']);
    expect(kinds(tokenize('a@b'))).toEqual(['identifier', 'extract', 'identifier']);
    expect(kinds(tokenize('f(a, b)'))).toEqual(['identifier', 'operator', 'identifier', 'comma', 'identifier', 'operator']);
    expect(kinds(tokenize('a; b'))).toEqual(['identifier', 'semicolon', 'identifier']);
    expect(kinds(tokenize('a = b'))).toEqual(['identifier', 'equals', 'identifier']);
    expect(kinds(tokenize('a == b'))).toEqual(['identifier', 'operator', 'identifier']);
    // 括号仍留在 operator 里（不拆：拆了还得看 text，收益小）
    expect(kinds(tokenize('(a)'))).toEqual(['operator', 'identifier', 'operator']);
    // 其余运算符也仍是 operator
    expect(kinds(tokenize('a + b'))).toEqual(['identifier', 'operator', 'identifier']);
    expect(kinds(tokenize('a %in% b'))).toEqual(['identifier', 'operator', 'identifier']);
    expect(kinds(tokenize('a <- b'))).toEqual(['identifier', 'operator', 'identifier']);
  });

  it('数字：整数、小数、.5', () => {
    expect(texts(tokenize('123'))).toEqual(['123']);
    expect(texts(tokenize('1.5'))).toEqual(['1.5']);
    expect(texts(tokenize('.5'))).toEqual(['.5']);
    expect(kinds(tokenize('1.5'))).toEqual(['number']);
  });

  it('单引号字符串', () => {
    const tokens = tokenize("'abc'");
    expect(texts(tokens)).toEqual(['abc']);
    expect(kinds(tokens)).toEqual(['string']);
  });

  it('关键字是 keyword（9 个），不是 identifier', () => {
    for (const kw of ['if', 'else', 'repeat', 'while', 'for', 'in', 'next', 'break', 'function']) {
      expect(kinds(tokenize(kw))).toEqual(['keyword']);
    }
  });

  it('特殊常量是 constant（10 个），不是 keyword 也不是 identifier', () => {
    for (const c of ['TRUE', 'FALSE', 'NULL', 'NA', 'NA_integer_', 'NA_real_', 'NA_character_', 'NA_complex_', 'Inf', 'NaN']) {
      expect(kinds(tokenize(c))).toEqual(['constant']);
    }
  });

  it('关键字与常量都大小写敏感：小写写法是普通名字', () => {
    // R 里 true / null / inf / na 都是普通名字（R 大小写敏感）
    for (const name of ['true', 'True', 'false', 'null', 'NULL_', 'inf', 'na', 'nan']) {
      expect(kinds(tokenize(name))).toEqual(['identifier']);
    }
    // T / F 也是普通名字（可以赋值）
    expect(kinds(tokenize('T'))).toEqual(['identifier']);
    expect(kinds(tokenize('F'))).toEqual(['identifier']);
  });
});

describe('tokenize 位置与边界', () => {
  it('token 的 stOffset 指向原文中的起始位置', () => {
    const tokens = tokenize('Person <- R6Class');
    expect(tokens.map((t) => t.stOffset)).toEqual([0, 7, 10]);
  });

  it('空文本 → 空数组', () => {
    expect(tokenize('')).toEqual([]);
  });

  it('纯空白 → 空数组', () => {
    expect(tokenize('  \t\n  ')).toEqual([]);
  });
});

describe('token 的原文区间 [stOffset, enOffset)', () => {
  // 这两条盯住"区间 = 原文那一段"这个事实：字符串 / 反引号标识符的 text 不含分隔符，
  // 所以谁都不能用长度推算区间（曾经就这么错，导致点末尾两字符没反应）。
  const text = 'x <- "a b" # 注释\n`weird name` <- 1.5';

  it('区间切出来的就是原文那一段（字符串与反引号带分隔符）', () => {
    const tokens = tokenize(text, true);
    expect(tokens.map((t) => text.slice(t.stOffset, t.enOffset))).toEqual([
      'x',
      '<-',
      '"a b"',
      '# 注释',
      '`weird name`',
      '<-',
      '1.5',
    ]);
  });

  it('区间非空、不越界、彼此不重叠（半开区间可以相邻）', () => {
    const tokens = tokenize(text, true);
    for (const t of tokens) {
      expect(t.enOffset).toBeGreaterThan(t.stOffset);
      expect(t.enOffset).toBeLessThanOrEqual(text.length);
    }
    for (let i = 1; i < tokens.length; i++) {
      expect(tokens[i].stOffset).toBeGreaterThanOrEqual(tokens[i - 1].enOffset);
    }
  });
});
