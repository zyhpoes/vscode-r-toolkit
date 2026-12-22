import { tokenize } from '../../../src/parser/tokenizer';
import { ParseCST } from '../../../src/parser/cst/parser';
import { TextLines } from '../../../src/utils/text';
import type {
  CstArgument,
  CstCall,
  CstExtract,
  CstIdentifier,
  CstListItem,
  CstLiteral,
  CstNamespace,
  CstProgram,
  CstSubset,
  CstSubset2,
} from '../../../src/parser/cst';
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

/** 断言节点是 CstSubset, 同时让 TypeScript 收窄类型。 */
export function expectCstSubset(node: CstListItem | undefined): asserts node is CstSubset {
  expect(node?.kind).toBe('subset');
  if (node?.kind !== 'subset') throw new Error('预期是 CstSubset 节点');
}

/** 断言节点是 CstSubset2, 同时让 TypeScript 收窄类型。 */
export function expectCstSubset2(node: CstListItem | undefined): asserts node is CstSubset2 {
  expect(node?.kind).toBe('subset2');
  if (node?.kind !== 'subset2') throw new Error('预期是 CstSubset2 节点');
}

/** 断言节点是 CstArgument, 同时让 TypeScript 收窄类型。 */
export function expectCstArgument(node: CstListItem | undefined): asserts node is CstArgument {
  expect(node?.kind).toBe('argument');
  if (node?.kind !== 'argument') throw new Error('预期是 CstArgument 节点');
}

/** 断言节点是 CstIdentifier, 同时让 TypeScript 收窄类型。 */
export function expectCstIdentifier(node: CstListItem | undefined): asserts node is CstIdentifier {
  expect(node?.kind).toBe('identifier');
  if (node?.kind !== 'identifier') throw new Error('预期是 CstIdentifier 节点');
}

/** 断言节点是 CstLiteral, 同时让 TypeScript 收窄类型。 */
export function expectCstLiteral(node: CstListItem | undefined): asserts node is CstLiteral {
  expect(node?.kind).toBe('literal');
  if (node?.kind !== 'literal') throw new Error('预期是 CstLiteral 节点');
}
