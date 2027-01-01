# Domain glossary (EN code name / FR / AR)

Code uses the **English** name. UI uses FR/AR. Add new terms here before using them.

| Code (EN) | Français | العربية | Notes |
|---|---|---|---|
| Tenant / Organization | Organisation / Promoteur | المؤسسة / الباعث | The paying customer; may own several establishments |
| Establishment | Établissement | مؤسسة تربوية | A physical school |
| AcademicYear | Année scolaire | السنة الدراسية | e.g. 2026-2027 |
| Term | Trimestre | الثلاثي | 3 per year |
| Cycle | Cycle | المرحلة | Préscolaire, Primaire, Préparatoire (collège), Secondaire |
| Level | Niveau / Année | المستوى / السنة | 1ère année de base … 4ème année secondaire |
| Section | Section / Filière | الشعبة | Lycée: Lettres, Mathématiques, Sciences expérimentales, Sciences techniques, Sciences de l'informatique, Économie et gestion, Sport… |
| SchoolClass | Classe | القسم | e.g. 7B1 — `Class` is a Java keyword-ish name, hence `SchoolClass` |
| Subject | Matière | المادة | |
| Coefficient | Coefficient | الضارب | Per subject × level × section |
| Subject of a level | Matière d'un niveau | مادة المستوى | One subject in one offered level, with its coefficient and order (F-201). Arabic **[VERIFY]** |
| Optional subject | Matière à option | مادة اختيارية | Chosen by each pupil in 3ème and 4ème secondaire (F-203). Arabic **[VERIFY]** |
| Student | Élève | التلميذ | |
| Guardian | Tuteur / Parent | الولي | |
| Family | Famille / Foyer | العائلة | Billing account; groups siblings and guardians (ADR-0005) |
| Membership | Rôle / Affectation | الصلاحية | User × role × establishment (or all) within a tenant |
| Staff (page) | Personnel | الموظفون | People with an access: owner, director, secretary, accountant (F-107), teacher (F-111). Arabic **[VERIFY]** |
| Access | Accès | الصلاحيات | One role in one place: one school, or "Toutes les écoles" (كل المدارس). In the code: one `membership` row. Arabic **[VERIFY]** |
| Stop an access | Arrêter l'accès | إيقاف الدخول | The person can no longer sign in to the school; their name stays on payments and in the history. Arabic **[VERIFY]** |
| Staff role | Rôle du personnel | دور الإطار | `OWNER`, `DIRECTOR`, `SECRETARY`, `ACCOUNTANT`, `TEACHER`; an account with one belongs to a single organization (ADR-0013) |
| Family role | Rôle familial | دور عائلي | `PARENT`, `STUDENT`; an account with only these may belong to several organizations |
| Role `OWNER` | Promoteur | الباعث | Organization-wide |
| Role `DIRECTOR` | Directeur | المدير | |
| Role `SECRETARY` | Secrétaire | الكاتب | |
| Role `ACCOUNTANT` | Comptable | المحاسب | |
| Role `TEACHER` | Enseignant | المدرّس | |
| My classes | Mes classes | أقسامي | Page of a teacher: the classes they have in the current school year (F-111). Arabic **[VERIFY]** |
| Class of a teacher | Classe d'un enseignant | قسم المدرّس | One teacher in one class, from one date to another (F-111). Arabic **[VERIFY]** |
| Role `PARENT` | Parent | الولي | Same term as Guardian |
| Role `STUDENT` | Élève | التلميذ | |
| Nav: Payments | Paiements | الدفوعات | Sidebar placeholder (F-105) |
| Nav: Marks | Notes | الأعداد | Sidebar placeholder (R2) |
| Nav: Absences | Absences | الغيابات | Sidebar placeholder (R2) |
| OfferedLevel | Niveau ouvert | المستوى المفتوح | A catalog level the establishment offers this year |
| Service (`SchoolService`) | Service / Prestation | خدمة | Cantine, transport, garderie, étude, club; code name `SchoolService` (module `finance`, F-101) because `Service` clashes with Spring |
| Subscription | Abonnement | اشتراك | Student × service, from one month to another (F-104) |
| Matricule | Matricule | المعرف | Student number, unique per organization |
| StudentNumbering | Numérotation des matricules | ترقيم المعرفات | Organization setting: prefix + width; one sequence per organization (F-102) |
| PrimaryGuardian | Tuteur principal | الولي الرئيسي | Exactly one per family; payer on receipts, SMS target (F-102) — AR wording **[VERIFY]** |
| Relationship | Lien de parenté | صلة القرابة | Guardian → children of the family: `FATHER` Père / الأب, `MOTHER` Mère / الأم, `LEGAL_GUARDIAN` Tuteur légal / الوصي **[VERIFY]**, `GRANDPARENT` Grand-parent / الجد أو الجدة, `OTHER` Autre / آخر |
| Gender | Sexe | الجنس | `MALE` Garçon / ذكر, `FEMALE` Fille / أنثى |
| Registration | Nouvelle inscription | ترسيم جديد / تسجيل جديد | Creating a family + guardians + first student (F-102); not the class `Enrollment` (F-103) — AR wording **[VERIFY]** |
| Archive (student) | Archiver | أرشفة | Normal end of a student file; reasons `LEFT` Départ / مغادرة, `TRANSFERRED` Transfert / نقلة **[VERIFY]**, `OTHER` Autre / آخر |
| PossibleDuplicate | Doublon possible | تكرار محتمل | Same normalized names + birth date in the organization |
| Record history | Historique | السجل | Audit events of one student or family (who viewed/changed, when) |
| Nav: Students | Élèves | التلاميذ | Sidebar item (F-102) |
| Families | Familles | العائلات | Button on "Élèves", not in the sidebar (F-102, IMP-007) |
| OpeningBalance | Solde d'ouverture | الرصيد الافتتاحي | Paid/owed amounts before onboarding mid-year |
| TaxId | Matricule fiscal | المعرف الجبائي | Organization's tax identifier |
| Enrollment | Inscription en classe | الترسيم | Student × academic year × level, with a class once it is known (F-103) |
| Without a class | Sans classe | دون قسم | Enrolled at a level, class not chosen yet (F-103) — AR wording **[VERIFY]** |
| Evaluation | Devoir | فرض | Types below |
| ContinuousAssessment | Devoir de contrôle | فرض مراقبة | |
| SummativeExam | Devoir de synthèse | فرض تأليفي | |
| Mark | Note | العدد | /20, `BigDecimal` scale 2 |
| TermAverage | Moyenne trimestrielle | المعدل الثلاثي | |
| AnnualAverage | Moyenne annuelle | المعدل السنوي | Secondaire commonly (T1 + 2·T2 + 2·T3)/5 — **verify, keep configurable** |
| ReportCard | Bulletin | بطاقة الأعداد | |
| FeePlan | Grille tarifaire | تعريفة | All prices of one establishment for one school year (F-104) |
| Fee | Frais | معلوم | One line of the fee plan: tuition (Scolarité / معلوم الدراسة), registration (Frais d'inscription / معلوم الترسيم), service, other (F-104) — AR wording **[VERIFY]** |
| Installment | Échéance | قسط | One amount to pay: student × fee × period, with a due date (F-104) |
| Discount | Remise | تخفيض | `SIBLING` Fratrie, `STAFF` Enfant du personnel, `INDIVIDUAL` Individuelle (F-104) — AR wording **[VERIFY]** |
| Invoice | Facture | فاتورة | A legal invoice, if one is ever needed; the amount to pay is `Installment` |
| Payment | Paiement / Règlement | دفع / خلاص | |
| Cheque | Chèque | صك | Often post-dated: track bank, number, due date, status |
| Receipt | Reçu | وصل خلاص | |
| PaymentMeans | Moyen de paiement | وسيلة الدفع | One part of a payment: `CASH` Espèces / نقدا, `CHEQUE` Chèque / صك, `BILL_OF_EXCHANGE` Traite / كمبيالة, `TRANSFER` Virement / تحويل بنكي (F-105) — AR wording **[VERIFY]** |
| BillOfExchange | Traite / Lettre de change | كمبيالة | A signed promise to pay on a date, collected by the bank; same statuses as a cheque (F-105) — AR wording **[VERIFY]** |
| Cheque status | Statut du chèque | حالة الصك | `RECEIVED` Reçu, à encaisser / في انتظار الاستخلاص, `CLEARED` Encaissé / مستخلص, `REJECTED` Rejeté / مرفوض, `RETURNED` Rendu à la famille / مُرجع إلى العائلة (F-105) — AR wording **[VERIFY]** |
| Allocation | Répartition | توزيع المبلغ | Which part of a payment pays which installment (F-105) — AR wording **[VERIFY]** |
| Covered | Couvert par chèque / par traite | مغطى بصك / بكمبيالة | Cheque or traite received, money not yet on the account (F-105) — AR wording **[VERIFY]** |
| Balance due | Reste à payer | الباقي للدفع | Installments less what is paid and what is covered (F-105) — AR wording **[VERIFY]** |
| Late | En retard | متأخر | Something is left on an installment and its due date has passed; `late`, `lateSince` (F-105 AC-16, F-106) |
| PaymentGrid | Suivi par classe | متابعة حسب القسم | Table of a class: students × months, with the state of each month (F-106) — AR wording **[VERIFY]** |
| Unpaid list | Impayés | المبالغ المتأخرة | Families with a late amount in one establishment (F-106) — AR wording **[VERIFY]** |
| Cheque deposit | Remise à la banque | إيداع في البنك | Date a cheque or traite was taken to the bank, `depositedOn`; the status stays `RECEIVED`. Before it: À déposer / للإيداع (F-106) — AR wording **[VERIFY]** |
| Opening balance | Solde d'ouverture | الرصيد الافتتاحي | What one student still owed, or had paid ahead, when billing started in MySchool (F-110) — AR wording **[VERIFY]** |
| Still owed | Reste dû | باقٍ للدفع | Opening balance: debt from before the first month billed (F-110) — AR wording **[VERIFY]** |
| Paid ahead | Payé d'avance | مدفوع مسبقا | Opening balance: money received before MySchool for months billed in MySchool, without a receipt (F-110) — AR wording **[VERIFY]** |
| Credit | Avoir | رصيد دائن | Money of a family in one establishment, not yet used for an installment (F-105) — AR wording **[VERIFY]** |
| Refund | Remboursement | استرجاع مبلغ | Credit given back to the family (F-105) — AR wording **[VERIFY]** |
| Payer | Payeur | الدافع | The guardian named on the payment and the receipt; the primary guardian by default (F-105) — AR wording **[VERIFY]** |
| Duplicate (receipt) | Duplicata | نسخة ثانية | Every print of a receipt after the first (F-105) — AR wording **[VERIFY]** |
| Cash desk of the day | Caisse du jour | صندوق اليوم | Payments, refunds and cancellations recorded on one day (F-105) — AR wording **[VERIFY]** |
| Absence | Absence | غياب | |
| Lateness | Retard | تأخير | |
| CIN | CIN | بطاقة التعريف الوطنية | Sensitive PII |
| Login page | Page de connexion | صفحة تسجيل الدخول | Keycloak theme `myschool` (F-007); one page for all schools |
| Password reset | Réinitialisation du mot de passe | إعادة تعيين كلمة المرور | "Mot de passe oublié ?" / "نسيت كلمة المرور؟"; link valid 30 min |
| Account activation | Activation du compte | تفعيل الحساب | Invitee's first setup by Keycloak action e-mail (ADR-0011): check name, choose password; link valid 24 h |
