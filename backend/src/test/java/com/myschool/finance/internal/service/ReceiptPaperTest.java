package com.myschool.finance.internal.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.finance.internal.domain.PaymentMeans.Status;
import com.myschool.finance.internal.service.ReceiptContent.Child;
import com.myschool.finance.internal.service.ReceiptContent.FeeLine;
import com.myschool.finance.internal.service.ReceiptContent.Means;
import com.myschool.finance.internal.service.ReceiptPaper.State;
import com.myschool.finance.internal.service.ReceiptPaper.Stopped;
import com.myschool.shared.pdf.PdfLayout;
import com.myschool.shared.pdf.PdfLayout.Piece;
import com.myschool.shared.pdf.PdfRenderer;
import com.myschool.shared.pdf.PdfRenderer.Pdf;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** F-105 AC-44 to AC-52: what is on the paper, and where, in both languages. */
class ReceiptPaperTest {

    private static final PdfRenderer RENDERER = PdfLayout.strictRenderer();
    private static final State ORIGINAL = new State(42, false, false, Map.of());
    /** Half of an A4, in millimetres. */
    private static final double HALF = 148.5;

    // AC-44, AC-45, AC-46: the example of the spec, in French
    @Test
    void french_example_everythingOnTwoCopies() {
        List<Piece> pieces = layout(example(), ORIGINAL, false);

        List<String> top = half(pieces, true);
        assertThat(String.join("\n", top))
                .contains(
                        "Collège Ennasr",
                        "12, rue des Jasmins, 2037 Ariana",
                        "Tél. 71 000 222",
                        "Société Les Oliviers · MF 0000000/X/A/M/000",
                        "REÇU DE PAIEMENT",
                        "N° 2026-2027 / 00042",
                        "Payé le 20/09/2026",
                        "Enregistré le 21/09/2026",
                        "Reçu de : Sami Ben Salah",
                        "Deux mille deux cent vingt-deux dinars",
                        "2 222,000 DT",
                        "Chèque BIAT n° 1204581 du 05/10/2026",
                        "Meriem Ben Salah · 00131",
                        "Frais d’inscription, 2026-2027",
                        "Scolarité, septembre à novembre (3 × 280,000)",
                        "840,000",
                        "Scolarité, décembre (partie de 280,000)",
                        "Reçu par",
                        "Secrétaire A",
                        "Signature",
                        "Cachet",
                        "Chèques et traites : sous réserve d’encaissement.",
                        "Exemplaire de la famille")
                .doesNotContain("DUPLICATA", "ANNULÉ", "Avoir");
        // the two copies are the same, but for one small line
        List<String> bottom = half(pieces, false);
        assertThat(bottom.stream()
                        .map(line -> line.replace("Exemplaire de l’école", "Exemplaire de la famille"))
                        .toList())
                .isEqualTo(top);
        assertThat(pieces).allMatch(piece -> piece.page() == 1);
    }

    // AC-47: right to left; Latin digits; numbers, dates and Latin names in their order
    @Test
    void arabic_example_rightToLeft_numbersInOrder() {
        List<Piece> pieces = layout(example(), ORIGINAL, true);

        String top = String.join("\n", half(pieces, true));
        assertThat(top)
                .contains(
                        "2026-2027 / 00042",
                        "20/09/2026",
                        "2 222,000",
                        "BIAT",
                        "1204581",
                        "05/10/2026",
                        "3 × 280,000",
                        "0000000/X/A/M/000",
                        "71 000 222",
                        "840,000",
                        // staff have one name (gap 7)
                        "Secrétaire A");
        // Latin digits only (ADR-0004), and nothing French but names
        assertThat(top).doesNotContainPattern("[\\u0660-\\u0669]").doesNotContain("Reçu", "Scolarité", "Cachet");
        // mirrored: the number of the receipt is on the left, the name of the school on the right of it
        assertThat(x(pieces, "2026-2027 / 00042")).isLessThan(80);
        assertThat(x(layout(example(), ORIGINAL, false), "2026-2027 / 00042")).isGreaterThan(110);
        String line = half(pieces, true).stream()
                .filter(text -> text.contains("1204581"))
                .findFirst()
                .orElseThrow();
        assertThat(line.indexOf("05/10/2026")).isLessThan(line.indexOf("1204581"));
        assertThat(line.indexOf("1204581")).isLessThan(line.indexOf("BIAT"));
    }

    // AC-49, AC-50: words in a frame, and under the cheque concerned; the total does not change
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void duplicate_cancelled_rejected_returned(boolean arabic) {
        State state = new State(
                42,
                true,
                true,
                Map.of(
                        2,
                        new Stopped(Status.REJECTED, LocalDate.of(2026, 10, 8)),
                        3,
                        new Stopped(Status.RETURNED, LocalDate.of(2026, 11, 9))));
        ReceiptPaper paper = paper(example(), state, arabic);

        assertThat(paper.stamps()).hasSize(2);
        assertThat(paper.mark()).startsWith("M");
        assertThat(paper.frame()).startsWith("M");
        // a live payment has no mark to calculate
        assertThat(paper(example(), ORIGINAL, arabic).mark()).isEmpty();
        assertThat(paper.means()).hasSize(6);
        String text = PdfLayout.text(PdfLayout.read(RENDERER, "receipt", Map.of("r", paper)));
        assertThat(text).contains("08/10/2026", "09/11/2026", "2 222,000");
        if (!arabic) {
            assertThat(text).contains("DUPLICATA", "ANNULÉ", "REJETÉ le 08/10/2026", "RENDU le 09/11/2026");
        }
        Pdf marked = render(paper);
        assertThat(marked.overflow()).isFalse();
        assertThat(PdfLayout.pages(marked.content())).isEqualTo(1);
    }

    // AC-51: without a tax ID nothing is said about it; AC-10: credit is named; no cheque, no reserve
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void cashOnly_noTaxId_credit(boolean arabic) {
        ReceiptContent content = content(
                school("Collège Ennasr", "إعدادية النصر", "12, rue des Jasmins"),
                null,
                List.of(new Means(1, "CASH", "300.000", null, null, null, null)),
                List.of(),
                "300.000",
                "300.000");

        String text = PdfLayout.text(layout(content, ORIGINAL, arabic));

        assertThat(text).contains("300,000");
        if (arabic) {
            assertThat(text).doesNotContain("م.ج");
        } else {
            assertThat(text)
                    .contains("Avoir de la famille, pas encore utilisé", "Trois cents dinars")
                    .doesNotContain("MF", "sous réserve");
        }
    }

    // AC-46: more than 7 means or 11 lines of fees: each copy on its own page; a very long one goes on
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void long_onePagePerCopy(boolean arabic) {
        assertThat(PdfLayout.pages(print(means(7), arabic))).isEqualTo(1);
        assertThat(PdfLayout.pages(print(means(8), arabic))).isEqualTo(2);
        // 1 child + 10 lines, then 11
        assertThat(PdfLayout.pages(print(fees(1, 10), arabic))).isEqualTo(1);
        assertThat(PdfLayout.pages(print(fees(1, 11), arabic))).isEqualTo(2);

        List<Piece> pieces = layout(fees(6, 21), ORIGINAL, arabic);
        int pages = pieces.stream().mapToInt(Piece::page).max().orElseThrow();
        assertThat(pages).isEven().isBetween(4, 8);
        // every line is printed twice, and every page has the number of the receipt
        assertThat(PdfLayout.text(pieces).split("77,001", -1)).hasSize(6 * 2 + 1);
        for (int page = 1; page <= pages; page++) {
            assertThat(String.join("\n", PdfLayout.lines(pieces, page))).contains("2026-2027 / 00042");
        }
    }

    // Very long names, addresses and words: never over the edge, never on the other copy
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void veryLongTexts_staysInside(boolean arabic) {
        String longFr = "Établissement Privé d’Enseignement ".repeat(6).strip();
        String longAr = "المؤسسة التربوية الخاصة ".repeat(8).strip();
        ReceiptContent content = content(
                school(longFr, longAr, "Avenue de la République, immeuble des Palmiers, ".repeat(6)),
                "0000000/X/A/M/000",
                List.of(
                        new Means(1, "CHEQUE", "1000.000", "B".repeat(100), "9".repeat(50), day(5), null),
                        new Means(2, "TRANSFER", "1000.000", null, "W".repeat(50), day(6), null)),
                List.of(new Child(
                        UUID.randomUUID(),
                        "M".repeat(20),
                        "Lemaitre-".repeat(11),
                        "Anne ".repeat(20).strip(),
                        "بن عبد الرحمان ".repeat(6).strip(),
                        "عبد".repeat(33),
                        List.of(line("TUITION", "2026-09", "2026-09", "2000.000", "2000.000", null)))),
                "0.000",
                "2000.000");

        ReceiptPaper paper = paper(content, ORIGINAL, arabic);
        Pdf half = render(paper);
        assertThat(half.overflow()).as("does not fit on half a page").isTrue();
        byte[] printed = print(content, arabic);

        assertThat(PdfLayout.pages(printed)).isEqualTo(2);
        List<Piece> pieces = PdfLayout.read(RENDERER, "receipt", Map.of("r", paper.onFullPages()));
        assertThat(pieces).allSatisfy(piece -> {
            assertThat(piece.x()).as(piece.text()).isBetween(9.0, 201.0);
            assertThat(piece.y()).as(piece.text()).isBetween(9.0, 292.0);
        });
    }

    // Markup in a name is a name
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void injection_printedAsText(boolean arabic) {
        String attack = "<fo:block>A</fo:block> & \"B\" ${x}";
        ReceiptContent content = content(
                school(attack, attack, "'rue' ]]>"),
                "0000000/X/A/M/000",
                List.of(new Means(1, "TRANSFER", "1.000", null, "<b>&amp;", day(5), null)),
                List.of(),
                "1.000",
                "1.000");

        String text = PdfLayout.text(layout(content, ORIGINAL, arabic)).replaceAll("\\s", "");

        assertThat(text).contains("amp").contains("fo:block");
        if (!arabic) {
            assertThat(text).contains("<fo:block>A</fo:block>&\"B\"${x}", "'rue']]>", "<b>&amp;");
        }
    }

    // AC-52: a name missing in one language: the other one, then the one added later; one already there never changes
    @Test
    void names_missing_otherLanguageThenAdded() {
        Child child = example().children().getFirst();
        Child noArabic =
                new Child(child.studentId(), child.matricule(), "Ben Salah", "Meriem", null, null, child.lines());
        ReceiptContent content = content(
                school("Collège Ennasr", null, null), null, example().means(), List.of(noArabic), "0.000", "2222.000");

        ReceiptNames missing = new ReceiptNames(content, true, Map.of());
        assertThat(missing.schoolNameMissing()).isTrue();
        assertThat(new ReceiptNames(content, false, Map.of()).schoolNameMissing())
                .isFalse();
        assertThat(missing.child(noArabic)).isEqualTo("Meriem Ben Salah");
        Map<String, String> added = Map.of(
                "school:ar",
                "إعدادية النصر",
                "student:" + child.studentId() + ":ar",
                "مريم بن صالح",
                "school:fr",
                "Autre");
        ReceiptNames later = new ReceiptNames(content, true, ReceiptNames.parse(ReceiptNames.json(added)));
        assertThat(later.schoolNameMissing()).isFalse();
        assertThat(later.school()).isEqualTo("إعدادية النصر");
        assertThat(later.child(noArabic)).isEqualTo("مريم بن صالح");
        // frozen: "Autre" is not looked at
        assertThat(new ReceiptNames(content, false, added).school()).isEqualTo("Collège Ennasr");
        // an Arabic name on the French paper has its letters
        ReceiptContent arabicOnly = content(
                school("Collège Ennasr", null, null),
                null,
                example().means(),
                List.of(new Child(child.studentId(), "00131", null, null, "بن صالح", "مريم", child.lines())),
                "0.000",
                "2222.000");
        assertThat(print(arabicOnly, false)).isNotEmpty();
    }

    // Periods of another school year say their year; terms have a name
    @Test
    void periods_termsAndOtherYears() {
        ReceiptContent content = content(
                school("Collège Ennasr", null, null),
                null,
                List.of(new Means(1, "CASH", "4.000", null, null, null, null)),
                List.of(new Child(
                        UUID.randomUUID(),
                        "1",
                        "Ben Salah",
                        "Meriem",
                        null,
                        null,
                        List.of(
                                line("OTHER", "T1", "T1", "1.000", "1.000", null),
                                line("OTHER", "T2", "T2", "1.000", "1.000", null),
                                other("2025-2026", "2026-05", "2026-06", "2.000"),
                                other("2025-2026", "ONCE", "ONCE", "1.000")))),
                "0.000",
                "4.000");

        assertThat(PdfLayout.text(layout(content, ORIGINAL, false)))
                .contains(
                        "Scolarité, 1er trimestre",
                        "Scolarité, 2e trimestre",
                        "Scolarité, mai 2026 à juin 2026",
                        "Scolarité, 2025-2026");
    }

    // ADR-0018: fonts of the application; no name in the properties
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void file_fontsAndProperties(boolean arabic) {
        String file = new String(print(example(), arabic), StandardCharsets.ISO_8859_1);

        assertThat(file).contains("/FontFile2", arabic ? "NotoNaskhArabic" : "NotoSans");
        assertThat(file).doesNotContain("/Helvetica", "Salah", "Meriem", "Ennasr");
    }

    // AC-61: 20 means and 120 installments, the first receipt after the warm-up of the server
    @Test
    void speed_twentyMeansAndManyLines() {
        ReceiptContent content = content(
                school("Collège Ennasr", "إعدادية النصر", "12, rue des Jasmins"),
                "0000000/X/A/M/000",
                means(20).means(),
                fees(6, 20).children(),
                "0.000",
                "9240.120");
        PdfLayout.warm(RENDERER);

        // the best of three: the time of the code, not of a machine that is busy or out of memory
        Duration best = Duration.ofDays(1);
        for (int i = 0; i < 3; i++) {
            Instant start = Instant.now();
            print(content, true);
            Duration time = Duration.between(start, Instant.now());
            best = time.compareTo(best) < 0 ? time : best;
        }
        assertThat(best).isLessThan(Duration.ofSeconds(3));
    }

    // ------------------------------------------------------------------------------------- files to look at

    /** {@code -Dreceipts.out=<folder>}: the example of the spec, in every state, for a person to read. */
    @Test
    @EnabledIfSystemProperty(named = "receipts.out", matches = ".+")
    void writeSamples() throws IOException {
        Path folder = Files.createDirectories(Path.of(System.getProperty("receipts.out")));
        Map<Integer, Stopped> rejected = Map.of(2, new Stopped(Status.REJECTED, LocalDate.of(2026, 10, 8)));
        for (boolean arabic : new boolean[] {false, true}) {
            String suffix = arabic ? "-ar.pdf" : "-fr.pdf";
            Files.write(folder.resolve("original" + suffix), print(example(), ORIGINAL, arabic));
            Files.write(
                    folder.resolve("annule" + suffix), print(example(), new State(42, true, true, Map.of()), arabic));
            Files.write(
                    folder.resolve("cheque-rejete" + suffix),
                    print(example(), new State(42, true, false, rejected), arabic));
            Files.write(folder.resolve("long" + suffix), print(longExample(), ORIGINAL, arabic));
        }
    }

    // ---------------------------------------------------------------------------------- helpers

    private static ReceiptPaper paper(ReceiptContent content, State state, boolean arabic) {
        return ReceiptPaper.of(content, new ReceiptNames(content, arabic, Map.of()), state, arabic);
    }

    private static List<Piece> layout(ReceiptContent content, State state, boolean arabic) {
        return PdfLayout.read(RENDERER, "receipt", Map.of("r", paper(content, state, arabic)));
    }

    private static Pdf render(ReceiptPaper paper) {
        return RENDERER.render("receipt", Map.of("r", paper), "Reçu 2026-2027 / 00042");
    }

    private static byte[] print(ReceiptContent content, boolean arabic) {
        return print(content, ORIGINAL, arabic);
    }

    private static byte[] print(ReceiptContent content, State state, boolean arabic) {
        ReceiptPaper paper = paper(content, state, arabic);
        Pdf pdf = render(paper);
        return pdf.overflow() && paper.half() ? render(paper.onFullPages()).content() : pdf.content();
    }

    private static List<String> half(List<Piece> pieces, boolean top) {
        return PdfLayout.lines(
                pieces.stream().filter(piece -> piece.y() < HALF == top).toList(), 1);
    }

    private static double x(List<Piece> pieces, String text) {
        return pieces.stream()
                .filter(piece -> piece.text().replace('\u00a0', ' ').contains(text))
                .mapToDouble(Piece::x)
                .findFirst()
                .orElseThrow();
    }

    private static ReceiptContent.School school(String fr, @Nullable String ar, @Nullable String address) {
        return new ReceiptContent.School(
                UUID.randomUUID(), fr, ar, address, ar == null ? null : "12 نهج الياسمين، 2037 أريانة", "+21671000222");
    }

    private static ReceiptContent content(
            ReceiptContent.School school,
            @Nullable String taxId,
            List<Means> means,
            List<Child> children,
            String credit,
            String total) {
        return new ReceiptContent(
                school,
                new ReceiptContent.Organization(
                        UUID.randomUUID(), "Société Les Oliviers", "شركة الزياتين للتربية", taxId),
                "2026-2027",
                new ReceiptContent.Payer(UUID.randomUUID(), "Ben Salah", "Sami", "بن صالح", "سامي"),
                LocalDate.of(2026, 9, 20),
                LocalDate.of(2026, 9, 21),
                total,
                means,
                children,
                credit,
                new ReceiptContent.Person(UUID.randomUUID(), "Secrétaire A"));
    }

    /** The example of the spec. */
    private static ReceiptContent example() {
        return content(
                school("Collège Ennasr", "إعدادية النصر", "12, rue des Jasmins, 2037 Ariana"),
                "0000000/X/A/M/000",
                List.of(
                        new Means(1, "CASH", "900.000", null, null, null, null),
                        new Means(2, "CHEQUE", "622.000", "BIAT", "1204581", day(5), null),
                        new Means(3, "CHEQUE", "700.000", "BIAT", "1204582", LocalDate.of(2026, 11, 5), null)),
                List.of(
                        child(
                                "00131",
                                "Meriem",
                                "مريم",
                                List.of(
                                        line("REGISTRATION", "ONCE", "ONCE", "150.000", "150.000", null),
                                        line("TUITION", "2026-09", "2026-11", "280.000", "840.000", null),
                                        line("TUITION", "2026-12", "2026-12", "146.000", "146.000", "280.000"))),
                        child(
                                "00132",
                                "Yassine",
                                "ياسين",
                                List.of(
                                        line("REGISTRATION", "ONCE", "ONCE", "150.000", "150.000", null),
                                        line("TUITION", "2026-09", "2026-11", "252.000", "756.000", null),
                                        line("SERVICE", "2026-10", "2026-11", "90.000", "180.000", null)))),
                "0.000",
                "2222.000");
    }

    /** Ten means and a whole year for both children, with a part left as credit. */
    private static ReceiptContent longExample() {
        List<Means> means = new ArrayList<>(List.of(new Means(1, "CASH", "900.000", null, null, null, null)));
        for (int i = 2; i <= 9; i++) {
            means.add(new Means(
                    i, "CHEQUE", "650.000", "BIAT", String.valueOf(1204579 + i), day(5).plusMonths(i - 2L), null));
        }
        means.add(new Means(10, "BILL_OF_EXCHANGE", "700.000", null, null, LocalDate.of(2027, 6, 5), null));
        return content(
                example().establishment(),
                "0000000/X/A/M/000",
                means,
                List.of(
                        child(
                                "00131",
                                "Meriem",
                                "مريم",
                                List.of(
                                        line("REGISTRATION", "ONCE", "ONCE", "150.000", "150.000", null),
                                        line("TUITION", "2026-09", "2027-06", "280.000", "2800.000", null))),
                        child(
                                "00132",
                                "Yassine",
                                "ياسين",
                                List.of(
                                        line("REGISTRATION", "ONCE", "ONCE", "150.000", "150.000", null),
                                        line("TUITION", "2026-09", "2027-06", "252.000", "2520.000", null),
                                        line("SERVICE", "2026-10", "2027-06", "90.000", "810.000", null)))),
                "370.000",
                "6800.000");
    }

    private static ReceiptContent means(int count) {
        return content(
                school("Collège Ennasr", "إعدادية النصر", "12, rue des Jasmins"),
                "0000000/X/A/M/000",
                IntStream.rangeClosed(1, count)
                        .mapToObj(i ->
                                new Means(i, "CHEQUE", "1.000", "BIAT", "12045" + (10 + i), day(5).plusMonths(i), null))
                        .toList(),
                List.of(),
                count + ".000",
                count + ".000");
    }

    private static ReceiptContent fees(int children, int lines) {
        BigDecimal one = new BigDecimal("77.000");
        List<Child> all = IntStream.range(0, children)
                .mapToObj(c -> child(
                        "0010" + c,
                        "Meriem",
                        "مريم",
                        IntStream.range(0, lines)
                                .mapToObj(i -> line(
                                        "TUITION",
                                        "2026-1" + i % 3,
                                        "2026-1" + i % 3,
                                        one.add(new BigDecimal(i).movePointLeft(3))
                                                .toPlainString(),
                                        one.add(new BigDecimal(i).movePointLeft(3))
                                                .toPlainString(),
                                        null))
                                .toList()))
                .toList();
        return content(
                school("Collège Ennasr", "إعدادية النصر", "12, rue des Jasmins"),
                "0000000/X/A/M/000",
                List.of(new Means(1, "CASH", "9240.000", null, null, null, null)),
                all,
                "0.000",
                "9240.000");
    }

    private static Child child(String matricule, String fr, String ar, List<FeeLine> lines) {
        return new Child(UUID.randomUUID(), matricule, "Ben Salah", fr, "بن صالح", ar, lines);
    }

    private static FeeLine line(
            String kind, String first, String last, String amount, String total, @Nullable String installment) {
        String fr = switch (kind) {
            case "REGISTRATION" -> "Frais d’inscription";
            case "SERVICE" -> "Cantine";
            default -> "Scolarité";
        };
        String ar = switch (kind) {
            case "REGISTRATION" -> "معلوم الترسيم";
            case "SERVICE" -> "المطعم المدرسي";
            default -> "معلوم الدراسة";
        };
        int periods = first.equals(last)
                ? 1
                : new BigDecimal(total).divide(new BigDecimal(amount)).intValueExact();
        return new FeeLine(
                UUID.randomUUID(), kind, "2026-2027", fr, ar, first, last, periods, amount, total, installment);
    }

    private static FeeLine other(String year, String first, String last, String total) {
        return new FeeLine(UUID.randomUUID(), "TUITION", year, "Scolarité", null, first, last, 1, total, total, null);
    }

    private static LocalDate day(int day) {
        return LocalDate.of(2026, 10, day);
    }
}
