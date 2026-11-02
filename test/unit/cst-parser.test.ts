import { describe, expect, it } from 'vitest';
import { tokenize } from '../../src/parser/tokenizer';
import { parseCst } from '../../src/parser/cst-parser';
import type { CstExpr, CstListItem, CstProgram, CstSeparator } from '../../src/parser/cst';

/** 解析一段代码（带注释），返回 Program */
function parse(code: string): CstProgram {
  return parseCst(tokenize(code, true), (a, b) => !code.slice(a, b).includes('\n'));
}

/** 语句列表里的"纯语句"（把 `;` 过滤掉） */
function statementsOf(items: CstListItem[]): CstExpr[] {
  return items.filter((n): n is CstExpr => n.kind !== 'semicolon');
}

/**
 * 把 CST 压成"骨架字符串"，规则和 scripts/cst-check.mjs 一致 ——
 * 这样同一套期望值既能喂单测，也能和 R 的输出直接比。
 * 字面量统一写成 NUM，括号在骨架里不体现，分隔符直接跳过（R 那边也没有）。
 */
function sexp(node: CstExpr | CstSeparator | null | undefined): string {
  if (node === null || node === undefined) return '?';
  switch (node.kind) {
    case 'comma':
    case 'semicolon':
      return '';
    case 'identifier':
      return node.text;
    case 'literal':
      return 'NUM';
    case 'paren':
      return sexp(node.expr);
    case 'binary':
    case 'assign':
    case 'namespace':
      return `(${node.operator.text} ${sexp(node.lhs)} ${sexp(node.rhs)})`;
    case 'unary':
      return `(${node.operator.text} ${sexp(node.operand)})`;
    case 'extract':
      return `(${node.operator.text} ${sexp(node.lhs)} ${sexp(node.rhs)})`;
    case 'call': {
      const args = node.arguments.items.map(sexp).filter((s) => s !== '');
      return `(${sexp(node.callee)}${args.length ? ` ${args.join(' ')}` : ''})`;
    }
    case 'argument':
      // 空参（f(a, ) / x[1, ]）在骨架里跳过，和 R 的 parse 输出对齐
      if (node.value === undefined) return '';
      return node.name === undefined ? sexp(node.value) : `(= ${node.name.text} ${sexp(node.value)})`;
    case 'subset': {
      const args = node.arguments.items.map(sexp).filter((s) => s !== '');
      return `([ ${sexp(node.target)}${args.length ? ` ${args.join(' ')}` : ''})`;
    }
    case 'subset2': {
      const args = node.arguments.items.map(sexp).filter((s) => s !== '');
      return `([[ ${sexp(node.target)}${args.length ? ` ${args.join(' ')}` : ''})`;
    }
    default:
      return node.kind;
  }
}

/** 只取第一句的骨架（跳过 `;`） */
function first(code: string): string {
  return sexp(statementsOf(parse(code).body)[0]);
}

describe('parseCst 表达式骨架（期望值都能和 R 的 parse 对上，见 scripts/cst-check.mjs）', () => {
  it('取成员：$ 是左结合，a$b$c 解析成 (a$b)$c', () => {
    expect(first('p$name')).toBe('($ p name)');
    expect(first('a$b$c')).toBe('($ ($ a b) c)');
  });

  it('取成员：@ 与 $ 形状相同', () => {
    expect(first('p@name')).toBe('(@ p name)');
  });

  it('优先级：* 比 + 紧', () => {
    expect(first('1 + 2 * 3')).toBe('(+ NUM (* NUM NUM))');
    expect(first('1 * 2 + 3')).toBe('(+ (* NUM NUM) NUM)');
  });

  it('优先级：同档左结合（a + b - c）', () => {
    expect(first('a + b - c')).toBe('(- (+ a b) c)');
  });

  it('优先级：^ 比一元 - 紧（-2^2 = -(2^2)）', () => {
    expect(first('-2^2')).toBe('(- (^ NUM NUM))');
  });

  it('^ 的右边可以是一元（2^-2 合法）', () => {
    expect(first('2^-2')).toBe('(^ NUM (- NUM))');
  });

  it('一元 ! 比 & 紧，但比 + 松（实测结论）', () => {
    expect(first('!a & b')).toBe('(& (! a) b)');
  });

  // 这一组期望值来自 evidence/demo5.R 第 2 节的实测矩阵。
  // 关键是：三个一元运算符各有各的位置，不能共用一个数字（以前的 bug 就出在这）。
  it('一元运算符各有各的位置，不能共用一个优先级', () => {
    // - / + 只比 ^ 松
    expect(first('-a ^ b')).toBe('(- (^ a b))');
    expect(first('-a * b')).toBe('(* (- a) b)');
    expect(first('-a : b')).toBe('(: (- a) b)');
    // ! 比比较及更紧的松，比 & 紧
    expect(first('!a + b')).toBe('(! (+ a b))');
    expect(first('!a * b')).toBe('(! (* a b))');
    expect(first('!a == b')).toBe('(! (== a b))');
    // ~ 比 | 及更紧的松
    expect(first('~a + b')).toBe('(~ (+ a b))');
    expect(first('~a | b')).toBe('(~ (| a b))');
    // 常见真实写法
    expect(first('!is.na(x)')).toBe('(! (is.na x))');
  });

  it('括号是节点，但骨架里拆掉：语义不变', () => {
    const program = parse('(1 + 2) * 3');
    expect(program.body).toHaveLength(1);
    const top = program.body[0];
    expect(top.kind).toBe('binary');
    expect(sexp(top)).toBe('(* (+ NUM NUM) NUM)');
    // 括号确实建了节点（甲方案：照 tree-sitter 保留）
    if (top.kind === 'binary') expect(top.lhs.kind).toBe('paren');
  });

  it('调用：具名参数与普通参数分开表示', () => {
    expect(first('f(a)')).toBe('(f a)');
    expect(first('f(a, b = 2)')).toBe('(f a (= b NUM))');
  });

  it('命名空间：pkg::fn 与 pkg:::fn 建 Namespace 节点', () => {
    expect(first('pkg::fn')).toBe('(:: pkg fn)');
    expect(first('pkg:::fn')).toBe('(::: pkg fn)');
    expect(first('R6::R6Class')).toBe('(:: R6 R6Class)');
    // 能当普通表达式用：调用、取成员、赋值右边、一元操作数
    expect(first('pkg::fn()')).toBe('((:: pkg fn))');
    expect(first('pkg::fn$member')).toBe('($ (:: pkg fn) member)');
    expect(first('x <- pkg::fn')).toBe('(<- x (:: pkg fn))');
    expect(first('-pkg::fn')).toBe('(- (:: pkg fn))');
  });

  it('命名空间：三种非法写法不会被静默吞掉（R 里都是语法错）', () => {
    // 左边不是名字（foo()::bar）
    const callOnLeft = parse('foo()::bar');
    expect(callOnLeft.body.some((node) => node.kind === 'error')).toBe(true);
    // 不能连用（a::b::c）
    const chained = parse('a::b::c');
    expect(chained.body.filter((node) => node.kind === 'namespace')).toHaveLength(1);
    expect(chained.body.some((node) => node.kind === 'error')).toBe(true);
    // 右边不能空（pkg::）
    const noName = parse('pkg::');
    expect(noName.body.map((node) => node.kind)).toEqual(['identifier', 'error']);
  });

  it('取成员：$ / @ 右边不合法时也不会静默吞掉（和 :: 同一个 bug）', () => {
    // 右边空（p$）
    expect(parse('p$').body.map((node) => node.kind)).toEqual(['identifier', 'error']);
    expect(parse('p@').body.map((node) => node.kind)).toEqual(['identifier', 'error']);
    // 右边是数字（p$1）
    const withNumber = parse('p$1');
    expect(withNumber.body.some((node) => node.kind === 'error')).toBe(true);
    // 合法的仍然正常
    expect(first('p$name')).toBe('($ p name)');
    expect(first('p@name')).toBe('(@ p name)');
    expect(first('x$y$z')).toBe('($ ($ x y) z)');
  });

  it('调用：空实参也保留（f(a, ) 合法），逗号也是节点', () => {
    const program = parse('f(a, )');
    const call = program.body[0];
    expect(call.kind).toBe('call');
    if (call.kind === 'call') {
      // 参数 a、逗号、空参 → 三个元素
      expect(call.arguments.items.map((a) => a.kind)).toEqual(['argument', 'comma', 'argument']);
      const empty = call.arguments.items[2];
      if (empty?.kind === 'argument') expect(empty.value).toBeUndefined();
    }
  });

  it('取子集：x[1] 与 x[[1]]', () => {
    expect(first('x[1]')).toBe('([ x NUM)');
    expect(first('x[[1]]')).toBe('([[ x NUM)');
  });

  it('赋值是右结合（x <- y <- 5）', () => {
    expect(first('x <- y <- 5')).toBe('(<- x (<- y NUM))');
  });

  it('赋值方向记在 operator.text 里', () => {
    const program = parse('1 -> x');
    expect(program.body[0]?.kind).toBe('assign');
    if (program.body[0]?.kind === 'assign') {
      expect(program.body[0].operator.text).toBe('->');
    }
  });

  it('多个运算符混用：a %in% b（SPECIAL 运算符）', () => {
    expect(first('a %in% b')).toBe('(%in% a b)');
  });
});

describe('parseCst 顶层与注释', () => {
  it('多条语句按顺序进 body', () => {
    const program = parse('a <- 1\nb <- 2');
    expect(program.body).toHaveLength(2);
    expect(program.body.map((n) => n.kind)).toEqual(['assign', 'assign']);
  });

  it('尾注释进 trailingComments，独占一行的进 ownLineComments', () => {
    const program = parse('a + b # 尾巴\n# 独行\nc');
    expect(program.trailingComments.map((c) => c.text)).toEqual(['# 尾巴']);
    expect(program.ownLineComments.map((c) => c.text)).toEqual(['# 独行']);
    expect(program.body).toHaveLength(2); // `a + b` 和 `c`
  });

  it('TRUE / FALSE / NULL / NA 是字面量，不是名字', () => {
    expect(parse('TRUE').body[0]?.kind).toBe('literal');
    expect(parse('NULL').body[0]?.kind).toBe('literal');
    expect(parse('NA').body[0]?.kind).toBe('literal');
    expect(parse('abc').body[0]?.kind).toBe('identifier');
  });

  it('大小写敏感：true / T 是名字，不是常量（R 里它们就是普通变量）', () => {
    expect(parse('true').body[0]?.kind).toBe('identifier');
    expect(parse('True').body[0]?.kind).toBe('identifier');
    expect(parse('null').body[0]?.kind).toBe('identifier');
    expect(parse('T').body[0]?.kind).toBe('identifier');
    expect(parse('F').body[0]?.kind).toBe('identifier');
    // 只有精确的大写写法才是常量
    expect(parse('TRUE').body[0]).toMatchObject({ kind: 'literal', literalKind: 'logical' });
    expect(parse('NULL').body[0]).toMatchObject({ kind: 'literal', literalKind: 'null' });
    expect(parse('Inf').body[0]).toMatchObject({ kind: 'literal', literalKind: 'number' });
    expect(parse('NaN').body[0]).toMatchObject({ kind: 'literal', literalKind: 'number' });
    expect(parse('NA_integer_').body[0]).toMatchObject({ kind: 'literal', literalKind: 'na' });
  });

  it('字面量存着原文（值本身是语义）', () => {
    const literal = parse('1 + 2 * 3').body[0];
    expect(literal?.kind).toBe('binary');
    if (literal?.kind !== 'binary') return;
    expect(literal.lhs).toMatchObject({ kind: 'literal', literalKind: 'number', text: '1' });
    if (literal.rhs.kind !== 'binary') return;
    expect(literal.rhs.lhs).toMatchObject({ kind: 'literal', text: '2' });
    expect(literal.rhs.rhs).toMatchObject({ kind: 'literal', text: '3' });
    expect(parse('TRUE').body[0]).toMatchObject({ kind: 'literal', literalKind: 'logical', text: 'TRUE' });
    // 字符串的 text 是"去掉引号"的内容（tokenizer 就是这么存的）
    expect(parse('"hi"').body[0]).toMatchObject({ kind: 'literal', literalKind: 'string', text: 'hi' });
  });

  it('空文件 → 空的 Program，不抛异常', () => {
    const program = parse('');
    expect(program.kind).toBe('program');
    expect(program.body).toEqual([]);
  });
});

describe('parseCst 位置字段', () => {
  it('每个节点都带 2 个位置字段（字符偏移，半开区间），且区间合理', () => {
    const code = 'p$name';
    const program = parse(code);
    const top = program.body[0];
    expect(top).toBeDefined();
    if (top === undefined) return;
    expect(top.stOffset).toBe(0);
    expect(top.enOffset).toBe(code.length);
    // 半开区间 [stOffset, enOffset) 切出来的正好是整段源码
    expect(code.slice(top.stOffset, top.enOffset)).toBe(code);
  });
});
