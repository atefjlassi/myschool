package com.myschool.identity.internal.web;

import com.myschool.api.model.EmailDeliveryStatus;
import com.myschool.api.model.InvitationAcceptance;
import com.myschool.api.model.InvitationIssued;
import com.myschool.api.model.InvitationPage;
import com.myschool.api.model.InvitationPreview;
import com.myschool.api.model.InvitationPreviewOrganization;
import com.myschool.api.model.InvitationPreviewState;
import com.myschool.api.model.InvitationRole;
import com.myschool.api.model.InvitationStatus;
import com.myschool.api.model.InvitationSummary;
import com.myschool.api.model.Locale;
import com.myschool.api.model.PageMetadata;
import com.myschool.identity.internal.domain.Invitation;
import com.myschool.identity.internal.invitation.InvitationIssue;
import com.myschool.identity.internal.invitation.PublicInvitationService;
import java.net.URI;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.springframework.data.domain.Page;

/** Invitation internal types to generated OpenAPI DTOs. */
final class InvitationWebMapper {

    private InvitationWebMapper() {}

    static InvitationSummary toSummary(Invitation invitation, Instant now) {
        InvitationStatus status = invitation.isExpired(now)
                ? InvitationStatus.EXPIRED
                : InvitationStatus.fromValue(invitation.getStatus().name());
        return new InvitationSummary()
                .id(invitation.getId())
                .organizationId(invitation.getTenantId())
                .email(invitation.getEmail())
                .role(InvitationRole.fromValue(invitation.getRole().name()))
                .language(Locale.fromValue(invitation.getLanguage()))
                .status(status)
                .expiresAt(utc(invitation.getExpiresAt()))
                .sentCount(invitation.getSentCount())
                .lastSentAt(utc(invitation.getLastSentAt()))
                .acceptedAt(utc(invitation.getAcceptedAt()))
                .revokedAt(utc(invitation.getRevokedAt()))
                .createdAt(utc(invitation.getCreatedAt()));
    }

    static InvitationIssued toIssued(InvitationIssue issue, Instant now) {
        return new InvitationIssued()
                .invitation(toSummary(issue.invitation(), now))
                .invitationUrl(URI.create(issue.invitationUrl()))
                .emailDelivery(issue.emailSent() ? EmailDeliveryStatus.SENT : EmailDeliveryStatus.FAILED);
    }

    static InvitationPage toPage(Page<Invitation> page, Instant now) {
        InvitationPage dto = new InvitationPage()
                .page(new PageMetadata(
                        page.getNumber(), page.getSize(), page.getTotalElements(), page.getTotalPages()));
        page.getContent().forEach(invitation -> dto.addContentItem(toSummary(invitation, now)));
        return dto;
    }

    static InvitationPreview toPreview(PublicInvitationService.Preview preview) {
        InvitationPreview dto = new InvitationPreview()
                .state(InvitationPreviewState.fromValue(preview.state().name()))
                .role(InvitationRole.fromValue(preview.role().name()))
                .language(Locale.fromValue(preview.language()));
        if (preview.organization() != null) {
            dto.organization(new InvitationPreviewOrganization()
                    .legalNameFr(preview.organization().legalNameFr())
                    .legalNameAr(preview.organization().legalNameAr()));
            dto.expiresAt(utc(preview.expiresAt()));
        }
        return dto;
    }

    static InvitationAcceptance toAcceptance(PublicInvitationService.Acceptance acceptance) {
        return new InvitationAcceptance()
                .organizationId(acceptance.organizationId())
                .role(InvitationRole.fromValue(acceptance.role().name()));
    }

    private static OffsetDateTime utc(Instant instant) {
        return instant == null ? null : instant.atOffset(ZoneOffset.UTC);
    }
}
