import { Schema, model, type Document } from 'mongoose';

export interface IAuditChainStateDocument extends Document {
  key: string;
  lastSequenceNumber: number;
  lastHash: string;
  updatedAt: Date;
}

const AuditChainStateSchema = new Schema<IAuditChainStateDocument>(
  {
    key: { type: String, required: true },
    lastSequenceNumber: { type: Number, default: 0, min: 0 },
    lastHash: { type: String, required: true, default: 'GENESIS' },
  },
  {
    timestamps: { createdAt: false, updatedAt: true },
    collection: 'audit_chain_states',
  },
);

AuditChainStateSchema.index({ key: 1 }, { unique: true });

export const AuditChainStateModel = model<IAuditChainStateDocument>(
  'AuditChainState',
  AuditChainStateSchema,
);
