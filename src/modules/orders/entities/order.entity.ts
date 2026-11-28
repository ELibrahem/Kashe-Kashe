import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { User } from '../../users/entities/user.entity.js';

export enum OrderStatus {
  Pending = 'pending',
  Confirmed = 'confirmed',
  Preparing = 'preparing',
  OutForDelivery = 'out_for_delivery',
  Delivered = 'delivered',
  Cancelled = 'cancelled',
}

@Entity({ name: 'orders' })
@Index('idx_orders_user_id_created_at', ['userId', 'createdAt'])
@Index('idx_orders_status', ['status'])
@Check('chk_orders_total_amount_non_negative', '"total_amount" >= 0')
@Check(
  'chk_orders_delivery_latitude_range',
  '"delivery_latitude" IS NULL OR "delivery_latitude" BETWEEN -90 AND 90',
)
@Check(
  'chk_orders_delivery_longitude_range',
  '"delivery_longitude" IS NULL OR "delivery_longitude" BETWEEN -180 AND 180',
)
@Check(
  'chk_orders_delivery_coordinates_paired',
  '("delivery_latitude" IS NULL) = ("delivery_longitude" IS NULL)',
)
export class Order {
  @PrimaryGeneratedColumn('identity', {
    type: 'bigint',
    generatedIdentity: 'BY DEFAULT',
  })
  id: string;

  @Column({ name: 'user_id', type: 'bigint' })
  userId: string;

  @Column({
    name: 'total_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  totalAmount: string;

  @Column({
    type: 'enum',
    enum: OrderStatus,
    enumName: 'order_status',
    default: OrderStatus.Pending,
  })
  status: OrderStatus;

  @Column({ name: 'delivery_address', type: 'varchar', length: 500 })
  deliveryAddress: string;

  @Column({
    name: 'delivery_latitude',
    type: 'numeric',
    precision: 9,
    scale: 6,
    nullable: true,
  })
  deliveryLatitude: string | null;

  @Column({
    name: 'delivery_longitude',
    type: 'numeric',
    precision: 9,
    scale: 6,
    nullable: true,
  })
  deliveryLongitude: string | null;

  @Column({ name: 'delivery_at', type: 'timestamptz' })
  deliveryAt: Date;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  notes: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'fk_orders_user_id',
  })
  user: Relation<User>;
}
