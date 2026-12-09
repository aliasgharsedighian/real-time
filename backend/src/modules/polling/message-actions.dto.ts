import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { GetChatByIdParamsDto } from './polling.request.dto';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsEnum,
  IsUUID,
  IsString,
  Max,
  MaxLength,
  Matches,
  ValidateIf,
  Min,
} from 'class-validator';
export class MessageIdsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2147483647, { each: true })
  @ApiProperty({ type: [Number], minItems: 1, maxItems: 100 })
  messageIds: number[];
}
export class ForwardMessagesDto extends MessageIdsDto {
  @IsInt()
  @Min(1)
  @Max(2147483647)
  targetChatId: number;

  @ValidateIf((_body, value) => value !== undefined)
  @IsUUID()
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Forward only this image from the single supplied message, without the album caption.',
  })
  photoId?: string;
}
export class ChannelViewSyncDto {
  @IsArray()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2147483647, { each: true })
  @ApiProperty({ type: [Number], maxItems: 100, description: 'Visible message IDs whose counts should be refreshed.' })
  messageIds: number[];

  @IsArray()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2147483647, { each: true })
  @ApiProperty({ type: [Number], maxItems: 100, description: 'Message IDs newly seen by this account.' })
  seenMessageIds: number[];
}
export class EditMessageDto {
  @IsInt()
  @Min(1)
  @Max(2147483647)
  messageId: number;
  @IsString()
  @MaxLength(10000)
  content: string;
}
export class MuteChatDto {
  @IsBoolean()
  muted: boolean;
}

export class PinChatDto {
  @ApiProperty({ description: 'Whether this conversation is pinned in your chat list' })
  @IsBoolean()
  pinned: boolean;
}

export class SyncMessagesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2147483647, { each: true })
  messageIds: number[];
}

export class MessageReadersParamsDto extends GetChatByIdParamsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  messageId: number;
}

export class ReadReactionsDto {
  @IsInt()
  @Min(0)
  @Max(2147483647)
  reactionVersion: number;
}

export class SetReactionDto {
  @ApiProperty({ type: String, nullable: true, example: '👍' })
  @ValidateIf((_body, value) => value !== null)
  @IsString()
  @MaxLength(32)
  @Matches(
    /^\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*$/u,
  )
  emoji: string | null;
}

export enum DeletionScope {
  Me = 'me',
  Everyone = 'everyone',
}

export class DeleteChatDto {
  @ApiProperty({
    enum: DeletionScope,
    description:
      'Hide for the authenticated account, or permanently delete for every participant.',
  })
  @IsEnum(DeletionScope)
  scope: DeletionScope;
}

export class DeleteMessagesDto extends MessageIdsDto {
  @ApiProperty({ enum: DeletionScope })
  @IsEnum(DeletionScope)
  scope: DeletionScope;
}
