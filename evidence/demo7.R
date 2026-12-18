# =============================================================================
# 20261218 zyh
#
# demo7 —— `$` / `@` 连接符的边界: 混用、字符串右值、反引号名字、非法右值
#
# 疑问（作者想要知道的信息）:
#   1. `a$b@c` 和 `a@b$c` 这种 `$` / `@` 混用的代码语法合法吗？
#   2. `$` / `@` 的右边只能是名字吗, 还是也能写字符串？
#   3. 反引号名字能不能作为右值？
#   4. 右值缺失或非法时, R 是在语法层就报错吗？
#   5. 除了数字和字符串, 还有哪些右值类型会让 R 在语法层报错？
#
# 结论（执行脚本后得到的信息）:
#   · `a$b@c` 与 `a@b$c` 都是合法语法, 且按左结合解析:
#       a$b@c -> (@ ($ a b) c)
#       a@b$c -> ($ (@ a b) c)
#   · 原以为 `$` / `@` 右边只能写名字, 实测 `$` 和 `@` 都允许字符串常量:
#       a$"b" / a@'b' / a@\"b\" 都能通过 parse()
#     `getParseData` 里右值标成 STR_CONST, parse() 生成的 AST 里右值也保留为字符串, 不是名字.
#     这意味着 CST 若想保留用户写的引号, 节点里必须有表示字符串右值的位置.
#   · 反引号名字可以和 `$` / `@` 一起用, 例如 a$`b c`、a@`b c`.
#   · `a$`、`a@` 缺右值, `a$1`、`a@1` 使用数字右值, 都在语法层报错.
#   · 其他非名字右值（字符串除外）也会报错: 数字 a$1.5, 常量 a$TRUE / a$NULL,
#     关键字 a$if, 运算符 a$+b / a$$b, 左括号 a$(b) 等.
#
# 方法（不查文档、不凭记忆）:
#   语法层用 parse() 判断; 结构用递归的括号骨架打印; `getParseData()` 查看 R 原始 token.
#
# 运行命令:
#   Rscript evidence/demo7.R
#
# 环境:
#   见 evidence/README.md 的环境表; 本 demo 只用 base R, 不需要 R6.
#
# 对代码的含义:
#   · `CstExtract.rhs` 现在支持 CstIdentifier / CstMissing / CstError, 但还不支持字符串字面量.
#     如果要忠实表示 `a$"b"` / `a@"b"`, 还需要让 `rhs` 支持字符串字面量节点.
#   · 反引号名字在 tokenizer 里已经是 identifier, 可以直接补测试.
#   · 右值缺失/非法的代码应保留 token 并产出 Error/Missing, 不要静默吞掉.
# =============================================================================

cat("R:", R.version.string, "\n\n")

shape <- function(e) {
  if (is.name(e)) return(as.character(e))
  if (!is.call(e)) return(deparse(e))
  head <- as.character(e[[1]])
  args <- as.list(e)[-1]
  parts <- vapply(args, shape, character(1))
  paste0("(", head, if (length(parts) > 0) paste0(" ", paste(parts, collapse = " ")) else "", ")")
}

syntaxOf <- function(code) {
  tryCatch({
    expr <- parse(text = code)[[1]]
    paste0("语法 OK -> ", shape(expr))
  }, error = function(e) paste0("语法错: ", strsplit(conditionMessage(e), "\n")[[1]][1]))
}

cat("=== 1) `$` 与 `@` 混用 ===\n\n")
for (code in c("a$b@c", "a@b$c")) {
  cat(sprintf("  %-8s %s\n", code, syntaxOf(code)))
}
stopifnot(identical(shape(parse(text = "a$b@c")[[1]]), "(@ ($ a b) c)"))
stopifnot(identical(shape(parse(text = "a@b$c")[[1]]), "($ (@ a b) c)"))

cat("\n=== 2) 字符串右值 ===\n\n")
for (code in c('a$"b"', "a@'b'", 'a@"b"')) {
  cat(sprintf("  %-8s %s\n", code, syntaxOf(code)))
}
stopifnot(identical(shape(parse(text = 'a$"b"')[[1]]), '($ a "b")'))
stopifnot(identical(shape(parse(text = "a@'b'")[[1]]), '(@ a "b")'))
rhs <- parse(text = 'a$"b"')[[1]][[3]]
stopifnot(!is.name(rhs), is.character(rhs))
cat("\n  右值在 getParseData 里是 STR_CONST, 在 AST 里也仍然是字符串:\n\n")
print(getParseData(parse(text = 'a$"b"', keep.source = TRUE)))

cat("\n=== 3) 反引号名字 ===\n\n")
for (code in c("a$`b c`", "a@`b c`")) {
  msg <- syntaxOf(code)
  cat(sprintf("  %-10s %s\n", code, msg))
  stopifnot(startsWith(msg, "语法 OK"))
}

cat("\n=== 4) 右值缺失或非法 ===\n\n")
for (code in c("a$", "a@", "a$1", "a@1")) {
  msg <- syntaxOf(code)
  cat(sprintf("  %-6s %s\n", code, msg))
  stopifnot(startsWith(msg, "语法错"))
}

cat("\n=== 5) 其他非法右值类型 ===\n\n")
otherInvalid <- c(
  "a$1.5",
  "a$TRUE", "a$FALSE", "a$NA", "a$Inf", "a$NaN", "a$NULL",
  "a$if", "a$for", "a$while", "a$repeat", "a$function", "a$else", "a$in", "a$next", "a$break",
  "a$+b", "a$$b", "a$@b", "a$::b",
  "a$(b)", "a${b}", "a$[b]", "a$[[b]]"
)
for (code in otherInvalid) {
  msg <- syntaxOf(code)
  cat(sprintf("  %-8s %s\n", code, msg))
  stopifnot(startsWith(msg, "语法错"))
}
