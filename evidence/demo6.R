# =============================================================================
# 20261102 zyh
#
# demo6 —— 逗号 `,` 和分号 `;` 在哪些写法下会报错（写 CST 时要如实记录哪些信息）
#
# 疑问（作者想要知道的信息）：
#   1. 分号在哪些位置合法、哪些位置报错？顶层和 `{}` 块内规则一样吗？
#   2. 多余的逗号（`list(1, 2, )`）到底是语法错还是运行错？
#   3. `list(1, , 2)` 这种"中间空一个参数"的写法，R 怎么判？
#   4. 既然有些写法会报错，我们的 CST 要不要专门记录 `,` 和 `;`？
#
# 结论（执行脚本后得到的信息）：
#   · 分号：顶层**不许连续、不许开头**（`a;;b` / `;a` 都是语法错）；
#           `{}` 块内**全都可以**（`{ ; }` / `{ a;;b }` / `{ ; ; }` 都合法）。
#           块内"两个表达式之间没有任何分隔符"才是错（`{ a b }` → unexpected symbol）。
#   · 逗号本身：**多余的逗号不是语法错**；`list(1, 2, )` / `list(1, , 2)` / `list(, )` 都能 parse。
#           但**参数之间缺少逗号是语法错**：`f(a b)` / `f(a=1 b=2)` / `f(a, b c)` 都报 `unexpected symbol`。
#           **铁律：语法正确的调用里，N 个逗号 = N+1 个参数。** 尾逗号不是"多一个符号"，是"多一个空参数"。
#           运行层会报两类**条件完全不同**的错：
#             ① `unused argument`     ← 参数个数**超过**形参个数（`f2(1, 2, )` 是 3 个参数，f2 只要 2 个）
#             ② `argument N is empty` ← 个数不超，但第 N 个是空的，函数自己不接受（`list` / `c` / `sum`）
#           反例：`f3 <- function(x, y) if (missing(y)) …` 里 `f3(1, )` **不报错**，
#           因为它是"2 个参数、第 2 个空着"，函数用 `missing(y)` 接住了 —— 和 `f3(1)` 效果完全相同。
#           `x[1, ]`（下标空位）也合法。
#   · 所以 CST **不能对多余的 `,` 报语法错**（R 自己也不报），只需如实记录"第 N 个参数是空的"；
#           但缺少逗号是语法错误，诊断层应能识别。
#
# 方法（不查文档、不凭记忆）：
#   每条都真跑：语法层用 parse() 看能不能过，运行层用 tryCatch 打印 R 的原始错误消息。
#
# 运行命令：
#   Rscript evidence/demo6.R
#
# 环境：
#   R 4.6.1（脚本第一行会打印实际版本；本 demo 只用 base R，不需要 R6）
#
# 对代码的含义（这条最重要）：
#   我们的 CST 需要能表达下面每一行的"事实"，好让诊断层将来能报同样的错：
#     ① 第 N 个参数是空的        → CstArgument { value: undefined }（已实现）
#     ② 逗号在哪个位置          → CstComma 节点（已实现，混在 arguments 里）
#     ③ 分号在哪个位置          → CstSemicolon 节点（已实现，混在 body 里）
#     ④ 顶层出现了不该有的分号   → 现在靠 parseAtom 兜成 CstError（**偶然**，做错误恢复时要重写）
#     ⑤ 块内两个表达式之间有没有换行/分号
#        → ⚠️ 现在拿不到：tokenizer 丢掉了换行，所以 `{ a\nb }` 和 `{ a b }` 区分不了。
#          做 `{}` 块解析时必须先把换行信息补上（给 parseCst 传源码，或让 tokenizer 保留换行）。
#     ⑥ 两个参数之间缺逗号
#        → R 语法错；CST 现在在两个参数之间插零宽 `CstMissing { expected: ',' }`
# =============================================================================

cat("R:", R.version.string, "\n\n")

# 语法层：只 parse，不运行
syntaxOf <- function(code) {
  tryCatch({
    parse(text = code)
    "语法 OK"
  }, error = function(e) paste0("语法错: ", strsplit(conditionMessage(e), "\n")[[1]][1]))
}

# 运行层：真的跑，打印 R 的原始错误消息
evalOf <- function(expr) {
  tryCatch({
    v <- eval(expr)
    paste0("无错，结果=", paste(utils::head(as.character(v), 5), collapse = " "))
  }, error = function(e) paste0("运行错: ", strsplit(conditionMessage(e), "\n")[[1]][1]))
}

cat("=== 1) 分号在顶层（program 层）===\n\n")
for (code in c("a; b", "a;", "a;;b", ";a", ";;", "a ; ; b")) {
  cat(sprintf("  %-10s %s\n", code, syntaxOf(code)))
}

cat("\n=== 2) 分号在 {} 块内 ===\n\n")
for (code in c("{ ; }", "{ a;;b }", "{ a; }", "{ ; ; }", "{ a b }")) {
  cat(sprintf("  %-12s %s\n", code, syntaxOf(code)))
}
cat("\n  注意 { a b }：块内两个表达式之间**必须有**换行或分号，否则报 unexpected symbol。\n")

cat("\n=== 3) 逗号在语法层 ===\n\n")
for (code in c("list(1, 2)", "list(1, 2, )", "list(1, , 2)", "list(, )", "list(1,,)",
               "x[1, ]", "x[1, , ]", "f(,)", "f()")) {
  cat(sprintf("  %-16s %s\n", code, syntaxOf(code)))
}
cat("\n  → 全部语法通过。所以「多余逗号」**不是语法错误**，CST 层不该报。\n")

cat("\n=== 3b) 参数之间缺少逗号 ===\n\n")
for (code in c("f(a b)", "f(a=1 b=2)", "f(a, b c)", "f(a b=2)", "f(a=1 b)")) {
  cat(sprintf("  %-16s %s\n", code, syntaxOf(code)))
}
cat("\n  → 缺少逗号是语法错。逗号本身可以多余/连续，但两个参数之间必须有逗号。\n")

cat("\n=== 4a) 先数清楚：N 个逗号 = N+1 个参数 ===\n\n")
for (code in c("f2(1, 2)", "f2(1, 2, )", "f3(1)", "f3(1, )", "list(1, 2)", "list(1, 2, )")) {
  e <- parse(text = code)[[1]]
  n <- length(as.list(e)[-1])
  cat(sprintf("  %-16s → %d 个逗号，%d 个参数\n", code, n - 1, n))
}
cat("\n  → 关键：「尾逗号」不是「多一个符号」，而是「多一个空参数」。\n")
cat("  → f2(1, 2, ) 是 3 个参数；f3(1, ) 只有 2 个参数。两者不是一回事。\n")

cat("\n=== 4b) 两种不同的错，条件不一样 ===\n\n")
f2 <- function(x, y) x + y                                          # 2 个形参
f3 <- function(x, y) if (missing(y)) "y 缺了" else paste("y =", y)   # 自己处理缺参
mat <- matrix(1:4, 2)                                                # 给 x[1, ] 用
arr <- array(1:8, c(2, 2, 2))                                        # 给 x[1, , ] 用

cat("  形参个数：f2 =", length(formals(f2)), "，f3 =", length(formals(f3)), "\n\n")
cases <- list(
  "f2(1, 2)"     = quote(f2(1, 2)),       # 2 参数 = 2 形参 → 正好
  "f2(1, 2, )"   = quote(f2(1, 2, )),     # 3 参数 > 2 形参 → unused argument
  "f3(1)"        = quote(f3(1)),          # 1 参数，第 2 个缺
  "f3(1, )"      = quote(f3(1, )),        # 2 参数，第 2 个空着 → 和 f3(1) 一样
  "f3(1, 2)"     = quote(f3(1, 2)),       # 2 参数都有值
  "list(1, 2)"   = quote(list(1, 2)),
  "list(1, 2, )" = quote(list(1, 2, )),   # 个数不超（list 收 ... ），但它嫌第 3 个空
  "list(1, , 2)" = quote(list(1, , 2)),   # 第 2 个空
  "c(1, 2, )"    = quote(c(1, 2, )),
  "sum(1, 2, )"  = quote(sum(1, 2, )),
  "x[1, ]"       = quote(mat[1, ]),       # 下标空位：合法
  "x[1, , ]"     = quote(arr[1, , ])
)
for (nm in names(cases)) {
  cat(sprintf("  %-16s → %s\n", nm, evalOf(cases[[nm]])))
}

cat("\n  错误分两类（触发条件完全不同）：\n")
cat("    ① unused argument        ← 参数个数 **超过** 形参个数（f2 多给了一个）\n")
cat("    ② argument N is empty    ← 个数不超，但第 N 个参数是空的，函数自己不接受\n")
cat("\n  f3(1, ) 属于「尾逗号但个数正好」，函数用 missing(y) 接住了 → 不报错。\n")
cat("  所以：**尾逗号本身不是错**；错的是「参数个数超了」或「函数不接受空参」。\n")

cat("\n=== 4c) f3(1, ) 和 f3(1) 效果完全一样（这是最容易误会的地方）===\n\n")
g <- function(x, y) c(missing_y = missing(y), y = if (missing(y)) NA else y)
for (nm in c("g(1)", "g(1, )", "g(1, 5)")) {
  v <- eval(parse(text = nm)[[1]])
  cat(sprintf("  %-10s → missing(y) = %-5s y = %s\n", nm, v[["missing_y"]], v[["y"]]))
}
cat("\n  → g(1) 和 g(1, ) 输出完全相同：尾逗号只是「第 2 个位置空着」，没有制造多余参数。\n")
cat("  → missing() 是 R 内置的「这个参数是不是空着/没给」检测，函数作者用它来兜底。\n")

cat("\n=== 5) 每个空参数在 R 自己的 parse data 里能看到吗 ===\n")
d <- getParseData(parse(text = "list(1, 2, )", keep.source = TRUE))
cat("  list(1, 2, ) 的 token：", paste(d$token[d$text != ""], collapse = " "), "\n")
e <- parse(text = "list(1, 2, )")[[1]]
cat("  但 length(call) - 1 =", length(e) - 1, "→ 确实是 3 个参数（第 3 个空）\n")
cat("  → R 的 getParseData **不列空参**，我们比它多记一个 CstArgument（value 缺）。\n")

cat("\n=== 6) 我们的 CST 现在的实际输出（用 cst-parser 对照）===\n")
cat("  这部分在 TypeScript 侧验证，见：\n")
cat("    node scripts/cst-tree.mjs \"list(1, 2, )\" \"a;;b\"\n")
cat("  预期：\n")
cat("    list(1, 2, ) → Call { arguments: [Argument, Comma, Argument, Comma, Argument(空)] }\n")
cat("    a;;b         → Program { body: [Identifier, Semicolon, Error, Identifier] }\n")
