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
import { constantKindOf, parseComments } from './utils';
import type {
  CstArgument,
  CstArguments,
  CstComma,
  CstComment,
  CstError,
  CstExpr,
  CstExtract,
  CstListItem,
  CstMissing,
  CstNamespace,
  CstOperator,
  CstProgram,
} from './nodes';
import { BaseCST } from './base';
import { ParseKeyword } from './keyword';


export class ParseCST extends BaseCST {
  // 注解字段
  private readonly ownLineComments: CstComment[];
  private readonly trailingComments: CstComment[];

  /** 关键字构造（if / 将来的 while 等）全部委托给它，本类只管表达式层 */
  private readonly keyword = new ParseKeyword(this);

  constructor(tokens: Token[], lines: TextLines) {
    // 先用全量 token 把注释分成两堆，再把注释剔掉：解析阶段一律当空白。
    // 归类是纯函数（见 cst/utils.ts），这里不关心它是怎么分的。
    // 注意：super() 之前不能碰 this，所以先把结果算好。
    const { ownLine, trailing } = parseComments(tokens, lines);
    super(tokens.filter((token) => token.kind !== 'comment'));
    this.ownLineComments = ownLine;
    this.trailingComments = trailing;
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
   * 前缀运算符：`-a` / `+a` / `!a` / `~a`。
   */
  private parsePrefix(token: Token, index: number): CstExpr {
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
    // 关键字构造（if / 将来的 while 等）全部交给 cst/keyword.ts
    if (token.kind === 'keyword') return this.keyword.parse(token, index);

    // 括号 / 块 / 一元交给各自的方法：它们要回调 parseExpr，单独放才好读
    if (token.kind === 'operator' && token.text === '(') return this.parseBracket(token, index);
    if (token.kind === 'operator' && token.text === '{') return this.parseBlock(token, index);
    if (token.kind === 'operator' && token.text in UNARY_PRECEDENCE_MAP) return this.parsePrefix(token, index);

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
    return { kind: 'error', ...this.spanOf(index, index) };
  }

  /**
   * 这个函数负责处理 `$` 或 `@` 两种连接符.
   *
   * 右边是名字: 生成 CstIdentifier, 例如 p$name.
   * 右边缺失或遇到语句边界: 生成 CstMissing, 例如 p$、p$;、f(p$).
   * 右边有 token 但不是当前支持的 identifier: 生成 CstError, 例如 p$1.
   */
  private parseExtract(node: CstExpr, index: number): CstExtract | null {
    // 连接符 $ @
    const opToken = this.peek();
    const opIndex = this.curIndex;
    // 如果不是`$`或`@`连接符
    if (opToken?.kind !== 'extract') return null;

    const operator = { ...this.spanOf(opIndex, opIndex), text: opToken.text };
    
    // 连接符右边的token, 根据右边token的类型来判断走哪一条路线
    const rightToken = this.peek(1);
    const rightIndex = opIndex + 1;

    // 右边是 identifier，属于 CstIdentifier
    if (rightToken?.kind === 'identifier') {
      this.curIndex = rightIndex + 1;
      return {
        kind: 'extract',
        lhs: node,
        operator,
        rhs: { kind: 'identifier', text: rightToken.text, ...this.spanOf(rightIndex, rightIndex) },
        ...this.spanOf(index, rightIndex),
      };
    }

    // 右边缺失或遇到边界”, 属于CstMissing
    if (
      rightToken === undefined ||
      rightToken.kind === 'comma' ||
      rightToken.kind === 'semicolon' ||
      (rightToken.kind === 'operator' && BRACKET_RMAP.has(rightToken.text))
    ) {
      this.curIndex = rightIndex;
      const at = operator.enOffset;
      return {
        kind: 'extract',
        lhs: node,
        operator,
        rhs: { kind: 'missing', expected: 'name', stOffset: at, enOffset: at },
        ...this.spanOf(index, opIndex),
      };
    }

    // 右边不是 identifier，属于 CstError
    this.curIndex = rightIndex + 1;
    return {
      kind: 'extract',
      lhs: node,
      operator,
      rhs: { kind: 'error', ...this.spanOf(rightIndex, rightIndex) },
      ...this.spanOf(index, rightIndex),
    };
  }

  /**
   * 这个函数负责处理 `::` 或 `:::` 两种连接符.
   *
   * 左边只接受 identifier; R 还允许字符串, 但项目当前不支持.
   *
   * 右边是名字: 生成 CstIdentifier, 例如 pkg::fn.
   * 右边缺失或遇到语句边界: 生成 CstMissing, 例如 pkg::、pkg::;、f(pkg::).
   * 右边有 token 但不是当前支持的 identifier: 生成 CstError, 例如 pkg::1.
   */
  private parseNamespace(node: CstExpr, index: number): CstNamespace | null {
    // 命名空间 `::` / `:::`
    const opToken = this.peek();
    if (opToken?.kind !== 'namespace') return null;
    // a::b::c 这种连用是不允许的，所以提前禁止掉
    if (node.kind !== 'identifier') return null;

    const opIndex = this.curIndex;
    const operator = { ...this.spanOf(opIndex, opIndex), text: opToken.text };

    // 连接符右边的token, 根据右边token的类型来判断走哪一条路线
    const rightToken = this.peek(1);
    const rightIndex = opIndex + 1;

    // 右边是 identifier，属于 CstIdentifier
    if (rightToken?.kind === 'identifier') {
      this.curIndex = rightIndex + 1;
      return {
        kind: 'namespace',
        lhs: node,
        operator,
        rhs: { kind: 'identifier', text: rightToken.text, ...this.spanOf(rightIndex, rightIndex) },
        ...this.spanOf(index, rightIndex),
      };
    }

    // 右边缺失或遇到边界”, 属于CstMissing
    if (
      rightToken === undefined ||
      rightToken.kind === 'comma' ||
      rightToken.kind === 'semicolon' ||
      (rightToken.kind === 'operator' && BRACKET_RMAP.has(rightToken.text))
    ) {
      this.curIndex = rightIndex;
      const at = operator.enOffset;
      return {
        kind: 'namespace',
        lhs: node,
        operator,
        rhs: { kind: 'missing', expected: 'name', stOffset: at, enOffset: at },
        ...this.spanOf(index, opIndex),
      };
    }

    // 右边不是 identifier，属于 CstError
    this.curIndex = rightIndex + 1;
    return {
      kind: 'namespace',
      lhs: node,
      operator,
      rhs: { kind: 'error', ...this.spanOf(rightIndex, rightIndex) },
      ...this.spanOf(index, rightIndex),
    };
  }

  /** 解析实参列表：范围由调用方给的 openIndex / closeIndex 定死，括号也由这里包成节点。 */
  private parseArguments(openIndex: number, closeIndex: number): CstArguments {
    const items: (CstArgument | CstComma | CstMissing | CstError)[] = [];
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

      const stIndex = this.curIndex;
      let name: CstArgument['name'];
      if (token.kind === 'identifier' && this.peek(1)?.kind === 'equals') {
        name = { kind: 'identifier', text: token.text, ...this.spanOf(stIndex, stIndex) };
        this.curIndex += 2;
      }

      const value = this.parseExpr(0);
      const argument = this.parseArgument(name, value, stIndex, this.curIndex - 1);
      if (argument === null) {
        // 当前 token 不能作为参数开始（例如 `;`）：把从这里到右括号之前的内容全部包成 error
        items.push({ kind: 'error', ...this.spanOf(stIndex, closeIndex - 1) });
        waitingValue = false;
        break;
      }

      // 走到这里说明当前参数解析成功；waitingValue 仍是解析前的状态.
      // 若为 false, 上一个参数后面没有逗号，就在下一个 token 起点补一个零宽 CstMissing.
      // 例如 f(a b): 解析完 a 后 waitingValue 为 false; 解析成功 b 后这里补 Missing,
      // items 变成 [Argument a, Missing ',', Argument b].
      if (!waitingValue) {
        const at = token.stOffset;
        items.push({ kind: 'missing', expected: ',', stOffset: at, enOffset: at });
      }

      waitingValue = false;
      items.push(argument);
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

  /**
   * 根据 name/value 的四种组合构造参数节点:
   * - name存在, value存在。比如: f(a=1)
   * - name存在, value不存在。比如: f(a=)，value 补 CstMissing expression
   * - name不存在, value存在。比如: f(1+2)
   * - name不存在, value不存在。比如: 返回 null，由调用方按非法 token 处理
   */
  private parseArgument(
    name: CstArgument['name'],
    value: CstExpr | null,
    stIndex: number,
    enIndex: number,
  ): CstArgument | null {
    // name存在, value存在。比如: f(a=1)
    if (name !== undefined && value !== null) {
      return {
        kind: 'argument',
        name,
        value,
        ...this.spanOf(stIndex, enIndex),
      };
    }

    // name存在, value不存在。比如: f(a=)，value 补 CstMissing expression
    if (name !== undefined && value === null) {
      const at = this.tokens[enIndex]?.enOffset ?? 0;
      return {
        kind: 'argument',
        name,
        value: { kind: 'missing', expected: 'expression', stOffset: at, enOffset: at },
        ...this.spanOf(stIndex, enIndex),
      };
    }

    // name不存在, value存在。比如: f(1+2)
    if (name === undefined && value !== null) {
      return {
        kind: 'argument',
        value,
        ...this.spanOf(stIndex, enIndex),
      };
    }

    // name不存在, value不存在。返回 null，由调用方按非法 token 处理.
    // 例如 f(; a) 开头的 `;`，或 f(a; b) 里的 `;`.
    // f()/f(,) 的情况不会进入本函数: f() 没有参数, f(,) 的空参数由 parseArguments 的逗号分支处理.
    return null;
  }

  /** 带括号的后缀：调用 `f(...)`、取子集 `x[1]` / `x[[1]]` */
  private parseBracketed(node: CstExpr, index: number): CstExpr | null {
    const openToken = this.peek();
    if (openToken?.kind !== 'operator') return null;
    const openChar = openToken.text;
    // (: 表示函数调用，比如 f(x)
    // [: 表示取子集x[1]
    // [[: 表示取子集x[[1]]
    if (openChar !== '(' && openChar !== '[' && openChar !== '[[') return null;

    const openIndex = this.curIndex;
    const closeIndex = matchBracket(this.tokens, openIndex, openChar);
    if (closeIndex === -1) return this.brokenToEnd(index);

    this.curIndex = openIndex + 1; // 进括号
    const args = this.parseArguments(openIndex, closeIndex);
    this.curIndex = closeIndex + 1; // 跳过闭括号
    const span = this.spanOf(index, closeIndex);

    const kind = openChar === '(' ? 'call' : openChar === '[' ? 'subset' : 'subset2';
    return { kind: kind, target: node, arguments: args, ...span };
  }

  /**
   * 后缀层：把"一个值 + 贴在它右边的一串后缀"读完。
   *
   * 后缀就是 `f(...)`、`x[...]`、`p$q`、`pkg::fn` 这些——它们比任何中缀运算符都紧，
   * 所以只要下一个 token 认得出来是后缀，就一直往上贴，直到贴不动为止。
   */
  private parsePostfix(node: CstExpr, index: number): CstExpr {
    let current = node;
    for (;;) {
      const next =
        this.parseExtract(current, index) ??
        this.parseNamespace(current, index) ??
        this.parseBracketed(current, index);
      if (next === null) return current; // 不是后缀 → 收工，剩下的交给上层
      current = next;
    }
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
   *
   * public：cst/keyword.ts 的 if 规则要用它回到表达式层。
   */
  public parseExpr(minPrecedence: number): CstExpr | null {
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
  /**
   * 花括号块：`{ a; b }`。
   *
   * 块在 R 里是一个【值】（`x <- { 1 + 2 }` 合法），所以和 `( )` 一样由 parseAtom 调用。
   * 里面是【语句列表】：表达式和 `;` 混排，读到配对的 `}` 之前为止。
   */
  private parseBlock(openToken: Token, index: number): CstExpr {
    const closeIndex = matchBracket(this.tokens, index, openToken.text);
    if (closeIndex === -1) return this.brokenToEnd(index);

    this.curIndex = index + 1; // 进块
    const body = this.parseBody(closeIndex);
    this.curIndex = closeIndex + 1; // 跳过 '}'

    return {
      kind: 'block',
      openSpan: this.spanOf(index, index),
      body,
      closeSpan: this.spanOf(closeIndex, closeIndex),
      ...this.spanOf(index, closeIndex),
    };
  }

  /**
   * 语句列表：表达式和 `;` 按源码顺序混排，读到 enIndex 之前为止。
   *
   * 两种地方都用它，只是上界不同：
   *   块体   → 闭括号 `}` 的下标
   *   程序体 → tokens.length
   *
   * 认不出的东西（多出来的 `)` `]`、写坏的符号）不丢弃：记一个 error 节点再往下走，
   * 否则后面的代码会整段消失。这是「一个 token 都不许丢」这条规矩的落地处。
   */
  private parseBody(enIndex: number): CstListItem[] {
    const body: CstListItem[] = [];

    while (this.curIndex < enIndex) {
      const node = this.parseExpr(0);
      if (node === null) {
        const stIndex = this.curIndex;
        this.curIndex += 1;
        body.push({ kind: 'error', ...this.spanOf(stIndex, stIndex) });
        continue;
      }
      body.push(node);

      // 分号也是语法细节 → 单独记一个节点（位置就是它自己）
      if (this.peek()?.kind === 'semicolon') {
        body.push({ kind: 'semicolon', ...this.spanOf(this.curIndex, this.curIndex) });
        this.curIndex += 1;
      }
    }

    return body;
  }

  // 将文本内容解析为CST树结构
  parse(): CstProgram {
    const body = this.parseBody(this.tokens.length);

    return {
      kind: 'program',
      body,
      ownLineComments: this.ownLineComments,
      trailingComments: this.trailingComments,
      ...this.spanOf(0, Math.max(0, this.tokens.length - 1)),
    };
  }
}
