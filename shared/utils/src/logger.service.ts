import { Injectable, LoggerService as NestLoggerService } from '@nestjs/common';

@Injectable()
export class CustomLogger implements NestLoggerService {
  private context?: string;

  setContext(context: string) {
    this.context = context;
  }

  log(message: string, userId?: string) {
    const prefix = userId ? `[userId=${userId}] ` : '[userId=anonymous] ';
    console.log(`${prefix}${this.context ? `[${this.context}] ` : ''}${message}`);
  }

  error(message: string, trace?: string, userId?: string) {
    const prefix = userId ? `[userId=${userId}] ` : '[userId=anonymous] ';
    console.error(`${prefix}${this.context ? `[${this.context}] ` : ''}${message}`);
    if (trace) {
      console.error(trace);
    }
  }

  warn(message: string, userId?: string) {
    const prefix = userId ? `[userId=${userId}] ` : '[userId=anonymous] ';
    console.warn(`${prefix}${this.context ? `[${this.context}] ` : ''}${message}`);
  }

  debug(message: string, userId?: string) {
    const prefix = userId ? `[userId=${userId}] ` : '[userId=anonymous] ';
    console.debug(`${prefix}${this.context ? `[${this.context}] ` : ''}${message}`);
  }

  verbose(message: string, userId?: string) {
    const prefix = userId ? `[userId=${userId}] ` : '[userId=anonymous] ';
    console.log(`${prefix}${this.context ? `[${this.context}] ` : ''}${message}`);
  }
}
