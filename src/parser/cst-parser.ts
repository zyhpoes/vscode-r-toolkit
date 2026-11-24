/**
 * 【旧解析器，待删除】`parseCst` 函数 + 它自己那套局部闭包。
 *
 * 正式解析器已经搬进 `./cst/`（`ParseCST` 类，本文件末尾重新导出一份）。
 * 这个旧函数是等价的参考实现：单测和 `scripts/` 还在用它，
 * 等新类接进 `parseSourceFile` 之后就整份删掉。
 *
 * 结构就是"一档一个函数"的紧凑写法：`parseLevel(n)` 负责第 n 档运算符，
 * 操作数交给更紧的一档（n + 1）。最紧一档负责"值"：名字 / 字面量 / 括号 / 一元。
 * 档位数字来自 evidence/demo3.R 的实测（数字越大越紧）。
 */

import type { Token } from './tokenizer';
import type {
  CstArgument,
  CstComma,
  CstComment,
  CstExpr,
  CstListItem,
  CstOperator,
  CstParameter,
  CstProgram,
  Span,
} from './cst';

// 优先级表 / 右结合表 搬到了 ./cst/precedence，纯工具（常量分类等）在 ./cst/utils。
// 这里 import 回来给旧的 parseCst 用 —— 旧函数删掉后本文件就整个消失了。
import { binaryPrecedence, RIGHT_ASSOC, UNARY_PRECEDENCE_MAP } from './cst/precedence';
import { constantKindOf } from './cst/utils';


// ParseCST 类已搬到 ./cst/parser.ts，这里再导出一份，旧调用点（脚本 / 单测）不用改。
export { ParseCST } from './cst/parser';


export function parseCst(
  tokens: Token[],
  /** 判断两个偏移是否在同一行。不传就认为注释都独占一行（parser 不依赖 analysis 层的 TextLines）。 */
  isSameLine?: (a: number, b: number) => boolean,
): CstProgram {
  let pos = 0;

  const peek = (offset = 0): Token | undefined => tokens[pos + offset];
  const eof = (): boolean => pos >= tokens.length;

  const spanOf = (stIndex: number, enIndex: number): Span => ({
    stOffset: tokens[stIndex]?.stOffset ?? 0,
    enOffset: tokens[enIndex]?.enOffset ?? tokens[stIndex]?.stOffset ?? 0,
  });

  const operatorOf = (token: Token): CstOperator => ({
    ...spanOf(pos - 1, pos - 1),
    text: token.text,
  });

  // 跳过注释（收集到外面两个数组里）与换行
  const ownLineComments: CstComment[] = [];
  const trailingComments: CstComment[] = [];
  const skipBlanks = (): void => {
    while (!eof()) {
      const t = peek();
      if (t === undefined) return;
      if (t.kind !== 'comment') return;
      const comment: CstComment = { kind: 'comment', text: t.text, ...spanOf(pos, pos) };
      // 注释前面同一行有代码 → 尾注释；否则算独占一行
      const prev = tokens[pos - 1];
      if (prev !== undefined && isSameLine !== undefined && isSameLine(prev.stOffset, t.stOffset)) {
        trailingComments.push(comment);
      } else {
        ownLineComments.push(comment);
      }
      pos += 1;
    }
  };

  /**
   * 刚读完的那段代码的【最后一个 token 下标】，跳过尾巴上的注释。
   * 节点不再存 token 下标，所以算父节点的终点时要现查一次。
   * 为什么不能直接用 `pos - 1`：skipBlanks 会把尾巴上的注释也吃掉，`pos - 1` 会指到注释上。
   */
  const lastSyntaxIndex = (): number => {
    let j = pos - 1;
    while (j >= 0 && tokens[j]?.kind === 'comment') j -= 1;
    return Math.max(0, j);
  };

  // ---------------------------------------------------------------- 最紧一档：值

  /** 141 ≡ 值：名字 / 字面量 / 括号 / 一元运算符 */
  const parseAtom = (): CstExpr | null => {
    skipBlanks();
    const t = peek();
    if (t === undefined) return null;

    // 括号
    if (t.kind === 'operator' && t.text === '(') {
      const openIndex = pos;
      pos += 1;
      const inner = parseExpr(0);
      skipBlanks();
      let closeIndex = pos;
      if (peek()?.text === ')') pos += 1;
      else closeIndex = Math.max(openIndex, pos - 1);
      return {
        kind: 'paren',
        openSpan: spanOf(openIndex, openIndex),
        // 括号里没写内容（用户正在打字）→ 用 Missing 占位，保证结构完整
        expr: inner ?? { kind: 'missing', expected: 'expression', ...spanOf(openIndex, openIndex) },
        closeSpan: spanOf(closeIndex, closeIndex),
        ...spanOf(openIndex, closeIndex),
      };
    }

    // 一元运算符（- + ! ~）：用 UNARY_PRECEDENCE_MAP 判断 + 取它操作数能吃到哪一档
    if (t.kind === 'operator' && t.text in UNARY_PRECEDENCE_MAP) {
      const unaryStIndex = pos;
      pos += 1;
      const operator: CstOperator = { ...spanOf(unaryStIndex, unaryStIndex), text: t.text };
      const operand = parseExpr(UNARY_PRECEDENCE_MAP[t.text]);
      if (operand === null) {
        // 一元运算符后面啥都没有（正在打字）→ Missing 占位
        return {
          kind: 'unary',
          operator,
          operand: { kind: 'missing', expected: 'expression', ...operator },
          ...spanOf(unaryStIndex, unaryStIndex),
        };
      }
      return { kind: 'unary', operator, operand, ...spanOf(unaryStIndex, lastSyntaxIndex()) };
    }

    // 字面量：数字 / 字符串
    if (t.kind === 'number' || t.kind === 'string') {
      pos += 1;
      const literalKind = t.kind === 'number' ? 'number' : 'string';
      return { kind: 'literal', literalKind, text: t.text, ...spanOf(pos - 1, pos - 1) };
    }

    // 特殊常量：TRUE / FALSE / NULL / NA / Inf / NaN …
    // 注意大小写敏感（true 是普通名字），词法器已经精确判定过，这里不再 toUpperCase
    if (t.kind === 'constant') {
      pos += 1;
      const literalKind = constantKindOf(t.text);
      return { kind: 'literal', literalKind, text: t.text, ...spanOf(pos - 1, pos - 1) };
    }

    // 普通名字
    if (t.kind === 'identifier') {
      pos += 1;
      return { kind: 'identifier', text: t.text, ...spanOf(pos - 1, pos - 1) };
    }

    // 认不出的东西：兜成 Error，保证树覆盖全文
    pos += 1;
    return { kind: 'error', tokens: [pos - 1], ...spanOf(pos - 1, pos - 1) };
  };

  // ---------------------------------------------------------------- 后缀：调用 / 取子集 / 取成员

  const parsePostfix = (): CstExpr | null => {
    // 整条后缀链的起点就是原子的起点，先记下来（节点本身只存偏移，事后拿不到下标）
    const atomStIndex = pos;
    // 先窄化成非空，后面反复赋值就不用每次断言
    const atom = parseAtom();
    if (atom === null) return null;
    let node: CstExpr = atom;
    if (node === null) return null;
    for (;;) {
      skipBlanks();
      const t = peek();
      if (t === undefined) return node;

      // f(...)
      if (t.kind === 'operator' && t.text === '(') {
        const openIndex = pos;
        pos += 1;
        const items = parseArguments(')');
        let closeIndex = pos;
        if (peek()?.text === ')') pos += 1;
        else closeIndex = Math.max(openIndex, pos - 1);
        node = {
          kind: 'call',
          target: node,
          arguments: {
            kind: 'arguments',
            openSpan: spanOf(openIndex, openIndex),
            items,
            closeSpan: spanOf(closeIndex, closeIndex),
            ...spanOf(openIndex, closeIndex),
          },
          ...spanOf(atomStIndex, closeIndex),
        };
        continue;
      }

      // x[...] / x[[...]]
      if (t.kind === 'operator' && (t.text === '[' || t.text === '[[')) {
        const isDouble = t.text === '[[';
        const openIndex = pos;
        pos += 1;
        const items = parseArguments(isDouble ? ']]' : ']');
        // 收尾括号；用户还在打字（没写）时，退化成"到最后一个 token 为止"
        let closeIndex = Math.max(openIndex, pos - 1);
        if (peek()?.text === (isDouble ? ']]' : ']')) {
          closeIndex = pos;
          pos += 1;
        }
        node = {
          kind: isDouble ? 'subset2' : 'subset',
          target: node,
          arguments: {
            kind: 'arguments',
            openSpan: spanOf(openIndex, openIndex),
            items,
            closeSpan: spanOf(closeIndex, closeIndex),
            ...spanOf(openIndex, closeIndex),
          },
          ...spanOf(atomStIndex, closeIndex),
        };
        continue;
      }

      // p$name / p@name
      // 和下面 `::` 一样：**先探测右边合法才消费**，否则原样返回，
      // 让上层把这个 `$` 兜成 Error。之前"先吃掉再看右边"，`p$` / `p$1` 会静默把 `$` 丢掉。
      // 代价：`$` 和名字之间夹注释（`p$ # 注\nname`）时这里认不出（peek(1) 看到的是注释 token），
      // 会退化成 Error。真实代码几乎不这么写，先接受。
      if (t.kind === 'extract') {
        const nameToken = peek(1);
        if (nameToken === undefined || nameToken.kind !== 'identifier') return node;
        const opIndex = pos;
        pos += 2;
        node = {
          kind: 'extract',
          lhs: node,
          operator: { ...spanOf(opIndex, opIndex), text: t.text },
          rhs: { kind: 'identifier', text: nameToken.text, ...spanOf(opIndex + 1, opIndex + 1) },
          ...spanOf(atomStIndex, opIndex + 1),
        };
        continue;
      }

      // pkg::fn / pkg:::fn
      // 实测（evidence/demo5.R）：左边只能是名字（`foo()::bar`、`(pkg)::fn` 都是语法错），
      // 不能连用（`a::b::c` 语法错），右边也不能空（`pkg::` 语法错）。
      // 这里**先探测两边都合法才消费**，否则原样返回、让上层把这个 `::` 兜成 Error ——
      // 之前写成"先吃掉再看右边"，`pkg::` 会出现 `::` 凭空消失、什么都不剩。
      if (t.kind === 'namespace') {
        if (node.kind !== 'identifier') return node;
        const nameToken = peek(1);
        if (nameToken === undefined || nameToken.kind !== 'identifier') return node;
        const opIndex = pos;
        pos += 2;
        node = {
          kind: 'namespace',
          lhs: node,
          operator: { ...spanOf(opIndex, opIndex), text: t.text },
          rhs: { kind: 'identifier', text: nameToken.text, ...spanOf(opIndex + 1, opIndex + 1) },
          ...spanOf(atomStIndex, opIndex + 1),
        };
        continue;
      }

      return node;
    }
  };

  /** 参数 / 下标列表：逗号是节点、`name = value` 具名、空位（`f(a, )` 合法）。返回列表里的元素。 */
  const parseArguments = (closeText: string): (CstArgument | CstComma)[] => {
    const args: (CstArgument | CstComma)[] = [];
    // 当前位置还没有值（初始 true：`f(` 之后第一个位置就是"待填"）
    let waitingValue = true;
    const pushEmpty = (at: number): void => {
      args.push({ kind: 'argument', ...spanOf(at, at) });
    };

    for (;;) {
      skipBlanks();
      const t = peek();
      const isClose =
        t === undefined ||
        (t.kind === 'operator' && (t.text === closeText || t.text === ')' || t.text === ']'));
      if (isClose) {
        // `f(a, )` 的最后一个空参：有过逗号且还在等值
        if (waitingValue && args.length > 0) pushEmpty(Math.max(0, pos - 1));
        return args;
      }

      if (t.kind === 'comma') {
        // `f(, a)` 的第一个空参：还没读到任何值就遇到逗号
        if (waitingValue) pushEmpty(pos);
        args.push({ kind: 'comma', ...spanOf(pos, pos) });
        waitingValue = true;
        pos += 1;
        continue;
      }

      const stIndex = pos;
      let name: CstArgument['name'];
      const maybeName = peek();
      const maybeEq = peek(1);
      if (maybeName?.kind === 'identifier' && maybeEq?.kind === 'operator' && maybeEq.text === '=') {
        name = { kind: 'identifier', text: maybeName.text, ...spanOf(pos, pos) };
        pos += 2;
      }
      const value = parseExpr(0);
      if (value === null && name === undefined) return args;
      waitingValue = false;
      args.push({
        kind: 'argument',
        ...(name !== undefined ? { name } : {}),
        ...(value !== null ? { value } : {}),
        ...spanOf(stIndex, value === null ? stIndex : lastSyntaxIndex()),
      });
    }
  };

  // ---------------------------------------------------------------- 中缀：按档位

  const parseExpr = (minPrecedence: number): CstExpr | null => {
    // 整个表达式的起点 = 左边操作数的起点，先记下来（节点只存偏移，事后拿不到下标）
    const exprStIndex = pos;
    // 先窄化成非空，后面反复赋值就不用每次断言
    const first = parsePostfix();
    if (first === null) return null;
    let left: CstExpr = first;
    for (;;) {
      skipBlanks();
      const t = peek();
      const precedence = binaryPrecedence(t);
      if (precedence === null || precedence < minPrecedence) return left;
      if (t === undefined) return left;

      pos += 1;
      const operator = operatorOf(t);
      const nextMinPrecedence = RIGHT_ASSOC.has(t.text) ? precedence : precedence + 1;
      const right = parseExpr(nextMinPrecedence);
      if (right === null) return left;

      const isAssign = t.text === '<-' || t.text === '<<-' || t.text === '=' || t.text === '->' || t.text === '->>';
      left = {
        kind: isAssign ? 'assign' : 'binary',
        operator,
        lhs: left,
        rhs: right,
        ...spanOf(exprStIndex, lastSyntaxIndex()),
      };
    }
  };

  // ---------------------------------------------------------------- 顶层

  const body: CstListItem[] = [];
  skipBlanks();
  while (!eof()) {
    const before = pos;
    const node = parseExpr(0);
    skipBlanks();
    if (node === null) {
      // 认不出的 token：吞掉，避免死循环
      if (peek() !== undefined) pos += 1;
      if (pos === before) break;
      continue;
    }
    body.push(node);
    // 分号也进 body（CST 不丢细节），位置就是它自己
    const t = peek();
    if (t?.kind === 'semicolon') {
      body.push({ kind: 'semicolon', ...spanOf(pos, pos) });
      pos += 1;
    }
    skipBlanks();
  }

  const stIndex = 0;
  const enIndex = Math.max(0, tokens.length - 1);
  return {
    kind: 'program',
    body,
    ownLineComments,
    trailingComments,
    ...spanOf(stIndex, enIndex),
  };
}

/** 只为让 `CstParameter` 类型被使用（后面做 function 时用），避免 lint 报未使用 */
export type { CstParameter };
