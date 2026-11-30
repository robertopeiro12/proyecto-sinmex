import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Transaction } from 'kysely';
import type { DB } from '../../database/schema';
import {
  esFechaReal,
  MENSAJE_FECHA_FUTURA,
  MENSAJE_FECHA_INVALIDA,
} from '../produccion/reglas-comunes';
import {
  normalizarSucursalPedida,
  resolverAlcance,
} from '../sucursales/alcance-sucursal';
import type {
  ConsultaProcesosVehiculoDto,
  ConsultaUltimoKmDto,
  CrearKilometrajeDto,
  CrearMantenimientoDto,
  EditarKilometrajeDto,
  EditarMantenimientoDto,
} from './dto/proceso-vehiculo.dto';
import {
  ProcesosVehiculosRepository,
  type FilaKilometraje,
  type FilaMantenimiento,
  type TablaVehiculo,
} from './procesos-vehiculos.repository';
import {
  mensajeKmMenor,
  validarKilometraje,
  validarMantenimiento,
  type KilometrajeLimpio,
  type MantenimientoLimpio,
  type UltimoKm,
} from './reglas-procesos-vehiculos';

export const MOTIVO_VEHICULO_AJENO =
  'El vehículo no existe, está desactivado o no es de esta sucursal.';
const MOTIVO_VENDEDOR_AJENO = 'El vendedor no existe o no es de esta sucursal.';
const MOTIVO_REGISTRO_INEXISTENTE = 'No existe ese registro.';

interface RegistroVehiculo {
  id: string;
  /** `AAAA-MM-DD`. */
  fecha: string;
  /** `HH:MM` de Tijuana de la captura. */
  hora: string;
  vehiculo: { id: string; nombre: string };
  /** Uno de los dos: vendedor o nombre escrito a mano. */
  vendedor: { id: string; nombre: string } | null;
  nombre: string | null;
  capturo: string;
}

export interface RegistroKilometraje extends RegistroVehiculo {
  kmInicial: number;
  kmFinal: number;
}

export interface RegistroMantenimiento extends RegistroVehiculo {
  comentario: string;
}

/** La lista del dia de una sucursal, con los nombres ya escritos (sugerencias). */
export interface RegistrosDelDia<T> {
  fecha: string;
  hoy: string;
  registros: T[];
  nombres: string[];
}

/** `GET /procesos/kilometraje/ultimo`. */
export interface RespuestaUltimoKm {
  ultimo: UltimoKm | null;
  /** Km del alta del vehiculo: referencia cuando no hay registros. */
  kmAlta: number | null;
}

type Fila = FilaKilometraje | FilaMantenimiento;

/**
 * Operacion -> Procesos -> Kilometraje y Mantenimiento de Vehiculos (pieza 2,
 * PR B). El permiso lo exige el controlador (uno por recurso). Alcance como
 * Procesos: un usuario atado solo registra en su sucursal (pedir otra = 403; un
 * registro o vehiculo de otra = 404 / 400); `todas` = 400.
 */
@Injectable()
export class ProcesosVehiculosService {
  constructor(private readonly repo: ProcesosVehiculosRepository) {}

  // --- Kilometraje -----------------------------------------------------------

  async listarKm(
    usuarioId: string,
    q: ConsultaProcesosVehiculoDto,
  ): Promise<RegistrosDelDia<RegistroKilometraje>> {
    const { hoy, sucursalId } = await this.dia(usuarioId, q);
    const [filas, nombres] = await Promise.all([
      this.repo.listarKm(sucursalId, q.fecha),
      this.repo.nombres(sucursalId),
    ]);
    return { fecha: q.fecha, hoy, registros: filas.map(aKm), nombres };
  }

  /** El ultimo km del vehiculo; lo pinta la captura bajo "Km inicial". */
  async ultimo(
    usuarioId: string,
    q: ConsultaUltimoKmDto,
  ): Promise<RespuestaUltimoKm> {
    const usuario = await this.usuario(usuarioId);
    const vehiculo = await this.repo.vehiculo(q.vehiculo.toLowerCase());
    if (
      !vehiculo ||
      (usuario.codigo !== null && usuario.codigo !== vehiculo.sucursalCodigo)
    )
      throw new NotFoundException('No existe ese vehículo.');
    if (!esFechaReal(q.fecha))
      throw this.error400(
        MENSAJE_FECHA_INVALIDA,
        await this.repo.hoyEnTijuana(),
      );
    return {
      ultimo: await this.repo.ultimoKm(
        vehiculo.id,
        q.fecha,
        q.excluir?.toLowerCase() ?? null,
      ),
      kmAlta: vehiculo.kmAlta,
    };
  }

  async crearKm(
    usuarioId: string,
    dto: CrearKilometrajeDto,
  ): Promise<RegistroKilometraje> {
    const datos = await this.validarKm(dto);
    const sucursal = await this.sucursalEnAlcance(usuarioId, dto.sucursal);
    const id = await this.repo.enTransaccion(async (trx) => {
      await this.exigirKm(datos, sucursal.id, null, trx);
      return this.repo.insertarKm(sucursal.id, datos, usuarioId, trx);
    });
    return aKm((await this.repo.kmPorId(id))!);
  }

  async editarKm(
    usuarioId: string,
    id: string,
    dto: EditarKilometrajeDto,
  ): Promise<RegistroKilometraje> {
    await this.propio(usuarioId, await this.repo.kmPorId(id));
    const datos = await this.validarKm(dto);
    await this.repo.enTransaccion(async (trx) => {
      const fila = await this.releer('kilometraje_oficina', id, trx, (t) =>
        this.repo.kmPorId(id, t),
      );
      await this.exigirKm(datos, fila.sucursalId, fila, trx);
      await this.repo.actualizarKm(id, datos, usuarioId, trx);
    });
    return aKm((await this.repo.kmPorId(id))!);
  }

  async eliminarKm(usuarioId: string, id: string): Promise<void> {
    await this.propio(usuarioId, await this.repo.kmPorId(id));
    await this.eliminar('kilometraje_oficina', usuarioId, id);
  }

  // --- Mantenimiento -----------------------------------------------------------

  async listarMantenimientos(
    usuarioId: string,
    q: ConsultaProcesosVehiculoDto,
  ): Promise<RegistrosDelDia<RegistroMantenimiento>> {
    const { hoy, sucursalId } = await this.dia(usuarioId, q);
    const [filas, nombres] = await Promise.all([
      this.repo.listarMantenimientos(sucursalId, q.fecha),
      this.repo.nombres(sucursalId),
    ]);
    return {
      fecha: q.fecha,
      hoy,
      registros: filas.map(aMantenimiento),
      nombres,
    };
  }

  async crearMantenimiento(
    usuarioId: string,
    dto: CrearMantenimientoDto,
  ): Promise<RegistroMantenimiento> {
    const datos = await this.validarMantenimiento(dto);
    const sucursal = await this.sucursalEnAlcance(usuarioId, dto.sucursal);
    const id = await this.repo.enTransaccion(async (trx) => {
      await this.exigirReferencias(datos, sucursal.id, null, trx);
      return this.repo.insertarMantenimiento(
        sucursal.id,
        datos,
        usuarioId,
        trx,
      );
    });
    return aMantenimiento((await this.repo.mantenimientoPorId(id))!);
  }

  async editarMantenimiento(
    usuarioId: string,
    id: string,
    dto: EditarMantenimientoDto,
  ): Promise<RegistroMantenimiento> {
    await this.propio(usuarioId, await this.repo.mantenimientoPorId(id));
    const datos = await this.validarMantenimiento(dto);
    await this.repo.enTransaccion(async (trx) => {
      const fila = await this.releer('mantenimiento_vehiculo', id, trx, (t) =>
        this.repo.mantenimientoPorId(id, t),
      );
      await this.exigirReferencias(datos, fila.sucursalId, fila, trx);
      await this.repo.actualizarMantenimiento(id, datos, usuarioId, trx);
    });
    return aMantenimiento((await this.repo.mantenimientoPorId(id))!);
  }

  async eliminarMantenimiento(usuarioId: string, id: string): Promise<void> {
    await this.propio(usuarioId, await this.repo.mantenimientoPorId(id));
    await this.eliminar('mantenimiento_vehiculo', usuarioId, id);
  }

  // --- piezas internas -----------------------------------------------------------

  private async validarKm(
    dto: EditarKilometrajeDto,
  ): Promise<KilometrajeLimpio> {
    const hoy = await this.repo.hoyEnTijuana();
    const r = validarKilometraje({ ...dto, hoy });
    if (!r.ok) throw this.error400(r.error, hoy);
    return r.valor;
  }

  private async validarMantenimiento(
    dto: EditarMantenimientoDto,
  ): Promise<MantenimientoLimpio> {
    const hoy = await this.repo.hoyEnTijuana();
    const r = validarMantenimiento({ ...dto, hoy });
    if (!r.ok) throw this.error400(r.error, hoy);
    return r.valor;
  }

  /**
   * Vehiculo elegible (vivo y activo) y vendedor vivo, de la sucursal. Al
   * corregir, los que ya tenia se conservan aunque despues se dieran de baja.
   * Devuelve el nombre del vehiculo, ya bloqueado.
   */
  private async exigirReferencias(
    d: KilometrajeLimpio | MantenimientoLimpio,
    sucursalId: string,
    actual: Fila | null,
    trx: Transaction<DB>,
  ): Promise<string> {
    const vehiculo = await this.repo.bloquearVehiculo(
      d.vehiculoId,
      sucursalId,
      trx,
    );
    if (
      !vehiculo ||
      (!vehiculo.elegible && d.vehiculoId !== actual?.vehiculoId)
    )
      throw new BadRequestException(MOTIVO_VEHICULO_AJENO);
    if (
      d.vendedorId !== null &&
      d.vendedorId !== actual?.vendedorId &&
      !(await this.repo.vendedorDeSucursal(d.vendedorId, sucursalId, trx))
    )
      throw new BadRequestException(MOTIVO_VENDEDOR_AJENO);
    return vehiculo.nombre;
  }

  /** D3: el km inicial no puede ser menor que el ultimo km final. */
  private async exigirKm(
    d: KilometrajeLimpio,
    sucursalId: string,
    actual: FilaKilometraje | null,
    trx: Transaction<DB>,
  ): Promise<void> {
    const nombre = await this.exigirReferencias(d, sucursalId, actual, trx);
    const ultimo = await this.repo.ultimoKm(
      d.vehiculoId,
      d.fecha,
      actual?.id ?? null,
      trx,
    );
    if (ultimo !== null && d.kmInicial < ultimo.km)
      throw new BadRequestException(mensajeKmMenor(nombre, ultimo));
  }

  /** Bloquea la fila y la relee bajo el candado; 404 si ya no esta. */
  private async releer<T>(
    tabla: TablaVehiculo,
    id: string,
    trx: Transaction<DB>,
    leer: (trx: Transaction<DB>) => Promise<T | undefined>,
  ): Promise<T> {
    const viva = await this.repo.bloquear(tabla, id, trx);
    const fila = viva ? await leer(trx) : undefined;
    if (!fila) throw new NotFoundException(MOTIVO_REGISTRO_INEXISTENTE);
    return fila;
  }

  private async eliminar(
    tabla: TablaVehiculo,
    usuarioId: string,
    id: string,
  ): Promise<void> {
    await this.repo.enTransaccion(async (trx) => {
      if (!(await this.repo.bloquear(tabla, id, trx)))
        throw new NotFoundException(MOTIVO_REGISTRO_INEXISTENTE);
      await this.repo.darDeBaja(tabla, id, usuarioId, trx);
    });
  }

  /** Un registro vivo de la sucursal del usuario; otro o inexistente = el mismo 404. */
  private async propio(
    usuarioId: string,
    fila: Fila | undefined,
  ): Promise<void> {
    const usuario = await this.usuario(usuarioId);
    if (
      !fila ||
      (usuario.codigo !== null && usuario.codigo !== fila.sucursalCodigo)
    )
      throw new NotFoundException(MOTIVO_REGISTRO_INEXISTENTE);
  }

  private async dia(usuarioId: string, q: ConsultaProcesosVehiculoDto) {
    const hoy = await this.repo.hoyEnTijuana();
    if (!esFechaReal(q.fecha)) throw this.error400(MENSAJE_FECHA_INVALIDA, hoy);
    if (q.fecha > hoy) throw this.error400(MENSAJE_FECHA_FUTURA, hoy);
    const sucursal = await this.sucursalEnAlcance(usuarioId, q.sucursal);
    return { hoy, sucursalId: sucursal.id };
  }

  /** 400 con el mensaje y el "hoy" de Tijuana (como Procesos). */
  private error400(mensaje: string, hoy: string): BadRequestException {
    return new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      message: [mensaje],
      hoyEnTijuana: hoy,
    });
  }

  private async usuario(usuarioId: string) {
    const usuario = await this.repo.buscarSucursalUsuario(usuarioId);
    // El guard valido la FIRMA del token, no que el usuario siga existiendo.
    if (!usuario) throw new UnauthorizedException('Sesión inválida.');
    return usuario;
  }

  /** La sucursal pedida: General elige una (`todas` = 400); atado, la suya (otra = 403). */
  private async sucursalEnAlcance(
    usuarioId: string,
    pedida: string | undefined,
  ) {
    const usuario = await this.usuario(usuarioId);
    const alcance = resolverAlcance(
      usuario.codigo,
      normalizarSucursalPedida(pedida),
    );
    if (alcance.tipo === 'todas')
      throw new BadRequestException('Elige una sucursal.');
    const sucursal = await this.repo.sucursalPorCodigo(alcance.codigo);
    if (!sucursal) throw new NotFoundException('No existe esa sucursal.');
    return sucursal;
  }
}

function comun(f: Fila): RegistroVehiculo {
  return {
    id: f.id,
    fecha: f.fecha,
    hora: f.hora,
    vehiculo: { id: f.vehiculoId, nombre: f.vehiculoNombre },
    vendedor:
      f.vendedorId !== null
        ? { id: f.vendedorId, nombre: f.vendedorNombre ?? '' }
        : null,
    nombre: f.nombre,
    capturo: f.capturo,
  };
}

const aKm = (f: FilaKilometraje): RegistroKilometraje => ({
  ...comun(f),
  kmInicial: f.kmInicial,
  kmFinal: f.kmFinal,
});

const aMantenimiento = (f: FilaMantenimiento): RegistroMantenimiento => ({
  ...comun(f),
  comentario: f.comentario,
});
