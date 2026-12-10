import { ApiTags } from '@nestjs/swagger';
import {
  DocumentBearerAuth,
  DocumentEndpoint,
} from '../../../../documentation/http';
import { envelope, ref } from '../../../../documentation/schemas';
import { Body, Controller, HttpStatus, Put, UseGuards } from '@nestjs/common';
import { routesV1 } from 'src/config/app.routes';
import { JwtGuard } from 'src/libs/guard';
import { UpdateProfileService } from './update-profile.service';
import { User } from '@prisma/client';
import { GetUser } from 'src/libs/decorators';
import { Throttle } from '@nestjs/throttler';
import { CompleteProfileDto } from './complete-profile.dto';
import { UpdateUserRequestDto } from './update-profile.request.dto';

@ApiTags('Users')
@DocumentBearerAuth()
@Controller(routesV1.version)
export class UpdateProfileHttpController {
  constructor(private updateProfile: UpdateProfileService) {}

  @UseGuards(JwtGuard)
  @Put(routesV1.user.completeProfile)
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @DocumentEndpoint('Save the signed-in user’s required profile and optional details', 200,
    envelope(ref('CurrentUser'), 200), [400, 409], { noStore: true })
  async complete(@Body() body: CompleteProfileDto, @GetUser() user: User) {
    return this.updateProfile.complete(body, user.id);
  }

  @UseGuards(JwtGuard)
  @Put(routesV1.user.updateProfile)
  @DocumentEndpoint(
    'Update the signed-in profile. Setting showLastSeen to false hides online status and last seen in both directions.',
    200,
    envelope(ref('Profile'), 200, 'status'),
    [400],
  )
  async update(@Body() body: UpdateUserRequestDto, @GetUser() user: User) {
    const result = await this.updateProfile.execute(body, user);

    return result;
  }
}
