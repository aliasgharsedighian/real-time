import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaUserRepository } from '../../database/user.repository';

@Injectable()
export class FindUserService {
  constructor(private userRepo: PrismaUserRepository) {}
  async execute(id: number): Promise<any> {
    try {
      const user = await this.userRepo.findById(id);

      return {
        statusCode: HttpStatus.ACCEPTED,
        message: 'user found successfully',
        data: user,
      };
    } catch (error) {
      throw new Error(`Service Error execute: ${error.message}`);
    }
  }

  async serachUserByEmail(searchTerm: string, userId: number) {
    try {
      const contacts = await this.userRepo.findByEmail(searchTerm, userId);
      return {
        statusCode: HttpStatus.OK,
        message: 'user found successfully',
        data: contacts,
      };
    } catch (error) {
      throw new Error(`Service Error serachUserByEmail: ${error.message}`);
    }
  }

  async findUserById(id: number, viewerId: number) {
    try {
      const user = await this.userRepo.findById(id);

      if (!user) {
        return {
          statusCode: HttpStatus.NOT_FOUND,
          message: 'user not found',
        };
      }

      return {
        statusCode: HttpStatus.OK,
        message: 'user found successfully',
        data: id === viewerId || await this.userRepo.sharesConversation(id, viewerId)
          ? user
          : { ...user, phoneNumber: null, profile: user.profile && { ...user.profile, address: null } },
      };
    } catch (error) {
      throw new Error(`Service Error findUserById: ${error.message}`);
    }
  }
}
