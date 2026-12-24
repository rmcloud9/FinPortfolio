// Reads and writes the saved AI analysis (models/AnalysisCache.js).
//
// A cache must never make the feature WORSE, so a database problem here is logged and treated as "no saved
// analysis": the user then simply gets a freshly generated one, as before caching existed.
// Only the error's name is logged, never its message or any investor data.
import AnalysisCache from '../models/AnalysisCache.js'

// How long a saved analysis may be served: 24 hours
export const ANALYSIS_CACHE_TTL_MS = 24 * 60 * 60 * 1000

// The user's saved analysis, but only if it was generated from EXACTLY these inputs (same fingerprint) and
// has not expired. Otherwise null. `userId` always comes from the login session, never from the request.
export async function findCachedAnalysis(userId, fingerprint, now = new Date()) {
  try {
    const entry = await AnalysisCache.findOne({
      user: userId,
      fingerprint,
      expiresAt: { $gt: now },
    }).lean()
    return entry ? { result: entry.result, generatedAt: entry.generatedAt, expiresAt: entry.expiresAt } : null
  } catch (error) {
    console.error(`[cache] lookup failed (${error?.name ?? 'Error'}); generating a fresh analysis instead`)
    return null
  }
}

// Saves a SUCCESSFUL, validated analysis as the user's one saved analysis (replacing the previous one).
// Returns the expiry date, or null when saving failed (the user still receives the analysis they paid for).
export async function saveAnalysisToCache(userId, fingerprint, result) {
  try {
    const generatedAt = new Date(result.generatedAt)
    const expiresAt = new Date(generatedAt.getTime() + ANALYSIS_CACHE_TTL_MS)
    await AnalysisCache.findOneAndUpdate(
      { user: userId },
      {
        $set: {
          fingerprint,
          // A JSON round trip makes the stored copy exactly what res.json() sends (no undefined values, no class instances)
          result: JSON.parse(JSON.stringify(result)),
          generatedAt,
          expiresAt,
        },
      },
      { upsert: true, runValidators: true }
    )
    return expiresAt
  } catch (error) {
    console.error(`[cache] could not save the analysis (${error?.name ?? 'Error'}); it was still returned to the user`)
    return null
  }
}
