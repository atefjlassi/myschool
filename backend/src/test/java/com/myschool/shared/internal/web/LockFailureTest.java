package com.myschool.shared.internal.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.Json;
import java.util.function.Supplier;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.dao.CannotAcquireLockException;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** A deadlock or a lock not obtained: the user starts again, and the log quotes nothing. */
@ExtendWith(OutputCaptureExtension.class)
class LockFailureTest {

    @RestController
    static class Failing {

        private final Supplier<RuntimeException> failure;

        Failing(Supplier<RuntimeException> failure) {
            this.failure = failure;
        }

        @GetMapping("/fail")
        void fail() {
            throw failure.get();
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"spring", "jpaLock", "jpaTimeout"})
    void lockFailure_conflict_nothingQuoted(String kind, CapturedOutput output) {
        String message = "ERROR: deadlock detected, secret 280.000";
        RuntimeException failure = switch (kind) {
            case "spring" -> new CannotAcquireLockException(message);
            case "jpaLock" -> new jakarta.persistence.PessimisticLockException(message);
            default -> new jakarta.persistence.LockTimeoutException(message);
        };
        MvcTestResult result = MockMvcTester.create(MockMvcBuilders.standaloneSetup(new Failing(() -> failure))
                        .setControllerAdvice(new ProblemExceptionHandler())
                        .build())
                .get()
                .uri("/fail")
                .exchange();

        assertThat(result.getResponse().getStatus()).isEqualTo(409);
        assertThat(Json.body(result).get("code").asString()).isEqualTo("resource.conflict");
        assertThat(output.getAll()).contains("lock_failure").doesNotContain("secret", "280.000");
    }
}
