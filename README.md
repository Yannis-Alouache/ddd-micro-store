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
- Docker Desktop (running)
- Docker Compose v2.0+

### Infrastructure Setup (MongoDB & Kafka)

This project uses Docker Compose to run the infrastructure services needed for development.

#### Starting Infrastructure

1. **Ensure Docker Desktop is running**

2. **Start infrastructure services:**
   ```bash
   docker-compose up -d
   ```

   This will start:
   - MongoDB on port 27017
   - Kafka on port 9092 (in KRaft mode - no Zookeeper needed)

3. **Verify services are healthy:**
   ```bash
   docker-compose ps
   ```
   Both services should show as "Up" and "healthy"

   **Note:** Kafka KRaft mode requires 30-60 seconds for initial startup. This is normal.

4. **View logs:**
   ```bash
   docker-compose logs -f          # All services
   docker-compose logs mongodb      # MongoDB only
   docker-compose logs kafka       # Kafka only
   ```

#### Stopping Infrastructure

```bash
docker-compose down                # Stop containers
docker-compose down -v             # Stop and remove volumes (clean reset)
```

### Application Setup

1. **Install dependencies:**
   ```bash
   npm install
   cd services/product-service && npm install
   cd ../cart-service && npm install
   cd ../order-service && npm install
   cd ../payment-service && npm install
   cd ../../frontend && npm install
   ```

2. **Start infrastructure first:**
   ```bash
   docker-compose up -d
   ```

3. **Run all services:**
   ```bash
   npm run dev:all
   ```

4. **Run individual service:**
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