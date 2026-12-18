import { ImportRequest } from './import-types';

export type UrlSource = { type: 'http'; host: string } | { type: 's3'; bucket: string };

export const anvilSources: UrlSource[] = [
  // production
  { type: 'http', host: 'service.prod.anvil.gi.ucsc.edu' },
  { type: 's3', bucket: 'edu-ucsc-gi-platform-anvil-prod-storage-anvilprod.us-east-1' },
  { type: 'http', host: 'redcaptest.vumc.org' },
  { type: 'http', host: 'redcap.vumc.org' },
  // development
  { type: 'http', host: 'service.anvil.gi.ucsc.edu' },
  { type: 's3', bucket: 'edu-ucsc-gi-platform-anvil-dev-storage-anvildev.us-east-1' },
];

export const biodatacatalystSources: UrlSource[] = [
  // Prod
  { type: 'http', host: 'gen3.biodatacatalyst.nhlbi.nih.gov' },
  { type: 's3', bucket: 'gen3-biodatacatalyst-nhlbi-nih-gov-pfb-export' },
  { type: 's3', bucket: 'nih-nhlbi-biodata-catalyst-tutorial-genome-data' }, // tutorial
  { type: 's3', bucket: 'cdis-presigned-url-test' }, // tutorial
  // Staging
  { type: 'http', host: 'staging.gen3.biodatacatalyst.nhlbi.nih.gov' },
  { type: 's3', bucket: 'staging-gen3-biodatacatalyst-nhlbi-nih-gov-pfb-exp' },
  // Legacy
  { type: 's3', bucket: 'gen3-theanvil-io-pfb-export' },
  // Test
  { type: 's3', bucket: 'bdc-indexing-manifests' },
];

export const hcaSources: UrlSource[] = [
  // Prod
  { type: 's3', bucket: 'edu-ucsc-gi-platform-hca-prod-storage-prod.us-east-1' },
  // Dev
  { type: 's3', bucket: 'edu-ucsc-gi-platform-anvil-dev-storage-anvildev.us-east-1' },
];

export const nciSources: UrlSource[] = [
  // Prod
  { type: 's3', bucket: 'pdc-pfb-files' },
];

export const nhlbiSources: UrlSource[] = [
  // Prod
  { type: 's3', bucket: 'pic-sure-auth-prod-data-export' },
  // Dev
  { type: 's3', bucket: 'pic-sure-auth-dev-data-export' },
];

/**
 * Determine if a PFB file is considered protected data.
 */
export const urlMatchesSource = (url: URL, source: UrlSource): boolean => {
  switch (source.type) {
    case 'http':
      // Match the hostname or subdomains of protected hosts.
      return url.hostname === source.host || url.hostname.endsWith(`.${source.host}`);

    case 's3':
      // S3 supports multiple URL formats
      // https://docs.aws.amazon.com/AmazonS3/latest/userguide/VirtualHosting.html
      return (
        // ends with s3.amazon
        url.hostname === `${source.bucket}.s3.amazonaws.com` ||
        // begins with s3.amazon
        (url.hostname === 's3.amazonaws.com' && url.pathname.startsWith(`/${source.bucket}/`))
      );

    default:
      // Use TypeScript to verify that all cases have been handled.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const exhaustiveGuard: never = source;
      return false;
  }
};

export const isAnvilImport = (importRequest: ImportRequest): boolean => {
  return 'url' in importRequest && anvilSources.some((source) => urlMatchesSource(importRequest.url, source));
};

export type ImportSource = 'anvil';

/**
 * This method identifies an import source for metrics. Currently it only identifies AnVIL Explorer.
 */
export const getImportSource = (importRequest: ImportRequest): ImportSource | undefined => {
  return isAnvilImport(importRequest) ? 'anvil' : undefined;
};
