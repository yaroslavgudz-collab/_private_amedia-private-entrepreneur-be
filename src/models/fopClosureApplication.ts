import { Model, Schema, createStatusHistoryItemSchema, model, models } from '@diia-inhouse/db'

import {
    FopClosureApplication,
    FopClosureApplicationReasonCodes,
    FopClosureApplicationStatuses,
    FopClosureApplicationUnfinishedStatuses,
} from '#models/fopClosureApplication.types.js'

const statusHistoryItemSchema = createStatusHistoryItemSchema(Object.values(FopClosureApplicationStatuses))

export const fopClosureApplicationSchema = new Schema<FopClosureApplication>(
    {
        applicationId: { type: String, required: true, unique: true },
        userIdentifier: { type: String, required: true },
        status: { type: String, required: true, enum: Object.values(FopClosureApplicationStatuses) },
        reasonCode: { type: String, enum: Object.values(FopClosureApplicationReasonCodes) },
        statusDate: { type: Date, required: true },
        statusHistory: { type: [statusHistoryItemSchema], required: true },
        submittedAt: { type: Date },
        dataId: { type: Schema.Types.ObjectId },
        applicationFileId: { type: String },
        rfId: { type: Number },
        rejectionReason: { type: String },
        opId: { type: Number },
        extractFileId: { type: String },
    },
    {
        timestamps: true,
    },
)

fopClosureApplicationSchema.index({ userIdentifier: 1, createdAt: -1 })
fopClosureApplicationSchema.index({ status: 1, createdAt: 1 })
fopClosureApplicationSchema.index({ status: 1, statusDate: 1 })
fopClosureApplicationSchema.index(
    { userIdentifier: 1 },
    {
        name: 'userIdentifier_1_unfinished_unique',
        unique: true,
        partialFilterExpression: { status: { $in: [...FopClosureApplicationUnfinishedStatuses] } },
    },
)

export default (models.FopClosureApplication as Model<FopClosureApplication>) || model('FopClosureApplication', fopClosureApplicationSchema)
