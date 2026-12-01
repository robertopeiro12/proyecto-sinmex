import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { OPCIONES_NEST, configurarApp } from './configurar-app';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule,
    OPCIONES_NEST,
  );
  const config = app.get(ConfigService);

  // Cuantos proxys hay delante (en el hosting, 1). Sin esto req.ip seria la del
  // proxy y el freno de intentos (LimiteIntentos) contaria a todos juntos. 0 =
  // no creerle a X-Forwarded-For, que cualquiera puede inventar.
  app.set('trust proxy', config.get<number>('PROXIES_DE_CONFIANZA', 0));
  // Un redespliegue avisa con SIGTERM: termina lo que esta en curso y suelta el pool.
  app.enableShutdownHooks();

  configurarApp(app);
  app.enableCors({
    origin: config.get<string>('PORTAL_URL', 'http://localhost:3001'),
    credentials: true,
    // El navegador recuerda el preflight: si no, cada llamada cuesta dos viajes.
    maxAge: 7200,
  });

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
