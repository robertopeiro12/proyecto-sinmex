import { HttpException, UnauthorizedException } from '@nestjs/common';
import {
  LimiteIntentos,
  MAX_POR_CUENTA,
  MAX_POR_CUENTA_E_IP,
  MAX_POR_IP,
} from './limite-intentos';

const T0 = 1_000_000;
const mala = () => Promise.reject(new UnauthorizedException());
const buena = () => Promise.resolve('ok');

/** Codigo HTTP del intento (200 si entro). */
async function intentar(
  l: LimiteIntentos,
  verificar: () => Promise<unknown>,
  { actor = 'usuario', login = 'ana', ip = '1.1.1.1', t = T0 } = {},
): Promise<number> {
  try {
    await l.proteger(actor, login, ip, verificar, t);
    return 200;
  } catch (e) {
    return e instanceof HttpException ? e.getStatus() : 500;
  }
}

async function agotar(l: LimiteIntentos) {
  for (let i = 0; i < MAX_POR_CUENTA_E_IP; i++)
    expect(await intentar(l, mala)).toBe(401);
}

describe('LimiteIntentos', () => {
  it('rechaza con 429 al pasar el maximo, aunque la contrasena sea buena, y dice cuanto esperar', async () => {
    const l = new LimiteIntentos();
    await agotar(l);
    await expect(
      l.proteger('usuario', 'ana', '1.1.1.1', buena, T0 + 60_000),
    ).rejects.toThrow('Demasiados intentos. Espera 14 minutos.');
  });

  it('una rafaga en paralelo no pasa del maximo', async () => {
    const l = new LimiteIntentos();
    const codigos = await Promise.all(
      Array.from({ length: 50 }, () => intentar(l, mala)),
    );
    expect(codigos.filter((c) => c === 401)).toHaveLength(MAX_POR_CUENTA_E_IP);
  });

  it('pasada la ventana deja volver a intentar', async () => {
    const l = new LimiteIntentos();
    await agotar(l);
    expect(await intentar(l, buena, { t: T0 + 15 * 60_000 })).toBe(200);
  });

  it('los aciertos y las fallas del servidor no gastan intentos', async () => {
    const l = new LimiteIntentos();
    for (let i = 0; i < MAX_POR_IP + 50; i++) await intentar(l, buena);
    for (let i = 0; i < MAX_POR_IP + 50; i++)
      expect(
        await intentar(l, () => Promise.reject(new Error('sin base'))),
      ).toBe(500);
    expect(await intentar(l, buena)).toBe(200);
  });

  it('un acierto limpia los fallos de la cuenta', async () => {
    const l = new LimiteIntentos();
    for (let i = 0; i < MAX_POR_CUENTA_E_IP - 1; i++) await intentar(l, mala);
    expect(await intentar(l, buena)).toBe(200);
    expect(await intentar(l, mala)).toBe(401);
    expect(await intentar(l, buena)).toBe(200);
  });

  it('otra cuenta y el vendedor del mismo nombre no se bloquean; mayusculas y espacios no burlan el tope', async () => {
    const l = new LimiteIntentos();
    await agotar(l);
    expect(await intentar(l, buena, { login: 'beto' })).toBe(200);
    expect(await intentar(l, buena, { actor: 'vendedor' })).toBe(200);
    expect(await intentar(l, buena, { login: ' ANA ' })).toBe(429);
  });

  it('tambien frena a una conexion que prueba muchas cuentas y a una cuenta probada desde muchas', async () => {
    const porIp = new LimiteIntentos();
    for (let i = 0; i < MAX_POR_IP; i++)
      await intentar(porIp, mala, { login: `u${i}` });
    expect(await intentar(porIp, buena, { login: 'otra' })).toBe(429);

    const porCuenta = new LimiteIntentos();
    for (let i = 0; i < MAX_POR_CUENTA; i++)
      await intentar(porCuenta, mala, { ip: `10.0.0.${i}` });
    expect(await intentar(porCuenta, buena, { ip: '9.9.9.9' })).toBe(429);
  });
});
