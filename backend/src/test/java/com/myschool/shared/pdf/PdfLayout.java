package com.myschool.shared.pdf;

import java.io.ByteArrayOutputStream;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import javax.xml.parsers.DocumentBuilderFactory;
import org.apache.fop.render.intermediate.IFContext;
import org.apache.fop.render.intermediate.IFSerializer;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.xml.sax.InputSource;

/**
 * Where each piece of text is on the paper, read from the layout of the engine: the same as in the PDF, without a PDF
 * reader. Used by the tests of every document.
 */
public final class PdfLayout {

    /** @param x from the left of the page, in millimetres; {@code y} from the top */
    public record Piece(int page, double x, double y, String text) {}

    private static final double MM = 72_000 / 25.4;
    private static final Pattern MOVE = Pattern.compile("translate\\((-?[0-9.]+)(?:[, ]+(-?[0-9.]+))?\\)");

    private PdfLayout() {}

    public static PdfRenderer strictRenderer() {
        return new PdfRenderer(true, false, 2, Duration.ofSeconds(30));
    }

    /** What the server does when it starts. */
    public static void warm(PdfRenderer renderer) {
        renderer.warm();
    }

    public static int pages(byte[] pdf) {
        Matcher pages = Pattern.compile("/Type /Page\\s").matcher(new String(pdf, StandardCharsets.ISO_8859_1));
        return (int) pages.results().count();
    }

    public static List<Piece> read(PdfRenderer renderer, String template, Map<String, Object> model) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        renderer.render(
                template,
                model,
                "test",
                agent -> {
                    try {
                        IFSerializer serializer = new IFSerializer(new IFContext(agent));
                        serializer.mimicDocumentHandler(
                                agent.getRendererFactory().createDocumentHandler(agent, PdfRenderer.MIME));
                        agent.setDocumentHandlerOverride(serializer);
                    } catch (org.apache.fop.apps.FOPException e) {
                        throw new IllegalStateException(e);
                    }
                },
                out);
        try {
            Element root = DocumentBuilderFactory.newDefaultNSInstance()
                    .newDocumentBuilder()
                    .parse(new InputSource(new StringReader(out.toString(StandardCharsets.UTF_8))))
                    .getDocumentElement();
            List<Piece> pieces = new ArrayList<>();
            walk(root, new int[] {0}, 0, 0, pieces);
            return pieces;
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static void walk(Node node, int[] page, double x, double y, List<Piece> pieces) {
        if (node instanceof Element element) {
            if ("page".equals(element.getLocalName())) {
                page[0]++;
            }
            Matcher move = MOVE.matcher(element.getAttribute("transform"));
            while (move.find()) {
                x += Double.parseDouble(move.group(1));
                y += move.group(2) == null ? 0 : Double.parseDouble(move.group(2));
            }
            if ("text".equals(element.getLocalName())) {
                pieces.add(new Piece(
                        page[0],
                        (x + Double.parseDouble(element.getAttribute("x"))) / MM,
                        (y + Double.parseDouble(element.getAttribute("y"))) / MM,
                        element.getTextContent()));
                return;
            }
        }
        for (Node child = node.getFirstChild(); child != null; child = child.getNextSibling()) {
            walk(child, page, x, y, pieces);
        }
    }

    /** The text of a page as the eye reads it, line by line, each one from left to right. */
    public static List<String> lines(List<Piece> pieces, int page) {
        Map<Long, List<Piece>> byLine = pieces.stream()
                .filter(piece -> piece.page() == page)
                .collect(Collectors.groupingBy(piece -> Math.round(piece.y() * 5)));
        return byLine.entrySet().stream()
                .sorted(Map.Entry.comparingByKey())
                .map(line -> line.getValue().stream()
                        .sorted(Comparator.comparingDouble(Piece::x))
                        .map(Piece::text)
                        .collect(Collectors.joining("")))
                .map(line -> line.replace('\u00a0', ' ').replace("\u200b", ""))
                .toList();
    }

    /** Everything of the document, one line after another. */
    public static String text(List<Piece> pieces) {
        int last = pieces.stream().mapToInt(Piece::page).max().orElse(0);
        return IntStream.rangeClosed(1, last)
                .mapToObj(page -> String.join("\n", lines(pieces, page)))
                .collect(Collectors.joining("\n"));
    }
}
