package com.buglens.service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import com.buglens.config.AppProperties;
import com.buglens.exception.ApiException;
import com.buglens.util.Languages;
import com.buglens.util.NotebookConverter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Stores project source trees on disk. Zips are extracted safely (no zip-slip, size and count limits),
 * and only text source files are kept — dependencies, build output and binaries are skipped.
 */
@Service
public class StorageService {

    private static final Logger log = LoggerFactory.getLogger(StorageService.class);

    private static final Set<String> IGNORED_DIRS = Set.of(
            "node_modules", ".git", "target", "build", "dist", "out", ".idea", ".vscode", "__pycache__", "venv",
            ".venv", "env", ".gradle", ".next", ".nuxt", "coverage", "bin", "obj", ".mvn", "vendor",
            ".pytest_cache", ".mypy_cache", ".dart_tool", "Pods", "__MACOSX", ".svelte-kit", ".turbo", ".cache");

    private static final Set<String> IGNORED_FILES = Set.of(
            "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "poetry.lock", "composer.lock", "cargo.lock",
            ".ds_store");

    /** A file kept after extraction. {@code path} is relative to the project root and uses '/'. */
    public record StoredFile(String path, String language, long size, int lines) {
    }

    private final Path root;
    private final AppProperties.Storage limits;

    public StorageService(AppProperties props) throws IOException {
        this.limits = props.storage();
        this.root = Path.of(limits.root()).toAbsolutePath().normalize();
        Files.createDirectories(root);
        log.info("Project storage: {}", root);
    }

    public Path projectDir(Long projectId) {
        return root.resolve(String.valueOf(projectId));
    }

    /**
     * Extracts a zip into {@code target} and returns the folder that holds the project
     * (a single top-level folder such as "repo-main/" is unwrapped).
     */
    public Path extractZip(InputStream zipStream, Path target) throws IOException {
        Files.createDirectories(target);
        Path base = target.toAbsolutePath().normalize();
        int kept = 0;
        long total = 0;
        try (ZipInputStream zip = new ZipInputStream(zipStream, StandardCharsets.UTF_8)) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                String name = entry.getName().replace('\\', '/');
                if (entry.isDirectory() || shouldSkip(name)) {
                    continue;
                }
                Path out = base.resolve(name).normalize();
                if (!out.startsWith(base)) {
                    throw new ApiException(HttpStatus.BAD_REQUEST, "The zip contains an unsafe path: " + name);
                }
                byte[] data = readLimited(zip, limits.maxFileBytes());
                if (data == null || isBinary(data)) {
                    continue;
                }
                if (++kept > limits.maxFiles()) {
                    throw new ApiException(HttpStatus.BAD_REQUEST,
                            "The project has more than " + limits.maxFiles() + " source files. Upload a smaller folder.");
                }
                total += data.length;
                if (total > limits.maxTotalBytes()) {
                    throw new ApiException(HttpStatus.BAD_REQUEST, "The extracted sources exceed the storage limit.");
                }
                Files.createDirectories(out.getParent());
                Files.write(out, data);
            }
        } catch (java.util.zip.ZipException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "The file is not a valid zip archive.");
        }
        if (kept == 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    "No source files were found in the zip. BugLens reads code files such as .java, .py, .js and .ts.");
        }
        return unwrapSingleFolder(base);
    }

    /** Walks a project folder and returns every indexed source file. */
    public List<StoredFile> index(Path projectRoot) throws IOException {
        List<StoredFile> files = new ArrayList<>();
        Files.walkFileTree(projectRoot, new SimpleFileVisitor<>() {
            @Override
            public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) {
                return !dir.equals(projectRoot) && IGNORED_DIRS.contains(dir.getFileName().toString())
                        ? FileVisitResult.SKIP_SUBTREE : FileVisitResult.CONTINUE;
            }

            @Override
            public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) throws IOException {
                String rel = projectRoot.relativize(file).toString().replace('\\', '/');
                String language = Languages.detect(rel);
                if (language != null) {
                    byte[] data = Files.readAllBytes(file);
                    int lines = NotebookConverter.isNotebook(rel)
                            ? countLines(NotebookConverter.toScript(new String(data, StandardCharsets.UTF_8))
                                    .getBytes(StandardCharsets.UTF_8))
                            : countLines(data);
                    files.add(new StoredFile(rel, language, data.length, lines));
                }
                return FileVisitResult.CONTINUE;
            }
        });
        files.sort(Comparator.comparing(StoredFile::path));
        return files;
    }

    /**
     * Reads a project file, refusing any path that escapes the project folder.
     * Jupyter notebooks are returned as a Python script (one "# %%" block per cell).
     */
    public String read(String storagePath, String relativePath) {
        Path file = resolveInside(storagePath, relativePath);
        if (!Files.isRegularFile(file)) {
            throw ApiException.notFound("File " + relativePath);
        }
        try {
            String text = new String(Files.readAllBytes(file), StandardCharsets.UTF_8);
            return NotebookConverter.isNotebook(relativePath) ? NotebookConverter.toScript(text) : text;
        } catch (IOException e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not read " + relativePath);
        }
    }

    /** Overwrites a project file with new text, keeping a backup of the old version for undo. */
    public void write(Long projectId, String storagePath, String relativePath, String content) {
        Path file = resolveInside(storagePath, relativePath);
        if (!Files.isRegularFile(file)) {
            throw ApiException.notFound("File " + relativePath);
        }
        byte[] data = content.getBytes(StandardCharsets.UTF_8);
        if (data.length > limits.maxFileBytes()) {
            throw ApiException.badRequest("The new content is larger than the 1 MB file limit.");
        }
        try {
            Path backup = backupDir(projectId).resolve(System.currentTimeMillis() + "-" + encode(relativePath));
            Files.createDirectories(backup.getParent());
            Files.copy(file, backup);
            Files.write(file, data);
        } catch (IOException e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not save " + relativePath);
        }
    }

    /** Restores the most recent backup of a file. Returns false when there is nothing to undo. */
    public boolean revert(Long projectId, String storagePath, String relativePath) {
        Path file = resolveInside(storagePath, relativePath);
        String suffix = "-" + encode(relativePath);
        Path dir = backupDir(projectId);
        if (!Files.isDirectory(dir)) {
            return false;
        }
        try (Stream<Path> list = Files.list(dir)) {
            Path latest = list.filter(p -> p.getFileName().toString().endsWith(suffix))
                    .max(Comparator.comparing(p -> p.getFileName().toString()))
                    .orElse(null);
            if (latest == null) {
                return false;
            }
            Files.copy(latest, file, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            Files.delete(latest);
            return true;
        } catch (IOException e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not restore " + relativePath);
        }
    }

    public boolean hasBackup(Long projectId, String relativePath) {
        Path dir = backupDir(projectId);
        if (!Files.isDirectory(dir)) {
            return false;
        }
        String suffix = "-" + encode(relativePath);
        try (Stream<Path> list = Files.list(dir)) {
            return list.anyMatch(p -> p.getFileName().toString().endsWith(suffix));
        } catch (IOException e) {
            return false;
        }
    }

    public void deleteBackups(Long projectId) {
        deleteQuietly(backupDir(projectId));
    }

    private Path backupDir(Long projectId) {
        return root.resolve("_backups").resolve(String.valueOf(projectId));
    }

    private static String encode(String relativePath) {
        return relativePath.replace("/", "__");
    }

    private static Path resolveInside(String storagePath, String relativePath) {
        Path base = Path.of(storagePath).toAbsolutePath().normalize();
        Path file = base.resolve(relativePath).normalize();
        if (!file.startsWith(base)) {
            throw ApiException.notFound("File " + relativePath);
        }
        return file;
    }

    public void deleteQuietly(Path dir) {
        if (dir == null || !Files.exists(dir)) {
            return;
        }
        try (Stream<Path> walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder()).forEach(p -> {
                try {
                    Files.deleteIfExists(p);
                } catch (IOException e) {
                    log.warn("Could not delete {}", p);
                }
            });
        } catch (IOException e) {
            log.warn("Could not clean up {}", dir);
        }
    }

    // ------------------------------------------------------------------ helpers

    private boolean shouldSkip(String name) {
        String[] parts = name.split("/");
        for (int i = 0; i < parts.length - 1; i++) {
            if (IGNORED_DIRS.contains(parts[i])) {
                return true;
            }
        }
        String file = parts[parts.length - 1].toLowerCase(Locale.ROOT);
        return file.isEmpty() || IGNORED_FILES.contains(file) || file.endsWith(".min.js") || file.endsWith(".map")
                || Languages.detect(name) == null;
    }

    private static byte[] readLimited(InputStream in, long max) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        long read = 0;
        int n;
        while ((n = in.read(chunk)) != -1) {
            read += n;
            if (read > max) {
                return null; // too large to be useful source; skip it
            }
            buffer.write(chunk, 0, n);
        }
        return buffer.toByteArray();
    }

    private static boolean isBinary(byte[] data) {
        int check = Math.min(data.length, 8000);
        for (int i = 0; i < check; i++) {
            if (data[i] == 0) {
                return true;
            }
        }
        return false;
    }

    static int countLines(byte[] data) {
        if (data.length == 0) {
            return 0;
        }
        int lines = 0;
        for (byte b : data) {
            if (b == '\n') {
                lines++;
            }
        }
        return data[data.length - 1] == '\n' ? lines : lines + 1;
    }

    private static Path unwrapSingleFolder(Path base) throws IOException {
        Path current = base;
        for (int depth = 0; depth < 3; depth++) {
            try (Stream<Path> children = Files.list(current)) {
                List<Path> list = children.toList();
                if (list.size() == 1 && Files.isDirectory(list.get(0))) {
                    current = list.get(0);
                } else {
                    break;
                }
            }
        }
        return current;
    }
}
