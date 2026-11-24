/**
 * CST 的基类：游标 + 一个"回到表达式层"的入口。
 *
 * 这里只放【和 R 语法无关】的东西 —— token 数组、当前位置，以及"读一眼当前位置"
 * "把位置换算成字符区间"这几个动作。它不认识 `if`、不认识 `$`，
 * 那些知识在 ParseKeywordCST（关键字）和 ParseCST（表达式）里。
 *
 * 继承链：BaseCST → ParseKeywordCST → ParseCST。
 * 为什么是链而不是并列：`curIndex` 是可变状态，只有一条继承链才能保证
 * 三层看到的是【同一个游标】。如果两个类各 extends 一次 BaseCST，
 * 它们是两个对象、各有各的 curIndex，互相看不见（实测过）。
 *
 * 成员用 protected：只有子类用得到，外部看不到。
 */
import type { Token } from '../tokenizer';
import type { CstExpr, Span } from './nodes';

export abstract class BaseCST {
  /** 待解析的 token（注释已经被剔掉） */
  public readonly tokens: Token[];

  /** 当前读到第几个 token */
  public curIndex = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }
  
  /** 看一眼当前位置（或后面第 offset 个）的 token，**不**推进游标 */
  public peek(offset = 0): Token | undefined {
    return this.tokens[this.curIndex + offset];
  }
  
  /**
   * 把「token 下标区间」换算成节点要的 Span（节点只存字符偏移，不存下标）。
   * 下标越界时兜底成 0：`{}` 空块、`CstMissing` 占位都会传越界下标。
  */
 public spanOf(stIndex: number, enIndex: number): Span {
   return {
     stOffset: this.tokens[stIndex]?.stOffset ?? 0,
     enOffset: this.tokens[enIndex]?.enOffset ?? this.tokens[stIndex]?.stOffset ?? 0,
    };
  }
  
  /**
   * 括号没配对（`f(a` / `(1 + 2`）：把从 stIndex 到文件尾整段兜成一个 error 节点，解析到此结束。
  *
  * 策略是「默认代码是对的」：括号不配对说明用户还没写完或者写错了，
  * 这一块不提供智能，也不去猜它到哪结束 —— 直接放到文件尾。
  */
 public brokenToEnd(stIndex: number): CstExpr {
   const enIndex = Math.max(stIndex, this.tokens.length - 1);
   const indices: number[] = [];
   for (let i = stIndex; i <= enIndex; i++) indices.push(i);
   this.curIndex = this.tokens.length;
   return { kind: 'error', tokens: indices, ...this.spanOf(stIndex, enIndex) };
  }
  
    /** 由子类实现 —— 只有子类知道优先级和分组 */
    public abstract parseExpr(minPrecedence: number): CstExpr | null;
}
