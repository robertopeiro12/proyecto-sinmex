import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { resolverAlcance, type Alcance } from '../sucursales/alcance-sucursal';
import { VendedoresRepository, type Vendedor } from './vendedores.repository';
import {
  esViolacionFk,
  esViolacionUnicidad,
} from '../../database/errores-postgres';
import { PasswordService } from '../auth/password.service';
import { SEGMENTO_OFICINA } from '../sincronizacion/folio';
import {
  MOTIVO_NOMBRE_SIN_LETRAS,
  MOTIVO_SEGMENTO_RESERVADO,
  segmentoDeVendedor,
} from '../sincronizacion/segmento-vendedor';
import type { CrearVendedorDto } from './dto/crear-vendedor.dto';
import type { EditarVendedorDto } from './dto/editar-vendedor.dto';

/**
 * El driver `pg` expone en `error.constraint` el indice que violo el unique.
 * `vendedor` tiene DOS uniques que un solo INSERT puede disparar
 * (`uq_vendedor_login` de la Task 1 y `uq_vendedor_folio_segmento` de la
 * Task 2), asi que hay que distinguirlos -- mismo patron que
 * `nombreDelIndice()` de `ProductosService.editar()` (T-10), que distingue
 * `uq_producto_nombre` de `uq_presentacion_volumen`.
 */
function nombreDelIndice(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('constraint' in error)) {
    return undefined;
  }
  const valor = (error as { constraint?: unknown }).constraint;
  return typeof valor === 'string' ? valor : undefined;
}

@Injectable()
export class VendedoresService {
  constructor(
    private readonly repo: VendedoresRepository,
    private readonly password: PasswordService,
  ) {}

  async listar(
    usuarioId: string,
    sucursalPedida: string | null,
  ): Promise<Vendedor[]> {
    const alcance = await this.alcanceDe(usuarioId, sucursalPedida);
    return alcance.tipo === 'todas'
      ? this.repo.listar()
      : this.repo.listarPorCodigoSucursal(alcance.codigo);
  }

  /**
   * D6 del spec (enmienda de ADR-0007) -- SIN consulta previa: se calcula
   * `segmentoDeVendedor()` (inicial del primer nombre + inicial del primer
   * apellido, T-67) y se intenta el insert directo. Sin alternativas: si ya esta tomado en esta sucursal, se
   * RECHAZA el alta -- es el cambio de estrategia que T-14 (cede en
   * silencio) ya no sigue.
   */
  async crear(usuarioId: string, dto: CrearVendedorDto): Promise<Vendedor> {
    const actor = await this.repo.buscarSucursalUsuario(usuarioId);
    if (!actor) {
      throw new UnauthorizedException('Sesion invalida.');
    }

    const sucursalId = actor.id ?? dto.sucursalId;
    if (!sucursalId) {
      throw new BadRequestException(
        'Indica a qué sucursal pertenece el vendedor.',
      );
    }

    const segmento = segmentoDeVendedor(dto.nombres, dto.apellidos);
    if (segmento === null) {
      throw new BadRequestException(MOTIVO_NOMBRE_SIN_LETRAS);
    }
    // T-17: `OF` es el segmento de los folios de oficina. Se rechaza antes de
    // hashear: la base tambien lo impide (`ck_vendedor_folio_segmento_no_oficina`),
    // pero su error seria un 500 sin explicacion.
    if (segmento === SEGMENTO_OFICINA) {
      throw new ConflictException(MOTIVO_SEGMENTO_RESERVADO);
    }
    const passwordHash = await this.password.hashear(dto.contrasena);

    try {
      return await this.repo.crear({
        nombres: dto.nombres,
        apellidos: dto.apellidos,
        login: dto.login,
        passwordHash,
        sucursalId,
        folioSegmento: segmento,
      });
    } catch (error) {
      if (esViolacionUnicidad(error)) {
        if (nombreDelIndice(error) === 'uq_vendedor_folio_segmento') {
          throw new ConflictException(
            `Ya hay un vendedor en esta sucursal con esas iniciales (${segmento}). Ajusta el nombre para diferenciarlo.`,
          );
        }
        throw new ConflictException(
          `Ya existe un vendedor con el login "${dto.login}".`,
        );
      }
      if (esViolacionFk(error)) {
        throw new NotFoundException('Alguno de los datos enviados no existe.');
      }
      throw error;
    }
  }

  /**
   * A diferencia de `crear()`, NO puede disparar ninguno de los dos `unique`
   * de la tabla: `login` no es editable (D4 solo aplica al alta) y el
   * segmento no se recalcula al cambiar `nombre` (advertencia del spec) --
   * por eso no hace falta ningun try/catch de violacion aqui.
   */
  async editar(
    usuarioId: string,
    id: string,
    dto: EditarVendedorDto,
  ): Promise<Vendedor> {
    if (
      dto.nombres === undefined &&
      dto.apellidos === undefined &&
      dto.contrasena === undefined &&
      dto.activo === undefined
    ) {
      throw new BadRequestException('No hay nada que actualizar.');
    }

    const vendedor = await this.repo.buscarPorId(id);
    if (!vendedor) {
      throw new NotFoundException('No existe ese vendedor.');
    }

    const alcance = await this.alcanceDe(usuarioId, null);
    if (alcance.tipo === 'una' && alcance.codigo !== vendedor.sucursalCodigo) {
      throw new ForbiddenException('No tienes acceso a esa sucursal.');
    }

    const cambios: {
      nombre?: string;
      nombres?: string;
      apellidos?: string;
      password_hash?: string;
      activo?: boolean;
    } = {};
    if (dto.nombres !== undefined || dto.apellidos !== undefined) {
      // Los dos juntos: el nombre completo se arma de ambos.
      if (dto.nombres === undefined || dto.apellidos === undefined) {
        throw new BadRequestException(
          'Manda el nombre y el apellido del vendedor.',
        );
      }
      cambios.nombres = dto.nombres;
      cambios.apellidos = dto.apellidos;
      cambios.nombre = `${dto.nombres} ${dto.apellidos}`;
    }
    if (dto.contrasena !== undefined) {
      cambios.password_hash = await this.password.hashear(dto.contrasena);
    }
    if (dto.activo !== undefined) {
      cambios.activo = dto.activo;
    }

    return this.repo.actualizar(id, cambios);
  }

  private async alcanceDe(
    usuarioId: string,
    sucursalPedida: string | null,
  ): Promise<Alcance> {
    const fila = await this.repo.buscarSucursalUsuario(usuarioId);
    if (!fila) {
      throw new UnauthorizedException('Sesion invalida.');
    }
    return resolverAlcance(fila.codigo, sucursalPedida);
  }
}
