import { ApiParam, ApiTags } from '@nestjs/swagger';
import {
  DocumentBearerAuth,
  DocumentEndpoint,
} from '../../../../documentation/http';
import {
  array,
  envelope,
  integer,
  ref,
  userNotFound,
} from '../../../../documentation/schemas';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { User } from '@prisma/client';
import { Throttle } from '@nestjs/throttler';
import { GetUserParamsDto } from '../../dtos/get-user.request.dto';
import { routesV1 } from 'src/config/app.routes';
import { GetUser } from 'src/libs/decorators';
import { JwtGuard } from 'src/libs/guard';
import { FindUserService } from './find-user.service';
import { FindUserRequestDto } from './findUser.request.dto';

@ApiTags('Users')
@DocumentBearerAuth()
@Controller(routesV1.version)
@UseGuards(JwtGuard)
export class FindUserHttpController {
  constructor(private userService: FindUserService) {}

  @Get(routesV1.auth.userInfo)
  @DocumentEndpoint(
    'Get the signed-in user',
    200,
    envelope(ref('CurrentUser'), 202),
    [],
    { noStore: true },
  )
  async findUser(@GetUser() user: User) {
    const result = await this.userService.execute(user.id);

    return result;
  }

  @HttpCode(HttpStatus.OK)
  @Post(routesV1.search.searchContact)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @DocumentEndpoint(
    'Search up to 30 active users by approximate first, last or full name, or a literal username fragment. Prefix with @ to search usernames only',
    200,
    envelope(array(ref('ContactSearchResult')), 200),
    [400, 503],
    { noStore: true },
  )
  async searchContacts(
    @Body() body: FindUserRequestDto,
    @GetUser() user: User,
  ) {
    const result = await this.userService.searchContacts(
      body.search,
      user.id,
    );

    return result;
  }

  @Get(routesV1.user.findUserById)
  @DocumentEndpoint('Get a user by ID. Phone and address require a shared conversation or self lookup', 200, {
    oneOf: [envelope(ref('UserWithPresenceSetting'), 200), userNotFound],
  }, [400], { noStore: true })
  @ApiParam({ name: 'id', schema: integer })
  async findUserById(@Param() params: GetUserParamsDto, @GetUser() viewer: User) {
    const result = await this.userService.findUserById(params.id, viewer.id);

    return result;
  }
}
