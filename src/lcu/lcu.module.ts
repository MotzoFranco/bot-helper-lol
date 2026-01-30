import { Module } from '@nestjs/common';
import { LcuController } from './lcu.controller';
import { LcuService } from './lcu.service';

@Module({
  controllers: [LcuController],
  providers: [LcuService],
})
export class LcuModule {}
