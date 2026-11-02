import type { Token } from '../tokenizer';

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
