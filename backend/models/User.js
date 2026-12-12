import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'

const SALT_ROUNDS = 12 // higher = slower to crack, but also slower to log in
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required.'],
      trim: true,
      maxlength: [80, 'Name must be 80 characters or fewer.'],
    },
    email: {
      type: String,
      required: [true, 'Email is required.'],
      unique: true, // creates a unique index in MongoDB
      trim: true,
      lowercase: true,
      maxlength: [254, 'Email is too long.'],
      match: [EMAIL_PATTERN, 'Enter a valid email address.'],
    },
    password: {
      type: String,
      required: [true, 'Password is required.'],
      select: false, // queries do NOT return the hash unless asked with .select('+password')
    },
  },
  { timestamps: true } // adds createdAt and updatedAt automatically
)

// Runs just before every save: replaces the plain password with a bcrypt hash.
// It only hashes when the password was set or changed, so re-saving a user never double-hashes.
userSchema.pre('save', async function () {
  if (!this.isModified('password')) return
  this.password = await bcrypt.hash(this.password, SALT_ROUNDS)
})

// Compares a plain password (from the login form) with the stored hash.
userSchema.methods.comparePassword = function (candidatePassword) {
  if (!this.password) return false // the hash was not loaded, so we cannot compare
  return bcrypt.compare(candidatePassword, this.password)
}

// Controls what the user looks like when sent as JSON: never include the hash.
userSchema.set('toJSON', {
  transform(doc, ret) {
    ret.id = ret._id.toString()
    delete ret._id
    delete ret.__v
    delete ret.password
    return ret
  },
})

const User = mongoose.model('User', userSchema)

export default User
