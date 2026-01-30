import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { GreeterModule } from './greeter/greeter.module';
import { LcuModule } from './lcu/lcu.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    GreeterModule,
    LcuModule,
  ],
})
export class AppModule {}
