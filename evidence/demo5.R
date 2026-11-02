# =============================================================================
# 20261103 zyh
#
# demo5 —— 一元、二元、后缀（$ @ :: [）混在一起时，谁先结合
#
# 疑问（作者想要知道的信息）：
#   1. 每个一元运算符相对每一个二元运算符，谁更紧？（一元自己的档位）
#   2. `$` `@` `::` `[` 这些贴右边的，和一元谁更紧？
#   3. 一行代码里同时有一元、二元、后缀时，R 到底怎么结合？
#   4. 能不能用 demo3.R + demo4.R 的结论"预测"出结果？
#
# 三个脚本的分工（本文件是"交叉地带"，所以两边的东西都会出现）：
#   demo3.R = 只写一元本身（有哪些、能否连用、实际用途）
#   demo4.R = 只写二元之间（档位、结合性）
#   demo5.R = 本文件：一元 × 二元、一元 × 后缀、三者混合的真实案例
#
# 方法（不查文档、不凭记忆）：
#   判"一元 vs 二元谁先"时，解析 `u a OP b`，然后看【左孩子是 call 还是叶子】：
#     外层是二元 OP，左孩子是 `u a`（call） → 一元先结合 → 记「一元」
#     外层是二元 OP，左孩子是 `a`（叶子）   → 二元先结合 → 记「二元」
#     外层是一元 u（它包住整个式子）        → 二元先结合 → 记「二元」
#   为什么不能只看"外层运算符名"：`-a - b` 里有两个 `-`（一元一个、二元一个），
#   只看名字会把它当同一个符号，方向会读反（这个坑我踩过，所以写进注释）。
#
# 运行命令：
#   Rscript evidence/demo5.R
#
# 环境：
#   R 4.6.1（脚本第一行会打印实际版本；本 demo 只用 base R）
#
# 对代码的含义：
#   第 2 节的档位表 + 第 7 节的期望骨架表，就是 parser 的验收标准。
#   表格全部由实测推出，没有手写结论。
# =============================================================================

cat("R:", R.version.string, "\n\n")

# ---------------------------------------------------------------- 常量

# 一元运算符（都是前缀）。`?` 在 R 里是查帮助，也是一元。
UNARY_OPERATORS <- c("-", "+", "!", "~", "?")

# 二元运算符（全部）。列在这里的都能写在 `a OP b` 中间。
#
# 为什么这里比 demo4.R 的列表多出 `**` `->` `->>` `|>` 四个：
#   本脚本判"谁先结合"只看"外层是谁 / 左孩子是不是 call"，不依赖在树里找到那个符号名，
#   所以即使 R 把它们归一化掉了（`**`→`^`、`->`→`<-`、`|>`→`f(a)`），也照样测得出。
#   demo4.R 的判法要按符号名在树里找深度，归一化后就找不到了，所以那边把它们移出矩阵，
#   改在第 9 节用"看树"的方式单独说明。
BINARY_OPERATORS <- c(
  "?", "**", "^", ":", "%in%", "%%", "%/%", "|>",
  "*", "/", "+", "-",
  "<", ">", "<=", ">=", "==", "!=",
  "&", "&&", "|", "||", "~",
  "<-", "<<-", ":=", "=", "->", "->>"
)

# ---------------------------------------------------------------- 工具函数

tryParse <- function(code) {
  tryCatch(parse(text = code)[[1]], error = function(e) NULL)
}

outerOperator <- function(expr) {
  if (!is.call(expr)) return(NULL)
  paste(deparse(expr[[1]]), collapse = "")
}

# 缩进打印树。R 的 call 里可能有"空参数"（`x[1, ]`），R_MissingArg 是毒性值，
# 一旦赋给变量之后任何操作都报 "argument is missing"，所以只能在传参那一刻用 tryCatch 兜。
printTree <- function(expr, depth = 0) {
  pad <- strrep("  ", depth)
  if (!is.call(expr)) {
    cat(pad, paste(deparse(expr), collapse = " "), "\n", sep = "")
    return(invisible(NULL))
  }
  cat(pad, paste(deparse(expr[[1]]), collapse = " "), "\n", sep = "")
  children <- as.list(expr)[-1]
  for (index in seq_along(children)) {
    tryCatch(
      printTree(children[[index]], depth + 1),
      error = function(e) cat(pad, "  （空参数）\n", sep = "")
    )
  }
}

# 把树压成骨架字符串（和 scripts/cst-check.mjs、单测里的 sexp 规则一致）
# 字面量统一写 NUM，括号不体现，空参数跳过。
sexp <- function(expr) {
  if (!is.call(expr)) {
    if (is.name(expr)) return(as.character(expr))
    return("NUM")
  }
  head <- paste(deparse(expr[[1]]), collapse = "")
  if (head == "(") return(sexp(expr[[2]]))
  children <- as.list(expr)[-1]
  if (length(children) == 0) return(paste0("(", head, ")"))
  parts <- vapply(seq_along(children), function(index) {
    tryCatch(sexp(children[[index]]), error = function(e) "")
  }, character(1))
  parts <- parts[nzchar(parts)]
  if (length(parts) == 0) return(paste0("(", head, ")"))
  paste0("(", head, " ", paste(parts, collapse = " "), ")")
}

# 解析 `u a OP b`，判断谁先结合：返回 "一" / "二" / "？"
whoBindsFirst <- function(unary, binary) {
  expr <- tryParse(sprintf("%sa %s b", unary, binary))
  if (is.null(expr)) return("？")

  outer <- outerOperator(expr)
  leftIsCall <- is.call(expr[[2]])
  leftOperator <- if (leftIsCall) outerOperator(expr[[2]]) else NA_character_

  if (identical(outer, binary)) {
    if (leftIsCall && identical(leftOperator, unary)) return("一")
    return("二")
  }
  if (identical(outer, unary)) return("二")
  "？"
}

# ---------------------------------------------------------------- 第 1 节

cat("=== 1) 一元 × 二元 全矩阵（实测）===\n\n")
cat("  行 = 二元运算符（写在中间的），列 = 一元运算符（写在前面）。\n")
cat("  单元格：\n")
cat("    一 = 一元先结合（`u a OP b` 读成 `(u a) OP b`）\n")
cat("    二 = 二元先结合（`u a OP b` 读成 `u (a OP b)`）\n")
cat("    ？= 语法不通（这个组合写不出来）\n")
cat("  用单字而不是「一元 / 二元」，是因为 R 的 sprintf 按字节算宽度，中文字对不齐。\n\n")

matrix2d <- list()
for (binary in BINARY_OPERATORS) {
  row <- character(0)
  for (unary in UNARY_OPERATORS) row <- c(row, whoBindsFirst(unary, binary))
  matrix2d[[binary]] <- row
}

cat(sprintf("  %-8s", "二\\一"), sprintf("%-4s", UNARY_OPERATORS), "\n", sep = "")
for (binary in BINARY_OPERATORS) {
  cat(sprintf("  %-8s", binary), sprintf("%-4s", matrix2d[[binary]]), "\n", sep = "")
}

# ---------------------------------------------------------------- 第 2 节

cat("\n=== 2) 归纳：每个一元运算符的档位（全部由第 1 节推出）===\n\n")
cat("  对每个一元运算符：\n")
cat("    · 它比哪些二元运算符【紧】→ 写 `u a OP b` 时先算 `u a`\n")
cat("    · 它比哪些二元运算符【松】→ 写 `u a OP b` 时先算 `a OP b`\n\n")
for (unary in UNARY_OPERATORS) {
  column <- vapply(BINARY_OPERATORS, function(binary) matrix2d[[binary]][match(unary, UNARY_OPERATORS)], character(1))
  tighter <- BINARY_OPERATORS[column == "一"]
  looser <- BINARY_OPERATORS[column == "二"]
  unknown <- BINARY_OPERATORS[column == "？"]
  cat(sprintf("  一元 %s\n", unary))
  cat(sprintf("    它更紧（它先算）  ：%s\n", if (length(tighter)) paste(tighter, collapse = " ") else "（无）"))
  cat(sprintf("    二元更紧（它后算）：%s\n", if (length(looser)) paste(looser, collapse = " ") else "（无）"))
  if (length(unknown)) cat(sprintf("    语法不通          ：%s\n", paste(unknown, collapse = " ")))
  cat("\n")
}

# ---------------------------------------------------------------- 第 3 节

cat("=== 3) `$` `@` `::` `[` 这些贴右边的，和一元谁更紧（实测）===\n\n")
cat("  做法：解析 `<一元>x<后缀>`，看外层是一元还是后缀。\n\n")
for (code in c("-x$y", "-x$@y", "-x[1]", "-x[[1]]", "!a$b", "~a$b", "?a$b", "-pkg::fn", "-pkg:::fn")) {
  expr <- tryParse(code)
  if (is.null(expr)) {
    cat(sprintf("  %-12s → 语法不通\n", code))
    next
  }
  inner <- if (is.call(expr[[2]])) outerOperator(expr[[2]]) else "（叶子）"
  cat(sprintf("  %-12s → 外层 %-4s 里层 %-3s → 后缀更紧\n", code, outerOperator(expr), inner))
}

# ---------------------------------------------------------------- 第 4 节

cat("\n=== 4) `^` 的右边可以直接是一元（实测）===\n\n")
for (code in c("2^-2", "2^+2", "2^!TRUE", "2^!!TRUE", "2^-!TRUE")) {
  expr <- tryParse(code)
  if (is.null(expr)) {
    cat(sprintf("  %-12s → 语法不通\n", code))
    next
  }
  right <- if (is.call(expr[[3]])) outerOperator(expr[[3]]) else "（叶子）"
  cat(sprintf("  %-12s → 外层 %s，右边是 %s\n", code, outerOperator(expr), right))
}

# ---------------------------------------------------------------- 第 5 节

cat("\n=== 5) 混合的真实案例（树 + 骨架 + 值）===\n\n")

showCase <- function(code, description) {
  expr <- tryParse(code)
  cat(sprintf("  【%s】 %s\n", description, code))
  if (is.null(expr)) {
    cat("    语法不通\n\n")
    return(invisible(NULL))
  }
  cat("    树：\n")
  printTree(expr, 3)
  cat(sprintf("    骨架：%s\n", sexp(expr)))
  cat(sprintf("    值：%s\n\n",
              tryCatch(paste(format(eval(parse(text = code))), collapse = " "),
                       error = function(e) "（算不出值：里面有变量）")))
}

myList <- list(flag = TRUE, value = -7)
myMatrix <- matrix(1:6, 2)
a <- 5
b <- 3

cat("  —— 后缀 + 一元 ——\n")
showCase("-myList$value", "先 $，再一元 -")
showCase("!myList$flag", "先 $，再一元 !")
showCase("-myMatrix[1, ]", "先 [，再一元 -")

cat("  —— 一元 + 二元 ——\n")
showCase("-a + b", "一元 - 比 + 紧 → 先算 -a")
showCase("-a ^ b", "^ 比一元 - 紧 → 先算 a^b")
showCase("!a > b", "比较比 ! 紧 → 先算 a > b")
showCase("!a & TRUE", "一元 ! 比 & 紧 → 先算 !a")
showCase("~a + b", "~ 比 + 松 → 先算 a + b")
showCase("-a * b", "一元 - 比 * 紧")
showCase("2^-a", "^ 的右边允许一元")

cat("  —— 三者全混 ——\n")
showCase("-myList$value + 1", "先 $，再一元 -，最后 +")
showCase("!myList$flag & TRUE", "先 $，再 !，最后 &")
showCase("-myMatrix[1, 1] ^ 2", "先 [，再 ^，最后一元 -")
showCase("a <- -b + 1", "赋值右边先算 -b + 1")

# ---------------------------------------------------------------- 第 6 节

cat("=== 6) 交叉验证：用第 2 节的结论预测，再和实测对 ===\n\n")

predictions <- list(
  list(code = "-a * b",  expect = "(* (- a) b)",     why = "一元 - 比 * 紧"),
  list(code = "-a ^ b",  expect = "(- (^ a b))",     why = "^ 比一元 - 紧"),
  list(code = "!a & b",  expect = "(& (! a) b)",     why = "! 比 & 紧"),
  list(code = "!a + b",  expect = "(! (+ a b))",     why = "+ 比 ! 紧"),
  list(code = "~a + b",  expect = "(~ (+ a b))",     why = "+ 比 ~ 紧"),
  list(code = "-a : b",  expect = "(: (- a) b)",     why = "一元 - 比 : 紧"),
  list(code = "-2^2",    expect = "(- (^ NUM NUM))", why = "^ 比一元 - 紧"),
  list(code = "2^-2",    expect = "(^ NUM (- NUM))", why = "^ 右边允许一元"),
  list(code = "a <- -b", expect = "(<- a (- b))",    why = "<- 最松，右边是一元"),
  list(code = "-x$y",    expect = "(- ($ x y))",     why = "$ 比一元紧")
)

failed <- 0
for (item in predictions) {
  actual <- sexp(tryParse(item$code))
  ok <- identical(actual, item$expect)
  if (!ok) failed <- failed + 1
  cat(sprintf("  %s %-12s 期望 %-18s 实测 %-18s  （%s）\n",
              if (ok) "✓" else "✗", item$code, item$expect, actual, item$why))
}
cat(sprintf("\n  通过 %d / %d%s\n\n", length(predictions) - failed, length(predictions),
            if (failed > 0) sprintf("，失败 %d 条 → 说明规则有漏", failed) else "，预测全部成立"))

# ---------------------------------------------------------------- 第 7 节

cat("=== 7) 给 parser 的期望表（可直接抄进单测）===\n\n")
cat("  左边是 R 代码，右边是 parseCst 应该产出的骨架（和 cst-check 的规则一致）。\n\n")
for (item in predictions) {
  cat(sprintf("  %-14s → %s\n", item$code, item$expect))
}
cat("\n  后缀相关的也要成立：\n")
for (code in c("-x$y", "!p$flag", "-m[1, ]", "x[1] + 1", "pkg::fn", "-pkg::fn")) {
  cat(sprintf("  %-14s → %s\n", code, sexp(tryParse(code))))
}

# ---------------------------------------------------------------- 第 8 节

cat("\n=== 8) 一个提醒：有时候值分不出对错，必须看树 ===\n\n")
cat("  `-a * b` 和 `-(a * b)` 的值一样（都是 -15），光看值分不出 parser 有没有算错；\n")
cat("  但两条的树不同（第二条多一层括号）。所以验收一律看骨架，不看值。\n\n")
left <- 5
right <- 3
cat(sprintf("  -a * b        值 = %s\n", -left * right))
cat(sprintf("  -(a * b)      值 = %s   ← 和上面相同！\n", -(left * right)))
cat(sprintf("  parse(`-a * b`)     树 = %-14s 骨架 = %s\n",
            paste(deparse(tryParse("-a * b")), collapse = ""), sexp(tryParse("-a * b"))))
cat(sprintf("  parse(`-(a * b)`)   树 = %-14s 骨架 = %s\n",
            paste(deparse(tryParse("-(a * b)")), collapse = ""), sexp(tryParse("-(a * b)"))))
cat("\n  注意 `-a - b` 和 `-(a - b)` 的值其实不同（-8 vs -2），别把它们当例子。\n")
