package com.myschool.finance.internal.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * ADR-0030: an opening balance is a row of {@code installment} or {@code payment}. Every SQL statement on these tables
 * says which origin it reads, in the statement or in its comment: a new one without a choice would charge an old debt
 * twice, or put old money in today's cash desk.
 */
class OriginChoiceTest {

    private static final Path SOURCES = Path.of("src/main/java/com/myschool");
    private static final Pattern STATEMENT =
            Pattern.compile("\\b(FROM|JOIN|INTO|UPDATE) (payment|installment)\\b(?!_)");
    private static final Pattern BLANK_LINE = Pattern.compile("\\R\\s*\\R");

    @Test
    void statements_onInstallmentsAndPayments_sayTheirOrigin() throws IOException {
        List<String> statements;
        try (Stream<Path> files = Files.walk(SOURCES)) {
            statements = files.filter(file -> file.toString().endsWith(".java"))
                    .flatMap(file -> BLANK_LINE.splitAsStream(read(file)))
                    .filter(block -> STATEMENT.matcher(block).find())
                    .toList();
        }

        assertThat(statements).hasSizeGreaterThan(30);
        assertThat(statements).allSatisfy(block -> assertThat(block).containsIgnoringCase("origin"));
    }

    private static String read(Path file) {
        try {
            return Files.readString(file);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
