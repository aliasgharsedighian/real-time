import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaUserRepository } from '../../database/user.repository';
import { CompleteProfileDto, profileComplete } from './complete-profile.dto';
import { UpdateUserRequestDto } from './update-profile.request.dto';
import { User } from '@prisma/client';
import { PresenceService } from '../../../presence/presence.service';

@Injectable()
export class UpdateProfileService {
  constructor(
    private userRepo: PrismaUserRepository,
    private presence: PresenceService,
  ) {}
  async complete(input: CompleteProfileDto, userId: number) {
    const user = await this.userRepo.completeProfile(userId, input);
    return {
      statusCode: HttpStatus.OK,
      message: 'Profile saved.',
      data: { ...user, profileComplete: profileComplete(user) },
    };
  }

  async execute(command: UpdateUserRequestDto, user: User) {
    const updatedUser = await this.userRepo.updateProfile(command, user.id);
    if (command.showLastSeen !== undefined) this.presence.refreshViewer(user.id);
    await this.presence.publish(user.id);

    return {
      status: HttpStatus.OK,
      message: 'profile updated successfully',
      data: updatedUser,
    };
  }
}
