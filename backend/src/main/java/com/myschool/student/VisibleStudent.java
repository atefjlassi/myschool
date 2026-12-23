package com.myschool.student;

/**
 * A child of a family for the current caller (F-104 AC-42).
 *
 * @param inScope false: outside the caller's establishments, only names and establishment may be shown (F-102 AC-28)
 */
public record VisibleStudent(StudentRef student, boolean inScope) {}
