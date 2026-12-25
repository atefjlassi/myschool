# ADR-0018 — PDF engine: Apache FOP, with fonts in the application

**Status:** accepted · 2026-12-23 · F-105 (Gate 2). The spike passed on 2026-12-23, except for the points marked "open" below. Closes the point left open by ADR-0004

## Context
- F-105 prints receipts, and later features print bulletins (ADR-0004), in French and in Arabic.
- Arabic needs letters that join (shaping), right-to-left lines mixed with Latin digits (bidi), and tables whose columns run from right to left.
- MySchool is a closed commercial SaaS: AGPL is excluded. One developer runs it: no second process if we can avoid it.

## Options
Versions and licences as found on 2026-12-23. "Not proven" = we found no clear statement and did not test it.

| Option | Version, licence | Arabic | Tables from right to left | Verdict |
|---|---|---|---|---|
| **Apache FOP** | [2.12, 20 Oct 2026](https://release-catalog.apache.org/xmlgraphics-fop/index.html), Apache 2.0 | [Full support in PDF](https://xmlgraphics.apache.org/fop/2.9/complexscripts.html): shaping with the tables of the font, Unicode bidi, on by default | `writing-mode="rl-tb"` is documented; columns of a table not proven | **Chosen** |
| OpenHTMLtoPDF | [1.4.0, Dec 2026](https://repo1.maven.org/maven2/io/github/openhtmltopdf/openhtmltopdf-pdfbox/maven-metadata.xml), LGPL 2.1 | [Optional module](https://mvnrepository.com/artifact/io.github.openhtmltopdf/openhtmltopdf-rtl-support) for mixed directions; its [guide](https://openhtmltopdf.com/template-guide.pdf) says "some success" with Arabic; a [bug on the order of numbers](https://github.com/openhtmltopdf/openhtmltopdf/pull/299) was reported | Not proven | **Fallback**: easy HTML and CSS |
| OpenPDF | [3.0.5](https://github.com/LibrePDF/OpenPDF) or [3.0.6](https://en.wikipedia.org/wiki/OpenPDF), LGPL 2.1 / MPL | [Java2D and HarfBuzz](https://github.com/LibrePDF/OpenPDF/wiki/Accents,-DIN-91379,-non-Latin-scripts), one global setting | Not proven | No: layout written in Java, line by line |
| Apache PDFBox | 3.0, Apache 2.0 | [OpenType shaping still open](https://issues.apache.org/jira/browse/PDFBOX-3550) | None, no layout | No |
| JasperReports | [7.1.1, LGPL](https://central.sonatype.com/artifact/net.sf.jasperreports/jasperreports/7.1.1) | Through OpenPDF | Not proven | No: heavy, a tool to design reports |
| iText + pdfCalligraph | 9.x, [AGPL or commercial](https://itextpdf.com/AGPL) | Good | Yes | No: AGPL, or a price on request for two licences |
| Chromium, Gotenberg | — | Excellent | Yes | No: another process to run, patch and secure |

## Decision
1. **Apache FOP 2.12**, in the backend process. Templates are XSL-FO, filled by Thymeleaf (already here, XML mode, every value escaped), one template for both languages with `writing-mode` as a variable. FO is more work to write than HTML; one receipt and later a few official documents make it acceptable.
2. The renderer lives in `shared.pdf`, like `shared.excel`. It takes a template name and a model and returns bytes. It knows nothing about receipts. Modules never call FOP directly.
3. **Fonts are files of the application**, never fonts of the machine: the Docker image needs none.
4. **Security:** no value reaches FOP as markup; no URL is resolved except our templates and fonts; no hyphenation file is loaded; version 2.12 or later, because it fixes [CVE-2026-71395](https://www.openwall.com/lists/oss-security/2026/11/11/19) (hyphenation) and [CVE-2026-126627](https://www.openwall.com/lists/oss-security/2026/11/11/15) (temporary files).

### New dependencies (approved by the user at Gate 2)
| Artifact or file | Version | Licence |
|---|---|---|
| `org.apache.xmlgraphics:fop-core` | 2.12 | Apache 2.0 |
| Brought by it: `fop-events`, `fop-util`, `xmlgraphics-commons`, `batik-*` ([listed here](https://central.sonatype.com/artifact/org.apache.xmlgraphics/fop-core)), `fontbox`, `commons-io` | per its POM | Apache 2.0 |
| `jakarta.servlet-api` and `commons-logging`, brought by it | — | excluded, Spring Boot has its own |
| `NotoNaskhArabic-Regular.ttf`, `NotoNaskhArabic-Bold.ttf` ([notofonts/arabic](https://github.com/notofonts/arabic/releases), folder `full`) | 2.021 | SIL OFL 1.1 |
| `NotoSans-Regular.ttf`, `NotoSans-Bold.ttf` (French; [notofonts/latin-greek-cyrillic](https://github.com/notofonts/latin-greek-cyrillic/releases)) | 2.015 | SIL OFL 1.1 |

The licence texts `OFL.txt` are stored beside the fonts. Spare font: [Amiri](https://github.com/aliftype/amiri) (OFL 1.1), Arabic and Latin in one file.

## Spike before the choice is final (first task of the build)
| To prove | Pass |
|---|---|
| Arabic receipt of the spec's example: joined letters, lam-alef, names, "د.ت" | Read by a native speaker |
| `1 234,500`, dates, cheque numbers and a Latin name inside an Arabic line | Same order as in the mockup |
| Two columns and the lines of fees from right to left | Mirrored without a second template |
| Both fonts embedded; missing glyph | No `#`, no substitution, no font of the machine (run in the Docker image) |
| "ANNULÉ / ملغى" across the page | Drawn as an outline if FOP cannot turn Arabic text |
| 20 means and 120 installments | Under 1 second warm, under 3 seconds for the first one (AC-61) |
| Maven | No version conflict with Spring Boot; no AGPL or GPL in the tree |

If one of the first five fails: **fallback** to `io.github.openhtmltopdf:openhtmltopdf-pdfbox` and `openhtmltopdf-rtl-support` (LGPL 2.1, used unmodified as separate jars), same fonts, same test page. If both fail, we come back to the user with Chromium in its own container.

### Result of the spike (2026-12-23, FOP 2.12, JDK 21, Windows)
| Point | Result |
|---|---|
| Joined letters, lam-alef, hamza, "د.ت" | Good. The Arabic receipt was read and accepted by the user on 2026-12-25 |
| Numbers, dates, Latin names in an Arabic line | Right **only if** every run of Latin letters and digits is wrapped in `fo:bidi-override direction="ltr" unicode-bidi="embed"`, with no-break spaces inside. Without it, `2 222,000` and `2026-2027` come out in the wrong order. Two Latin runs with only signs between them also need an invisible right-to-left mark (U+200F) before the signs, or the engine reads them as one. `shared.pdf.PdfText` does both |
| Columns from right to left | Mirrored by `writing-mode="rl-tb"`, same template |
| Fonts | Embedded as subsets. **Use the `full` files of Noto Naskh Arabic 2.021**, which hold Latin letters too: two fonts in one line sit at different heights. Noto Sans 2.015 for French |
| "ملغى" across the page | FOP does not join rotated SVG text. Drawn as an outline made by Java (`Font.layoutGlyphVector`) |
| 120 installments | 0.5 to 0.7 s warm. The first PDF took 5 to 6 s while another build was running: warm the engine up at start. **Open:** measure again alone (AC-61) |
| Dependencies | Batik 1.20, xmlgraphics-commons 2.12, fontbox 3.0.3, commons-io 2.17.0, xml-apis 1.4.01: no AGPL or GPL seen. `jakarta.servlet-api`, `commons-logging` and `xml-apis` are excluded; `xml-apis-ext` stays, the SVG of "Annulé" needs it |
| Docker image without fonts | Good (2026-12-25): both receipts and "Annulé" are printed by the image of `backend/Dockerfile`, on x64. It installs `fontconfig` and `freetype`. **Open:** the same on an Arm server |
| Copying text out of the Arabic PDF | Some letters come out without their dots. The paper is right; search and copy are not |

## Consequences
+ No AGPL, no extra process, one engine for every official document.
+ The same template serves both languages.
− XSL-FO is an old language that few people know. Templates stay few and small.
− FOP brings Batik (SVG), a large library with [recent security fixes](https://smartscope.blog/en/blog/apache-batik-apache-fop-8-vulnerabilities-fixed-batik-2026/). We follow its releases.
− The application grows by several megabytes.
