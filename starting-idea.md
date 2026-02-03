# E-Commerce Platform - Architecture InterMédiaire

## Stack Technique
- **Backend**: Node.js, TypeScript, NestJS
- **Base de données**: MongoDB
- **Messaging**: Kafka (optionnel pour début)
- **Architecture**: Microservices simplifiée ou Monolith Modulaire
- **Pattern**: Clean Architecture + DDD simplifié

---

## Overview

```json
{
  "nom_du_projet": "ShopFlow - Plateforme E-Commerce B2C",
  "domaine_metier": "E-Commerce / Retail",
  "pitch": "Plateforme e-commerce complète avec gestion de catalogue, panier intelligent, promotions dynamiques, et traitement de commandes",
  "probleme_resolu": "Créer une solution e-commerce scalable qui gère les pics de traffic (Black Friday), les promotions complexes, et offre une bonne expérience utilisateur",
  "valeur_marche": "Le marché e-commerce vaut $5.7T. Les entreprises paient $20k-150k pour ce type de plateforme"
}
```

---

## Règles Métier (ni trop simple, ni trop complexe)

### 1. Panier Intelligent avec Gestion de Stock

**Description**: Le panier gère la réservation de stock temporaire pour éviter les surventes

**Règles**:
- Ajout au panier = réservation de stock pour 30 minutes
- Si panier abandonné > 30min → libération du stock
- Stock insuffisant = notification et suggestion de produits alternatifs
- Calcul en temps réel du total avec promotions

**Complexité moyenne**: Gestion de la concurrence (optimistic locking), timestamps pour expiration

**Scénario**:
```
Client ajoute "iPhone 15" (stock: 5) au panier à 14h00
→ Stock réservé: 5 → 4 (1 en réserve)

À 14h25, panier toujours non payé
→ Système envoie notification: "Votre panier expire dans 5 min"

À 14h31, panier non payé
→ Stock libéré: 4 → 5
→ Panier vidé ou items marqués "stock épuisé"
```

**Implémentation**:
```typescript
// Domain Entity
class Cart {
  items: CartItem[];
  reservedAt: Date;
  expiresAt: Date;

  addItem(product: Product, quantity: number): Result {
    // Vérifier disponibilité stock
    if (!product.isAvailable(quantity)) {
      return Result.fail('Stock insuffisant');
    }

    // Ajouter avec réservation
    this.items.push(new CartItem(product, quantity));
    this.reservedAt = new Date();
    this.expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 min

    // Réserver stock
    product.reserveStock(quantity);

    return Result.success();
  }

  isExpired(): boolean {
    return new Date() > this.expiresAt;
  }
}
```

### 2. Système de Promotions Multi-Canaux

**Description**: Moteur de promotion qui gère différents types de réductions

**Types de promotions**:
- **Code promo**: Réduction fixe ($20) ou pourcentage (10%)
- **Promotion automatique**: "3 achetés = 2 gratuits" (BOGO)
- **Promotion catégorie**: "20% sur tous les électroniques"
- **Promotion temporelle**: "Flash sales -50% pendant 24h"
- **Shipping**: "Livraison gratuite à partir de $50"

**Règles de validation**:
- Les codes promo ne sont pas cumulables (sauf exception)
- Les promotions automatiques s'appliquent avant les codes promo
- Vérifier les dates de validité
- Limite d'utilisation par client

**Scénario**:
```
Panier: 3x iPhone ($1000 chacun) = $3000

Promotions automatiques appliquées:
1. "Black Friday -10% sur tous les électroniques" → -$300
2. "3 produits électroniques = -20% sur 3ème" → -$200

Sous-total: $2500

Code promo "WELCOME20" (-20% fixe max $100)
→ -$100 (limité à $100)

Livraison gratuite (>$50) → -$15

Total: $2385 (économie: $615)
```

**Implémentation**:
```typescript
// Domain Service
class PromotionEngine {
  applyPromotions(cart: Cart, promoCode?: string): PromotionResult {
    let total = cart.getSubtotal();
    const appliedPromotions: AppliedPromotion[] = [];

    // 1. Promotions automatiques (par ordre de priorité)
    const autoPromotions = this.getActivePromotions();
    for (const promo of autoPromotions) {
      if (promo.isApplicable(cart)) {
        const discount = promo.calculateDiscount(cart);
        total -= discount;
        appliedPromotions.push({
          name: promo.name,
          discount: discount,
          type: 'automatic'
        });
      }
    }

    // 2. Code promo (vérifier cumulable)
    if (promoCode) {
      const promo = this.getPromoCode(promoCode);
      if (promo && promo.isValid() && promo.isStackable(autoPromotions)) {
        const discount = promo.calculateDiscount(total);
        total -= discount;
        appliedPromotions.push({
          name: promo.name,
          discount: discount,
          type: 'code',
          code: promoCode
        });
      }
    }

    // 3. Livraison gratuite
    if (total >= 50) {
      appliedPromotions.push({
        name: 'Livraison gratuite',
        discount: cart.getShippingCost(),
        type: 'shipping'
      });
    }

    return {
      total: Math.max(0, total),
      appliedPromotions,
      savings: cart.getSubtotal() - total
    };
  }
}
```

### 3. Workflow de Commande (State Machine)

**Description**: Gestion du cycle de vie d'une commande avec plusieurs états

**États**:
```
pending → confirmed → processing → shipped → delivered
         ↓
    cancelled
```

**Transitions avec validations**:
- `pending → confirmed`: Stock vérifié et réservé
- `confirmed → processing`: Paiement validé
- `processing → shipped`: Expédition créée
- `shipped → delivered`: Client confirme réception
- `confirmed → cancelled`: Annulation possible si pas expédié (remboursement)

**Scénario**:
```
14h00: Commande créée (status: pending)
14h01: Paiement validé (status: confirmed)
14h02: Stock réservé
14h05: Préparation en cours (status: processing)
15h30: Expédiée (status: shipped, tracking: "123456")

J+3: Client annule → IMPOSSIBLE (déjà shipped)

Mais:
14h10: Client annule → POSSIBLE (status: processing)
→ Remboursement initié
→ Stock libéré
```

**Implémentation**:
```typescript
// Domain Entity with State Pattern
class Order {
  status: OrderStatus;
  items: OrderItem[];
  payment: Payment;
  shipping: Shipping;

  confirm(): Result {
    if (this.status !== OrderStatus.PENDING) {
      return Result.fail('Commande déjà confirmée');
    }

    // Vérifier stock
    for (const item of this.items) {
      if (!item.product.isAvailable(item.quantity)) {
        return Result.fail(`Stock insuffisant pour ${item.product.name}`);
      }
    }

    // Réserver stock
    this.items.forEach(item => item.product.reserveStock(item.quantity));

    this.status = OrderStatus.CONFIRMED;
    return Result.success();
  }

  cancel(reason: string): Result {
    if (!this.canBeCancelled()) {
      return Result.fail('Cette commande ne peut plus être annulée');
    }

    // Libérer stock
    this.items.forEach(item => item.product.releaseStock(item.quantity));

    // Rembourser
    this.payment.refund();

    this.status = OrderStatus.CANCELLED;
    this.cancellationReason = reason;

    return Result.success();
  }

  private canBeCancelled(): boolean {
    return [
      OrderStatus.PENDING,
      OrderStatus.CONFIRMED,
      OrderStatus.PROCESSING
    ].includes(this.status);
  }
}
```

### 4. Recommandations de Produits

**Description**: Système de recommandations basiques pour augmenter le panier moyen

**Types de recommandations**:
- **Products frequently bought together**: "Clients qui ont acheté X ont aussi acheté Y"
- **Upselling**: "Version premium du produit"
- **Cross-selling**: "Accessoires compatibles"
- **Similaires**: "Produits similaires par catégorie/ prix"

**Algorithme simple** (pas de ML complexe):
```typescript
class RecommendationService {
  getFrequentlyBoughtTogether(productId: string, limit: number = 4): Product[] {
    // Requête MongoDB aggregation
    // 1. Trouver toutes les commandes contenant ce produit
    // 2. Compter les autres produits dans ces commandes
    // 3. Retourner les plus fréquents
  }

  getUpsells(product: Product): Product[] {
    // Trouver la version premium (même catégorie, prix plus élevé)
    return Product.find({
      category: product.category,
      price: { $gt: product.price }
    }).limit(3);
  }

  getCrossSells(product: Product): Product[] {
    // Produits de catégories complémentaires
    const complementaryCategories = {
      'smartphones': ['cases', 'chargers', 'earphones'],
      'laptops': ['mouse', 'keyboard', 'screen']
    };

    const categories = complementaryCategories[product.category] || [];
    return Product.find({
      category: { $in: categories }
    }).limit(4);
  }
}
```

### 5. Gestion des Avis Clients

**Description**: Système de reviews avec vérification d'achat et modération

**Règles**:
- Seuls les clients qui ont acheté le produit peuvent laisser un avis
- Un avis par client par produit
- Note de 1-5 étoiles + commentaire + photos (optionnel)
- Modération: avis filtrés si contenus inappropriés (détecté par keywords)

**Scénario**:
```
Client achète iPhone 15 → Livré
→ Peut laisser un avis

Client qui n'a PAS acheté iPhone 15
→ Ne peut PAS laisser un avis (bouton désactivé)

Avis soumis: "Produit nul, mot interdit"
→ Détecté comme inapproprié
→ Status: "en attente de modération"
```

**Implémentation**:
```typescript
class ReviewService {
  submitReview(userId: string, productId: string, data: ReviewData): Result {
    // Vérifier que l'utilisateur a acheté le produit
    const hasPurchased = this.orderService.hasUserPurchasedProduct(userId, productId);
    if (!hasPurchased) {
      return Result.fail('Vous devez avoir acheté ce produit pour le noter');
    }

    // Vérifier qu'il n'a pas déjà laissé un avis
    const existingReview = this.reviewRepository.findByUserAndProduct(userId, productId);
    if (existingReview) {
      return Result.fail('Vous avez déjà laissé un avis pour ce produit');
    }

    // Vérifier contenu inapproprié
    if (this.containsInappropriateContent(data.comment)) {
      data.status = 'pending_moderation';
    } else {
      data.status = 'published';
    }

    const review = new Review(userId, productId, data);
    this.reviewRepository.save(review);

    // Mettre à jour la note moyenne du produit
    this.productService.updateAverageRating(productId);

    return Result.success(review);
  }
}
```

---

## Architecture Simplifiée

### Option 1: Microservices

```
services/
├── product-service/        # Catalogue
│   ├── domain/
│   │   ├── model/         # Contient les domain models (Product)
│   │   ├── contract/      # Contient les interface (repo par exemple)
│   │   ├── exception/     # Contient les exceptionx domain
│   ├── application/
│   │   ├── command/       # La command et le handler dans le meme fichier
│   │   ├── querie/        # La query et le handler dans le meme fichier
│   └── infrastructure/
│   │   ├── web/
│	│   │   ├── controller/
│	│   │   ├── dto/
│	│   │   ├── response-mapper/
│   │   ├── config/        # Contient la config (ex: openApi)
│   │   ├── exception/     # Contient les exceptions infrastructure
│   │   ├── persistence/
│	│   │   ├── repository/ # Contient implem (mongo et inMemory)
├── cart-service/           # Panier
├── order-service/          # Commandes
├── payment-service/        # Paiements
├── promotion-service/      # Promotions
└── notification-service/   # Emails/SMS
```

**Avantages**:
- Montre que tu sais faire des microservices
- Chaque service peut être scalé indépendamment
- Plus impressionnant en entretien

---

## Microservices

### 1. product-service

**Responsabilité**: Gestion du catalogue produits

**Endpoints**:
- `POST /products` - Créer produit
- `GET /products` - Lister produits (pagination, filtres)
- `GET /products/:id` - Détail produit
- `PUT /products/:id` - Modifier produit
- `PATCH /products/:id/stock` - Mettre à jour stock

**Events Kafka**:
- Publie: `ProductCreated`, `ProductUpdated`, `StockUpdated`, `ProductDeleted`
- Consomme: `OrderPlaced` (pour décrémenter stock)

**Domain Model**:
```typescript
class Product {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  stock: number;
  reservedStock: number;  // Stock réservé dans les paniers
  images: string[];
  attributes: Record<string, any>;
  averageRating: number;
  reviewCount: number;
  createdAt: Date;
  updatedAt: Date;

  // Business logic
  isAvailable(quantity: number): boolean {
    return (this.stock - this.reservedStock) >= quantity;
  }

  reserveStock(quantity: number): void {
    if (!this.isAvailable(quantity)) {
      throw new Error('Stock insuffisant');
    }
    this.reservedStock += quantity;
  }

  confirmReservation(quantity: number): void {
    this.stock -= quantity;
    this.reservedStock -= quantity;
  }

  releaseReservation(quantity: number): void {
    this.reservedStock -= quantity;
  }

  getAvailableStock(): number {
    return this.stock - this.reservedStock;
  }
}
```

**MongoDB Schema**:
```javascript
{
  _id: ObjectId,
  productId: UUID('uuid'),
  name: string,
  description: string,
  price: NumberDecimal,
  category: string,
  stock: number,
  reservedStock: { type: number, default: 0 },
  images: [string],
  attributes: {
    brand: string,
    color: string,
    weight: number,
    dimensions: {l: number, w: number, h: number}
  },
  averageRating: { type: number, default: 0 },
  reviewCount: { type: number, default: 0 },
  isActive: { type: boolean, default: true },
  createdAt: Date,
  updatedAt: Date
}
```

**Indexes**:
```javascript
{ productId: 1 },                    // Unique
{ category: 1, isActive: 1 },        // Liste par catégorie
{ price: 1 },                        // Tri par prix
{ 'attributes.brand': 1 },           // Filtre par marque
{ averageRating: -1 },               // Tri par note
{ name: 'text', description: 'text' } // Recherche full-text
```

### 2. cart-service

**Responsabilité**: Gestion des paniers clients

**Endpoints**:
- `POST /cart` - Créer panier
- `GET /cart/:id` - Voir panier
- `POST /cart/:id/items` - Ajouter item
- `DELETE /cart/:id/items/:itemId` - Supprimer item
- `PUT /cart/:id/items/:itemId` - Modifier quantité
- `POST /cart/:id/checkout` - Initier checkout

**Events Kafka**:
- Publie: `CartCreated`, `ItemAdded`, `ItemRemoved`, `CartExpired`, `CheckoutInitiated`
- Consomme: `StockUpdated` (pour vérifier disponibilité)

**Domain Model**:
```typescript
class Cart {
  id: string;
  userId?: string;  // Optionnel si panier anonyme
  sessionId: string;
  items: CartItem[];
  status: 'active' | 'expired' | 'checkout';
  createdAt: Date;
  expiresAt: Date;

  addItem(product: Product, quantity: number): Result {
    // Vérifier si produit déjà dans panier
    const existingItem = this.items.find(item => item.productId === product.id);
    if (existingItem) {
      existingItem.quantity += quantity;
    } else {
      this.items.push(new CartItem(product, quantity));
    }

    // Étendre expiration
    this.expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    return Result.success();
  }

  getSubtotal(): number {
    return this.items.reduce((sum, item) => sum + item.total, 0);
  }

  isExpired(): boolean {
    return new Date() > this.expiresAt;
  }

  get itemCount(): number {
    return this.items.reduce((sum, item) => sum + item.quantity, 0);
  }
}

class CartItem {
  productId: string;
  productName: string;
  productPrice: number;
  quantity: number;
  total: number;

  constructor(product: Product, quantity: number) {
    this.productId = product.id;
    this.productName = product.name;
    this.productPrice = product.price;
    this.quantity = quantity;
    this.total = product.price * quantity;
  }
}
```

**MongoDB Schema**:
```javascript
{
  _id: ObjectId,
  cartId: UUID('uuid'),
  userId: UUID('uuid'),           // Optionnel
  sessionId: string,
  items: [{
    productId: UUID('uuid'),
    productName: string,
    productPrice: NumberDecimal,
    quantity: number,
    total: NumberDecimal
  }],
  status: enum('active'|'expired'|'checkout'),
  subtotal: NumberDecimal,
  createdAt: Date,
  expiresAt: Date
}
```

**Indexes**:
```javascript
{ cartId: 1 },                   // Unique
{ userId: 1, status: 1 },        // Panier actif d'un user
{ sessionId: 1, status: 1 },     // Panier anonyme
{ expiresAt: 1, status: 1 }      // Pour cleanup des expirés
```

### 3. order-service

**Responsabilité**: Gestion du cycle de vie des commandes

**Endpoints**:
- `POST /orders` - Créer commande (depuis panier)
- `GET /orders/:id` - Détail commande
- `GET /orders` - Lister commandes (par user)
- `PATCH /orders/:id/status` - Changer status
- `POST /orders/:id/cancel` - Annuler commande

**Events Kafka**:
- Publie: `OrderCreated`, `OrderConfirmed`, `OrderCancelled`, `OrderShipped`, `OrderDelivered`
- Consomme: `CheckoutInitiated`, `PaymentSucceeded`, `PaymentFailed`, `StockUpdated`

**Domain Model**:
```typescript
class Order {
  id: string;
  userId: string;
  items: OrderItem[];
  shippingAddress: Address;
  billingAddress: Address;
  status: OrderStatus;
  subtotal: number;
  tax: number;
  shipping: number;
  discount: number;
  total: number;
  payment: PaymentInfo;
  shippingInfo?: ShippingInfo;
  createdAt: Date;
  updatedAt: Date;

  constructor(cart: Cart, shippingAddress: Address, promoCode?: string) {
    this.id = UUID.generate();
    this.userId = cart.userId!;
    this.items = cart.items.map(item => new OrderItem(item));
    this.shippingAddress = shippingAddress;
    this.status = OrderStatus.PENDING;

    // Calculer totaux
    this.subtotal = cart.getSubtotal();
    this.tax = this.subtotal * 0.2; // 20% TVA
    this.shipping = this.subtotal >= 50 ? 0 : 15;

    // Promo (à implémenter avec promotion-service)
    this.discount = promoCode ? 20 : 0;
    this.total = this.subtotal + this.tax + this.shipping - this.discount;

    this.createdAt = new Date();
  }

  confirm(): Result {
    if (this.status !== OrderStatus.PENDING) {
      return Result.fail('Commande déjà confirmée');
    }
    this.status = OrderStatus.CONFIRMED;
    return Result.success();
  }

  markAsShipped(trackingNumber: string): void {
    if (this.status !== OrderStatus.PROCESSING) {
      throw new Error('Commande ne peut pas être expédiée');
    }
    this.status = OrderStatus.SHIPPED;
    this.shippingInfo = { trackingNumber, shippedAt: new Date() };
  }

  canBeCancelled(): boolean {
    return [
      OrderStatus.PENDING,
      OrderStatus.CONFIRMED,
      OrderStatus.PROCESSING
    ].includes(this.status);
  }
}

enum OrderStatus {
  PENDING = 'pending',
  CONFIRMED = 'confirmed',
  PROCESSING = 'processing',
  SHIPPED = 'shipped',
  DELIVERED = 'delivered',
  CANCELLED = 'cancelled'
}
```

**MongoDB Schema**:
```javascript
{
  _id: ObjectId,
  orderId: UUID('uuid'),
  userId: UUID('uuid'),
  items: [{
    productId: UUID('uuid'),
    productName: string,
    productPrice: NumberDecimal,
    quantity: number,
    total: NumberDecimal
  }],
  shippingAddress: {
    street: string,
    city: string,
    postalCode: string,
    country: string
  },
  status: enum('pending'|'confirmed'|'processing'|'shipped'|'delivered'|'cancelled'),
  subtotal: NumberDecimal,
  tax: NumberDecimal,
  shipping: NumberDecimal,
  discount: NumberDecimal,
  total: NumberDecimal,
  payment: {
    method: enum('card'|'paypal'|'stripe'),
    status: enum('pending'|'succeeded'|'failed'),
    transactionId: string
  },
  shippingInfo: {
    trackingNumber: string,
    carrier: string,
    shippedAt: Date
  },
  promoCode: string,
  createdAt: Date,
  updatedAt: Date
}
```

**Indexes**:
```javascript
{ orderId: 1 },                  // Unique
{ userId: 1, createdAt: -1 },    // Historique client
{ status: 1, createdAt: -1 },    // Commandes par status
{ 'payment.transactionId': 1 },  // Recherche par paiement
{ 'shippingInfo.trackingNumber': 1 } // Tracking
```

### 4. promotion-service

**Responsabilité**: Gestion des codes promo et promotions

**Endpoints**:
- `POST /promotions` - Créer promotion
- `GET /promotions` - Lister promotions actives
- `POST /promotions/validate` - Valider code promo
- `POST /promotions/calculate` - Calculer remise

**Events Kafka**:
- Publie: `PromotionCreated`, `PromotionActivated`, `PromotionExpired`
- Consomme: `OrderCreated` (pour appliquer promotions)

**Domain Model**:
```typescript
class Promotion {
  id: string;
  name: string;
  description: string;
  type: PromotionType;
  discountType: DiscountType;
  discountValue: number;
  conditions: PromotionConditions;
  isValid: boolean;
  validFrom: Date;
  validUntil: Date;
  usageCount: number;
  maxUsage?: number;

  isApplicable(cart: Cart): boolean {
    if (!this.isValid) return false;
    if (new Date() < this.validFrom || new Date() > this.validUntil) return false;
    if (this.maxUsage && this.usageCount >= this.maxUsage) return false;

    // Vérifier conditions
    if (this.conditions.minPurchaseAmount && cart.getSubtotal() < this.conditions.minPurchaseAmount) {
      return false;
    }

    if (this.conditions.applicableCategories?.length > 0) {
      const hasCategory = cart.items.some(item =>
        this.conditions.applicableCategories!.includes(item.productCategory)
      );
      if (!hasCategory) return false;
    }

    return true;
  }

  calculateDiscount(cart: Cart): number {
    if (!this.isApplicable(cart)) return 0;

    switch (this.discountType) {
      case DiscountType.FIXED:
        return this.discountValue;

      case DiscountType.PERCENTAGE:
        const applicableAmount = this.getApplicableAmount(cart);
        return applicableAmount * (this.discountValue / 100);

      case DiscountType.BOGO:
        // Buy X Get Y: implémenter logique
        return this.calculateBogoDiscount(cart);

      default:
        return 0;
    }
  }

  private getApplicableAmount(cart: Cart): number {
    if (!this.conditions.applicableCategories) {
      return cart.getSubtotal();
    }

    return cart.items
      .filter(item => this.conditions.applicableCategories!.includes(item.productCategory))
      .reduce((sum, item) => sum + item.total, 0);
  }
}

enum PromotionType {
  CODE = 'code',              // Code promo
  AUTOMATIC = 'automatic',    // Appliqué automatiquement
  FLASH_SALE = 'flash_sale'   // Vente flash
}

enum DiscountType {
  FIXED = 'fixed',            // $20 de réduction
  PERCENTAGE = 'percentage',  // 20% de réduction
  BOGO = 'bogo'               // Buy One Get One
}
```

**MongoDB Schema**:
```javascript
{
  _id: ObjectId,
  promotionId: UUID('uuid'),
  name: string,
  description: string,
  type: enum('code'|'automatic'|'flash_sale'),
  discountType: enum('fixed'|'percentage'|'bogo'),
  discountValue: number,
  conditions: {
    minPurchaseAmount: NumberDecimal,
    applicableCategories: [string],
    userSegment: string,
    firstOrderOnly: boolean
  },
  isValid: boolean,
  validFrom: Date,
  validUntil: Date,
  usageCount: { type: number, default: 0 },
  maxUsage: number,
  maxUsagePerUser: number,
  stackable: boolean  // Peut être combiné avec d'autres promos
}
```

### 5. payment-service

**Responsabilité**: Traitement des paiements

**Endpoints**:
- `POST /payments/intent` - Créer intention de paiement
- `POST /payments/confirm` - Confirmer paiement
- `POST /payments/:id/refund` - Rembourser
- `GET /payments/:id` - Statut paiement

**Events Kafka**:
- Publie: `PaymentSucceeded`, `PaymentFailed`, `RefundProcessed`
- Consomme: `OrderConfirmed`

**Domain Model**:
```typescript
class Payment {
  id: string;
  orderId: string;
  userId: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  method: PaymentMethod;
  provider: 'stripe' | 'paypal';
  providerTransactionId?: string;
  createdAt: Date;
  completedAt?: Date;
  failedReason?: string;

  constructor(order: Order, method: PaymentMethod) {
    this.id = UUID.generate();
    this.orderId = order.id;
    this.userId = order.userId;
    this.amount = order.total;
    this.currency = 'EUR';
    this.status = PaymentStatus.PENDING;
    this.method = method;
    this.createdAt = new Date();
  }

  async process(provider: PaymentProvider): Promise<Result> {
    try {
      const result = await provider.charge(this.amount, this.method);

      if (result.success) {
        this.status = PaymentStatus.SUCCEEDED;
        this.providerTransactionId = result.transactionId;
        this.completedAt = new Date();
        return Result.success(this);
      } else {
        this.status = PaymentStatus.FAILED;
        this.failedReason = result.error;
        return Result.fail(result.error);
      }
    } catch (error) {
      this.status = PaymentStatus.FAILED;
      this.failedReason = error.message;
      return Result.fail(error.message);
    }
  }

  async refund(amount?: number): Promise<Result> {
    if (this.status !== PaymentStatus.SUCCEEDED) {
      return Result.fail('Paiement ne peut pas être remboursé');
    }

    const refundAmount = amount || this.amount;
    // Logique de remboursement via Stripe/PayPal

    return Result.success();
  }
}
```

**Intégration Stripe**:
```typescript
@Injectable()
class StripePaymentProvider implements PaymentProvider {
  private stripe: Stripe;

  constructor() {
    this.stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  }

  async charge(amount: number, method: PaymentMethod): Promise<PaymentResult> {
    try {
      const paymentIntent = await this.stripe.paymentIntents.create({
        amount: Math.round(amount * 100), // En cents
        currency: 'eur',
        payment_method: method.token,
        confirm: true
      });

      if (paymentIntent.status === 'succeeded') {
        return {
          success: true,
          transactionId: paymentIntent.id
        };
      } else {
        return {
          success: false,
          error: 'Payment failed'
        };
      }
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }
}
```

---

## Flux Kafka Simplifiés

### 1. Order Processing Flow

```
1. cart-service → publish('CheckoutInitiated')
                → order-service consume

2. order-service → create order
                 → publish('OrderCreated')

3. payment-service → consume('OrderCreated')
                   → process payment
                   → publish('PaymentSucceeded' OR 'PaymentFailed')

4. order-service → consume('PaymentSucceeded')
                 → update status: CONFIRMED
                 → publish('OrderConfirmed')

5. product-service → consume('OrderConfirmed')
                   → reserve stock
                   → publish('StockReserved')

6. order-service → consume('StockReserved')
                 → update status: PROCESSING
```

### 2. Cart Expiration Flow

```
Scheduler (toutes les minutes) → check expired carts
                                → publish('CartExpired')

cart-service → consume('CartExpired')
             → update status: expired
             → release reserved stock

product-service → consume('CartExpired')
                → release stock
```

---

## API REST Exemples

### Créer une commande

```http
POST /api/orders
Content-Type: application/json
Authorization: Bearer <jwt_token>

{
  "cartId": "uuid-cart-123",
  "shippingAddress": {
    "street": "123 Rue de la Paix",
    "city": "Paris",
    "postalCode": "75001",
    "country": "France"
  },
  "billingAddress": {
    "street": "123 Rue de la Paix",
    "city": "Paris",
    "postalCode": "75001",
    "country": "France"
  },
  "promoCode": "SUMMER20"
}
```

**Response**:
```json
{
  "orderId": "uuid-order-456",
  "status": "pending",
  "items": [
    {
      "productId": "uuid-prod-1",
      "productName": "iPhone 15",
      "quantity": 1,
      "total": 999.00
    }
  ],
  "subtotal": 999.00,
  "tax": 199.80,
  "shipping": 0.00,
  "discount": 100.00,
  "total": 1098.80,
  "payment": {
    "clientSecret": "pi_123456...",
    "amount": 1098.80,
    "currency": "EUR"
  },
  "createdAt": "2024-01-15T10:30:00Z"
}
```

### Lister les produits avec filtres

```http
GET /api/products?category=smartphones&minPrice=500&maxPrice=1500&sort=price_asc&page=1&limit=20
```

**Response**:
```json
{
  "products": [
    {
      "productId": "uuid-prod-1",
      "name": "iPhone 15",
      "description": "Latest iPhone",
      "price": 999.00,
      "category": "smartphones",
      "stock": 50,
      "averageRating": 4.5,
      "reviewCount": 234,
      "images": ["https://..."]
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 156,
    "totalPages": 8
  }
}
```

---

## Compétences Démontrées

### Intermédiaire - Avancé
✅ **Domain-Driven Design** (Entities, Value Objects, Domain Services)
✅ **Clean Architecture** (Domain → Application → Infrastructure)
✅ **State Machines** (Order workflow, Cart states)
✅ **Business Rules** (Promotions, Stock management, Validation)
✅ **Event-Driven Architecture** (Kafka pour events)
✅ **Database Design** (Indexation, Aggregations)
✅ **API REST** (NestJS, Validation, Error handling)
✅ **Integration** (Stripe/PayPal pour paiements)
✅ **Testing** (Unit tests, Integration tests)

### Niveau de Complexité
**Intermédiaire+** - Accessible mais impressionnant

### Différenciateur
Ce n'est pas un CRUD basique car:
- Logique métier réelle (promotions complexes, états commandes)
- Gestion de la concurrence (stock reservations)
- Event-driven avec Kafka
- Architecture propre (Clean Arch + DDD)

---

## Testing Strategy

### Unit Tests
```typescript
describe('Cart', () => {
  it('should add item to cart', () => {
    const cart = new Cart('user-123');
    const product = new Product('iPhone', 999, 10);

    cart.addItem(product, 1);

    expect(cart.items).toHaveLength(1);
    expect(cart.getSubtotal()).toBe(999);
  });

  it('should merge items when adding same product', () => {
    const cart = new Cart('user-123');
    const product = new Product('iPhone', 999, 10);

    cart.addItem(product, 1);
    cart.addItem(product, 2);

    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].quantity).toBe(3);
  });

  it('should expire after 30 minutes', async () => {
    const cart = new Cart('user-123');
    // Fast-forward time
    jest.advanceTimersByTime(31 * 60 * 1000);

    expect(cart.isExpired()).toBe(true);
  });
});
```

### Integration Tests
```typescript
describe('Order Flow', () => {
  it('should create order from cart', async () => {
    // 1. Create cart
    const cart = await cartService.create('user-123');
    await cartService.addItem(cart.id, 'product-1', 2);

    // 2. Initiate checkout
    const order = await orderService.createFromCart(cart.id, {
      shippingAddress: {...}
    });

    expect(order.status).toBe('pending');
    expect(order.total).toBe(1998); // 999 * 2
  });

  it('should cancel order if payment fails', async () => {
    const order = await orderService.create({...});

    // Payment fails
    await paymentService.process(order.id);
    // Should handle automatically

    const updatedOrder = await orderService.getById(order.id);
    expect(updatedOrder.status).toBe('cancelled');
  });
});
```

### E2E Tests avec Cucumber (BDD)

**Pourquoi Cucumber ?**
- Tests lisibles par les métiers (Product Owner, Stakeholders)
- Scénarios en langage naturel (Gherkin)
- Documentation vivante du comportement attendu
- Très utilisé en entreprise (méthodologie BDD)

---

## Structure des Tests Cucumber

```
test/
├── e2e/
│   ├── features/                    # Fichiers .feature (Gherkin)
│   │   ├── cart-management.feature
│   │   ├── checkout-flow.feature
│   │   ├── order-management.feature
│   │   ├── promotions.feature
│   │   └── stock-management.feature
│   ├── steps/                       # Implémentation des steps
│   │   ├── cart.steps.ts
│   │   ├── checkout.steps.ts
│   │   ├── order.steps.ts
│   │   ├── promotions.steps.ts
│   │   └── common.steps.ts
│   ├── hooks.ts                     # Before/After hooks
│   └── world.ts                     # Shared context (World)
└── jest-e2e.json
```

---

## Scénario 1: Gestion du Panier

**Fichier**: `cart-management.feature`

```gherkin
# language: fr
Fonctionnalité: Gestion du panier d'achat
  En tant que client
  Je veux gérer mon panier
  Afin de préparer ma commande

  Règle: Le panier expire après 30 minutes d'inactivité

  Scénario: Ajouter un produit au panier
    Étant donné que je suis un client authentifié
    Et que le produit "iPhone 15" est disponible avec un stock de 10 unités
    Lorsque j'ajoute 2 unités de "iPhone 15" à mon panier
    Alors mon panier doit contenir 1 article
    Et le total de mon panier doit être de 1998 €
    Et le stock réservé pour "iPhone 15" doit être de 2 unités
    Et le panier doit expirer dans 30 minutes

  Scénario: Ajouter un produit déjà présent dans le panier
    Étant donné que je suis un client authentifié
    Et que j'ai déjà 1 unité de "iPhone 15" dans mon panier
    Lorsque j'ajoute 2 autres unités de "iPhone 15"
    Alors mon panier doit contenir 1 seul article
    Et la quantité de "iPhone 15" doit être de 3 unités

  Scénario: Ajouter un produit avec stock insuffisant
    Étant donné que je suis un client authentifié
    Et que le produit "iPhone 15" a un stock disponible de 5 unités
    Lorsque j'essaie d'ajouter 10 unités de "iPhone 15" à mon panier
    Alors je dois recevoir une erreur "Stock insuffisant"
    Et le produit ne doit pas être ajouté à mon panier

  Scénario: Le panier expire après 30 minutes
    Étant donné que je suis un client authentifié
    Et que j'ai un panier avec 1 article créé il y a 29 minutes
    Lorsque 31 minutes passent
    Alors mon panier doit être marqué comme expiré
    Et le stock réservé doit être libéré

  Scénario: Supprimer un article du panier
    Étant donné que je suis un client authentifié
    Et que j'ai 2 unités de "iPhone 15" dans mon panier
    Lorsque je supprime "iPhone 15" de mon panier
    Alors mon panier doit être vide
    Et le total doit être de 0 €
    Et le stock réservé doit être libéré

  Scénario: Modifier la quantité d'un article
    Étant donné que je suis un client authentifié
    Et que j'ai 5 unités de "iPhone 15" dans mon panier
    Lorsque je modifie la quantité de "iPhone 15" à 2 unités
    Alors la quantité de "iPhone 15" doit être de 2 unités
    Et le total du panier doit être mis à jour
```

**Implémentation**: `cart.steps.ts`

```typescript
import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from 'chai';
import { World } from './world';

// Contexte partagé
let world: World;

Given('je suis un client authentifié', async function() {
  this.world = new World();
  this.world.token = await this.world.authHelper.login('test@example.com', 'password');
  this.world.userId = this.world.authHelper.getUserId(this.world.token);
});

Given('le produit {string} est disponible avec un stock de {int} unités', async function(productName: string, stock: number) {
  this.world.product = await this.world.productHelper.createProduct({
    name: productName,
    price: 999,
    stock: stock
  });
});

Given('que j\\'ai déjà {int} unité(s) de {string} dans mon panier', async function(quantity: number, productName: string) {
  const product = await this.world.productHelper.findByName(productName);
  this.world.cart = await this.world.cartHelper.createCart(this.world.userId);
  await this.world.cartHelper.addItem(this.world.cart.id, product.id, quantity);
});

When('j\\'ajoute {int} unités de {string} à mon panier', async function(quantity: number, productName: string) {
  const product = await this.world.productHelper.findByName(productName);

  if (!this.world.cart) {
    this.world.cart = await this.world.cartHelper.createCart(this.world.userId);
  }

  this.world.response = await this.world.cartHelper.addItem(
    this.world.cart.id,
    product.id,
    quantity
  );
});

When('j\\'essaie d\\'ajouter {int} unités de {string} à mon panier', async function(quantity: number, productName: string) {
  const product = await this.world.productHelper.findByName(productName);
  this.world.cart = await this.world.cartHelper.createCart(this.world.userId);

  try {
    this.world.response = await this.world.cartHelper.addItem(
      this.world.cart.id,
      product.id,
      quantity
    );
  } catch (error) {
    this.world.error = error;
  }
});

When('{int} minutes passent', async function(minutes: number) {
  // Avancer le temps dans la base de données ou utiliser un mock
  await this.world.timeHelper.travel(minutes * 60 * 1000);

  // Trigger le job d'expiration des paniers
  await this.world.cartHelper.runExpirationJob();
});

When('je supprime {string} de mon panier', async function(productName: string) {
  const product = await this.world.productHelper.findByName(productName);
  this.world.response = await this.world.cartHelper.removeItem(
    this.world.cart.id,
    product.id
  );
});

When('je modifie la quantité de {string} à {int} unités', async function(productName: string, quantity: number) {
  const product = await this.world.productHelper.findByName(productName);
  this.world.response = await this.world.cartHelper.updateItemQuantity(
    this.world.cart.id,
    product.id,
    quantity
  );
});

Then('mon panier doit contenir {int} article(s)', async function(expectedCount: number) {
  const cart = await this.world.cartHelper.getCart(this.world.cart.id);
  expect(cart.items.length).to.equal(expectedCount);
});

Then('le total de mon panier doit être de {float} €', async function(expectedTotal: number) {
  const cart = await this.world.cartHelper.getCart(this.world.cart.id);
  expect(cart.subtotal).to.equal(expectedTotal);
});

Then('le stock réservé pour {string} doit être de {int} unités', async function(productName: string, expectedReserved: number) {
  const product = await this.world.productHelper.findByName(productName);
  expect(product.reservedStock).to.equal(expectedReserved);
});

Then('le panier doit expirer dans 30 minutes', async function() {
  const cart = await this.world.cartHelper.getCart(this.world.cart.id);
  const expiresAt = new Date(cart.expiresAt);
  const now = new Date();
  const diffMinutes = (expiresAt.getTime() - now.getTime()) / (1000 * 60);

  expect(diffMinutes).to.be.greaterThan(29).and.lessThan(31);
});

Then('je dois recevoir une erreur {string}', async function(expectedError: string) {
  expect(this.world.error).to.exist;
  expect(this.world.error.message).to.include(expectedError);
});

Then('le produit ne doit pas être ajouté à mon panier', async function() {
  const cart = await this.world.cartHelper.getCart(this.world.cart.id);
  expect(cart.items).to.be.empty;
});

Then('mon panier doit être marqué comme expiré', async function() {
  const cart = await this.world.cartHelper.getCart(this.world.cart.id);
  expect(cart.status).to.equal('expired');
});

Then('le stock réservé doit être libéré', async function() {
  const product = await this.world.productHelper.getById(this.world.product.id);
  expect(product.reservedStock).to.equal(0);
});
```

---

## Scénario 2: Checkout Complet

**Fichier**: `checkout-flow.feature`

```gherkin
# language: fr
Fonctionnalité: Processus de paiement
  En tant que client
  Je veux passer commande et payer
  Afin de recevoir mes produits

  Scénario: Checkout complet avec succès
    Étant donné que je suis un client authentifié
    Et que j'ai les produits suivants dans mon panier:
      | produit    | quantité | prix  |
      | iPhone 15  | 1        | 999   |
      | AirPods    | 2        | 249   |
    Et que j'ai une adresse de livraison valide
    Et que j'ai un code promo "SUMMER20" qui donne 20% de réduction
    Lorsque je passe commande avec ce panier
    Et que je confirme le paiement par carte
    Alors une commande doit être créée avec le statut "confirmed"
    Et le total doit être de 1297.60 €
      | Sous-total | TVA (20%) | Livraison | Promo | Total |
      | 1497       | 299.40    | 0         | 20    | 1297.60|
    Et le stock des produits doit être décrémenté
    Et un email de confirmation doit être envoyé
    Et le panier doit être vidé

  Scénario: Échec du paiement
    Étant donné que je suis un client authentifié
    Et que j'ai un panier avec 1 article
    Lorsque je passe commande
    Et que le paiement est refusé par la banque
    Alors la commande doit avoir le statut "cancelled"
    Et le stock réservé doit être libéré
    Et je dois recevoir un message d'erreur "Paiement refusé"

  Scénario: Annulation d'une commande avant expédition
    Étant donné que j'ai une commande confirmée avec le statut "processing"
    Lorsque j'annule cette commande
    Alors la commande doit avoir le statut "cancelled"
    Et un remboursement doit être initié
    Et le stock doit être restitué

  Scénario: Impossible d'annuler une commande expédiée
    Étant donné que j'ai une commande avec le statut "shipped"
    Lorsque j'essaie d'annuler cette commande
    Alors je dois recevoir une erreur "Commande déjà expédiée, annulation impossible"
    Et la commande doit garder le statut "shipped"
```

**Implémentation**: `checkout.steps.ts`

```typescript
import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from 'chai';
import { World } from './world';

Given('j\\'ai les produits suivants dans mon panier:', async function(dataTable) {
  this.world.cart = await this.world.cartHelper.createCart(this.world.userId);

  for (const row of dataTable.rows()) {
    const [productName, quantity, price] = row;
    const product = await this.world.productHelper.createProduct({
      name: productName,
      price: parseFloat(price),
      stock: 10
    });

    await this.world.cartHelper.addItem(
      this.world.cart.id,
      product.id,
      parseInt(quantity)
    );
  }
});

Given('j\\'ai une adresse de livraison valide', function() {
  this.world.shippingAddress = {
    street: '123 Rue de la Paix',
    city: 'Paris',
    postalCode: '75001',
    country: 'France'
  };
});

Given('j\\'ai un code promo {string} qui donne {int}% de réduction', async function(code: string, discount: number) {
  this.world.promo = await this.world.promotionHelper.createPromotion({
    code: code,
    discountType: 'percentage',
    discountValue: discount,
    isValid: true
  });
});

When('je passe commande avec ce panier', async function() {
  this.world.response = await this.world.orderHelper.createOrder({
    cartId: this.world.cart.id,
    shippingAddress: this.world.shippingAddress,
    promoCode: this.world.promo?.code
  });

  this.world.order = this.world.response.order;
});

When('je confirme le paiement par carte', async function() {
  this.world.paymentResult = await this.world.paymentHelper.confirmPayment(
    this.world.order.payment.id,
    'pm_test_visa'
  );
});

When('que le paiement est refusé par la banque', async function() {
  // Mock Stripe pour retourner une erreur
  this.world.paymentHelper.mockError('Card declined');

  try {
    await this.world.paymentHelper.confirmPayment(
      this.world.order.payment.id,
      'pm_test_card_declined'
    );
  } catch (error) {
    this.world.paymentError = error;
  }
});

Given('j\\'ai une commande confirmée avec le statut {string}', async function(status: string) {
  this.world.order = await this.world.orderHelper.createOrder({
    cartId: this.world.cart.id,
    shippingAddress: this.world.shippingAddress
  });

  await this.world.orderHelper.updateStatus(this.world.order.id, status);
});

When('j\\'annule cette commande', async function() {
  this.world.response = await this.world.orderHelper.cancelOrder(
    this.world.order.id,
    'Client request'
  );
});

When('j\\'essaie d\\'annuler cette commande', async function() {
  try {
    this.world.response = await this.world.orderHelper.cancelOrder(
      this.world.order.id,
      'Client request'
    );
  } catch (error) {
    this.world.error = error;
  }
});

Then('une commande doit être créée avec le statut {string}', async function(expectedStatus: string) {
  expect(this.world.order).to.exist;
  expect(this.world.order.status).to.equal(expectedStatus);
});

Then('le total doit être de {float} €', async function(expectedTotal: number) {
  expect(this.world.order.total).to.equal(expectedTotal);
});

Then('le stock des produits doit être décrémenté', async function() {
  for (const item of this.world.order.items) {
    const product = await this.world.productHelper.getById(item.productId);
    expect(product.stock).to.be.lessThan(10); // Stock initial
  }
});

Then('un email de confirmation doit être envoyé', async function() {
  const emails = await this.world.emailHelper.getEmailsSent();
  expect(emails).to.have.length.greaterThan(0);

  const confirmationEmail = emails.find(e => e.subject.includes('Confirmation'));
  expect(confirmationEmail).to.exist;
});

Then('le panier doit être vidé', async function() {
  const cart = await this.world.cartHelper.getCart(this.world.cart.id);
  expect(cart.items).to.be.empty;
  expect(cart.status).to.equal('checkout');
});

Then('la commande doit avoir le statut {string}', async function(expectedStatus: string) {
  const order = await this.world.orderHelper.getById(this.world.order.id);
  expect(order.status).to.equal(expectedStatus);
});

Then('le stock réservé doit être libéré', async function() {
  for (const item of this.world.order.items) {
    const product = await this.world.productHelper.getById(item.productId);
    expect(product.reservedStock).to.equal(0);
  }
});

Then('je dois recevoir un message d\\'erreur {string}', async function(expectedError: string) {
  expect(this.world.paymentError.message).to.include(expectedError);
});

Then('un remboursement doit être initié', async function() {
  const order = await this.world.orderHelper.getById(this.world.order.id);
  expect(order.payment.status).to.equal('refunded');
});

Then('le stock doit être restitué', async function() {
  for (const item of this.world.order.items) {
    const product = await this.world.productHelper.getById(item.productId);
    expect(product.stock).to.equal(10); // Stock initial restitué
  }
});

Then('je dois recevoir une erreur {string}', async function(expectedError: string) {
  expect(this.world.error.message).to.include(expectedError);
});

Then('la commande doit garder le statut {string}', async function(expectedStatus: string) {
  const order = await this.world.orderHelper.getById(this.world.order.id);
  expect(order.status).to.equal(expectedStatus);
});
```

---

## Scénario 3: Promotions

**Fichier**: `promotions.feature`

```gherkin
# language: fr
Fonctionnalité: Gestion des promotions et codes promo
  En tant que client
  Je veux bénéficier de promotions
  Afin de réduire ma facture

  Scénario: Appliquer un code promo valide
    Étant donné que j'ai un panier d'un montant de 100 €
    Et qu'il existe un code promo "SUMMER20" donnant 20% de réduction
    Lorsque j'applique ce code promo
    Alors le total de mon panier doit être de 80 €
    Et la réduction doit apparaître dans le récapitulatif

  Scénario: Code promo expiré
    Étant donné que j'ai un panier d'un montant de 100 €
    Et qu'il existe un code promo "EXPIRED" expiré depuis hier
    Lorsque j'essaie d'appliquer ce code promo
    Alors je dois recevoir une erreur "Code promo expiré"
    Et le total doit rester de 100 €

  Scénario: Promotion automatique "3 achetés = 2 gratuits"
    Étant donné que le produit "T-shirt" coûte 20 €
    Et qu'une promotion "3 achetés = 2 gratuits" est active sur ce produit
    Lorsque j'ajoute 3 T-shirts à mon panier
    Alors je dois payer 40 € (2 T-shirts) au lieu de 60 €
    Et le 3ème T-shirt doit apparaître comme gratuit

  Scénario: Livraison gratuite à partir de 50 €
    Étant donné que les frais de livraison sont de 5 €
    Et que la livraison est gratuite à partir de 50 € d'achat
    Lorsque mon panier total est de 45 €
    Alors je dois payer 5 € de livraison
    Lorsque j'ajoute un article de 10 €
    Alors la livraison doit être gratuite
    Et le total doit être de 55 €

  Scénario: Codes promo non cumulables
    Étant donné que j'ai un panier de 100 €
    Et qu'il existe un code promo "SUMMER20" (-20%)
    Et qu'il existe un code promo "WELCOME10" (-10€)
    Lorsque j'applique le code "SUMMER20"
    Puis que j'essaie d'appliquer le code "WELCOME10"
    Alors je dois recevoir une erreur "Codes promo non cumulables"
    Et le total doit rester de 80 €
```

---

## Scénario 4: Gestion du Stock

**Fichier**: `stock-management.feature`

```gherkin
# language: fr
Fonctionnalité: Gestion des stocks et réservations
  En tant que marchand
  Je veux éviter les surventes
  Afin de garantir la satisfaction client

  Scénario: Réservation de stock lors de l'ajout au panier
    Étant donné que le produit "iPhone 15" a un stock de 10 unités
    Lorsque trois clients ajoutent chacun 3 unités à leur panier
    Alors le stock disponible doit être de 1 unité
    Et 9 unités doivent être réservées
    Et un quatrième client ne peut ajouter que 1 unité

  Scénario: Libération du stock après expiration du panier
    Étant donné que 5 unités sont réservées dans des paniers expirés
    Lorsque le job d'expiration s'exécute
    Alors les 5 unités doivent redevenir disponibles

  Scénario: Confirmation de réservation après paiement
    Étant donné que j'ai 2 unités réservées dans mon panier
    Lorsque je paie ma commande
    Alors le stock doit être définitivement décrémenté de 2 unités
    Et les réservations doivent être supprimées

  Scénario: Gestion des commandes simultanées (race condition)
    Étant donné que le produit "PS5" a un stock de 1 unité
    Lorsque deux clients passent commande simultanément
    Alors une seule commande doit réussir
    Et l'autre commande doit échouer avec "Stock insuffisant"
```

**Implémentation**: `stock.steps.ts`

```typescript
import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from 'chai';

Given('le produit {string} a un stock de {int} unités', async function(productName: string, stock: number) {
  this.world.product = await this.world.productHelper.createProduct({
    name: productName,
    price: 999,
    stock: stock
  });
});

When('trois clients ajoutent chacun {int} unités à leur panier', async function(quantity: number) {
  this.world.carts = [];

  for (let i = 0; i < 3; i++) {
    const userId = `user-${i}`;
    const cart = await this.world.cartHelper.createCart(userId);

    await this.world.cartHelper.addItem(
      cart.id,
      this.world.product.id,
      quantity
    );

    this.world.carts.push(cart);
  }
});

Then('le stock disponible doit être de {int} unité(s)', async function(expectedAvailable: number) {
  const product = await this.world.productHelper.getById(this.world.product.id);
  const available = product.stock - product.reservedStock;
  expect(available).to.equal(expectedAvailable);
});

Then('{int} unités doivent être réservées', async function(expectedReserved: number) {
  const product = await this.world.productHelper.getById(this.world.product.id);
  expect(product.reservedStock).to.equal(expectedReserved);
});

Then('un quatrième client ne peut ajouter que {int} unité', async function(expectedQuantity: number) {
  const userId = 'user-4';
  const cart = await this.world.cartHelper.createCart(userId);

  const result = await this.world.cartHelper.addItem(
    cart.id,
    this.world.product.id,
    expectedQuantity + 1 // Essaie d'en ajouter plus que disponible
  );

  expect(result.success).to.be.false;
});
```

---

## Helpers et Support Code

**Fichier**: `world.ts`

```typescript
import { setWorldConstructor } from '@cucumber/cucumber';

export class World {
  token?: string;
  userId?: string;
  cart?: any;
  order?: any;
  product?: any;
  promo?: any;
  response?: any;
  error?: any;

  // Helpers
  authHelper = new AuthHelper();
  productHelper = new ProductHelper();
  cartHelper = new CartHelper();
  orderHelper = new OrderHelper();
  paymentHelper = new PaymentHelper();
  promotionHelper = new PromotionHelper();
  emailHelper = new EmailHelper();
  timeHelper = new TimeHelper();
}

setWorldConstructor(World);
```

**Fichier**: `hooks.ts`

```typescript
import { Before, BeforeAll, After, AfterAll } from '@cucumber/cucumber';
import { App } from '../../src/main';

let app: App;

BeforeAll(async () => {
  // Démarrer l'application NestJS pour les tests
  app = new App();
  await app.bootstrap();
});

AfterAll(async () => {
  // Nettoyer et fermer l'application
  await app.close();
});

Before({ tags: '@db' }, async function() {
  // Nettoyer la base de données avant chaque scénario
  await app.db.cleanup();
});

After({ tags: '@db' }, async function() {
  // Nettoyer après chaque scénario
  await app.db.cleanup();
});

Before({ tags: '@stripe-mock' }, async function() {
  // Activer le mock Stripe
  await app.stripeMock.enable();
});
```

---

## Configuration Cucumber

**Fichier**: `cucumber.ts`

```typescript
import { Bootstrap } from '@cucumber/cucumber';
import { World } from './e2e/world';

const bootstrap = new Bootstrap({
  cwd: process.cwd(),
  specs: ['test/e2e/**/*.feature'],
  require: ['test/e2e/**/*.ts', 'test/e2e/**/*.js'],
  format: [
    'progress',
    'json:test/results/cucumber-results.json',
    'html:test/results/cucumber-report.html',
    'test/e2e/support/formatter.ts' // Formatter custom
  ],
  worldParameters: {
    apiUrl: 'http://localhost:3000',
    mongoUri: 'mongodb://localhost:27017/test'
  },
  tags: 'not @skip',
  parallel: 1
});

bootstrap.run();
```

**Fichier**: `package.json` (scripts)

```json
{
  "scripts": {
    "test:e2e": "cucumber-js test/e2e/**/*.feature",
    "test:e2e:watch": "cucumber-js test/e2e/**/*.feature --watch",
    "test:e2e:debug": "cucumber-js test/e2e/**/*.feature --debug"
  }
}
```

---

## Exécuter les Tests

```bash
# Tous les tests
npm run test:e2e

# Uniquement les tests de panier
npm run test:e2e -- --tags @cart

# Exclure certains tests
npm run test:e2e -- --tags 'not @skip'

# Mode watch (re-exécute quand les fichiers changent)
npm run test:e2e:watch

# Générer le rapport HTML
npm run test:e2e -- --format html:test/results/cucumber-report.html
```

---

## Rapports Générés

Cucumber génère plusieurs formats de rapports :

1. **Console**: Progress en temps réel
2. **JSON**: Pour intégration CI/CD
3. **HTML**: Rapport visuel avec screenshots
4. **JUnit**: Pour Jenkins, GitLab CI, etc.

**Exemple de rapport HTML**:
- Liste des scénarios passés/échoués
- Durée d'exécution
- Screenshots des étapes (pour UI tests)
- Logs détaillés pour les échecs

---

## Roadmap d'Implémentation

### Semaine 1-2: Foundation
- [x] Setup projet NestJS
- [x] Configuration MongoDB
- [x] Architecture de base (modules)
- [x] Authentification JWT

### Semaine 3-4: Product Service
- [x] CRUD produits
- [x] Gestion stock
- [x] Recherche et filtres
- [x] Tests

### Semaine 5-6: Cart Service
- [x] Créer panier
- [x] Ajouter/supprimer items
- [x] Expiration panier
- [x] Réservation stock

### Semaine 7-8: Order Service
- [x] Créer commande depuis panier
- [x] Workflow des statuts
- [x] Annulation commande
- [x] Tests

### Semaine 9-10: Payment Service
- [x] Intégration Stripe
- [x] Intention de paiement
- [x] Confirmation paiement
- [x] Remboursements

### Semaine 11-12: Promotion Service
- [x] Codes promo
- [x] Promotions automatiques
- [x] Calcul remises
- [x] Validation

### Semaine 13-14: Kafka Integration
- [x] Setup Kafka
- [x] Events produits
- [x] Events commandes
- [x] Events paiements

### Semaine 15-16: Finalisation
- [x] Reviews service
- [x] Notification service
- [x] Documentation API
- [x] Deploy

---

## Conclusion

Ce projet e-commerce est :
- **Accessibile**: Pas de ML, pas de solver complexe
- **Impressionnant**: Montre de vraies compétences architecture
- **Complexe**: Logique métier réelle (pas juste CRUD)
- **Scalable**: Peut commencer en monolithe, évoluer en microservices
- **Portfolio-ready**: Solide pour entretiens techniques

C'est le bon équilibre pour un développeur qui veut montrer ses compétences sans se perdre dans une complexité démesurée !

---

*Bonne chance avec ton projet !*
