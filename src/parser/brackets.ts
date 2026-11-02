/**
 * 括号工具：找配对的闭合括号。
 * 通用函数：与 R6 无关，任何"需要找配对括号"的解析逻辑都可复用。
 */

import type { Token } from './tokenizer';

/** 括号的映射关系: 开括号 --> 闭括号 */
export const BRACKET_MAP: ReadonlyMap<string, string> = new Map([
  ['(', ')'],
  ['[', ']'],
  ['[[', ']]'],
  ['{', '}'],
]);

/** 反向括号映射关系: 闭括号 --> 开括号 */
export const BRACKET_RMAP: ReadonlyMap<string, string> = new Map(
  [...BRACKET_MAP].map(([openChar, closeChar]) => [closeChar, openChar] as const),
);

/**
 * 从 openIndex（开括号的下标）开始数同类括号深度，找配对的闭合括号。
 * 只数同类括号：找 '(' 的配对时，内部的 '[' '{' 不影响圆括号配对。
 *
 * @param tokens     token 数组
 * @param openIndex  开括号的下标
 * @param openChar   开括号字符（'(' / '[' / '{'）
 * @returns 配对闭合括号的下标；没配对返回 -1
 * @throws 传入不支持的开括号（契约保护：防止调用方传错，fail fast）
 */
export function matchBracket(tokens: Token[], openIndex: number, openChar: string): number {
  const closeChar = BRACKET_MAP.get(openChar);
  if (closeChar === undefined) throw new Error(`matchBracket: 不支持的开括号 "${openChar}"`);

  let depth = 1;
  for (let j = openIndex + 1; j < tokens.length; j++) {
    const t = tokens[j];
    if (t.kind !== 'operator') continue;
    if (t.text === openChar) {
      depth++;
    } else if (t.text === closeChar) {
      depth--;
      if (depth === 0) return j;
    }
  }
  return -1;
}
