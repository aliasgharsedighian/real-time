import {
  Controller, Delete, Get, HttpCode, Param, ParseEnumPipe, ParseUUIDPipe,
  PayloadTooLargeException, Post, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiParam, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ChatAnimationKind } from '@prisma/client';
import { DocumentEndpoint, DocumentUpload } from '../../documentation/http';
import { array, ref, uuid } from '../../documentation/schemas';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { maxAnimationBytes, prepareAnimation } from '../chat-animations/animation-upload';
import { catalogOrder, publishedAnimations } from '../chat-animations/chat-animations.service';
import { Staff, StaffOnly, type StaffIdentity } from './admin-access';
import { audit } from './admin-write';

const kinds = { sticker: 'sticker', gif: 'gif' } as const;
const catalogLimit = 200;
const item = { id: true, kind: true, catalogName: true, createdAt: true } as const;

@ApiTags('Admin animations')
@Controller('api/v1/admin/animations')
export class AdminAnimationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @StaffOnly('animations.manage')
  @DocumentEndpoint('List published stickers and GIFs for staff', 200, array(ref('AdminChatAnimation')), [403], { noStore: true })
  list() {
    return this.prisma.chatAnimation.findMany({
      where: publishedAnimations,
      orderBy: [...catalogOrder],
      select: item,
    });
  }

  @Post('upload/:kind')
  @StaffOnly('animations.manage')
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxAnimationBytes + 1, files: 1, fields: 0, parts: 2 } }))
  @ApiParam({ name: 'kind', enum: Object.values(kinds) })
  @DocumentUpload()
  @DocumentEndpoint('Publish a sticker or GIF to all app accounts', 201, ref('AdminChatAnimation'), [400, 403, 413, 429, 503], { noStore: true })
  async publish(
    @Param('kind', new ParseEnumPipe(kinds)) kind: keyof typeof kinds,
    @Staff() staff: StaffIdentity,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const type = kind === 'sticker' ? ChatAnimationKind.STICKER : ChatAnimationKind.GIF;
    const { data, mimeType } = await prepareAnimation(file, type);
    const originalName = file?.originalname ?? '';
    // Multipart filenames from browsers arrive as UTF-8 bytes decoded as Latin-1.
    const decodedName = Buffer.from(originalName, 'latin1').toString('utf8');
    const name = decodedName.includes('�') ? originalName : decodedName;
    const catalogName = name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 160) || kind;
    return this.prisma.$transaction(async (tx) => {
      // Serialize publications so concurrent uploads cannot exceed the catalog limit.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(711697413)`;
      if (await tx.chatAnimation.count({ where: publishedAnimations }) >= catalogLimit)
        throw new PayloadTooLargeException('The public animation catalog is full.');
      const animation = await tx.chatAnimation.create({
        data: { kind: type, catalogName, mimeType, published: true, byteSize: data.length, data: Uint8Array.from(data) },
        select: item,
      });
      await audit(tx, staff.id, 'animation.publish', `animation:${animation.id}`, { kind: type });
      return animation;
    });
  }

  @Delete(':id')
  @StaffOnly('animations.manage')
  @HttpCode(204)
  @ApiParam({ name: 'id', schema: uuid })
  @DocumentEndpoint('Remove an animation from the public catalog', 204, undefined, [400, 403], { noStore: true })
  async unpublish(@Param('id', ParseUUIDPipe) id: string, @Staff() staff: StaffIdentity) {
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.chatAnimation.updateMany({
        where: { id, ...publishedAnimations },
        data: { published: false },
      });
      if (result.count) await audit(tx, staff.id, 'animation.unpublish', `animation:${id}`);
    });
  }
}
