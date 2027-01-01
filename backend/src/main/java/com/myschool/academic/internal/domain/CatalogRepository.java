package com.myschool.academic.internal.domain;

import jakarta.persistence.EntityManager;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/** Read-only access to the global catalog (no tenant restriction: no tenant_id). */
@Repository
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class CatalogRepository {

    private final EntityManager entityManager;

    /** Current release = highest version. */
    public short currentVersion() {
        Short version = entityManager
                .createQuery("select max(r.version) from CatalogRelease r", Short.class)
                .getSingleResult();
        return version == null ? 0 : version;
    }

    public List<CatalogCycle> cycles() {
        return entityManager
                .createQuery("select c from CatalogCycle c order by c.sortOrder", CatalogCycle.class)
                .getResultList();
    }

    /** Current (non-retired) levels in global order. */
    public List<CatalogLevel> currentLevels() {
        return entityManager
                .createQuery(
                        "select l from CatalogLevel l where l.retiredIn is null order by l.sortOrder",
                        CatalogLevel.class)
                .getResultList();
    }

    public List<CatalogSection> sections() {
        return entityManager
                .createQuery("select s from CatalogSection s", CatalogSection.class)
                .getResultList();
    }

    /** Published school calendars, oldest first. */
    public List<CatalogSchoolYear> schoolYears() {
        return entityManager
                .createQuery("select y from CatalogSchoolYear y order by y.startDate", CatalogSchoolYear.class)
                .getResultList();
    }

    public List<CatalogSchoolTerm> schoolTerms() {
        return entityManager
                .createQuery("select t from CatalogSchoolTerm t order by t.ordinal", CatalogSchoolTerm.class)
                .getResultList();
    }

    public List<CatalogLevelSection> levelSections() {
        return entityManager
                .createQuery("select ls from CatalogLevelSection ls order by ls.sortOrder", CatalogLevelSection.class)
                .getResultList();
    }

    /** Usual subjects still proposed (F-201). */
    public List<CatalogSubject> currentSubjects() {
        return entityManager
                .createQuery("select s from CatalogSubject s where s.retiredIn is null", CatalogSubject.class)
                .getResultList();
    }

    /** Usual subjects of every level and section, in the order of the report card (F-201). */
    public List<CatalogLevelSubject> levelSubjects() {
        return entityManager
                .createQuery("select ls from CatalogLevelSubject ls order by ls.sortOrder", CatalogLevelSubject.class)
                .getResultList();
    }

    /** Every level, retired ones included: a school may still offer one. */
    public List<CatalogLevel> allLevels() {
        return entityManager
                .createQuery("select l from CatalogLevel l", CatalogLevel.class)
                .getResultList();
    }
}
