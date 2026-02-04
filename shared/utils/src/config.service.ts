import { Injectable } from '@nestjs/common';

@Injectable()
export class ConfigService {
  private config: Record<string, any>;

  constructor() {
    this.config = {};
  }

  get(key: string): any {
    return this.config[key];
  }

  set(key: string, value: any): void {
    this.config[key] = value;
  }

  getOrThrow(key: string): any {
    const value = this.get(key);
    if (value === undefined) {
      throw new Error(`Configuration key "${key}" is missing`);
    }
    return value;
  }
}
