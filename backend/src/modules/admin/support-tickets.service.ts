import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, SupportTopic } from '@prisma/client';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { MediaProcessorService } from '../files-upload/media-processor.service';
import type { TicketDto, TicketListDto, TicketStatus } from './admin.dto';
import { audit, literalSearch, pageWindow } from './admin-write';

const topicLabels: Record<SupportTopic, string> = {
  SITE_ISSUE: 'Site issue',
  BUG: 'Bug report',
  SUGGESTION: 'Suggestion',
  FEEDBACK: 'Feedback or complaint',
  USER_REPORT: 'Report a user',
};

const ticketFields = {
  id: true, userId: true, subject: true, topic: true, description: true,
  resolvedAt: true, inReview: true, createdAt: true,
} satisfies Prisma.SupportTicketSelect;

const messageFields = {
  id: true, description: true, fromStaff: true, initial: true, createdAt: true,
  image: { select: { width: true, height: true } },
} satisfies Prisma.SupportTicketMessageSelect;

type TicketViewer = { userId: number } | { staffId: number };

function owner(viewer: TicketViewer) {
  return 'userId' in viewer ? { userId: viewer.userId } : {};
}

function ticketStatus({ resolvedAt, inReview }: { resolvedAt: Date | null; inReview: boolean }): TicketStatus {
  return resolvedAt ? 'closed' : inReview ? 'review' : 'open';
}

function ticketView({ inReview, ...ticket }: Prisma.SupportTicketGetPayload<{ select: typeof ticketFields }>) {
  return { ...ticket, status: ticketStatus({ resolvedAt: ticket.resolvedAt, inReview }) };
}

@Injectable()
export class SupportTicketsService {
  constructor(
    private readonly db: PrismaService,
    private readonly media: MediaProcessorService,
  ) {}

  async list(query: TicketListDto, viewer: TicketViewer) {
    const search = literalSearch(query.search?.trim() ?? '');
    const status = query.status;
    const where: Prisma.SupportTicketWhereInput = {
      ...owner(viewer),
      ...(status === 'closed' || status === 'resolved' ? { resolvedAt: { not: null } }
        : status ? { resolvedAt: null, inReview: status === 'review' } : {}),
      ...(search && { subject: { contains: search, mode: 'insensitive' } }),
    };
    const [data, total] = await this.db.$transaction([
      this.db.supportTicket.findMany({
        where, ...pageWindow(query), select: ticketFields,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.db.supportTicket.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    return { data: data.map(ticketView), total };
  }

  async detail(id: number, viewer: TicketViewer) {
    const ticket = await this.db.supportTicket.findUnique({
      where: { id, ...owner(viewer) },
      select: {
        ...ticketFields,
        messages: { select: messageFields, orderBy: { id: 'asc' } },
      },
    });
    if (!ticket) throw new NotFoundException('Ticket unavailable.');
    const { messages, ...summary } = ticket;
    // Older versions stored the initial description on the ticket itself.
    const initial = messages.some((message) => message.initial) ? [] : [{
      id: null, fromStaff: false, description: ticket.description,
      image: null, createdAt: ticket.createdAt,
    }];
    return { ...ticketView(summary), messages: [...initial, ...messages.map(({ initial, ...message }) => message)] };
  }

  async create(userId: number, dto: TicketDto, file?: Express.Multer.File) {
    const description = dto.description.trim();
    const image = file ? await this.media.ticketImage(file.buffer) : undefined;
    return this.db.supportTicket.create({
      data: {
        userId, topic: dto.topic, subject: dto.topic ? topicLabels[dto.topic] : dto.subject!.trim(),
        description,
        messages: { create: { description, initial: true, image: image && { create: image } } },
      },
      select: { id: true },
    });
  }

  private async lockTicket(tx: Prisma.TransactionClient, id: number, viewer: TicketViewer) {
    // Close/reopen and new entries are serialized on the same row.
    await tx.$queryRaw`SELECT id FROM "SupportTicket" WHERE id = ${id} FOR UPDATE`;
    const ticket = await tx.supportTicket.findUnique({
      where: { id, ...owner(viewer) }, select: { resolvedAt: true, inReview: true },
    });
    if (!ticket) throw new NotFoundException('Ticket unavailable.');
    return ticket;
  }

  async addMessage(id: number, viewer: TicketViewer, text = '', file?: Express.Multer.File) {
    const description = text.trim();
    if (!description && !file) throw new BadRequestException('Write a message or attach an image.');
    const image = file ? await this.media.ticketImage(file.buffer) : undefined;
    return this.db.$transaction(async (tx) => {
      const ticket = await this.lockTicket(tx, id, viewer);
      if (ticket.resolvedAt) throw new ConflictException('This ticket is closed.');
      const fromStaff = 'staffId' in viewer;
      const message = await tx.supportTicketMessage.create({
        data: { ticketId: id, description, fromStaff, image: image && { create: image } },
        select: { id: true },
      });
      if (fromStaff) await audit(tx, viewer.staffId, 'ticket.replied', String(id));
      return message;
    });
  }

  async image(id: number, messageId: number, viewer: TicketViewer) {
    const image = await this.db.supportTicketImage.findFirst({
      where: { messageId, message: { ticketId: id, ticket: owner(viewer) } },
      select: { content: true },
    });
    if (!image) throw new NotFoundException('Ticket image unavailable.');
    return Buffer.from(image.content);
  }

  async updateStatus(id: number, status: TicketStatus, staffId: number) {
    await this.db.$transaction(async (tx) => {
      const previous = await this.lockTicket(tx, id, { staffId });
      if (ticketStatus(previous) === status) return;
      await tx.supportTicket.update({
        where: { id },
        data: { resolvedAt: status === 'closed' ? new Date() : null, inReview: status === 'review' },
      });
      await audit(tx, staffId, status === 'closed' ? 'ticket.resolved'
        : status === 'review' ? 'ticket.in_review' : 'ticket.reopened', String(id));
    });
  }
}
