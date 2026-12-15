import React from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

// Gráfico de linhas simples. Vive num ficheiro à parte para a biblioteca de gráficos
// (recharts, ~350 KB) só ser descarregada quando um gráfico aparece no ecrã.
export default function SimpleLineChart({ data, height = '100%', margin, grid, xAxis, yAxis, tooltip, lines = [] }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={margin}>
        {grid && <CartesianGrid {...grid} />}
        <XAxis {...xAxis} />
        <YAxis {...yAxis} />
        <Tooltip {...tooltip} />
        {lines.map(line => <Line key={line.dataKey} {...line} />)}
      </LineChart>
    </ResponsiveContainer>
  );
}
