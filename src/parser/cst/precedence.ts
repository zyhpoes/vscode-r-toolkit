/**
 * 运算符优先级（含结合性）：纯数据 + 查表，不参与任何解析流程。
 *
 * 数字越大越紧；档位来自 evidence/demo3.R / demo4.R / demo5.R 的实测。
 */

import type { Token } from '../tokenizer';

/** 一元运算符（前缀）的优先级。实测见 evidence/demo5.R */
export const UNARY_PRECEDENCE_MAP: Record<string, number> = {
  '-': 10,
  '+': 10,
  '!': 5,
  '~': 3,
};

/** 二元运算符的优先级：数字越大越紧。实测见 evidence/demo4.R */
const BINARY_PRECEDENCE_MAP: Record<string, number> = {
  '<-': 1, '<<-': 1, '=': 1, '->': 1, '->>': 1,
  '~': 2,
  '|': 3, '||': 3,
  '&': 4, '&&': 4,
  '<': 5, '>': 5, '<=': 5, '>=': 5, '==': 5, '!=': 5,
  '+': 6, '-': 6,
  '*': 7, '/': 7,
  // `%op%` 不是真的运算符，是"首尾都是 % 的自定义中缀"的占位键
  // （`%in%` `%>%` `%/%` `%any%` 全走这一档；R 的 ?Syntax 里叫 `%any%`）。
  '%op%': 8,
  '|>': 8,
  ':': 9,
  '^': 10,
};

/** 右结合的运算符（其余左结合）。实测见 evidence/demo5.R。 */
export const RIGHT_ASSOC = new Set(['^', '<-', '<<-', '=', '->', '->>']);

/** 判断某个 token 是不是二元运算符；是的话返回它的优先级（数字越大越紧） */
export function binaryPrecedence(token: Token | undefined): number | null {
  if (token === undefined || (token.kind !== 'operator' && token.kind !== 'equals')) return null;
  const t = token.text;
  // `%...%` 是用户自定义中缀（`%in%` `%>%` `%/%` ……），不可能逐个列举，按形状判，统一用 '%op%' 那一档
  if (t.startsWith('%') && t.endsWith('%')) return BINARY_PRECEDENCE_MAP['%op%'] ?? null;
  return BINARY_PRECEDENCE_MAP[t] ?? null;
}
