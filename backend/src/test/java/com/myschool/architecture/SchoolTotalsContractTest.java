package com.myschool.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.OpenApiOperations;
import com.myschool.testsupport.OpenApiOperations.Operation;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

/**
 * F-106 AC-31: only the OWNER gets a total in TND of a class or of the school. The contract itself has no place
 * for it in the answers to the other roles, so it cannot be sent by mistake.
 */
@SuppressWarnings("unchecked")
class SchoolTotalsContractTest {

    private static final Set<String> TOTALS =
            Set.of("MoneyTotals", "MoneyYearTotals", "ChequeGroupTotal", "PaymentGridTotals");
    private static final Set<String> MONEY = Set.of("Money", "TotalMoney", "SignedMoney");

    private static Map<String, Object> schemas;
    private static Map<String, Object> paths;

    @BeforeAll
    static void readContract() throws IOException {
        try (InputStream in = Files.newInputStream(OpenApiOperations.SPEC)) {
            Map<String, Object> spec = new Yaml(new SafeConstructor(new LoaderOptions())).load(in);
            paths = (Map<String, Object>) spec.get("paths");
            schemas = (Map<String, Object>) ((Map<String, Object>) spec.get("components")).get("schemas");
        }
    }

    // AC-31
    @Test
    void operations_openToOthersThanOwner_neverAnswerWithSchoolTotals() {
        List<Operation> forOthers = OpenApiOperations.all().stream()
                .filter(operation -> !operation.roles().equals(List.of("OWNER")))
                .toList();

        assertThat(forOthers)
                .isNotEmpty()
                .allSatisfy(operation -> assertThat(schemasOf(operation))
                        .as(operation.toString())
                        .doesNotContainAnyElementsOf(TOTALS));
        assertThat(List.of("getMoneyTotals", "getPaymentGridTotals"))
                .allSatisfy(id -> assertThat(operation(id).roles()).containsExactly("OWNER"));
    }

    // AC-31, AC-33: an amount is always of one line of the list
    @ParameterizedTest
    @CsvSource({
        "getPaymentGrid, students[]",
        "listLateFamilies, content[]",
        "listCheques, content[]",
        "getMoneyOverview, nothing",
        "listOpeningBalances, students[]",
        "listOpeningBalanceChanges, content[]",
        "previewOpeningBalanceFile, rows[]",
        "saveOpeningBalances, nothing",
    })
    void answer_amounts_areInsideOneLine(String operationId, String lines) {
        List<String> amounts = new ArrayList<>();
        collectMoney(answer(operation(operationId)), "", amounts, new HashSet<>());

        assertThat(amounts).allSatisfy(path -> assertThat(path).startsWith(lines + "."));
        if (lines.equals("nothing")) {
            assertThat(amounts).isEmpty();
        } else {
            assertThat(amounts).isNotEmpty();
        }
    }

    private static Operation operation(String id) {
        return OpenApiOperations.all().stream()
                .filter(operation -> operation.operationId().equals(id))
                .findFirst()
                .orElseThrow();
    }

    /** Schema of the 200 or 201 answer; empty when it has no JSON. */
    private static Map<String, Object> answer(Operation operation) {
        Map<String, Object> item = (Map<String, Object>) paths.get(operation.path());
        Map<String, Object> responses =
                (Map<String, Object>) ((Map<String, Object>) item.get(operation.method())).get("responses");
        for (String status : List.of("200", "201")) {
            if (responses.get(status) instanceof Map<?, ?> response
                    && response.get("content") instanceof Map<?, ?> content
                    && content.get("application/json") instanceof Map<?, ?> json) {
                return (Map<String, Object>) json.get("schema");
            }
        }
        return Map.of();
    }

    private static Set<String> schemasOf(Operation operation) {
        Set<String> found = new HashSet<>();
        collectSchemas(answer(operation), found);
        return found;
    }

    private static void collectSchemas(Object node, Set<String> found) {
        if (node instanceof Map<?, ?> map) {
            if (map.get("$ref") instanceof String ref && found.add(nameOf(ref))) {
                collectSchemas(schemas.get(nameOf(ref)), found);
            }
            map.values().forEach(value -> collectSchemas(value, found));
        } else if (node instanceof List<?> list) {
            list.forEach(value -> collectSchemas(value, found));
        }
    }

    private static void collectMoney(Object node, String path, List<String> amounts, Set<String> above) {
        if (!(node instanceof Map<?, ?> schema)) {
            return;
        }
        if (schema.get("$ref") instanceof String ref) {
            String name = nameOf(ref);
            if (MONEY.contains(name)) {
                amounts.add(path);
            } else if (above.add(name)) {
                collectMoney(schemas.get(name), path, amounts, above);
                above.remove(name);
            }
        }
        if (schema.get("allOf") instanceof List<?> parts) {
            parts.forEach(part -> collectMoney(part, path, amounts, above));
        }
        if (schema.get("properties") instanceof Map<?, ?> properties) {
            properties.forEach((name, value) ->
                    collectMoney(value, path.isEmpty() ? (String) name : path + "." + name, amounts, above));
        }
        collectMoney(schema.get("items"), path + "[]", amounts, above);
    }

    private static String nameOf(String ref) {
        return ref.substring(ref.lastIndexOf('/') + 1);
    }
}
