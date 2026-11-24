import type { Token } from '../tokenizer';
import type { TextLines } from '../../utils/text';
import type { CstComment } from './nodes';

/**
 * 根据函数内的逗号切割
 * f() 切割后为: openIndex + 1 == closeIndex
 * f(a) 切割后为: [openIndex, closeIndex)
 * f(a, b) 切割后为: [openIndex, comma), [comma, closeIndex)
 * f(a, b, c) 切割后为: [openIndex, comma1), [comma1, comma2), [comma2, closeIndex)
 */
export function slotBounds(tokens: readonly Token[], openIndex: number, closeIndex: number): [number, number][] {
  const slots: [number, number][] = [];
  let stIndex = openIndex; // 第一个槽位的左端就是开括号

  for (let i = openIndex + 1; i < closeIndex; i++) {
    if (tokens[i]?.kind !== 'comma') continue;
    slots.push([stIndex, i]); // 到这个逗号为止
    stIndex = i; // 下一个槽位从【这个逗号】开始（不 +1，左端含分隔符）
  }
  slots.push([stIndex, closeIndex]); // 最后一段到闭括号为止
  return slots;
}

/**
 * 把注释分成两堆：独占一行的、跟在代码后面的。
 *
 * 判据只有位置：和它前面那个 token 同行 → 跟在代码后面；否则 → 独占一行。
 * 第一个 token 没有前一个可比，所以它如果是注释，一定是独占一行的。
 *
 * 注释在语法上被当成空白，这个函数只是把位置信息整理出来，和解析无关：
 * 不碰游标、不改 token 数组，能单独测试。
 */
export function parseComments(
  tokens: readonly Token[],
  lines: TextLines,
): {
  /** 独占一行的注释（前面没有别的代码） */
  ownLine: CstComment[];
  /** 跟在代码后面的注释（和前一个 token 同一行） */
  trailing: CstComment[];
} {
  const ownLine: CstComment[] = [];
  const trailing: CstComment[] = [];

  // 注释的跨度就是它自己那个 token 的跨度，直接取
  const commentOf = (token: Token): CstComment => ({
    kind: 'comment',
    text: token.text,
    stOffset: token.stOffset,
    enOffset: token.enOffset,
  });
  const lineOf = (token: Token): number => lines.positionAt(token.stOffset).line;

  // 第一个 token 没有"前一个"可比
  const first = tokens[0];
  if (first !== undefined && first.kind === 'comment') ownLine.push(commentOf(first));

  for (let i = 1; i < tokens.length; i++) {
    const current = tokens[i];
    if (current.kind !== 'comment') continue;

    const comment = commentOf(current);
    // 和前一个 token 在同一行 → 跟在代码后面；否则独占一行
    if (lineOf(tokens[i - 1]) === lineOf(current)) trailing.push(comment);
    else ownLine.push(comment);
  }

  return { ownLine, trailing };
}


/**
 * 特殊常量 → 字面量细分。
 *
 * R 的常量一共 10 个（见 tokenizer 的 R_CONSTANTS），全部在这里显式列出。
 * `default` 只是兜底：调用处已经限定 `t.kind === 'constant'`，正常走不到。
 */
export function constantKindOf(text: string): 'logical' | 'null' | 'na' | 'number' {
  switch (text) {
    case 'TRUE':          return 'logical';
    case 'FALSE':         return 'logical';
    case 'NULL':          return 'null';
    case 'NA':            return 'na';
    case 'NA_integer_':   return 'na';
    case 'NA_real_':      return 'na';
    case 'NA_character_': return 'na';
    case 'NA_complex_':   return 'na';
    case 'Inf':           return 'number';
    case 'NaN':           return 'number';
    default:              return 'number';
  }
}
