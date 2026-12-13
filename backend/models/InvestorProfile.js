import mongoose from 'mongoose'
import { RISK_QUESTIONS, RISK_TOLERANCES, MAX_RISK_SCORE } from '../utils/riskAssessment.js'

export const INVESTMENT_GOALS = [
  'Wealth Creation',
  'Capital Preservation',
  'Regular Income',
  'Retirement Planning',
  'Saving for a Major Purchase',
]
export const LIQUIDITY_NEEDS = ['High', 'Medium', 'Low']
export const EXPERIENCE_LEVELS = ['Beginner', 'Intermediate', 'Experienced']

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
    return ret
  },
})

const InvestorProfile = mongoose.model('InvestorProfile', investorProfileSchema)

export default InvestorProfile
