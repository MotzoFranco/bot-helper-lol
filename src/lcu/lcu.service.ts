import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import chokidar, { FSWatcher } from 'chokidar';
import { existsSync, readFileSync } from 'fs';
import { request } from 'https';
import { LcuConnection } from './lcu.types';

@Injectable()
export class LcuService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LcuService.name);
  private readonly lockfilePath =
    process.env.LCU_LOCKFILE_PATH?.trim() ?? '';
  private readonly shouldLog =
    (process.env.LCU_LOG ?? 'false').toLowerCase() === 'true';
  private readonly pollMs = Number(process.env.LCU_POLL_MS ?? '2000');
  private readonly champPollMs = Number(process.env.LCU_CHAMP_POLL_MS ?? '2000');
  private readonly ddragonLocale = process.env.LCU_DDRAGON_LOCALE?.trim() || 'en_US';
  private readonly ddragonTtlMs = 6 * 60 * 60 * 1000;
  private watcher: FSWatcher | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private champTimer: NodeJS.Timeout | null = null;
  private currentConnection: LcuConnection | null = null;
  private lastUpdatedAt: string | null = null;
  private lastChampionId: number | null = null;
  private lastPhase: string | null = null;
  private championMap: Map<number, string> | null = null;
  private championMapFetchedAt: number | null = null;

  onModuleInit() {
    this.refreshConnection();

    if (!this.lockfilePath) {
      this.log('LCU_LOCKFILE_PATH no está configurado; watcher desactivado.');
      return;
    }

    this.watcher = chokidar.watch(this.lockfilePath, {
      ignoreInitial: true,
      awaitWriteFinish: {
        stabilityThreshold: 200,
        pollInterval: 50,
      },
    });

    this.watcher
      .on('add', () => this.refreshConnection())
      .on('change', () => this.refreshConnection())
      .on('unlink', () => this.clearConnection());

    const pollInterval =
      Number.isFinite(this.pollMs) && this.pollMs > 0 ? this.pollMs : 2000;
    this.pollTimer = setInterval(() => this.refreshConnection(), pollInterval);

    const champInterval =
      Number.isFinite(this.champPollMs) && this.champPollMs > 0
        ? this.champPollMs
        : 2000;
    this.champTimer = setInterval(
      () => this.checkChampSelectChanges(),
      champInterval,
    );
  }

  onModuleDestroy() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.champTimer) {
      clearInterval(this.champTimer);
      this.champTimer = null;
    }
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
  }

  getLockfileInfo(): LcuConnection | null {
    if (this.currentConnection) {
      return this.currentConnection;
    }
    if (!existsSync(this.lockfilePath)) {
      this.log(`Lockfile no encontrado en: ${this.lockfilePath}`);
      return null;
    }
    const raw = readFileSync(this.lockfilePath, 'utf8').trim();
    return this.parseLockfile(raw);
  }

  async requestJson<T = unknown>(
    path: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  ): Promise<T> {
    const info = this.getLockfileInfo();
    if (!info) {
      throw new Error('Lockfile no disponible. ¿Está abierto el cliente de LoL?');
    }

    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const auth = Buffer.from(`riot:${info.password}`).toString('base64');

    return new Promise<T>((resolve, reject) => {
      const req = request(
        {
          hostname: '127.0.0.1',
          port: info.port,
          path: normalizedPath,
          method,
          headers: {
            Authorization: `Basic ${auth}`,
            Accept: 'application/json',
          },
          rejectUnauthorized: false,
        },
        (res) => {
          let body = '';
          res.on('data', (chunk) => {
            body += chunk;
          });
          res.on('end', () => {
            if (!body) {
              resolve(undefined as T);
              return;
            }
            try {
              const json = JSON.parse(body) as T;
              if (res.statusCode && res.statusCode >= 400) {
                reject(
                  new Error(
                    `LCU error ${res.statusCode}: ${JSON.stringify(json)}`,
                  ),
                );
                return;
              }
              resolve(json);
            } catch (err) {
              reject(err);
            }
          });
        },
      );

      req.on('error', (err) => reject(err));
      req.end();
    });
  }

  getStatus() {
    if (!this.currentConnection) {
      return { running: false };
    }
    return {
      running: true,
      port: this.currentConnection.port,
      protocol: this.currentConnection.protocol,
      lastUpdatedAt: this.lastUpdatedAt,
    };
  }

  async getChampSelectSummary() {
    const session = await this.requestJson<Record<string, unknown>>(
      '/lol-champ-select/v1/session',
    );
    return this.buildChampSelectSummary(session);
  }

  private refreshConnection() {
    if (!this.lockfilePath) {
      return;
    }
    if (!existsSync(this.lockfilePath)) {
      this.clearConnection();
      return;
    }
    try {
      const raw = readFileSync(this.lockfilePath, 'utf8').trim();
      const parsed = this.parseLockfile(raw);
      if (parsed) {
        this.currentConnection = parsed;
        this.lastUpdatedAt = new Date().toISOString();
        this.log(`Lockfile leído. Puerto: ${parsed.port}`);
      }
    } catch (err) {
      this.log('No se pudo leer el lockfile.');
    }
  }

  private clearConnection() {
    this.currentConnection = null;
    this.lastUpdatedAt = new Date().toISOString();
    this.log('Lockfile eliminado o no disponible.');
    this.lastChampionId = null;
    this.lastPhase = null;
  }

  private async checkChampSelectChanges() {
    if (!this.currentConnection) {
      return;
    }
    try {
      const session = await this.requestJson<Record<string, unknown>>(
        '/lol-champ-select/v1/session',
      );
      const summary = await this.buildChampSelectSummary(session);
      if (!summary) {
        return;
      }
      const { championId, championName, phase } = summary;
      const championChanged =
        championId !== null && championId !== this.lastChampionId;
      const phaseChanged = phase && phase !== this.lastPhase;

      if (championChanged || phaseChanged) {
        this.lastChampionId = championId ?? null;
        this.lastPhase = phase ?? null;
        this.log(
          `Champ select: championId=${championId ?? 'null'}, name=${
            championName ?? 'unknown'
          }, phase=${
            phase ?? 'unknown'
          }`,
        );
      }
    } catch (err) {
      // De momento no manejamos errores aquí
    }
  }

  private async buildChampSelectSummary(
    session: Record<string, unknown> | null,
  ) {
    if (!session || typeof session !== 'object') {
      return null;
    }

    const localPlayerCellId = session['localPlayerCellId'] as number | undefined;
    const myTeam = (session['myTeam'] as Array<Record<string, unknown>>) ?? [];
    const timer = (session['timer'] as Record<string, unknown>) ?? {};

    const me = myTeam.find(
      (player) => player['cellId'] === localPlayerCellId,
    );
    const championId = (me?.['championId'] as number | undefined) ?? null;
    const championName =
      championId !== null ? await this.getChampionNameById(championId) : null;

    return {
      championId,
      championName,
      spell1Id: (me?.['spell1Id'] as number | undefined) ?? null,
      spell2Id: (me?.['spell2Id'] as number | undefined) ?? null,
      phase: (timer['phase'] as string | undefined) ?? null,
      queueId: (session['queueId'] as number | undefined) ?? null,
      team: (me?.['team'] as number | undefined) ?? null,
    };
  }

  private parseLockfile(raw: string): LcuConnection | null {
    const parts = raw.split(':');
    if (parts.length < 5) {
      this.log('Lockfile con formato inesperado.');
      return null;
    }
    const [name, pid, port, password, protocol] = parts;
    return {
      name,
      pid: Number(pid),
      port: Number(port),
      password,
      protocol,
    };
  }

  private log(message: string) {
    if (this.shouldLog) {
      this.logger.log(message);
    }
  }

  private async getChampionNameById(
    championId: number,
  ): Promise<string | null> {
    const map = await this.ensureChampionMap();
    if (!map) {
      return null;
    }
    return map.get(championId) ?? null;
  }

  private async ensureChampionMap(): Promise<Map<number, string> | null> {
    const now = Date.now();
    if (
      this.championMap &&
      this.championMapFetchedAt &&
      now - this.championMapFetchedAt < this.ddragonTtlMs
    ) {
      return this.championMap;
    }

    try {
      const versions = await this.fetchJson<string[]>(
        'https://ddragon.leagueoflegends.com/api/versions.json',
      );
      const latest = versions?.[0];
      if (!latest) {
        return null;
      }

      const url = `https://ddragon.leagueoflegends.com/cdn/${latest}/data/${this.ddragonLocale}/champion.json`;
      const payload = await this.fetchJson<Record<string, unknown>>(url);
      const data = (payload?.['data'] as Record<string, Record<string, unknown>>) ?? {};
      const map = new Map<number, string>();

      for (const key of Object.keys(data)) {
        const champ = data[key];
        const idStr = champ?.['key'] as string | undefined;
        const name = champ?.['name'] as string | undefined;
        const idNum = idStr ? Number(idStr) : NaN;
        if (Number.isFinite(idNum) && name) {
          map.set(idNum, name);
        }
      }

      this.championMap = map;
      this.championMapFetchedAt = now;
      this.log(`Data Dragon cargado: ${map.size} campeones (${latest}).`);
      return map;
    } catch (err) {
      this.log('No se pudo cargar Data Dragon.');
      return null;
    }
  }

  private async fetchJson<T>(url: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const target = new URL(url);
      const req = request(
        {
          hostname: target.hostname,
          path: `${target.pathname}${target.search}`,
          method: 'GET',
          headers: {
            Accept: 'application/json',
          },
        },
        (res) => {
          let body = '';
          res.on('data', (chunk) => {
            body += chunk;
          });
          res.on('end', () => {
            if (res.statusCode && res.statusCode >= 400) {
              reject(new Error(`HTTP ${res.statusCode} en ${url}`));
              return;
            }
            try {
              resolve(JSON.parse(body) as T);
            } catch (err) {
              reject(err);
            }
          });
        },
      );
      req.on('error', (err) => reject(err));
      req.end();
    });
  }
}
