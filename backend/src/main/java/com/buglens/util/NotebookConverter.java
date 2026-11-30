package com.buglens.util;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Turns a Jupyter notebook (.ipynb JSON) into a readable Python script in "percent" format,
 * the same layout VS Code and Jupytext use:
 *
 * <pre>
 * # %% [markdown]
 * # ## Load the data
 * # %%
 * df = pd.read_csv("data.csv")
 * </pre>
 *
 * BugLens analyzes, displays and fixes this text, so line numbers always match what the user sees.
 */
public final class NotebookConverter {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private NotebookConverter() {
    }

    public static boolean isNotebook(String path) {
        return path != null && path.toLowerCase().endsWith(".ipynb");
    }

    public static String toScript(String notebookJson) {
        try {
            JsonNode root = MAPPER.readTree(notebookJson);
            StringBuilder out = new StringBuilder();
            int index = 0;
            for (JsonNode cell : root.path("cells")) {
                String type = cell.path("cell_type").asText("code");
                String source = joinSource(cell.path("source"));
                if (index++ > 0) {
                    out.append('\n');
                }
                if ("markdown".equals(type) || "raw".equals(type)) {
                    out.append("# %% [").append(type).append("]\n");
                    for (String line : source.split("\n", -1)) {
                        out.append(line.isEmpty() ? "#" : "# " + line).append('\n');
                    }
                } else {
                    out.append("# %%\n").append(source);
                    if (!source.endsWith("\n")) {
                        out.append('\n');
                    }
                }
            }
            return out.toString();
        } catch (Exception e) {
            return "# This notebook could not be read as JSON.\n";
        }
    }

    private static String joinSource(JsonNode source) {
        if (source.isTextual()) {
            return source.asText();
        }
        StringBuilder sb = new StringBuilder();
        source.forEach(part -> sb.append(part.asText()));
        return sb.toString();
    }
}
