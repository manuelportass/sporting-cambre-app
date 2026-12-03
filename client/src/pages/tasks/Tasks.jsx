// Módulo «Tareas»: herramientas de campo para el preparador físico
import React from 'react';
import { PageHead, Tile } from '../../components/ui';

export default function Tasks() {
  return <div>
    <PageHead title="Tareas" sub="Herramientas para usar en el campo y en el gimnasio" />
    <div className="tiles">
      <Tile to="/tareas/cronometro-tests" title="Cronómetro de tests" value="⏱" hint="Salto (CMJ) e IMTP: cuenta atrás, 3 repeticiones y descansos con pitidos" />
    </div>
  </div>;
}
