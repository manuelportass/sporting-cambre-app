// Módulo «Tareas»: herramientas de campo para el preparador físico
import React from 'react';
import { PageHead, Tile } from '../../components/ui';

export default function Tasks() {
  return <div>
    <PageHead title="Tareas" sub="Herramientas para usar en el campo y en el gimnasio" />
    <h3 className="tk-h">Cognitivo-motoras</h3>
    <div className="tiles" style={{ marginBottom: 18 }}>
      <Tile to="/tareas/calculo-mental" title="Cálculo mental + ejercicio" value="±" hint="Cognitivo-motora: sumar y restar de cabeza durante el ejercicio; resultado al final" />
    </div>
    <h3 className="tk-h">Tests</h3>
    <div className="tiles">
      <Tile to="/tareas/cronometro-tests" title="Cronómetro de tests" value="⏱" hint="Salto (CMJ) e IMTP: cuenta atrás, 3 repeticiones y descansos con pitidos" />
    </div>
  </div>;
}
