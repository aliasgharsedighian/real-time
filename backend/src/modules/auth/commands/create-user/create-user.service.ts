import { OperationalLogs } from '../../../../libs/operational-logs/operational-logs.service';
import { ConflictException, Injectable } from '@nestjs/common';
import * as argon from 'argon2';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import { AuthTokenService } from '../../token.service';
import { PrismaService } from 'src/libs/db/prisma/prisma.service';
import { SignUpRequestDto } from './create-user.request.dto';

@Injectable()
export class CreateUserService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokenService: AuthTokenService,
    private readonly logs: OperationalLogs,
  ) {}

  async execute(body: SignUpRequestDto, userAgent?: string) {
    const password = await argon.hash(body.password);
    try {
      const { id, session } = await this.prisma.$transaction(async (tx) => {
        const { id } = await tx.user.create({
          data: {
            email: body.email,
            password,
            role: 'USER',
            profile: { create: { firstname: '', lastname: '' } },
          },
          select: { id: true },
        });
        const session = await this.tokenService.signToken(id, { tx, userAgent });
        return { id, session };
      });
      this.logs.record('info', 'auth.signed_up', 'auth', { actorId: id });
      return session;
    } catch (error) {
      if (
        error instanceof PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new ConflictException('This email is already taken.');
      throw error;
    }
  }
}
