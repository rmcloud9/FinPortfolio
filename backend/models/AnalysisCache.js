import mongoose from 'mongoose'

// One document per user: the LATEST successful AI Portfolio Analysis, kept so that opening the page again
// does not pay for another AI call while nothing the analysis depends on has changed.
//
// Only a finished, validated analysis is ever stored here (never an error, never a half answer). A failed
// regeneration therefore leaves the previous document exactly as it was.
const analysisCacheSchema = new mongoose.Schema(
  {
    // The owner. Always the logged-in user; `unique` guarantees one entry per user and makes every
    // lookup a plain index hit.
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    // SHA-256 of the profile and investment inputs the analysis was generated from (utils/analysisFingerprint.js)
    fingerprint: {
      type: String,
      required: true,
      match: /^[a-f0-9]{64}$/,
    },
    // The complete response the API sent when it was generated ({ generatedAt, disclaimer, facts, analysis,
    // definitions, meta }), stored as it is so that a cache hit is identical to a fresh answer.
    result: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    generatedAt: {
      type: Date,
      required: true,
    },
    // After this moment the entry is never served. MongoDB also deletes it shortly afterwards (see the TTL
    // index below), but that cleanup runs only about once a minute, so the code checks this date itself.
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
    // By default Mongoose drops empty objects ({}) when saving. That would make a cached answer differ from
    // the fresh one, so everything is kept exactly as written.
    minimize: false,
  }
)

// "expireAfterSeconds: 0" = delete the document once the date in `expiresAt` has passed
analysisCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

const AnalysisCache = mongoose.model('AnalysisCache', analysisCacheSchema)

export default AnalysisCache
