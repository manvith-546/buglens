package com.buglens.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import com.buglens.config.AppProperties;
import com.buglens.exception.ApiException;
import com.buglens.service.StorageService.StoredFile;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class StorageServiceTest {

    @TempDir
    Path tmp;

    private StorageService storage;

    @BeforeEach
    void setUp() throws IOException {
        AppProperties props = new AppProperties(
                new AppProperties.Jwt("x".repeat(40), 60),
                new AppProperties.Ai("http://localhost:8000", 30),
                new AppProperties.Github("https://api.github.com", ""),
                new AppProperties.Storage(tmp.resolve("store").toString(), 1_048_576, 100, 10_000_000, 300_000),
                new AppProperties.Cors(List.of("http://localhost:5173")));
        storage = new StorageService(props);
    }

    @Test
    void extractsSourcesUnwrapsTopFolderAndSkipsNoise() throws IOException {
        byte[] zip = zip(Map.of(
                "shop-main/src/App.java", "class App {}\n",
                "shop-main/web/index.js", "console.log(1)\n",
                "shop-main/node_modules/lib/index.js", "ignored",
                "shop-main/logo.png", "\0PNG",
                "shop-main/package-lock.json", "{}"));

        Path root = storage.extractZip(new ByteArrayInputStream(zip), tmp.resolve("p1"));
        List<StoredFile> files = storage.index(root);

        assertEquals("shop-main", root.getFileName().toString());
        assertEquals(List.of("src/App.java", "web/index.js"), files.stream().map(StoredFile::path).toList());
        assertEquals("java", files.get(0).language());
        assertEquals(1, files.get(0).lines());
    }

    @Test
    void rejectsZipSlipPaths() throws IOException {
        byte[] zip = zip(Map.of("../../evil.java", "class Evil {}"));
        assertThrows(ApiException.class, () -> storage.extractZip(new ByteArrayInputStream(zip), tmp.resolve("p2")));
        assertFalse(Files.exists(tmp.resolve("evil.java")));
    }

    @Test
    void rejectsArchivesWithoutSourceFiles() throws IOException {
        byte[] zip = zip(Map.of("photo.jpg", "binary"));
        ApiException ex = assertThrows(ApiException.class,
                () -> storage.extractZip(new ByteArrayInputStream(zip), tmp.resolve("p3")));
        assertTrue(ex.getMessage().contains("No source files"));
    }

    @Test
    void readRefusesPathTraversal() throws IOException {
        Path root = storage.extractZip(new ByteArrayInputStream(zip(Map.of("a/Main.java", "class Main {}"))),
                tmp.resolve("p4"));
        assertEquals("class Main {}", storage.read(root.toString(), "Main.java"));
        assertThrows(ApiException.class, () -> storage.read(root.toString(), "../../../etc/passwd"));
    }

    @Test
    void countsLinesWithAndWithoutTrailingNewline() {
        assertEquals(0, StorageService.countLines(new byte[0]));
        assertEquals(2, StorageService.countLines("a\nb".getBytes(StandardCharsets.UTF_8)));
        assertEquals(2, StorageService.countLines("a\nb\n".getBytes(StandardCharsets.UTF_8)));
    }

    private static byte[] zip(Map<String, String> entries) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream out = new ZipOutputStream(bytes)) {
            for (var e : entries.entrySet()) {
                out.putNextEntry(new ZipEntry(e.getKey()));
                out.write(e.getValue().getBytes(StandardCharsets.UTF_8));
                out.closeEntry();
            }
        }
        return bytes.toByteArray();
    }
}
