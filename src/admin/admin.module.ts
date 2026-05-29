import { Module } from '@nestjs/common'
import { AdminController } from './admin.controller'
import { UserModule } from 'src/users/users.module'

@Module({
  imports: [UserModule],
  controllers: [AdminController]
})
export class AdminModule {}
