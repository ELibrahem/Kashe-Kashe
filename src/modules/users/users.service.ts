import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, QueryFailedError, type Repository } from 'typeorm';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { User, UserRole } from './entities/user.entity.js';

export interface CreateCustomerInput {
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  findByEmail(email: string): Promise<User | null> {
    return this.users.findOne({ where: { email } });
  }

  findById(id: string): Promise<User | null> {
    return this.users.findOne({ where: { id } });
  }

  /**
   * The role is always forced to `customer`: privileged fields are never read
   * from the request body.
   */
  async createCustomer(input: CreateCustomerInput, manager?: EntityManager): Promise<User> {
    const repository = manager ? manager.getRepository(User) : this.users;

    try {
      return await repository.save(
        repository.create({
          name: input.name,
          email: input.email,
          phone: input.phone,
          passwordHash: input.passwordHash,
          role: UserRole.Customer,
          isActive: true,
          emailVerifiedAt: null,
        }),
      );
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string } | undefined)?.code === '23505'
      ) {
        throw new ApiException(
          409,
          'EMAIL_ALREADY_EXISTS',
          'An account with this email already exists.',
        );
      }

      throw error;
    }
  }

  async markEmailVerified(userId: string): Promise<void> {
    await this.users.update({ id: userId }, { emailVerifiedAt: new Date() });
  }

  async remove(userId: string): Promise<void> {
    await this.users.delete({ id: userId });
  }
}
