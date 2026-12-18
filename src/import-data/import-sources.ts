import { ImportRequest } from './import-types';

export type UrlSource = { type: 'http'; host: string } | { type: 's3'; bucket: string; allow_partial_match?: boolean };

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
  { type: 's3', bucket: 'cdis-presigned-url-test' }, // tutorial
  /*
    Bucket Naming Convention
    The bucket naming will be implemented as defined below, which will make
    the bucket names consistent across all datasets being ingested and provide
    a comprehensive solution for versioning.
        'nih-nhlbi-[bdc/topmed]-[program]-[study]-[phs#]-[v#]-[r#]-[c#]'
    bdc/topmed depends on which AWS account the bucket is within.
    program (e.g., dbgap, freeze10, biolincc) and study
    (e.g, aric, push-scd, activ4a) are consistent with information available
    within Jira fields.
    phs#, v#, and c# are all consistent with the dbGaP accession.
    r# is a BDC specific designation; this will be used when dataset changes
    are needed (e.g. formatting edit, data dictionary change) when a new
    dbGaP version (v#) is not needed. To maintain consistency across all
    buckets the r# will be included for all buckets, regardless of if it is
    incremented.
  */
  { type: 's3', bucket: 'nih-nhlbi-bdc', allow_partial_match: true },
  { type: 's3', bucket: 'nih-nhlbi-topmed', allow_partial_match: true },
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
      if (source.allow_partial_match) {
        // bucket name could be in hostname or pathname
        return (
          url.hostname.includes('s3.amazonaws.com') &&
          (url.hostname.includes(source.bucket) || url.pathname.includes(source.bucket))
        );
      }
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
