import { AsyncLocalStorage } from 'node:async_hooks'

import { DateTime } from 'luxon'

import { Cursor, QueryOptions, Types, sanitizeFilter, trusted } from '@diia-inhouse/db'
import { AlsData, StatusHistoryItem } from '@diia-inhouse/types'
import type { Utils } from '@diia-inhouse/utils'

import FopClosureApplicationModel from '#models/fopClosureApplication.js'
import {
    FopClosureApplication,
    FopClosureApplicationCancelledReasonCode,
    FopClosureApplicationClosableStatus,
    FopClosureApplicationClosableStatuses,
    FopClosureApplicationDraftStatus,
    FopClosureApplicationDraftStatuses,
    FopClosureApplicationExpiredReasonCode,
    FopClosureApplicationFinishedStatuses,
    FopClosureApplicationReasonCodes,
    FopClosureApplicationStatus,
    FopClosureApplicationStatuses,
} from '#models/fopClosureApplication.types.js'

export default class FopClosureApplicationRepository {
    private readonly closedReasonCodes = {
        [FopClosureApplicationStatuses.Accepted]: FopClosureApplicationReasonCodes.ClosedAccepted,
        [FopClosureApplicationStatuses.Rejected]: FopClosureApplicationReasonCodes.ClosedRejected,
        [FopClosureApplicationStatuses.Expired]: FopClosureApplicationReasonCodes.ClosedExpired,
    } as const

    private readonly cancelledReasonCodes = {
        [FopClosureApplicationStatuses.Draft]: FopClosureApplicationReasonCodes.CancelledDraft,
        [FopClosureApplicationStatuses.SignatureAwaiting]: FopClosureApplicationReasonCodes.CancelledSignatureAwaiting,
    } as const

    constructor(
        private readonly utils: Utils,
        private readonly asyncLocalStorage: AsyncLocalStorage<AlsData>,
    ) {}

    async createDraft(userIdentifier: string, dataId: Types.ObjectId, rfId: number): Promise<FopClosureApplication> {
        const applicationId = this.utils.random.generateUUID()
        const now = DateTime.utc().toJSDate()
        const status = FopClosureApplicationStatuses.Draft

        const created = await FopClosureApplicationModel.create({
            applicationId,
            userIdentifier,
            status,
            statusDate: now,
            statusHistory: [this.getStatusHistoryItem(status, now)],
            dataId,
            rfId,
        })

        return created.toObject()
    }

    async deleteDraft(userIdentifier: string, applicationId: string): Promise<void> {
        const status = FopClosureApplicationStatuses.Draft

        await FopClosureApplicationModel.deleteOne(sanitizeFilter({ userIdentifier, applicationId, status }))
    }

    findLatestByUserIdentifier(userIdentifier: string): Promise<FopClosureApplication | null> {
        return FopClosureApplicationModel.findOne(sanitizeFilter({ userIdentifier })).sort({ createdAt: -1 }).lean<FopClosureApplication>()
    }

    findOwnByApplicationId(userIdentifier: string, applicationId: string): Promise<FopClosureApplication | null> {
        return FopClosureApplicationModel.findOne(sanitizeFilter({ userIdentifier, applicationId })).lean<FopClosureApplication>()
    }

    findOneByApplicationId(applicationId: string): Promise<FopClosureApplication | null> {
        return FopClosureApplicationModel.findOne(sanitizeFilter({ applicationId })).lean<FopClosureApplication>()
    }

    setDraftRfId(userIdentifier: string, applicationId: string, rfId: number): Promise<FopClosureApplication | null> {
        return FopClosureApplicationModel.findOneAndUpdate(
            sanitizeFilter({ userIdentifier, applicationId, status: trusted({ $in: [...FopClosureApplicationDraftStatuses] }) }),
            { $set: { rfId } },
            { returnDocument: 'after' },
        ).lean<FopClosureApplication>()
    }

    markAsSignatureAwaiting(
        userIdentifier: string,
        applicationId: string,
        expectedStatus: FopClosureApplicationDraftStatus,
        applicationFileId: string,
    ): Promise<FopClosureApplication | null> {
        const now = DateTime.utc().toJSDate()
        const status = FopClosureApplicationStatuses.SignatureAwaiting
        const update =
            expectedStatus === status
                ? { $set: { applicationFileId } }
                : { $set: { status, statusDate: now, applicationFileId }, $push: { statusHistory: this.getStatusHistoryItem(status, now) } }

        return FopClosureApplicationModel.findOneAndUpdate(
            sanitizeFilter({ userIdentifier, applicationId, status: expectedStatus }),
            update,
            { returnDocument: 'before' },
        ).lean<FopClosureApplication>()
    }

    markAsSending(userIdentifier: string, applicationId: string, applicationFileId: string): Promise<FopClosureApplication | null> {
        const now = DateTime.utc().toJSDate()
        const status = FopClosureApplicationStatuses.Sending

        return FopClosureApplicationModel.findOneAndUpdate(
            sanitizeFilter({ userIdentifier, applicationId, applicationFileId, status: FopClosureApplicationStatuses.SignatureAwaiting }),
            { $set: { status, statusDate: now, submittedAt: now }, $push: { statusHistory: this.getStatusHistoryItem(status, now) } },
            { returnDocument: 'after' },
        ).lean<FopClosureApplication>()
    }

    markAsCancelledByApplicant(
        userIdentifier: string,
        applicationId: string,
        expectedStatus: FopClosureApplicationDraftStatus,
    ): Promise<FopClosureApplication | null> {
        return this.markAsCancelled({ userIdentifier, applicationId, status: expectedStatus }, this.cancelledReasonCodes[expectedStatus])
    }

    markAsCancelledBySystem(applicationId: string): Promise<FopClosureApplication | null> {
        return this.markAsCancelled(
            { applicationId, status: trusted({ $in: [...FopClosureApplicationDraftStatuses] }) },
            FopClosureApplicationReasonCodes.CancelledBySystem,
        )
    }

    markAsAccepted(applicationId: string, opId: number): Promise<FopClosureApplication | null> {
        const now = DateTime.utc().toJSDate()
        const status = FopClosureApplicationStatuses.Accepted

        return FopClosureApplicationModel.findOneAndUpdate(
            sanitizeFilter({ applicationId, status: FopClosureApplicationStatuses.Sending }),
            {
                $set: { status, statusDate: now, opId },
                $push: { statusHistory: this.getStatusHistoryItem(status, now) },
            },
            { returnDocument: 'before' },
        ).lean<FopClosureApplication>()
    }

    setExtractFileId(applicationId: string, extractFileId: string): Promise<FopClosureApplication | null> {
        return FopClosureApplicationModel.findOneAndUpdate(
            sanitizeFilter({ applicationId, status: FopClosureApplicationStatuses.Accepted, extractFileId: trusted({ $exists: false }) }),
            { $set: { extractFileId } },
            { returnDocument: 'after' },
        ).lean<FopClosureApplication>()
    }

    markAsRejected(applicationId: string, rejectionReason?: string): Promise<FopClosureApplication | null> {
        const now = DateTime.utc().toJSDate()
        const status = FopClosureApplicationStatuses.Rejected

        return FopClosureApplicationModel.findOneAndUpdate(
            sanitizeFilter({ applicationId, status: FopClosureApplicationStatuses.Sending }),
            {
                $set: { status, statusDate: now, ...(rejectionReason && { rejectionReason }) },
                $push: { statusHistory: this.getStatusHistoryItem(status, now) },
            },
            { returnDocument: 'before' },
        ).lean<FopClosureApplication>()
    }

    markAsExpired(applicationId: string, reasonCode: FopClosureApplicationExpiredReasonCode): Promise<FopClosureApplication | null> {
        const now = DateTime.utc().toJSDate()
        const status = FopClosureApplicationStatuses.Expired

        return FopClosureApplicationModel.findOneAndUpdate(
            sanitizeFilter({ applicationId, status: FopClosureApplicationStatuses.Sending }),
            {
                $set: { status, statusDate: now, reasonCode },
                $push: { statusHistory: this.getStatusHistoryItem(status, now) },
            },
            { returnDocument: 'before' },
        ).lean<FopClosureApplication>()
    }

    markAsClosed(applicationId: string, expectedStatus: FopClosureApplicationClosableStatus): Promise<FopClosureApplication | null> {
        const now = DateTime.utc().toJSDate()
        const status = FopClosureApplicationStatuses.Closed
        const reasonCode = this.closedReasonCodes[expectedStatus]

        return FopClosureApplicationModel.findOneAndUpdate(
            sanitizeFilter({ applicationId, status: expectedStatus }),
            {
                $set: { status, statusDate: now, reasonCode },
                $unset: { applicationFileId: 1, extractFileId: 1, dataId: 1 },
                $push: { statusHistory: this.getStatusHistoryItem(status, now) },
            },
            { returnDocument: 'before' },
        ).lean<FopClosureApplication>()
    }

    findOutdatedDraftsCursor(createdBefore: Date, batchSize: number): Cursor<FopClosureApplication, QueryOptions<FopClosureApplication>> {
        return FopClosureApplicationModel.find(
            sanitizeFilter({
                status: trusted({ $in: [...FopClosureApplicationDraftStatuses] }),
                createdAt: trusted({ $lt: createdBefore }),
            }),
        )
            .sort({ createdAt: 1 })
            .select({ applicationId: 1 })
            .cursor({ batchSize })
    }

    findOutdatedClosableCursor(
        statusDateBefore: Date,
        batchSize: number,
    ): Cursor<FopClosureApplication, QueryOptions<FopClosureApplication>> {
        return FopClosureApplicationModel.find(
            sanitizeFilter({
                status: trusted({ $in: [...FopClosureApplicationClosableStatuses] }),
                statusDate: trusted({ $lt: statusDateBefore }),
            }),
        )
            .sort({ statusDate: 1 })
            .select({ applicationId: 1 })
            .cursor({ batchSize })
    }

    findSendingCursor(statusDateBefore: Date, batchSize: number): Cursor<FopClosureApplication, QueryOptions<FopClosureApplication>> {
        return FopClosureApplicationModel.find(
            sanitizeFilter({
                status: FopClosureApplicationStatuses.Sending,
                statusDate: trusted({ $lt: statusDateBefore }),
            }),
        )
            .sort({ statusDate: 1 })
            .select({ applicationId: 1 })
            .cursor({ batchSize })
    }

    findFinishedCursor(statusDateBefore: Date, batchSize: number): Cursor<FopClosureApplication, QueryOptions<FopClosureApplication>> {
        return FopClosureApplicationModel.find(
            sanitizeFilter({
                status: trusted({ $in: [...FopClosureApplicationFinishedStatuses] }),
                statusDate: trusted({ $lt: statusDateBefore }),
            }),
        )
            .sort({ statusDate: 1 })
            .select({ applicationId: 1 })
            .cursor({ batchSize })
    }

    async deleteFinished(applicationId: string): Promise<void> {
        await FopClosureApplicationModel.deleteOne(
            sanitizeFilter({ applicationId, status: trusted({ $in: [...FopClosureApplicationFinishedStatuses] }) }),
        )
    }

    private markAsCancelled(
        filter: Record<string, unknown>,
        reasonCode: FopClosureApplicationCancelledReasonCode,
    ): Promise<FopClosureApplication | null> {
        const now = DateTime.utc().toJSDate()
        const status = FopClosureApplicationStatuses.Cancelled

        return FopClosureApplicationModel.findOneAndUpdate(
            sanitizeFilter(filter),
            {
                $set: { status, statusDate: now, reasonCode },
                $unset: { applicationFileId: 1, dataId: 1 },
                $push: { statusHistory: this.getStatusHistoryItem(status, now) },
            },
            { returnDocument: 'before' },
        ).lean<FopClosureApplication>()
    }

    private getStatusHistoryItem(status: FopClosureApplicationStatus, date: Date): StatusHistoryItem<FopClosureApplicationStatus> {
        const traceId = this.asyncLocalStorage.getStore()?.logData?.traceId

        return { status, date, ...(traceId ? { traceId } : {}) }
    }
}
