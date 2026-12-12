import mongoose from 'mongoose'
import { config } from './env.js'

// Turns raw driver errors into messages a beginner can act on.
// (We never print the connection string, because it contains the database password.)
function explainConnectionError(error) {
  const text = String(error.message || error)

  if (/bad auth|authentication failed/i.test(text)) {
    return 'MongoDB rejected the username or password in MONGO_URI. Check the database user in Atlas (special characters in the password must be URL-encoded).'
  }
  if (/ENOTFOUND|querySrv|getaddrinfo/i.test(text)) {
    return 'The MongoDB host in MONGO_URI could not be found. Check the cluster address and your internet connection.'
  }
  if (error.name === 'MongoServerSelectionError' || /timed out|ECONNREFUSED/i.test(text)) {
    return 'Could not reach the MongoDB server. In Atlas, open Network Access and allow your current IP address, then try again.'
  }
  return text
}

export async function connectDB() {
  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 })
  } catch (error) {
    throw new Error(explainConnectionError(error))
  }

  // After a successful start, keep an eye on the connection and log if it drops
  mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected.'))
  mongoose.connection.on('reconnected', () => console.log('MongoDB reconnected.'))

  // Make sure indexes (such as the unique email index) exist before we accept requests,
  // otherwise two people could register the same email at the same moment.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()))

  console.log(`MongoDB connected (database: "${mongoose.connection.name}")`)
}
