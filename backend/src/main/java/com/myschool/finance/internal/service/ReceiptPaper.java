package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.OpeningBalances;
import com.myschool.finance.internal.domain.PaymentMeans.Method;
import com.myschool.finance.internal.domain.PaymentMeans.Status;
import com.myschool.finance.internal.service.ReceiptContent.Child;
import com.myschool.finance.internal.service.ReceiptContent.FeeLine;
import com.myschool.finance.internal.service.ReceiptContent.Means;
import com.myschool.shared.pdf.PdfFonts;
import com.myschool.shared.pdf.PdfFonts.Outline;
import com.myschool.shared.pdf.PdfText;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;

/**
 * The receipt as it is printed: what the template {@code receipt} shows, in one language (F-105 AC-44 to AC-52, screen
 * 6). Pure: made from the frozen content, the names added later, and what happened to the payment since. Latin digits
 * in both languages (ADR-0004). Holds names: never logged.
 *
 * @param half both copies on one page; false = one page or more for each
 * @param stamps "DUPLICATA", "ANNULÉ": words in a frame beside the title
 * @param mark outline of "ANNULÉ" across the page, {@code frame} around it; empty when not cancelled
 */
record ReceiptPaper(
        boolean arabic,
        boolean half,
        boolean cancelled,
        PdfText school,
        List<PdfText> header,
        PdfText title,
        List<PdfText> stamps,
        PdfText number,
        List<PdfText> dates,
        PdfText payerLabel,
        PdfText payer,
        PdfText sumLabel,
        PdfText sumInWords,
        PdfText total,
        PdfText meansTitle,
        List<Row> means,
        PdfText feesTitle,
        List<Row> fees,
        PdfText receivedByLabel,
        PdfText receivedBy,
        PdfText signature,
        PdfText stamp,
        PdfText reserve,
        List<PdfText> copies,
        String mark,
        String frame) {

    /** More than that on one side: each copy gets its own page (screen 6). */
    private static final int MEANS_ON_HALF = 7;

    private static final int FEES_ON_HALF = 11;

    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy", Locale.ROOT);

    private static final List<String> MONTHS_FR = List.of(
            "janvier",
            "février",
            "mars",
            "avril",
            "mai",
            "juin",
            "juillet",
            "août",
            "septembre",
            "octobre",
            "novembre",
            "décembre");
    /** As they are said in Tunisia. */
    private static final List<String> MONTHS_AR = List.of(
            "جانفي", "فيفري", "مارس", "أفريل", "ماي", "جوان", "جويلية", "أوت", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر");

    private static final List<String> TERMS_AR = List.of("الأول", "الثاني", "الثالث");

    /**
     * @param amount null = the label takes the whole line
     * @param heading stays on the same page as the next row
     */
    record Row(PdfText label, @Nullable PdfText amount, boolean bold, boolean ruled, boolean heading) {}

    /**
     * What the frozen copy does not hold (AC-49, AC-50).
     *
     * @param stopped cheques and traites rejected or returned, by line number
     */
    record State(int number, boolean duplicate, boolean cancelled, Map<Integer, Stopped> stopped) {}

    record Stopped(Status status, LocalDate date) {}

    /** @param names see {@link ReceiptNames}: the best name for the language */
    static ReceiptPaper of(ReceiptContent content, ReceiptNames names, State state, boolean arabic) {
        Writer w = new Writer(arabic);
        List<Row> means = w.means(content, state);
        List<Row> fees = w.fees(content, names);
        Outline word = state.cancelled()
                ? PdfFonts.outline(arabic ? "ملغى" : "ANNULÉ", arabic, arabic ? 34 : 27)
                : new Outline("", 0, 0);
        double x = word.width() / 2 + 8;
        double y = word.height() / 2 + 5;
        return new ReceiptPaper(
                arabic,
                means.size() - 1 <= MEANS_ON_HALF && fees.size() <= FEES_ON_HALF,
                state.cancelled(),
                w.text(names.school()),
                w.header(content, names),
                w.text("REÇU DE PAIEMENT", "وصل خلاص"),
                Stream.of(
                                state.cancelled() ? w.text("ANNULÉ", "ملغى") : null,
                                state.duplicate() ? w.text("DUPLICATA", "نسخة ثانية") : null)
                        .filter(java.util.Objects::nonNull)
                        .toList(),
                w.text(w.pick("N° ", "عدد ") + content.yearLabel() + " / "
                        + String.format(Locale.ROOT, "%05d", state.number())),
                List.of(
                        w.text(w.pick("Payé le ", "تاريخ الدفع ") + DATE.format(content.paymentDate())),
                        w.text(w.pick("Enregistré le ", "تاريخ التسجيل ") + DATE.format(content.recordedOn()))),
                w.text("Reçu de :", "قبضنا من :"),
                w.text(names.payer()),
                w.text("La somme de :", "مبلغا قدره :"),
                w.text(
                        arabic
                                ? ArabicAmount.words(new BigDecimal(content.total()))
                                : FrenchAmount.words(new BigDecimal(content.total()))),
                w.text(w.currency(content.total())),
                w.text("Moyens de paiement", "وسائل الدفع"),
                means,
                w.text("Ce paiement règle", "يخص هذا الدفع"),
                fees,
                w.text("Reçu par", "قبضه"),
                w.text(content.receivedBy().displayName()),
                w.text("Signature", "الإمضاء"),
                w.text("Cachet", "الختم"),
                content.means().stream()
                                .anyMatch(item -> Method.valueOf(item.method()).hasStatus())
                        ? w.text(
                                "Chèques et traites : sous réserve d’encaissement.",
                                "الصكوك والكمبيالات: بشرط الاستخلاص الفعلي.")
                        : w.text(""),
                List.of(
                        w.text("Exemplaire de la famille", "نسخة العائلة"),
                        w.text("Exemplaire de l’école", "نسخة المدرسة")),
                word.path(),
                state.cancelled() ? String.format(Locale.ROOT, "M%.1f %.1fH%.1fV%.1fH%.1fZ", -x, -y, x, y, -x) : "");
    }

    /** Each copy on its own page: something did not fit. */
    ReceiptPaper onFullPages() {
        return new ReceiptPaper(
                arabic,
                false,
                cancelled,
                school,
                header,
                title,
                stamps,
                number,
                dates,
                payerLabel,
                payer,
                sumLabel,
                sumInWords,
                total,
                meansTitle,
                means,
                feesTitle,
                fees,
                receivedByLabel,
                receivedBy,
                signature,
                stamp,
                reserve,
                copies,
                mark,
                frame);
    }

    // read by the template, so public
    public String fonts() {
        return arabic ? PdfFonts.ARABIC + "," + PdfFonts.LATIN : PdfFonts.LATIN + "," + PdfFonts.ARABIC;
    }

    public String writingMode() {
        return arabic ? "rl-tb" : "lr-tb";
    }

    public String language() {
        return arabic ? "ar" : "fr";
    }

    @Override
    public String toString() {
        return "ReceiptPaper[redacted]";
    }

    // ------------------------------------------------------------------------------------- words

    /** The texts of one language. */
    private record Writer(boolean arabic) {

        String pick(String french, String arabicText) {
            return arabic ? arabicText : french;
        }

        PdfText text(@Nullable String value) {
            return PdfText.of(value, arabic);
        }

        PdfText text(String french, String arabicText) {
            return text(pick(french, arabicText));
        }

        List<PdfText> header(ReceiptContent content, ReceiptNames names) {
            var school = content.establishment();
            String address = Optional.ofNullable(arabic ? school.addressAr() : school.addressFr())
                    .orElse(arabic ? school.addressFr() : school.addressAr());
            String taxId = content.organization().taxId();
            return Stream.of(
                            address,
                            school.phone() == null ? null : pick("Tél. ", "الهاتف ") + phone(school.phone()),
                            // AC-51: without a tax ID the paper does not mention it
                            names.organization() + (taxId == null ? "" : " · " + pick("MF ", "م.ج ") + taxId))
                    .filter(line -> line != null && !line.isBlank())
                    .map(this::text)
                    .toList();
        }

        List<Row> means(ReceiptContent content, State state) {
            List<Row> rows = new ArrayList<>();
            for (Means item : content.means()) {
                rows.add(new Row(text(describe(item)), text(money(item.amount())), false, false, false));
                Stopped stopped = state.stopped().get(item.lineNo());
                if (stopped != null) {
                    String word = stopped.status() == Status.REJECTED
                            ? pick("REJETÉ le ", "مرفوض بتاريخ ")
                            : pick("RENDU le ", "مُرجع بتاريخ ");
                    rows.add(new Row(text(word + DATE.format(stopped.date())), null, true, false, false));
                }
            }
            rows.add(new Row(text("Total", "المجموع"), text(currency(content.total())), true, true, false));
            return rows;
        }

        private String describe(Means item) {
            Method method = Method.valueOf(item.method());
            String name = switch (method) {
                case CASH -> pick("Espèces", "نقدا");
                case CHEQUE -> pick("Chèque", "صك");
                case BILL_OF_EXCHANGE -> pick("Traite", "كمبيالة");
                case TRANSFER -> pick("Virement", "تحويل بنكي");
            };
            boolean transfer = method == Method.TRANSFER;
            boolean bill = method == Method.BILL_OF_EXCHANGE;
            return Stream.of(
                            name,
                            item.bank(),
                            item.number() == null
                                    ? null
                                    : (transfer ? pick("réf. ", "مرجع ") : pick("n° ", "عدد ")) + item.number(),
                            item.date() == null
                                    ? null
                                    : (bill ? pick("à échéance du ", "تستحق في ") : pick("du ", "بتاريخ "))
                                            + DATE.format(item.date()))
                    .filter(java.util.Objects::nonNull)
                    .collect(Collectors.joining(" "));
        }

        List<Row> fees(ReceiptContent content, ReceiptNames names) {
            List<Row> rows = new ArrayList<>();
            for (Child child : content.children()) {
                rows.add(new Row(text(names.child(child) + " · " + child.matricule()), null, true, false, true));
                for (FeeLine line : child.lines()) {
                    // an opening balance is from before the first month billed: it has no period (F-110)
                    boolean opening = line.firstPeriod().equals(OpeningBalances.PERIOD);
                    String label = names.fee(line)
                            + (opening ? "" : pick(", ", "، ") + period(line, content.yearLabel()))
                            + (line.periods() > 1 ? " (" + line.periods() + " × " + money(line.amount()) + ")" : "")
                            + (line.installmentAmount() == null
                                    ? ""
                                    : pick(" (partie de ", " (جزء من ") + money(line.installmentAmount()) + ")");
                    rows.add(new Row(text(label), text(money(line.total())), false, false, false));
                }
            }
            if (new BigDecimal(content.credit()).signum() > 0) {
                rows.add(new Row(
                        text("Avoir de la famille, pas encore utilisé", "رصيد دائن للعائلة لم يُستعمل بعد"),
                        text(money(content.credit())),
                        true,
                        !rows.isEmpty(),
                        false));
            }
            return rows;
        }

        /** Of another school year than the receipt: with its year. */
        private String period(FeeLine line, String receiptYear) {
            Optional<YearMonth> first = FeePeriods.parse(line.firstPeriod());
            boolean otherYear = !line.yearLabel().equals(receiptYear);
            if (first.isPresent()) {
                YearMonth last = FeePeriods.parse(line.lastPeriod()).orElseThrow();
                String from = month(first.get(), otherYear);
                return first.get().equals(last)
                        ? from
                        : pick(from + " à " + month(last, otherYear), "من " + from + " إلى " + month(last, otherYear));
            }
            if (line.firstPeriod().equals(FeePeriods.ONCE)) {
                return line.yearLabel();
            }
            int term = Integer.parseInt(line.firstPeriod().substring(1));
            String name = arabic
                    ? "الثلاثي " + (term <= TERMS_AR.size() ? TERMS_AR.get(term - 1) : String.valueOf(term))
                    : term + (term == 1 ? "er" : "e") + " trimestre";
            return otherYear ? name + " " + line.yearLabel() : name;
        }

        private String month(YearMonth month, boolean withYear) {
            return (arabic ? MONTHS_AR : MONTHS_FR).get(month.getMonthValue() - 1)
                    + (withYear ? " " + month.getYear() : "");
        }

        /** {@code 2 222,000}: a comma, and a no-break space between the thousands. */
        private static String money(String amount) {
            String[] parts = new BigDecimal(amount)
                    .setScale(PlanPrices.MONEY_SCALE)
                    .toPlainString()
                    .split("\\.");
            return parts[0].replaceAll("(?<=\\d)(?=(\\d{3})+$)", "\u00a0") + "," + parts[1];
        }

        private String currency(String amount) {
            return money(amount) + pick("\u00a0DT", " د.ت");
        }

        /** A Tunisian number as it is written there; any other one as it is stored. */
        private static String phone(String number) {
            return number.matches("\\+216\\d{8}")
                    ? number.substring(4, 6) + " " + number.substring(6, 9) + " " + number.substring(9)
                    : number;
        }
    }
}
