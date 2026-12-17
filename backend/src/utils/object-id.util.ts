import mongoose from 'mongoose';
import { HTTP_STATUS } from '../constants/http-status.constants';
import { ApiError } from './api-error.util';

export function assertValidObjectId(id: string, resourceLabel: string): mongoose.Types.ObjectId {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid ${resourceLabel} identifier format.`, [
      { field: 'id', message: `Expected a valid ${resourceLabel} ObjectId` },
    ]);
  }
  return new mongoose.Types.ObjectId(id);
}
