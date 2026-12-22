/**
 * CstSubset2 节点的行为测试: 只从 R 代码出发.
 *
 * 说明: 作者目前对 R 的 x[[...]] 使用较少, 这里只保留最低限度的测试,
 * 更完整的双层下标语义和边界组合后续需要补充.
 */
import { describe, expect, it } from 'vitest';
import { expectCstSubset2, parse } from './helpers';

describe('双层取子集', () => {
  it('单个双层下标: x[[1]]', () => {
    const code = 'x[[1]]';
    const program = parse(code);

    expect(program.body).toHaveLength(1);
    const node = program.body[0];
    expectCstSubset2(node);

    expect(node).toMatchObject({
      kind: 'subset2',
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
});
