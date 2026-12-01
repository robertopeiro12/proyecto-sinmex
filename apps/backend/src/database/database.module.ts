import {
  Global,
  Inject,
  Logger,
  Module,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import { DB_CONNECTION, type Database } from './database.tokens';
import type { DB } from './schema';

/**
 * Cifrado hacia Postgres. En produccion siempre: la base esta en otra red. Con
 * DATABASE_CA (el certificado raiz que da Supabase, en PEM) ademas se comprueba
 * que quien contesta es la base; sin el, va cifrado pero sin comprobar.
 */
export function sslDePostgres(
  config: Pick<ConfigService, 'get'>,
): false | { ca?: string; rejectUnauthorized: boolean } {
  const ca = config.get<string>('DATABASE_CA');
  if (ca) return { ca: ca.replace(/\\n/g, '\n'), rejectUnauthorized: true };
  return config.get<string>('NODE_ENV') === 'production'
    ? { rejectUnauthorized: false }
    : false;
}

@Global()
@Module({
  providers: [
    {
      provide: DB_CONNECTION,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Database => {
        const connectionString = config.get<string>('DATABASE_URL');
        if (!connectionString) {
          throw new Error(
            'Falta DATABASE_URL: el backend no puede conectarse a Postgres.',
          );
        }
        const pool = new Pool({
          connectionString,
          ssl: sslDePostgres(config),
          max: Number(config.get('DB_POOL_MAX', 10)),
          // Sin limite, una base que no contesta deja cada peticion colgada.
          connectionTimeoutMillis: 10_000,
          idleTimeoutMillis: 30_000,
        });
        // Ninguna consulta razonable (reportes incluidos) tarda mas. Va como SET
        // y no en las opciones del Pool: el pooler de Supabase las ignora.
        pool.on('connect', (cliente) => {
          cliente
            .query("set statement_timeout = '30s'")
            .catch((error: Error) =>
              new Logger('Postgres').warn(
                `No se pudo fijar statement_timeout: ${error.message}`,
              ),
            );
        });
        // Una conexion ociosa que se corta (reinicio del pooler) emite 'error'
        // en el pool; sin quien lo escuche, Node tumba el proceso entero.
        pool.on('error', (error) =>
          new Logger('Postgres').warn(
            `Se perdio una conexion ociosa: ${error.message}`,
          ),
        );
        return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
      },
    },
  ],
  exports: [DB_CONNECTION],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(DB_CONNECTION) private readonly db: Database) {}

  /** Cierra el pool para que Jest no quede colgado al terminar la suite. */
  async onModuleDestroy(): Promise<void> {
    await this.db.destroy();
  }
}
