package com.myschool.testsupport;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.datasource.DelegatingDataSource;

/**
 * Counts the SQL statements of the application, from Hibernate and from plain JDBC alike: {@code
 * @Import(StatementCounter.Configuration.class)}. One request at a time.
 */
public final class StatementCounter {

    private final AtomicLong statements = new AtomicLong();

    /** Statements prepared while this runs. */
    public long during(Supplier<?> work) {
        long before = statements.get();
        work.get();
        return statements.get() - before;
    }

    private Connection counting(Connection connection) {
        return (Connection) Proxy.newProxyInstance(
                Connection.class.getClassLoader(), new Class<?>[] {Connection.class}, (proxy, method, args) -> {
                    if (method.getName().startsWith("prepare")
                            || method.getName().equals("createStatement")) {
                        statements.incrementAndGet();
                    }
                    try {
                        return method.invoke(connection, args);
                    } catch (InvocationTargetException e) {
                        throw e.getCause();
                    }
                });
    }

    @TestConfiguration(proxyBeanMethods = false)
    public static class Configuration {

        private static final StatementCounter COUNTER = new StatementCounter();

        @Bean
        static StatementCounter statementCounter() {
            return COUNTER;
        }

        @Bean
        static BeanPostProcessor countingDataSource() {
            return new BeanPostProcessor() {
                @Override
                public Object postProcessAfterInitialization(Object bean, String name) {
                    return bean instanceof DataSource source
                            ? new DelegatingDataSource(source) {
                                @Override
                                public Connection getConnection() throws SQLException {
                                    return COUNTER.counting(super.getConnection());
                                }
                            }
                            : bean;
                }
            };
        }
    }
}
