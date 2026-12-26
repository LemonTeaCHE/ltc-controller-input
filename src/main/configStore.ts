import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import { DEFAULT_APP_CONFIG, DEFAULT_IME_KEYS } from '../shared/imePresets';
import { AppConfig } from '../shared/types';

export class ConfigStore {
  private filePath: string;
  private config: AppConfig;

  constructor(customDir?: string) {
    const dir = customDir ?? app.getPath('userData');
    this.filePath = path.join(dir, 'ltc-controller-input.config.json');
    this.config = this.load();
  }

  private load(): AppConfig {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<AppConfig> & { followCaret?: unknown };
        const { followCaret: _removedFollowCaret, ...cleanParsed } = parsed;
        return {
          ...DEFAULT_APP_CONFIG,
          ...cleanParsed,
          bindings: {
            ...DEFAULT_APP_CONFIG.bindings,
            ...(parsed.bindings ?? {}),
          },
          imeKeys: {
            ...DEFAULT_IME_KEYS,
            ...(parsed.imeKeys ?? {}),
          },
          activationCombos:
            Array.isArray(parsed.activationCombos) && parsed.activationCombos.length > 0
              ? parsed.activationCombos.map((c) => ({
                  ...c,
                  holdMs: c.holdMs === 280 ? 60 : c.holdMs,
                }))
              : DEFAULT_APP_CONFIG.activationCombos,
          customSchemes: Array.isArray(parsed.customSchemes) ? parsed.customSchemes : [],
        };
      }
    } catch (err) {
      console.warn('[ConfigStore] Failed to load config, falling back to defaults:', err);
    }
    return { ...DEFAULT_APP_CONFIG };
  }

  public get(): AppConfig {
    return this.config;
  }

  public update(patch: Partial<AppConfig>): AppConfig {
    this.config = {
      ...this.config,
      ...patch,
      bindings: patch.bindings
        ? { ...this.config.bindings, ...patch.bindings }
        : this.config.bindings,
      imeKeys: patch.imeKeys
        ? { ...this.config.imeKeys, ...patch.imeKeys }
        : this.config.imeKeys,
    };
    this.save();
    return this.config;
  }

  public reset(): AppConfig {
    this.config = { ...DEFAULT_APP_CONFIG };
    this.save();
    return this.config;
  }

  private save(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.filePath, JSON.stringify(this.config, null, 2), 'utf-8');
    } catch (err) {
      console.error('[ConfigStore] Failed to save config:', err);
    }
  }
}
