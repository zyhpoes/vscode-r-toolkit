/**
 * R 的表达式解析器（递归下降）：tokens → CST。
 *
 * 结构就是"一档一个函数"的紧凑写法：`parseLevel(n)` 负责第 n 档运算符，
 * 操作数交给更紧的一档（n + 1）。最紧一档负责"值"：名字 / 字面量 / 括号 / 一元。
 * 档位数字来自 evidence/demo3.R 的实测（数字越大越紧）。
 *
 * 本文件当前只做"能解析"：控制流（if / for / while / function）、取子集还没做，
 * 遇到就先用 CstError 兜住。
 */

import type { Token } from '../tokenizer';
import type { TextLines } from '../../utils/text';
import { matchBracket, BRACKET_RMAP } from '../brackets';
import { UNARY_PRECEDENCE_MAP, RIGHT_ASSOC, binaryPrecedence } from './precedence';
import { constantKindOf } from './utils';
import type {
  CstArgument,
  CstArguments,
  CstComma,
  CstComment,
  CstExpr,
  CstListItem,
  CstOperator,
  CstProgram,
  Span,
} from './nodes';

export class ParseCST {
  // 当前读取的坐标位置
  private curIndex = 0;

  // 从文本内容提取到的工具
  private readonly tokens: Token[];
  private readonly lines: TextLines;

  // 注解字段
  private readonly ownLineComments: CstComment[] = [];
  private readonly trailingComments: CstComment[] = [];

  constructor(tokens: Token[], lines: TextLines) {
    this.lines = lines;

    // 先用全量 token 分类注解，再把注解剔掉：解析阶段一律当空白
    this.fillComments(tokens);
    this.tokens = tokens.filter((token) => token.kind !== 'comment');
  }

  // 判断相邻的Token是否在同一行
  private isSameLine(t1: Token, t2: Token): boolean {
    return this.lines.positionAt(t1.stOffset).line === this.lines.positionAt(t2.stOffset).line;
  }

  // 提取当前坐标的Token，但是坐标保持不变
  private peek(offset = 0): Token | undefined {
    return this.tokens[this.curIndex + offset];
  }

  // 把「token 下标区间」换算成节点要的 Span（节点只存字符偏移，不存下标）。
  // 下标越界时兜底成 0：`{}` 空块、`CstMissing` 占位都会传越界下标。
  private spanOf(stIndex: number, enIndex: number): Span {
    return {
      stOffset: this.tokens[stIndex]?.stOffset ?? 0,
      enOffset: this.tokens[enIndex]?.enOffset ?? this.tokens[stIndex]?.stOffset ?? 0,
    };
  }

  // 填充注解
  private fillComments(tokens: Token[]): void {
    // 注解的跨度就是它自己那个 token 的跨度，直接取，不经过 spanOf
    // （spanOf 读的是 this.tokens，那会儿还是全量数组，用下标会错位）
    const commentOf = (token: Token): CstComment => ({
      kind: 'comment',
      text: token.text,
      stOffset: token.stOffset,
      enOffset: token.enOffset,
    });

    // 第一个Token需要特殊判断
    const token = tokens[0];
    // 第一个token如果为注解，那这一行一定是整行注解
    if (token !== undefined && token.kind === 'comment') {
      this.ownLineComments.push(commentOf(token));
    }

    for (let i = 1; i < tokens.length; i++) {
      const preToken = tokens[i - 1];
      const curToken = tokens[i];

      // 如果当前Token不为注解，则无意义。直接跳过
      if (curToken.kind !== 'comment') continue;

      const comment = commentOf(curToken);
      if (this.isSameLine(preToken, curToken)) {
        this.trailingComments.push(comment);
      } else {
        this.ownLineComments.push(comment);
      }
    }
  }

  /**
   * 括号没配对（`f(a` / `(1 + 2`）：把从 stIndex 到文件尾整段兜成一个 error 节点，解析到此结束。
   *
   * 策略是「默认代码是对的」：括号不配对说明用户还没写完或者写错了，
   * 这一块不提供智能，也不去猜它到哪结束 —— 直接放到文件尾。
   */
  private brokenToEnd(stIndex: number): CstExpr {
    const enIndex = Math.max(stIndex, this.tokens.length - 1);
    const indices: number[] = [];
    for (let i = stIndex; i <= enIndex; i++) indices.push(i);
    this.curIndex = this.tokens.length;
    return { kind: 'error', tokens: indices, ...this.spanOf(stIndex, enIndex) };
  }

  /**
   * 分组括号：`( … )`。
   * 调用方（parseAtom）已经吃掉 `(` 并推进过游标，index 就是 `(` 的位置。
   *
   * 先用 matchBracket 把配对的 `)` 找出来定死范围，再解析里面 —— 所以不存在"读到哪算哪"。
   * 找不到 `)` 就是括号没配对，整块交给 brokenToEnd。
   *
   * 目前只有圆括号是"内部装一个表达式"的分组括号能走这里；
   * `[` `[[` 内部是参数列表、`{` 内部是语句序列，各有各的解析函数。
   */
  private parseBracket(openToken: Token, index: number): CstExpr {
    const closeIndex = matchBracket(this.tokens, index, openToken.text);
    if (closeIndex === -1) return this.brokenToEnd(index);

    const inner = this.parseExpr(0); // 门槛 0 = 什么运算符都接受
    this.curIndex = closeIndex + 1; // 跳过配对的 ")"

    return {
      kind: 'paren',
      openSpan: this.spanOf(index, index),
      // 括号里什么都没写（`()`）→ 用 missing 占位，保证结构完整
      expr: inner ?? { kind: 'missing', expected: 'expression', ...this.spanOf(index, index) },
      closeSpan: this.spanOf(closeIndex, closeIndex),
      ...this.spanOf(index, closeIndex),
    };
  }

  /**
   * 一元运算符：`-a` / `+a` / `!a` / `~a`。
   */
  private parseUnary(token: Token, index: number): CstExpr {
    const operator: CstOperator = { ...this.spanOf(index, index), text: token.text };
    const operand = this.parseExpr(UNARY_PRECEDENCE_MAP[token.text]);

    // 一元后面啥也没有（`-` 就结束了，正在打字）→ Missing 占位
    if (operand === null) {
      return {
        kind: 'unary',
        operator,
        operand: { kind: 'missing', expected: 'expression', ...operator },
        ...this.spanOf(index, index),
      };
    }

    return {
      kind: 'unary',
      operator,
      operand,
      ...this.spanOf(index, this.curIndex - 1),
    };
  }

  private parseAtom(token: Token, index: number): CstExpr {
    // 括号和一元交给各自的方法：它们要回调 parseExpr，单独放才好读
    if (token.kind === 'operator' && token.text === '(') return this.parseBracket(token, index);
    if (token.kind === 'operator' && token.text in UNARY_PRECEDENCE_MAP) return this.parseUnary(token, index);

    // 如果是变量名
    if (token.kind === 'identifier') {
      return { kind: 'identifier', text: token.text, ...this.spanOf(index, index) };
    }

    // 是数值或者字符串类型
    if (token.kind === 'number' || token.kind === 'string') {
      return { kind: 'literal', literalKind: token.kind, text: token.text, ...this.spanOf(index, index) };
    }

    // 特殊常量
    if (token.kind === 'constant') {
      const literalKind = constantKindOf(token.text);
      return { kind: 'literal', literalKind, text: token.text, ...this.spanOf(index, index) };
    }

    // 识别不出的用Error表示
    return { kind: 'error', tokens: [index], ...this.spanOf(index, index) };
  }

  /**
   * 取成员 / 命名空间：`p$name` `p@name` `pkg::fn` `pkg:::fn`。
   *
   * 四种写法形状一样（运算符 + 紧跟一个名字），只有一处不同：
   * `::` 左边只能是名字（`(pkg)::fn`、`a$b::c` 在 R 里都是语法错），`$` `@` 没有这个限制。
   * 节点 kind 直接取 token 的 kind —— 词法和语法的种类已经统一成小写，同名同值。
   */
  private parseExtractOrNamespace(node: CstExpr, index: number): CstExpr | null {
    const opToken = this.peek(); // 操作符 $ @ :: :::
    const rightToken = this.peek(1); // 操作符右边的名字

    // 操作为空，无法判断直接返回
    if (opToken === undefined) return null;
    // 该函数只处理extract/namespace类型的操作符
    if (opToken.kind !== 'extract' && opToken.kind !== 'namespace') return null;
    // `::` 左边只能是名字：(pkg)::fn、a$b::c 在 R 里都是语法错；`$` 左边可以是任意表达式（f()$x 合法）
    if (opToken.kind === 'namespace' && node.kind !== 'identifier') return null;
    // 要求右边必须是变量名
    if (rightToken === undefined || rightToken.kind !== 'identifier') return null;

    // 记录操作符的坐标
    const opIndex = this.curIndex;
    // 能走到这里说明已经决定要吃掉 opToken / rightToken 这两个 token 了
    this.curIndex += 2;
    return {
      kind: opToken.kind,
      lhs: node,
      operator: { ...this.spanOf(opIndex, opIndex), text: opToken.text },
      rhs: { kind: 'identifier', text: rightToken.text, ...this.spanOf(opIndex + 1, opIndex + 1) },
      ...this.spanOf(index, opIndex + 1),
    };
  }

  /** 解析实参列表：范围由调用方给的 openIndex / closeIndex 定死，括号也由这里包成节点。 */
  private parseArguments(openIndex: number, closeIndex: number): CstArguments {
    const items: (CstArgument | CstComma)[] = [];
    // 当前位置是不是在等一个值：刚过开括号 / 刚过逗号时为真
    let waitingValue = true;

    while (this.curIndex < closeIndex) {
      const token = this.peek();
      if (token === undefined) break;

      if (token.kind === 'comma') {
        // `f(, a)` 的开头空位：还没读到任何值就遇到逗号。
        // 空位没有自己的 token，用零宽，位置在逗号起点 = "值本该在这里"。
        if (waitingValue) {
          const at = this.tokens[this.curIndex]?.stOffset ?? 0;
          items.push({ kind: 'argument', stOffset: at, enOffset: at });
        }
        items.push({ kind: 'comma', ...this.spanOf(this.curIndex, this.curIndex) });
        this.curIndex += 1;
        waitingValue = true;
        continue;
      }

      // 一个参数：可能带名字（`b = 2`）
      const stIndex = this.curIndex;
      const maybeName = this.peek();
      const maybeEq = this.peek(1);
      let name: CstArgument['name'];
      if (maybeName?.kind === 'identifier' && maybeEq?.kind === 'operator' && maybeEq.text === '=') {
        name = { kind: 'identifier', text: maybeName.text, ...this.spanOf(stIndex, stIndex) };
        this.curIndex += 2;
      }

      const value = this.parseExpr(0);
      // 认不出任何东西、又不是具名参数 → 收工（防止死循环）
      if (value === null && name === undefined) break;
      waitingValue = false;
      items.push({
        kind: 'argument',
        ...(name !== undefined ? { name } : {}),
        ...(value !== null ? { value } : {}),
        ...this.spanOf(stIndex, value === null ? stIndex : this.curIndex - 1),
      });
    }

    // `f(a, )` 的尾部空位：吃过逗号还在等值。零宽 —— 空参数没有自己的 token
    if (waitingValue && items.length > 0) {
      const at = this.tokens[closeIndex]?.stOffset ?? 0;
      items.push({ kind: 'argument', stOffset: at, enOffset: at });
    }

    return {
      kind: 'arguments',
      openSpan: this.spanOf(openIndex, openIndex),
      items,
      closeSpan: this.spanOf(closeIndex, closeIndex),
      ...this.spanOf(openIndex, closeIndex),
    };
  }

  /** 调用：`f(...)`。调用方已经 peek 到 `(`，这里用 matchBracket 定范围后再解析。 */
  private parseCall(node: CstExpr, index: number): CstExpr | null {
    const openToken = this.peek();
    if (openToken?.kind !== 'operator' || openToken.text !== '(') return null;

    const openIndex = this.curIndex;
    const closeIndex = matchBracket(this.tokens, openIndex, '(');
    if (closeIndex === -1) return this.brokenToEnd(index);

    this.curIndex = openIndex + 1; // 进括号
    const args = this.parseArguments(openIndex, closeIndex);
    this.curIndex = closeIndex + 1; // 跳过 ")"

    return {
      kind: 'call',
      callee: node,
      arguments: args,
      ...this.spanOf(index, closeIndex),
    };
  }

  private parsePostfix(node: CstExpr, index: number): CstExpr {
    const next =
      this.parseExtractOrNamespace(node, index) ??
      this.parseCall(node, index);
    if (next === null) return node; // 不是后缀 → 收工，剩下的交给上层
    return this.parsePostfix(next, index);
  }

  /**
   * 中缀层：把"左边那个值 + 一串二元运算符"读成完整的表达式树。
   *
   * minPrecedence = 门槛：只接受优先级 >= 门槛的运算符。
   *   顶层传 0    → 什么运算符都接受（读完整表达式）
   *   一元 `-` 传 10 → 只放 `^` 进来，所以 `-a^b` 读成 `-(a^b)`
   *   一元 `!` 传 5  → 放比较及更紧的进来，所以 `!a+b` 读成 `!(a+b)`
   *
   * 门槛为什么能表达优先级：左边已经读好了，右边只让"比我紧"的运算符参与；
   * 比我还松的立刻返回、交回上层 —— 分组就是这么自然出来的。
   */
  private parseExpr(minPrecedence: number): CstExpr | null {
    // 先把左边那个操作数读出来：一个原子 + 贴在它右边的后缀
    const index = this.curIndex;
    const token = this.peek();
    if (token === undefined) return null;
    // 收尾符 / 分隔符不能当操作数的开头
    if (token.kind === 'operator' && BRACKET_RMAP.has(token.text)) return null;
    if (token.kind === 'comma' || token.kind === 'semicolon') return null;
    this.curIndex += 1;
    let left: CstExpr = this.parsePostfix(this.parseAtom(token, index), index);

    // 循环吃「运算符 + 右操作数」
    for (;;) {
      const opToken = this.peek(); // 只看，不推进
      const precedence = binaryPrecedence(opToken);
      // 不是二元运算符，或者比我松 → 不是我的，原样交回上层
      if (precedence === null || precedence < minPrecedence) return left;
      if (opToken === undefined) return left; // 纯粹给 TS 收窄类型

      // 确认要了，吃掉这个运算符
      const opIndex = this.curIndex;
      this.curIndex += 1;

      // 右边能吃到多松：
      //   左结合 → +1（把同优先级的挡在外面，于是 a+b+c 变成 (a+b)+c）
      //   右结合 → 不加（于是 2^3^2 变成 2^(3^2)）
      const nextMin = RIGHT_ASSOC.has(opToken.text) ? precedence : precedence + 1;

      const right = this.parseExpr(nextMin); // 唯一的递归：读右边
      if (right === null) return left; // 运算符后面没东西（用户写一半）

      // 拼成节点，它成为新的"左边"，继续循环 —— 这就是左结合
      const isAssign =
        opToken.text === '<-' || opToken.text === '<<-' ||
        opToken.text === '->' || opToken.text === '->>' ||
        opToken.text === '=';

      left = {
        kind: isAssign ? 'assign' : 'binary',
        operator: { ...this.spanOf(opIndex, opIndex), text: opToken.text },
        lhs: left,
        rhs: right,
        // 节点的起点是表达式开头（index），终点是刚才读到的最后一个 token
        ...this.spanOf(index, this.curIndex - 1),
      };
    }
  }

  // 将文本内容解析为CST树结构
  parse(): CstProgram {
    const body: CstListItem[] = [];

    while (this.curIndex < this.tokens.length) {
      const node = this.parseExpr(0);
      if (node === null) {
        // 语句位置遇到收尾符（`(1 + 2 }` 的 `}`）或者认不出的东西：
        // 一个 token 都不许丢 —— 记一个 Error 再往下走，否则后面的代码会整段消失。
        const index = this.curIndex;
        this.curIndex += 1;
        body.push({ kind: 'error', tokens: [index], ...this.spanOf(index, index) });
        continue;
      }
      body.push(node);

      // 分号也是语法细节 → 单独记一个节点（位置就是它自己）
      if (this.peek()?.kind === 'semicolon') {
        body.push({ kind: 'semicolon', ...this.spanOf(this.curIndex, this.curIndex) });
        this.curIndex += 1;
      }
    }

    return {
      kind: 'program',
      body,
      ownLineComments: this.ownLineComments,
      trailingComments: this.trailingComments,
      ...this.spanOf(0, Math.max(0, this.tokens.length - 1)),
    };
  }
}
