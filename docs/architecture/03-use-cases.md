# 3. Use cases

What is built up to F-101. Mermaid has no native use-case diagram, so actors are drawn as rounded nodes and use cases as stadium nodes, grouped by system boundary. Role names follow the glossary (Promoteur = `OWNER`, Directeur = `DIRECTOR`).

```mermaid
flowchart LR
    admin(["👤 Platform admin"])
    owner(["👤 Owner<br/>(Promoteur)"])
    director(["👤 Director"])
    staffuser(["👤 Any staff / family user"])
    invitee(["👤 Invitee<br/>(no account yet)"])
    kc(["⚙ Keycloak"])

    subgraph console["Platform console (FR)"]
        uc1(["Create / edit organization"])
        uc2(["Change status<br/>trial → active → suspended → archived"])
        uc3(["Invite owner<br/>resend / revoke"])
        uc4(["Read audit log"])
    end

    subgraph public["Public invitation pages (FR/AR)"]
        uc5(["Preview invitation"])
        uc6(["Request account setup email"])
        uc7(["Accept invitation"])
    end

    subgraph app["School app (FR/AR, RTL)"]
        uc8(["Log in / log out,<br/>reset password"])
        uc9(["Switch language"])
        uc10(["Switch organization<br/>(family-only accounts, ADR-0013)"])
        uc11(["Run setup wizard"])
        uc12(["Edit organization profile"])
        uc13(["Create / edit / delete establishments"])
        uc14(["Manage academic year & terms"])
        uc15(["Choose offered levels & sections"])
        uc16(["Create classes in bulk, rename, deactivate"])
        uc17(["Declare services"])
        uc18(["See banners:<br/>suspended, plan expiring"])
    end

    admin --- uc1 & uc2 & uc3 & uc4
    invitee --- uc5 & uc6 & uc7
    uc6 -. "«include» create user +<br/>choose-password email" .-> kc
    staffuser --- uc8 & uc9 & uc10 & uc18
    owner --- uc11 & uc12 & uc13
    owner --- uc14 & uc15 & uc16 & uc17
    director --- uc14 & uc15 & uc16 & uc17
    uc11 -. "«include»" .-> uc12 & uc13 & uc14 & uc15 & uc16 & uc17
```

**Notes**
- Owner and director share steps 3–6 of the wizard; a director only for **their own** establishment(s) (ADR-0014). Only the owner creates establishments and edits the organization profile (`legalNameFr`, plan, status and slug stay platform-only).
- Accepting is refused (`409 invitation.accountInOtherOrganization`) when it would give a staff role to an account bound to another organization (ADR-0013).
- Owner and director are also "any staff user" (login, language, banners); the generalisation arrows are left out to keep the diagram readable.
- No director account can be created from the UI yet: staff invitations come with F-107.
