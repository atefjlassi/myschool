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

## Payments and receipts (F-105)

```mermaid
flowchart LR
    owner(["👤 Owner"])
    director(["👤 Director"])
    accountant(["👤 Accountant"])
    secretary(["👤 Secretary"])

    subgraph money["Payments of an establishment"]
        p1(["Record a payment,<br/>use a credit"])
        p2(["Print a receipt FR / AR"])
        p3(["See payments, balances,<br/>cash desk of the day"])
        p4(["Mark a cheque or a traite<br/>cleared or rejected"])
        p5(["Give a cheque back,<br/>correct its status"])
        p6(["Cancel a payment,<br/>refund, undo a use of credit"])
        p7(["Decide on months already paid<br/>(keep or release)"])
    end

    secretary --- p1 & p2 & p3
    accountant --- p1 & p2 & p3 & p4
    director --- p1 & p2 & p3 & p4 & p5 & p6 & p7
    owner --- p1 & p2 & p3 & p4 & p5 & p6 & p7
```

Those who receive the money cannot make it disappear: only OWNER and DIRECTOR cancel or refund, and the OWNER sees every cancellation. In the cash desk, a secretary sees only their own payments.

## Payment table, late families and cheques (F-106)

```mermaid
flowchart LR
    owner(["👤 Owner"])
    director(["👤 Director"])
    accountant(["👤 Accountant"])
    secretary(["👤 Secretary"])

    subgraph track["Follow-up of an establishment"]
        t1(["See the table by class,<br/>late families, cheques"])
        t2(["Mark a month paid in one click"])
        t3(["Undo one's own click<br/>(10 minutes, receipt not opened)"])
        t4(["Mark cheques deposited,<br/>remove the mark, cleared"])
        t5(["Set any payment back to « non payé »"])
        t6(["See the totals of a class<br/>and of the school"])
    end

    secretary --- t1 & t2 & t3
    accountant --- t1 & t2 & t3 & t4
    director --- t1 & t2 & t3 & t4 & t5
    owner --- t1 & t2 & t3 & t4 & t5 & t6
```

The totals are separate operations for the OWNER: the answers to the others do not hold them.

## Opening balances (F-110)

```mermaid
flowchart LR
    owner(["👤 Owner"])
    director(["👤 Director"])
    others(["👤 Accountant, secretary"])

    subgraph opening["Start in the middle of the year"]
        o1(["Choose since when<br/>MySchool charges"])
        o2(["Enter what each student still owed<br/>or had paid ahead, by hand"])
        o3(["The same with an Excel file:<br/>download, fill in, check, save"])
        o4(["Change or remove a balance,<br/>see who did it"])
        o5(["See the amounts on the student,<br/>the family and the late families"])
    end

    owner --- o1 & o2 & o3 & o4 & o5
    director --- o1 & o2 & o3 & o4 & o5
    others --- o5
```

Those who receive money cannot enter it: money paid ahead makes a month paid without a receipt.

## Staff accounts (F-107)

```mermaid
flowchart LR
    owner(["👤 Owner"])
    director(["👤 Director"])
    invitee(["👤 Invited person"])

    subgraph staff["Staff of the organization"]
        s1(["Invite, send again, cancel"])
        s2(["Add, change, remove an access"])
        s3(["Stop every access of a person,<br/>give one back"])
        s4(["See who has access to what"])
        s5(["Read the Historique of a person"])
        s6(["Accept: one role in one school,<br/>or in all of them"])
    end

    owner --- s1 & s2 & s3 & s4 & s5
    director --- s1 & s2 & s3 & s4
    invitee --- s6
```

The owner gives directors, secretaries, accountants and teachers, for any school. A director gives secretaries, accountants and teachers of their own schools only. A teacher's access is always for one school (F-111). Nobody changes their own access, and owners are managed from the platform console (ADR-0028).

## Teachers and their classes (F-111)

```mermaid
flowchart LR
    owner(["👤 Owner"])
    director(["👤 Director"])
    office(["👤 Secretary, accountant"])
    teacher(["👤 Teacher"])

    subgraph classes["Classes of the current school year"]
        c1(["Invite a teacher for one school"])
        c2(["Add or remove a class of a teacher"])
        c3(["See who teaches a class"])
        c4(["See one's own classes"])
        c5(["See the pupils of one's class:<br/>names, matricule, girl or boy"])
    end

    owner --- c1 & c2 & c3
    director --- c1 & c2 & c3
    office --- c3
    teacher --- c4 & c5
```

A teacher sees a pupil only with an active access in the school **and** the class today. Each opening of a class is written in the audit log.

## Subjects and coefficients (F-201)

```mermaid
flowchart LR
    lead(["👤 Owner, director"])
    office(["👤 Secretary, accountant"])
    teacher(["👤 Teacher"])

    subgraph subjects["Subjects of a school year"]
        s1(["Fill empty levels from the usual list"])
        s2(["Change the subjects and coefficients of a level"])
        s3(["Create or rename a subject of the school"])
        s4(["Say what a teacher gives in their classes"])
        s5(["See the subjects and teachers of a class"])
        s6(["See one's own subjects in « Mes classes »"])
    end

    lead --- s1 & s2 & s3 & s4 & s5
    office --- s5
    teacher --- s6
```

A director works on their own schools only. A teacher never sees a coefficient, nor what a colleague gives.

**Notes**
- Owner and director share steps 3–6 of the wizard; a director only for **their own** establishment(s) (ADR-0014). Only the owner creates establishments and edits the organization profile (`legalNameFr`, plan, status and slug stay platform-only).
- Accepting is refused (`409 invitation.accountInOtherOrganization`) when it would give a staff role to an account bound to another organization (ADR-0013).
- Owner and director are also "any staff user" (login, language, banners); the generalisation arrows are left out to keep the diagram readable.
