package com.myschool.shared.pdf;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.shared.pdf.PdfRenderer.Pdf;
import com.myschool.shared.pdf.PdfRenderer.PdfException;
import com.myschool.shared.web.ApiProblemException;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpStatus;

/** ADR-0018: the engine, without any receipt. */
@ExtendWith(OutputCaptureExtension.class)
class PdfRendererTest {

    private static final PdfRenderer STRICT = PdfLayout.strictRenderer();

    // Fonts of the application only, embedded as subsets
    @Test
    void render_warmUp_fontsEmbedded() {
        Pdf pdf = STRICT.warm();

        String file = new String(pdf.content(), StandardCharsets.ISO_8859_1);
        assertThat(file).startsWith("%PDF-");
        assertThat(PdfLayout.pages(pdf.content())).isGreaterThan(1);
        assertThat(pdf.overflow()).isFalse();
        assertThat(fonts(file)).isNotEmpty().allMatch(name -> name.matches("[A-Z]{6}\\+Noto(Sans|NaskhArabic).*"));
        assertThat(file).contains("/FontFile2").doesNotContain("/Helvetica", "/Times", "/Symbol");
    }

    // A character without a drawing stops a test, and is only named in production, without the character
    @Test
    void render_missingGlyph_failsInTests_loggedWithoutContent(CapturedOutput output) {
        Map<String, Object> model = Map.of("arabic", false, "value", PdfText.of("Nom 漢 secret", false));

        assertThatThrownBy(() -> STRICT.render("test-text", model, "x"))
                .isInstanceOf(PdfException.class)
                .hasMessageContaining("glyphNotAvailable")
                .hasMessageNotContaining("secret");
        assertThat(new PdfRenderer(false, false, 2, Duration.ofSeconds(30))
                        .render("test-text", model, "x")
                        .content())
                .isNotEmpty();
        assertThat(output.getAll()).contains("pdf_problem", "glyphNotAvailable").doesNotContain("secret", "漢");
    }

    // Too many at the same time: a clear failure after the wait; the warm-up gives up at once; then it works again
    @Test
    void render_moreThanTheSlots_failsAfterTheWait() throws Exception {
        PdfRenderer one = new PdfRenderer(true, false, 1, Duration.ofMillis(100));
        Map<String, Object> model = Map.of("arabic", false, "value", PdfText.of("Texte", false));
        CountDownLatch started = new CountDownLatch(1);
        CountDownLatch go = new CountDownLatch(1);
        CompletableFuture<Boolean> first = CompletableFuture.supplyAsync(() -> one.render(
                "test-text",
                model,
                "x",
                agent -> {
                    started.countDown();
                    try {
                        go.await();
                    } catch (InterruptedException e) {
                        throw new IllegalStateException(e);
                    }
                },
                new ByteArrayOutputStream()));
        started.await();
        try {
            assertThatThrownBy(() -> one.render("test-text", model, "x"))
                    .isInstanceOfSatisfying(
                            ApiProblemException.class,
                            e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
            assertThat(one.warm()).isNull();
        } finally {
            go.countDown();
        }

        assertThat(first.join()).isFalse();
        assertThat(one.render("test-text", model, "x").content()).isNotEmpty();
    }

    // The font is read once for a word, not at each print
    @Test
    void outline_sameWord_calculatedOnce() {
        assertThat(PdfFonts.outline("ANNULÉ", false, 27)).isSameAs(PdfFonts.outline("ANNULÉ", false, 27));
        assertThat(PdfFonts.outline("ملغى", true, 34)).isSameAs(PdfFonts.outline("ملغى", true, 34));
    }

    // Every value is text: markup, quotes and control characters change nothing
    @Test
    void render_injection_printedAsText() {
        String attack =
                "</fo:block><fo:external-graphic src=\"file:///c:/x.png\"/> & 'a' <!DOCTYPE x> ${7*7} \u0001 ]]>";

        List<PdfLayout.Piece> pieces =
                PdfLayout.read(STRICT, "test-text", Map.of("arabic", false, "value", PdfText.of(attack, false)));

        assertThat(Normalizer.normalize(PdfLayout.text(pieces), Normalizer.Form.NFKC)
                        .replaceAll("\\s+", ""))
                .contains("</fo:block><fo:external-graphicsrc=\"file:///c:/x.png\"/>&'a'<!DOCTYPEx>${7*7}]]>");
    }

    // No address is read, except our fonts; no file is written
    @Test
    void resolver_onlyOwnFonts() throws Exception {
        PdfRenderer.OwnFontsOnly resolver = new PdfRenderer.OwnFontsOnly();

        assertThat(resolver.getResource(URI.create("myschool-font:///NotoSans-Bold.ttf")))
                .isNotNull();
        for (String uri : List.of(
                "file:///etc/passwd",
                "http://localhost/x",
                "myschool-font:///../application.yml",
                "myschool-font:///Other-Bold.ttf",
                "NotoSans-Bold.ttf")) {
            assertThatThrownBy(() -> resolver.getResource(URI.create(uri)))
                    .as(uri)
                    .isInstanceOf(java.io.IOException.class);
        }
        assertThatThrownBy(() -> resolver.getOutputStream(URI.create("file:///tmp/x")))
                .isInstanceOf(java.io.IOException.class);
    }

    // The rule of the spike: numbers, dates and Latin names keep their order inside an Arabic line
    @Test
    void render_arabicLine_numbersInOrder() {
        String line =
                "صك BIAT عدد 1204581 بتاريخ 05/10/2026 المبلغ 1 234 567,500 د.ت (Sami Ben Salah) 2026-2027 / 00042";

        List<PdfLayout.Piece> pieces =
                PdfLayout.read(STRICT, "test-text", Map.of("arabic", true, "value", PdfText.of(line, true)));

        String seen = PdfLayout.text(pieces);
        assertThat(seen)
                .contains("BIAT", "1204581", "05/10/2026", "1 234 567,500", "Sami Ben Salah", "2026-2027 / 00042");
        // the first word is on the right, the last one on the left
        assertThat(seen.indexOf("2026-2027")).isLessThan(seen.indexOf("Sami"));
        assertThat(seen.indexOf("Sami")).isLessThan(seen.indexOf("1 234"));
        assertThat(seen.indexOf("05/10/2026")).isLessThan(seen.indexOf("1204581"));
        assertThat(seen.indexOf("1204581")).isLessThan(seen.indexOf("BIAT"));
    }

    @Test
    void failure_messageWithoutContent() {
        assertThatThrownBy(() -> STRICT.render(
                        "test-broken", Map.of("arabic", false, "value", PdfText.of("secret", false)), "x"))
                .isInstanceOf(PdfException.class)
                .hasMessageNotContaining("secret")
                .satisfies(e -> assertThat(String.valueOf(e.getCause())).doesNotContain("secret"));
    }

    // ------------------------------------------------------------------------------------- text

    @Test
    void text_runs() {
        assertThat(PdfText.of("Reçu 2 222,000 du 05/10/2026", false).runs())
                .containsExactly(new PdfText.Run("Reçu 2\u00a0222,000 du 05/10/2026", false));
        assertThat(PdfText.of("المجموع 2 222,000 د.ت", true).runs())
                .containsExactly(
                        new PdfText.Run("المجموع ", false),
                        new PdfText.Run("2\u00a0222,000", true),
                        new PdfText.Run(" د.ت", false));
        assertThat(PdfText.of("(3 × 280,000)", true).runs())
                .extracting(PdfText.Run::text)
                .containsExactly("(", "3\u00a0×\u00a0280,000", ")");
        assertThat(PdfText.of(null, true).runs()).containsExactly(new PdfText.Run("", false));
        // two Latin runs with only signs between them stay two: an invisible mark keeps their order
        assertThat(PdfText.of("Sami · 00131", true).runs())
                .containsExactly(
                        new PdfText.Run("Sami", true),
                        new PdfText.Run("\u200f · ", false),
                        new PdfText.Run("00131", true));
        // a long Latin address can still be cut between two words
        assertThat(PdfText.of("Avenue Habib Bourguiba Tunis", true).runs())
                .containsExactly(new PdfText.Run("Avenue Habib Bourguiba Tunis", true));
        // a word longer than a line can be cut; marks of direction are dropped
        assertThat(PdfText.of("a".repeat(50), false).runs().getFirst().text()).contains("\u200b");
        assertThat(PdfText.of("a\u202eb", false).runs().getFirst().text()).isEqualTo("a b");
        assertThat(PdfText.of("secret", false).toString()).doesNotContain("secret");
    }

    static List<String> fonts(String file) {
        return java.util.regex.Pattern.compile("/BaseFont /([^\\s/]+)")
                .matcher(file)
                .results()
                .map(found -> found.group(1))
                .distinct()
                .toList();
    }
}
