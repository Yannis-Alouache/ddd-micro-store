export interface Cart {
  id: string;
  userId: string | null;
  sessionId: string;
  items: CartItem[];
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date;
}

export interface CartItem {
  productId: string;
  productName: string;
  productPrice: number;
  quantity: number;
  createdAt: Date;
}

export interface CreateCartDto {
  userId?: string;
  sessionId: string;
}

export interface AddItemDto {
  productId: string;
  quantity: number;
}
