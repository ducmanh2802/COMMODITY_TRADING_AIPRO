import { lazyWithRetry } from '../../common/lazyWithRetry';

export const LazyContractExplorerView = lazyWithRetry(
  () => import('./ContractExplorerView'),
  (m) => m.default,
  'hc.lazy.contracts',
  'LazyContractExplorerView'
);

export const LazyTermStructureView = lazyWithRetry(
  () => import('../termstructure/TermStructureView'),
  (m) => m.default,
  'hc.lazy.curve',
  'LazyTermStructureView'
);
