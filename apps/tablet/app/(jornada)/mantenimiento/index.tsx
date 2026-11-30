import { useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { ErrorMantenimiento } from '@/datos';
import {
  MAX_COMENTARIO,
  pastillaComentario,
  puedeGrabarComentario,
  validarComentario,
} from '@/estado/mantenimiento';
import { useJawa } from '@/estado/proveedor-jawa';
import { useSesion } from '@/estado/proveedor-sesion';
import { Boton } from '@/ui/boton';
import { Campo } from '@/ui/campo';
import { formatearFechaCorta } from '@/ui/momento';
import { MarcoMenu } from '@/ui/marco-menu';
import { Pantalla, Pastilla, Tarjeta } from '@/ui/pantalla';
import { useTema } from '@/ui/tema';
import { espacio } from '@/ui/tokens';

/**
 * Mantenimiento Vehiculos: un comentario general sobre la unidad de la jornada
 * de hoy ("Le suenan las balatas", "$50 parche de llanta"), meramente
 * informativo. Arriba la unidad y la captura; abajo los 10 comentarios mas
 * recientes de la unidad, de cualquier vendedor. Se puede comentar con el dia
 * cerrado. Un comentario grabado no se edita ni se borra aqui.
 */
export default function Mantenimiento() {
  const { datos, vendedor, jornada, versionCatalogos } = useJawa();
  const { ultimaSincronizacion } = useSesion();
  const { estilos } = useTema();

  const nombreVehiculo = useMemo(() => {
    void versionCatalogos;
    if (!jornada || !vendedor) return null;
    return (
      datos.catalogos
        .listarVehiculos(vendedor.sucursalId)
        .find((v) => v.id === jornada.vehiculo_id)?.nombre ?? null
    );
  }, [datos, jornada, vendedor, versionCatalogos]);

  // Se relee al grabar (`publicarCambio` mueve `versionCatalogos`) y al
  // sincronizar (cambian las pastillas y llegan los de otros vendedores).
  const recientes = useMemo(() => {
    void ultimaSincronizacion;
    void versionCatalogos;
    return jornada ? datos.mantenimientos.recientesDeVehiculo(jornada.vehiculo_id) : [];
  }, [datos, jornada, ultimaSincronizacion, versionCatalogos]);

  const [texto, setTexto] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Guardia contra doble toque: `registrar()` genera un id nuevo cada vez.
  const guardando = useRef(false);
  const [guardado, setGuardado] = useState(false);

  const validacion = validarComentario(texto);

  function grabar() {
    setError(null);
    if (!vendedor) {
      setError('No hay vendedor con sesión iniciada.');
      return;
    }
    if (!validacion.ok || guardando.current) return;
    guardando.current = true;
    setGuardado(true);
    try {
      datos.mantenimientos.registrar({ vendedorId: vendedor.id, comentario: validacion.comentario });
      setTexto('');
      // La guardia se queda puesta hasta que vuelva a escribir.
    } catch (e) {
      guardando.current = false;
      setGuardado(false);
      setError(e instanceof ErrorMantenimiento ? e.message : 'No se pudo grabar el comentario.');
    }
  }

  return (
    <MarcoMenu clave="mantenimiento" titulo="Mantenimiento Vehículos">
      <Pantalla subtitulo="Anota lo que notes de la unidad o lo que se le hizo">
        <Tarjeta etiqueta="Vehículo de hoy">
          <Text style={estilos.textoTarjeta}>{nombreVehiculo ?? 'Sin vehículo'}</Text>
        </Tarjeta>

        <Campo
          etiqueta="Comentario"
          value={texto}
          onChangeText={(t) => {
            guardando.current = false;
            setGuardado(false);
            setTexto(t);
          }}
          placeholder="Ej. Le suenan las balatas"
          multiline
          numberOfLines={3}
          textAlignVertical="top"
          maxLength={MAX_COMENTARIO + 50}
          invalido={!validacion.ok && validacion.motivo !== null}
          ayuda={`${texto.trim().length}/${MAX_COMENTARIO}`}
        />
        {!validacion.ok && validacion.motivo ? (
          <Text style={estilos.error}>{validacion.motivo}</Text>
        ) : null}
        {error ? <Text style={estilos.error}>{error}</Text> : null}

        <Boton
          etiqueta="Grabar"
          icono="palomita"
          deshabilitado={
            !puedeGrabarComentario({ valido: validacion.ok, hayJornada: jornada !== null, guardando: guardado })
          }
          onPress={grabar}
          estilo={{ marginTop: espacio.md }}
        />

        <Text style={estilos.seccion}>Comentarios de la unidad</Text>
        <Tarjeta etiqueta="Comentarios de la unidad">
          {recientes.length === 0 ? (
            <Text style={estilos.textoSuave}>Todavía no hay comentarios de esta unidad.</Text>
          ) : (
            recientes.map((c) => {
              const p = pastillaComentario(c);
              return (
                <View key={c.id} style={{ gap: espacio.xs, marginBottom: espacio.sm }}>
                  <Text style={estilos.textoSuave}>
                    {formatearFechaCorta(c.fecha)} · {c.autor}
                  </Text>
                  <Text style={estilos.textoTarjeta}>{c.comentario}</Text>
                  {p ? <Pastilla texto={p.texto} estado={p.estado} /> : null}
                  {p?.detalle ? <Text style={estilos.error}>{p.detalle}</Text> : null}
                </View>
              );
            })
          )}
        </Tarjeta>
      </Pantalla>
    </MarcoMenu>
  );
}
