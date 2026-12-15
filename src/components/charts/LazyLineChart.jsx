import React, { lazy, Suspense } from 'react';

const SimpleLineChart = lazy(() => import('./SimpleLineChart'));

export default function LazyLineChart(props) {
  const height = props.height ?? '100%';
  return (
    <Suspense fallback={<div style={{ width: '100%', height }} aria-hidden="true" />}>
      <SimpleLineChart {...props} />
    </Suspense>
  );
}
