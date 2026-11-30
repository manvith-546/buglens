// Language colours follow GitHub's conventions, lifted where needed to read on dark panels.
const COLORS = {
  java: '#d08a3c',
  python: '#4b8bd0',
  javascript: '#f1e05a',
  typescript: '#3b8eea',
  go: '#00add8',
  kotlin: '#a97bff',
  rust: '#dea584',
  c: '#8a95a5',
  cpp: '#f34b7d',
  csharp: '#41b35a',
  php: '#7a86c4',
  ruby: '#d0464f',
  swift: '#f05138',
  dart: '#00b4ab',
  scala: '#dc3c52',
  groovy: '#4298b8',
  html: '#e86a3c',
  css: '#8a6fc4',
  scss: '#c6538c',
  vue: '#41b883',
  svelte: '#ff5a2b',
  shell: '#89e051',
  sql: '#e8a53a',
  dockerfile: '#6b9bb3',
  lua: '#5b6be8',
  r: '#3d8bd6',
  perl: '#4f8fb8',
  haskell: '#8e6fd1',
  elixir: '#9b6fc7',
  erlang: '#d0405a',
  julia: '#a270ba',
  clojure: '#5fb34a',
  fsharp: '#b845fc',
  ocaml: '#ef7a08',
  nim: '#ffc200',
  zig: '#ec915c',
  solidity: '#8c9bb0',
  powershell: '#3e8fd6',
  matlab: '#e16737',
  objectivec: '#438eff',
  vbnet: '#945db7',
  fortran: '#8d75d1',
  assembly: '#8a8f9a',
  terraform: '#7b42bc',
  graphql: '#e535ab',
  astro: '#ff5a03',
  latex: '#3d8b8b',
  other: '#5c6a7a',
};

const BY_DISPLAY = {
  'javascript': 'javascript',
  'typescript': 'typescript',
  'c#': 'csharp',
  'c++': 'cpp',
};

export function langKey(name = '') {
  const lower = name.toLowerCase();
  return BY_DISPLAY[lower] || lower;
}

export function langColor(name) {
  return COLORS[langKey(name)] || COLORS.other;
}

const DISPLAY = {
  javascript: 'JavaScript', typescript: 'TypeScript', csharp: 'C#', cpp: 'C++', php: 'PHP', html: 'HTML',
  css: 'CSS', scss: 'SCSS', sql: 'SQL', json: 'JSON', yaml: 'YAML', xml: 'XML', toml: 'TOML', fsharp: 'F#',
  vbnet: 'VB.NET', objectivec: 'Objective-C', r: 'R', matlab: 'MATLAB', powershell: 'PowerShell', ocaml: 'OCaml',
  graphql: 'GraphQL', latex: 'LaTeX',
};

/** Source-code languages the copilot (bugs, review, tests, docs, fix) works on. */
export const CODE_LANGUAGES = new Set([
  'java', 'kotlin', 'scala', 'groovy', 'clojure', 'python', 'r', 'julia', 'matlab', 'javascript', 'typescript', 'vue',
  'svelte', 'astro', 'php', 'coffeescript', 'elm', 'c', 'cpp', 'csharp', 'fsharp', 'vbnet', 'go', 'rust', 'zig', 'nim',
  'd', 'verilog', 'vhdl', 'assembly', 'objectivec', 'fortran', 'pascal', 'cobol', 'swift', 'dart', 'ruby', 'lua',
  'perl', 'tcl', 'shell', 'powershell', 'batch', 'haskell', 'ocaml', 'elixir', 'erlang', 'lisp', 'solidity', 'sql',
  'html', 'css', 'scss', 'dockerfile', 'terraform', 'yaml',
]);

export function langName(key = '') {
  return DISPLAY[key] || (key ? key[0].toUpperCase() + key.slice(1) : 'Text');
}

const SOURCE_EXT = new Set(('java kt kts scala sc groovy gradle clj cljs py pyw pyi ipynb r rmd jl m js jsx mjs cjs ts tsx mts cts ' +
  'vue svelte astro php coffee elm c h cpp cc cxx hpp hh ino cs fs fsx vb go rs zig nim d v sv vhd vhdl asm s mm f90 f95 f ' +
  'pas cob cbl swift dart rb rake lua pl pm tcl sh bash zsh fish ps1 psm1 bat cmd hs lhs ml mli ex exs erl hrl lisp el scm ' +
  'rkt sol sql html htm css scss sass less tf hcl yml yaml').split(' '));

/** True for files the copilot can work on (source code, markup, infrastructure). */
export function isSourcePath(path = '') {
  const name = path.split('/').pop().toLowerCase();
  if (name === 'dockerfile' || name === 'makefile' || name === 'gemfile') return true;
  const dot = name.lastIndexOf('.');
  return dot > -1 && SOURCE_EXT.has(name.slice(dot + 1));
}
