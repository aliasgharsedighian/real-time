import { lockActiveAccount } from '../../../gateway/chat/chat-access';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/libs/db/prisma/prisma.service';
import { containsPattern, profileSearchName, trigramSearch, withTrigramSearch } from 'src/libs/db/prisma/trigram-search';
import { UpdateUserRequestDto } from '../commands/update-profile/update-profile.request.dto';
import { Prisma, type Profile, type User } from '@prisma/client';
import { CompleteProfileDto } from '../commands/update-profile/complete-profile.dto';
import { EditUserRequestDto } from '../commands/update-user/update-user.request.dto';
import { nameSearchPattern, usernameSearchPattern } from '../queries/find-user/findUser.request.dto';

type ContactSearchResult = Pick<User, 'id' | 'username'> & {
  profile: Pick<Profile, 'id' | 'firstname' | 'lastname' | 'avatarId'> | null;
};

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

  searchContacts(query: string, currentUserId: number) {
    const candidates: Prisma.Sql[] = [];
    if (usernameSearchPattern.test(query)) {
      const username = query.replace(/^@/, '').toLowerCase();
      // Use the sidebar index to narrow candidates, then check literal underscores.
      const indexedPattern = containsPattern(username.replace(/_/g, ' '));
      candidates.push(Prisma.sql`
        SELECT u.id, CASE WHEN lower(u.username) = ${username} THEN 5 ELSE 4 END AS rank
        FROM "User" u
        WHERE u."deletedAt" IS NULL AND u."disabledAt" IS NULL
          AND sidebar_search_text(u.username) LIKE ${indexedPattern}
          AND lower(u.username) LIKE ${containsPattern(username)}
      `);
    }
    if (nameSearchPattern.test(query)) {
      const { matches, score } = trigramSearch(query);
      const name = Prisma.sql`sidebar_search_text(${profileSearchName})`;
      candidates.push(Prisma.sql`
        SELECT p."userId" AS id, ${score(name)} AS rank
        FROM "Profile" p
        WHERE ${matches(name)}
      `);
    }
    if (!candidates.length) return Promise.resolve([]);

    return withTrigramSearch(this.prisma, (tx) => tx.$queryRaw<ContactSearchResult[]>`
      WITH candidates AS (${Prisma.join(candidates, ' UNION ALL ')}),
        ranked AS (SELECT id, max(rank) AS rank FROM candidates GROUP BY id)
      SELECT u.id, u.username,
        CASE WHEN p.id IS NOT NULL THEN json_build_object(
          'id', p.id, 'firstname', p.firstname, 'lastname', p.lastname, 'avatarId', p."avatarId"
        ) END AS profile
      FROM ranked
      JOIN "User" u ON u.id = ranked.id
      LEFT JOIN "Profile" p ON p."userId" = u.id
      WHERE u.id <> ${currentUserId} AND u."deletedAt" IS NULL AND u."disabledAt" IS NULL
      ORDER BY ranked.rank DESC, u."createdAt" DESC, u.id DESC
      LIMIT 30
    `);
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
