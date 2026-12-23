package com.myschool.shared.persistence;

import java.util.function.Supplier;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Programmatic transactions for services that audit failures with {@code AuditLog.guard} (which must
 * run outside the business transaction, so the failure event survives the rollback).
 */
@Component
public class Transactions {

    private final TransactionTemplate readWrite;
    private final TransactionTemplate readOnly;

    public Transactions(PlatformTransactionManager transactionManager) {
        this.readWrite = new TransactionTemplate(transactionManager);
        this.readOnly = new TransactionTemplate(transactionManager);
        this.readOnly.setReadOnly(true);
    }

    public <T> T inTransaction(Supplier<T> action) {
        return readWrite.execute(status -> action.get());
    }

    /** Runs {@code action}, then undoes it: a preview made by the change itself (F-104 AC-10). */
    public <T> T rolledBack(Supplier<T> action) {
        return readWrite.execute(status -> {
            status.setRollbackOnly();
            return action.get();
        });
    }

    public <T> T readOnly(Supplier<T> action) {
        return readOnly.execute(status -> action.get());
    }
}
