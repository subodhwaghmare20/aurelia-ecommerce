import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { ShipmentStatus } from './shipment.model';

export type ShipmentTrackingEventCode =
  | 'shipment_created'
  | 'pickup_scheduled'
  | 'picked_up'
  | 'in_transit'
  | 'arrived_at_facility'
  | 'out_for_delivery'
  | 'delivery_attempted'
  | 'delivered'
  | 'delivery_failed'
  | 'returned_to_sender'
  | 'cancelled';

export type TrackingEventSource = 'manual_admin' | 'carrier_webhook' | 'system';

export const TRACKING_CODE_TO_SHIPMENT_STATUS: Readonly<
  Record<ShipmentTrackingEventCode, ShipmentStatus | null>
> = {
  shipment_created: null,
  pickup_scheduled: 'ready_to_ship',
  picked_up: 'shipped',
  in_transit: 'in_transit',
  arrived_at_facility: 'in_transit',
  out_for_delivery: 'out_for_delivery',
  delivery_attempted: 'delivery_failed',
  delivered: 'delivered',
  delivery_failed: 'delivery_failed',
  returned_to_sender: 'returned_to_sender',
  cancelled: 'cancelled',
};

export interface IShipmentTrackingEventDocument extends Document {
  shipment: Types.ObjectId;
  shipmentNumber: string;
  order: Types.ObjectId;
  eventCode: ShipmentTrackingEventCode;
  mappedStatus: ShipmentStatus | null;
  description: string;
  location: string | null;
  occurredAt: Date;
  eventSource: TrackingEventSource;
  isCarrierConfirmed: boolean;
  externalEventId: string | null;
  rawEventHash: string | null;
  actorUserId: Types.ObjectId | null;
  actorRole: string;
  createdAt: Date;
}

const ShipmentTrackingEventSchema = new Schema<IShipmentTrackingEventDocument>(
  {
    shipment: {
      type: Schema.Types.ObjectId,
      ref: 'Shipment',
      required: true,
      index: true,
    },
    shipmentNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    order: {
      type: Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
      index: true,
    },
    eventCode: {
      type: String,
      enum: [
        'shipment_created',
        'pickup_scheduled',
        'picked_up',
        'in_transit',
        'arrived_at_facility',
        'out_for_delivery',
        'delivery_attempted',
        'delivered',
        'delivery_failed',
        'returned_to_sender',
        'cancelled',
      ],
      required: true,
    },
    mappedStatus: {
      type: String,
      default: null,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },
    location: {
      type: String,
      trim: true,
      maxlength: 160,
      default: null,
    },
    occurredAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    eventSource: {
      type: String,
      enum: ['manual_admin', 'carrier_webhook', 'system'],
      required: true,
      default: 'manual_admin',
    },
    isCarrierConfirmed: {
      type: Boolean,
      default: false,
    },
    externalEventId: {
      type: String,
      trim: true,
      maxlength: 128,
      default: null,
    },
    rawEventHash: {
      type: String,
      trim: true,
      maxlength: 128,
      default: null,
    },
    actorUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actorRole: {
      type: String,
      trim: true,
      default: 'system',
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

ShipmentTrackingEventSchema.index({ shipment: 1, occurredAt: 1, createdAt: 1 });
ShipmentTrackingEventSchema.index(
  { shipment: 1, externalEventId: 1 },
  { unique: true, partialFilterExpression: { externalEventId: { $type: 'string' } } },
);
ShipmentTrackingEventSchema.index(
  { shipment: 1, rawEventHash: 1 },
  { unique: true, partialFilterExpression: { rawEventHash: { $type: 'string' } } },
);

const rejectTrackingMutation = function (this: unknown): never {
  throw new Error(
    'Shipment tracking history events are immutable and cannot be edited or deleted.',
  );
};

ShipmentTrackingEventSchema.pre('updateOne', rejectTrackingMutation);
ShipmentTrackingEventSchema.pre('updateMany', rejectTrackingMutation);
ShipmentTrackingEventSchema.pre('findOneAndUpdate', rejectTrackingMutation);
ShipmentTrackingEventSchema.pre('replaceOne', rejectTrackingMutation);
ShipmentTrackingEventSchema.pre('deleteOne', rejectTrackingMutation);
ShipmentTrackingEventSchema.pre('findOneAndDelete', rejectTrackingMutation);

export const ShipmentTrackingEventModel = mongoose.model<IShipmentTrackingEventDocument>(
  'ShipmentTrackingEvent',
  ShipmentTrackingEventSchema,
);
