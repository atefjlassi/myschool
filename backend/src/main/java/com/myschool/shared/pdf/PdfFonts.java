package com.myschool.shared.pdf;

import java.awt.Font;
import java.awt.FontFormatException;
import java.awt.Shape;
import java.awt.font.FontRenderContext;
import java.awt.geom.AffineTransform;
import java.awt.geom.PathIterator;
import java.awt.geom.Rectangle2D;
import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Fonts of the PDF files: Noto (SIL OFL 1.1), stored in {@code resources/pdf/fonts} with their licences (ADR-0018). */
public final class PdfFonts {

    /** For a document in French. */
    public static final String LATIN = "NotoSans";
    /** For a document in Arabic: the {@code full} files hold the Latin letters too. */
    public static final String ARABIC = "NotoNaskhArabic";

    /** @param path SVG path data, centred on 0,0 */
    public record Outline(String path, double width, double height) {}

    private record Word(String word, boolean arabic, float size) {}

    private static final Map<Word, Outline> OUTLINES = new ConcurrentHashMap<>();

    private PdfFonts() {}

    /**
     * A bold word as an SVG path centred on 0,0, because the engine does not join the letters of a turned Arabic text.
     * Calculated once and kept: only for the few fixed words of a template, never for a value of a document.
     *
     * @param size height of the letters, in the unit of the drawing
     */
    public static Outline outline(String word, boolean arabic, float size) {
        return OUTLINES.computeIfAbsent(
                new Word(word, arabic, size), key -> calculate(key.word(), key.arabic(), key.size()));
    }

    /** Java copies the font to a temporary file each time it is read from a stream. */
    private static Outline calculate(String word, boolean arabic, float size) {
        String file = "pdf/fonts/" + (arabic ? ARABIC : LATIN) + "-Bold.ttf";
        try (InputStream in = PdfFonts.class.getClassLoader().getResourceAsStream(file)) {
            Font font = Font.createFont(Font.TRUETYPE_FONT, in).deriveFont(size);
            char[] letters = word.toCharArray();
            Shape shape = font.layoutGlyphVector(
                            new FontRenderContext(null, true, true),
                            letters,
                            0,
                            letters.length,
                            arabic ? Font.LAYOUT_RIGHT_TO_LEFT : Font.LAYOUT_LEFT_TO_RIGHT)
                    .getOutline();
            Rectangle2D box = shape.getBounds2D();
            StringBuilder path = new StringBuilder();
            double[] points = new double[6];
            PathIterator steps =
                    shape.getPathIterator(AffineTransform.getTranslateInstance(-box.getCenterX(), -box.getCenterY()));
            for (; !steps.isDone(); steps.next()) {
                int kind = steps.currentSegment(points);
                path.append("MLQCZ".charAt(kind));
                int count = new int[] {2, 2, 4, 6, 0}[kind];
                for (int i = 0; i < count; i++) {
                    path.append(String.format(Locale.ROOT, "%.2f ", points[i]));
                }
            }
            return new Outline(path.toString(), box.getWidth(), box.getHeight());
        } catch (IOException | FontFormatException e) {
            throw new IllegalStateException("Font " + file, e);
        }
    }
}
