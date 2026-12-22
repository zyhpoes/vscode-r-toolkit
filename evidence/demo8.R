# =============================================================================
# 20261222 zyh
#
# demo8 —— 命名空间 `::` / `:::` 的语法边界: 名字、字符串、非法左值、非法右值、连用
#
# 疑问（作者想要知道的信息）:
#   1. `::` / `:::` 两侧只能是名字吗, 还是也能写字符串？
#   2. 左边是表达式或常量时怎么报错？
#   3. 右边缺失或非法时怎么报错？
#   4. `::` 能不能连用？
#
# 结论（执行脚本后得到的信息）:
#   · `pkg::fn`、`pkg:::fn`、`pkg::fn()`、`pkg::fn$member` 都合法.
#   · 原以为 `::` / `:::` 两侧只能是名字, 实测两侧都允许字符串常量:
#       `pkg::"fn"`、`"pkg"::fn`、`"pkg"::"fn"` 都能通过 parse().
#     `parse()` 生成的 AST 里它们也仍然是字符串, 不是名字.
#   · 反引号名字合法, 例如 `pkg::`f n``.
#   · 左边是表达式或常量时语法错:
#       `(pkg)::fn`、`foo()::bar`、`a$b::c`、`a@b::c`、`1::fn`.
#   · 右边缺失或非法时语法错:
#       `pkg::`、`pkg::1`、`pkg::TRUE`、`pkg::NULL`、`pkg::if`、`pkg::+b`.
#   · `::` / `:::` 不能连用:
#       `a::b::c`、`pkg::fn::x`、`a::b:::c`.
#
# 方法（不查文档、不凭记忆）:
#   语法层用 parse() 判断; 字符串在 AST 里的类型用 is.name() / is.character() 检查.
#
# 运行命令:
#   Rscript evidence/demo8.R
#
# 环境:
#   见 evidence/README.md 的环境表; 本 demo 只用 base R, 不需要 R6.
#
# 对代码的含义:
#   · 项目决定: 字符串两侧暂不支持, `parseNamespace` 只接受 identifier.
#   · 已定实现: 右值缺失 -> CstMissing, 右值非法 -> CstError; 左值非法、连用仍交给外层兜错.
# =============================================================================

cat("R:", R.version.string, "\n\n")

syntaxOf <- function(code) {
  tryCatch({
    parse(text = code)
    "语法 OK"
  }, error = function(e) paste0("语法错: ", strsplit(conditionMessage(e), "\n")[[1]][1]))
}

cat("=== 1) 合法写法 ===\n\n")
valid <- c(
  "pkg::fn", "pkg:::fn", "pkg::fn()", "pkg::fn$member",
  'pkg::"fn"', "pkg::'fn'", '"pkg"::fn', '"pkg"::"fn"', "pkg::`f n`"
)
for (code in valid) {
  msg <- syntaxOf(code)
  cat(sprintf("  %-14s %s\n", code, msg))
  stopifnot(startsWith(msg, "语法 OK"))
}

cat("\n=== 2) 字符串在 AST 里仍然是字符串 ===\n\n")
for (code in c('pkg::"fn"', '"pkg"::fn', '"pkg"::"fn"')) {
  expr <- parse(text = code)[[1]]
  cat(sprintf("  %-12s lhs: name=%s character=%s; rhs: name=%s character=%s\n",
              code, is.name(expr[[2]]), is.character(expr[[2]]),
              is.name(expr[[3]]), is.character(expr[[3]])))
}
stopifnot(is.character(parse(text = 'pkg::"fn"')[[1]][[3]]))
stopifnot(is.character(parse(text = '"pkg"::fn')[[1]][[2]]))

cat("\n=== 3) 左边是表达式或常量 ===\n\n")
for (code in c("(pkg)::fn", "foo()::bar", "a$b::c", "a@b::c", "1::fn")) {
  msg <- syntaxOf(code)
  cat(sprintf("  %-12s %s\n", code, msg))
  stopifnot(startsWith(msg, "语法错"))
}

cat("\n=== 4) 右边缺失或非法 ===\n\n")
invalidRight <- c(
  "pkg::", "pkg:::",
  "pkg::1", "pkg::1.5",
  "pkg::TRUE", "pkg::FALSE", "pkg::NA", "pkg::Inf", "pkg::NaN", "pkg::NULL",
  "pkg::if", "pkg::for", "pkg::while", "pkg::repeat", "pkg::function", "pkg::else", "pkg::in", "pkg::next", "pkg::break",
  "pkg::+b", "pkg::$b", "pkg::@b",
  "pkg::(b)", "pkg::{b}", "pkg::[b]", "pkg::[[b]]",
  "f(pkg::)", "f(pkg:::)"
)
for (code in invalidRight) {
  msg <- syntaxOf(code)
  cat(sprintf("  %-10s %s\n", code, msg))
  stopifnot(startsWith(msg, "语法错"))
}

cat("\n=== 5) 不能连用 ===\n\n")
for (code in c("a::b::c", "pkg::fn::x", "a::b:::c")) {
  msg <- syntaxOf(code)
  cat(sprintf("  %-12s %s\n", code, msg))
  stopifnot(startsWith(msg, "语法错"))
}
