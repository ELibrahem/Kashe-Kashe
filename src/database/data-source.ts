import 'dotenv/config';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { databaseConfig } from '../config/database.config.js';
import { CartItem } from '../modules/carts/entities/cart-item.entity.js';
import { Cart } from '../modules/carts/entities/cart.entity.js';
import { OrderItem } from '../modules/orders/entities/order-item.entity.js';
import { Order } from '../modules/orders/entities/order.entity.js';
import { Payment } from '../modules/payments/entities/payment.entity.js';
import { Product } from '../modules/products/entities/product.entity.js';
import { Review } from '../modules/reviews/entities/review.entity.js';
import { RefreshToken } from '../modules/users/entities/refresh-token.entity.js';
import { User } from '../modules/users/entities/user.entity.js';

const db = databaseConfig();

export default new DataSource({
  type: 'postgres',
  host: db.host,
  port: db.port,
  username: db.username,
  password: db.password,
  database: db.name,
  ssl: db.ssl ? { rejectUnauthorized: false } : false,
  entities: [
    User,
    RefreshToken,
    Product,
    Cart,
    CartItem,
    Order,
    OrderItem,
    Payment,
    Review,
  ],
  migrations: [join(import.meta.dirname, 'migrations', '*.js')],
  synchronize: false,
});
