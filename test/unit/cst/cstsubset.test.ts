/**
 * CstSubset 节点的行为测试: 只从 R 代码出发.
 *
 * 说明: 作者目前对 R 的 x[...] 使用较少, 这里只保留最低限度的测试,
 * 覆盖单层下标和共享的 parseArguments 非法 token 路径. 更完整的下标语义和边界组合后续需要补充.
 * 双层下标测试见 cstsubset2.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { expectCstSubset, parse } from './helpers';

describe('取子集', () => {
  it('单个下标: x[1]', () => {
    const code = 'x[1]';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];
    expectCstSubset(node);

    expect(node).toMatchObject({
      kind: 'subset',
      target: { kind: 'identifier', text: 'x' },
      arguments: {
        items: [
          {
            kind: 'argument',
            value: { kind: 'literal', literalKind: 'number', text: '1' },
          },
        ],
      },
    });

    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });

  it('下标里出现分号: x[1; 2]', () => {
    const code = 'x[1; 2]';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];
    expectCstSubset(node);

    expect(node).toMatchObject({
      kind: 'subset',
      target: { kind: 'identifier', text: 'x' },
      arguments: {
        items: [
          {
            kind: 'argument',
            value: { kind: 'literal', literalKind: 'number', text: '1' },
          },
          { kind: 'error' },
        ],
      },
    });

    const errorNode = node.arguments.items[1];
    expect(code.slice(errorNode.stOffset, errorNode.enOffset)).toBe('; 2');
    expect(code.slice(node.arguments.stOffset, node.arguments.enOffset)).toBe(code.slice(1));
  });
});
