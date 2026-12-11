import { lazyWithRetry } from '../../common/lazyWithRetry';

export const LazyDataImportView = lazyWithRetry(
  () => import('./DataImportView'),
  (m) => m.default,
  'hc.lazy.dataImport',
  'LazyDataImportView'
);

export const LazyChartsView = lazyWithRetry(
  () => import('../charts/ChartsView'),
  (m) => m.default,
  'hc.lazy.charts',
  'LazyChartsView'
);

export const LazyAnalysisView = lazyWithRetry(
  () => import('../analysis/AnalysisView'),
  (m) => m.default,
  'hc.lazy.analysis',
  'LazyAnalysisView'
);

export const LazyCotView = lazyWithRetry(
  () => import('../cot/CotView'),
  (m) => m.default,
  'hc.lazy.cot',
  'LazyCotView'
);
