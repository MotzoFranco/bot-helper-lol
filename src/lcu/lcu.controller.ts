import { Controller, Get } from '@nestjs/common';
import { LcuService } from './lcu.service';

@Controller('lcu')
export class LcuController {
  constructor(private readonly lcuService: LcuService) {}

  @Get('status')
  getStatus() {
    return this.lcuService.getStatus();
  }

  @Get('champ-select')
  getChampSelect() {
    return this.lcuService.requestJson('/lol-champ-select/v1/session');
  }

  @Get('champ-select/summary')
  getChampSelectSummary() {
    return this.lcuService.getChampSelectSummary();
  }

  @Get('gameflow-phase')
  getGameflowPhase() {
    return this.lcuService.requestJson('/lol-gameflow/v1/gameflow-phase');
  }

  @Get('current-summoner')
  getCurrentSummoner() {
    return this.lcuService.requestJson('/lol-summoner/v1/current-summoner');
  }
}
