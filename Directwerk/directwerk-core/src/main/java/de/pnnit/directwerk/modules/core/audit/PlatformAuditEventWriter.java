package de.pnnit.directwerk.modules.core.audit;

import de.pnnit.directwerk.modules.core.entity.PlatformAuditEvent;
import de.pnnit.directwerk.modules.core.repository.PlatformAuditEventRepository;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
class PlatformAuditEventWriter {

    private final PlatformAuditEventRepository platformAuditEventRepository;

    // Spring's default transaction attribute source ignores @Transactional on non-public
    // methods, so this method must be public for REQUIRES_NEW to apply (#1446). The class may
    // stay package-private; CGLIB proxies it in the same package.
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void write(String action, Long tenantId, Long actorUserId, Map<String, Object> details) {
        PlatformAuditEvent event = new PlatformAuditEvent();
        event.setAction(action);
        event.setTenantId(tenantId);
        event.setDetails(details);
        event.setActorUserId(actorUserId);
        platformAuditEventRepository.save(event);
    }
}
