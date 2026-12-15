package com.myschool.identity.internal.invitation;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.identity.internal.domain.Role;
import com.myschool.shared.mail.EmailMessage;
import java.time.Instant;
import org.junit.jupiter.api.Test;

/** F-004 AC-2 / design 7: FR and AR invitation emails, no extra data. */
class InvitationEmailRendererTest {

    private static final String LINK = "http://localhost:3000/fr/invitations/" + "a".repeat(43);
    // 2026-12-22T23:30Z is already 23/12 in Tunis (UTC+1)
    private static final Instant EXPIRES = Instant.parse("2026-12-22T23:30:00Z");

    private final InvitationEmailRenderer renderer = new InvitationEmailRenderer();

    // AC-2
    @Test
    void render_french_ltrWithNameRoleLinkAndTunisDate() {
        EmailMessage message = renderer.render(
                "owner@example.tn", "fr", Role.OWNER, "École Les Oliviers", "مدرسة الزياتين", LINK, EXPIRES);

        assertThat(message.to()).isEqualTo("owner@example.tn");
        assertThat(message.subject()).isEqualTo("Invitation à rejoindre École Les Oliviers sur MySchool");
        assertThat(message.htmlBody())
                .contains("lang=\"fr\"", "dir=\"ltr\"", "École Les Oliviers", "propriétaire", LINK, "23/12/2026")
                .doesNotContain("مدرسة")
                .doesNotContain("owner@example.tn");
        assertThat(message.textBody()).contains("École Les Oliviers", LINK, "23/12/2026", "ignorez");
        assertThat(message.tag()).isEqualTo("invitation");
    }

    // AC-2: Arabic, RTL, Arabic legal name, Latin digits for the date
    @Test
    void render_arabic_rtlWithArabicNameAndLatinDigits() {
        EmailMessage message = renderer.render(
                "owner@example.tn", "ar", Role.OWNER, "École Les Oliviers", "مدرسة الزياتين", LINK, EXPIRES);

        assertThat(message.subject()).contains("مدرسة الزياتين");
        assertThat(message.htmlBody())
                .contains("lang=\"ar\"", "dir=\"rtl\"", "مدرسة الزياتين", "المالك", LINK, "23/12/2026")
                .doesNotContain("École Les Oliviers");
        assertThat(message.textBody()).contains("مدرسة الزياتين", LINK);
    }

    // AC-2: no Arabic legal name -> the French one
    @Test
    void render_arabicWithoutArabicName_fallsBackToFrench() {
        EmailMessage message =
                renderer.render("owner@example.tn", "ar", Role.OWNER, "École El Amal", null, LINK, EXPIRES);

        assertThat(message.subject()).contains("École El Amal");
    }
}
