package com.myschool.finance.internal.service;

import com.myschool.api.model.CreditUseRequest;
import com.myschool.api.model.PaymentMeansInput;
import com.myschool.api.model.PaymentRequest;
import com.myschool.api.model.RefundRequest;
import com.myschool.api.model.SharingLineInput;
import com.myschool.finance.internal.domain.AllocationStore.NewLine;
import com.myschool.finance.internal.domain.PaymentMeans.Method;
import com.myschool.finance.internal.service.SharingChecks.Typed;
import com.myschool.finance.internal.service.SharingPlanner.Share;
import com.myschool.shared.web.ApiProblem.FieldError;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.json.JsonMapper;

/** Rules of a payment that need no data (F-105 AC-3..AC-5, AC-13). Values are never put in a message. */
final class PaymentRules {

    /** {@code NUMERIC(12,3)}. */
    private static final BigDecimal LARGEST = new BigDecimal("999999999.999");

    private static final JsonMapper JSON = JsonMapper.builder().build();

    /** A means of the request, cleaned. */
    record Means(
            Method method,
            BigDecimal amount,
            @Nullable String bank,
            @Nullable String number,
            @Nullable LocalDate date,
            @Nullable String holderName) {

        @Override
        public String toString() {
            return "Means[" + method + "]";
        }
    }

    private PaymentRules() {}

    /** The means, checked: what each kind needs, cash once, no cheque twice, and the total. */
    static List<Means> means(List<PaymentMeansInput> inputs) {
        List<Means> means = inputs.stream().map(PaymentRules::clean).toList();
        List<FieldError> errors = new ArrayList<>();
        Set<String> cheques = new HashSet<>();
        for (int i = 0; i < means.size(); i++) {
            Means item = means.get(i);
            String field = "means[" + i + "].";
            Method method = item.method();
            if (method == Method.CASH) {
                refuse(item.bank(), field + "bank", errors);
                refuse(item.number(), field + "number", errors);
                refuse(item.date(), field + "date", errors);
                refuse(item.holderName(), field + "holderName", errors);
                continue;
            }
            if (method == Method.CHEQUE) {
                require(item.bank(), field + "bank", errors);
            }
            if (method != Method.BILL_OF_EXCHANGE) {
                require(item.number(), field + "number", errors);
            }
            require(item.date(), field + "date", errors);
            // the same paper typed twice
            if (method.hasStatus()
                    && item.bank() != null
                    && item.number() != null
                    && !cheques.add(method + "\n" + item.bank().toLowerCase(Locale.ROOT) + "\n"
                            + item.number().toLowerCase(Locale.ROOT))) {
                errors.add(new FieldError(field + "number", ProblemCodes.VALIDATION_INVALID));
            }
        }
        if (!errors.isEmpty()) {
            throw new FieldValidationException(errors);
        }
        checkAmounts(
                means.stream().map(Means::method).toList(),
                means.stream().map(Means::amount).toList());
        return means;
    }

    /** AC-3: above 0.000, cash once at most, and a total that fits. */
    static void checkAmounts(List<Method> methods, List<BigDecimal> amounts) {
        List<FieldError> errors = new ArrayList<>();
        boolean cash = false;
        for (int i = 0; i < methods.size(); i++) {
            if (amounts.get(i).signum() <= 0) {
                errors.add(new FieldError("means[" + i + "].amount", ProblemCodes.VALIDATION_INVALID));
            }
            if (methods.get(i) == Method.CASH) {
                if (cash) {
                    errors.add(new FieldError("means[" + i + "].method", ProblemCodes.VALIDATION_INVALID));
                }
                cash = true;
            }
        }
        if (errors.isEmpty()
                && amounts.stream().reduce(BigDecimal.ZERO, BigDecimal::add).compareTo(LARGEST) > 0) {
            errors.add(new FieldError("means", ProblemCodes.VALIDATION_INVALID));
        }
        if (!errors.isEmpty()) {
            throw new FieldValidationException(errors);
        }
    }

    static List<Typed> typed(List<SharingLineInput> sharing) {
        return sharing.stream()
                .map(line -> new Typed(
                        line.getInstallmentId(),
                        FeeAdjustmentService.money(line.getAmount()),
                        FeeAdjustmentService.money(line.getLeft())))
                .toList();
    }

    /** The lines of one means, with their copy of the installment. */
    static List<NewLine> newLines(UUID meansId, Share share, @Nullable UUID creditUseId, Map<UUID, AccountRow> rows) {
        return share.lines().stream()
                .map(line -> newLine(meansId, line.amount(), creditUseId, rows.get(line.installmentId())))
                .toList();
    }

    static NewLine newLine(UUID meansId, BigDecimal amount, @Nullable UUID creditUseId, AccountRow row) {
        var installment = row.installment();
        return new NewLine(
                meansId,
                installment.id(),
                amount,
                creditUseId,
                null,
                installment.studentId(),
                installment.feeNameFr(),
                installment.feeNameAr(),
                installment.periodKey(),
                installment.dueDate());
    }

    /** AC-13: SHA-256 of everything the user typed, without the confirmation. */
    static String hash(UUID establishmentId, PaymentRequest request) {
        List<@Nullable Object> values = new ArrayList<>();
        values.add(establishmentId.toString());
        values.add(request.getFamilyId().toString());
        values.add(request.getPayerGuardianId().toString());
        values.add(request.getPaymentDate().toString());
        for (PaymentMeansInput input : request.getMeans()) {
            Means item = clean(input);
            List<@Nullable String> means = new ArrayList<>();
            means.add(item.method().name());
            means.add(item.amount().toPlainString());
            means.add(item.bank());
            means.add(item.number());
            means.add(item.date() == null ? null : item.date().toString());
            means.add(item.holderName());
            values.add(means);
        }
        addSharing(request.getSharing(), values);
        return sha256(values);
    }

    /** The same for a click in the payment table (F-106 AC-55). */
    static String hash(UUID establishmentId, PaymentService.Click click) {
        return sha256(List.of(
                "click",
                establishmentId.toString(),
                click.academicYearId().toString(),
                click.studentId().toString(),
                click.month(),
                click.request().getLeft(),
                click.request().getPaymentDate().toString()));
    }

    /** The same for a use of credit. */
    static String hash(UUID establishmentId, UUID familyId, CreditUseRequest request) {
        List<@Nullable Object> values = new ArrayList<>(List.of(establishmentId.toString(), familyId.toString()));
        addSharing(request.getSharing(), values);
        return sha256(values);
    }

    /** The same for a refund. */
    static String hash(UUID establishmentId, UUID familyId, RefundRequest request, String reason) {
        return sha256(List.of(
                establishmentId.toString(),
                familyId.toString(),
                request.getAmount(),
                request.getMethod().name(),
                request.getRefundDate().toString(),
                reason));
    }

    private static void addSharing(List<SharingLineInput> sharing, List<@Nullable Object> values) {
        for (SharingLineInput line : sharing) {
            values.add(List.of(line.getInstallmentId().toString(), line.getAmount(), line.getLeft()));
        }
    }

    private static String sha256(List<?> values) {
        try {
            return HexFormat.of()
                    .formatHex(MessageDigest.getInstance("SHA-256")
                            .digest(JSON.writeValueAsString(values).getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Above 0.000 and not more than the database holds. */
    static BigDecimal amount(String value, String field) {
        BigDecimal amount = FeeAdjustmentService.money(value);
        if (amount.signum() <= 0 || amount.compareTo(LARGEST) > 0) {
            throw new FieldValidationException(field, ProblemCodes.VALIDATION_INVALID);
        }
        return amount;
    }

    private static Means clean(PaymentMeansInput input) {
        return new Means(
                Method.valueOf(input.getMethod().name()),
                FeeAdjustmentService.money(input.getAmount()),
                text(input.getBank()),
                text(input.getNumber()),
                input.getDate(),
                text(input.getHolderName()));
    }

    private static @Nullable String text(@Nullable String value) {
        String text = value == null ? "" : value.strip();
        return text.isEmpty() ? null : text;
    }

    private static void require(@Nullable Object value, String field, List<FieldError> errors) {
        if (value == null) {
            errors.add(new FieldError(field, ProblemCodes.VALIDATION_REQUIRED));
        }
    }

    private static void refuse(@Nullable Object value, String field, List<FieldError> errors) {
        if (value != null) {
            errors.add(new FieldError(field, ProblemCodes.VALIDATION_INVALID));
        }
    }
}
