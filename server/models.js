import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const serviceSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  description: { type: String, default: '', maxlength: 500 },
  duration: { type: Number, required: true, min: 15, max: 360 },
  price: { type: Number, default: 0, min: 0 },
  active: { type: Boolean, default: true },
  order: { type: Number, default: 0 }
}, { timestamps: true });

const productSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, default: '', maxlength: 500 },
  specifications: { type: String, default: '', maxlength: 1000 },
  category: { type: String, enum: ['haircare', 'styling', 'beard', 'tools', 'accessories', 'other'], default: 'other' },
  price: { type: Number, required: true, min: 0 },
  image: { type: String, default: '' },
  stock: { type: Number, default: 0, min: 0 },
  isDemo: { type: Boolean, default: false },
  active: { type: Boolean, default: true }
}, { timestamps: true });

const portfolioSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  category: { type: String, default: 'hair', enum: ['hair', 'beard', 'style'] },
  image: { type: String, required: true },
  active: { type: Boolean, default: true },
  order: { type: Number, default: 0 }
}, { timestamps: true });

const reviewSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  avatar: { type: String, default: '', maxlength: 500 },
  text: { type: String, required: true, trim: true, maxlength: 800 },
  rating: { type: Number, required: true, min: 1, max: 5 },
  isDemo: { type: Boolean, default: false },
  approved: { type: Boolean, default: false }
}, { timestamps: true });

const appointmentServiceSchema = new Schema({
  service: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
  name: { type: String, required: true },
  price: { type: Number, required: true, min: 0 },
  duration: { type: Number, required: true, min: 1 }
}, { _id: false });

const appointmentSchema = new Schema({
  customer: { type: Schema.Types.ObjectId, ref: 'Customer', index: true },
  customerName: { type: String, required: true, trim: true, maxlength: 100 },
  phone: { type: String, required: true, trim: true, maxlength: 20 },
  service: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
  serviceName: { type: String, required: true },
  servicePrice: { type: Number, required: true, min: 0 },
  serviceItems: { type: [appointmentServiceSchema], default: [] },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  status: { type: String, enum: ['pending', 'approved', 'cancelled', 'completed'], default: 'pending' }
}, { timestamps: true });
appointmentSchema.index({ startsAt: -1, _id: -1 });

const slotLockSchema = new Schema({
  slot: { type: Date, required: true, unique: true },
  appointment: { type: Schema.Types.ObjectId, required: true }
}, { timestamps: true });

const settingSchema = new Schema({
  key: { type: String, required: true, unique: true },
  value: { type: Schema.Types.Mixed, default: null }
}, { timestamps: true });

const adminSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true }
}, { timestamps: true });

const customerSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  phone: { type: String, required: true, unique: true, trim: true, maxlength: 20 },
  passwordHash: { type: String, required: true }
}, { timestamps: true });

const orderItemSchema = new Schema({
  product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
  name: { type: String, required: true },
  price: { type: Number, required: true, min: 1 },
  quantity: { type: Number, required: true, min: 1, max: 20 }
}, { _id: false });

const orderSchema = new Schema({
  customer: { type: Schema.Types.ObjectId, ref: 'Customer' },
  customerName: { type: String, required: true, trim: true, maxlength: 100 },
  phone: { type: String, required: true, trim: true, maxlength: 20 },
  address: { type: String, required: true, trim: true, maxlength: 500 },
  items: { type: [orderItemSchema], required: true },
  shippingFee: { type: Number, required: true, min: 0, default: 0 },
  totalPrice: { type: Number, required: true, min: 1 },
  status: {
    type: String,
    enum: ['payment_pending', 'paid', 'fulfilled', 'payment_failed', 'expired'],
    default: 'payment_pending'
  },
  paymentProvider: { type: String, enum: ['zarinpal'], default: 'zarinpal' },
  authority: { type: String, unique: true, sparse: true },
  referenceId: { type: String, default: '' },
  reservationExpiresAt: { type: Date, required: true }
}, { timestamps: true });
orderSchema.index({ status: 1, reservationExpiresAt: 1 });
orderSchema.index({ createdAt: -1, _id: -1 });

const returnRequestSchema = new Schema({
  order: { type: Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
  customer: { type: Schema.Types.ObjectId, ref: 'Customer' },
  customerName: { type: String, required: true, trim: true, maxlength: 100 },
  phone: { type: String, required: true, trim: true, maxlength: 20 },
  reason: { type: String, required: true, trim: true, maxlength: 800 },
  status: { type: String, enum: ['requested', 'approved', 'rejected', 'received', 'closed'], default: 'requested' },
  reviewedAt: { type: Date }
}, { timestamps: true });

export const Service = model('Service', serviceSchema);
export const Product = model('Product', productSchema);
export const PortfolioItem = model('PortfolioItem', portfolioSchema);
export const Review = model('Review', reviewSchema);
export const Appointment = model('Appointment', appointmentSchema);
export const SlotLock = model('SlotLock', slotLockSchema);
export const Setting = model('Setting', settingSchema);
export const Admin = model('Admin', adminSchema);
export const Customer = model('Customer', customerSchema);
export const Order = model('Order', orderSchema);
export const ReturnRequest = model('ReturnRequest', returnRequestSchema);
