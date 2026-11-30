import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import clojure from 'highlight.js/lib/languages/clojure';
import cmake from 'highlight.js/lib/languages/cmake';
import coffeescript from 'highlight.js/lib/languages/coffeescript';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import d from 'highlight.js/lib/languages/d';
import dart from 'highlight.js/lib/languages/dart';
import delphi from 'highlight.js/lib/languages/delphi';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import dos from 'highlight.js/lib/languages/dos';
import elixir from 'highlight.js/lib/languages/elixir';
import elm from 'highlight.js/lib/languages/elm';
import erlang from 'highlight.js/lib/languages/erlang';
import fortran from 'highlight.js/lib/languages/fortran';
import fsharp from 'highlight.js/lib/languages/fsharp';
import go from 'highlight.js/lib/languages/go';
import graphql from 'highlight.js/lib/languages/graphql';
import groovy from 'highlight.js/lib/languages/groovy';
import haskell from 'highlight.js/lib/languages/haskell';
import ini from 'highlight.js/lib/languages/ini';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import julia from 'highlight.js/lib/languages/julia';
import kotlin from 'highlight.js/lib/languages/kotlin';
import latex from 'highlight.js/lib/languages/latex';
import lisp from 'highlight.js/lib/languages/lisp';
import lua from 'highlight.js/lib/languages/lua';
import makefile from 'highlight.js/lib/languages/makefile';
import markdown from 'highlight.js/lib/languages/markdown';
import matlab from 'highlight.js/lib/languages/matlab';
import nim from 'highlight.js/lib/languages/nim';
import objectivec from 'highlight.js/lib/languages/objectivec';
import ocaml from 'highlight.js/lib/languages/ocaml';
import perl from 'highlight.js/lib/languages/perl';
import php from 'highlight.js/lib/languages/php';
import powershell from 'highlight.js/lib/languages/powershell';
import properties from 'highlight.js/lib/languages/properties';
import protobuf from 'highlight.js/lib/languages/protobuf';
import python from 'highlight.js/lib/languages/python';
import r from 'highlight.js/lib/languages/r';
import ruby from 'highlight.js/lib/languages/ruby';
import rust from 'highlight.js/lib/languages/rust';
import scala from 'highlight.js/lib/languages/scala';
import scheme from 'highlight.js/lib/languages/scheme';
import scss from 'highlight.js/lib/languages/scss';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import tcl from 'highlight.js/lib/languages/tcl';
import typescript from 'highlight.js/lib/languages/typescript';
import vbnet from 'highlight.js/lib/languages/vbnet';
import verilog from 'highlight.js/lib/languages/verilog';
import vhdl from 'highlight.js/lib/languages/vhdl';
import x86asm from 'highlight.js/lib/languages/x86asm';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

const LANGS = {
  bash, c, clojure, cmake, coffeescript, cpp, csharp, css, d, dart, delphi, dockerfile, dos, elixir, elm, erlang, fortran, fsharp, go, graphql, groovy, haskell, ini, java, javascript, json, julia, kotlin, latex, lisp, lua, makefile, markdown, matlab, nim, objectivec, ocaml, perl, php, powershell, properties, protobuf, python, r, ruby, rust, scala, scheme, scss, sql, swift, tcl, typescript, vbnet, verilog, vhdl, x86asm, xml, yaml,
};
Object.entries(LANGS).forEach(([name, def]) => hljs.registerLanguage(name, def));

// BugLens language keys -> highlight.js grammar names
const ALIAS = {
  shell: 'bash', sh: 'bash', html: 'xml', vue: 'xml', svelte: 'xml', astro: 'xml', toml: 'ini', jsx: 'javascript',
  tsx: 'typescript', js: 'javascript', ts: 'typescript', py: 'python', yml: 'yaml', md: 'markdown',
  assembly: 'x86asm', pascal: 'delphi', batch: 'dos', terraform: 'ini', prisma: 'typescript',
  solidity: 'javascript', zig: 'rust', cobol: null, text: null, diff: null,
};

export function escapeHtml(s = '') {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function highlight(code = '', language) {
  const key = language ? (language in ALIAS ? ALIAS[language] : language.toLowerCase()) : null;
  if (key && hljs.getLanguage(key)) {
    try {
      return hljs.highlight(code, { language: key, ignoreIllegals: true }).value;
    } catch {
      /* fall through to plain text */
    }
  }
  return escapeHtml(code);
}

/**
 * Split highlighted HTML into one string per source line, closing and reopening spans
 * at each line break so a multi-line comment or string keeps its colour on every line.
 */
export function highlightLines(code, language) {
  const html = highlight(code, language);
  const lines = [];
  const open = [];
  let current = '';
  const token = /<span[^>]*>|<\/span>|\n|[^<\n]+|</g;
  let m;
  while ((m = token.exec(html)) !== null) {
    const t = m[0];
    if (t.startsWith('<span')) {
      open.push(t);
      current += t;
    } else if (t === '</span>') {
      open.pop();
      current += t;
    } else if (t === '\n') {
      current += '</span>'.repeat(open.length);
      lines.push(current);
      current = open.join('');
    } else {
      current += t;
    }
  }
  lines.push(current + '</span>'.repeat(open.length));
  return lines;
}
