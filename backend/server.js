// Entry point: checks settings, connects to MongoDB, and only then starts listening for requests.
import mongoose from 'mongoose'
import { config, validateEnv } from './config/env.js'
import { connectDB } from './config/db.js'
import app from './app.js'

const problems = validateEnv()
if (problems.length > 0) {
  console.error('\n✖ The backend cannot start because of configuration problems:\n')
  problems.forEach((problem) => console.error(`  - ${problem}`))
  console.error('\nSee backend/.env.example and backend/README.md for help.\n')
  process.exit(1)
}

try {
  await connectDB()
} catch (error) {
  console.error('\n✖ Could not connect to MongoDB.\n')
  console.error(`  ${error.message}\n`)
  process.exit(1)
}

const server = app.listen(config.port, () => {
  console.log(`FinPortfolio API running at http://localhost:${config.port} (${config.nodeEnv})`)
  console.log(`Accepting requests from ${config.clientUrl}`)
})

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`\n✖ Port ${config.port} is already in use. Stop the other program or change PORT in backend/.env.\n`)
  } else {
    console.error(error)
  }
  process.exit(1)
})

// Close things cleanly when you press Ctrl+C
async function shutdown(signal) {
  console.log(`\n${signal} received, shutting down...`)
  server.close(async () => {
    await mongoose.connection.close()
    process.exit(0)
  })
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
