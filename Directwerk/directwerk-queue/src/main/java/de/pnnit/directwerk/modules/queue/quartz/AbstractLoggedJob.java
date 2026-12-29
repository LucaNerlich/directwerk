package de.pnnit.directwerk.modules.queue.quartz;

import lombok.extern.slf4j.Slf4j;
import org.quartz.JobExecutionContext;
import org.quartz.JobExecutionException;
import org.springframework.scheduling.quartz.QuartzJobBean;

/**
 * Scheduled batch job that logs failures and rethrows them so Quartz records the failure.
 */
@Slf4j
public abstract class AbstractLoggedJob extends QuartzJobBean {

    /**
     * Runs one batch.
     */
    protected abstract void runBatch();

    /**
     * Human-readable job subject used in failure logs.
     */
    protected abstract String jobLabel();

    @Override
    protected final void executeInternal(JobExecutionContext context) throws JobExecutionException {
        try {
            runBatch();
        } catch (Exception ex) {
            log.error(
                    "{} job failed job={} trigger={} fireTime={}",
                    jobLabel(),
                    context.getJobDetail().getKey(),
                    context.getTrigger().getKey(),
                    context.getFireTime(),
                    ex
            );
            throw new JobExecutionException(jobLabel() + " batch failed", ex);
        }
    }
}
