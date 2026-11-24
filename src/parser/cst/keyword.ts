/**
 * 关键字构造的解析：`if` / `while` / `repeat` / `break` / `next` / `for`。
 * （`function` 还没做）
 *
 * 用【组合】接进解析器：ParseCST 里有一个 `keyword` 字段，
 * 遇到关键字就 `this.keyword.parse(token, index)`。
 *
 * 参数类型直接用 `BaseCST`：游标那些动作（tokens / curIndex / peek / spanOf /
 * brokenToEnd）和"回到表达式层"（parseExpr）都声明在它上面，
 * 所以不需要为这个文件单独定义接口。
 *
 * ── 出错时的两条规矩（别混用）──────────────────────────────
 *
 *   【缺】代码没写完（编辑器里正在打字，比如 `if (a)` 后面还没有体）
 *        → 造 missing 节点占位，继续往解析。R 也报语法错，但 IDE 必须能继续工作。
 *
 *   【错】出现了不该出现的 token（`for (1 in x)`、`for (i 1:3)`）
 *        → 造 error 节点盖住那一段 token，游标跳到它后面，后面的代码照常解析。
 *          不许"顺着读下去"装成合法的树 —— 那等于假装 R 没报错。
 *
 * 两种都不能丢 token、都要让解析继续。
 */

import type { Token } from '../tokenizer';
import { matchBracket } from '../brackets';
import type { BaseCST } from './base';
import type { CstExpr, CstFor, CstIdentifier, CstIf, CstRepeat, CstWhile, Span } from './nodes';

export class ParseKeyword {
  constructor(private readonly self: BaseCST) {}

  /**
   * 关键字分派：ParseCST 的 parseAtom 发现 `token.kind === 'keyword'` 时调这里。
   *
   * 目前有 if / while / repeat / for / break / next。还剩 function 没做。
   */
  parse(token: Token, index: number): CstExpr {
    switch (token.text) {
      case 'if': return this.parseIf(index);
      case 'while': return this.parseWhile(index);
      case 'repeat': return this.parseRepeat(index);
      case 'for': return this.parseFor(index);
      // break / next 是【叶子】：没有条件、没有体，关键字本身就构成一个值。
      // 分开写两个 case（而不是共用 token.text）是为了让 keyword 字段拿到字面量类型。
      case 'break': return { kind: 'keyword', keyword: 'break', ...this.self.spanOf(index, index) };
      case 'next': return { kind: 'keyword', keyword: 'next', ...this.self.spanOf(index, index) };
      // else / in 永远不能当值的开头（它们由 parseIf / parseFor 在自己的位置上消费）
      default: return { kind: 'error', tokens: [index], ...this.self.spanOf(index, index) };
    }
  }

  /**
   * `if (cond) yes else no`。
   *
   * 调用方（parseAtom）已经吃掉 `if`，所以这里 curIndex 指向 `(`。
   * `else if` 不需要特殊处理：`else` 后面的体交给 parseExpr，如果又是个 `if`，
   * parseAtom 会再分派回来，递归天然形成链（实测 R 的树也是这么嵌套的）。
   *
   * 已知代价：因为没有换行信息，`if (a) b` 换行 `else c` 我们也会接受；
   * R 在顶层不接受（必须写在同一行），但在 {} 里接受。记在技术债里。
   */
  private parseIf(index: number): CstExpr {
    const self = this.self;
    // `(` 必须紧跟 `if`。不是的话是【错】：把 `if` 自己记成 error，
    // 后面的 token 交给外层继续解析（matchBracket 假设下标处就是开括号，
    // 传错位置会把整段文件都吞掉）。
    const openToken = self.peek();
    if (openToken?.kind !== 'operator' || openToken.text !== '(') {
      return { kind: 'error', tokens: [index], ...self.spanOf(index, index) };
    }
    const openIndex = self.curIndex; // 指向 '('
    const closeIndex = matchBracket(self.tokens, openIndex, '(');
    if (closeIndex === -1) return self.brokenToEnd(index);

    self.curIndex = openIndex + 1; // 进括号
    const condition = self.parseExpr(0);
    self.curIndex = closeIndex + 1; // 跳过 ')'

    // 体：可能是一个表达式，也可能是一个块
    const consequence = self.parseExpr(0);

    // 可选 else：读完体之后，紧接着是不是 else
    let alternative: CstExpr | undefined;
    let elseSpan: Span | undefined;
    const elseToken = self.peek();
    if (elseToken?.kind === 'keyword' && elseToken.text === 'else') {
      elseSpan = self.spanOf(self.curIndex, self.curIndex);
      self.curIndex += 1;
      alternative = self.parseExpr(0) ?? undefined;
    }

    const node: CstIf = {
      kind: 'if',
      openSpan: self.spanOf(openIndex, openIndex),
      // 条件缺失（`if () b`）：零宽，范围框住括号里面
      condition: condition ?? { kind: 'missing', expected: 'expression', ...self.spanOf(openIndex, closeIndex) },
      closeSpan: self.spanOf(closeIndex, closeIndex),
      // 体缺失（`if (a)` 后面啥都没有）：零宽，位置在 ')' 上
      consequence: consequence ?? { kind: 'missing', expected: 'expression', ...self.spanOf(closeIndex, closeIndex) },
      ...(elseSpan !== undefined ? { elseSpan } : {}),
      ...(alternative !== undefined ? { alternative } : {}),
      ...self.spanOf(index, self.curIndex - 1),
    };
    return node;
  }

  /**
   * `while (cond) body`。
   *
   * 和 parseIf 是同一个形状，只是没有 else：读 `( 条件 )` 再读一个体。
   * 调用方（parseAtom）已经吃掉 `while`，所以这里 curIndex 指向 `(`。
   */
  private parseWhile(index: number): CstExpr {
    const self = this.self;
    // 和 parseIf 一样：`(` 必须紧跟 `while`，不是就只把关键字记成 error
    const openToken = self.peek();
    if (openToken?.kind !== 'operator' || openToken.text !== '(') {
      return { kind: 'error', tokens: [index], ...self.spanOf(index, index) };
    }
    const openIndex = self.curIndex; // 指向 '('
    const closeIndex = matchBracket(self.tokens, openIndex, '(');
    if (closeIndex === -1) return self.brokenToEnd(index);

    self.curIndex = openIndex + 1; // 进括号
    const condition = self.parseExpr(0);
    self.curIndex = closeIndex + 1; // 跳过 ')'

    // 体：可能是一个表达式，也可能是一个块
    const body = self.parseExpr(0);

    const node: CstWhile = {
      kind: 'while',
      openSpan: self.spanOf(openIndex, openIndex),
      // 条件缺失（`while () b`）：零宽，范围框住括号里面
      condition: condition ?? { kind: 'missing', expected: 'expression', ...self.spanOf(openIndex, closeIndex) },
      closeSpan: self.spanOf(closeIndex, closeIndex),
      // 体缺失（`while (a)` 后面啥都没有）：零宽，位置在 ')' 上
      body: body ?? { kind: 'missing', expected: 'expression', ...self.spanOf(closeIndex, closeIndex) },
      ...self.spanOf(index, self.curIndex - 1),
    };
    return node;
  }

  /**
   * `repeat body`。
   *
   * 三个关键字里唯一【没有括号】的：`repeat` 后面直接就是体，没有条件可读。
   * 调用方（parseAtom）已经吃掉 `repeat`，所以 curIndex 就指向体的第一个 token。
   */
  private parseRepeat(index: number): CstExpr {
    const self = this.self;
    const body = self.parseExpr(0);

    const node: CstRepeat = {
      kind: 'repeat',
      // 体缺失（`repeat` 后面啥都没有）：零宽，位置就在 repeat 自己身上
      body: body ?? { kind: 'missing', expected: 'expression', ...self.spanOf(index, index) },
      ...self.spanOf(index, self.curIndex - 1),
    };
    return node;
  }

  /**
   * `for (变量 in 序列) body`。
   *
   * 和 if / while 的不同在括号里：那儿是一个表达式，这儿是「名字 + in + 表达式」。
   * `in` 不在优先级表里，parseExpr 认不出它，所以这两步得由这里自己走。
   */
  private parseFor(index: number): CstExpr {
    const self = this.self;

    // `(` 必须紧跟 `for`
    const openToken = self.peek();
    if (openToken?.kind !== 'operator' || openToken.text !== '(') {
      return { kind: 'error', tokens: [index], ...self.spanOf(index, index) };
    }
    const openIndex = self.curIndex; // 指向 '('
    const closeIndex = matchBracket(self.tokens, openIndex, '(');
    if (closeIndex === -1) return self.brokenToEnd(index);

    self.curIndex = openIndex + 1; // 进括号

    // 循环变量：必须是一个名字（实测 R：数字、字符串都不行；`...` 算名字）
    const varToken = self.peek();
    if (varToken?.kind !== 'identifier') {
      // 【错】：整个 `for ( ... )` 记成 error，游标跳到 ')' 之后，后面的代码照常解析
      return this.errorRange(index, closeIndex);
    }
    const variable: CstIdentifier = {
      kind: 'identifier',
      text: varToken.text,
      ...self.spanOf(self.curIndex, self.curIndex),
    };
    self.curIndex += 1;

    // `in` 关键字：不在优先级表里，只能在这里认
    const inToken = self.peek();
    if (inToken?.kind !== 'keyword' || inToken.text !== 'in') {
      return this.errorRange(index, closeIndex);
    }
    self.curIndex += 1;

    // 序列：完整表达式，读到 ')' 之前
    const sequence = self.parseExpr(0);
    // 括号里还剩下没读完的东西（`for (i in 1:3, j in 1:2)`）也是【错】
    if (self.curIndex !== closeIndex) return this.errorRange(index, closeIndex);
    self.curIndex = closeIndex + 1; // 跳过 ')'

    // 体：可能是一个表达式，也可能是一个块
    const body = self.parseExpr(0);

    const node: CstFor = {
      kind: 'for',
      openSpan: self.spanOf(openIndex, openIndex),
      variable,
      // 序列缺失（`for (i in )`）：【缺】→ missing
      sequence: sequence ?? { kind: 'missing', expected: 'expression', ...self.spanOf(openIndex, closeIndex) },
      closeSpan: self.spanOf(closeIndex, closeIndex),
      // 体缺失（`for (i in x)`）：【缺】→ missing
      body: body ?? { kind: 'missing', expected: 'expression', ...self.spanOf(closeIndex, closeIndex) },
      ...self.spanOf(index, self.curIndex - 1),
    };
    return node;
  }

  /**
   * 【错】的统一处理：把 [stIndex, enIndex] 这几个 token 记成一个 error 节点，
   * 游标跳到 enIndex 之后 —— 后面的代码照常解析，token 一个不丢。
   */
  private errorRange(stIndex: number, enIndex: number): CstExpr {
    const tokens: number[] = [];
    for (let i = stIndex; i <= enIndex; i++) tokens.push(i);
    this.self.curIndex = enIndex + 1;
    return { kind: 'error', tokens, ...this.self.spanOf(stIndex, enIndex) };
  }
}
