import {
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

/** Ventana en la que se cuentan los intentos fallidos. */
const VENTANA_MS = 15 * 60 * 1000;
/** Contra una misma cuenta desde una misma conexion. */
export const MAX_POR_CUENTA_E_IP = 10;
/** Desde una misma conexion, contra cualquier cuenta. La oficina comparte IP: por eso es holgado. */
export const MAX_POR_IP = 100;
/** Contra una misma cuenta desde muchas conexiones: holgado, para que nadie deje fuera a un usuario a proposito. */
export const MAX_POR_CUENTA = 100;
/** Tope de memoria: al pasarlo se tiran primero las llaves mas viejas. */
const MAX_LLAVES = 10_000;

interface Cuenta {
  intentos: number;
  venceEn: number;
}

/**
 * Freno a quien prueba contrasenas. Vive en memoria a proposito: hay un solo
 * proceso de backend y un reinicio solo regala unos intentos. Si algun dia hay
 * dos procesos, tiene que pasar a la base.
 */
@Injectable()
export class LimiteIntentos {
  private readonly cuentas = new Map<string, Cuenta>();

  /**
   * Verifica las credenciales contando el intento ANTES (argon2 tarda: contar
   * despues dejaria pasar una rafaga en paralelo). Lanza 429 si ya no quedan.
   * Solo una contrasena equivocada (401) gasta el intento: un acierto limpia la
   * cuenta y una falla del servidor no es culpa de quien escribe.
   */
  async proteger<T>(
    actor: 'usuario' | 'vendedor',
    login: string,
    ip: string,
    verificar: () => Promise<T>,
    ahora = Date.now(),
  ): Promise<T> {
    const cuenta = `${actor}:${login.trim().toLowerCase()}`;
    const propia = `ci:${cuenta}|${ip}`;
    const llaves: Array<[llave: string, maximo: number]> = [
      [propia, MAX_POR_CUENTA_E_IP],
      [`i:${ip}`, MAX_POR_IP],
      [`c:${cuenta}`, MAX_POR_CUENTA],
    ];

    let espera = 0;
    for (const [llave, maximo] of llaves) {
      const c = this.viva(llave, ahora);
      if (c && c.intentos >= maximo)
        espera = Math.max(espera, c.venceEn - ahora);
    }
    if (espera > 0) {
      const minutos = Math.ceil(espera / 60_000);
      throw new HttpException(
        `Demasiados intentos. Espera ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    for (const [llave] of llaves) this.sumar(llave, ahora);
    try {
      const resultado = await verificar();
      this.cuentas.delete(propia);
      for (const [llave] of llaves.slice(1)) this.restar(llave);
      return resultado;
    } catch (error) {
      if (!(error instanceof UnauthorizedException))
        for (const [llave] of llaves) this.restar(llave);
      throw error;
    }
  }

  private restar(llave: string): void {
    const c = this.cuentas.get(llave);
    if (c && c.intentos > 0) c.intentos -= 1;
  }

  private viva(llave: string, ahora: number): Cuenta | undefined {
    const c = this.cuentas.get(llave);
    if (c && c.venceEn <= ahora) {
      this.cuentas.delete(llave);
      return undefined;
    }
    return c;
  }

  private sumar(llave: string, ahora: number): void {
    const c = this.viva(llave, ahora);
    if (c) {
      c.intentos += 1;
      return;
    }
    if (this.cuentas.size >= MAX_LLAVES) {
      // Map conserva el orden de alta: la primera es la mas vieja.
      const primera = this.cuentas.keys().next();
      if (!primera.done) this.cuentas.delete(primera.value);
    }
    this.cuentas.set(llave, { intentos: 1, venceEn: ahora + VENTANA_MS });
  }
}
