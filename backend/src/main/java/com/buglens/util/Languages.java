package com.buglens.util;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** File-extension based language detection, kept in sync with the AI service's table (languages.py). */
public final class Languages {

    private Languages() {
    }

    private static final Map<String, String> EXTENSIONS = new HashMap<>();
    private static final Map<String, String> FILE_NAMES = new HashMap<>();

    private static void ext(String language, String... extensions) {
        for (String e : extensions) {
            EXTENSIONS.put(e, language);
        }
    }

    static {
        ext("java", "java");
        ext("kotlin", "kt", "kts");
        ext("scala", "scala", "sc");
        ext("groovy", "groovy", "gradle");
        ext("clojure", "clj", "cljs", "cljc", "edn");
        ext("python", "py", "pyw", "pyi", "ipynb");
        ext("r", "r", "rmd");
        ext("julia", "jl");
        ext("matlab", "m");
        ext("javascript", "js", "jsx", "mjs", "cjs");
        ext("typescript", "ts", "tsx", "mts", "cts");
        ext("vue", "vue");
        ext("svelte", "svelte");
        ext("astro", "astro");
        ext("html", "html", "htm");
        ext("css", "css", "less");
        ext("scss", "scss", "sass");
        ext("php", "php", "phtml");
        ext("coffeescript", "coffee");
        ext("elm", "elm");
        ext("graphql", "graphql", "gql");
        ext("c", "c", "h");
        ext("cpp", "cpp", "cc", "cxx", "hpp", "hh", "ino");
        ext("csharp", "cs");
        ext("fsharp", "fs", "fsx");
        ext("vbnet", "vb");
        ext("go", "go");
        ext("rust", "rs");
        ext("zig", "zig");
        ext("nim", "nim");
        ext("d", "d");
        ext("verilog", "v", "sv");
        ext("vhdl", "vhd", "vhdl");
        ext("assembly", "asm", "s");
        ext("objectivec", "mm");
        ext("fortran", "f90", "f95", "f");
        ext("pascal", "pas");
        ext("cobol", "cob", "cbl");
        ext("swift", "swift");
        ext("dart", "dart");
        ext("ruby", "rb", "rake");
        ext("lua", "lua");
        ext("perl", "pl", "pm");
        ext("tcl", "tcl");
        ext("shell", "sh", "bash", "zsh", "fish");
        ext("powershell", "ps1", "psm1");
        ext("batch", "bat", "cmd");
        ext("haskell", "hs", "lhs");
        ext("ocaml", "ml", "mli");
        ext("elixir", "ex", "exs");
        ext("erlang", "erl", "hrl");
        ext("lisp", "lisp", "el", "scm", "rkt");
        ext("solidity", "sol");
        ext("sql", "sql");
        ext("prisma", "prisma");
        ext("protobuf", "proto");
        ext("terraform", "tf", "hcl");
        ext("json", "json");
        ext("yaml", "yml", "yaml");
        ext("xml", "xml");
        ext("properties", "properties", "env");
        ext("toml", "toml");
        ext("ini", "ini", "cfg");
        ext("markdown", "md");
        ext("latex", "tex");
        ext("text", "txt", "gitignore");

        FILE_NAMES.put("dockerfile", "dockerfile");
        FILE_NAMES.put("containerfile", "dockerfile");
        FILE_NAMES.put("makefile", "makefile");
        FILE_NAMES.put("cmakelists.txt", "cmake");
        FILE_NAMES.put("jenkinsfile", "groovy");
        FILE_NAMES.put("gemfile", "ruby");
        FILE_NAMES.put("rakefile", "ruby");
        FILE_NAMES.put("vagrantfile", "ruby");
        FILE_NAMES.put("procfile", "yaml");
        FILE_NAMES.put(".env", "properties");
        FILE_NAMES.put(".env.example", "properties");
        FILE_NAMES.put("license", "text");
        FILE_NAMES.put("readme", "markdown");
    }

    private static final Set<String> CODE = Set.of(
            "java", "kotlin", "scala", "groovy", "clojure", "python", "r", "julia", "matlab", "javascript",
            "typescript", "vue", "svelte", "astro", "php", "coffeescript", "elm", "c", "cpp", "csharp", "fsharp",
            "vbnet", "go", "rust", "zig", "nim", "d", "verilog", "vhdl", "assembly", "objectivec", "fortran", "pascal",
            "cobol", "swift", "dart", "ruby", "lua", "perl", "tcl", "shell", "powershell", "batch", "haskell", "ocaml",
            "elixir", "erlang", "lisp", "solidity", "sql");

    private static final Set<String> MARKUP = Set.of(
            "html", "css", "scss", "dockerfile", "makefile", "cmake", "terraform", "graphql", "prisma", "protobuf",
            "latex");

    private static final Map<String, String> DISPLAY = Map.ofEntries(
            Map.entry("javascript", "JavaScript"), Map.entry("typescript", "TypeScript"), Map.entry("csharp", "C#"),
            Map.entry("cpp", "C++"), Map.entry("php", "PHP"), Map.entry("html", "HTML"), Map.entry("css", "CSS"),
            Map.entry("scss", "SCSS"), Map.entry("sql", "SQL"), Map.entry("json", "JSON"), Map.entry("yaml", "YAML"),
            Map.entry("xml", "XML"), Map.entry("fsharp", "F#"), Map.entry("vbnet", "VB.NET"),
            Map.entry("objectivec", "Objective-C"), Map.entry("r", "R"), Map.entry("matlab", "MATLAB"),
            Map.entry("powershell", "PowerShell"), Map.entry("graphql", "GraphQL"), Map.entry("ocaml", "OCaml"),
            Map.entry("coffeescript", "CoffeeScript"), Map.entry("vhdl", "VHDL"), Map.entry("cmake", "CMake"),
            Map.entry("latex", "LaTeX"), Map.entry("d", "D"));

    /** Returns the language key, or {@code null} for files BugLens does not index (binaries, images, ...). */
    public static String detect(String path) {
        String name = path.substring(path.lastIndexOf('/') + 1).toLowerCase(Locale.ROOT);
        if (FILE_NAMES.containsKey(name)) {
            return FILE_NAMES.get(name);
        }
        int dot = name.lastIndexOf('.');
        if (dot < 0) {
            return null;
        }
        return EXTENSIONS.get(name.substring(dot + 1));
    }

    public static boolean isCode(String language) {
        return language != null && CODE.contains(language);
    }

    /** Languages shown in the language bar: code plus markup, styles and infrastructure, not config or docs. */
    public static boolean inBreakdown(String language) {
        return language != null && (CODE.contains(language) || MARKUP.contains(language));
    }

    public static String display(String language) {
        if (language == null) {
            return "Other";
        }
        return DISPLAY.getOrDefault(language, Character.toUpperCase(language.charAt(0)) + language.substring(1));
    }
}
