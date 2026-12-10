import { HttpStatus, Injectable } from '@nestjs/common';
import { profileComplete } from '../../commands/update-profile/complete-profile.dto';
import { PrismaUserRepository } from '../../database/user.repository';

@Injectable()
export class FindUserService {
  constructor(private userRepo: PrismaUserRepository) {}
  async execute(id: number): Promise<any> {
    try {
      const user = await this.userRepo.findById(id, true);

      return {
        statusCode: HttpStatus.ACCEPTED,
        message: 'user found successfully',
        data: user && { ...user, profileComplete: profileComplete(user) },
      };
    } catch (error) {
      throw new Error(`Service Error execute: ${error.message}`);
    }
  }

  async searchUserByUsername(searchTerm: string, userId: number) {
    try {
      const contacts = await this.userRepo.findByUsername(searchTerm, userId);
      return {
        statusCode: HttpStatus.OK,
        message: 'user found successfully',
        data: contacts,
      };
    } catch (error) {
      throw new Error(`Service Error searchUserByUsername: ${error.message}`);
    }
  }

  async findUserById(id: number, viewerId: number) {
    try {
      const user = await this.userRepo.findById(id, id === viewerId);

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
