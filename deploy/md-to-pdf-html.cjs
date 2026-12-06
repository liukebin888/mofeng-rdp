// 把部署手册 Markdown 转成带 A4 打印样式的 HTML，供 Edge 无头打印 PDF
// 运行：node deploy/md-to-pdf-html.cjs <input.md> <output.html>
// 说明：仅生成 HTML，不直接打印；打印由调用方用 Edge --headless --print-to-pdf 完成。

'use strict';
const fs = require('fs');
const path = require('path');

const [,, inFile, outFile] = process.argv;
if (!inFile || !outFile) {
  console.error('用法: node md-to-pdf-html.cjs <input.md> <output.html>');
  process.exit(1);
}

const md = fs.readFileSync(inFile, 'utf8');
const lines = md.split(/\r?\n/);

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// 行内格式化：`code`、**bold**、*italic*（顺序：先 code 再 bold 再 italic）
function inline(s) {
  // 保护 code 片段
  const parts = [];
  let rest = s;
  // code
  rest = rest.replace(/`([^`]+)`/g, (m, c) => {
    parts.push(['code', c]);
    return '\u0000' + (parts.length - 1) + '\u0000';
  });
  // bold
  rest = rest.replace(/\*\*([^*]+)\*\*/g, (m, c) => {
    parts.push(['b', c]);
    return '\u0000' + (parts.length - 1) + '\u0000';
  });
  // italic
  rest = rest.replace(/\*([^*]+)\*/g, (m, c) => {
    parts.push(['i', c]);
    return '\u0000' + (parts.length - 1) + '\u0000';
  });
  // 还原占位
  return rest.replace(/\u0000(\d+)\u0000/g, (m, idx) => {
    const [tag, txt] = parts[Number(idx)];
    if (tag === 'code') return '<code>' + esc(txt) + '</code>';
    if (tag === 'b') return '<strong>' + inline(txt) + '</strong>';
    if (tag === 'i') return '<em>' + inline(txt) + '</em>';
    return esc(txt);
  }).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// 简化：直接用更稳的行内处理
function inlineSafe(s) {
  // 先处理 code
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  // bold
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // italic
  s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return s;
}

let html = '';
let i = 0;
let inCode = false;
let codeBuf = [];
let inTable = false;
let tableBuf = [];
let listStack = []; // 记录当前列表类型

function closeList() {
  while (listStack.length) {
    const t = listStack.pop();
    html += (t === 'ul' ? '</ul>' : '</ol>') + '\n';
  }
}

function closeTable() {
  if (inTable) {
    html += '</table>\n';
    inTable = false;
    tableBuf = [];
  }
}

while (i < lines.length) {
  const line = lines[i];

  // 代码块
  if (/^```/.test(line)) {
    if (!inCode) {
      closeTable(); closeList();
      inCode = true;
      codeBuf = [];
    } else {
      html += '<pre><code>' + esc(codeBuf.join('\n')) + '</code></pre>\n';
      inCode = false;
      codeBuf = [];
    }
    i++;
    continue;
  }
  if (inCode) {
    codeBuf.push(line);
    i++;
    continue;
  }

  // 空行
  if (/^\s*$/.test(line)) {
    closeTable(); closeList();
    i++;
    continue;
  }

  // 表格分隔行 |---|
  if (/^\s*\|[\s:|-]+\|\s*$/.test(line) && inTable) {
    i++;
    continue;
  }

  // 表格行
  if (/^\s*\|.*\|\s*$/.test(line)) {
    if (!inTable) { closeList(); inTable = true; tableBuf = []; }
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
    tableBuf.push(cells);
    i++;
    continue;
  } else {
    closeTable();
  }

  // 标题
  const h = line.match(/^(#{1,6})\s+(.*)$/);
  if (h) {
    closeList();
    const level = h[1].length;
    const text = inlineSafe(h[2]);
    html += `<h${level}>${text}</h${level}>\n`;
    i++;
    continue;
  }

  // 分隔线
  if (/^---+$/.test(line.trim())) {
    closeList();
    html += '<hr/>\n';
    i++;
    continue;
  }

  // 引用
  if (/^>\s?/.test(line)) {
    closeList();
    const text = inlineSafe(line.replace(/^>\s?/, ''));
    html += `<blockquote>${text}</blockquote>\n`;
    i++;
    continue;
  }

  // 无序列表
  if (/^\s*[-*+]\s+/.test(line)) {
    if (listStack[listStack.length - 1] !== 'ul') { listStack.push('ul'); html += '<ul>\n'; }
    html += `<li>${inlineSafe(line.replace(/^\s*[-*+]\s+/, ''))}</li>\n`;
    i++;
    continue;
  }

  // 有序列表
  if (/^\s*\d+\.\s+/.test(line)) {
    if (listStack[listStack.length - 1] !== 'ol') { listStack.push('ol'); html += '<ol>\n'; }
    html += `<li>${inlineSafe(line.replace(/^\s*\d+\.\s+/, ''))}</li>\n`;
    i++;
    continue;
  }

  // 普通段落
  closeList();
  html += `<p>${inlineSafe(line)}</p>\n`;
  i++;
}
closeTable();
closeList();

// 表格渲染（post-process：把收集的 tableBuf 转成 html）
// 这里改为在收集时直接渲染，简化：重新用占位符处理
// 上面表格逻辑收集了 tableBuf 但未渲染，这里补一段简单处理：忽略复杂表格，直接用已收集内容
// 实际上更简单的做法：表格行收集后直接渲染。重写如下——但为避免大改，用二次扫描。

// 由于表格收集未在循环内渲染，这里用一个更直接的方法：重新解析并渲染表格。
// 为保持正确，改用一次性重新解析。简洁起见，重新实现渲染主循环。

// —— 重新实现（表格内联渲染）——
function renderMarkdown(mdText) {
  const L = mdText.split(/\r?\n/);
  let out = '';
  let idx = 0;
  let code = false, cb = [];
  let stack = [];

  function closeListAll() {
    while (stack.length) { out += '</' + stack.pop() + '>\n'; }
  }

  while (idx < L.length) {
    const ln = L[idx];
    if (/^```/.test(ln)) {
      if (!code) { closeListAll(); code = true; cb = []; }
      else { out += '<pre><code>' + esc(cb.join('\n')) + '</code></pre>\n'; code = false; cb = []; }
      idx++; continue;
    }
    if (code) { cb.push(ln); idx++; continue; }
    if (/^\s*$/.test(ln)) { closeListAll(); idx++; continue; }

    // 表格块
    if (/^\s*\|/.test(ln)) {
      closeListAll();
      // 收集表格块
      let tbl = [];
      while (idx < L.length && /^\s*\|/.test(L[idx])) { tbl.push(L[idx]); idx++; }
      out += renderTable(tbl);
      continue;
    }

    const h = ln.match(/^(#{1,6})\s+(.*)$/);
    if (h) { closeListAll(); out += `<h${h[1].length}>${inlineSafe(h[2])}</h${h[1].length}>\n`; idx++; continue; }
    if (/^---+$/.test(ln.trim())) { closeListAll(); out += '<hr/>\n'; idx++; continue; }
    if (/^>\s?/.test(ln)) { closeListAll(); out += `<blockquote>${inlineSafe(ln.replace(/^>\s?/, ''))}</blockquote>\n`; idx++; continue; }
    if (/^\s*[-*+]\s+/.test(ln)) {
      if (stack[stack.length-1] !== 'ul') { stack.push('ul'); out += '<ul>\n'; }
      out += `<li>${inlineSafe(ln.replace(/^\s*[-*+]\s+/, ''))}</li>\n`; idx++; continue;
    }
    if (/^\s*\d+\.\s+/.test(ln)) {
      if (stack[stack.length-1] !== 'ol') { stack.push('ol'); out += '<ol>\n'; }
      out += `<li>${inlineSafe(ln.replace(/^\s*\d+\.\s+/, ''))}</li>\n`; idx++; continue;
    }
    closeListAll();
    out += `<p>${inlineSafe(ln)}</p>\n`;
    idx++;
  }
  closeListAll();
  return out;
}

function renderTable(tbl) {
  // tbl[0] = 表头，tbl[1] = 分隔，tbl[2..] = 数据
  if (tbl.length < 2) return '';
  const parse = (r) => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
  const header = parse(tbl[0]);
  // 跳过第二行分隔
  let h = '<table><thead><tr>' + header.map(c => `<th>${inlineSafe(c)}</th>`).join('') + '</tr></thead><tbody>\n';
  for (let k = 2; k < tbl.length; k++) {
    const cells = parse(tbl[k]);
    h += '<tr>' + cells.map(c => `<td>${inlineSafe(c)}</td>`).join('') + '</tr>\n';
  }
  h += '</tbody></table>\n';
  return h;
}

const body = renderMarkdown(md);

const fullHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>魔程化解管理系统 · 服务器部署手册</title>
<style>
  @page { size: A4; margin: 18mm 16mm 18mm 16mm; }
  * { box-sizing: border-box; }
  body {
    font-family: "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif;
    font-size: 12.5px; line-height: 1.7; color: #1a1a1a; margin: 0;
  }
  h1 { font-size: 22px; border-bottom: 2px solid #2b6cb0; padding-bottom: 8px; color: #1a365d; margin: 0 0 8px; }
  h2 { font-size: 17px; color: #2b6cb0; border-left: 4px solid #2b6cb0; padding-left: 8px; margin: 22px 0 10px; page-break-after: avoid; }
  h3 { font-size: 14.5px; color: #2c5282; margin: 16px 0 8px; page-break-after: avoid; }
  h4,h5,h6 { font-size: 13px; color: #2c5282; margin: 12px 0 6px; }
  p { margin: 6px 0; }
  code {
    font-family: "Consolas", "Menlo", "Courier New", monospace;
    background: #f0f2f5; color: #c7254e; padding: 1px 5px; border-radius: 3px; font-size: 11.5px;
  }
  pre {
    background: #f6f8fa; border: 1px solid #e1e4e8; border-radius: 6px;
    padding: 12px 14px; overflow-x: auto; page-break-inside: avoid;
  }
  pre code { background: transparent; color: #24292e; padding: 0; font-size: 11px; line-height: 1.55; }
  table { border-collapse: collapse; width: 100%; margin: 10px 0; page-break-inside: avoid; }
  th, td { border: 1px solid #d0d7de; padding: 6px 9px; text-align: left; font-size: 11.5px; vertical-align: top; }
  th { background: #eef3f9; color: #1a365d; font-weight: 600; }
  tr:nth-child(even) td { background: #fafbfc; }
  blockquote {
    margin: 10px 0; padding: 8px 14px; border-left: 4px solid #f0b429;
    background: #fffbeb; color: #7c5c00; border-radius: 0 4px 4px 0;
  }
  blockquote p { margin: 2px 0; }
  ul, ol { margin: 6px 0; padding-left: 24px; }
  li { margin: 3px 0; }
  hr { border: none; border-top: 1px solid #e1e4e8; margin: 16px 0; }
  strong { color: #1a365d; }
  .watermark { color: #888; font-size: 10.5px; margin-top: 24px; text-align: center; }
  a { color: #2b6cb0; text-decoration: none; }
</style>
</head>
<body>
${body}
<div class="watermark">供参考 · 不替代人工放行 / 确认</div>
</body>
</html>`;

fs.writeFileSync(outFile, fullHtml, 'utf8');
console.log('[OK] HTML 已生成:', outFile, '(', fullHtml.length, '字符 )');
