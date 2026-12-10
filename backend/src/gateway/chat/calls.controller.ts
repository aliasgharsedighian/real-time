import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DocumentBearerAuth, DocumentEndpoint } from '../../documentation/http';
import { array, integer, object, text, uuid } from '../../documentation/schemas';
import { GetUser } from '../../libs/decorators';
import { JwtGuard } from '../../libs/guard';
import { CallsService } from './calls.service';

const date = { type: 'string', format: 'date-time' } as const;
const optionalDate = { ...date, nullable: true };
const optionalText = { ...text, nullable: true };

@ApiTags('Calls')
@DocumentBearerAuth()
@UseGuards(JwtGuard)
@Controller('api/v1/calls')
export class CallsController {
  constructor(private readonly calls: CallsService) {}

  @Get()
  @DocumentEndpoint('List up to 100 recent calls in your conversations', 200, array(object({
    id: uuid, chatId: integer, callerId: integer, calleeId: integer, mode: text, status: text,
    createdAt: date, answeredAt: optionalDate, connectedAt: optionalDate, endedAt: optionalDate,
    peer: { ...object({
      id: integer, username: optionalText, deletedAt: optionalDate,
      profile: { ...object({ firstname: optionalText, lastname: optionalText, avatarId: { ...uuid, nullable: true } }), nullable: true },
    }), nullable: true },
  })), [], { noStore: true })
  history(@GetUser() user: { id: number }) {
    return this.calls.history(user.id);
  }
}
