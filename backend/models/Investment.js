import mongoose from 'mongoose'

// The five asset classes FinPortfolio supports. The frontend has the same list.
export const ASSET_TYPES = ['Stocks', 'Bonds', 'Mutual Funds', 'Fixed Deposits', 'Real Estate']

// Upper limit for any rupee amount (1 lakh crore). Stops typos like an extra twelve zeros.
export const MAX_AMOUNT = 1_000_000_000_000

const investmentSchema = new mongoose.Schema(
  {
    // Which user owns this investment. Always set from the logged-in user, never from the request body.
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    assetName: {
      type: String,
      required: [true, 'Investment name is required.'],
      trim: true,
      maxlength: [100, 'Investment name must be 100 characters or fewer.'],
    },
    assetType: {
      type: String,
      required: [true, 'Asset type is required.'],
      enum: { values: ASSET_TYPES, message: `Asset type must be one of: ${ASSET_TYPES.join(', ')}.` },
    },
    investedAmount: {
      type: Number,
      required: [true, 'Invested amount is required.'],
      min: [0.01, 'Invested amount must be greater than 0.'],
      max: [MAX_AMOUNT, 'Invested amount is too large.'],
    },
    currentValue: {
      type: Number,
      required: [true, 'Current value is required.'],
      min: [0, 'Current value cannot be negative.'],
      max: [MAX_AMOUNT, 'Current value is too large.'],
    },
    investmentDate: {
      type: Date,
      required: [true, 'Investment date is required.'],
    },
    quantity: {
      type: Number,
      min: [0, 'Quantity cannot be negative.'],
      max: [MAX_AMOUNT, 'Quantity is too large.'],
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [500, 'Notes must be 500 characters or fewer.'],
    },
  },
  { timestamps: true } // createdAt and updatedAt
)

// Speeds up "all investments of this user, newest first", the most common query
investmentSchema.index({ user: 1, investmentDate: -1 })

// What an investment looks like in API responses (no internal fields)
investmentSchema.set('toJSON', {
  transform(doc, ret) {
    ret.id = ret._id.toString()
    delete ret._id
    delete ret.__v
    delete ret.user
    return ret
  },
})

const Investment = mongoose.model('Investment', investmentSchema)

export default Investment
