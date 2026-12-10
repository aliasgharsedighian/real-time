import { lockActiveAccount } from '../../../gateway/chat/chat-access';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/libs/db/prisma/prisma.service';
import { UpdateUserRequestDto } from '../commands/update-profile/update-profile.request.dto';
import { Prisma } from '@prisma/client';
import { CompleteProfileDto } from '../commands/update-profile/complete-profile.dto';
import { EditUserRequestDto } from '../commands/update-user/update-user.request.dto';

@Injectable()
export class PrismaUserRepository {
  constructor(private readonly prisma: PrismaService) {}

  private accountSelect(includeBirthDate: boolean) {
    return {
      id: true,
      username: true,
      deletedAt: true,
      phoneNumber: true,
      role: true,
      createdAt: true,
      updatedAt: true,
      profile: {
        select: {
          id: true,
          firstname: true,
          lastname: true,
          address: true,
          avatarId: true,
          showLastSeen: true,
          bio: true,
          birthDate: includeBirthDate,
        },
      },
    } as const;
  }

  findById(id: number, includeBirthDate = false) {
    return this.prisma.user.findUnique({ where: { id }, select: this.accountSelect(includeBirthDate) });
  }

  async completeProfile(id: number, input: CompleteProfileDto) {
    const { username, firstname, lastname, bio } = input;
    const birthDate = input.birthDate == null ? input.birthDate : new Date(input.birthDate + 'T00:00:00.000Z');
    if (birthDate instanceof Date && (
      !Number.isFinite(birthDate.getTime()) || birthDate.getUTCFullYear() < 1 ||
      birthDate.toISOString().slice(0, 10) !== input.birthDate || birthDate > new Date()
    )) throw new BadRequestException('Enter a valid date of birth that is not in the future.');

    const profile = { firstname, lastname, birthDate, bio: bio === undefined ? undefined : bio || null };
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockActiveAccount(tx, id);
        return tx.user.update({
          where: { id },
          data: { username, profile: { upsert: { create: profile, update: profile } } },
          select: this.accountSelect(true),
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('This username is already taken.');
      throw error;
    }
  }

  async sharesConversation(userId: number, viewerId: number) {
    return !!(await this.prisma.chatParticipant.findFirst({
      where: { userId, chat: { participants: { some: { userId: viewerId } } } },
      select: { id: true },
    }));
  }

  findByUsername(username: string, currentUserId: number) {
    return this.prisma.user.findMany({
      where: {
        deletedAt: null,
        disabledAt: null,
        id: { not: currentUserId },
        username: { contains: username.replace(/_/g, '\\_'), mode: 'insensitive' },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 30,
      select: {
        id: true,
        username: true,
        profile: { select: { id: true, firstname: true, lastname: true, avatarId: true } },
      },
    });
  }

  async updateProfile(profile: UpdateUserRequestDto, id: number) {
    const updateData: UpdateUserRequestDto = {};
    if (profile.firstname !== undefined)
      updateData.firstname = profile.firstname;
    if (profile.lastname !== undefined) updateData.lastname = profile.lastname;
    if (profile.address !== undefined) updateData.address = profile.address;
    if (profile.showLastSeen !== undefined) updateData.showLastSeen = profile.showLastSeen;

    return this.prisma.$transaction(async (tx) => {
      await lockActiveAccount(tx, id);
      return tx.profile.upsert({
        where: { userId: id },
        create: { ...updateData, userId: id },
        update: updateData,
      });
    });
  }

  async editUser(user: EditUserRequestDto, userId: number) {
    let updateData: any = [];
    if (user.email !== undefined) updateData.email = user.email;
    if (user.role !== undefined) updateData.role = user.role;
    if (user.firstname !== undefined) updateData.firstname = user.firstname;
    if (user.lastname !== undefined) updateData.lastname = user.lastname;
    if (user.address !== undefined) updateData.address = user.address;
    try {
      const updatedUser = await this.prisma.user.update({
        where: {
          id: userId,
          deletedAt: null,
        },
        data: {
          email: updateData.email,
          role: updateData.role,
          profile: {
            update: {
              firstname: updateData.firstname,
              lastname: updateData.lastname,
              address: updateData.address,
            },
          },
        },
        select: {
          id: true,
          email: true,
          phoneNumber: true,
          role: true,
          createdAt: true,
          updatedAt: true,
          // exclude: password
          profile: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              address: true,
              avatarId: true,
            },
          },
        },
      });

      return updatedUser;
    } catch (error) {
      throw error;
    }
  }
}
