package com.buglens.service;

import com.buglens.domain.AiResult;
import com.buglens.util.JsonSupport;
import com.fasterxml.jackson.databind.JsonNode;

/** Builds the human-readable title and one-line summary shown for each history entry. */
public final class HistoryText {

    private HistoryText() {
    }

    public record Text(String title, String summary) {
    }

    public static Text describe(AiResult.Type type, String path, String projectName, JsonNode p) {
        String file = path == null ? null : path.substring(path.lastIndexOf('/') + 1);
        return switch (type) {
            case ANALYSIS -> new Text("Analyzed " + projectName,
                    String.format("Score %.0f/100, grade %s, %d findings", p.path("qualityScore").asDouble(),
                            p.path("grade").asText("-"), p.path("issueCount").asInt()));
            case BUGS -> new Text("Bug scan: " + file, countSeverities(p.path("issues")));
            case REVIEW -> new Text("Code review: " + file,
                    "Score " + p.path("score").asInt() + "/100. " + firstSentence(p.path("summary").asText("")));
            case TESTS -> new Text("Unit tests: " + file,
                    p.path("cases").asInt() + " test cases with " + p.path("framework").asText("tests"));
            case DOCS -> new Text(file == null ? "README: " + projectName : "Docs: " + file,
                    firstLine(p.path("markdown").asText("")));
            case FIX -> new Text("Fix: " + file,
                    p.path("changes").size() + " change(s). " + firstSentence(p.path("summary").asText("")));
            case CHAT -> new Text(JsonSupport.truncate(p.path("question").asText("Question"), 290),
                    firstSentence(p.path("reply").asText("")));
            case EXPLAIN_ERROR -> new Text(p.path("errorType").asText("Error") + ": " + p.path("title").asText(""),
                    p.path("summary").asText(""));
        };
    }

    private static String countSeverities(JsonNode issues) {
        int critical = 0;
        int high = 0;
        for (JsonNode i : issues) {
            String s = i.path("severity").asText();
            if ("critical".equals(s)) {
                critical++;
            } else if ("high".equals(s)) {
                high++;
            }
        }
        return issues.size() + " finding(s): " + critical + " critical, " + high + " high";
    }

    private static String firstSentence(String text) {
        String t = text.replaceAll("[#*`>]", "").replaceAll("\\s+", " ").trim();
        int dot = t.indexOf(". ");
        return JsonSupport.truncate(dot > 0 ? t.substring(0, dot + 1) : t, 400);
    }

    private static String firstLine(String markdown) {
        for (String line : markdown.split("\n")) {
            String t = line.replaceAll("[#*`>|]", "").trim();
            if (t.length() > 20) {
                return JsonSupport.truncate(t, 400);
            }
        }
        return "";
    }
}
