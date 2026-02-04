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

## Shared Libraries & Module Boundaries

This project uses shared libraries to avoid code duplication while enforcing strict architectural boundaries between services.

### Available Shared Libraries

```
shared/
├── jwt/           # JWT authentication utilities (@ddd-micro-store/jwt)
│   ├── jwt.service.ts
│   ├── jwt.guard.ts
│   └── jwt.decorator.ts
├── utils/         # Logging and configuration (@ddd-micro-store/utils)
│   ├── logger.service.ts
│   └── config.service.ts
└── types/         # Shared TypeScript interfaces (@ddd-micro-store/types)
    ├── product.types.ts
    ├── cart.types.ts
    ├── order.types.ts
    └── user.types.ts
```

### Module Boundary Rules

**Enforced via TypeScript path mappings (tsconfig.base.json) and ESLint rules (.eslintrc.json)**

#### ✅ ALLOWED Imports

| Importer | Can Import From |
|----------|-----------------|
| **Product Service** | `@ddd-micro-store/jwt`, `@ddd-micro-store/utils`, `@ddd-micro-store/types` |
| **Cart Service** | `@ddd-micro-store/jwt`, `@ddd-micro-store/utils`, `@ddd-micro-store/types` |
| **Order Service** | `@ddd-micro-store/jwt`, `@ddd-micro-store/utils`, `@ddd-micro-store/types` |
| **Payment Service** | `@ddd-micro-store/jwt`, `@ddd-micro-store/utils`, `@ddd-micro-store/types` |
| **Frontend** | `@ddd-micro-store/types` ONLY |

#### ❌ FORBIDDEN Imports

| Importer | Cannot Import From | Reason |
|----------|-------------------|--------|
| **Any Service** | Other services (e.g., `product-service`) | Services must communicate via API or Kafka events, not direct imports |
| **Frontend** | `@ddd-micro-store/jwt`, `@ddd-micro-store/utils` | Frontend must use type definitions only, not backend logic |
| **Frontend** | Any service directory | Frontend communicates via REST API, not direct imports |

### Example Usage

**In a NestJS Service (Product, Cart, Order, Payment):**
```typescript
import { JwtService, JwtGuard } from '@ddd-micro-store/jwt';
import { CustomLogger, ConfigService } from '@ddd-micro-store/utils';
import type { Product, Cart } from '@ddd-micro-store/types';
```

**In Frontend (Next.js):**
```typescript
import type { Product, Cart, OrderStatus } from '@ddd-micro-store/types';
// ❌ NOT ALLOWED: import { JwtService } from '@ddd-micro-store/jwt';
```

### Enforcing Boundaries

1. **TypeScript Path Mappings** (`tsconfig.base.json`)
   - Provides clean import aliases (`@ddd-micro-store/*`)
   - Enables IDE autocomplete for shared libraries

2. **ESLint Rules** (`.eslintrc.json`)
   - `no-restricted-imports` rule prevents forbidden imports
   - Fails build if boundary rules are violated
   - Run `npm run lint` to verify boundaries

3. **Manual Review**
   - Services should never import from other services
   - Frontend should only import type definitions from backend
   - Use REST APIs or Kafka events for cross-service communication

### Testing Module Boundaries

To verify that shared libraries work correctly:

```bash
cd services/product-service
npm test src/shared-integration.spec.ts
```

This integration test verifies that all shared libraries can be imported and used without errors.