import { Controller, Get, Delete, Param } from '@nestjs/common'
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger'
import { UserService } from 'src/users/users.service'
import { Roles } from 'src/auth/dto/roles.decorators'

@ApiTags('Admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin')
export class AdminController {
  constructor(private userService: UserService) {}

  @Get('users')
  @ApiOperation({ summary: 'List all users - admin only' })
  finall() {
    return this.userService.findAll()
  }

  @Delete('users/:id')
  @ApiOperation({ summary: 'Delete a user - admin only' })
  remove(@Param('id') id: string) {
    return this.userService.delete(id)
  }
}
