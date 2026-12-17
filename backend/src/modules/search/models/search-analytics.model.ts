import mongoose, { Schema, type Document } from 'mongoose';

export interface ISearchAnalyticsDocument extends Document {
  eventType: 'search' | 'click';
  normalizedQuery: string;
  resultCount: number;
  isZeroResult: boolean;
  filterKeys: string[];
  clickedProductSlug: string | null;
  timestamp: Date;
}

const SearchAnalyticsSchema = new Schema<ISearchAnalyticsDocument>(
  {
    eventType: {
      type: String,
      enum: ['search', 'click'],
      required: true,
    },
    normalizedQuery: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 120,
      default: '',
    },
    resultCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isZeroResult: {
      type: Boolean,
      default: false,
    },
    filterKeys: {
      type: [String],
      default: [],
    },
    clickedProductSlug: {
      type: String,
      trim: true,
      default: null,
    },
    timestamp: {
      type: Date,
      default: () => new Date(),
    },
  },
  {
    versionKey: false,
  },
);

SearchAnalyticsSchema.index({ timestamp: -1 });
SearchAnalyticsSchema.index({ normalizedQuery: 1, timestamp: -1 });
SearchAnalyticsSchema.index({ isZeroResult: 1, timestamp: -1 });

export const SearchAnalyticsModel = mongoose.model<ISearchAnalyticsDocument>(
  'SearchAnalytics',
  SearchAnalyticsSchema,
);
