# 🏦 Vertix Digital Bank — Backend API

A full-featured digital banking REST API built with **Node.js**, **Express**, and **SQLite (sql.js)**.

---

## 🚀 Getting Started

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
Edit `.env` (already created):
```env
PORT=5000
JWT_SECRET=vertix_super_secret_key_change_this_in_production_2024
CLIENT_URL=http://localhost:3000
NODE_ENV=development
```
> ⚠️ **Change `JWT_SECRET` before deploying to production!**

### 3. Start the server
```bash
# Production
npm start

# Development (auto-restart)
npm run dev
```

On first run, the server **automatically seeds** two admin accounts and crypto data.

---

## 🔐 Default Admin Accounts

| Username | Password       | Role       |
|----------|----------------|------------|
| admin1   | Admin@Vertix1  | superadmin |
| admin2   | Admin@Vertix2  | admin      |

---

## 📁 Project Structure

```
vertix-backend/
├── server.js              # Entry point
├── .env                   # Environment variables
├── database/
│   ├── db.js              # SQLite connection
│   └── init.js            # Schema + seeding
├── middleware/
│   ├── auth.js            # User JWT middleware
│   └── adminAuth.js       # Admin JWT middleware
├── routes/
│   ├── auth.js            # User signup/login
│   ├── users.js           # Profile, dashboard, lookup
│   ├── deposits.js        # Deposits with currency conversion
│   ├── transfers.js       # Internal transfers
│   ├── withdrawals.js     # Withdrawal requests
│   ├── transactions.js    # Transaction history
│   ├── notifications.js   # Notification system
│   ├── crypto.js          # Crypto analytics
│   ├── adminAuth.js       # Admin login
│   └── admin.js           # Full admin management
└── utils/
    └── helpers.js         # Fee calculator, currency rates, etc.
```

---

## 💰 Fee System

All transactions (deposit, transfer, withdrawal) apply a **30% fee**:

- User deposits $100 → receives **$70**, fee **$30** → charge account
- User sends $100 → recipient receives **$70**, fee **$30** → charge account
- User withdraws $100 → bank receives **$70**, fee **$30** → charge account (on approval)

---

## 📡 API Endpoints

### Auth
| Method | Endpoint            | Description       | Auth Required |
|--------|---------------------|-------------------|---------------|
| POST   | /api/auth/signup    | Register new user | ❌            |
| POST   | /api/auth/login     | User login        | ❌            |

**Signup body:**
```json
{
  "first_name": "John",
  "last_name": "Doe",
  "email": "john@example.com",
  "username": "johndoe",
  "password": "secret123",
  "confirm_password": "secret123",
  "phone": "+1234567890"
}
```

**Login body:**
```json
{ "username": "johndoe", "password": "secret123" }
```

---

### Users
| Method | Endpoint                         | Description              | Auth Required |
|--------|----------------------------------|--------------------------|---------------|
| GET    | /api/users/me                    | Get profile & balance    | ✅ User       |
| PUT    | /api/users/me                    | Update profile           | ✅ User       |
| GET    | /api/users/dashboard             | Dashboard summary        | ✅ User       |
| PUT    | /api/users/change-password       | Change password          | ✅ User       |
| GET    | /api/users/lookup/:accountNumber | Find user for transfer   | ✅ User       |

---

### Deposits
| Method | Endpoint              | Description              | Auth Required |
|--------|-----------------------|--------------------------|---------------|
| POST   | /api/deposits         | Make a deposit           | ✅ User       |
| GET    | /api/deposits         | Deposit history          | ✅ User       |
| GET    | /api/deposits/currencies | Supported currencies  | ✅ User       |

**Deposit body:**
```json
{
  "amount": 500,
  "currency": "NGN",
  "payment_method": "bank_transfer"
}
```
> Supported currencies: USD, EUR, GBP, NGN, KES, GHS, ZAR, CAD, AUD, JPY, CNY, INR, BRL, MXN, AED, SAR, EGP, TZS, UGX, RWF

---

### Transfers
| Method | Endpoint         | Description           | Auth Required |
|--------|------------------|-----------------------|---------------|
| POST   | /api/transfers   | Send money            | ✅ User       |
| GET    | /api/transfers   | Transfer history      | ✅ User       |

**Transfer body:**
```json
{
  "recipient_account_number": "VTX123456789",
  "amount": 100,
  "description": "Rent payment"
}
```

---

### Withdrawals
| Method | Endpoint               | Description             | Auth Required |
|--------|------------------------|-------------------------|---------------|
| POST   | /api/withdrawals       | Request withdrawal      | ✅ User       |
| GET    | /api/withdrawals       | Withdrawal history      | ✅ User       |
| GET    | /api/withdrawals/:id   | Single withdrawal       | ✅ User       |

**Withdrawal body:**
```json
{
  "amount": 200,
  "bank_name": "Chase Bank",
  "bank_account_number": "1234567890",
  "account_name": "John Doe"
}
```

---

### Transactions
| Method | Endpoint               | Description             | Auth Required |
|--------|------------------------|-------------------------|---------------|
| GET    | /api/transactions      | Full history (filtered) | ✅ User       |
| GET    | /api/transactions/:id  | Transaction receipt     | ✅ User       |

**Query params:** `page`, `limit`, `type` (deposit/transfer/withdrawal), `start_date`, `end_date`, `search`

---

### Notifications
| Method | Endpoint                          | Description          | Auth Required |
|--------|-----------------------------------|----------------------|---------------|
| GET    | /api/notifications                | All notifications    | ✅ User       |
| PUT    | /api/notifications/:id/read       | Mark one read        | ✅ User       |
| PUT    | /api/notifications/read-all       | Mark all read        | ✅ User       |

---

### Crypto Analytics
| Method | Endpoint             | Description         | Auth Required |
|--------|----------------------|---------------------|---------------|
| GET    | /api/crypto          | All tracked coins   | ✅ User       |
| GET    | /api/crypto/:symbol  | Single coin (BTC etc) | ✅ User     |

> Tracked: BTC, ETH, SOL, BNB, ADA

---

### Admin Auth
| Method | Endpoint                  | Description   | Auth Required |
|--------|---------------------------|---------------|---------------|
| POST   | /api/admin/auth/login     | Admin login   | ❌            |

---

### Admin Management
| Method | Endpoint                                 | Description               | Auth Required |
|--------|------------------------------------------|---------------------------|---------------|
| GET    | /api/admin/dashboard                     | Stats overview            | ✅ Admin      |
| GET    | /api/admin/users                         | List all users            | ✅ Admin      |
| GET    | /api/admin/users/:id                     | User details + history    | ✅ Admin      |
| PUT    | /api/admin/users/:id/freeze              | Freeze/unfreeze account   | ✅ Admin      |
| PUT    | /api/admin/users/:id/balance             | Manually adjust balance   | ✅ Admin      |
| GET    | /api/admin/withdrawals                   | All withdrawals           | ✅ Admin      |
| PUT    | /api/admin/withdrawals/:id/approve       | Approve withdrawal        | ✅ Admin      |
| PUT    | /api/admin/withdrawals/:id/reject        | Reject + refund           | ✅ Admin      |
| GET    | /api/admin/transactions                  | All transactions          | ✅ Admin      |
| GET    | /api/admin/charge-account                | Fee collection ledger     | ✅ Admin      |
| PUT    | /api/admin/crypto/:symbol                | Update crypto price       | ✅ Admin      |

---

## 🔑 Authentication

All protected routes require a Bearer token in the `Authorization` header:

```
Authorization: Bearer <your_jwt_token>
```

Tokens are returned on signup and login. User tokens expire in **7 days**, admin tokens in **8 hours**.

---

## 🛡️ Security Features

- ✅ Passwords hashed with **bcryptjs** (salt rounds: 10)
- ✅ JWT authentication with expiry
- ✅ Frozen account detection on every request
- ✅ Input validation on all routes
- ✅ Separate user and admin auth middleware

---

## 🌐 Health Check

```
GET /api/health
```
Returns server status, version, and timestamp.
