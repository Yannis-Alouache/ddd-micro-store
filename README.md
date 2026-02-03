# ddd-micro-store

Portfolio e-commerce platform demonstrating enterprise-grade microservices architecture.

## Architecture

- **Backend**: 4 independent NestJS microservices
  - Product Service (port 3000)
  - Cart Service (port 3001)
  - Order Service (port 3002)
  - Payment Service (port 3003)
- **Frontend**: Next.js 15 (port 4200)
- **Architecture Pattern**: Manual structure (no monorepo tool)

## Project Structure

```
ddd-micro-store/
├── services/              # Backend microservices
│   ├── product-service/
│   ├── cart-service/
│   ├── order-service/
│   └── payment-service/
├── frontend/             # Next.js 15 App
├── shared/               # Shared utilities (optional)
└── package.json          # Root scripts
```

## Development

### Prerequisites
- Node.js 22+
- npm

### Setup

1. Install dependencies:
   ```bash
   npm install
   cd services/product-service && npm install
   cd ../cart-service && npm install
   cd ../order-service && npm install
   cd ../payment-service && npm install
   cd ../../frontend && npm install
   ```

2. Run all services:
   ```bash
   npm run dev:all
   ```

3. Run individual service:
   ```bash
   npm run dev:product    # Product Service on port 3000
   npm run dev:cart      # Cart Service on port 3001
   npm run dev:order     # Order Service on port 3002
   npm run dev:payment   # Payment Service on port 3003
   npm run dev:frontend  # Frontend on port 4200
   ```

## Tech Stack

- **Backend**: NestJS, TypeScript, MongoDB, Kafka
- **Frontend**: Next.js 15, React, TailwindCSS, shadcn/ui
- **Architecture**: Hexagonal, CQRS, Event-Driven, Saga

## Status

✅ Story 1.1: Initialize Project Structure with Microservices (COMPLETE)
