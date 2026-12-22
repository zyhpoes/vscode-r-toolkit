/**
 * R 词法器：把 R 代码字符串切成 token 流。
 * 纯逻辑：不读文件、不依赖 vscode，可在纯 Node 中测试。
 *
 * 切分规则（按字符类别）：
 *   - 空白：跳过
 *   - #：注释，到行尾（**默认丢弃**，见 keepComment）
 *   - " 或 '：字符串，到配对引号（支持转义）
 *   - 数字 / .数字：数字字面量
 *   - 字母 / _ / . 开头：标识符（含 `反引号标识符`）
 *   - 其它符号：运算符，按"最长匹配"（如 <-、<<-、%>%）
 */

// token 种类
export type TokenKind =
  | 'identifier' // 名字：R6Class、Person、self（含 `反引号标识符`）
  | 'keyword' // 关键字：if / else / for / in / function …（语法层就不能当名字用）
  | 'constant' // 特殊常量：TRUE / NULL / NA / Inf …（语法上合法，只是不能赋值）
  | 'string' // 字符串（存内容，不含引号）
  | 'number' // 数字字面量
  | 'extract' // 取成员：$ @
  | 'namespace' // 命名空间：:: :::
  | 'comma' // 逗号：,
  | 'semicolon' // 分号：;
  | 'equals' // 等号：=
  | 'operator' // 其余运算符：+ - * / ^ : %in% <- == |> ，以及括号 ( ) [ ] [[ ]] { }
  | 'comment'; // 注释：# 到行尾

/**
 * R 的关键字（9 个）。依据：R 自己 getParseData 给的 token 是 IF / ELSE / FOR / IN / …
 * 写 `if <- 1` 是**语法错误**（解析期就报 unexpected assignment）。
 */
const R_KEYWORDS = new Set(['if', 'else', 'repeat', 'while', 'for', 'in', 'next', 'break', 'function']);

/**
 * R 的特殊常量。依据：getParseData 里 TRUE/FALSE/NA/Inf/NaN 是 NUM_CONST，NULL 是 NULL_CONST
 * （实测脚本待补，见 `docs/技术债.md`）。
 * 和关键字的区别：`TRUE <- 1` **能解析**（语法合法），只在赋值时报 invalid left-hand side。
 * 注意大小写敏感：true / True / null / inf / na 都是普通名字。
 * 也不含 T / F —— 它们是普通名字，可以赋值（`T <- 1` 合法）。
 */
const R_CONSTANTS = new Set([
  'TRUE',
  'FALSE',
  'NULL',
  'NA',
  'NA_integer_',
  'NA_real_',
  'NA_character_',
  'NA_complex_',
  'Inf',
  'NaN',
]);

/**
 * 一个 token：种类 + 文本 + 原文区间 `[stOffset, enOffset)`（字符偏移，右端不含）。
 *
 * `text` 对字符串 / 反引号标识符是**内容**（不含分隔符），长度不等于区间长度 ——
 * 算"token 占了原文哪一段"一律用区间，别用 `text.length`。
 */
export interface Token {
  kind: TokenKind;
  text: string;
  stOffset: number;
  enOffset: number;
}

/**
 * 把 R 代码文本切成 token 数组。
 * @param keepComment 是否保留注释 token（默认 false）。
 */
export function tokenize(text: string, keepComment = false): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = text.length;

  while (i < n) {
    const ch = text[i];

    // 空白符：跳过（不产生 token）。含 \v 垂直制表符、\f 换页符（R 规范中的空白）
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\v' || ch === '\f') {
      i++;
      continue;
    }

    // 注释：# 到行尾（\n 为止）
    if (ch === '#') {
      const start = i;
      while (i < n && text[i] !== '\n') {
        i++;
      }
      if (keepComment) {
        tokens.push({ kind: 'comment', text: text.slice(start, i), stOffset: start, enOffset: i });
      }
      continue;
    }

    // 字符串：读到配对的引号；反斜杠转义跳过下一个字符
    if (ch === '"' || ch === "'") {
      const start = i;
      const quote = ch;
      i++;
      while (i < n && text[i] !== quote) {
        if (text[i] === '\\') {
          i++; // 跳过转义符本身
        }
        i++; // 跳到被转义字符之后
      }
      i++; // 跳过结束引号（若没找到配对引号，i 会停在 n，slice 截断即可）
      tokens.push({
        kind: 'string',
        text: text.slice(start + 1, i - 1),
        stOffset: start,
        // 未闭合时 i 会走到 n+1，钳回文本末尾
        enOffset: Math.min(i, n),
      });
      continue;
    }

    // 数字：数字开头，或 . 紧跟数字（如 .5）；只处理简单形式（小数），
    // 科学计数法 1e5 不在范围（不影响 R6 解析）
    if (isDigit(ch) || (ch === '.' && isDigit(text[i + 1] ?? ''))) {
      const start = i;
      while (i < n && (isDigit(text[i]) || text[i] === '.')) {
        i++;
      }
      tokens.push({ kind: 'number', text: text.slice(start, i), stOffset: start, enOffset: i });
      continue;
    }

    // 标识符：字母 / _ / . 开头；含 `反引号标识符`（内容就是名字）
    if (isIdentifierStart(ch) || ch === '`') {
      if (ch === '`') {
        const start = i;
        i++;
        while (i < n && text[i] !== '`') {
          i++;
        }
        i++; // 跳过结束反引号
        tokens.push({
          kind: 'identifier',
          text: text.slice(start + 1, i - 1),
          stOffset: start,
          // 未闭合时 i 会走到 n+1，钳回文本末尾
          enOffset: Math.min(i, n),
        });
      } else {
        const start = i;
        while (i < n && isIdentifierPart(text[i])) {
          i++;
        }
        const word = text.slice(start, i);
        // 关键字 / 特殊常量按"长得像名字"切出来之后，再按原文精确判定（R 大小写敏感，不做 toUpperCase）
        const kind: TokenKind = R_KEYWORDS.has(word) ? 'keyword' : R_CONSTANTS.has(word) ? 'constant' : 'identifier';
        tokens.push({ kind, text: word, stOffset: start, enOffset: i });
      }
      continue;
    }

    // 运算符：按"最长匹配"吃（<-、<<-、->>、%>% 等）
    const start = i;
    i += operatorLength(text, i);
    const symbol = text.slice(start, i);
    tokens.push({ kind: operatorKindOf(symbol), text: symbol, stOffset: start, enOffset: i });
  }

  return tokens;
}

/**
 * 把切出来的运算符文本分成具体种类。
 *
 * 只有 5 组符号需要单独分（它们和 CST 节点类型/语法位置一一对应）：
 *   $ @        → extract    （CstExtract）
 *   :: :::     → namespace  （CstNamespace）
 *   ,          → comma      （CstComma）
 *   ;          → semicolon  （CstSemicolon）
 *   =          → equals     （具名参数 / 赋值运算符）
 * 其余（+ - * / ^ : %in% <- == |> 以及括号）都算 operator。
 */
function operatorKindOf(symbol: string): TokenKind {
  if (symbol === '$' || symbol === '@') return 'extract';
  if (symbol === '::' || symbol === ':::') return 'namespace';
  if (symbol === ',') return 'comma';
  if (symbol === ';') return 'semicolon';
  if (symbol === '=') return 'equals';
  return 'operator';
}

/** 字符工具：是否为数字 */
function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

/** 字符工具：是否为 ASCII 字母 */
function isLetter(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z');
}

/** 字符工具：能否作为标识符开头 */
function isIdentifierStart(ch: string): boolean {
  return isLetter(ch) || ch === '_' || ch === '.';
}

/** 字符工具：能否作为标识符中间字符 */
function isIdentifierPart(ch: string): boolean {
  return isLetter(ch) || isDigit(ch) || ch === '_' || ch === '.';
}

/**
 * 运算符最长匹配：返回从 i 起应吃掉几个字符。
 * 顺序：三字符 → 两字符 → %...% 自定义中缀 → 单字符。
 */
function operatorLength(text: string, i: number): number {
  const rest = text.slice(i);

  // 三字符运算符（含命名空间 :: 的第三冒号）
  if (rest.startsWith('<<-') || rest.startsWith('->>') || rest.startsWith(':::')) return 3;

  // 两字符运算符
  if (
    rest.startsWith('<-') ||
    rest.startsWith('->') ||
    rest.startsWith('<=') ||
    rest.startsWith('>=') ||
    rest.startsWith('==') ||
    rest.startsWith('!=') ||
    rest.startsWith('&&') ||
    rest.startsWith('||') ||
    rest.startsWith('|>') || // 原生管道（R 4.1+）
    rest.startsWith('[[') || // 双层取子集：x[[1]]
    rest.startsWith(']]') || // 它自己的收尾
    rest.startsWith('::') // 命名空间访问（R6::R6Class）
  ) {
    return 2;
  }

  // %...% 自定义中缀运算符（如 %>%、%in%、%>%）
  if (rest.startsWith('%')) {
    const end = rest.indexOf('%', 1);
    if (end > 1) return end + 1;
  }

  // 默认：单字符（$、(、)、{、}、, 等）
  return 1;
}
