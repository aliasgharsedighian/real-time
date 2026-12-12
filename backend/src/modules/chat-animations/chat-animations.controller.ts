import {
  Controller, Delete, Get, HttpCode, Param, ParseEnumPipe, ParseIntPipe, ParseUUIDPipe,
  Post, Put, Res, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ChatAnimationKind } from '@prisma/client';
import type { Response } from 'express';
import { DocumentBearerAuth, DocumentEndpoint, DocumentUpload } from '../../documentation/http';
import { array, integer, ref, uuid } from '../../documentation/schemas';
import { GetUser } from '../../libs/decorators';
import { JwtGuard } from '../../libs/guard';
import { maxAnimationBytes } from './animation-upload';
import { ChatAnimationsService } from './chat-animations.service';

@ApiTags('Chat animations')
@DocumentBearerAuth()
@UseGuards(JwtGuard)
@Controller('api/v1/realtime/animations')
export class ChatAnimationsController {
  constructor(private readonly animations: ChatAnimationsService) {}

  @Get()
  @DocumentEndpoint('List the caller’s saved stickers and GIFs', 200, array(ref('ChatAnimation')), [], { noStore: true })
  list(@GetUser() user: { id: number }) {
    return this.animations.list(user.id);
  }

  @Get('catalog')
  @DocumentEndpoint('List published stickers and GIFs visible in the caller’s picker', 200, array(ref('ChatAnimation')), [], { noStore: true })
  catalog(@GetUser() user: { id: number }) {
    return this.animations.listPublished(user.id);
  }

  @Delete('catalog/:id')
  @HttpCode(204)
  @ApiParam({ name: 'id', schema: uuid })
  @DocumentEndpoint('Hide a catalog animation from the caller’s picker', 204, undefined, [400, 404], { noStore: true })
  async hidePublished(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: { id: number }) {
    await this.animations.hidePublished(user.id, id);
  }

  @Post('upload/:kind')
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxAnimationBytes + 1, files: 1, fields: 0, parts: 2 } }))
  @DocumentEndpoint('Upload a sticker or GIF for sending', 201, ref('ChatAnimation'), [400, 413, 429, 503], { noStore: true })
  @DocumentUpload()
  @ApiParam({ name: 'kind', enum: ChatAnimationKind })
  upload(
    @Param('kind', new ParseEnumPipe(ChatAnimationKind)) kind: ChatAnimationKind,
    @GetUser() user: { id: number },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.animations.upload(user.id, kind, file);
  }

  @Put('messages/:messageId')
  @ApiParam({ name: 'messageId', schema: integer })
  @DocumentEndpoint('Save a visible custom animation and restore it if hidden from the picker', 200, ref('ChatAnimation'), [404, 413], { noStore: true })
  save(
    @Param('messageId', ParseIntPipe) messageId: number,
    @GetUser() user: { id: number },
  ) {
    return this.animations.save(user.id, messageId);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiParam({ name: 'id', schema: uuid })
  @DocumentEndpoint('Remove this animation from the caller’s library', 204, undefined, [], { noStore: true })
  async remove(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: { id: number }) {
    await this.animations.remove(user.id, id);
  }

  @Get(':id/content')
  @Throttle({ default: { limit: 300, ttl: 120_000 } })
  @ApiParam({ name: 'id', schema: uuid })
  @DocumentEndpoint('Read a published, owned, saved or visible custom animation', 200, undefined, [404, 429], { noStore: true })
  @ApiResponse({
    status: 200,
    description: 'Animation bytes',
    content: Object.fromEntries(['application/x-tgsticker', 'image/webp', 'video/mp4'].map((mime) => [
      mime, { schema: { type: 'string', format: 'binary' } },
    ])),
  })
  async content(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: { id: number },
    @Res() response: Response,
  ) {
    const asset = await this.animations.content(id, user.id);
    response.set({
      'Content-Type': asset.mimeType,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    }).send(Buffer.from(asset.data));
  }
}
