// The JSON Schema that describes the AI's answer, in the form Groq's "strict" Structured Outputs accepts.
//
// Groq's strict mode (constrained decoding) has two rules that Gemini's JSON mode does not:
//   1. EVERY property of an object must be listed in `required`, and `additionalProperties` must be false.
//   2. A value that may be missing is written as a union with null ("type": ["number", "null"]), and the
//      property is still `required`. That is how this schema keeps amounts and percentages nullable.
// Only plain types, enums, arrays and objects are used, which Groq documents as supported.
//
// The allowed words come from utils/analysisValidator.js, so the schema and the validator can never disagree.
// The schema only shapes the model's output. The validator (analysisValidator.js) still checks every answer:
// the allowed ranges, the monthly capacity, the target-percentage total and so on are NOT trusted to the schema.
import { ALIGNMENT_STATUSES, ASSET_CLASS_VALUES, OBSERVATION_CATEGORIES, RECOMMENDATION_ACTIONS } from './analysisValidator.js'

const string = { type: 'string' }
const nullableString = { type: ['string', 'null'] }
const nullableNumber = { type: ['number', 'null'] }

// An object whose every property is required and which allows nothing else (strict-mode rule 1)
const strictObject = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})

export const ANALYSIS_SCHEMA_NAME = 'portfolio_profile_analysis'

export const ANALYSIS_RESPONSE_SCHEMA = strictObject({
  summary: string,
  profileAlignment: strictObject({
    status: { type: 'string', enum: [...ALIGNMENT_STATUSES] },
    explanation: string,
  }),
  observations: {
    type: 'array',
    items: strictObject({
      category: { type: 'string', enum: [...OBSERVATION_CATEGORIES] },
      title: string,
      explanation: string,
    }),
  },
  recommendations: {
    type: 'array',
    items: strictObject({
      title: string,
      assetClass: { type: 'string', enum: [...ASSET_CLASS_VALUES, 'overall'] },
      action: { type: 'string', enum: [...RECOMMENDATION_ACTIONS] },
      // The SHORT, nullable fields come BEFORE the two long paragraphs (reasoning, risks). When the schema was
      // not honoured by Groq's decoder, the model dropped "timeHorizon" from later recommendations: it was the last
      // key of each object, written after ~100 tokens of prose and easy to forget. Writing it early removes that
      // risk. The order here is only the order the model writes in: utils/analysisValidator.js rebuilds every
      // recommendation in the original field order, so the API response does not change.
      timeHorizon: nullableString,
      suggestedAmount: nullableNumber,
      suggestedPercentage: nullableNumber,
      reasoning: string,
      risks: string,
    }),
  },
  monthlyContributionPlan: strictObject({
    allocations: {
      type: 'array',
      items: strictObject({
        assetClass: { type: 'string', enum: [...ASSET_CLASS_VALUES] },
        amount: nullableNumber,
        percentage: nullableNumber,
        reasoning: string,
      }),
    },
    explanation: string,
  }),
  missingInformation: { type: 'array', items: string },
})

// The `response_format` value for Groq's chat completions request
export function buildGroqResponseFormat() {
  return {
    type: 'json_schema',
    json_schema: { name: ANALYSIS_SCHEMA_NAME, strict: true, schema: ANALYSIS_RESPONSE_SCHEMA },
  }
}
