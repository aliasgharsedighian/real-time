import { Controller, GoneException, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { routesV1 } from 'src/config/app.routes';
import { DocumentEndpoint } from '../../../documentation/http';
import { ref } from '../../../documentation/schemas';

@ApiTags('Auth')
@Controller(routesV1.version)
export class OtpController {
  @Post(routesV1.auth.requestOtp)
  @DocumentEndpoint('Phone sign-in is unavailable', 410, ref('ErrorResponse'))
  request(): never {
    throw new GoneException('Phone sign-in is unavailable.');
  }
  @Post(routesV1.auth.verifyOtp)
  @DocumentEndpoint('Phone sign-in is unavailable', 410, ref('ErrorResponse'))
  verify(): never {
    throw new GoneException('Phone sign-in is unavailable.');
  }
}
