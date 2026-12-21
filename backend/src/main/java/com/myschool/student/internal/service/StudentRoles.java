package com.myschool.student.internal.service;

/** Role sets of the F-102 operations (design 9.1, rule 10), for {@code EstablishmentAccess}. */
final class StudentRoles {

    /** R: read students, families, guardians. */
    static final String[] READ = {"OWNER", "DIRECTOR", "SECRETARY", "ACCOUNTANT"};

    /** W: register, edit, archive, guardians, address. */
    static final String[] WRITE = {"OWNER", "DIRECTOR", "SECRETARY"};

    /** Matricule change, restore, move to family, delete student, Historique. */
    static final String[] MANAGE = {"OWNER", "DIRECTOR"};

    /** Establishment change, family delete, matricule settings. */
    static final String[] OWNER = {"OWNER"};

    private StudentRoles() {}
}
