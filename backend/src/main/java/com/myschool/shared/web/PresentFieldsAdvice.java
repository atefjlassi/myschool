package com.myschool.shared.web;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Type;
import java.util.HashSet;
import java.util.Set;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpInputMessage;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.servlet.mvc.method.annotation.RequestBodyAdviceAdapter;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Merge-patch support for every module's {@code PATCH} (moved from platform by F-101): the generated
 * DTOs cannot tell an absent property from an explicit {@code null} ({@code openApiNullable=false}), so
 * for request bodies of a generated {@code *UpdateRequest} type, the raw body's top-level property names
 * are recorded in a request attribute before deserialisation. Controllers read them with {@link
 * #present()}.
 */
@ControllerAdvice
public class PresentFieldsAdvice extends RequestBodyAdviceAdapter {

    static final String ATTRIBUTE = PresentFieldsAdvice.class.getName() + ".present";
    static final String GENERATED_MODEL_PACKAGE = "com.myschool.api.model";

    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Override
    public boolean supports(
            MethodParameter parameter, Type targetType, Class<? extends HttpMessageConverter<?>> converterType) {
        return targetType instanceof Class<?> type
                && type.getPackageName().equals(GENERATED_MODEL_PACKAGE)
                && type.getSimpleName().endsWith("UpdateRequest");
    }

    @Override
    public HttpInputMessage beforeBodyRead(
            HttpInputMessage inputMessage,
            MethodParameter parameter,
            Type targetType,
            Class<? extends HttpMessageConverter<?>> converterType)
            throws IOException {
        byte[] body = inputMessage.getBody().readAllBytes();
        Set<String> present = new HashSet<>();
        try {
            JsonNode node = JSON.readTree(body);
            if (node != null && node.isObject()) {
                present.addAll(node.propertyNames());
            }
        } catch (RuntimeException e) {
            // malformed JSON: the converter reports 400 request.malformed right after
        }
        RequestAttributes attributes = RequestContextHolder.currentRequestAttributes();
        attributes.setAttribute(ATTRIBUTE, Set.copyOf(present), RequestAttributes.SCOPE_REQUEST);
        return new HttpInputMessage() {
            @Override
            public InputStream getBody() {
                return new ByteArrayInputStream(body);
            }

            @Override
            public HttpHeaders getHeaders() {
                return inputMessage.getHeaders();
            }
        };
    }

    /** Top-level property names of the current request's {@code *UpdateRequest} body (empty if none). */
    @SuppressWarnings("unchecked")
    public static Set<String> present() {
        Object value = RequestContextHolder.currentRequestAttributes()
                .getAttribute(ATTRIBUTE, RequestAttributes.SCOPE_REQUEST);
        return value instanceof Set<?> set ? (Set<String>) set : Set.of();
    }
}
