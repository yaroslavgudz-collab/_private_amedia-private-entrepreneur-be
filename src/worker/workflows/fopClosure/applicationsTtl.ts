import { log } from '@diia-inhouse/workflow/operations'

import { scheduleActivities } from './activityProxies.js'

export async function startFopClosureApplicationsTtlWorkflow(): Promise<void> {
    log.info('FOP closure applications TTL workflow is being started')

    const [draftsResult, applicationsResult, sendingResult, unconfirmedResult, cleanupResult] = await Promise.allSettled([
        scheduleActivities.cancelOutdatedDrafts(),
        scheduleActivities.closeOutdatedApplications(),
        scheduleActivities.resumeSendingApplications(),
        scheduleActivities.expireUnconfirmedApplications(),
        scheduleActivities.cleanupFinishedApplications(),
    ])

    if (draftsResult.status === 'rejected') {
        log.error('Failed to cancel outdated FOP closure drafts', { err: draftsResult.reason })
    }

    if (applicationsResult.status === 'rejected') {
        log.error('Failed to close outdated FOP closure applications', { err: applicationsResult.reason })
    }

    if (sendingResult.status === 'rejected') {
        log.error('Failed to resume sending FOP closure applications', { err: sendingResult.reason })
    }

    if (unconfirmedResult.status === 'rejected') {
        log.error('Failed to expire unconfirmed FOP closure applications', { err: unconfirmedResult.reason })
    }

    if (cleanupResult.status === 'rejected') {
        log.error('Failed to clean up finished FOP closure applications', { err: cleanupResult.reason })
    }

    log.info('FOP closure applications TTL workflow has been completed')
}
