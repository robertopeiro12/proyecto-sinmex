import { IsUUID, Matches } from 'class-validator';

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Que los días existan, el orden y el tope de un año los revisa `validarRango`. */
export class ConsultaAnalisisClienteDto {
  @IsUUID(undefined, { message: 'Elige un cliente.' })
  cliente!: string;

  @Matches(RE_FECHA, {
    message: 'La fecha "desde" debe tener el formato AAAA-MM-DD.',
  })
  desde!: string;

  @Matches(RE_FECHA, {
    message: 'La fecha "hasta" debe tener el formato AAAA-MM-DD.',
  })
  hasta!: string;
}
