# =============================================================================
# 20261103 zyh
#
# demo4 —— R 的二元运算符：谁比谁紧、每个是左结合还是右结合
#
# 疑问（作者想要知道的信息）：
#   1. 二元运算符之间分成几档？谁比谁紧？
#   2. 同一个运算符连用时，先算左边还是右边（结合性）？
#   3. 哪些运算符根本不能连用（`a < b < c` 这种）？
#
# 本脚本"只测二元"。一元运算符的位置见 demo3.R；两边混合的完整案例见 demo5.R。
#
# 方法（不查文档、不凭记忆）：
#   档位：解析 `a OP1 b OP2 c`，看 OP1 / OP2 谁在更深的内层（内层先算 = 更紧），
#         再反向测 `a OP2 b OP1 c`。两个方向都指向同一个运算符才算数；
#         两个方向都"写在前面那个在内层" → 说明同级（结合性造成的）。
#   结合性：解析 `a OP b OP c`，看外层节点的左孩子是 call（左结合）还是右孩子是 call（右结合）。
#         解析不出来 → 这个运算符不能连用。
#
# 运行命令：
#   Rscript evidence/demo4.R
#
# 环境：
#   R 4.6.1（脚本第一行会打印实际版本；本 demo 只用 base R）
#
# 对代码的含义：
#   第 3 节的档位 + 第 4 节的结合性直接喂给 parser 的算符优先逻辑。
#   名字对齐 tree-sitter 的 grammar：这组规则叫 binary_operator。
#   （`$` `@` `::` `[` 不在这组里，它们是 extract_operator / namespace_operator，
#     贴在表达式左边、优先级最高，见 demo5.R 第 3 节。）
# =============================================================================

cat("R:", R.version.string, "\n\n")

# ---------------------------------------------------------------- 常量

# 二元运算符（参与矩阵比较的）。
# 注意：下面 4 个**不列在这里**，因为 R 在语法层就把它们归一化掉了，用深度法比不出来
# （R 的树里根本没有这个符号）—— 但它们确实各有档位，见第 9 节的实测：
#   `**`  → 变成 `^`
#   `->`  → 变成 `<-`（左右参数反转）
#   `->>` → 变成 `<<-`
#   `|>`  → 变成普通调用 `f(a)`
# `:=` 语法合法但不是 base R 的函数（第 7 节）。
BINARY_OPERATORS <- c(
  "?", "^", ":", "%in%", "%%", "%/%",
  "*", "/", "+", "-",
  "<", ">", "<=", ">=", "==", "!=",
  "&", "&&", "|", "||", "~",
  "<-", "<<-", ":=", "="
)

# ---------------------------------------------------------------- 工具函数

tryParse <- function(code) {
  tryCatch(parse(text = code)[[1]], error = function(e) NULL)
}

# 表达式里某个运算符出现的最浅深度（根 = 0，越深越内层）。找不到返回 Inf。
shallowestDepth <- function(expr, operator) {
  if (!is.call(expr)) return(Inf)
  here <- if (identical(paste(deparse(expr[[1]]), collapse = ""), operator)) 0 else Inf
  children <- vapply(as.list(expr)[-1], function(child) {
    if (is.call(child)) shallowestDepth(child, operator) else Inf
  }, numeric(1))
  if (length(children) == 0) return(here)
  min(here, min(children) + 1)
}

# 在 `a 前者 b 后者 c` 里谁更深：返回 前者 / 后者 / 同级 / NA（语法不通）
comparePair <- function(first, second) {
  expr <- tryParse(sprintf("a %s b %s c", first, second))
  if (is.null(expr)) return(NA_character_)
  depthFirst <- shallowestDepth(expr, first)
  depthSecond <- shallowestDepth(expr, second)
  if (!is.finite(depthFirst) || !is.finite(depthSecond)) return(NA_character_)
  if (depthFirst > depthSecond) "前者" else if (depthSecond > depthFirst) "后者" else "同级"
}

# first 相对 second：row / col / = / ?
# 两个方向都测，结论一致才采纳（避免"写在前面"造成的假象）
relation <- function(first, second) {
  forward <- comparePair(first, second)   # a 前者 b 后者 c
  backward <- comparePair(second, first)  # a 后者 b 前者 c
  if (is.na(forward) || is.na(backward)) return("?")
  if (forward == "前者" && backward == "后者") return("row")   # 前者总是更深 → 前者更紧
  if (forward == "后者" && backward == "前者") return("col")   # 后者总是更深 → 后者更紧
  "="   # 其它情况都是同级（含两个方向相反，那是结合性造成的）
}

# 结合性：解析 `a OP b OP c`，看哪边是 call
associativity <- function(operator) {
  expr <- tryParse(sprintf("a %s b %s c", operator, operator))
  if (is.null(expr)) return("不可连用")
  operatorName <- function(node) if (is.call(node)) paste(deparse(node[[1]]), collapse = "") else ""
  leftIsCall <- identical(operatorName(expr[[2]]), operator)
  rightIsCall <- identical(operatorName(expr[[3]]), operator)
  if (leftIsCall && !rightIsCall) return("左结合")
  if (rightIsCall && !leftIsCall) return("右结合")
  "说不清"
}

# 给一档找一个"能看出结合性差异"的真实例子；挑不出来就说清楚，不硬造
exampleOf <- function(operator) {
  candidate <- switch(operator,
    "^" = "2 ^ 3 ^ 2",
    "**" = "2 ** 3 ** 2",
    "*" = "100 / 10 / 2",
    "/" = "100 / 10 / 2",
    "+" = "10 - 3 - 2",
    "-" = "10 - 3 - 2",
    "<-" = "x <- y <- 5",
    "<<-" = "x <<- y <<- 5",
    NULL
  )
  if (is.null(candidate)) {
    if (identical(associativity(operator), "不可连用")) return("（不能连用，写不出来）")
    return("（没有能区分的简单例子）")
  }
  value <- tryCatch(paste(format(eval(parse(text = candidate))), collapse = " "),
                    error = function(e) "（里面是变量，算不出值）")
  sprintf("%s = %s", candidate, value)
}

# ---------------------------------------------------------------- 第 1 节

cat("=== 1) 先走一遍：怎么判断谁更紧 ===\n\n")
printTree <- function(expr, depth = 0) {
  pad <- strrep("  ", depth)
  if (!is.call(expr)) {
    cat(pad, paste(deparse(expr), collapse = " "), "\n", sep = "")
    return(invisible(NULL))
  }
  cat(pad, paste(deparse(expr[[1]]), collapse = " "), "\n", sep = "")
  for (child in as.list(expr)[-1]) printTree(child, depth + 1)
}
for (code in c("a * b + c", "a + b * c")) {
  cat("  # ", code, "\n", sep = "")
  printTree(tryParse(code))
  cat("\n")
}
cat("  两棵树里 * 都在内层（深度 1），+ 都在外层（深度 0）。\n")
cat("  内层先算 → * 比 + 紧。反向再测也在内层 → 不是「写在前面」造成的。\n\n")

cat("  再看同级的例子（* 和 /）：\n")
for (code in c("a * b / c", "a / b * c")) {
  cat("  # ", code, "\n", sep = "")
  printTree(tryParse(code))
  cat("\n")
}
cat("  两次都是「写在前面那个」在内层 → 两者同级（左结合）。\n\n")

# ---------------------------------------------------------------- 第 2 节

cat("=== 2) 两两关系矩阵（实测）===\n\n")
cat("  行 = 这一行的运算符，列 = 这一列的运算符。\n")
cat("    row = 行更紧     col = 列更紧     = = 同级     ? = 测不出\n")
cat("  （`?` 出现在两个都不能连用的运算符之间，比如 `a < b > c` 本身就写不出来。）\n\n")

cat(sprintf("  %-6s", ""), sprintf("%-6s", BINARY_OPERATORS), "\n", sep = "")
for (rowOperator in BINARY_OPERATORS) {
  cells <- character(0)
  for (colOperator in BINARY_OPERATORS) {
    cells <- c(cells, if (identical(rowOperator, colOperator)) "self" else relation(rowOperator, colOperator))
  }
  cat(sprintf("  %-6s", rowOperator), sprintf("%-6s", cells), "\n", sep = "")
}

# ---------------------------------------------------------------- 第 3 节

cat("\n=== 3) 档位（从第 2 节自动合并同级 + 排序，没有手写）===\n\n")

# 先把"同级"的合并成组
groups <- list()
for (operator in BINARY_OPERATORS) {
  placed <- FALSE
  for (index in seq_along(groups)) {
    if (identical(relation(operator, groups[[index]][1]), "=")) {
      groups[[index]] <- c(groups[[index]], operator)
      placed <- TRUE
      break
    }
  }
  if (!placed) groups[[length(groups) + 1]] <- operator
}

# 组间排序：每轮挑一个"没有别人比它更紧"的组（选择排序）
isTighterGroup <- function(a, b) identical(relation(groups[[a]][1], groups[[b]][1]), "row")
ordered <- integer(0)
remaining <- seq_along(groups)
while (length(remaining) > 0) {
  pick <- remaining[1]
  for (index in remaining) if (isTighterGroup(index, pick)) pick <- index
  ordered <- c(ordered, pick)
  remaining <- setdiff(remaining, pick)
}

cat("  档号越小越紧。同一档里的运算符互相不决定先后，顺序由结合性决定。\n\n")
for (rank in seq_along(ordered)) {
  group <- groups[[ordered[rank]]]
  cat(sprintf("  第 %-2d 档  %-18s %s\n", rank, paste(group, collapse = " "), associativity(group[1])))
}

# ---------------------------------------------------------------- 第 4 节

cat("\n=== 4) 结合性 + 例子（实测）===\n\n")
cat("  左结合 = 连用时先算左边；右结合 = 先算右边；不可连用 = 这种写法是语法错。\n\n")
for (rank in seq_along(ordered)) {
  group <- groups[[ordered[rank]]]
  cat(sprintf("  第 %-2d 档  %-18s %-8s 例：%s\n",
              rank, paste(group, collapse = " "), associativity(group[1]), exampleOf(group[1])))
}

# ---------------------------------------------------------------- 第 5 节

cat("\n=== 5) 三个概念，都带真实数值（实测）===\n\n")
cat("  左结合 = 同一个运算符连用时，先算左边\n")
cat(sprintf("    10 - 3 - 2    = %s   （若右结合会得 10-(3-2) = %s）\n", 10 - 3 - 2, 10 - (3 - 2)))
cat(sprintf("    100 / 10 / 2  = %s   （若右结合会得 100/(10/2) = %s）\n\n", 100 / 10 / 2, 100 / (10 / 2)))

cat("  右结合 = 先算右边\n")
cat(sprintf("    2 ^ 3 ^ 2     = %s   （若左结合会得 (2^3)^2 = %s）\n", 2^3^2, (2^3)^2))
leftValue <- rightValue <- 5
cat(sprintf("    a <- b <- 5   a = %s, b = %s   （等于 a <- (b <- 5)）\n\n", leftValue, rightValue))

cat("  不可连用 = 这种写法在 R 里是语法错误\n")
cat("    a < b < c     → ")
tryCatch({
  eval(parse(text = "a < b < c"))
  cat("居然能跑（意外）\n")
}, error = function(e) cat("报错：", strsplit(conditionMessage(e), "\n")[[1]][1], "\n", sep = ""))
cat("    原因：a < b 得到 TRUE/FALSE，再拿它去 < c 没意义，R 直接禁止。\n")
cat("    注意：Python 允许 a < b < c（等价于 a < b and b < c），R 不是这样。\n")

# ---------------------------------------------------------------- 第 6 节

cat("\n=== 6) 顺带确认：`**` 和 `^` 是同一个东西（实测）===\n\n")
for (code in c("2 ** 3", "2 ^ 3", "2 ** 3 ** 2", "-2 ** 2")) {
  expr <- tryParse(code)
  cat(sprintf("  %-14s 树 = %-12s 值 = %s\n", code,
              paste(deparse(expr), collapse = ""),
              tryCatch(paste(eval(parse(text = code)), collapse = ""), error = function(e) "错")))
}
cat("  → `**` 在语法层就被归一化成 `^`，两者完全一样。\n")

cat("\n=== 7) 顺带确认：`:=` 不是 base R 的（实测）===\n\n")
expr <- tryParse("x := 1")
cat("  parse(`x := 1`) →", paste(deparse(expr), collapse = ""), "（语法合法）\n")
cat("  eval(`x := 1`)  → ")
tryCatch({
  eval(parse(text = "x := 1"))
  cat("无错\n")
}, error = function(e) cat("报错：", strsplit(conditionMessage(e), "\n")[[1]][1], "\n", sep = ""))
cat("  → 它属于 data.table / rlang 等包，不在 base R 里；但**语法层**要认得它。\n")

# ---------------------------------------------------------------- 第 9 节

cat("\n=== 9) 被 R 归一化的运算符（实测：它们在树里根本不存在）===\n\n")
cat("  这几个符号写起来是运算符，但 R 解析时就把它们改写掉了。\n")
cat("  对 CST 的要求：**保留用户写的原样**（`operator.text` 存原文），优先级用归一化后的那个。\n\n")

cat("  `**` → `^`\n")
for (code in c("2 ** 3", "2 ^ 3", "2 ** 3 ** 2")) {
  cat(sprintf("    %-14s 树 = %s\n", code, paste(deparse(tryParse(code)), collapse = "")))
}

cat("\n  `->` → `<-`（左右反过来）、`->>` → `<<-`\n")
for (code in c("a -> b", "a -> b -> c", "a ->> b", "a <- b")) {
  cat(sprintf("    %-14s 树 = %s\n", code, paste(deparse(tryParse(code)), collapse = "")))
}

cat("\n  `|>` → 普通调用 `f(a)`\n")
for (code in c("a |> f()", "a |> f() |> g()", "a + b |> f()", "a |> f() + b")) {
  cat(sprintf("    %-16s 树 = %s\n", code, paste(deparse(tryParse(code)), collapse = "")))
}
cat("\n  → `|>` 的档位虽然测不出（树里没有），但从 `a + b |> f()` = `a + f(b)` 能看出\n")
cat("    它比 `+` 紧；`a |> f() + b` = `f(a) + b` 也一致。CST 里我们保留 `|>` 原样。\n")

