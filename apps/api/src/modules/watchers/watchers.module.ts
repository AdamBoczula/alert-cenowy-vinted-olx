import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { WatchersController } from './watchers.controller';
import { WatchersService } from './watchers.service';

@Module({
  imports: [AuthModule],
  controllers: [WatchersController],
  providers: [WatchersService],
})
export class WatchersModule {}
