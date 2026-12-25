package com.myschool.shared.pdf;

import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.StringReader;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import java.util.stream.IntStream;
import javax.xml.XMLConstants;
import javax.xml.parsers.ParserConfigurationException;
import javax.xml.parsers.SAXParserFactory;
import javax.xml.transform.TransformerException;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.sax.SAXResult;
import javax.xml.transform.sax.SAXSource;
import lombok.extern.slf4j.Slf4j;
import org.apache.fop.apps.FOUserAgent;
import org.apache.fop.apps.FopConfParser;
import org.apache.fop.apps.FopFactory;
import org.apache.fop.events.Event;
import org.apache.fop.events.model.EventSeverity;
import org.apache.xmlgraphics.io.Resource;
import org.apache.xmlgraphics.io.ResourceResolver;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.thymeleaf.context.Context;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.templatemode.TemplateMode;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;

/**
 * Makes PDF files of official documents with Apache FOP (ADR-0018). It takes a template of {@code
 * resources/pdf/templates} (XSL-FO, filled by Thymeleaf, every value escaped) and a model, and knows nothing about what
 * they say. Text in a model: {@link PdfText}.
 *
 * <p>Closed on purpose: fonts are files of the application, no other address is ever read, no DTD, no hyphenation
 * file, no font of the machine.
 */
@Slf4j
@Component
public class PdfRenderer {

    static final String MIME = "application/pdf";
    private static final String FONTS = "pdf/fonts/";
    private static final String FONT_SCHEME = "myschool-font";
    /** Events that say "this content does not fit": the caller chooses another layout. */
    private static final List<String> OVERFLOW = List.of("Overflow", "overconstrained");

    private static final int WARM_UP_LINES = 120;
    private static final int WARM_UP_ROUNDS = 4;

    private final FopFactory fopFactory;
    private final SpringTemplateEngine templates = new SpringTemplateEngine();
    private final boolean strict;
    private final boolean warmUp;
    /** One document uses a lot of memory and a processor: the others wait their turn, in order. */
    private final Semaphore slots;

    private final Duration maxWait;

    /**
     * @param content the file
     * @param overflow something did not fit in its box
     */
    public record Pdf(byte[] content, boolean overflow) {}

    /** The document could not be made. Its message never holds a value of the model. */
    public static class PdfException extends RuntimeException {
        PdfException(String message, Throwable cause) {
            super(message, cause);
        }
    }

    /**
     * @param strict a missing glyph or font stops the document (tests); otherwise it is logged, without its content
     * @param warmUp makes a first document in the background when the application is ready: the first real one is fast
     * @param parallel documents made at the same time, at least 1
     * @param maxWait then {@code 503}: better than a queue that holds the connections of the database
     */
    public PdfRenderer(
            @Value("${myschool.pdf.strict:false}") boolean strict,
            @Value("${myschool.pdf.warm-up:true}") boolean warmUp,
            @Value("${myschool.pdf.parallel:2}") int parallel,
            @Value("${myschool.pdf.max-wait:10s}") Duration maxWait) {
        this.strict = strict;
        this.warmUp = warmUp;
        this.slots = new Semaphore(Math.max(parallel, 1), true);
        this.maxWait = maxWait;
        this.fopFactory = factory();
        ClassLoaderTemplateResolver resolver = new ClassLoaderTemplateResolver(PdfRenderer.class.getClassLoader());
        resolver.setPrefix("pdf/templates/");
        resolver.setSuffix(".fo.xml");
        resolver.setTemplateMode(TemplateMode.XML);
        resolver.setCharacterEncoding(StandardCharsets.UTF_8.name());
        resolver.setCacheable(true);
        templates.setTemplateResolver(resolver);
    }

    /**
     * @param template name without its suffix
     * @param title of the PDF properties: never a personal name
     */
    public Pdf render(String template, Map<String, Object> model, String title) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        boolean overflow = render(template, model, title, agent -> {}, out);
        return new Pdf(out.toByteArray(), overflow);
    }

    /** {@code setup}: for the tests, that read the layout instead of the file. */
    boolean render(
            String template, Map<String, Object> model, String title, Consumer<FOUserAgent> setup, OutputStream out) {
        if (!slotInTime()) {
            throw new ApiProblemException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    ProblemCodes.SERVER_ERROR,
                    "PDF " + template + ": too many documents at the same time");
        }
        try {
            return make(template, model, title, setup, out);
        } finally {
            slots.release();
        }
    }

    private boolean slotInTime() {
        try {
            return slots.tryAcquire(maxWait.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private boolean make(
            String template, Map<String, Object> model, String title, Consumer<FOUserAgent> setup, OutputStream out) {
        Context context = new Context();
        context.setVariables(model);
        String fo = templates.process(template, context);
        TreeSet<String> problems = new TreeSet<>();
        try {
            FOUserAgent agent = fopFactory.newFOUserAgent();
            agent.setTitle(title);
            agent.setCreator("MySchool");
            setup.accept(agent);
            agent.getEventBroadcaster().addEventListener(event -> {
                if (event.getSeverity() != EventSeverity.INFO) {
                    problems.add(name(event));
                }
            });
            SAXParserFactory parsers = SAXParserFactory.newDefaultNSInstance();
            parsers.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            parsers.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            TransformerFactory.newDefaultInstance()
                    .newTransformer()
                    .transform(
                            new SAXSource(parsers.newSAXParser().getXMLReader(), new InputSource(new StringReader(fo))),
                            new SAXResult(fopFactory.newFop(MIME, agent, out).getDefaultHandler()));
        } catch (SAXException | ParserConfigurationException | TransformerException | RuntimeException e) {
            // the message can quote the document
            throw new PdfException(
                    "PDF " + template + " failed: " + e.getClass().getSimpleName(), safe(e));
        }
        boolean overflow = problems.removeIf(name -> OVERFLOW.stream().anyMatch(name::contains));
        if (!problems.isEmpty()) {
            if (strict) {
                throw new PdfException("PDF " + template + ": " + problems, null);
            }
            log.warn("pdf_problem template={} events={}", template, problems);
        }
        return overflow;
    }

    /** For example {@code FontEventProducer.glyphNotAvailable}: never the parameters, they hold content. */
    private static String name(Event event) {
        String id = event.getEventID();
        int dot = id.lastIndexOf('.', Math.max(id.lastIndexOf('.') - 1, 0));
        return id.substring(dot + 1);
    }

    /** The type and the frames of the first cause, without any message. */
    private static Throwable safe(Throwable e) {
        Throwable root = e;
        while (root.getCause() != null && root.getCause() != root) {
            root = root.getCause();
        }
        Throwable clean = new IllegalStateException(root.getClass().getName());
        clean.setStackTrace(root.getStackTrace());
        return clean;
    }

    // ------------------------------------------------------------------------------------- warm-up

    /** The first document loads the fonts and the engine: several seconds. Never stops the application. */
    @EventListener(ApplicationReadyEvent.class)
    void warmUp() {
        if (warmUp) {
            Thread.ofPlatform()
                    .daemon()
                    .name("pdf-warm-up")
                    .priority(Thread.MIN_PRIORITY)
                    .start(() -> {
                        try {
                            warm();
                        } catch (RuntimeException e) {
                            log.warn("pdf_warm_up_failed {}", e.getMessage());
                        }
                    });
        }
    }

    /**
     * A long document in both languages, a few times: after that a real one of any size is made at full speed. Never
     * more than one slot, given back after each document, and it stops as soon as real ones take them all: those warm
     * the engine too.
     *
     * @return the last document, null when there was no free slot
     */
    @Nullable
    Pdf warm() {
        List<PdfText> lines = IntStream.range(0, WARM_UP_LINES)
                .mapToObj(i -> i % 2 == 0
                        ? PdfText.of("معلوم الدراسة، من سبتمبر إلى جوان (10 × 280,000) " + i, true)
                        : PdfText.of("Scolarité, septembre à juin (10 × 280,000) " + i, false))
                .toList();
        Pdf last = null;
        for (int round = 0; round < WARM_UP_ROUNDS && slots.tryAcquire(); round++) {
            try {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                boolean overflow = make("warm-up", Map.of("lines", lines), "MySchool", agent -> {}, out);
                last = new Pdf(out.toByteArray(), overflow);
            } finally {
                slots.release();
            }
        }
        return last;
    }

    // ------------------------------------------------------------------------------------- engine

    private static FopFactory factory() {
        StringBuilder fonts = new StringBuilder();
        for (String family : List.of(PdfFonts.LATIN, PdfFonts.ARABIC)) {
            for (String weight : List.of("Regular", "Bold")) {
                fonts.append("<font kerning='yes' embed-url='")
                        .append(FONT_SCHEME)
                        .append(":///")
                        .append(family)
                        .append('-')
                        .append(weight)
                        .append(".ttf'><font-triplet name='")
                        .append(family)
                        .append("' style='normal' weight='")
                        .append(weight.equals("Bold") ? "bold" : "normal")
                        .append("'/></font>");
            }
        }
        String configuration = "<fop version='1.0'><strict-configuration>true</strict-configuration>"
                + "<use-cache>false</use-cache><renderers><renderer mime='" + MIME + "'><fonts>" + fonts
                + "</fonts></renderer></renderers></fop>";
        try {
            return new FopConfParser(
                            new ByteArrayInputStream(configuration.getBytes(StandardCharsets.UTF_8)),
                            // a base that Java knows; the resolver refuses it
                            URI.create("file:///"),
                            new OwnFontsOnly())
                    .getFopFactoryBuilder()
                    .build();
        } catch (SAXException | IOException e) {
            throw new IllegalStateException("PDF engine configuration", e);
        }
    }

    /** The only door to the outside: the fonts of the application, by name. */
    static final class OwnFontsOnly implements ResourceResolver {

        @Override
        public Resource getResource(URI uri) throws IOException {
            InputStream font = FONT_SCHEME.equals(uri.getScheme())
                            && uri.getPath() != null
                            && uri.getPath().matches("/[A-Za-z]+-(Regular|Bold)\\.ttf")
                    ? PdfRenderer.class
                            .getClassLoader()
                            .getResourceAsStream(FONTS + uri.getPath().substring(1))
                    : null;
            if (font == null) {
                throw new IOException("Not a resource of the PDF engine");
            }
            return new Resource(font);
        }

        @Override
        public OutputStream getOutputStream(URI uri) throws IOException {
            throw new IOException("The PDF engine writes no file");
        }
    }
}
