# =============================================================================
# 20261103 zyh
#
# demo3 —— R 的一元运算符（unary）：有哪些、怎么连用、实际拿来干什么
#
# 疑问（作者想要知道的信息）：
#   1. R 里哪些符号能当一元运算符？（一共几个）
#   2. 一元运算符能不能连用（`--a` / `!!a` / `!-a`）？连用时谁在外面？
#   3. 每一元在真实 R 代码里用来干什么？（这一节最有实用价值）
#
# 方法（不查文档、不凭记忆）：
#   每条都真跑：能算值的打印值，能解析的打印树。不引用任何"我记得"的说法。
#
# 运行命令：
#   Rscript evidence/demo3.R
#
# 环境：
#   R 4.6.1（脚本第一行会打印实际版本；本 demo 只用 base R）
#
# 对代码的含义：
#   ① parser 必须认识这 5 个前缀运算符（token 层已有 `keyword` / `operator`，见 tokenizer.ts）
#   ② 一元可以连用，且是右结合（`-!a` = `-(!a)`），所以 parseAtom 遇到一元要递归处理
#   ③ 补全可以用第 3 节的知识：`!` 后面该给"逻辑类"函数
# =============================================================================

cat("R:", R.version.string, "\n\n")

# ---------------------------------------------------------------- 工具函数

UNARY_OPERATORS <- c("-", "+", "!", "~", "?")

tryParse <- function(code) {
  tryCatch(parse(text = code)[[1]], error = function(e) NULL)
}

# 取表达式最外层的运算符名；不是 call 就返回 NULL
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

# 跑一段代码，打印值（算不出来就说算不出来，不猜）
showValue <- function(code) {
  cat(sprintf("    %-22s → %s\n", code,
              tryCatch({
                value <- eval(parse(text = code))
                paste0(paste(format(value), collapse = " "), "   (", paste(class(value), collapse = "/"), ")")
              }, error = function(e) paste0("报错：", strsplit(conditionMessage(e), "\n")[[1]][1]))))
}

# ---------------------------------------------------------------- 第 1 节

cat("=== 1) 哪些符号能当一元运算符（实测）===\n\n")
cat("  做法：解析 `<符号>a`，看它被当成运算符（而不是名字或语法错）。\n\n")
for (symbol in UNARY_OPERATORS) {
  expr <- tryParse(paste0(symbol, "a"))
  if (is.null(expr)) {
    cat(sprintf("  %-2s + a  → 语法不通\n", symbol))
  } else {
    cat(sprintf("  %-2s + a  → (%s a)，子节点 %d 个\n", symbol, outerOperator(expr), length(as.list(expr)) - 1))
  }
}
cat("\n  → 5 个都是一元运算符，且都只吃一个操作数（子节点 1 个）。\n")

cat("\n  再确认它们确实是「前缀」：写在操作数【前面】才是一元。\n")
cat("    `-a`  → ", paste(deparse(tryParse("-a")), collapse = ""), "  （一元）\n")
cat("    `a - b` 里的 - 是二元（两个操作数），那是 demo4.R 的范围。\n")

# ---------------------------------------------------------------- 第 2 节

cat("\n=== 2) 一元能不能连用（实测）===\n\n")
cat("  做法：直接看树，谁在外面谁后算。\n\n")
for (code in c("--a", "++a", "!!a", "~~a", "?!a", "-!a", "!-a", "-+-a")) {
  expr <- tryParse(code)
  if (is.null(expr)) {
    cat(sprintf("  %-6s → 语法不通\n", code))
    next
  }
  inner <- if (is.call(expr[[2]])) outerOperator(expr[[2]]) else "（叶子）"
  cat(sprintf("  %-6s → 外层 %-2s 内层 %-4s → 右结合（先算内层）\n", code, outerOperator(expr), inner))
}
cat("\n  → 全部合法，且一律右结合：`-!a` 就是 `-(!a)`。\n")
cat("  → 对 parser 的意义：parseAtom 遇到一元后，操作数要继续按「一元」递归解析。\n")

# ---------------------------------------------------------------- 第 3 节

cat("\n=== 3) 每个一元在真实代码里用来干什么（实测）===\n\n")

cat("  【-】取负，以及 R 特有的「负数下标 = 删除」\n")
dataFrame <- data.frame(a = 1:3, b = 4:6, c = 7:9)
cat(sprintf("    df[-1]          → 列：%s   （删掉第 1 列）\n", paste(names(dataFrame[-1]), collapse = ", ")))
cat(sprintf("    df[, -1]        → 列：%s\n", paste(names(dataFrame[, -1]), collapse = ", ")))
cat(sprintf("    (1:5)[-c(1,3)]  → %s   （删掉第 1、3 个）\n", paste((1:5)[-c(1, 3)], collapse = " ")))
cat(sprintf("    head(df, -1)    → %d 行   （负数还表示「除最后 N 个」）\n", nrow(head(dataFrame, -1))))
showValue("-3")
cat("    ⚠️ 注意和 Python 相反：Python 的 x[-1] 是「取最后一个」，R 是「删掉第 1 个」。\n\n")

cat("  【!】逻辑取反\n")
values <- c(1, NA, 3)
cat(sprintf("    !is.na(c(1,NA,3)) → %s\n", paste(!is.na(values), collapse = " ")))
cat(sprintf("    x[!is.na(x)]      → %s   （过滤缺失值，极常见）\n", paste(values[!is.na(values)], collapse = " ")))
cat(sprintf("    !(x %%in%% c(1))     → %s\n", paste(!(values %in% c(1)), collapse = " ")))
cat(sprintf("    !x %%in%% c(1)        → %s   （和上面一样：%%in%% 比 ! 紧，省一层括号）\n",
            paste(!values %in% c(1), collapse = " ")))
showValue("!TRUE")
cat("\n")

cat("  【~】公式（formula）：一元写法只有右边\n")
formulaOneSided <- ~ x + y
cat(sprintf("    class(~ x + y)  → %s\n", paste(class(formulaOneSided), collapse = "/")))
cat(sprintf("    length(~ x + y) → %s   （只有右边，没有左边）\n", length(formulaOneSided)))
cat("    典型用途：aggregate / plot / oneway.test 里的 `y ~ x`——但那是【二元】~，见 demo4.R。\n")
cat("    一元 ~ 常见于「只给右边」的场合，比如 plot(~ x + y)。\n\n")

cat("  【?】查帮助，只在交互式会话里有意义\n")
for (code in c("?mean", "??regression")) {
  expr <- tryParse(code)
  cat(sprintf("    %-14s 树 = %s\n", code,
              if (is.null(expr)) "语法不通" else paste(deparse(expr), collapse = "")))
}
cat("    → `??x` 其实是 `?`(`?x`)，两层一元嵌套。脚本里几乎不写，但 parser 要认。\n\n")

cat("  【+】几乎没用：保持数学习惯写法，不能把字符串转成数值\n")
for (code in c("+1", "+1L", "+TRUE", "+(1:3)", "+NULL")) showValue(code)
cat("\n    字符串不行（下面这条会报错），要转数值请用 as.numeric：\n")
showValue('+"3.5"')
showValue('as.numeric("3.5")')

# ---------------------------------------------------------------- 第 4 节

cat("\n=== 4) 一元表达式能出现在哪些位置（实测）===\n\n")
cat("  做法：把一元表达式放到常见位置，看 R 认不认。\n\n")
for (code in c("-a", "x <- -a", "f(-a)", "f(x = -a)", "list(-a, !TRUE)", "if (-1) 1", "(-a)$b")) {
  expr <- tryParse(code)
  cat(sprintf("  %-18s → %s\n", code,
              if (is.null(expr)) "语法不通" else paste(deparse(expr), collapse = "")))
}
cat("\n  → 一元表达式就是普通表达式，赋值右边 / 参数 / 下标 / if 条件里都能用。\n")

# ---------------------------------------------------------------- 第 5 节

cat("\n=== 5) 结论 ===\n\n")
cat("  ① R 的一元运算符共 5 个：- + ! ~ ?，全是前缀、都只吃一个操作数。\n")
cat("  ② 可以随意连用，右结合（`-!a` = `-(!a)`）。\n")
cat("  ③ 最常用的是 -（负数下标删除）和 !（逻辑取反）；+ 基本没用；? 只用于交互式。\n")
cat("  ④ 一元表达式可以出现在任何普通表达式的位置。\n\n")
cat("  一元各自的【优先级】（和二元比谁更紧）需要二元运算符配合才能测，见 demo5.R。\n")
cat("  二元自身的档位与结合性见 demo4.R。\n")
