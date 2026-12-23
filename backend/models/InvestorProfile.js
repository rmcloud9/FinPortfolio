import mongoose from 'mongoose'
import { RISK_QUESTIONS, RISK_TOLERANCES, MAX_RISK_SCORE } from '../utils/riskAssessment.js'
import { MAX_AMOUNT } from './Investment.js'

export const INVESTMENT_GOALS = [
  'Wealth Creation',
  'Capital Preservation',
  'Regular Income',
  'Retirement Planning',
  'Saving for a Major Purchase',
]
export const LIQUIDITY_NEEDS = ['High', 'Medium', 'Low']
export const EXPERIENCE_LEVELS = ['Beginner', 'Intermediate', 'Experienced']

// Limits for the optional "about you" fields (the validators in utils/validators.js use the same numbers)
export const RETIREMENT_AGE_MIN = 1
export const RETIREMENT_AGE_MAX = 100
export const EARLIEST_BIRTH_DATE = Date.UTC(1900, 0, 1)

// Midnight (UTC) at the start of today: a date of birth must be BEFORE this
const startOfTodayUtc = () => {
  const now = new Date()
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
}

// Builds the schema entry for one risk question: a required string limited to that question's answer keys
const answerField = (questionId) => ({
  type: String,
  required: [true, 'Answer this question.'],
  enum: { values: Object.keys(RISK_QUESTIONS[questionId]), message: 'Choose one of the listed answers.' },
})

// One document per user. It stores the investor's relatively stable preferences. A future optimization
// request will bring its own investment amount (and may override the horizon) without changing this document.
const investorProfileSchema = new mongoose.Schema(
  {
    // The owner. Always taken from the login session, never from the request body.
    // `unique` creates a database index, so a user can never have two profiles.
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    investmentGoal: {
      type: String,
      required: [true, 'Choose your main investment goal.'],
      enum: { values: INVESTMENT_GOALS, message: 'Choose one of the listed goals.' },
    },
    // Which answer the user picked for each question (the keys, not the points)
    riskAssessmentAnswers: {
      lossReaction: answerField('lossReaction'),
      investingPriority: answerField('investingPriority'),
      comfortableDecline: answerField('comfortableDecline'),
    },
    // Both of these are calculated by the server from the answers above
    riskScore: {
      type: Number,
      required: true,
      min: 0,
      max: MAX_RISK_SCORE,
    },
    riskTolerance: {
      type: String,
      required: true,
      enum: RISK_TOLERANCES,
    },
    investmentHorizonYears: {
      type: Number,
      required: [true, 'Enter your investment horizon in years.'],
      min: [1, 'The horizon must be at least 1 year.'],
      max: [50, 'The horizon can be at most 50 years.'],
      validate: { validator: Number.isInteger, message: 'Use a whole number of years.' },
    },
    liquidityNeeds: {
      type: String,
      required: [true, 'Choose your liquidity preference.'],
      enum: { values: LIQUIDITY_NEEDS, message: 'Choose one of the listed options.' },
    },
    investmentExperience: {
      type: String,
      required: [true, 'Choose your investment experience.'],
      enum: { values: EXPERIENCE_LEVELS, message: 'Choose one of the listed options.' },
    },

    // ---- Optional "about you" fields. Profiles saved before these existed simply do not have them, and
    // that is fine: a missing field means "not provided". Nothing is required and nothing has a default.
    dateOfBirth: {
      type: Date, // stored as midnight UTC of the chosen day, like investmentDate
      validate: {
        validator: (value) => value == null || (value.getTime() >= EARLIEST_BIRTH_DATE && value.getTime() < startOfTodayUtc()),
        message: 'Date of birth must be a date in the past.',
      },
    },
    // Whole years. Being greater than the current age needs the date of birth too, so that cross-check
    // lives in validateInvestorProfileInput (a single-field schema rule cannot see the other field).
    retirementAge: {
      type: Number,
      min: [RETIREMENT_AGE_MIN, `Retirement age must be at least ${RETIREMENT_AGE_MIN}.`],
      max: [RETIREMENT_AGE_MAX, `Retirement age can be at most ${RETIREMENT_AGE_MAX}.`],
      validate: { validator: (value) => value == null || Number.isInteger(value), message: 'Use a whole number of years.' },
    },
    // Rupees per month the user can comfortably invest
    monthlyInvestmentCapacity: {
      type: Number,
      min: [0, 'Monthly investment capacity cannot be negative.'],
      max: [MAX_AMOUNT, 'Monthly investment capacity is too large.'],
    },
  },
  { timestamps: true } // createdAt and updatedAt
)

// What a profile looks like in API responses: no internal fields, and no owner id
investorProfileSchema.set('toJSON', {
  transform(doc, ret) {
    ret.id = ret._id.toString()
    delete ret._id
    delete ret.__v
    delete ret.user
    // Older profiles do not have the optional fields; the API always shows them (null = not provided)
    ret.dateOfBirth = ret.dateOfBirth ?? null
    ret.retirementAge = ret.retirementAge ?? null
    ret.monthlyInvestmentCapacity = ret.monthlyInvestmentCapacity ?? null
    return ret
  },
})

const InvestorProfile = mongoose.model('InvestorProfile', investorProfileSchema)

export default InvestorProfile
