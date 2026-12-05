package de.pnnit.directwerk.modules.core.audit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import java.lang.reflect.Method;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionAttribute;

class PlatformAuditEventWriterTest {

    @Test
    void theWriteMethodIsPublicAndRequiresANewTransaction() throws Exception {
        // #1446: Spring ignores @Transactional on non-public methods, so the audit write would
        // silently join (and roll back with) the caller's transaction.
        Method write = PlatformAuditEventWriter.class.getMethod(
                "write", String.class, Long.class, Long.class, Map.class);
        TransactionAttribute attribute = new AnnotationTransactionAttributeSource()
                .getTransactionAttribute(write, PlatformAuditEventWriter.class);

        assertNotNull(attribute);
        assertEquals(
                TransactionDefinition.PROPAGATION_REQUIRES_NEW,
                attribute.getPropagationBehavior());
    }
}
