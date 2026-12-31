package com.myschool.finance.internal.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.finance.internal.service.OpeningCalculation.Month;
import com.myschool.finance.internal.service.OpeningCalculation.Result;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** F-110 AC-26, with the table of cases of the frontend. */
class OpeningCalculationTest {

    static Stream<Arguments> cases() throws IOException {
        JsonNode table = JsonMapper.builder()
                .build()
                .readTree(Files.readString(Path.of("../docs/testing/opening-balances.json")));
        return StreamSupport.stream(table.get("cases").spliterator(), false)
                .map(item -> Arguments.of(item.get("name").asString(), item));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("cases")
    void of_sharedCases_sameBalance(String name, JsonNode item) {
        List<Month> months = new ArrayList<>();
        item.get("months").forEach(month -> {
            boolean dash = !month.isNull() && month.asString().equals("-");
            months.add(new Month(!dash, dash ? null : amount(month)));
        });

        Result result = OpeningCalculation.of(
                amount(item.get("monthly")), months, amount(item.get("otherOwed")), amount(item.get("paidAhead")));

        assertThat(result.kind() == null ? null : result.kind().name())
                .isEqualTo(item.get("kind").isNull() ? null : item.get("kind").asString());
        assertThat(result.amount()).isEqualTo(amount(item.get("amount")));
    }

    private static @Nullable BigDecimal amount(JsonNode node) {
        return node.isNull() ? null : new BigDecimal(node.asString());
    }
}
