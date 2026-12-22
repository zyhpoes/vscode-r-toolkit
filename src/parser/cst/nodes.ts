/**
 * R 的语法树（CST 层）：只描述"源码怎么写"，不含任何语义判断。
 * 纯类型定义，没有任何逻辑；AST 层（cst 去掉逗号 / 错误节点 / 括号位置）以后再建。
 *
 * 设计依据（都在文档 / 脚本里，可复跑）：
 *   docs/表达式树-决策.md        节点划分、字段、例子
 *   evidence/demo2.R             R 的语法元素清单（R 自己报的）
 *   evidence/demo3.R             运算符优先级与结合性（实测）
 *
 * 三条规矩（照 tree-sitter 的做法）：
 *   1. 不存原文 text —— 要原文时用 stOffset/enOffset 去切源码，省内存也不会和源码不同步
 *      （`CstIdentifier` / `CstLiteral` 是例外：名字和字面量的文本本身就是语义）
 *   2. 括号、分号不是节点，记成父节点的 xxxRange 字段；逗号是节点
 *   3. 解析器永不失败：认不出的片段用 CstError、缺的用 CstMissing，树永远覆盖全文
 */

/**
 * 一段源码的位置区间。
 * 注意：这不是 VS Code 的 `Range`（那个是行 / 列）；这里是**字符偏移**，半开区间 `[stOffset, enOffset)`。
 */
export interface Span {
  /** 起始字符偏移 */
  stOffset: number;
  /** 结束字符偏移（不含，半开区间） */
  enOffset: number;
}

/** 一个运算符：符号本身 + 它在源码里的位置。用于 `$` `@` `+` `%in%` `::` `<-` 等。 */
export interface CstOperator extends Span {
  /** 符号的原文，如 `+` `$` `::` `%in%` `<-` */
  text: string;
}

// ---------------------------------------------------------------- 根与注释

/** 整个文件。不算表达式，不能出现在值的位置。 */
export interface CstProgram extends Span {
  kind: 'program';
  /** 按源码顺序排；`;` 以 CstSemicolon 节点的形式混在里面（CST 不丢细节） */
  body: CstListItem[];
  /** 独占一行的注释（文件头注释也在这里） */
  ownLineComments: CstComment[];
  /** 跟在代码同一行后面的注释 */
  trailingComments: CstComment[];
}

/** 一条注释。不属于任何节点，只靠位置决定它挨着谁。 */
export interface CstComment extends Span {
  kind: 'comment';
  /** 含 `#` 号的原文 */
  text: string;
}

// ---------------------------------------------------------------- 名字与字面量

/** 一个名字：`x`、`.x`、`..1`、`...`、带反引号的 `` `weird name` `` */
export interface CstIdentifier extends Span {
  kind: 'identifier';
  text: string;
}

/** 一个字面量：`42` `"hi"` `TRUE` `NULL` `NA` `Inf` `1i` */
export interface CstLiteral extends Span {
  kind: 'literal';
  literalKind: 'number' | 'string' | 'logical' | 'null' | 'na' | 'complex';
  /** 源码里的原文，如 `42` / `"hi"` / `TRUE`（值本身也是语义，所以存下来） */
  text: string;
}

// ---------------------------------------------------------------- 调用与取子集

/** 实参 / 下标列表：`f( … )`、`x[ … ]`、`x[[ … ]]` 里那一串 */
export interface CstArguments extends Span {
  kind: 'arguments';
  /** 开括号 `(` / `[` / `[[` */
  openSpan: Span;
  /** 参数、逗号、缺失的逗号与错误片段按源码顺序混排（CST 不丢细节） */
  items: (CstArgument | CstComma | CstMissing | CstError)[];
  /** 闭括号 `)` / `]` / `]]` */
  closeSpan: Span;
}

/**
 * 形参列表：`function( … )` / `\( … )` 里那一串。
 * 和 `CstArguments` 形状一样（括号 + 逗号 + 元素），差别只在元素类型：
 * 形参必须是名字、可以有默认值；实参什么都能传、还能空着。
 */
export interface CstParameters extends Span {
  kind: 'parameters';
  /** 开括号 `(` */
  openSpan: Span;
  /** 形参与逗号按源码顺序混排 */
  items: (CstParameter | CstComma)[];
  /** 闭括号 `)` */
  closeSpan: Span;
}

/** `f(a, b = 2)` */
export interface CstCall extends Span {
  kind: 'call';
  // 为什么类型是 CstExpr 而不是 CstIdentifier？因为被调用的不一定是名字
  target: CstExpr;
  arguments: CstArguments;
}

/** 调用 / 取子集里的一个参数。`f(a, )` 是合法的，所以 value 可缺。 */
export interface CstArgument extends Span {
  kind: 'argument';
  /** 具名参数 `b = 2` 里的 `b` */
  name?: CstIdentifier;
  value?: CstExpr;
}

/** `x[1]` */
export interface CstSubset extends Span {
  kind: 'subset';
  target: CstExpr;
  /** 下标列表；空位（`x[1, ]`）用缺 value 的 CstArgument 表示 */
  arguments: CstArguments;
}

/** `x[[1]]` */
export interface CstSubset2 extends Span {
  kind: 'subset2';
  target: CstExpr;
  arguments: CstArguments;
}

/**
 * 取成员：`p$name` / `p@name`。两者形状一样，靠 operator.text 区分。
 * 右值正常情况下是名字；缺失时是 CstMissing，非法时是 CstError。
 */
export interface CstExtract extends Span {
  kind: 'extract';
  lhs: CstExpr;
  operator: CstOperator;
  rhs: CstIdentifier | CstError | CstMissing;
}

// ---------------------------------------------------------------- 运算符与赋值

/** 一元：`-a` `+a` `!a` `~a` `?a`（优先级见 evidence/demo3.R） */
export interface CstUnaryOp extends Span {
  kind: 'unary';
  operator: CstOperator;
  operand: CstExpr;
}

/** 二元：`a + b`、`a %in% b`、`x |> f()`、`a:b`（符号在 operator.text 里） */
export interface CstBinaryOp extends Span {
  kind: 'binary';
  operator: CstOperator;
  lhs: CstExpr;
  rhs: CstExpr;
}

/**
 * 命名空间：`pkg::fn` / `pkg:::fn`。
 * 实测（evidence/demo8.R）：R 的 `::` / `:::` 两侧允许名字或字符串; 不能连用;
 * 左侧是表达式、右侧缺失或非法时是语法错. 本项目当前只支持 identifier.
 * 右侧缺失时用 CstMissing, 非法时用 CstError.
 */
export interface CstNamespace extends Span {
  kind: 'namespace';
  lhs: CstExpr;
  operator: CstOperator;
  rhs: CstExpr;
}

/** 赋值：`x <- 1`、`1 -> x`、`x <<- 1`、`x = 1`（方向看 operator.text） */
export interface CstAssign extends Span {
  kind: 'assign';
  operator: CstOperator;
  lhs: CstExpr;
  rhs: CstExpr;
}

/** `function(x, y = 1) body` 或 `\(x) body`（写法记在 keyword 里） */
export interface CstFunction extends Span {
  kind: 'function';
  keyword: 'function' | '\\';
  parameters: CstParameters;
  body: CstExpr;
}

/** 一个形参：`x` 或 `x = 1` */
export interface CstParameter extends Span {
  kind: 'parameter';
  name: CstIdentifier;
  value?: CstExpr;
}

// ---------------------------------------------------------------- 控制流

/** `if (cond) then else other`（`else if` 就是 alternative 里再放一个 CstIf） */
export interface CstIf extends Span {
  kind: 'if';
  openSpan: Span;
  condition: CstExpr;
  closeSpan: Span;
  consequence: CstExpr;
  /** `else` 关键字本身的位置（R 里 `} else {` 和换行后的 else 语义不同，格式化要用） */
  elseSpan?: Span;
  alternative?: CstExpr;
}

/** `for (i in seq) body`（`in` 不是节点） */
export interface CstFor extends Span {
  kind: 'for';
  openSpan: Span;
  variable: CstIdentifier;
  sequence: CstExpr;
  closeSpan: Span;
  body: CstExpr;
}

/** `while (cond) body` */
export interface CstWhile extends Span {
  kind: 'while';
  openSpan: Span;
  condition: CstExpr;
  closeSpan: Span;
  body: CstExpr;
}

/** `repeat body` */
export interface CstRepeat extends Span {
  kind: 'repeat';
  body: CstExpr;
}

/** `break` / `next` */
export interface CstKeyword extends Span {
  kind: 'keyword';
  keyword: 'break' | 'next';
}

// ---------------------------------------------------------------- 结构

/** `{ a; b }` */
export interface CstBlock extends Span {
  kind: 'block';
  openSpan: Span;
  /** 按源码顺序排；`;` 以 CstSemicolon 节点的形式混在里面 */
  body: CstListItem[];
  closeSpan: Span;
}

/** 括号：`(a)`。CST 里保留（原样还原 / 格式化要用）；转 AST 时去掉，只留里面那个表达式。 */
export interface CstParen extends Span {
  kind: 'paren';
  openSpan: Span;
  expr: CstExpr;
  closeSpan: Span;
}

/** 逗号：`f(a, b)` 里的 `,`。能出现在参数列表里，但不能当值用。 */
export interface CstComma extends Span {
  kind: 'comma';
}

/** 分号：`{ a; b }` 里的 `;`。能出现在语句列表里，但不能当值用。 */
export interface CstSemicolon extends Span {
  kind: 'semicolon';
}

// ---------------------------------------------------------------- 错误恢复（只有 CST 有）

/** 
 * 认不出的片段：范围覆盖被兜住的源码，保证树覆盖全文。
 * 只保留kind字段, 如果后续需要额外的功能再补充。
 */
export interface CstError extends Span {
  kind: 'error';
}

/** 缺了但能推断的东西：`f(a` 缺 `)`、`x <-` 缺右值、`f(a b)` 缺 `,`。 */
export interface CstMissing extends Span {
  kind: 'missing';
  expected: ')' | ']' | '}' | ',' | 'expression' | 'name';
}

// ---------------------------------------------------------------- 联合类型

/**
 * 能当【值】用的节点：`-a` 的 a、`if (a)` 的 a、`1 + b` 的两边，都只可能是这些。
 * 分隔符（`,` `;`）故意不在里面 —— 它们出现在列表里，但不能当值用，
 * 这样才能靠类型挡住 `operand: Semicolon` 这种荒谬组合。
 */
export type CstExpr =
  | CstIdentifier
  | CstLiteral
  | CstCall
  | CstArgument
  | CstSubset
  | CstSubset2
  | CstExtract
  | CstUnaryOp
  | CstBinaryOp
  | CstNamespace
  | CstAssign
  | CstFunction
  | CstParameter
  | CstIf
  | CstFor
  | CstWhile
  | CstRepeat
  | CstKeyword
  | CstBlock
  | CstParen
  | CstError
  | CstMissing;

/** 分隔符：能出现在列表里，但不能当值用。 */
export type CstSeparator = CstComma | CstSemicolon;

/** 语句列表（Program / Block 的 body）里的元素：表达式 + 分隔符，按源码顺序排。 */
export type CstListItem = CstExpr | CstSeparator;
