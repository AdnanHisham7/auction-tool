import mongoose, { Schema, Document } from 'mongoose';

export type EnquiryStatus = 'new' | 'reviewed' | 'converted' | 'rejected';
export type EnquiryPortalType = 'tournament' | 'auction' | 'auction_tournament';

export interface IEnquiry extends Document {
  name: string;
  email: string;
  phone?: string;
  organisation?: string;
  portalType: EnquiryPortalType;
  message: string;
  status: EnquiryStatus;
  convertedAssociationId?: mongoose.Types.ObjectId;
  adminNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const EnquirySchema = new Schema<IEnquiry>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    organisation: { type: String, trim: true },
    portalType: { type: String, enum: ['tournament', 'auction', 'auction_tournament'], required: true },
    message: { type: String, required: true },
    status: { type: String, enum: ['new', 'reviewed', 'converted', 'rejected'], default: 'new' },
    convertedAssociationId: { type: Schema.Types.ObjectId, ref: 'Association' },
    adminNotes: { type: String },
  },
  { timestamps: true }
);

EnquirySchema.index({ status: 1 });
EnquirySchema.index({ portalType: 1 });
EnquirySchema.index({ createdAt: -1 });

export const EnquiryModel = mongoose.model<IEnquiry>('Enquiry', EnquirySchema);
