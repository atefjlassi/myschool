package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicYearRef;
import com.myschool.api.model.DiscountRules;
import com.myschool.api.model.DiscountValue;
import com.myschool.api.model.FeeKind;
import com.myschool.api.model.FeePlanStatus;
import com.myschool.api.model.FeeRhythm;
import com.myschool.api.model.SiblingDiscountRule;
import com.myschool.api.model.UpcomingDiscountRules;
import com.myschool.finance.internal.domain.DiscountRule;
import com.myschool.finance.internal.domain.DiscountRuleRepository;
import com.myschool.finance.internal.domain.DiscountRuleType;
import com.myschool.finance.internal.domain.Fee;
import com.myschool.finance.internal.domain.FeePeriod;
import com.myschool.finance.internal.domain.FeePeriodRepository;
import com.myschool.finance.internal.domain.FeePlan;
import com.myschool.finance.internal.domain.FeePrice;
import com.myschool.finance.internal.domain.FeePriceRepository;
import com.myschool.finance.internal.domain.FeeRepository;
import com.myschool.finance.internal.domain.SchoolService;
import com.myschool.finance.internal.domain.SchoolServiceRepository;
import com.myschool.shared.persistence.ReferenceProbe;
import com.myschool.shared.security.EstablishmentAccess;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** Builds the API view of a fee plan (F-104). Call inside a transaction. */
@Component
@RequiredArgsConstructor
class FeePlanViews {

    static final ZoneId TUNIS = ZoneId.of("Africa/Tunis");
    /** Tables that belong to a fee: they do not make it "used". */
    static final Set<String> FEE_PARTS = Set.of("fee_period", "fee_price");

    private final FeeRepository feeRepository;
    private final FeePeriodRepository periodRepository;
    private final FeePriceRepository priceRepository;
    private final DiscountRuleRepository ruleRepository;
    private final SchoolServiceRepository serviceRepository;
    private final EstablishmentAccess access;
    private final ReferenceProbe referenceProbe;
    private final Clock clock;

    LocalDate today() {
        return LocalDate.now(clock.withZone(TUNIS));
    }

    boolean closed(AcademicYearRef year) {
        return year.endDate().isBefore(today());
    }

    com.myschool.api.model.FeePlan plan(FeePlan plan, AcademicYearRef year) {
        LocalDate month = today().withDayOfMonth(1);
        List<Fee> fees = feeRepository.findByFeePlanIdOrderBySortOrderAscIdAsc(plan.getId());
        List<UUID> feeIds = fees.stream().map(Fee::getId).toList();
        Map<UUID, List<FeePeriod>> periods = periodRepository.findByFeeIdInOrderByStartDateAsc(feeIds).stream()
                .collect(Collectors.groupingBy(FeePeriod::getFeeId));
        Map<UUID, List<FeePrice>> prices = priceRepository.findByFeeIdInOrderByFromMonthAsc(feeIds).stream()
                .collect(Collectors.groupingBy(FeePrice::getFeeId));
        Map<UUID, SchoolService> services =
                serviceRepository.findByEstablishmentIdOrderBySortOrderAscIdAsc(plan.getEstablishmentId()).stream()
                        .collect(Collectors.toMap(SchoolService::getId, Function.identity()));
        boolean closed = closed(year);
        return new com.myschool.api.model.FeePlan()
                .id(plan.getId())
                .version(plan.getVersion())
                .establishmentId(plan.getEstablishmentId())
                .academicYearId(plan.getAcademicYearId())
                .status(FeePlanStatus.fromValue(plan.getStatus().name()))
                .billingStartMonth(month(plan.getBillingStartMonth()))
                .dueDay(plan.getDueDay().intValue())
                .activatedAt(
                        plan.getActivatedAt() == null
                                ? null
                                : plan.getActivatedAt().atOffset(ZoneOffset.UTC))
                .closed(closed)
                .canEdit(!closed && access.can(plan.getEstablishmentId(), "OWNER", "DIRECTOR"))
                .fees(fees.stream()
                        .map(fee -> fee(
                                fee,
                                periods.getOrDefault(fee.getId(), List.of()),
                                prices.getOrDefault(fee.getId(), List.of()),
                                services.get(fee.getSchoolServiceId()),
                                month))
                        .toList())
                .discountRules(rules(plan, fees, month));
    }

    private com.myschool.api.model.Fee fee(
            Fee fee, List<FeePeriod> periods, List<FeePrice> prices, @Nullable SchoolService service, LocalDate month) {
        Map<UUID, List<FeePrice>> byLevel = prices.stream().collect(Collectors.groupingBy(FeePrice::getOfferedLevelId));
        return new com.myschool.api.model.Fee()
                .id(fee.getId())
                .kind(FeeKind.fromValue(fee.getKind().name()))
                .schoolServiceId(fee.getSchoolServiceId())
                // a service keeps one name, its own
                .nameFr(service == null ? fee.getNameFr() : service.getNameFr())
                .nameAr(service == null ? fee.getNameAr() : service.getNameAr())
                .rhythm(FeeRhythm.fromValue(fee.getRhythm().name()))
                .periods(periods.stream()
                        .map(p -> new com.myschool.api.model.FeePeriod()
                                .key(p.getPeriodKey())
                                .startDate(p.getStartDate())
                                .endDate(p.getEndDate())
                                .dueDate(p.getDueDate()))
                        .toList())
                .prices(prices.stream()
                        .map(p -> new com.myschool.api.model.FeePrice()
                                .offeredLevelId(p.getOfferedLevelId())
                                .amount(money(p.getAmount()))
                                .fromMonth(month(p.getFromMonth()))
                                .current(EffectiveValues.price(byLevel.get(p.getOfferedLevelId()), month)
                                        .filter(p::equals)
                                        .isPresent()))
                        .toList())
                .stoppedFrom(fee.getStoppedFrom() == null ? null : month(fee.getStoppedFrom()))
                .deletable(!referenceProbe.isReferenced("fee", fee.getId(), FEE_PARTS));
    }

    private DiscountRules rules(FeePlan plan, List<Fee> fees, LocalDate month) {
        List<DiscountRule> all = ruleRepository.findByFeePlanIdOrderByFromMonthAscTypeAscChildRankAsc(plan.getId());
        List<DiscountRule> current = EffectiveValues.rules(all, month);
        LocalDate shown = current.isEmpty() ? month : current.getFirst().getFromMonth();
        return new DiscountRules()
                .sibling(sibling(current))
                .staff(staff(current))
                .siblingFeeIds(feeIds(all, current, DiscountRuleType.SIBLING, fees, Fee::getSiblingDiscount))
                .staffFeeIds(feeIds(all, current, DiscountRuleType.STAFF, fees, Fee::getStaffDiscount))
                .upcoming(all.stream()
                        .map(DiscountRule::getFromMonth)
                        .filter(from -> from.isAfter(shown))
                        .distinct()
                        .map(from -> {
                            List<DiscountRule> set = EffectiveValues.rules(all, from);
                            return new UpcomingDiscountRules()
                                    .fromMonth(month(from))
                                    .sibling(sibling(set))
                                    .staff(staff(set))
                                    .siblingFeeIds(feeIds(set, DiscountRuleType.SIBLING))
                                    .staffFeeIds(feeIds(set, DiscountRuleType.STAFF));
                        })
                        .toList());
    }

    /** Before any rule was saved, the fees proposed. */
    private static List<UUID> feeIds(
            List<DiscountRule> all,
            List<DiscountRule> current,
            DiscountRuleType type,
            List<Fee> fees,
            Predicate<Fee> proposed) {
        return all.isEmpty() ? fees.stream().filter(proposed).map(Fee::getId).toList() : feeIds(current, type);
    }

    private static List<UUID> feeIds(List<DiscountRule> set, DiscountRuleType type) {
        return set.stream()
                .filter(rule -> rule.getType() == type)
                .findFirst()
                .map(DiscountRule::getFeeIds)
                .orElse(List.of());
    }

    private static List<SiblingDiscountRule> sibling(List<DiscountRule> set) {
        return set.stream()
                .filter(rule -> rule.getType() == DiscountRuleType.SIBLING && !isNothing(rule))
                .map(rule -> new SiblingDiscountRule()
                        .childRank(rule.getChildRank().intValue())
                        .rate(rate(rule.getRate()))
                        .amount(money(rule.getAmount())))
                .toList();
    }

    private static @Nullable DiscountValue staff(List<DiscountRule> set) {
        return set.stream()
                .filter(rule -> rule.getType() == DiscountRuleType.STAFF && !isNothing(rule))
                .findFirst()
                .map(rule -> new DiscountValue().rate(rate(rule.getRate())).amount(money(rule.getAmount())))
                .orElse(null);
    }

    private static boolean isNothing(DiscountRule rule) {
        return (rule.getRate() == null ? rule.getAmount() : rule.getRate()).signum() == 0;
    }

    static String month(LocalDate firstDay) {
        return YearMonth.from(firstDay).toString();
    }

    static @Nullable String money(@Nullable BigDecimal amount) {
        return amount == null ? null : amount.setScale(3).toPlainString();
    }

    static @Nullable String rate(@Nullable BigDecimal rate) {
        return rate == null
                ? null
                : rate.signum() == 0 ? "0" : rate.stripTrailingZeros().toPlainString();
    }
}
