import { Test, TestingModule } from '@nestjs/testing';
import { GreeterController } from './greeter.controller';
import { GreeterService } from './greeter.service';

describe('GreeterController', () => {
  let greeterController: GreeterController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [GreeterController],
      providers: [GreeterService],
    }).compile();

    greeterController = app.get<GreeterController>(GreeterController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(greeterController.getHello()).toBe('Hello World!');
    });
  });
});
