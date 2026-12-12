# FinPortfolio – Financial Portfolio Management System

FinPortfolio is a full-stack web application designed to help users manage, monitor, and analyze their financial investments across multiple asset classes.

The system provides a centralized platform for tracking investments, monitoring portfolio performance, viewing asset allocation, and managing investment records.

## Features

### Authentication and User Management
- User registration and login.
- Secure password hashing using bcrypt.
- JWT-based authentication using HTTP-only cookies.
- Protected routes for authenticated users.
- Logout functionality.
- Remember Me functionality.

### My Portfolio
- Add, view, edit, and delete investments.
- Manage investments across five asset classes:
  - Stocks
  - Bonds
  - Mutual Funds
  - Fixed Deposits
  - Real Estate
- Track invested amount and current investment value.
- View total invested amount, portfolio value, and returns.
- Calculate investment return percentages.
- Visualize portfolio allocation across asset classes.
- Store investment records separately for each user.

### Dashboard
- Portfolio overview.
- Summary cards and asset allocation visualization.
- Dashboard layout with navigation and account controls.

*Note: The dashboard currently uses sample data, while My Portfolio uses investment records stored in MongoDB.*

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React.js, Vite |
| Styling | CSS |
| Backend | Node.js, Express.js |
| Database | MongoDB Atlas, Mongoose |
| Authentication | JWT, bcrypt |
| Charts | Recharts |
| Icons | Lucide React |
| API Communication | REST API |

### Planned Technologies
- Python and FastAPI for portfolio optimization.
- NumPy, Pandas, and SciPy for financial calculations and optimization.
- Google Cloud Storage for investment document management.

## Project Architecture

```text
FinPortfolio/
│
├── src/                         # React frontend
│   ├── components/              # Reusable UI components
│   ├── pages/                   # Application pages
│   ├── hooks/                   # Custom React hooks
│   ├── services/                # API communication
│   ├── context/                 # Application context
│   ├── utils/                   # Helper functions
│   ├── App.jsx
│   └── main.jsx
│
├── backend/                     # Node.js backend
│   ├── config/                  # Database and environment configuration
│   ├── controllers/             # Request handling and business logic
│   ├── middleware/              # Authentication and error handling
│   ├── models/                  # Mongoose database models
│   ├── routes/                  # API routes
│   ├── tests/                   # Backend tests
│   ├── utils/                   # Backend utilities
│   ├── app.js
│   └── server.js
│
├── public/                      # Static assets
├── package.json
├── .gitignore
└── README.md
```

## Getting Started

### Prerequisites

Make sure you have the following installed:

- Node.js and npm
- MongoDB Atlas account
- Git

### 1. Clone the Repository

```bash
git clone <your-repository-url>
cd finportfolio
```

### 2. Install Frontend Dependencies

```bash
npm install
```

### 3. Install Backend Dependencies

```bash
cd backend
npm install
```

### 4. Configure Environment Variables

Create a `.env` file inside the `backend/` directory.

```env
PORT=5000

MONGO_URI=your_mongodb_connection_string

JWT_SECRET=your_secure_jwt_secret

TEST_MONGO_URI=your_separate_test_database_connection_string
```

Replace the placeholder values with your own configuration.

**Important:**
- Never commit your actual `.env` file.
- Keep your database credentials and JWT secret private.
- Use a separate database for automated tests.
- Refer to `backend/.env.example` for the required environment variable format.

### 5. Run the Backend

Open a terminal:

```bash
cd backend
npm run dev
```

The backend should run at:

`http://localhost:5000`

### 6. Run the Frontend

Open another terminal from the project root:

```bash
npm run dev
```

The frontend should be available at:

`http://localhost:5173`

## API Endpoints

### Authentication

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Register a new user |
| POST | `/api/auth/login` | Log in |
| GET | `/api/auth/me` | Get current user |
| POST | `/api/auth/logout` | Log out |

### Investments

All investment endpoints require authentication.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/investments` | Retrieve user investments |
| POST | `/api/investments` | Add an investment |
| GET | `/api/investments/:id` | Retrieve a specific investment |
| PATCH | `/api/investments/:id` | Update an investment |
| DELETE | `/api/investments/:id` | Delete an investment |

### Health Check

`GET /api/health` – Check backend server status.

## Testing

Run frontend calculation tests from the project root:

```bash
npm test
```

Run backend tests:

```bash
cd backend
npm test
```

Build the frontend for production:

```bash
npm run build
```

Make sure `TEST_MONGO_URI` points to a separate test database before running backend tests.

## Current Limitations

The following capabilities are not yet implemented:

- Live market price integration.
- Automatic investment valuation.
- Portfolio optimization algorithms.
- AI-powered portfolio advisory.
- Investment document upload and retrieval.
- Google Cloud Storage integration.
- Advanced financial analytics.

Current investment values are entered and updated manually by users.

## Future Scope

Planned improvements include:

1. **Portfolio Optimization:** Implement optimization algorithms to suggest asset allocations based on investment amount, risk tolerance, and investment duration.
2. **Financial Analytics:** Introduce more detailed portfolio performance metrics and visualizations.
3. **Document Management:** Allow users to upload, organize, and retrieve investment-related documents.
4. **Market Data Integration:** Fetch live market information to improve investment tracking.
5. **AI Portfolio Advisor:** Explore AI-assisted financial insights and portfolio recommendations.

## Security

- Passwords are hashed before storage.
- Authentication uses HTTP-only cookies.
- Protected APIs require valid authentication.
- Investment records are associated with individual users.
- Sensitive environment variables are excluded from version control.

## License

This project is currently developed as an academic and learning project.