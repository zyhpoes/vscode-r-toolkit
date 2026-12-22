import { tokenize } from '../../../src/parser/tokenizer';
import { ParseCST } from '../../../src/parser/cst/parser';
import { TextLines } from '../../../src/utils/text';
import type { CstCall, CstExtract, CstListItem, CstNamespace, CstProgram } from '../../../src/parser/cst';
import { expect } from 'vitest';


/** 统一入口: 把一段 R 代码解析成 CST。 */
export function parse(code: string): CstProgram {
  return new ParseCST(tokenize(code, true), new TextLines(code)).parse();
}

/** 断言节点是 CstExtract, 同时让 TypeScript 收窄类型。 */
export function expectCstExtract(node: CstListItem | undefined): asserts node is CstExtract {
  expect(node?.kind).toBe('extract');
  if (node?.kind !== 'extract') throw new Error('预期是 CstExtract 节点');
}

/** 断言节点是 CstNamespace, 同时让 TypeScript 收窄类型。 */
export function expectCstNamespace(node: CstListItem | undefined): asserts node is CstNamespace {
  expect(node?.kind).toBe('namespace');
  if (node?.kind !== 'namespace') throw new Error('预期是 CstNamespace 节点');
}

/** 断言节点是 CstCall, 同时让 TypeScript 收窄类型。 */
export function expectCstCall(node: CstListItem | undefined): asserts node is CstCall {
  expect(node?.kind).toBe('call');
  if (node?.kind !== 'call') throw new Error('预期是 CstCall 节点');
}
