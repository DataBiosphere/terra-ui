import { partial } from '@terra-ui-packages/test-utils';
import { DataRepo, DataRepoContract, Snapshot } from 'src/libs/ajax/DataRepo';
import { SamResources, SamResourcesContract } from 'src/libs/ajax/SamResources';
import { Workspaces, WorkspacesAjaxContract } from 'src/libs/ajax/workspaces/Workspaces';
import { asMockedFn } from 'src/testing/test-utils';

import {
  BagItImportRequest,
  EntitiesImportRequest,
  ImportRequest,
  PFBImportRequest,
  PFBManifestImportRequest,
  TDRSnapshotExportImportRequest,
} from './import-types';
import { getImportRequest, stripUrlQueryStrings } from './useImportRequest';

// Workaround for circular import errors.
jest.mock('src/auth/auth');

type DataRepoExports = typeof import('src/libs/ajax/DataRepo');
jest.mock('src/libs/ajax/DataRepo', (): DataRepoExports => {
  return {
    ...jest.requireActual<DataRepoExports>('src/libs/ajax/DataRepo'),
    DataRepo: jest.fn(),
  };
});

type SamResourcesExports = typeof import('src/libs/ajax/SamResources');
jest.mock('src/libs/ajax/SamResources', (): SamResourcesExports => {
  return {
    ...jest.requireActual<SamResourcesExports>('src/libs/ajax/SamResources'),
    SamResources: jest.fn(),
  };
});

jest.mock('src/libs/ajax/workspaces/Workspaces');

type FeaturePreviewsExports = typeof import('src/libs/feature-previews');
jest.mock('src/libs/feature-previews', (): FeaturePreviewsExports => {
  return {
    ...jest.requireActual<FeaturePreviewsExports>('src/libs/feature-previews'),
    isFeaturePreviewEnabled: jest.fn(),
  };
});

describe('getImportRequest', () => {
  const googleSnapshotFixture: Snapshot = {
    id: '00001111-2222-3333-aaaa-bbbbccccdddd',
    name: 'test-snapshot',
    source: [
      {
        dataset: {
          id: '00001111-2222-3333-aaaa-bbbbccccdddd',
          name: 'test-dataset',
          secureMonitoringEnabled: false,
        },
      },
    ],
    cloudPlatform: 'gcp',
  };

  type TestCase = {
    queryParams: Record<string, any>;
    expectedResult: ImportRequest;
  };

  const testCases: TestCase[] = [
    // PFB
    {
      queryParams: {
        format: 'PFB',
        url: 'https://example.com/path/to/file.pfb',
      },
      expectedResult: {
        type: 'pfb',
        url: new URL('https://example.com/path/to/file.pfb'),
      } satisfies PFBImportRequest,
    },
    // PFB manifest
    {
      queryParams: {
        format: 'pfbManifest',
        url: 'https://example.com/path/to/manifest.json',
      },
      expectedResult: {
        type: 'pfbmanifest',
        url: new URL('https://example.com/path/to/manifest.json'),
      } satisfies PFBManifestImportRequest,
    },
    // BagIt
    {
      queryParams: {
        url: 'https://example.com/path/to/file.bagit',
      },
      expectedResult: {
        type: 'bagit',
        url: new URL('https://example.com/path/to/file.bagit'),
      } satisfies BagItImportRequest,
    },
    // Rawls entities
    {
      queryParams: {
        format: 'entitiesJson',
        url: 'https://example.com/path/to/file.json',
      },
      expectedResult: {
        type: 'entities',
        url: new URL('https://example.com/path/to/file.json'),
      } satisfies EntitiesImportRequest,
    },
    // TDR snapshot export
    {
      queryParams: {
        format: 'tdrexport',
        snapshotId: googleSnapshotFixture.id,
        tdrmanifest: 'https://example.com/path/to/manifest.json',
        tdrSyncPermissions: 'true',
        url: 'https://data.terra.bio',
      },
      expectedResult: {
        type: 'tdr-snapshot-export',
        manifestUrl: new URL('https://example.com/path/to/manifest.json'),
        snapshot: googleSnapshotFixture,
        snapshotAccessControls: [],
        syncPermissions: true,
      } satisfies TDRSnapshotExportImportRequest,
    },
  ];

  const mockSnapshotDetails = (snapshotId: string) =>
    jest.fn().mockImplementation(() => {
      if (snapshotId === googleSnapshotFixture.id) {
        return Promise.resolve(googleSnapshotFixture);
      }
      return Promise.reject(new Response('{"message":"Snapshot not found"}', { status: 404 }));
    });

  const mockValidateImport = (impl: () => Promise<{ url: string }>) => {
    const validateImport = jest.fn(impl);
    asMockedFn(Workspaces).mockReturnValue(partial<WorkspacesAjaxContract>({ validateImport }));
    return validateImport;
  };

  beforeAll(() => {
    mockValidateImport(() => Promise.resolve({ url: 'https://example.com/path/to/manifest.json' }));

    const mockDataRepo = {
      snapshot: (snapshotId: string): Partial<ReturnType<DataRepoContract['snapshot']>> => ({
        details: mockSnapshotDetails(snapshotId),
      }),
    };
    asMockedFn(DataRepo).mockReturnValue(mockDataRepo as unknown as DataRepoContract);

    asMockedFn(SamResources).mockReturnValue(
      partial<SamResourcesContract>({
        getAuthDomains: jest.fn().mockResolvedValue([]),
      })
    );
  });

  it.each(testCases)(
    'parses $expectedResult.type import request from query parameters',
    async ({ queryParams, expectedResult }) => {
      // Act
      const importRequest = await getImportRequest(queryParams);

      // Assert
      expect(importRequest).toEqual(expectedResult);
    }
  );

  describe('snapshot imports', () => {
    it.each([
      // Snapshot export
      {
        queryParams: {
          format: 'tdrexport',
          snapshotId: '00001111-2222-3333-xxxx-yyyyyyzzzzzz',
          tdrmanifest: 'https://example.com/path/to/manifest.json',
          tdrSyncPermissions: 'true',
          url: 'https://data.terra.bio',
        },
      },
    ] as { queryParams: Record<string, any> }[])(
      'throws an error if unable to load the snapshot',
      async ({ queryParams }) => {
        // Act
        const importRequestPromise = getImportRequest(queryParams);

        // Assert
        expect(importRequestPromise).rejects.toEqual(new Error('Unable to load snapshot.'));
      }
    );

    it.each([
      // Snapshot export
      {
        queryParams: {
          format: 'tdrexport',
          snapshotId: googleSnapshotFixture.id,
          tdrmanifest: 'https://example.com/path/to/manifest.json',
          tdrSyncPermissions: 'true',
          url: 'https://data.terra.bio',
        },
      },
    ] as { queryParams: Record<string, any> }[])(
      'fetches access controls from Sam ($queryParams.format)',
      async ({ queryParams }) => {
        // Arrange
        const mockAccessControlGroups = ['example-group'];
        asMockedFn(SamResources).mockReturnValue(
          partial<SamResourcesContract>({
            getAuthDomains: jest.fn().mockResolvedValue(mockAccessControlGroups),
          })
        );
        // Act
        const importRequest = await getImportRequest(queryParams);

        // Assert
        const snapshotAccessControls =
          'snapshotAccessControls' in importRequest ? importRequest.snapshotAccessControls : undefined;
        expect(snapshotAccessControls).toEqual(mockAccessControlGroups);
      }
    );

    it('supports generating a manifest for a snapshot export', async () => {
      const queryParams = {
        format: 'tdrexport',
        snapshotId: googleSnapshotFixture.id,
        tdrSyncPermissions: 'false',
        url: 'https://data.terra.bio',
      };
      // Arrange
      const manifestUrl = new URL('https://example.com/manifest.parquet');
      const mockDataRepo = {
        snapshot: (snapshotId: string): Partial<ReturnType<DataRepoContract['snapshot']>> => ({
          exportSnapshot: jest.fn().mockResolvedValue({ jobId: '1234' }),
          details: mockSnapshotDetails(snapshotId),
        }),
        job: (_jobId: string): Partial<ReturnType<DataRepoContract['job']>> => ({
          details: jest
            .fn()
            .mockResolvedValueOnce({ job_status: 'running' })
            .mockResolvedValueOnce({ job_status: 'succeeded' }),
          result: jest.fn().mockResolvedValue({ format: { parquet: { manifest: manifestUrl } } }),
        }),
      };
      asMockedFn(DataRepo).mockReturnValue(mockDataRepo as unknown as DataRepoContract);
      // Reset mock state from previous tests.
      asMockedFn(SamResources).mockReturnValue(
        partial<SamResourcesContract>({
          getAuthDomains: jest.fn().mockResolvedValue([]),
        })
      );
      // Act
      const importRequest = await getImportRequest(queryParams);
      // Assert
      expect(importRequest).toEqual({
        manifestUrl,
        snapshot: googleSnapshotFixture,
        snapshotAccessControls: [],
        syncPermissions: false,
        type: 'tdr-snapshot-export',
      });
    });
  });

  describe('PFB manifest imports', () => {
    const signedUrl = 'https://bucket.s3.amazonaws.com/manifest.json?X-Amz-Signature=secret';
    const queryParams = { format: 'pfbmanifest', url: signedUrl };

    it('validates the manifest URL with Orchestration before returning the request', async () => {
      // Arrange
      const validateImport = mockValidateImport(() => Promise.resolve({ url: signedUrl }));

      // Act
      const importRequest = await getImportRequest(queryParams);

      // Assert
      expect(validateImport).toHaveBeenCalledWith(signedUrl, 'pfbmanifest');
      expect(importRequest).toEqual({ type: 'pfbmanifest', url: new URL(signedUrl) });
    });

    it('shows the reason when validation returns 400, without the signed query string', async () => {
      // Arrange
      mockValidateImport(() =>
        Promise.reject(
          new Response(JSON.stringify({ message: `Manifest at ${signedUrl} lists no PFB files`, statusCode: 400 }), {
            status: 400,
          })
        )
      );

      // Act
      const importRequestPromise = getImportRequest(queryParams);

      // Assert
      await expect(importRequestPromise).rejects.toEqual(
        new Error(
          'This manifest cannot be imported: Manifest at https://bucket.s3.amazonaws.com/manifest.json lists no PFB files'
        )
      );
    });

    it('shows a plain 400 body as the reason', async () => {
      // Arrange
      mockValidateImport(() => Promise.reject(new Response('Not a manifest', { status: 400 })));

      // Act / Assert
      await expect(getImportRequest(queryParams)).rejects.toEqual(
        new Error('This manifest cannot be imported: Not a manifest')
      );
    });

    it('reports other failures without detail', async () => {
      // Arrange
      mockValidateImport(() => Promise.reject(new Response('{"message":"internal detail"}', { status: 500 })));

      // Act / Assert
      await expect(getImportRequest(queryParams)).rejects.toEqual(
        new Error('Unable to check the manifest. Try again later.')
      );
    });

    it('does not call Orchestration for an invalid URL', async () => {
      // Arrange
      const validateImport = mockValidateImport(() => Promise.resolve({ url: '' }));

      // Act / Assert
      await expect(getImportRequest({ format: 'pfbmanifest', url: 'not a url' })).rejects.toEqual(
        new Error('Invalid URL: not a url')
      );
      expect(validateImport).not.toHaveBeenCalled();
    });
  });

  describe('stripUrlQueryStrings', () => {
    it('removes query strings and fragments from every URL in a message', () => {
      expect(stripUrlQueryStrings('a https://h/x.json?sig=1&b=2 and http://h/y#frag done')).toBe(
        'a https://h/x.json and http://h/y done'
      );
    });
  });
});
