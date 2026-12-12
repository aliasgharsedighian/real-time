import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DocumentEndpoint } from './documentation/http';
import { object } from './documentation/schemas';

@ApiTags('Health')
@Controller('api/v1/health')
export class HealthController {
  @Get()
  @DocumentEndpoint('Check HTTP API availability', 200, object({
    status: { type: 'string', enum: ['ok'], example: 'ok' },
  }), [], { noStore: true })
  check() {
    return { status: 'ok' };
  }
}
