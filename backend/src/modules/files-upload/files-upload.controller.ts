import { ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  DocumentBearerAuth,
  DocumentEndpoint,
  DocumentUpload,
} from '../../documentation/http';
import { array, integer, object, ref, text, uuid } from '../../documentation/schemas';
import {
  Controller,
  Delete,
  Get,
  Injectable,
  PayloadTooLargeException,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { mkdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { defer } from 'rxjs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Response } from 'express';
import { JwtGuard } from '../../libs/guard';
import { GetUser } from '../../libs/decorators';
import { FilesUploadService } from './files-upload.service';
import { uploadPolicy, uploadRoot } from './upload.policy';

const storage = diskStorage({
  destination: (_req, _file, cb) => {
    const dir = join(uploadRoot(), 'tmp');
    mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, _file, cb) => cb(null, randomUUID()),
});

@Injectable()
export class QuotaUploadInterceptor implements NestInterceptor {
  constructor(private readonly files: FilesUploadService) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<{
      user: { id: number }; file?: Express.Multer.File;
    }>();
    const { user } = request;
    const remaining = await this.files.remainingUploadBytes(user.id);
    if (!remaining) throw new PayloadTooLargeException('Your account storage limit has been reached.');
    const Multipart = FileInterceptor('file', {
      storage,
      // Some multipart parsers stop at equality. Verify the final size below.
      limits: { fileSize: remaining + 1, files: 1, fields: 0, parts: 2 },
    });
    try {
      return await new Multipart({}).intercept(context, {
        handle: () => {
          const file = request.file;
          if (!file || file.size <= remaining) return next.handle();
          return defer(async () => {
            await rm(file.path, { force: true });
            throw new PayloadTooLargeException('This file exceeds your remaining account storage.');
          });
        },
      });
    } catch (error) {
      if (error instanceof PayloadTooLargeException)
        throw new PayloadTooLargeException('This file exceeds your remaining account storage.');
      throw error;
    }
  }
}

@ApiTags('Files')
@DocumentBearerAuth()
@Controller('api/v1/files')
@UseGuards(JwtGuard)
export class FilesUploadController {
  constructor(private readonly files: FilesUploadService) {}
  @Get('policy')
  @DocumentEndpoint(
    'Get supported upload formats',
    200,
    ref('UploadPolicy'),
  )
  policy() {
    return uploadPolicy;
  }

  @Get('usage')
  @DocumentEndpoint('Get your own stored bytes and remaining quota by media kind, excluding expired files', 200, object({
    plan: { ...object({ id: integer, name: text }), nullable: true },
    storageBytes: text, usedBytes: text, remainingBytes: text,
    categories: array(object({ kind: text, bytes: text, count: integer })),
  }), [], { noStore: true })
  usage(@GetUser() user: { id: number }) {
    return this.files.usage(user.id);
  }

  @Get('storage-plans')
  @DocumentEndpoint('List enabled storage subscription plans', 200, array(object({
    id: integer, name: text, months: integer, storageBytes: text,
    contactLimit: { ...integer, nullable: true },
  })), [], { noStore: true })
  plans() {
    return this.files.plans();
  }

  @Post('avatar')
  @UseInterceptors(QuotaUploadInterceptor)
  @DocumentEndpoint(
    'Add a profile photo and make it the current avatar within the account storage quota',
    201,
    ref('Profile'),
    [400, 413, 503],
    { noStore: true },
  )
  @DocumentUpload()
  avatar(
    @UploadedFile() file: Express.Multer.File,
    @GetUser() user: { id: number },
  ) {
    return this.files.upload(file, user.id);
  }
  @Get('profile-photos/:userId')
  @ApiParam({ name: 'userId', schema: integer })
  @DocumentEndpoint(
    'List an active user’s profile photos, newest first',
    200,
    array(ref('Attachment')),
    [400],
    { noStore: true },
  )
  profilePhotos(@Param('userId', ParseIntPipe) userId: number) {
    return this.files.profilePhotos(userId);
  }

  @Delete('avatar/:photoId')
  @ApiParam({ name: 'photoId', schema: uuid })
  @DocumentEndpoint(
    'Delete an owned profile photo and promote the newest remaining photo if needed',
    200,
    ref('Profile'),
    [400, 404],
    { noStore: true },
  )
  removeProfilePhoto(
    @Param('photoId', ParseUUIDPipe) photoId: string,
    @GetUser() user: { id: number },
  ) {
    return this.files.removeAvatar(user.id, photoId);
  }

  @Delete('avatar')
  @DocumentEndpoint(
    'Delete the current profile photo and promote the newest remaining photo',
    200,
    ref('Profile'),
    [404],
    { noStore: true },
  )
  removeAvatar(@GetUser() user: { id: number }) {
    return this.files.removeAvatar(user.id);
  }

  @Post('groups/:chatId/avatar')
  @UseInterceptors(QuotaUploadInterceptor)
  @DocumentEndpoint(
    'Upload a group or channel avatar within the owner storage quota and publish a photo activity message',
    201,
    ref('Chat'),
    [400, 403, 413, 503],
  )
  @DocumentUpload()
  @ApiParam({ name: 'chatId', schema: integer })
  groupAvatar(
    @Param('chatId', ParseIntPipe) chatId: number,
    @UploadedFile() file: Express.Multer.File,
    @GetUser() user: { id: number },
  ) {
    return this.files.upload(file, user.id, chatId, true);
  }
  @Delete('groups/:chatId/avatar')
  @DocumentEndpoint(
    'Remove a group or channel avatar as owner and publish activity if a photo was set',
    200,
    ref('Chat'),
    [400, 403],
  )
  @ApiParam({ name: 'chatId', schema: integer })
  removeGroupAvatar(
    @Param('chatId', ParseIntPipe) chatId: number,
    @GetUser() user: { id: number },
  ) {
    return this.files.removeGroupAvatar(chatId, user.id);
  }

  @Post('chats/:chatId')
  @UseInterceptors(QuotaUploadInterceptor)
  @DocumentEndpoint(
    'Upload a draft attachment in a writable conversation within the account storage quota',
    201,
    ref('Attachment'),
    [400, 403, 413, 503],
  )
  @DocumentUpload()
  @ApiParam({ name: 'chatId', schema: integer })
  chat(
    @Param('chatId', ParseIntPipe) chatId: number,
    @UploadedFile() file: Express.Multer.File,
    @GetUser() user: { id: number },
  ) {
    return this.files.upload(file, user.id, chatId);
  }
  @Post('chats/:chatId/music')
  @UseInterceptors(QuotaUploadInterceptor)
  @DocumentEndpoint(
    'Upload draft music in a writable conversation within the account storage quota',
    201,
    ref('Attachment'),
    [400, 403, 413, 503],
  )
  @DocumentUpload()
  @ApiParam({ name: 'chatId', schema: integer })
  music(
    @Param('chatId', ParseIntPipe) chatId: number,
    @UploadedFile() file: Express.Multer.File,
    @GetUser() user: { id: number },
  ) {
    return this.files.upload(file, user.id, chatId, false, true);
  }
  @Post('chats/:chatId/document')
  @UseInterceptors(QuotaUploadInterceptor)
  @DocumentEndpoint(
    'Upload a draft document in a writable conversation within the account storage quota',
    201,
    ref('Attachment'),
    [400, 403, 413],
  )
  @DocumentUpload()
  @ApiParam({ name: 'chatId', schema: integer })
  document(
    @Param('chatId', ParseIntPipe) chatId: number,
    @UploadedFile() file: Express.Multer.File,
    @GetUser() user: { id: number },
  ) {
    return this.files.uploadDocument(file, user.id, chatId);
  }

  @Delete(':id')
  @DocumentEndpoint(
    'Delete an unused draft attachment',
    200,
    undefined,
    [400, 404],
  )
  @ApiParam({ name: 'id', schema: uuid })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: { id: number },
  ) {
    return this.files.removeDraft(id, user.id);
  }

  @Get(':id/content')
  @ApiResponse({
    status: 200,
    description:
      'File bytes. Documents use application/octet-stream and attachment disposition with the original filename.',
    content: {
      'image/*': { schema: { type: 'string', format: 'binary' } },
      'video/*': { schema: { type: 'string', format: 'binary' } },
      'application/octet-stream': {
        schema: { type: 'string', format: 'binary' },
      },
      'audio/*': { schema: { type: 'string', format: 'binary' } },
    },
  })
  @DocumentEndpoint(
    'Download a visible attachment, profile photo of an active user or authorized group avatar. An expired file returns 410.',
    200,
    undefined,
    [400, 403, 404, 410],
  )
  @ApiParam({ name: 'id', schema: uuid })
  async content(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: { id: number },
    @Res() response: Response,
  ) {
    const file = await this.files.readable(id, user.id);
    response.set({
      'Content-Type': file.mimeType,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
    });
    if (file.downloadName) {
      response.attachment(file.downloadName);
      response.type('application/octet-stream');
    }
    response.sendFile(file.path, (error) => {
      if (error && !response.headersSent) response.status(404).end();
    });
  }
}
